/**
 * A minimal continuous-effects pass (T-172; CR 613 layers 6 and 7c only) for the static abilities the T-166
 * parser reads as data with clear semantics: anthems (P/T and keywords, also "for each"), pumps from resolved
 * effects, cost increases and reductions (CR 601.2f, fed to rules.mana applyCostModifiers by the engine) and
 * flash grants (CR 702.8a), self cost reductions counted over the battlefield. Doublers are in replacements.ts.
 * Everything else
 * (layers 1-5, conditional statics, "can't be blocked" from other permanents) stays with the players.
 */
import * as fx from "../../rules/effects/index.ts";
import type { TableCard } from "../../table/types.ts";
import { cardData } from "../cards.ts";
import { battlefield, info, isLiving, living, pid } from "../core.ts";
import type { ContinuousMods, CostModData, GameState } from "../types.ts";
import { readData, turnNumber } from "./data.ts";
import { abilityActive, parsedAbilities, wobject } from "./world.ts";

interface Board {
  readonly world: fx.EffectWorld;
  readonly cards: readonly TableCard[];
}

/** The battlefield without continuous changes (the base the layers start from). */
function board(g: GameState): Board {
  const cards = battlefield(g.table).filter((c) => isLiving(g, c.controller));
  const bare = { ...g, mods: undefined } as GameState;
  const objects: Record<string, fx.WObject> = {};
  for (const c of cards) objects[String(c.id)] = wobject(bare, c, "battlefield");
  const world: fx.EffectWorld = {
    players: g.table.players.map((p) => ({
      id: pid(p.seat),
      life: p.life,
      counters: p.counters,
      library: [],
      hand: [],
      graveyard: [],
      exile: [],
      manaPool: "",
      ...(g.left[p.seat] ? { lost: true } : {}),
    })),
    objects,
    battlefield: cards.map((c) => String(c.id)),
    stack: [],
    activePlayer: g.turn?.turn.active ?? pid(g.table.active),
    nextId: 1,
  };
  return { world, cards };
}

function abilitiesOn(g: GameState, card: TableCard): readonly fx.Ability[] {
  if (card.faceDown) return [];
  const data = cardData(g, card);
  // CR 717.2a: a Class's higher-level abilities only once it has that level (T-182a).
  return data
    ? parsedAbilities(data, info(g, card.id)?.face ?? 0).filter((a) => abilityActive(g, card.id, a))
    : [];
}

/** Objects a static ability's reference covers. */
function covered(b: Board, ref: fx.Ref, source: TableCard, ctx: fx.EffectContext): string[] {
  if (ref.kind === "Self") return [String(source.id)];
  if (ref.kind === "Attached") return source.attachedTo !== null ? [String(source.attachedTo)] : [];
  if (ref.kind === "All")
    return b.world.battlefield.filter((id) =>
      fx.matchesFilter(b.world, b.world.objects[id] as fx.WObject, ref.filter, ctx),
    );
  return [];
}

/** A characteristic-defining amount the engine can count over the battlefield; null otherwise (T-193). */
function countAmount(b: Board, a: fx.Amount, ctx: fx.EffectContext): number | null {
  if (typeof a === "number") return a;
  const matching = (f: fx.Filter) =>
    b.world.battlefield
      .map((id) => b.world.objects[id] as fx.WObject)
      .filter((o) => fx.matchesFilter(b.world, o, f, ctx));
  if (a.kind === "Count" && a.filter.zone === "battlefield") return matching(a.filter).length;
  if (a.kind === "CountersAmong" && a.filter.zone === "battlefield")
    return matching(a.filter).reduce((n, o) => n + (o.counters[a.counter] ?? 0), 0);
  return null;
}

/** A spell filter the engine can apply from card types alone, or null (left to the players). */
function typeFilter(f: fx.Filter): Pick<CostModData, "types" | "anyTypes" | "notTypes" | "colours"> | null {
  const known = new Set(["zone", "types", "anyTypes", "notTypes", "text", "controller", "colours"]);
  if (Object.keys(f).some((k) => !known.has(k))) return null;
  return {
    ...(f.types ? { types: f.types } : {}),
    ...(f.anyTypes ? { anyTypes: f.anyTypes } : {}),
    ...(f.notTypes ? { notTypes: f.notTypes } : {}),
    ...(f.colours ? { colours: f.colours } : {}),
  };
}

function seatsFor(g: GameState, controller: number, who: "you" | "opponents" | "each"): number[] {
  const all = living(g);
  return who === "you" ? [controller] : who === "opponents" ? all.filter((s) => s !== controller) : all;
}

/** CR 613: P/T changes and keywords per permanent, cost modifiers and flash grants for the current board. */
export function continuousMods(g: GameState): ContinuousMods | undefined {
  if (g.phase !== "playing") return undefined;
  const b = board(g);
  const pt: Record<string, { power: number; toughness: number }> = {};
  const keywords: Record<string, string[]> = {};
  const costs: CostModData[] = [];
  const flash: Omit<CostModData, "kind" | "mana">[] = [];
  const types: Record<string, string[]> = {};
  const active = g.turn?.turn.active;
  const add = (id: string, p: number, t: number, kws: readonly string[]) => {
    if (p !== 0 || t !== 0) {
      const cur = pt[id] ?? { power: 0, toughness: 0 };
      pt[id] = { power: cur.power + p, toughness: cur.toughness + t };
    }
    if (kws.length > 0)
      keywords[id] = [...new Set([...(keywords[id] ?? []), ...kws.map((k) => k.toLowerCase())])];
  };
  for (const card of b.cards) {
    for (const a of abilitiesOn(g, card)) {
      if (a.kind !== "Static") continue;
      // T-193: "During your turn, ~ has hexproof" (Avatar Kyoshi): whose turn it is is known; other conditions
      // stay with the players.
      if (a.condition !== undefined) {
        const c = a.condition.kind;
        if (c !== "YourTurn" && c !== "NotYourTurn") continue;
        if ((active === pid(card.controller)) !== (c === "YourTurn")) continue;
      }
      const e = a.effect;
      const ctx: fx.EffectContext = { controller: pid(card.controller), source: String(card.id) };
      if (e.kind === "Anthem" && !e.goaded) {
        const n = e.per
          ? b.world.battlefield.filter((id) =>
              fx.matchesFilter(b.world, b.world.objects[id] as fx.WObject, e.per as fx.Filter, ctx),
            ).length
          : 1;
        for (const id of covered(b, e.what, card, ctx)) add(id, e.power * n, e.toughness * n, e.keywords);
      } else if (e.kind === "CostIncrease" || e.kind === "CostReduction") {
        const f = typeFilter(e.spells);
        if (!f || e.amount <= 0) continue;
        costs.push({
          seats: seatsFor(g, card.controller, e.who),
          kind: e.kind === "CostIncrease" ? "increase" : "reduce",
          mana: `{${e.amount}}`,
          ...f,
          source: card.face.name,
        });
      } else if (e.kind === "AddTypes") {
        // T-193, layer 4 (CR 613.1d): "Nontoken artifacts you control are lands in addition to their other types".
        for (const id of covered(b, e.what, card, ctx))
          types[id] = [...new Set([...(types[id] ?? []), ...e.types])];
      } else if (e.kind === "CharacteristicPT" && e.power !== undefined && e.toughness === undefined) {
        // T-193, layer 7a (CR 604.3): "~'s power is equal to the number of +1/+1 counters on lands you control".
        const n = countAmount(b, e.power, ctx);
        const printed = b.world.objects[String(card.id)]?.power ?? 0;
        if (n !== null) add(String(card.id), n - printed, 0, []);
      } else if (e.kind === "CastAsThoughFlash") {
        const f = typeFilter(e.spells);
        if (f) flash.push({ seats: [card.controller], ...f, source: card.face.name });
      }
    }
  }
  // CR 601.2f: "This spell costs {1} less to cast for each creature on the battlefield" (generic mana, counted
  // over the battlefield) on cards in hands and command zones. Other amounts stay with the players.
  for (const p of g.table.players) {
    if (!isLiving(g, p.seat)) continue;
    for (const card of [...p.zones.hand, ...p.zones.command]) {
      const data = cardData(g, card);
      if (!data) continue;
      for (const a of parsedAbilities(data, 0)) {
        if (a.kind !== "Static" || a.effect.kind !== "SelfCostReduction" || a.condition !== undefined)
          continue;
        const amount = a.effect.amount;
        if (typeof amount !== "object" || amount.kind !== "Count" || amount.filter.zone !== "battlefield")
          continue;
        const ctx: fx.EffectContext = { controller: pid(p.seat), source: String(card.id) };
        const n = b.world.battlefield.filter((id) =>
          fx.matchesFilter(b.world, b.world.objects[id] as fx.WObject, amount.filter, ctx),
        ).length;
        if (n > 0)
          costs.push({
            seats: [p.seat],
            kind: "reduce",
            mana: `{${Math.min(n, 99)}}`,
            card: card.id,
            source: card.face.name,
          });
      }
    }
  }
  // Pumps from resolved effects ("gets +3/+3 until end of turn"), CR 613.4c.
  const now = turnNumber(g);
  for (const [id, st] of Object.entries(readData(g).objects)) {
    if (!b.world.objects[id]) continue;
    for (const p of st.pumps ?? []) {
      if (p.duration === "EndOfTurn" && p.turn !== now) continue;
      add(id, p.power, p.toughness, p.keywords);
    }
  }
  const prevent = readData(g).combatPrevented === now;
  if (
    Object.keys(pt).length === 0 &&
    Object.keys(keywords).length === 0 &&
    costs.length === 0 &&
    flash.length === 0 &&
    Object.keys(types).length === 0 &&
    !prevent
  )
    return undefined;
  return {
    pt,
    keywords,
    costs,
    flash,
    ...(Object.keys(types).length > 0 ? { types } : {}),
    ...(prevent ? { preventCombatDamage: true } : {}),
  };
}
