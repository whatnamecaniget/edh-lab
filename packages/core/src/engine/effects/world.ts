/**
 * Engine state → the interpreter's EffectWorld (T-172). Object ids are table ids as strings, players are "p0" …
 * (the engine's turn-module ids), spells on the stack are their table cards. Continuous P/T and keyword changes
 * computed by the runtime (`GameState.mods`) are folded into each permanent's base values.
 */
import type { CompactCard } from "../../card.ts";
import * as fx from "../../rules/effects/index.ts";
import { PLAYER_ZONES, type TableCard } from "../../table/types.ts";
import { cardData, characteristics, faceOf, liveCharacteristics, modsOf } from "../cards.ts";
import { info, pid } from "../core.ts";
import type { GameState, StackDetail } from "../types.ts";
import { readData, turnNumber } from "./data.ts";

const CARD_TYPES = new Set<string>([
  "Artifact",
  "Battle",
  "Creature",
  "Enchantment",
  "Instant",
  "Kindred",
  "Land",
  "Planeswalker",
  "Sorcery",
]);

/** A table card as an interpreter object (zone and controller as given). */
export function wobject(g: GameState, card: TableCard, zone: fx.Zone, face?: number): fx.WObject {
  const id = String(card.id);
  const f = face ?? info(g, card.id)?.face ?? 0;
  const data = cardData(g, card);
  const base = {
    id,
    owner: pid(card.owner),
    controller: pid(zone === "battlefield" || zone === "stack" ? card.controller : card.owner),
    zone,
    tapped: card.tapped,
    counters: { ...card.counters },
    token: card.token,
    commander: card.commander !== null,
    ...(card.attachedTo !== null ? { attachedTo: String(card.attachedTo) } : {}),
  };
  if (card.faceDown && zone !== "hand" && zone !== "library") {
    return {
      ...base,
      name: "",
      types: ["Creature"],
      subtypes: [],
      supertypes: [],
      colours: "",
      manaCost: "",
      mv: 0,
      power: 2,
      toughness: 2,
      keywords: [],
      damage: 0,
    };
  }
  // T-193: on the battlefield, animation effects count (an earthbended land is a 0/0 land creature with haste).
  const ch = zone === "battlefield" ? liveCharacteristics(g, card, f) : characteristics(data, card, f);
  const mod = zone === "battlefield" ? modsOf(g, card.id) : { power: 0, toughness: 0, keywords: [] };
  const kws = [...(data?.kw ?? []).map((k) => k.toLowerCase()), ...mod.keywords];
  return {
    ...base,
    name: ch.name,
    types: ch.types.filter((t) => CARD_TYPES.has(t)) as fx.CardType[],
    subtypes: [...ch.subtypes],
    supertypes: [...ch.supertypes],
    colours: ch.colours,
    manaCost: data ? manaCostOf(data, f) : "",
    mv: ch.manaValue,
    // A "*" power (Toph, the Blind Bandit) is 0 plus what its characteristic-defining ability adds (T-193).
    ...(ch.power !== undefined || mod.power !== 0 ? { power: (ch.power ?? 0) + mod.power } : {}),
    ...(ch.toughness !== undefined || mod.toughness !== 0
      ? { toughness: (ch.toughness ?? 0) + mod.toughness }
      : {}),
    // CR 601.2h: the mana spent to cast it ("earthbend X, where X is the amount of mana spent to cast her").
    ...(zone === "battlefield" && info(g, card.id)?.manaSpent !== undefined
      ? { manaSpent: info(g, card.id)?.manaSpent }
      : {}),
    ...(zone === "battlefield" && info(g, card.id)?.chosen ? { chosen: chosenOf(g, card.id) } : {}),
    keywords: [...new Set(kws)],
    damage: 0,
  };
}

function manaCostOf(card: CompactCard, face: number): string {
  return card.faces ? faceOf(card, face).mc : card.mc;
}

/** The whole game as an EffectWorld: every card in every zone, the stack, life, counters, durations. */
export function toWorld(g: GameState): fx.EffectWorld {
  const rt = readData(g);
  const now = turnNumber(g);
  const objects: Record<string, fx.WObject> = {};
  const battlefield: string[] = [];
  const attacking = new Set((g.combat?.attacks ?? []).map((a) => a.card));
  const blocking = new Set((g.combat?.blocks ?? []).map((b) => b.card));
  const players: fx.WPlayer[] = g.table.players.map((p) => {
    const zones: Record<string, string[]> = { library: [], hand: [], graveyard: [], exile: [] };
    for (const zone of PLAYER_ZONES) {
      for (const card of p.zones[zone]) {
        let o = wobject(g, card, zone);
        if (zone === "battlefield") {
          const rec = info(g, card.id);
          const st = rt.objects[o.id];
          const pumps = (st?.pumps ?? []).filter((x) => x.duration !== "EndOfTurn" || x.turn === now);
          const restrictions = (st?.restrictions ?? []).filter(
            (x) => x.duration !== "EndOfTurn" || x.turn === now,
          );
          o = {
            ...o,
            damage: rec?.damage ?? 0,
            ...(rec?.deathtouched ? { deathtouched: true } : {}),
            ...(attacking.has(card.id) ? { combat: "attacking" as const } : {}),
            ...(blocking.has(card.id) ? { combat: "blocking" as const } : {}),
            ...(pumps.length > 0 ? { pumps: pumps.map(({ turn: _t, ...x }) => x) } : {}),
            ...(restrictions.length > 0 ? { restrictions: restrictions.map(({ turn: _t, ...x }) => x) } : {}),
            ...(st?.goadedBy?.length ? { goadedBy: st.goadedBy } : {}),
            ...(st?.regenerationShields && st.shieldTurn === now
              ? { regenerationShields: st.regenerationShields }
              : {}),
          };
          battlefield.push(o.id);
        } else if (zone !== "command") (zones[zone] as string[]).push(o.id);
        objects[o.id] = o;
      }
    }
    const ci = p.commanders.map((c) => c.ci ?? "").join("");
    return {
      id: pid(p.seat),
      life: p.life,
      counters: { ...p.counters },
      library: zones.library as string[],
      hand: zones.hand as string[],
      graveyard: zones.graveyard as string[],
      exile: zones.exile as string[],
      manaPool: "",
      ...(p.commanders.length > 0 ? { commanderIdentity: [...new Set(ci)].join("") } : {}),
      ...(p.drewFromEmpty ? { drewFromEmpty: true } : {}),
      ...(g.left[p.seat] ? { lost: true } : {}),
    };
  });
  const stack: string[] = [];
  for (const card of g.table.stack) {
    const detail = Object.values(g.stack).find((d) => d.kind === "spell" && d.card === card.id);
    const o = wobject(g, card, "stack", detail?.face ?? 0);
    objects[o.id] = uncounterable(g, card) ? { ...o, uncounterable: true } : o;
    stack.push(o.id);
  }
  // T-182b: copies of spells (CR 707.10) have no card: they are stack objects with their stack id, the copied
  // spell's characteristics and their own controller (a copy may have another colour, Fork).
  for (const d of Object.values(g.stack)) {
    if (d.kind !== "spell" || !d.copy || !Object.hasOwn(g.cards, d.oracleId)) continue;
    const pseudo: TableCard = {
      id: -1,
      owner: d.controller,
      controller: d.controller,
      face: { oracleId: d.oracleId, name: d.name },
      token: false,
      commander: null,
      tapped: false,
      faceDown: false,
      counters: {},
      attachedTo: null,
    };
    const o = wobject(g, pseudo, "stack", d.face);
    // CR 707.10: the copy has the copied spell's abilities, "This spell can't be countered" too.
    objects[d.id] = {
      ...o,
      id: d.id,
      ...(d.colours !== undefined ? { colours: d.colours } : {}),
      ...(uncounterable(g, pseudo) ? { uncounterable: true } : {}),
    };
    stack.push(d.id);
  }
  const active = g.turn ? g.turn.turn.active : pid(g.table.active);
  return {
    players,
    objects,
    battlefield,
    stack,
    activePlayer: active,
    nextId: 1,
    ...(rt.monarch !== undefined ? { monarch: rt.monarch } : {}),
    ...(rt.combatPrevented !== undefined && rt.combatPrevented === now
      ? { combatDamagePrevented: true }
      : {}),
    // T-183a: "if you were the starting player", "your first, second, or third turn of the game".
    ...(g.turn ? { startingPlayer: g.turn.startingPlayer, turnsTaken: g.turn.turnsTaken } : {}),
  };
}

/** T-183a, CR 614.12: what the controller chose as the permanent entered, as the interpreter reads it. */
function chosenOf(g: GameState, id: number): fx.WObject["chosen"] | undefined {
  const c = info(g, id)?.chosen;
  if (!c) return undefined;
  const { player, ...rest } = c;
  return player === undefined ? rest : { ...rest, player: pid(player) };
}

/** CR 101.2: a spell on the stack (a copy included, T-182b) that says "This spell can't be countered." */
export function stackUncounterable(g: GameState, d: StackDetail): boolean {
  if (d.kind !== "spell" || !Object.hasOwn(g.cards, d.oracleId)) return false;
  const data = g.cards[d.oracleId];
  return (
    data !== undefined &&
    parsedAbilities(data).some(
      (a) => a.kind === "Static" && a.effect.kind === "CantBeCountered" && a.effect.spells === undefined,
    )
  );
}

/** CR 101.2: "This spell can't be countered." on the spell itself. */
function uncounterable(g: GameState, card: TableCard): boolean {
  const data = cardData(g, card);
  if (!data) return false;
  return parsedAbilities(data).some(
    (a) => a.kind === "Static" && a.effect.kind === "CantBeCountered" && a.effect.spells === undefined,
  );
}

/** Keyed by the card data object: a game's `cards` record keeps its objects, and dropped games free theirs. */
const parseMemo = new WeakMap<CompactCard, fx.ParsedCard>();

/** parseCard, cached per card data object (T-166 parses are pure). */
export function parsedCard(card: CompactCard): fx.ParsedCard {
  const hit = parseMemo.get(card);
  if (hit) return hit;
  let parsed: fx.ParsedCard;
  try {
    parsed = fx.parseCard(card);
  } catch {
    parsed = { name: card.name, faces: [], partial: true, manual: [card.text] };
  }
  parseMemo.set(card, parsed);
  return parsed;
}

/** The parsed abilities of one face. */
export function parsedAbilities(card: CompactCard, face = 0): readonly fx.Ability[] {
  const p = parsedCard(card);
  return (p.faces[face] ?? p.faces[0])?.abilities ?? [];
}

/** A permanent's Class level (CR 717.2b): what it gained, kept in the runtime's data; 1 otherwise (CR 717.2d). */
export function classLevelOf(g: GameState, id: number): number {
  return readData(g).objects[String(id)]?.classLevel ?? 1;
}

/** CR 717.2a: an ability under a class level bar works only while the Class is at that level or higher. */
export function abilityActive(g: GameState, id: number, a: fx.Ability): boolean {
  return a.classLevel === undefined || a.classLevel <= classLevelOf(g, id);
}
