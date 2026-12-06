/**
 * Shapes of a nightly Forge run: the plan the `plan` CLI writes, what one shard writes, and the files the
 * `merge` step publishes to the `data` branch (`forge/`). File formats agreed with T-078 (apps/web/src/lib/forge).
 */
import type { PodPlan, PodResult } from "@edh-lab/core";
import type { AiSetting } from "./ai.ts";

export const PLAN_SCHEMA = 1;
export const RESULTS_SCHEMA = 1;
/** Cap on warnings kept per shard and per night summary. */
export const MAX_WARNINGS = 200;
/** Cap on replay warnings (`replay not written`), kept apart so they never crowd out game warnings. */
export const MAX_REPLAY_WARNINGS = 50;

/** `plan.json`: the pods of one night, how many shards play them, and which pods keep their logs. */
export interface NightPlan {
  schema: number;
  /** ISO date (YYYY-MM-DD) of the night; every pod id starts with it. */
  night: string;
  /** Games Forge plays per pod (`-n`): one JVM start serves them all (same decks and seats). */
  gamesPerPod: number;
  /** Forge's per-game clock (`-c`, seconds). */
  clockSec: number;
  /** Matrix jobs that play the plan; shard i plays `stripeShards(pods, shards)[i]`. */
  shards: number;
  /** Games the plan plays (pods x gamesPerPod). */
  games: number;
  pods: PodPlan[];
  /** Pod ids whose verbose logs are kept for the replay viewer (a deterministic spread over the plan). */
  sample: string[];
  /** Pod ids of calibration pods (a deck against three do-nothing decks); never part of the win rates. */
  calibration: string[];
  /**
   * Games per calibration pod (`-n`, 5 since T-084): the games of one process are independent shuffles from the
   * pod's `-s` seed (docs/forge-notes.md).
   */
  calibrationGamesPerPod: number;
  /** Forge's clock for calibration pods (60 s since T-084; T-075 used 300 s). */
  calibrationClockSec: number;
  warnings: string[];
  /** Present when the request had `purpose: "optimise"` (T-094) and its pods were planned. */
  optimise?: OptimisePlan;
}

/** One deck of an optimiser experiment: the request deck's id and its core `deckKey`. */
export interface OptimiseArm {
  id: string;
  key: string;
  /** The request's first deck is the baseline, the others are variants. */
  role: "baseline" | "variant";
  /** The deck's AI setting (T-110), when the request gave one; `key` then carries it too (`armKey`). */
  ai?: AiSetting;
}

/**
 * The optimiser block of a night (T-094). Each group is one opponent arrangement (three archetype decks in fixed
 * seats, one Forge seed) played once by every arm: `groups[g][i]` is the pod id of `arms[i]`. So every arm meets
 * the same opponents in the same seats with the same seed, in the same number of games.
 */
export interface OptimisePlan {
  arms: OptimiseArm[];
  groups: string[][];
  /** Games each arm plays when every group is played (groups x gamesPerPod). */
  gamesPerArm: number;
}

/** One finished (or timed-out) game: core's `PodResult` plus wall time. `podId` is `<pod id>-g<n>`. */
export interface GameRecord extends PodResult {
  /** Milliseconds the game took (Forge's own figure; for a killed process, its share of the wall time). */
  ms: number;
  /** Seat that took turn 1 (Forge picks it at random, seeded), when the log shows it. */
  firstSeat?: number;
  /**
   * Finishing place per seat (1..n, the winner 1st) from the game log (T-121b, parser `placements`); absent
   * when the log could not tell (quiet output, unreadable result, a game killed by the wall clock).
   */
  placements?: number[];
  /**
   * AI setting per seat (null: Forge's default), only when a seat of the pod had one (T-110): what Forge was
   * started with (`-a` / `-mc`).
   */
  ai?: (AiSetting | null)[];
}

export interface PodFailure {
  podId: string;
  /** Attempts made (2 when the retry also failed). */
  attempts: number;
  exitCode: number | null;
  message: string;
  /** Last lines of stderr, for the run log. */
  stderrTail: string;
}

export interface ShardResult {
  /** Pods in this shard's plan. */
  pods: number;
  /** Pods started (the rest were skipped because the time budget ran out). */
  played: number;
  /** Ids of pods never started (time budget). */
  skipped: string[];
  /** Game records written to results.jsonl, timeouts included. */
  games: number;
  /** Games with no winner because a clock (Forge's `-c` or our wall-clock limit) stopped them. */
  timeouts: number;
  /** Pods that crashed once and were run again. */
  retries: number;
  failures: PodFailure[];
  /** Card names Forge did not recognise, each with the deck ids that list it. */
  unknownCards: Record<string, string[]>;
  /** Paths (relative to outDir) of the kept gzip logs: `logs/<pod id>.log.gz`. */
  logs: string[];
  /** Paths (relative to outDir) of the replays written (option `replays`): `replays/<game id>.json.gz`. */
  replays: string[];
  /**
   * Parser warnings (`<pod id>: …`), at most `MAX_WARNINGS`: texts Forge printed that the parser does not know;
   * then replay warnings, at most `MAX_REPLAY_WARNINGS` (own cap).
   */
  warnings: string[];
  /** Wall-clock ms of the whole shard. */
  ms: number;
  results: GameRecord[];
}

/** `forge/latest.json` (read by apps/web/src/lib/forge/results.ts). */
export interface LatestFile {
  schema: number;
  date: string;
  resultsFile: string;
  summary: { games: number; msPerGame: number; timeouts: number; unknownCards: string[] };
}
