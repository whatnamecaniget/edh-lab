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
 * - `optimise-<date>.json.gz` when the night played an optimise request (T-094): per deck key, games, wins and
 *   per-opponent records (core `ArmCounts`), and `optimise-totals.json.gz`, every night's counts summed by core
 *   `accumulate` (`updateOptimiseTotals`).
 * Pure; the CLI does the file work. `pruneList` says which dated files are older than the retention window.
 */
import {
  type ArmCounts,
  accumulate,
  type Gauntlet,
  type GauntletDeckStats,
  mergeResults,
  type PodResult,
  type SeatBias,
  type SeatRecord,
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

export const OPTIMISE_SCHEMA = 1;
/** Undated, so `pruneList` never removes it; the dated night files go after `--keep-days`. */
export const OPTIMISE_TOTALS_FILE = "optimise-totals.json.gz";

/** One deck of a night's experiment, as the app shows it. */
export interface OptimiseArmInfo {
  /** Core `deckKey`: the request's `gauntlet.decks[i].key`. */
  key: string;
  /** The request deck's id and name. */
  id: string;
  name: string;
  role: "baseline" | "variant";
}

/** `forge/optimise-<date>.json.gz` (T-094): one night of an optimiser experiment. */
export interface OptimiseNightFile {
  schema: number;
  date: string;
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
  /** Per deck (`arms` order): games, wins, `nights: 1`, and games and wins against each opponent deck id. */
  counts: ArmCounts[];
}

/** `forge/optimise-totals.json.gz` (T-094): every published night's counts summed by deck key (core `accumulate`). */
export interface OptimiseTotalsFile {
  schema: number;
  /** Date of the night merged last. */
  updated: string;
  /** Dates whose counts are in `counts`, oldest first (a night is never counted twice). */
  nights: string[];
  /** Sorted by key; `nights` per deck = nights it was played. */
  counts: ArmCounts[];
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
  /** `optimise-<date>.json.gz`, or null when the night had no optimise request or no full opponent group. */
  optimiseFile: string | null;
  optimise: OptimiseNightFile | null;
}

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
  const counts = o.arms.map((arm, i): ArmCounts => {
    let games = 0;
    let wins = 0;
    // Opponent ids are data: a Map keeps a key such as "__proto__" an ordinary entry.
    const opponents = new Map<string, SeatRecord>();
    for (const group of complete) {
      for (const r of byPod.get(group[i] as string) ?? []) {
        const won = r.winner !== null && r.seats[r.winner] === arm.id ? 1 : 0;
        games++;
        wins += won;
        for (const s of r.seats) {
          if (s === arm.id) continue;
          const prev = opponents.get(s) ?? { games: 0, wins: 0 };
          opponents.set(s, { games: prev.games + 1, wins: prev.wins + won });
        }
      }
    }
    return {
      key: arm.key,
      games,
      wins,
      nights: 1,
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
      baseline,
      arms: o.arms.map((a) => ({ key: a.key, id: a.id, name: names.get(a.id) ?? a.id, role: a.role })),
      gamesPerPod: plan.gamesPerPod,
      groups: { planned: o.groups.length, complete: complete.length },
      counts,
    },
  };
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
    if (games === 0 && nights === 0) out.delete(p.key);
    else out.set(p.key, { key: p.key, games, wins, nights, opponents: Object.fromEntries(opponents) });
  }
  return [...out.values()];
}

/**
 * Adds a night to the totals with core `accumulate`. A night the totals already hold (the same night merged again:
 * a re-run of the publish job, or a second run that day) replaces its earlier counts, `earlier` being the
 * `optimise-<date>.json.gz` published before; without it the totals stay as they were, so no game counts twice.
 */
export function updateOptimiseTotals(
  prev: OptimiseTotalsFile | null,
  night: OptimiseNightFile,
  earlier: OptimiseNightFile | null,
): { totals: OptimiseTotalsFile; warnings: string[] } {
  const warnings: string[] = [];
  let base: readonly ArmCounts[] = prev?.counts ?? [];
  let nights = prev?.nights ?? [];
  if (prev && nights.includes(night.date)) {
    const keep = (why: string) => {
      warnings.push(
        `optimise: ${OPTIMISE_TOTALS_FILE} already holds ${night.date} and ${why}: totals kept as they were (this run's counts are only in optimise-${night.date}.json.gz)`,
      );
      return { totals: prev, warnings };
    };
    if (earlier?.date !== night.date) return keep("its earlier night file is missing");
    try {
      base = subtractCounts(base, earlier.counts);
    } catch (e) {
      return keep(`its earlier night file does not match (${e instanceof Error ? e.message : String(e)})`);
    }
    nights = nights.filter((d) => d !== night.date);
    const games = earlier.counts.map((c) => c.games).join("/");
    warnings.push(
      `optimise: replaced the earlier run of ${night.date} in the totals (it had ${games} games per deck)`,
    );
  }
  return {
    warnings,
    totals: {
      schema: OPTIMISE_SCHEMA,
      updated: night.date,
      nights: [...nights, night.date].sort(),
      counts: accumulate([base, night.counts]),
    },
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
const isRecord = (v: unknown): boolean =>
  isObj(v) && isCount(v.games) && isCount(v.wins) && (v.wins as number) <= (v.games as number);
const isArmCounts = (v: unknown): v is ArmCounts =>
  isObj(v) &&
  typeof v.key === "string" &&
  isRecord(v) &&
  (v.nights === undefined || isCount(v.nights)) &&
  (v.opponents === undefined || (isObj(v.opponents) && Object.values(v.opponents).every(isRecord)));
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** A published `optimise-<date>.json.gz`, or null when it is not one. */
export function parseOptimiseNight(v: unknown): OptimiseNightFile | null {
  if (
    !isObj(v) ||
    v.schema !== OPTIMISE_SCHEMA ||
    !isDate(v.date) ||
    typeof v.baseline !== "string" ||
    !Array.isArray(v.arms) ||
    !Array.isArray(v.counts) ||
    !v.counts.every(isArmCounts)
  ) {
    return null;
  }
  return v as unknown as OptimiseNightFile;
}

/**
 * The published `optimise-totals.json.gz`. Throws on anything else: the totals hold every earlier night, so a
 * file that cannot be read must stop the merge rather than be replaced.
 */
export function parseOptimiseTotals(v: unknown): OptimiseTotalsFile {
  const bad = (what: string): never => {
    throw new Error(`${OPTIMISE_TOTALS_FILE} is not a valid totals file (${what}): fix or remove it on data`);
  };
  if (!isObj(v) || v.schema !== OPTIMISE_SCHEMA) return bad("schema");
  if (!Array.isArray(v.nights) || !v.nights.every(isDate)) return bad("nights");
  if (!isDate(v.updated)) return bad("updated");
  if (!Array.isArray(v.counts) || !v.counts.every(isArmCounts)) return bad("counts");
  if (new Set(v.counts.map((c) => c.key)).size !== v.counts.length) return bad("a deck key twice");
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
    optimiseFile: optimise.file ? `optimise-${date}.json.gz` : null,
    optimise: optimise.file,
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
