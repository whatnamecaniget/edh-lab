/**
 * State-based actions (CR 704) over the table: the SBA module (T-163) checks a view the engine builds; the
 * engine performs the results on the table, asks players for the choices (legend rule, commander to the
 * command zone) and removes players who lost.
 */
import * as sba from "../rules/sba/index.ts";
import type { TableCard } from "../table/types.ts";
import { cardData, liveCharacteristics, modsOf, sbaTraits } from "./cards.ts";
import {
  addDecision,
  battlefield,
  type Ctx,
  eliminateTogether,
  emit,
  info,
  isLiving,
  locate,
  pid,
  seatOf,
  set,
  tbl,
} from "./core.ts";
import type { GameState, LeftInfo } from "./types.ts";

const ATTACHMENT = new Set(["Aura", "Equipment", "Fortification"]);

function permanentOf(g: GameState, card: TableCard): sba.SbaPermanent {
  const data = cardData(g, card);
  const rec = info(g, card.id);
  const face = rec?.face ?? 0;
  // T-193: an animation effect makes it a creature with base P/T (an earthbended land is a 0/0, CR 704.5f).
  const ch = liveCharacteristics(g, card, face);
  const traits = data && !card.faceDown ? sbaTraits(data, face) : null;
  const subtypes = card.faceDown ? [] : ch.subtypes;
  const types = card.faceDown ? ["Creature"] : ch.types.filter((t) => t !== "Battle");
  const plus = (card.counters["+1/+1"] ?? 0) - (card.counters["-1/-1"] ?? 0) + modsOf(g, card.id).toughness;
  const baseToughness = card.faceDown ? 2 : ch.toughness;
  const isAttachment = subtypes.some((s) => ATTACHMENT.has(s));
  const enchantsPlayer = traits?.enchant?.some((e) => e.target === "player") ?? false;
  const attachedTo =
    card.attachedTo !== null
      ? { kind: "permanent" as const, id: String(card.attachedTo) }
      : isAttachment && subtypes.includes("Aura") && !enchantsPlayer
        ? null
        : undefined;
  return {
    id: String(card.id),
    name: card.faceDown ? "" : ch.name,
    owner: pid(card.owner),
    controller: pid(card.controller),
    types,
    subtypes,
    supertypes: card.faceDown ? [] : ch.supertypes,
    colors: card.faceDown ? "" : ch.colours,
    ...(baseToughness !== undefined && types.includes("Creature") ? { toughness: baseToughness + plus } : {}),
    damage: rec?.damage ?? 0,
    ...(rec?.deathtouched ? { deathtouchDamaged: true } : {}),
    ...(traits?.indestructible ? { indestructible: true } : {}),
    // CR 306.5c, 704.5i: the table drops a counter kind at 0; a planeswalker that had loyalty now has 0.
    counters:
      rec?.hadLoyalty && card.counters.loyalty === undefined
        ? { ...card.counters, loyalty: 0 }
        : card.counters,
    ...(traits?.counterLimits ? { counterLimits: traits.counterLimits } : {}),
    ...(attachedTo !== undefined ? { attachedTo } : {}),
    ...(traits?.enchant && !enchantsPlayer ? { enchant: traits.enchant } : {}),
    ...(traits?.umbraArmor ? { umbraArmor: true } : {}),
    isToken: card.token,
    isCommander: card.commander !== null,
    timestamp: rec?.since ?? 0,
    ...(traits?.finalChapter ? { finalChapter: traits.finalChapter } : {}),
    ...(traits?.legendRuleExemption ? { legendRuleExemption: traits.legendRuleExemption } : {}),
    ...(traits?.legendRuleExemptionUnparsed ? { exemptFromLegendRule: true } : {}),
    tapped: card.tapped,
  };
}

/** A permanent its controller controls that says "You can't lose the game." (T-180), or null. */
function cantLose(g: GameState, seat: number): string | null {
  for (const card of battlefield(g.table)) {
    if (card.controller !== seat || card.faceDown) continue;
    const data = cardData(g, card);
    if (data && /(?:^|\n)You can't lose the game\b/.test(data.text)) return card.face.name;
  }
  return null;
}

/** The SBA module's picture of the game: living players, permanents, commanders in graveyards and exile. */
export function sbaView(g: GameState): sba.SbaView {
  const t = g.turn;
  const active = t ? seatOf(t.turn.active) : 0;
  const order = g.names.map((_, i) => (active + i) % g.names.length);
  const players: sba.SbaPlayer[] = order
    .filter((s) => isLiving(g, s))
    .map((s) => {
      const p = g.table.players[s];
      const commanderDamage: Record<string, number> = {};
      for (const [from, row] of (p?.commanderDamage ?? []).entries()) {
        for (const [i, d] of row.entries()) if (d > 0) commanderDamage[`${from}:${i}`] = d;
      }
      return {
        id: pid(s),
        life: p?.life ?? 0,
        poison: p?.counters.poison ?? 0,
        ...(p?.drewFromEmpty ? { drewFromEmptyLibrary: true } : {}),
        commanderDamage,
        // CR 101.2: "You can't lose the game" (Platinum Angel): the SBA module reports no loss at all, so the
        // check is a no-op instead of a loss the engine would have to skip on every check (T-180).
        ...(cantLose(g, s) ? { cantLose: true } : {}),
      };
    });
  const permanents = battlefield(g.table)
    .filter((card) => isLiving(g, card.controller))
    .map((card) => permanentOf(g, card));
  const cards: sba.SbaCard[] = [];
  for (const p of g.table.players) {
    if (!isLiving(g, p.seat)) continue;
    for (const zone of ["graveyard", "exile"] as const) {
      for (const card of p.zones[zone]) {
        if (card.commander === null) continue;
        cards.push({
          id: String(card.id),
          owner: pid(card.owner),
          zone,
          name: card.face.name,
          isCommander: true,
          enteredSinceLastCheck: !g.commandersSeen.includes(card.id),
        });
      }
    }
  }
  return {
    players,
    activePlayer: isLiving(g, active) ? pid(active) : null,
    turnOwner: pid(active),
    permanents,
    cards,
  };
}

const LOSS: Record<string, LeftInfo["reason"]> = {
  life: "life",
  "empty-library": "empty-library",
  poison: "poison",
  "commander-damage": "commander-damage",
  conceded: "conceded",
};

function commandersInGraveyardOrExile(g: GameState): number[] {
  const out: number[] = [];
  for (const p of g.table.players)
    for (const zone of ["graveyard", "exile"] as const)
      for (const card of p.zones[zone]) if (card.commander !== null) out.push(card.id);
  return out;
}

/**
 * One SBA check (CR 704.3): performs every action that applies at once and queues the choices. Returns true
 * when it did something (the caller checks again), false at a fixpoint.
 */
export function checkSba(c: Ctx): boolean {
  if (c.g.ruleMode === "off" || c.g.phase !== "playing") return false;
  const view = sbaView(c.g);
  const actions = sba.checkStateBasedActions(view);
  if (actions.length === 0) {
    const seen = commandersInGraveyardOrExile(c.g);
    const clear = Object.values(c.g.permanents).some((p) => p.deathtouched);
    if (clear || seen.join() !== c.g.commandersSeen.join()) {
      const permanents = clear
        ? Object.fromEntries(
            Object.entries(c.g.permanents).map(([k, v]) => [
              k,
              v.deathtouched ? { ...v, deathtouched: false } : v,
            ]),
          )
        : c.g.permanents;
      set(c, { commandersSeen: seen, permanents });
    }
    return false;
  }
  const choices = actions.filter(
    (a): a is sba.SbaChoice =>
      a.kind === "choose-legend" || a.kind === "choose-protector" || a.kind === "command-zone-option",
  );
  const plain = actions.filter((a) => !choices.includes(a as sba.SbaChoice) && a.kind !== "set-protector");
  let did = false;
  if (plain.length > 0) {
    const r = sba.applySbaActions(view, plain);
    perform(c, r.events);
    did = true;
  }
  for (const ch of choices) {
    if (ch.kind === "choose-legend") {
      const seat = seatOf(ch.player);
      if (c.g.decisions.some((d) => d.kind === "legend" && d.seat === seat && d.name === ch.name)) continue;
      addDecision(c, {
        kind: "legend",
        seat,
        cr: "704.5j",
        title: `Legend rule: keep one ${ch.name}`,
        name: ch.name,
        options: ch.permanents.map(Number),
      });
      did = true;
    } else if (ch.kind === "command-zone-option") {
      const seat = seatOf(ch.player);
      const card = Number(ch.card);
      if (c.g.decisions.some((d) => d.kind === "commanderZone" && d.card === card)) continue;
      addDecision(c, {
        kind: "commanderZone",
        seat,
        cr: "903.9a",
        title: `Move ${locate(c.g.table, card)?.card.face.name ?? "your commander"} to the command zone?`,
        card,
        from: ch.from,
      });
      did = true;
    }
  }
  // "Since the last check" (CR 704.6d): commanders this check saw are now seen; one put there by this very
  // check (a commander destroyed just now) has a new id and is asked about at the next check.
  set(c, { commandersSeen: view.cards.map((x) => Number(x.id)) });
  return did;
}

/** Carries out the SBA module's events on the table; losses go through the engine's leaving procedure. */
function perform(c: Ctx, events: readonly sba.SbaEvent[]): void {
  const toGraveyard: number[] = [];
  /** CR 704.5s, 715.4: the Saga's controller sacrifices it (CR 701.21a): its leaves event says so. */
  const sacrificed: number[] = [];
  const losers: { seat: number; reason: LeftInfo["reason"]; cr: string }[] = [];
  for (const e of events) {
    if (e.type === "zone-change" && e.from === "battlefield" && e.to === "graveyard") {
      const id = Number(e.object);
      if (locate(c.g.table, id)?.zone === "battlefield") {
        toGraveyard.push(id);
        if (e.rule === "704.5s") sacrificed.push(id);
      }
      emit(c, e.dies ? "dies" : "graveyard", `${e.name || "A permanent"} is put into the graveyard.`, {
        cr: e.rule,
      });
    } else if (e.type === "unattached") {
      const id = Number(e.permanent);
      if (locate(c.g.table, id)?.zone === "battlefield") {
        tbl(c, { type: "attach", card: id, to: null }, c.g.table.players[0] ? 0 : 0);
        emit(c, "unattached", "An attachment falls off.", { cr: e.rule });
      }
    } else if (e.type === "counters-removed") {
      const id = Number(e.permanent);
      const w = locate(c.g.table, id);
      if (w?.zone !== "battlefield") continue;
      for (const [kind, n] of Object.entries(e.counters)) {
        if (n > 0) tbl(c, { type: "counter", target: { card: id }, kind, delta: -n }, w.card.controller);
      }
      emit(c, "counters", "+1/+1 and -1/-1 counters cancel out.", { cr: e.rule });
    } else if (e.type === "destruction-replaced") {
      const id = Number(e.permanent);
      const rec = info(c.g, id);
      if (rec)
        set(c, {
          permanents: { ...c.g.permanents, [String(id)]: { ...rec, damage: 0, deathtouched: false } },
        });
      emit(
        c,
        "replaced",
        `Destruction replaced by ${e.by === "umbra-armor" ? "umbra armor" : "regeneration"}.`,
        { cr: e.by === "umbra-armor" ? "702.89a" : "701.19a" },
      );
    } else if (e.type === "player-lost") {
      const reason = LOSS[e.reasons[0] ?? "life"] ?? "life";
      losers.push({ seat: seatOf(e.player), reason, cr: e.rules[0] ?? "704.5a" });
    }
  }
  // One move: they leave at the same time (CR 704.3), the Sagas among them sacrificed.
  if (toGraveyard.length > 0)
    tbl(c, { type: "move", cards: toGraveyard, to: { zone: "graveyard" } }, 0, { sacrifice: sacrificed });
  const turnNo = c.g.turn?.turn.number ?? 0;
  // CR 704.3: they lose at the same time; with nobody left it is a draw (CR 104.4a).
  if (c.g.phase === "playing")
    eliminateTogether(
      c,
      losers.map((l) => ({ seat: l.seat, why: { reason: l.reason, turn: turnNo, cr: l.cr } })),
    );
}
