/**
 * Merges the shards of one night into the files published under `forge/` on the `data` branch:
 * - `results-<date>.json.gz`: `{ schema, date, pods, stats, decks }` (pods = game records; stats = core
 *   `mergeResults`; decks = id, name, commanders) — format read by apps/web/src/lib/forge/results.ts;
 * - `latest.json`: `{ schema, date, resultsFile, summary: { games, msPerGame, timeouts, unknownCards } }`;
 * - `summary.json`: the run report (games, ms/game, timeouts, unknown cards with their decks, failures,
 *   skipped pods, seat bias, Forge version);
 * - `calibration-<date>.json.gz` when the night had calibration pods (kept out of the win rates);
 * - `logs/<pod id>.log.gz`: the shards' kept logs, copied as they are;
 * - `replays/<game id>.json.gz`: the shards' replays (T-080), copied as they are.
 * Pure; the CLI does the file work. `pruneList` says which dated files are older than the retention window.
 */
import {
  type Gauntlet,
  type GauntletDeckStats,
  mergeResults,
  type PodResult,
  type SeatBias,
  seatBias,
} from "@edh-lab/core";
import { isCalibrationDeck } from "./decks.ts";
import {
  type GameRecord,
  type LatestFile,
  MAX_REPLAY_WARNINGS,
  MAX_WARNINGS,
  type NightPlan,
  type PodFailure,
  RESULTS_SCHEMA,
  type ShardResult,
} from "./types.ts";

export interface ShardOutput {
  /** `shard.json`: a `ShardResult` without its records (`warnings` may be missing in old files). */
  shard: Omit<ShardResult, "results" | "warnings"> & { warnings?: string[] };
  /** `results.jsonl` records. */
  results: GameRecord[];
}

export interface DeckInfo {
  id: string;
  name: string;
  commanders: string[];
}

export interface ResultsFile {
  schema: number;
  date: string;
  pods: GameRecord[];
  stats: GauntletDeckStats[];
  decks: DeckInfo[];
}

export interface NightSummary {
  schema: number;
  date: string;
  forgeVersion: string | null;
  /** Games recorded (timeouts included, calibration excluded). */
  games: number;
  plannedGames: number;
  /** Mean wall ms per recorded game, timeouts included (what a game costs). */
  msPerGame: number;
  timeouts: number;
  unknownCards: string[];
  /** Unknown card name → deck ids listing it. */
  unknownCardDecks: Record<string, string[]>;
  failures: PodFailure[];
  skippedPods: number;
  retries: number;
  shards: number;
  /** Shard wall-clock minutes, max over shards. */
  maxShardMinutes: number;
  calibrationGames: number;
  seatBias: SeatBias | null;
  warnings: string[];
}

/**
 * `calibration-summary.json` (T-084): what a run's calibration games cost, for tuning forge-calibrate.yml.
 * Shard figures cover every pod of the run (a calibration-only run has nothing else).
 */
export interface CalibrationRunSummary {
  schema: number;
  date: string;
  forgeVersion: string | null;
  /** Calibration games recorded (clock stops included). */
  games: number;
  /** Calibration games the plan asked for. */
  plannedGames: number;
  gamesPerPod: number;
  clockSec: number;
  /** Mean Forge ms per calibration game (its own figure: no JVM start). */
  msPerGame: number;
  /** Calibration games stopped by a clock. */
  timeouts: number;
  shards: number;
  maxShardMinutes: number;
  /**
   * Shard wall minutes summed over shards, per game the shards recorded: x concurrency = the planner's
   * minutes per game (JVM starts and idle tails included).
   */
  shardMinutesPerGame: number;
  /** Calibration pods never started (time budget). */
  skippedPods: number;
  failures: PodFailure[];
}

export interface MergeInput {
  plan: NightPlan;
  decks: Gauntlet;
  shards: readonly ShardOutput[];
  forgeVersion?: string;
}

export interface MergeOutput {
  resultsFile: string;
  results: ResultsFile;
  latest: LatestFile;
  summary: NightSummary;
  calibrationFile: string | null;
  calibration: GameRecord[];
  /** Null when the run had no calibration game. */
  calibrationSummary: CalibrationRunSummary | null;
}

const minutes = (ms: number): number => Math.round(ms / 600) / 100;

function calibrationSummary(
  input: MergeInput,
  calibration: readonly GameRecord[],
  allGames: number,
): CalibrationRunSummary | null {
  if (calibration.length === 0) return null;
  const { plan, shards } = input;
  const calPods = new Set(plan.calibration);
  const shardMs = shards.reduce((s, x) => s + x.shard.ms, 0);
  return {
    schema: RESULTS_SCHEMA,
    date: plan.night,
    forgeVersion: input.forgeVersion ?? null,
    games: calibration.length,
    plannedGames: plan.calibration.length * plan.calibrationGamesPerPod,
    gamesPerPod: plan.calibrationGamesPerPod,
    clockSec: plan.calibrationClockSec,
    msPerGame: mean(calibration.map((r) => r.ms)),
    timeouts: calibration.filter((r) => r.endReason === "timeout").length,
    shards: shards.length,
    maxShardMinutes: minutes(Math.max(0, ...shards.map((s) => s.shard.ms))),
    shardMinutesPerGame: allGames > 0 ? minutes(shardMs / allGames) : 0,
    skippedPods: shards.reduce((n, s) => n + s.shard.skipped.filter((id) => calPods.has(id)).length, 0),
    failures: shards.flatMap((s) => s.shard.failures.filter((f) => calPods.has(f.podId))),
  };
}

const mean = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : Math.round(xs.reduce((s, x) => s + x, 0) / xs.length);

const toPodResult = (r: GameRecord): PodResult => ({
  podId: r.podId,
  seats: r.seats,
  winner: r.winner,
  turns: r.turns,
  endReason: r.endReason,
});

export function mergeNight(input: MergeInput): MergeOutput {
  const { plan } = input;
  const date = plan.night;
  const warnings: string[] = [];
  const seen = new Set<string>();
  const all: GameRecord[] = [];
  for (const s of input.shards) {
    for (const r of s.results) {
      if (seen.has(r.podId)) {
        warnings.push(`${r.podId} came from more than one shard: kept the first`);
        continue;
      }
      seen.add(r.podId);
      all.push(r);
    }
  }
  const calibrationPods = new Set(plan.calibration);
  const isCal = (r: GameRecord): boolean =>
    calibrationPods.has(r.podId.replace(/-g\d+$/, "")) || r.seats.some(isCalibrationDeck);
  const pods = all.filter((r) => !isCal(r));
  const calibration = all.filter(isCal);

  const unknown = new Map<string, Set<string>>();
  for (const s of input.shards) {
    for (const [name, decks] of Object.entries(s.shard.unknownCards)) {
      const set = unknown.get(name) ?? new Set<string>();
      for (const d of decks) set.add(d);
      unknown.set(name, set);
    }
  }
  const unknownNames = [...unknown.keys()].sort();
  const unknownCardDecks = Object.fromEntries(
    unknownNames.map((n) => [n, [...(unknown.get(n) as Set<string>)].sort()]),
  );

  const stats = mergeResults(pods.map(toPodResult));
  const played = new Set(pods.flatMap((r) => r.seats));
  const decks: DeckInfo[] = input.decks.decks
    .filter((d) => played.has(d.id))
    .map((d) => ({ id: d.id, name: d.name, commanders: d.commanders.map((c) => c.name) }));
  const timeouts = pods.filter((r) => r.endReason === "timeout").length;
  const msPerGame = mean(pods.map((r) => r.ms));
  const resultsFile = `results-${date}.json.gz`;
  return {
    resultsFile,
    results: { schema: RESULTS_SCHEMA, date, pods, stats, decks },
    latest: {
      schema: RESULTS_SCHEMA,
      date,
      resultsFile,
      summary: { games: pods.length, msPerGame, timeouts, unknownCards: unknownNames },
    },
    summary: {
      schema: RESULTS_SCHEMA,
      date,
      forgeVersion: input.forgeVersion ?? null,
      games: pods.length,
      plannedGames: plan.games,
      msPerGame,
      timeouts,
      unknownCards: unknownNames,
      unknownCardDecks,
      failures: input.shards.flatMap((s) => s.shard.failures),
      skippedPods: input.shards.reduce((n, s) => n + s.shard.skipped.length, 0),
      retries: input.shards.reduce((n, s) => n + s.shard.retries, 0),
      shards: input.shards.length,
      maxShardMinutes: minutes(Math.max(0, ...input.shards.map((s) => s.shard.ms))),
      calibrationGames: calibration.length,
      seatBias: pods.length > 0 ? seatBias(pods.map(toPodResult)) : null,
      warnings: [...plan.warnings, ...warnings, ...input.shards.flatMap((s) => s.shard.warnings ?? [])].slice(
        0,
        MAX_WARNINGS + MAX_REPLAY_WARNINGS,
      ),
    },
    calibrationFile: calibration.length > 0 ? `calibration-${date}.json.gz` : null,
    calibration,
    calibrationSummary: calibrationSummary(input, calibration, all.length),
  };
}

const DAY_MS = 86_400_000;
const DATED = /(\d{4}-\d{2}-\d{2})/;

/**
 * Files under `forge/` (paths relative to it) whose name carries a date more than `keepDays` - 1 days before
 * `today`: with keepDays = 14, today and the 13 nights before it stay. Undated files (latest.json,
 * summary.json) always stay.
 */
export function pruneList(paths: readonly string[], today: string, keepDays: number): string[] {
  const t = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(t)) throw new Error(`pruneList: bad date ${today}`);
  return paths.filter((p) => {
    const m = DATED.exec(p.split("/").at(-1) ?? "");
    if (!m?.[1]) return false;
    const d = Date.parse(`${m[1]}T00:00:00Z`);
    return !Number.isNaN(d) && (t - d) / DAY_MS >= keepDays;
  });
}
