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
