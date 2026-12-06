/**
 * Reads Forge gauntlet results published on the `data` branch (served under `<base>/data/forge/`).
 * No server: two static files, fetched lazily.
 *
 * File formats (agreed with T-074, `packages/forge-runner`):
 *
 * - `forge/latest.json`
 *     { schema: 1, date: string, resultsFile: string,
 *       summary: { games: number, msPerGame: number, timeouts: number, unknownCards: string[] } }
 *   `date` is an ISO date (YYYY-MM-DD); `resultsFile` is a bare file name in the same folder.
 * - `forge/results-<date>.json.gz` (gzip of JSON)
 *     { schema: 1, date: string, pods: PodResult[], stats: GauntletDeckStats[],
 *       decks: { id: string, name: string, commanders: string[] }[] }
 *   Deck ids are `GauntletDeck.id` of the request's gauntlet.
 * - The request that starts a run (workflow input, see request.ts):
 *     { schema: 1, games: number, opponents: "archetypes" | "pod" | "both", gauntlet: Gauntlet }
 *
 * A reader accepts any schema 1.x and rejects anything newer or malformed with a plain message.
 */
import type { GauntletDeckStats, PodResult } from "@edh-lab/core";

export const RESULTS_SCHEMA = 1;

export interface ForgeSummary {
  games: number;
  msPerGame: number;
  timeouts: number;
  unknownCards: string[];
}

export interface ForgeDeckInfo {
  id: string;
  name: string;
  commanders: string[];
}

export interface ForgeResultsFile {
  schema: number;
  date: string;
  pods: PodResult[];
  stats: GauntletDeckStats[];
  decks: ForgeDeckInfo[];
}

export type ForgeResults =
  | { status: "none" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      date: string;
      summary: ForgeSummary;
      stats: GauntletDeckStats[];
      pods: PodResult[];
      decks: ForgeDeckInfo[];
    };

export class ResultsError extends Error {}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const bad = (what: string): never => {
  throw new ResultsError(`The results file is malformed (${what}).`);
};

function checkSchema(o: Obj): void {
  if (!isNum(o.schema)) bad("schema");
  if (Math.floor(o.schema as number) > RESULTS_SCHEMA)
    throw new ResultsError(
      `The results use schema ${String(o.schema)}, which is newer than this app understands (${RESULTS_SCHEMA}). Reload the page to get the latest app.`,
    );
}

export interface LatestPointer {
  date: string;
  resultsFile: string;
  summary: ForgeSummary;
}

function parseSummary(s: unknown): ForgeSummary {
  if (!isObj(s) || !isNum(s.games) || !isNum(s.msPerGame) || !isNum(s.timeouts) || !isStrArr(s.unknownCards))
    return bad("summary");
  return { games: s.games, msPerGame: s.msPerGame, timeouts: s.timeouts, unknownCards: s.unknownCards };
}

export function parseLatest(v: unknown): LatestPointer {
  if (!isObj(v)) return bad("latest.json");
  checkSchema(v);
  if (!isStr(v.date) || !/^[\w-]+$/.test(v.date)) return bad("date");
  if (!isStr(v.resultsFile) || !/^[\w.-]+$/.test(v.resultsFile)) return bad("resultsFile");
  return { date: v.date, resultsFile: v.resultsFile, summary: parseSummary(v.summary) };
}

const isSeatRecord = (v: unknown): boolean => isObj(v) && isNum(v.games) && isNum(v.wins);

/** A head-to-head record: draws, when present, is a whole number of the shared games (the report builder throws otherwise). */
const isHeadToHead = (v: unknown): boolean =>
  isSeatRecord(v) &&
  (!("draws" in (v as Obj)) ||
    (isNum((v as Obj).draws) &&
      Number.isInteger((v as Obj).draws) &&
      ((v as Obj).draws as number) >= 0 &&
      ((v as Obj).draws as number) <= ((v as Obj).games as number)));

function isDeckStats(v: unknown): v is GauntletDeckStats {
  return (
    isObj(v) &&
    isStr(v.deck) &&
    isNum(v.games) &&
    isNum(v.wins) &&
    isNum(v.draws) &&
    Array.isArray(v.bySeat) &&
    v.bySeat.every(isSeatRecord) &&
    isObj(v.winRate) &&
    isNum(v.winRate.p) &&
    isNum(v.winRate.lo) &&
    isNum(v.winRate.hi) &&
    (v.meanWinTurn === null || isNum(v.meanWinTurn)) &&
    isObj(v.vsDeck) &&
    Object.values(v.vsDeck).every(isHeadToHead)
  );
}

const isPod = (v: unknown): v is PodResult =>
  isObj(v) &&
  isStr(v.podId) &&
  isStrArr(v.seats) &&
  (v.winner === null || isNum(v.winner)) &&
  isNum(v.turns) &&
  isStr(v.endReason);

const isDeckInfo = (v: unknown): v is ForgeDeckInfo =>
  isObj(v) && isStr(v.id) && isStr(v.name) && isStrArr(v.commanders);

export function parseResultsFile(v: unknown): ForgeResultsFile {
  if (!isObj(v)) return bad("results");
  checkSchema(v);
  if (!isStr(v.date)) return bad("date");
  if (!Array.isArray(v.pods) || !v.pods.every(isPod)) return bad("pods");
  if (!Array.isArray(v.stats) || !v.stats.every(isDeckStats)) return bad("stats");
  if (!Array.isArray(v.decks) || !v.decks.every(isDeckInfo)) return bad("decks");
  return { schema: v.schema as number, date: v.date, pods: v.pods, stats: v.stats, decks: v.decks };
}

/** Gunzip when the bytes carry the gzip magic number; hosts that send Content-Encoding: gzip hand back plain bytes. */
async function toText(bytes: ArrayBuffer): Promise<string> {
  const head = new Uint8Array(bytes.slice(0, 2));
  if (head[0] === 0x1f && head[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).text();
  }
  return new TextDecoder().decode(bytes);
}

export interface LoadOptions {
  /** Site base path, e.g. "/edh-lab" (or ""). */
  base: string;
  fetch?: typeof fetch;
}

/**
 * Fetches `forge/latest.json`, then the results file it names. A 404 on latest.json means nothing has run
 * yet (`none`); any other failure is an `error` with a plain message. Never throws.
 */
export async function loadForgeResults(opts: LoadOptions): Promise<ForgeResults> {
  const f = opts.fetch ?? fetch;
  const dir = `${opts.base}/data/forge/`;
  try {
    const res = await f(`${dir}latest.json`, { cache: "no-cache" });
    if (res.status === 404) return { status: "none" };
    if (!res.ok) throw new ResultsError(`Could not load the latest results (HTTP ${res.status}).`);
    let raw: unknown;
    try {
      raw = JSON.parse(await toText(await res.arrayBuffer()));
    } catch {
      return { status: "none" }; // a host that answers 200 with a fallback page: nothing published
    }
    const latest = parseLatest(raw);
    const fileRes = await f(`${dir}${latest.resultsFile}`);
    if (!fileRes.ok)
      throw new ResultsError(
        `Could not load the results file ${latest.resultsFile} (HTTP ${fileRes.status}).`,
      );
    let body: unknown;
    try {
      body = JSON.parse(await toText(await fileRes.arrayBuffer()));
    } catch {
      throw new ResultsError("The results file could not be read.");
    }
    const file = parseResultsFile(body);
    return {
      status: "ready",
      date: latest.date,
      summary: latest.summary,
      stats: file.stats,
      pods: file.pods,
      decks: file.decks,
    };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Could not load the results." };
  }
}

// ---------------------------------------------------------------------------------------------------------
// Optimiser results (T-094): `forge/optimise-totals.json.gz` and `forge/optimise-<date>-<experiment>.json.gz`.
// Formats: docs/forge-notes.md "Optimise requests". Counts are keyed by core `deckKey`, the key the request
// carried for each deck; the app looks results up by that key and never recomputes it from saved picks.
// ---------------------------------------------------------------------------------------------------------

export interface OptimiseCounts {
  key: string;
  games: number;
  wins: number;
  nights: number;
  /** Per opponent deck id: games and wins against it. */
  opponents: Record<string, { games: number; wins: number }>;
  /**
   * Placement score sums (T-121b, core `ArmCounts`): games with a known place, the sum of their scores and of the
   * squared scores. Absent in files written before T-121b; those arms are judged on wins only.
   */
  placeGames?: number;
  placeSum?: number;
  placeSumSq?: number;
}

export interface OptimiseTotals {
  /** Date of the run merged last. */
  updated: string;
  /** Runs counted, `<date>/<experiment>`. */
  nights: string[];
  counts: OptimiseCounts[];
  /** Games stopped by a clock, per deck key (counted as games nobody won). */
  timeouts: Record<string, number>;
}

export interface OptimiseRun {
  date: string;
  experiment: string;
  groups: { planned: number; complete: number };
  /** Per deck key. */
  timeouts: Record<string, number>;
  /** False when the totals could not take this run. */
  inTotals: boolean;
}

export type OptimiseTotalsResult =
  | { status: "none" }
  | { status: "error"; message: string }
  | { status: "ready"; totals: OptimiseTotals };

const OPTIMISE_TOTALS = "optimise-totals.json.gz";
const isNonNeg = (v: unknown): v is number => isNum(v) && v >= 0;

function parseCounts(v: unknown): OptimiseCounts {
  if (!isObj(v) || !isStr(v.key) || !isNonNeg(v.games) || !isNonNeg(v.wins) || v.wins > v.games)
    return bad("counts");
  const o = v as Obj;
  const opponents: Record<string, { games: number; wins: number }> = {};
  if (o.opponents !== undefined) {
    if (!isObj(o.opponents)) return bad("opponents");
    for (const [id, r] of Object.entries(o.opponents)) {
      if (!isObj(r) || !isNonNeg(r.games) || !isNonNeg(r.wins) || r.wins > r.games) return bad("opponents");
      opponents[id] = { games: r.games, wins: r.wins };
    }
  }
  return {
    key: o.key as string,
    games: o.games as number,
    wins: o.wins as number,
    nights: isNonNeg(o.nights) ? o.nights : 1,
    opponents,
    ...parsePlaces(o),
  };
}

/** Placement sums of one arm (T-121b): all three or none; placed games are whole and at most the games. */
function parsePlaces(o: Obj): Pick<OptimiseCounts, "placeGames" | "placeSum" | "placeSumSq"> {
  if (o.placeGames === undefined && o.placeSum === undefined && o.placeSumSq === undefined) return {};
  const n = o.placeGames;
  if (
    !isNonNeg(n) ||
    !Number.isInteger(n) ||
    n > (o.games as number) ||
    !isNonNeg(o.placeSum) ||
    !isNonNeg(o.placeSumSq)
  )
    return bad("placement counts");
  return { placeGames: n, placeSum: o.placeSum, placeSumSq: o.placeSumSq };
}

function parseTimeouts(v: unknown): Record<string, number> {
  if (!isObj(v)) return bad("timeouts");
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(v)) {
    if (!isNonNeg(n)) return bad("timeouts");
    out[k] = n;
  }
  return out;
}

export function parseOptimiseTotals(v: unknown): OptimiseTotals {
  if (!isObj(v)) return bad("optimise totals");
  checkSchema(v);
  if (!isStr(v.updated) || !isStrArr(v.nights) || !Array.isArray(v.counts)) return bad("optimise totals");
  return {
    updated: v.updated,
    nights: v.nights,
    counts: v.counts.map(parseCounts),
    timeouts: v.timeouts === undefined ? {} : parseTimeouts(v.timeouts),
  };
}

/** One run's night file. Counts come from the totals; the night file adds timeouts and dropped groups. */
export function parseOptimiseRun(v: unknown): OptimiseRun {
  if (!isObj(v)) return bad("optimise night");
  checkSchema(v);
  const arms = v.arms;
  const tos = v.timeouts;
  if (!isStr(v.date) || !isStr(v.experiment) || !Array.isArray(arms) || !Array.isArray(tos))
    return bad("optimise night");
  const g = v.groups;
  if (!isObj(g) || !isNonNeg(g.planned) || !isNonNeg(g.complete)) return bad("groups");
  const timeouts: Record<string, number> = {};
  for (const [i, a] of (arms as unknown[]).entries()) {
    const n: unknown = tos[i];
    if (!isObj(a) || !isStr(a.key) || !isNonNeg(n)) return bad("arms");
    timeouts[a.key as string] = n as number;
  }
  return {
    date: v.date,
    experiment: v.experiment,
    groups: { planned: g.planned, complete: g.complete },
    timeouts,
    inTotals: v.inTotals !== false,
  };
}

async function fetchGz(f: typeof fetch, url: string): Promise<unknown> {
  const res = await f(url, { cache: "no-cache" });
  if (res.status === 404) return null;
  if (!res.ok) throw new ResultsError(`Could not load ${url.split("/").pop()} (HTTP ${res.status}).`);
  try {
    return JSON.parse(await toText(await res.arrayBuffer()));
  } catch {
    return null; // a host that answers 200 with a fallback page: nothing published
  }
}

/** Fetches `forge/optimise-totals.json.gz`. A 404 means no experiment has run yet (`none`). Never throws. */
export async function loadOptimiseTotals(opts: LoadOptions): Promise<OptimiseTotalsResult> {
  const f = opts.fetch ?? fetch;
  try {
    const raw = await fetchGz(f, `${opts.base}/data/forge/${OPTIMISE_TOTALS}`);
    if (raw === null) return { status: "none" };
    return { status: "ready", totals: parseOptimiseTotals(raw) };
  } catch (e) {
    return {
      status: "error",
      message: e instanceof Error ? e.message : "Could not load the optimiser results.",
    };
  }
}

/**
 * The night files of the runs `<date>/<experiment>` (from the totals' `nights`). A file that is missing or
 * unreadable is left out, so the page still shows the counts; the caller can tell from the length.
 */
export async function loadOptimiseRuns(opts: LoadOptions, runs: readonly string[]): Promise<OptimiseRun[]> {
  const f = opts.fetch ?? fetch;
  const out: OptimiseRun[] = [];
  for (const run of runs) {
    const m = /^([\w-]+)\/([\w-]+)$/.exec(run);
    if (!m) continue;
    try {
      const raw = await fetchGz(f, `${opts.base}/data/forge/optimise-${m[1]}-${m[2]}.json.gz`);
      if (raw !== null) out.push(parseOptimiseRun(raw));
    } catch {
      // Counts still show; the dropped-group note says the details are missing.
    }
  }
  return out;
}
