/**
 * Merges the shards of one night into the files published under `forge/` on the `data` branch:
 * - `results-<date>.json.gz`: `{ schema, date, pods, stats, decks }` (pods = game records; stats = core
 *   `mergeResults`; decks = id, name, commanders) — format read by apps/web/src/lib/forge/results.ts;
 * - `latest.json`: `{ schema, date, resultsFile, summary: { games, msPerGame, timeouts, unknownCards } }`;
 * - `summary.json`: the run report (games, ms/game, timeouts, unknown cards with their decks, failures,
 *   skipped pods, seat bias, Forge version);
 * - `calibration-<date>.json.gz` when the night had calibration pods (kept out of the win rates);
 * - `logs/<pod id>.log.gz`: the shards' kept logs, copied as they are;
 * - `replays/<game id>.json.gz`: the shards' replays (T-080), copied as they are;
 * - `optimise-<date>-<experiment>.json.gz` when the night played an optimise request (T-094): per deck key, games,
 *   wins, placement sums (T-121b), timeouts and per-opponent records (core `ArmCounts`), and
 *   `optimise-totals.json.gz`, every run's counts summed by core `accumulate` (`updateOptimiseTotals`). Neither is
 *   ever pruned.
 * Pure; the CLI does the file work. `pruneList` says which dated files are older than the retention window.
 */
import {
  type ArmCounts,
  accumulate,
  deckKey,
  type Gauntlet,
  type GauntletDeckStats,
  mergeResults,
  type PodResult,
  placementScore,
  type SeatBias,
  type SeatRecord,
  seatBias,
} from "@edh-lab/core";
import type { AiSetting } from "./ai.ts";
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

export const OPTIMISE_SCHEMA = 1;
/**
 * Folder under `forge/` of the AI experiment (T-110, forge-ai-experiment.yml). Its own workflow merges into it; the
 * nightly's merge (`--out forge`, 14 days) never prunes anything in it.
 */
export const AI_EXPERIMENT_DIR = "ai-experiment";
/** Undated and never pruned; so are the `optimise-<date>-<experiment>` night files (`pruneList`). */
export const OPTIMISE_TOTALS_FILE = "optimise-totals.json.gz";

/**
 * Id of an experiment: core `deckKey` over the baseline key (as "commander") and the variant keys (as cards), so
 * it is the same for the same baseline and variant set in any order. Two experiments on one date get different
 * night files and different `nights` entries in the totals.
 */
export function experimentId(baseline: string, variants: readonly string[]): string {
  return deckKey({ commanders: [{ oid: baseline }], cards: variants.map((k) => ({ oid: k, qty: 1 })) });
}

/** `optimise-<date>-<experiment>.json.gz` (dated, so the name sorts by night; never pruned). */
export const optimiseFileName = (date: string, experiment: string): string =>
  `optimise-${date}-${experiment}.json.gz`;

/** One deck of a night's experiment, as the app shows it. */
export interface OptimiseArmInfo {
  /** The request's `gauntlet.decks[i].key`: core `deckKey`, plus the AI tag when the deck has `ai` (T-110). */
  key: string;
  /** The request deck's id and name. */
  id: string;
  name: string;
  role: "baseline" | "variant";
  /** The deck's Forge AI setting (T-110), when it had one. */
  ai?: AiSetting;
}

/** How one arm's counted games went (T-110): length and cost. */
export interface ArmPace {
  /** Mean game turns (Forge's turn counter, every player's turns) over the games with a turn count. */
  turns: number;
  /** Mean Forge ms per game (its own figure; a killed process's games share its wall time). */
  msPerGame: number;
  /**
   * Games whose result the parser could not read (`endReason: "unknown"`: no winner although Forge named one,
   * or truncated output). Counted as games nobody won, so the AI report waits while there are more than a few.
   */
  unread: number;
}

/** `forge/optimise-<date>-<experiment>.json.gz` (T-094): one run of an optimiser experiment. */
export interface OptimiseNightFile {
  schema: number;
  date: string;
  /** `experimentId(baseline, variant keys)`. */
  experiment: string;
  /** Key of the baseline deck (the request's first deck). */
  baseline: string;
  /** Baseline first, then the variants, in request order. */
  arms: OptimiseArmInfo[];
  gamesPerPod: number;
  /**
   * Opponent groups planned, and played in full by every deck. Only full groups count, so every deck has the same
   * opponents, seats and games.
   */
  groups: { planned: number; complete: number };
  /**
   * Per deck (`arms` order): games, wins, `nights: 1`, and games and wins against each opponent deck id. Since
   * T-121b also `placeGames` / `placeSum` / `placeSumSq` (core `placementScore` of the deck's place) when any
   * of its games had placements; older files lack them and are judged on wins only.
   */
  counts: ArmCounts[];
  /** Per deck (`arms` order): games stopped by a clock (counted in `games`, nobody won them). */
  timeouts: number[];
  /**
   * Per deck (`arms` order): mean turns and ms per counted game. Only when an arm has an AI setting (T-110), so
   * plain optimiser files stay as they were.
   */
  pace?: ArmPace[];
  /**
   * False when the totals could not take this run (they already held its date and experiment, but the earlier
   * file was missing or did not match): its counts are only here, and a later re-run never subtracts them.
   */
  inTotals: boolean;
}

/** `forge/optimise-totals.json.gz` (T-094): every published run's counts summed by deck key (core `accumulate`). */
export interface OptimiseTotalsFile {
  schema: number;
  /** Date of the run merged last. */
  updated: string;
  /** Runs whose counts are in `counts`, `<date>/<experiment>`, sorted (a run is never counted twice). */
  nights: string[];
  /** Sorted by key; `nights` per deck = runs it was played in. */
  counts: ArmCounts[];
  /** Games stopped by a clock, per deck key (every key of `counts`). */
  timeouts: Record<string, number>;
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
  /** `optimiseFileName(...)`, or null when the night had no optimise request or no full opponent group. */
  optimiseFile: string | null;
  /** `inTotals` is true here; the CLI sets it from `updateOptimiseTotals`. */
  optimise: OptimiseNightFile | null;
}

/** Rounds float noise off summed placement scores (0.5 and 0.2 are not exact in binary). */
const tidy = (x: number): number => Math.round(x * 1e9) / 1e9;

const podOf = (gameId: string): string => gameId.replace(/-g\d+$/, "");
const byKey = (a: [string, unknown], b: [string, unknown]): number =>
  a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;

/**
 * The night's experiment counts from its regular game records: for each arm, the games of the groups that every
 * arm played in full (each pod with all `gamesPerPod` games; a timeout is a game nobody won). A group with a
 * skipped, crashed or short pod is left out for every arm, so the arms keep the same opponents and games.
 */
function mergeOptimise(
  plan: NightPlan,
  decks: Gauntlet,
  records: readonly GameRecord[],
): { file: OptimiseNightFile | null; warnings: string[] } {
  const o = plan.optimise;
  if (!o) return { file: null, warnings: [] };
  const byPod = new Map<string, GameRecord[]>();
  for (const r of records) {
    const list = byPod.get(podOf(r.podId)) ?? [];
    list.push(r);
    byPod.set(podOf(r.podId), list);
  }
  const complete = o.groups.filter((g) => g.every((id) => byPod.get(id)?.length === plan.gamesPerPod));
  const warnings: string[] = [];
  const missing = o.groups.length - complete.length;
  if (missing > 0) {
    warnings.push(
      `optimise: ${missing} of ${o.groups.length} opponent groups incomplete (a pod skipped, crashed or short of games): left out for every deck`,
    );
  }
  if (complete.length === 0) {
    warnings.push("optimise: no opponent group was played in full, nothing published for the experiment");
    return { file: null, warnings };
  }
  const timeouts: number[] = [];
  const pace: ArmPace[] = [];
  const counts = o.arms.map((arm, i): ArmCounts => {
    let games = 0;
    let wins = 0;
    let stopped = 0;
    let ms = 0;
    let turns = 0;
    let turned = 0;
    let unread = 0;
    let placeGames = 0;
    let placeSum = 0;
    let placeSumSq = 0;
    // Opponent ids are data: a Map keeps a key such as "__proto__" an ordinary entry.
    const opponents = new Map<string, SeatRecord>();
    for (const group of complete) {
      for (const r of byPod.get(group[i] as string) ?? []) {
        const won = r.winner !== null && r.seats[r.winner] === arm.id ? 1 : 0;
        games++;
        wins += won;
        ms += r.ms;
        if (r.turns > 0) {
          turns += r.turns;
          turned++;
        }
        if (r.endReason === "timeout") stopped++;
        if (r.endReason === "unknown") unread++;
        const place = r.placements?.[r.seats.indexOf(arm.id)];
        if (place !== undefined && Number.isInteger(place) && place >= 1) {
          const score = placementScore(place);
          placeGames++;
          placeSum += score;
          placeSumSq += score * score;
        }
        for (const s of r.seats) {
          if (s === arm.id) continue;
          const prev = opponents.get(s) ?? { games: 0, wins: 0 };
          opponents.set(s, { games: prev.games + 1, wins: prev.wins + won });
        }
      }
    }
    timeouts.push(stopped);
    pace.push({
      turns: turned > 0 ? Math.round((turns / turned) * 10) / 10 : 0,
      msPerGame: games > 0 ? Math.round(ms / games) : 0,
      unread,
    });
    return {
      key: arm.key,
      games,
      wins,
      nights: 1,
      ...(placeGames > 0 ? { placeGames, placeSum: tidy(placeSum), placeSumSq: tidy(placeSumSq) } : {}),
      opponents: Object.fromEntries([...opponents].sort(byKey)),
    };
  });
  const names = new Map(decks.decks.map((d) => [d.id, d.name]));
  const baseline = o.arms[0]?.key ?? "";
  return {
    warnings,
    file: {
      schema: OPTIMISE_SCHEMA,
      date: plan.night,
      experiment: experimentId(
        baseline,
        o.arms.slice(1).map((a) => a.key),
      ),
      baseline,
      arms: o.arms.map(
        (a): OptimiseArmInfo => ({
          key: a.key,
          id: a.id,
          name: names.get(a.id) ?? a.id,
          role: a.role,
          ...(a.ai ? { ai: a.ai } : {}),
        }),
      ),
      gamesPerPod: plan.gamesPerPod,
      groups: { planned: o.groups.length, complete: complete.length },
      counts,
      timeouts,
      ...(o.arms.some((a) => a.ai) ? { pace } : {}),
      inTotals: true,
    },
  };
}

/** Placement sums of `total` minus `part` (T-121b); none when neither has them. Throws when `part` has more. */
function subtractPlaces(total: ArmCounts, part: ArmCounts): Partial<ArmCounts> {
  if (total.placeGames === undefined && part.placeGames === undefined) return {};
  const placeGames = (total.placeGames ?? 0) - (part.placeGames ?? 0);
  const placeSum = tidy((total.placeSum ?? 0) - (part.placeSum ?? 0));
  const placeSumSq = tidy((total.placeSumSq ?? 0) - (part.placeSumSq ?? 0));
  if (placeGames < 0 || placeSum < 0 || placeSumSq < 0) {
    throw new Error(`deck ${part.key} has fewer placed games in the totals than in the night`);
  }
  return { placeGames, placeSum, placeSumSq };
}

/** `total` minus `part`, deck by deck and opponent by opponent; a deck left with nothing is dropped. Throws when
 * `part` is not inside `total`. */
function subtractCounts(total: readonly ArmCounts[], part: readonly ArmCounts[]): ArmCounts[] {
  const out = new Map(total.map((c) => [c.key, c]));
  for (const p of part) {
    const t = out.get(p.key);
    if (!t) throw new Error(`deck ${p.key} is not in the totals`);
    const games = t.games - p.games;
    const wins = t.wins - p.wins;
    const nights = (t.nights ?? 1) - (p.nights ?? 1);
    if (games < 0 || wins < 0 || wins > games || nights < 0) {
      throw new Error(`deck ${p.key} has fewer games in the totals than in the night`);
    }
    const opponents = new Map(Object.entries(t.opponents ?? {}));
    for (const [o, r] of Object.entries(p.opponents ?? {})) {
      const prev = opponents.get(o) ?? { games: 0, wins: 0 };
      const left = { games: prev.games - r.games, wins: prev.wins - r.wins };
      if (left.games < 0 || left.wins < 0 || left.wins > left.games) {
        throw new Error(`deck ${p.key} has fewer games against ${o} in the totals than in the night`);
      }
      if (left.games === 0) opponents.delete(o);
      else opponents.set(o, left);
    }
    const place = subtractPlaces(t, p);
    if (games === 0 && nights === 0) out.delete(p.key);
    else
      out.set(p.key, { key: p.key, games, wins, nights, ...place, opponents: Object.fromEntries(opponents) });
  }
  return [...out.values()];
}

/** Timeouts per key: `base` plus `sign` x the run's, kept only for the keys of `counts`. Throws below 0. */
function addTimeouts(
  base: Readonly<Record<string, number>>,
  run: OptimiseNightFile,
  sign: 1 | -1,
  counts: readonly ArmCounts[],
): Record<string, number> {
  const m = new Map(Object.entries(base));
  run.counts.forEach((c, i) => {
    const n = (m.get(c.key) ?? 0) + sign * (run.timeouts[i] ?? 0);
    if (n < 0) throw new Error(`deck ${c.key} has fewer timeouts in the totals than in the night`);
    m.set(c.key, n);
  });
  return Object.fromEntries(counts.map((c) => [c.key, m.get(c.key) ?? 0]));
}

/** `<date>/<experiment>`: one run's entry in `OptimiseTotalsFile.nights`. */
export const runId = (night: Pick<OptimiseNightFile, "date" | "experiment">): string =>
  `${night.date}/${night.experiment}`;

const sameArms = (a: OptimiseNightFile, b: OptimiseNightFile): boolean =>
  a.baseline === b.baseline &&
  a.counts.length === b.counts.length &&
  a.counts
    .map((c) => c.key)
    .sort()
    .join() ===
    b.counts
      .map((c) => c.key)
      .sort()
      .join();

/**
 * Adds a run to the totals with core `accumulate`. Runs are told apart by date and experiment, so two different
 * experiments on one date both count. The same run merged again (a re-run of the publish job, or the same
 * experiment dispatched twice that day) replaces its earlier counts: `earlier` is its night file published before,
 * which must have the same decks and be in the totals. Otherwise the totals stay as they were (`inTotals: false`
 * for this run's file), so no game counts twice and a later re-run never subtracts what the totals never held.
 */
export function updateOptimiseTotals(
  prev: OptimiseTotalsFile | null,
  night: OptimiseNightFile,
  earlier: OptimiseNightFile | null,
): { totals: OptimiseTotalsFile; inTotals: boolean; warnings: string[] } {
  const warnings: string[] = [];
  const run = runId(night);
  let base: readonly ArmCounts[] = prev?.counts ?? [];
  let timeouts: Record<string, number> = prev?.timeouts ?? {};
  let nights = prev?.nights ?? [];
  if (prev && nights.includes(run)) {
    const keep = (why: string) => {
      warnings.push(
        `optimise: ${OPTIMISE_TOTALS_FILE} already holds ${run} and ${why}: totals kept as they were (this run's counts are only in ${optimiseFileName(night.date, night.experiment)}, marked inTotals: false)`,
      );
      return { totals: prev, inTotals: false, warnings };
    };
    if (!earlier || runId(earlier) !== run || !sameArms(earlier, night)) {
      return keep("its earlier night file is missing or names other decks");
    }
    if (earlier.inTotals === false) return keep("its earlier night file was never in the totals");
    try {
      base = subtractCounts(base, earlier.counts);
      timeouts = addTimeouts(timeouts, earlier, -1, base);
    } catch (e) {
      return keep(`its earlier night file does not match (${e instanceof Error ? e.message : String(e)})`);
    }
    nights = nights.filter((d) => d !== run);
    const games = earlier.counts.map((c) => c.games).join("/");
    warnings.push(
      `optimise: replaced the earlier run of ${run} in the totals (it had ${games} games per deck)`,
    );
  }
  const counts = accumulate([base, night.counts]);
  return {
    warnings,
    inTotals: true,
    totals: {
      schema: OPTIMISE_SCHEMA,
      updated: night.date,
      nights: [...nights, run].sort(),
      counts,
      timeouts: addTimeouts(timeouts, night, 1, counts),
    },
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
const isRecord = (v: unknown): boolean =>
  isObj(v) && isCount(v.games) && isCount(v.wins) && (v.wins as number) <= (v.games as number);
const isSum = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
/** Placement sums (T-121b): all three or none, placed games at most the games. */
const isPlaces = (v: Obj): boolean =>
  v.placeGames === undefined && v.placeSum === undefined && v.placeSumSq === undefined
    ? true
    : isCount(v.placeGames) &&
      (v.placeGames as number) <= (v.games as number) &&
      isSum(v.placeSum) &&
      isSum(v.placeSumSq);
const isArmCounts = (v: unknown): v is ArmCounts =>
  isObj(v) &&
  typeof v.key === "string" &&
  isRecord(v) &&
  isPlaces(v) &&
  (v.nights === undefined || isCount(v.nights)) &&
  (v.opponents === undefined || (isObj(v.opponents) && Object.values(v.opponents).every(isRecord)));
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isRun = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}\/\S+$/.test(v);

/** A published optimise night file, or null when it is not one. `inTotals` absent reads as true. */
export function parseOptimiseNight(v: unknown): OptimiseNightFile | null {
  if (
    !isObj(v) ||
    v.schema !== OPTIMISE_SCHEMA ||
    !isDate(v.date) ||
    typeof v.experiment !== "string" ||
    typeof v.baseline !== "string" ||
    !Array.isArray(v.arms) ||
    !Array.isArray(v.counts) ||
    !v.counts.every(isArmCounts) ||
    !Array.isArray(v.timeouts) ||
    !v.timeouts.every(isCount) ||
    (v.inTotals !== undefined && typeof v.inTotals !== "boolean")
  ) {
    return null;
  }
  return { ...(v as unknown as OptimiseNightFile), inTotals: v.inTotals !== false };
}

/**
 * The published `optimise-totals.json.gz`. Throws on anything else: the totals hold every earlier run, so a
 * file that cannot be read must stop the merge rather than be replaced.
 */
export function parseOptimiseTotals(v: unknown): OptimiseTotalsFile {
  const bad = (what: string): never => {
    throw new Error(`${OPTIMISE_TOTALS_FILE} is not a valid totals file (${what}): fix or remove it on data`);
  };
  if (!isObj(v) || v.schema !== OPTIMISE_SCHEMA) return bad("schema");
  if (!Array.isArray(v.nights) || !v.nights.every(isRun)) return bad("nights");
  if (!isDate(v.updated)) return bad("updated");
  if (!Array.isArray(v.counts) || !v.counts.every(isArmCounts)) return bad("counts");
  if (new Set(v.counts.map((c) => c.key)).size !== v.counts.length) return bad("a deck key twice");
  if (!isObj(v.timeouts) || !Object.values(v.timeouts).every(isCount)) return bad("timeouts");
  return v as unknown as OptimiseTotalsFile;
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
  const optimise = mergeOptimise(plan, input.decks, pods);
  warnings.push(...optimise.warnings);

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
    optimiseFile: optimise.file ? optimiseFileName(date, optimise.file.experiment) : null,
    optimise: optimise.file,
  };
}

const DAY_MS = 86_400_000;
const DATED = /(\d{4}-\d{2}-\d{2})/;

/**
 * Files under `forge/` (paths relative to it) whose name carries a date more than `keepDays` - 1 days before
 * `today`: with keepDays = 14, today and the 13 nights before it stay. Undated files (latest.json,
 * summary.json) always stay, and so do the optimise files: they are tiny, and an experiment adds up across nights.
 * Nothing under `ai-experiment/` (AI_EXPERIMENT_DIR) is pruned either: it is kept as the record of that experiment.
 */
export function pruneList(paths: readonly string[], today: string, keepDays: number): string[] {
  const t = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(t)) throw new Error(`pruneList: bad date ${today}`);
  return paths.filter((p) => {
    if (p.startsWith(`${AI_EXPERIMENT_DIR}/`)) return false;
    const name = p.split("/").at(-1) ?? "";
    if (name.startsWith("optimise-")) return false;
    const m = DATED.exec(name);
    if (!m?.[1]) return false;
    const d = Date.parse(`${m[1]}T00:00:00Z`);
    return !Number.isNaN(d) && (t - d) / DAY_MS >= keepDays;
  });
}
