/**
 * A minimal continuous-effects pass (T-172; CR 613 layers 6 and 7c only) for the static abilities the T-166
 * parser reads as data with clear semantics: anthems (P/T and keywords, also "for each"), pumps from resolved
 * effects, cost increases and reductions (CR 601.2f, fed to rules.mana applyCostModifiers by the engine) and
 * flash grants (CR 702.8a). Doublers (CR 614.1a) are applied as tokens and counters are made. Everything else
 * (layers 1-5, conditional statics, "can't be blocked" from other permanents) stays with the players.
 */
import * as fx from "../../rules/effects/index.ts";
import type { TableCard } from "../../table/types.ts";
import { cardData } from "../cards.ts";
import { battlefield, info, isLiving, living, pid } from "../core.ts";
import type { ContinuousMods, CostModData, GameState } from "../types.ts";
import { readData, turnNumber } from "./data.ts";
import { parsedAbilities, wobject } from "./world.ts";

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
  return data ? parsedAbilities(data, info(g, card.id)?.face ?? 0) : [];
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

/** A spell filter the engine can apply from card types alone, or null (left to the players). */
function typeFilter(f: fx.Filter): Pick<CostModData, "types" | "anyTypes" | "notTypes"> | null {
  const known = new Set(["zone", "types", "anyTypes", "notTypes", "text", "controller"]);
  if (Object.keys(f).some((k) => !known.has(k))) return null;
  return {
    ...(f.types ? { types: f.types } : {}),
    ...(f.anyTypes ? { anyTypes: f.anyTypes } : {}),
    ...(f.notTypes ? { notTypes: f.notTypes } : {}),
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
      if (a.kind !== "Static" || a.condition !== undefined) continue;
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
      } else if (e.kind === "CastAsThoughFlash") {
        const f = typeFilter(e.spells);
        if (f) flash.push({ seats: [card.controller], ...f, source: card.face.name });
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
  if (
    Object.keys(pt).length === 0 &&
    Object.keys(keywords).length === 0 &&
    costs.length === 0 &&
    flash.length === 0
  )
    return undefined;
  return { pt, keywords, costs, flash };
}

/** CR 614.1a: tokens created under `seat`'s control: times `factor`, plus `plus` (Doubling Season, …). */
export function tokenFactor(g: GameState, seat: number): { factor: number; plus: number } {
  let factor = 1;
  let plus = 0;
  for (const card of battlefield(g.table)) {
    if (card.controller !== seat) continue;
    for (const a of abilitiesOn(g, card)) {
      if (a.kind !== "Replacement" || a.replacement.kind !== "Modify" || a.replacement.what !== "tokens")
        continue;
      if (a.replacement.mode === "multiply") factor *= a.replacement.factor ?? 2;
      else plus += 1;
    }
  }
  return { factor: Math.min(factor, 64), plus };
}

/** CR 614.1a: counters put on `o`: times `factor`, plus `plus` (Doubling Season, Hardened Scales). */
export function counterFactor(
  g: GameState,
  world: fx.EffectWorld,
  o: fx.WObject,
  counter: string,
): { factor: number; plus: number } {
  let factor = 1;
  let plus = 0;
  for (const card of battlefield(g.table)) {
    if (pid(card.controller) !== o.controller) continue;
    for (const a of abilitiesOn(g, card)) {
      if (a.kind !== "Replacement" || a.replacement.kind !== "Modify" || a.replacement.what !== "counters")
        continue;
      const r = a.replacement;
      if (r.counter !== undefined && r.counter !== counter) continue;
      const ctx: fx.EffectContext = { controller: pid(card.controller), source: String(card.id) };
      if (r.on && !fx.matchesFilter(world, o, r.on, ctx)) continue;
      if (r.mode === "multiply") factor *= r.factor ?? 2;
      else plus += 1;
    }
  }
  return { factor: Math.min(factor, 64), plus };
}
