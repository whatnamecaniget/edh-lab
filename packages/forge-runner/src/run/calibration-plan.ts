/**
 * The plan of a calibration run (`forge-calibrate.yml`, T-084): only calibration pods, each archetype deck against
 * the three do-nothing decks (T-075), so the nightly spends all of its budget on the gauntlet.
 *
 * - Several games per Forge process (`-n`, default 5): one JVM start (~10-14 s on a runner) serves them all.
 *   Games of one process are independent shuffles from the pod's seed; only who starts depends on the previous
 *   game (Forge lets a loser of it start), which does not change own-turn metrics in a 4-player game because
 *   nobody skips the first draw (CR 103.8c). docs/forge-notes.md has the probe.
 * - A short clock (default 60 s): a calibration game against idle opponents usually ends by a win long before
 *   it; the clock only cuts the slowest AI turns, after own turn 7 (the report's horizon) in the local probe.
 * - Pods go round by round (every deck's first pod, then every deck's second pod, …), each round's deck order
 *   shifted by one, so the pods a shard stripe plays first cover many decks and a shard that runs out of time
 *   cuts every deck about equally.
 */
import { deriveSeed, type Gauntlet, type PodPlan } from "@edh-lab/core";
import { DO_NOTHING_IDS, doNothingDecks } from "./decks.ts";
import {
  CALIBRATION_CLOCK_SEC,
  CALIBRATION_GAMES_PER_POD,
  type NightPlanOutput,
  nightSeed,
  shardCount,
} from "./plan.ts";
import { PLAN_SCHEMA } from "./types.ts";

/**
 * Forge games asked per deck (T-086; 40 before): 3x the first run's, so each deck's own intervals are ~1.7x
 * narrower and the pooled ones lose most of their per-deck noise. 30 decks x 120 = 3,600 games = 6 shards of
 * ~77 min at the measured cost (docs/forge-notes.md).
 */
export const DEFAULT_CALIBRATION_GAMES_PER_DECK = 120;
/** Seed stream of calibration runs, apart from the nightly's request (1), calibration (2) and round robin (3). */
const CALIBRATION_RUN_STREAM = 4;

export interface CalibrationPlanInput {
  /** ISO date (YYYY-MM-DD); pod ids are `<night>-c0001` …. */
  night: string;
  archetypes: Gauntlet;
  /** Games asked per deck (rounded up to whole pods), default DEFAULT_CALIBRATION_GAMES_PER_DECK. */
  gamesPerDeck?: number;
  /** Games per Forge process (`-n`), default CALIBRATION_GAMES_PER_POD. */
  gamesPerPod?: number;
  /** Forge's per-game clock (`-c`), default CALIBRATION_CLOCK_SEC. */
  clockSec?: number;
  maxShards: number;
  /** Calibration games one shard finishes in its time budget. */
  shardCapacity: number;
  /** Seed override (default: from the night's date). */
  seed?: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const whole = (v: number, what: string): number => {
  if (!Number.isInteger(v) || v < 1) throw new Error(`${what} must be a whole number >= 1: ${v}`);
  return v;
};

/** `items` turned left by `k` (k may exceed the length). */
const rotate = <T>(items: readonly T[], k: number): T[] => {
  const n = items.length;
  const s = ((k % n) + n) % n;
  return [...items.slice(s), ...items.slice(0, s)];
};

/** Builds a calibration-only plan. Pure: same input, same plan. */
export function buildCalibrationPlan(input: CalibrationPlanInput): NightPlanOutput {
  const { night } = input;
  if (!DATE.test(night)) throw new Error(`night must be YYYY-MM-DD, got ${night}`);
  const decks = input.archetypes.decks;
  if (decks.length === 0) throw new Error("calibration: no archetype decks to calibrate");
  const perDeck = whole(input.gamesPerDeck ?? DEFAULT_CALIBRATION_GAMES_PER_DECK, "gamesPerDeck");
  const gpp = whole(input.gamesPerPod ?? CALIBRATION_GAMES_PER_POD, "gamesPerPod");
  const clockSec = whole(input.clockSec ?? CALIBRATION_CLOCK_SEC, "clockSec");
  const rounds = Math.ceil(perDeck / gpp);
  const seed = deriveSeed(input.seed ?? nightSeed(night), CALIBRATION_RUN_STREAM);

  const pods: PodPlan[] = [];
  const order = decks.map((_, i) => i);
  for (let r = 0; r < rounds; r++) {
    for (const d of rotate(order, r)) {
      const n = pods.length + 1;
      pods.push({
        id: `${night}-c${String(n).padStart(4, "0")}`,
        // The deck sits at seat (round + deck index) mod 4: every seat over its pods.
        seats: rotate([(decks[d] as Gauntlet["decks"][number]).id, ...DO_NOTHING_IDS], -(r + d)),
        seed: deriveSeed(seed, n),
      });
    }
  }
  const games = pods.length * gpp;
  const shards = shardCount(games, input.shardCapacity, input.maxShards);
  const warnings: string[] = [];
  if (games > shards * input.shardCapacity) {
    warnings.push(
      `the plan has ${games} calibration games but ${shards} shards finish about ${shards * input.shardCapacity}: the last rounds are skipped`,
    );
  }
  return {
    plan: {
      schema: PLAN_SCHEMA,
      night,
      gamesPerPod: gpp,
      clockSec,
      shards,
      games,
      pods,
      sample: [],
      calibration: pods.map((p) => p.id),
      calibrationGamesPerPod: gpp,
      calibrationClockSec: clockSec,
      warnings,
    },
    decks: { ...input.archetypes, decks: [...decks, ...doNothingDecks()] },
  };
}
