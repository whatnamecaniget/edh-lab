/**
 * T-193: effects that make a permanent a creature (CR 613.1d layer 4 types, 613.4b layer 7b base P/T, 613.1f
 * layer 6 keywords), kept on the engine's permanent record (`PermanentInfo.animations`): Earthbend (CR 701.66a)
 * from the effects runtime, and the manual "make it a creature" action (intent `animate`) for every animate
 * effect the engine doesn't read (Awaken, Nissa, Animate Land). They end when the permanent leaves (a new object,
 * CR 400.7) or, "until end of turn", in cleanup (CR 514.2). Earthbend's delayed trigger ("When that land dies or
 * is put into exile, return it to the battlefield tapped under your control") is an engine trigger.
 */
import * as turn from "../rules/turn/index.ts";
import type { TableCard } from "../table/types.ts";
import { animationOf, animationTurn, liveCharacteristics } from "./cards.ts";
import {
  type Ctx,
  emit,
  info,
  isLiving,
  locate,
  pid,
  reconcile,
  refuse,
  rule,
  seatName,
  seeCard,
  setInfo,
  tbl,
} from "./core.ts";
import { fireTriggers, runTurn } from "./flow.ts";
import type { RuntimeKit } from "./runtime.ts";
import type { AnimatedView, Animation, GameState, IntentBody, PermanentInfo, StackDetail } from "./types.ts";

/** Base power and toughness the manual action accepts. */
export const MAX_ANIMATE_PT = 99;
/** +1/+1 counters the manual action puts on at most. */
export const MAX_ANIMATE_COUNTERS = 99;

export type AnimationSpec = Omit<Animation, "turn" | "tick">;

/** CR 701.66a: what "earthbend" makes of the land. */
export function earthbendSpec(source: string, seat: number): AnimationSpec {
  return {
    types: ["Creature"],
    power: 0,
    toughness: 0,
    keywords: ["haste"],
    until: "leaves",
    source,
    returnTo: seat,
  };
}

/** The state with one more animation effect on a battlefield permanent (a new timestamp, CR 613.7). */
export function withAnimation(g: GameState, id: number, spec: AnimationSpec): GameState {
  const key = String(id);
  const rec: PermanentInfo | undefined = Object.hasOwn(g.permanents, key) ? g.permanents[key] : undefined;
  if (!rec || locate(g.table, id)?.zone !== "battlefield") return g;
  const tick = g.tick + 1;
  const a: Animation = { ...spec, turn: animationTurn(g), tick };
  return {
    ...g,
    tick,
    permanents: { ...g.permanents, [key]: { ...rec, animations: [...(rec.animations ?? []), a] } },
  };
}

/** CR 514.2: "until end of turn" animation effects end in the cleanup step. */
export function endAnimations(c: Ctx): void {
  const g = c.g;
  let changed = false;
  const permanents: Record<string, PermanentInfo> = {};
  for (const [k, v] of Object.entries(g.permanents)) {
    if (!v.animations?.some((a) => a.until === "turn")) {
      permanents[k] = v;
      continue;
    }
    changed = true;
    const rest = v.animations.filter((a) => a.until !== "turn");
    const { animations: _gone, ...base } = v;
    permanents[k] = rest.length > 0 ? { ...base, animations: rest } : base;
  }
  if (changed) c.g = { ...g, permanents };
}

/** What the animation effects made of each permanent on the battlefield, for the views (public). */
export function animatedView(g: GameState): Record<string, AnimatedView> | undefined {
  const out: Record<string, AnimatedView> = {};
  for (const p of g.table.players)
    for (const card of p.zones.battlefield) {
      if (card.faceDown) continue;
      const a = animationOf(g, card.id);
      if (!a) continue;
      const ch = liveCharacteristics(g, card);
      const list = info(g, card.id)?.animations ?? [];
      out[String(card.id)] = {
        types: [...ch.types],
        power: ch.power ?? null,
        toughness: ch.toughness ?? null,
        keywords: [...a.keywords],
        returns: list.some((x) => x.returnTo !== undefined),
        endOfTurn: list.every((x) => x.until === "turn"),
      };
    }
  return Object.keys(out).length > 0 ? out : undefined;
}

// ----------------------------------------------------------------------------------- the delayed trigger

/** A permanent leaving the battlefield, as the engine saw it before it moved (CR 603.10a). */
export interface LeavingAnimation {
  readonly animations?: readonly Animation[];
}

/**
 * CR 701.66a, 603.7: Earthbend's delayed trigger. When an earthbended land dies (a creature put into a
 * graveyard) or is put into exile, "return it to the battlefield tapped under your control" triggers for the
 * earthbender. `card` is its new id there (none for a token, which ceases to exist: CR 111.7).
 */
export function earthbendReturn(
  c: Ctx,
  e: { readonly card: number; readonly to: string; readonly dies: boolean; readonly lki?: TableCard },
  animations: readonly Animation[] | undefined,
): void {
  if (c.g.ruleMode === "off" || !c.g.turn || c.g.turn.gameOver) return;
  if (e.card <= 0 || !(e.to === "exile" || (e.to === "graveyard" && e.dies))) return;
  // CR 800.4a: a card whose owner left the game is out of the game; nothing comes back.
  if (e.lki && !isLiving(c.g, e.lki.owner)) return;
  const seats = [
    ...new Set(
      (animations ?? []).flatMap((a) =>
        a.until === "leaves" && a.returnTo !== undefined ? [a.returnTo] : [],
      ),
    ),
  ].filter((s) => isLiving(c.g, s));
  if (seats.length === 0) return;
  const name = e.lki?.face.name ?? "The land";
  const text =
    "When that land dies or is put into exile, return it to the battlefield tapped under your control.";
  // Hushbringer-style statics the runtime doesn't apply: the trigger is a reminder (as evoke's, T-182b).
  let checks: readonly { readonly name: string; readonly text: string }[] = [];
  try {
    checks = c.runtime.triggerChecks?.(c.g) ?? [];
  } catch {
    checks = [];
  }
  const why = checks.map((x) => `${x.name}: "${x.text}"`).join("; ");
  runTurn(c, (t) =>
    turn.queueTriggers(
      t,
      seats.map((seat): Parameters<typeof turn.queueTriggers>[1][number] => ({
        controller: pid(seat),
        source: String(e.card),
        name: `${name} (earthbend)`,
        payload:
          checks.length > 0
            ? { text: `${why} — check this trigger: ${text}`, specs: [] }
            : { text, specs: [], data: { engine: "earthbend", card: e.card, seat } },
      })),
    ),
  );
}

/** Resolves Earthbend's delayed trigger: the card, if it's still where it went, returns tapped (CR 701.66a). */
export function resolveEarthbendReturn(c: Ctx, d: StackDetail): boolean {
  const data = d.from === "trigger" ? (d.data as { engine?: unknown; card?: unknown; seat?: unknown }) : null;
  if (data?.engine !== "earthbend") return false;
  const id = typeof data.card === "number" ? data.card : -1;
  const seat = typeof data.seat === "number" ? data.seat : d.controller;
  const w = locate(c.g.table, id);
  // CR 400.7: only the card that went there; if it moved on, it's a new object and stays where it is.
  if (
    (w?.zone === "graveyard" || w?.zone === "exile") &&
    isLiving(c.g, seat) &&
    isLiving(c.g, w.card.owner)
  ) {
    const next = c.g.table.nextId;
    tbl(c, { type: "move", cards: [id], to: { zone: "battlefield", player: seat } }, seat);
    const back = locate(c.g.table, next);
    if (back?.zone === "battlefield") {
      tbl(c, { type: "tap", cards: [next], tapped: true }, seat, { entering: true });
      reconcile(c);
      emit(
        c,
        "earthbend",
        `${back.card.face.name} returns to the battlefield tapped under ${seatName(c.g, seat)}'s control.`,
        { seat, cr: "701.66a" },
      );
      fireTriggers(c, { kind: "enters", card: next, controller: seat, land: true });
    }
  }
  return true;
}

// ------------------------------------------------------------------------------------- the manual action

type AnimateIntent = Extract<IntentBody, { type: "animate" }>;

function describe(i: AnimateIntent, name: string): string {
  const what = `${name} becomes a ${i.power}/${i.toughness} creature${i.haste ? " with haste" : ""} in addition to its other types`;
  const counters = i.counters ? `, with ${i.counters} +1/+1 counter${i.counters === 1 ? "" : "s"}` : "";
  const until = i.until === "turn" ? " until end of turn" : "";
  const back = i.returns ? "; when it dies or is exiled, it returns tapped" : "";
  return `${what}${counters}${until}${back}`;
}

/**
 * T-193: "make a permanent a creature" by hand. In a manual window (any permanent; a window the player asked for
 * reaches only their own, like the table actions, unless an assist-mode override), or with the rules off (your
 * own permanents). Logged as a manual override.
 */
export function animateIntent(c: Ctx, i: AnimateIntent): void {
  const seat = c.actor;
  const g = c.g;
  const off = g.ruleMode === "off";
  const window = g.decisions.find((d) => d.kind === "manual" && d.seat === seat);
  if (!off && window?.kind !== "manual")
    refuse("manual-only", "Making a permanent a creature by hand is for manual windows.");
  const w = seeCard(c, i.card, seat);
  if (w.zone !== "battlefield")
    refuse("wrong-zone", "Only a permanent on the battlefield can become a creature.");
  if (w.card.controller !== seat) {
    if (off) refuse("not-yours", "With the rules off you can only change your own permanents.");
    if (window?.kind === "manual" && window.reason === "request")
      rule(c, false, "not-yours", "A manual action you asked for can only touch your own permanents.");
  }
  const name = w.card.faceDown ? "A face-down permanent" : w.card.face.name;
  const spec: AnimationSpec = {
    types: ["Creature"],
    power: i.power,
    toughness: i.toughness,
    keywords: i.haste ? ["haste"] : [],
    until: i.until ?? "leaves",
    source: "by hand",
    ...(i.returns ? { returnTo: seat } : {}),
  };
  if (!info(c.g, i.card)) {
    if (off) setInfo(c, i.card, { controller: w.card.controller });
    else reconcile(c);
  }
  c.g = withAnimation(c.g, i.card, spec);
  if (!off) reconcile(c);
  emit(c, "manual", `${seatName(c.g, seat)} (by hand): ${describe(i, name)}.`, {
    seat,
    cr: i.returns ? "701.66a" : "613.1d",
    override: true,
  });
  const n = i.counters ?? 0;
  if (n > 0) tbl(c, { type: "counter", target: { card: i.card }, kind: "+1/+1", delta: n }, seat);
  // CR 701.66b: "whenever you earthbend" triggers as the delayed trigger is created.
  if (i.returns && !off) fireTriggers(c, { kind: "bend", player: seat, bend: "earthbend" });
  if (!off) reconcile(c);
}

/** The effects runtime's Earthbend (CR 701.66a): animate the land (before its counters are put on it). */
export function earthbendState(g: GameState, id: number, seat: number, source: string): GameState {
  return withAnimation(g, id, earthbendSpec(source, seat));
}

/** CR 701.66b: "whenever you earthbend" triggers when the delayed trigger is created. */
export function fireEarthbend(kit: RuntimeKit, g: GameState, seat: number): GameState {
  return kit.fire(g, { kind: "bend", player: seat, bend: "earthbend" });
}
