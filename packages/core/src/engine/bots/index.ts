/**
 * Bot players for the rules engine (T-174): fill empty seats so a pod can playtest with one to three humans.
 * A bot sees only `viewForSeat(state, seat)` plus public card data, picks only among `legalIntents`, and is
 * deterministic for a given seed. See docs/rules/bots.md.
 */
import type { Rng } from "../../sim/rng.ts";
import type { AbilityRuntime } from "../runtime.ts";
import { submit } from "../submit.ts";
import type { GameEvent, GameState, Intent } from "../types.ts";
import { pendingActors } from "../view.ts";
import { basicRank, type Ranked } from "./basic.ts";
import { randomRank } from "./random.ts";
import { type BotSight, sightFor } from "./sight.ts";

export { createRng, type Rng } from "../../sim/rng.ts";
export { archenemy, chooseTargets, playerThreat } from "./basic.ts";
export { type Body, bodyOf, type CardRead, readCard, threatOf } from "./knowledge.ts";
export { handActionsSoFar, manualPlan } from "./manual.ts";
export { type BotSight, sightFor } from "./sight.ts";

/**
 * - random: uniform among the legal intents (fuzzing, a baseline).
 * - basic: Commander heuristics (hands, lands, curve, removal, combat, decisions, simple effects by hand).
 * - threat-aware: basic, plus table politics (focus the archenemy, spare the player weakest to the table).
 */
export type BotLevel = "random" | "basic" | "threat-aware";

export const BOT_LEVELS: readonly BotLevel[] = ["random", "basic", "threat-aware"];

/** Every intent the bot would send now, best first (the runner falls back down the list on a refusal). */
export function botRankSight(s: BotSight, level: BotLevel, rng: Rng): Ranked {
  if (level === "random") return { intents: randomRank(rng, s), note: "Random legal choice." };
  return basicRank(s, { political: level === "threat-aware" });
}

export function botRank(
  state: GameState,
  seat: number,
  level: BotLevel,
  rng: Rng,
  runtime?: AbilityRuntime,
): Ranked {
  return botRankSight(sightFor(state, seat, runtime), level, rng);
}

/** The one intent the bot sends now, or null when the game isn't waiting on this seat. */
export function botChoose(
  state: GameState,
  seat: number,
  level: BotLevel,
  rng: Rng,
  runtime?: AbilityRuntime,
): Intent | null {
  return botRank(state, seat, level, rng, runtime).intents[0] ?? null;
}

export interface BotTurnResult {
  readonly state: GameState;
  /** Intents the engine accepted, in order. */
  readonly sent: readonly Intent[];
  readonly events: readonly GameEvent[];
  /** Why the bot did what it did (one line per accepted intent), for the table log. */
  readonly notes: readonly string[];
  readonly refusals: number;
  /**
   * done: the game no longer waits on this seat; ended: the game is over; cap: the step cap was hit;
   * stuck: every ranked intent was refused (should not happen: the host can fall back to concede/pass).
   */
  readonly stop: "done" | "ended" | "cap" | "stuck";
}

const SAFE = new Set<Intent["type"]>([
  "passPriority",
  "answerDecision",
  "declareAttackers",
  "declareBlockers",
]);

/**
 * Drives `seat` until the game no longer waits on it (or `maxSteps` accepted intents). Anti-loop guard: the
 * same non-progressing intent (a table action, an ability) is sent at most three times per run; after that the
 * bot falls back to the safe choices (pass, done, no attack).
 */
export function runBotTurn(
  state: GameState,
  seat: number,
  runtime: AbilityRuntime | undefined,
  level: BotLevel,
  rng: Rng,
  maxSteps = 200,
): BotTurnResult {
  let s = state;
  const sent: Intent[] = [];
  const events: GameEvent[] = [];
  const notes: string[] = [];
  const seen = new Map<string, number>();
  let refusals = 0;
  for (let step = 0; step < maxSteps; step++) {
    if (s.phase === "ended") return { state: s, sent, events, notes, refusals, stop: "ended" };
    if (!pendingActors(s).includes(seat)) return { state: s, sent, events, notes, refusals, stop: "done" };
    const ranked = botRank(s, seat, level, rng, runtime);
    let accepted = false;
    for (const intent of ranked.intents) {
      const key = JSON.stringify(intent);
      const times = seen.get(key) ?? 0;
      if (!SAFE.has(intent.type) && times >= 3) continue;
      const r = submit(s, intent, seat, runtime ? { runtime } : {});
      if (!r.ok) {
        refusals++;
        continue;
      }
      seen.set(key, times + 1);
      s = r.state;
      sent.push(intent);
      events.push(...r.events);
      notes.push(intent === ranked.intents[0] ? ranked.note : `Fallback: ${intent.type}.`);
      accepted = true;
      break;
    }
    if (!accepted) return { state: s, sent, events, notes, refusals, stop: "stuck" };
  }
  return {
    state: s,
    sent,
    events,
    notes,
    refusals,
    stop: s.phase === "ended" ? "ended" : pendingActors(s).includes(seat) ? "cap" : "done",
  };
}

/** How long the UI should wait before showing a bot's move, so humans can follow (ms). */
export function botThinkDelayHint(intent: Intent | null, level: BotLevel): number {
  if (!intent) return 0;
  const scale = level === "random" ? 0.5 : 1;
  const base: Partial<Record<Intent["type"], number>> = {
    passPriority: 150,
    keepHand: 600,
    mulligan: 600,
    playLand: 450,
    castSpell: 800,
    activateAbility: 700,
    declareAttackers: 900,
    declareBlockers: 900,
    answerDecision: 500,
    manual: 350,
  };
  return Math.round((base[intent.type] ?? 300) * scale);
}
