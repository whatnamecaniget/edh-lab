import { gzipSync } from "node:zlib";
import type { CompactCard } from "@edh-lab/core";
import { canBeCommander, pairKey, validateCommanderPair } from "@edh-lab/core";
import type { Requester } from "../http.ts";
import { DEFAULT_MAX_PAIRS, selectPairs } from "./pairs.ts";

export const EDHREC_BASE = "https://json.edhrec.com/pages";
/** EDHREC is a hobby site: never faster than one request per second. */
export const EDHREC_GAP_MS = 1000;
export const EDHREC_SCHEMA_VERSION = 1;
export const DEFAULT_COMMANDERS = 500;
export const MAX_CARDS_PER_COMMANDER = 250;
export const MAX_THEMES = 8;
/** Hard ceiling for edhrec.json.gz; per-commander card lists are trimmed until it fits. */
export const MAX_GZ_BYTES = 6 * 1024 * 1024;
/** Each popularity page (year.json, year-2.json, ...) lists 100 commanders. */
const LISTING_PAGE_SIZE = 100;

export interface PopularCommander {
  name: string;
  slug: string;
  rank: number;
  numDecks: number;
}

export interface CommanderPage {
  name: string;
  numDecks: number;
  rank?: number;
  themes: string[];
  /** Name, inclusion percent (0-100, 1 decimal), synergy (EDHREC's score, 3 decimals), by inclusion desc. */
  cards: { name: string; inclusion: number; synergy: number }[];
}

/** One commander in edhrec.json.gz. */
export interface EdhrecCommander {
  /** Popularity rank on EDHREC (1 = most played), omitted if unknown. */
  n?: number;
  deckCount: number;
  /** Not exposed by the JSON endpoints, so currently never written. */
  avgCost?: number;
  themes: string[];
  /** [oracle_id, inclusion percent, synergy] */
  cards: [string, number, number][];
}

export interface EdhrecFile {
  schemaVersion: typeof EDHREC_SCHEMA_VERSION;
  builtAt: string;
  commanders: Record<string, EdhrecCommander>;
}

/** One commander (or pair) in edhrec-expensive.json.gz: EDHREC's "Expensive" view of its decks. */
export interface EdhrecExpensiveCommander {
  /** Decks in the expensive view (about a tenth of all decks of the commander). */
  deckCount: number;
  /** [oracle_id, inclusion percent among those decks, synergy], by inclusion desc. */
  cards: [string, number, number][];
}

/** edhrec-expensive.json.gz, keyed like edhrec.json.gz. Separate so the app loads it only when needed. */
export interface EdhrecExpensiveFile {
  schemaVersion: typeof EDHREC_SCHEMA_VERSION;
  builtAt: string;
  commanders: Record<string, EdhrecExpensiveCommander>;
}

interface RawCardView {
  name?: string;
  slug?: string;
  rank?: number;
  num_decks?: number;
  potential_decks?: number;
  synergy?: number;
}
interface RawList {
  cardviews?: RawCardView[];
}
interface RawPage {
  panels?: { taglinks?: { slug?: string; count?: number }[] };
  container?: { json_dict?: { card?: RawCardView; cardlists?: RawList[] } };
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** Parses a popularity listing (`commanders/year.json`, `year-2.json`, ...). */
export function parsePopularity(json: unknown): PopularCommander[] {
  const lists = (json as RawPage)?.container?.json_dict?.cardlists ?? [];
  const out: PopularCommander[] = [];
  for (const l of lists) {
    for (const v of l.cardviews ?? []) {
      if (!v.name || !v.slug) continue;
      out.push({ name: v.name, slug: v.slug, rank: v.rank ?? 0, numDecks: v.num_decks ?? 0 });
    }
  }
  return out;
}

/** Parses `commanders/<slug>.json`: card list with inclusion and synergy, theme tags, deck count. */
export function parseCommanderPage(json: unknown): CommanderPage | null {
  const page = json as RawPage;
  const jd = page?.container?.json_dict;
  const card = jd?.card;
  if (!card?.name || !jd?.cardlists) return null;
  const best = new Map<string, { name: string; inclusion: number; synergy: number }>();
  for (const l of jd.cardlists) {
    for (const v of l.cardviews ?? []) {
      if (!v.name || !v.potential_decks || v.num_decks == null) continue;
      const inclusion = round((v.num_decks / v.potential_decks) * 100, 1);
      const prev = best.get(v.name);
      if (!prev || inclusion > prev.inclusion)
        best.set(v.name, { name: v.name, inclusion, synergy: round(v.synergy ?? 0, 3) });
    }
  }
  const cards = [...best.values()].sort((a, b) => b.inclusion - a.inclusion || a.name.localeCompare(b.name));
  const themes = [...(page.panels?.taglinks ?? [])]
    .filter((t): t is { slug: string; count?: number } => typeof t.slug === "string")
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .slice(0, MAX_THEMES)
    .map((t) => t.slug);
  return { name: card.name, numDecks: card.num_decks ?? 0, rank: card.rank, themes, cards };
}

/** EDHREC slug: lower case, front face only, apostrophes and commas dropped, other runs of non-alphanumerics to "-". */
export function slugify(name: string): string {
  const front = name.split(" // ")[0] ?? name;
  return front
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ø/g, "o")
    .replace(/æ/g, "ae")
    .replace(/['’,.!?:"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface NamedCard {
  oid: string;
  name: string;
}

export interface NameIndex {
  byName(name: string): string | undefined;
  nameOf(oid: string): string | undefined;
}

const norm = (s: string) => s.normalize("NFC").toLowerCase().trim();

/** Maps card names (full "A // B" and each face name) to oracle ids; the first card wins an ambiguous name. */
export function buildNameIndex(cards: readonly NamedCard[]): NameIndex {
  const map = new Map<string, string>();
  const names = new Map<string, string>();
  for (const c of cards) {
    names.set(c.oid, c.name);
    const full = norm(c.name);
    if (!map.has(full)) map.set(full, c.oid);
  }
  // Face names are weaker keys: only fill gaps, so a real card called "Fire" is never shadowed by "Fire // Ice".
  for (const c of cards) {
    for (const face of c.name.split(" // ")) {
      const k = norm(face);
      if (!map.has(k)) map.set(k, c.oid);
    }
  }
  return { byName: (n) => map.get(norm(n)), nameOf: (o) => names.get(o) };
}

export interface FetchEdhrecOptions {
  http: Requester;
  index: NameIndex;
  /** Extra commanders: oracle ids, card names or EDHREC slugs. */
  extra?: readonly string[];
  /** How many popular commanders to fetch (default 500). */
  top?: number;
  maxCards?: number;
  /**
   * Full card data (cards.json.gz). When given, partner pairs among the fetched commanders are fetched too
   * and stored under the pair key (see pairs.ts). Omitted: no pairs.
   */
  pairCards?: readonly CompactCard[];
  /** Most pair pages to request (default 150; 0 = none). */
  maxPairs?: number;
  now?: () => Date;
  /** Clock in ms for the deadline (injectable for tests). */
  clockMs?: () => number;
  /** Wall-clock budget for the commander and pair pages (default 30 minutes). */
  deadlineMs?: number;
  /** Also fetch the expensive view of every commander and pair written (one request each). Default false. */
  expensive?: boolean;
  /** Wall-clock budget for the expensive views, counted from their first request (default 25 minutes). */
  expensiveDeadlineMs?: number;
  /** Abort after this many consecutive failed commanders (default 8). */
  maxConsecutiveFailures?: number;
  log?: (msg: string) => void;
}

export const EDHREC_DEADLINE_MS = 30 * 60 * 1000;
export const EDHREC_MAX_CONSECUTIVE_FAILURES = 8;
export const EDHREC_EXPENSIVE_DEADLINE_MS = 25 * 60 * 1000;

export interface EdhrecStats {
  /** Set when the loop stopped early; partial results were kept. */
  aborted?: string;
  requested: number;
  written: number;
  /** Commander not found in cards.json.gz. */
  skippedUnmapped: number;
  /** Request failed or page unparseable. */
  failed: number;
  /** Partner pair pages requested, written, and not found / unparseable (404s are expected for rare pairs). */
  pairsRequested: number;
  /** Pair pages that came from the popularity listing ("A // B" entries); no extra requests. */
  pairsFromListing: number;
  pairsWritten: number;
  pairsMissing: number;
  /** Expensive views requested, written, and not found / unparseable / empty. */
  expensiveRequested: number;
  expensiveWritten: number;
  expensiveMissing: number;
  /** Cards in commander lists that are not in cards.json.gz (or the commander itself). */
  droppedCards: number;
  gzBytes: number;
  expensiveGzBytes: number;
}

/** Thrown to stop the whole step (blocked, rate limited for good, outage, out of time). */
export class EdhrecAbort extends Error {}

/**
 * A block (401/403) or a 429 that survived all retries means: stop, do not keep hammering. One exception:
 * json.edhrec.com is a bucket that answers a page which does not exist with 403 `<Code>AccessDenied</Code>`
 * (not 404), so that answer is a miss; the consecutive-miss limits still stop a site that denies everything.
 */
async function getJson(http: Requester, url: string): Promise<unknown | null> {
  const res = await http.get(url);
  if (res.status === 403 && (await res.clone().text()).includes("<Code>AccessDenied</Code>")) return null;
  if (res.status === 401 || res.status === 403 || res.status === 429)
    throw new EdhrecAbort(`HTTP ${res.status}`);
  if (!res.ok) return null;
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** Gzips the file; if over the cap, trims every commander's card list until it fits. */
export function packWithCap(
  file: { commanders: Record<string, { cards: [string, number, number][] }> },
  maxBytes = MAX_GZ_BYTES,
): { gz: Buffer; trimmedTo: number | null } {
  let gz = gzipSync(JSON.stringify(file), { level: 9 });
  let trimmedTo: number | null = null;
  let cap = Math.max(0, ...Object.values(file.commanders).map((c) => c.cards.length));
  while (gz.length > maxBytes && cap > 10) {
    cap = Math.max(10, Math.floor(cap * Math.min(0.9, (maxBytes / gz.length) * 0.98)));
    for (const c of Object.values(file.commanders)) c.cards = c.cards.slice(0, cap);
    gz = gzipSync(JSON.stringify(file), { level: 9 });
    trimmedTo = cap;
  }
  return { gz, trimmedTo };
}

/** Maps a page's cards to oracle ids; unknown cards and the commander(s) themselves are dropped. */
function mapCards(
  page: CommanderPage,
  own: ReadonlySet<string>,
  index: NameIndex,
  maxCards: number,
): { cards: [string, number, number][]; dropped: number } {
  const cards: [string, number, number][] = [];
  let dropped = 0;
  for (const c of page.cards) {
    const oid = index.byName(c.name);
    if (!oid || own.has(oid)) {
      dropped++;
      continue;
    }
    cards.push([oid, c.inclusion, c.synergy]);
    if (cards.length >= maxCards) break;
  }
  return { cards, dropped };
}

interface QueueItem {
  slug: string;
  rank?: number;
  name?: string;
}

function extraToQueueItem(e: string, index: NameIndex): QueueItem {
  const byOid = index.nameOf(e);
  if (byOid) return { slug: slugify(byOid), name: byOid };
  if (index.byName(e)) return { slug: slugify(e), name: e };
  return { slug: e };
}

/**
 * Maps a listing entry named "A // B" to a partner pair: both halves must be cards in cards.json.gz that can
 * legally pair (CR 702.124a). Needs `pairCards` for the legality check; without it nothing is mapped.
 */
function resolveListedPair(
  pageName: string,
  listedName: string | undefined,
  index: NameIndex,
  cards: ReadonlyMap<string, CompactCard>,
): { key: string; oids: [string, string] } | null {
  for (const name of [pageName, listedName]) {
    const halves = name?.split(" // ");
    if (halves?.length !== 2) continue;
    const a = cards.get(index.byName(halves[0] ?? "") ?? "");
    const b = cards.get(index.byName(halves[1] ?? "") ?? "");
    if (!a || !b || a.oid === b.oid) continue;
    if (!canBeCommander(a) || !canBeCommander(b) || !validateCommanderPair(a, b).ok) continue;
    return { key: pairKey(a.oid, b.oid), oids: [a.oid, b.oid] };
  }
  return null;
}

/**
 * Pair pages (fallback for pairs the listing did not carry). A miss is normal and never aborts the run, but
 * `maxConsecutiveFailures` (default EDHREC_MAX_CONSECUTIVE_FAILURES, 8) misses in a row stop the pair phase;
 * a block (EdhrecAbort) or the deadline stops it too. Singles already fetched are always kept.
 * Returns true when it stopped on a block, so no further requests may follow.
 */
async function fetchPairs(
  o: FetchEdhrecOptions,
  commanders: Record<string, EdhrecCommander>,
  slugs: Map<string, string>,
  deadline: number,
  clock: () => number,
  stats: EdhrecStats,
  log: (msg: string) => void,
): Promise<boolean> {
  const maxCards = o.maxCards ?? MAX_CARDS_PER_COMMANDER;
  const pairs = selectPairs(
    o.pairCards ?? [],
    new Map(Object.entries(commanders)),
    o.maxPairs ?? DEFAULT_MAX_PAIRS,
    new Set(Object.keys(commanders)),
  );
  let consecutive = 0;
  log(`edhrec: ${pairs.length} partner pairs to try`);
  for (const p of pairs) {
    if (clock() > deadline) {
      log("edhrec pairs: deadline reached, stopping");
      return false;
    }
    stats.pairsRequested++;
    let page: CommanderPage | null = null;
    try {
      page = parseCommanderPage(await getJson(o.http, `${EDHREC_BASE}/commanders/${p.slug}.json`));
    } catch (e) {
      if (e instanceof EdhrecAbort) {
        log(`EDHREC pairs ABORTED: ${e.message} (singles kept)`);
        return true;
      }
      log(`edhrec pair ${p.slug}: ${(e as Error).message}`);
    }
    if (!page) {
      stats.pairsMissing++;
      if (++consecutive >= (o.maxConsecutiveFailures ?? EDHREC_MAX_CONSECUTIVE_FAILURES)) {
        log(`edhrec pairs: ${consecutive} misses in a row, stopping`);
        return false;
      }
      continue;
    }
    consecutive = 0;
    const own = new Set(p.cards.map((c) => c.oid));
    const { cards, dropped } = mapCards(page, own, o.index, maxCards);
    stats.droppedCards += dropped;
    if (cards.length === 0) {
      stats.pairsMissing++;
      log(`edhrec pair ${p.slug}: no usable cards`);
      continue;
    }
    commanders[p.key] = {
      ...(page.rank ? { n: page.rank } : {}),
      deckCount: page.numDecks,
      themes: page.themes,
      cards,
    };
    slugs.set(p.key, p.slug);
    stats.pairsWritten++;
  }
  return false;
}

/**
 * The "Expensive" view, `commanders/<slug>/expensive.json` (same shape as the commander page; confirmed by
 * probe, T-153), for every commander and pair written. A missing page is normal; a block, the consecutive-miss
 * limit or the deadline stops the phase and keeps what was fetched.
 */
async function fetchExpensive(
  o: FetchEdhrecOptions,
  slugs: ReadonlyMap<string, string>,
  clock: () => number,
  stats: EdhrecStats,
  log: (msg: string) => void,
): Promise<Record<string, EdhrecExpensiveCommander>> {
  const out: Record<string, EdhrecExpensiveCommander> = {};
  const deadline = clock() + (o.expensiveDeadlineMs ?? EDHREC_EXPENSIVE_DEADLINE_MS);
  const maxCards = o.maxCards ?? MAX_CARDS_PER_COMMANDER;
  let consecutive = 0;
  log(`edhrec: ${slugs.size} expensive views to try`);
  for (const [key, slug] of slugs) {
    if (clock() > deadline) {
      log("edhrec expensive: deadline reached, stopping");
      break;
    }
    stats.expensiveRequested++;
    let page: CommanderPage | null = null;
    try {
      page = parseCommanderPage(await getJson(o.http, `${EDHREC_BASE}/commanders/${slug}/expensive.json`));
    } catch (e) {
      if (e instanceof EdhrecAbort) {
        log(`EDHREC expensive ABORTED: ${e.message}`);
        break;
      }
      log(`edhrec expensive ${slug}: ${(e as Error).message}`);
    }
    const cards = page ? mapCards(page, new Set(key.split("+")), o.index, maxCards).cards : [];
    if (!page || cards.length === 0) {
      stats.expensiveMissing++;
      if (++consecutive >= (o.maxConsecutiveFailures ?? EDHREC_MAX_CONSECUTIVE_FAILURES)) {
        log(`edhrec expensive: ${consecutive} misses in a row, stopping`);
        break;
      }
      continue;
    }
    consecutive = 0;
    out[key] = { deckCount: page.numDecks, cards };
    stats.expensiveWritten++;
  }
  return out;
}

export interface FetchEdhrecResult {
  file: EdhrecFile;
  gz: Buffer;
  /** null when not asked for, or when no expensive view could be fetched. */
  expensive: { file: EdhrecExpensiveFile; gz: Buffer } | null;
  stats: EdhrecStats;
}

export async function fetchEdhrec(o: FetchEdhrecOptions): Promise<FetchEdhrecResult> {
  const log = o.log ?? (() => {});
  const top = o.top ?? DEFAULT_COMMANDERS;
  const maxCards = o.maxCards ?? MAX_CARDS_PER_COMMANDER;
  const stats: EdhrecStats = {
    requested: 0,
    written: 0,
    skippedUnmapped: 0,
    failed: 0,
    pairsRequested: 0,
    pairsFromListing: 0,
    pairsWritten: 0,
    pairsMissing: 0,
    expensiveRequested: 0,
    expensiveWritten: 0,
    expensiveMissing: 0,
    droppedCards: 0,
    gzBytes: 0,
    expensiveGzBytes: 0,
  };

  const pairLookup = new Map((o.pairCards ?? []).map((c) => [c.oid, c]));
  const clock = o.clockMs ?? Date.now;
  const start = clock();
  // 1. Popularity listing, 100 per page: year.json, year-2.json, ...
  const popular: PopularCommander[] = [];
  const pages = Math.ceil(top / LISTING_PAGE_SIZE);
  for (let p = 1; p <= pages; p++) {
    const url = `${EDHREC_BASE}/commanders/${p === 1 ? "year" : `year-${p}`}.json`;
    const parsed = parsePopularity(await getJson(o.http, url));
    log(`edhrec listing page ${p}: ${parsed.length} commanders`);
    if (parsed.length === 0) {
      if (p === 1) throw new Error("EDHREC popularity listing unavailable");
      break;
    }
    popular.push(...parsed);
  }
  const queue: QueueItem[] = popular.slice(0, top).map((c) => ({ slug: c.slug, rank: c.rank, name: c.name }));
  const seen = new Set(queue.map((q) => q.slug));
  for (const e of o.extra ?? []) {
    const item = extraToQueueItem(e, o.index);
    if (seen.has(item.slug)) continue;
    seen.add(item.slug);
    queue.push(item);
  }

  // 2. One page per commander. Single failures are counted, never fatal.
  const commanders: Record<string, EdhrecCommander> = {};
  // Key -> the slug that gave its page, for the expensive view.
  const slugs = new Map<string, string>();
  const deadline = start + (o.deadlineMs ?? EDHREC_DEADLINE_MS);
  const maxFails = o.maxConsecutiveFailures ?? EDHREC_MAX_CONSECUTIVE_FAILURES;
  let consecutive = 0;
  for (const q of queue) {
    if (clock() > deadline) {
      stats.aborted = "deadline reached";
      break;
    }
    stats.requested++;
    let page: CommanderPage | null = null;
    try {
      page = parseCommanderPage(await getJson(o.http, `${EDHREC_BASE}/commanders/${q.slug}.json`));
    } catch (e) {
      if (e instanceof EdhrecAbort) {
        stats.aborted = e.message;
        break;
      }
      log(`edhrec ${q.slug}: ${(e as Error).message}`);
    }
    if (!page) {
      stats.failed++;
      log(`edhrec ${q.slug}: failed or unparseable, skipped`);
      if (++consecutive >= maxFails) {
        stats.aborted = `${consecutive} consecutive failures`;
        break;
      }
      continue;
    }
    consecutive = 0;
    const single = o.index.byName(page.name) ?? (q.name ? o.index.byName(q.name) : undefined);
    // The listing has partner pairs as "A // B" entries; a full-name match above wins, so a double-faced
    // commander (also "A // B") stays a single.
    const pair = single ? null : resolveListedPair(page.name, q.name, o.index, pairLookup);
    const oid = single ?? pair?.key;
    if (!oid) {
      stats.skippedUnmapped++;
      log(`edhrec ${page.name}: not in cards.json.gz, skipped`);
      continue;
    }
    const { cards, dropped } = mapCards(page, new Set(pair?.oids ?? [oid]), o.index, maxCards);
    stats.droppedCards += dropped;
    slugs.set(oid, q.slug);
    if (pair) stats.pairsFromListing++;
    const rank = q.rank ?? page.rank;
    commanders[oid] = {
      ...(rank ? { n: rank } : {}),
      deckCount: page.numDecks,
      themes: page.themes,
      cards,
    };
    stats.written++;
  }

  let blocked = false;
  if (!stats.aborted && o.pairCards) {
    blocked = await fetchPairs(o, commanders, slugs, deadline, clock, stats, log);
  }

  if (stats.aborted) {
    log(`EDHREC ABORTED: ${stats.aborted} after ${stats.written} commanders`);
    if (stats.written === 0) throw new Error(`EDHREC aborted: ${stats.aborted}`);
  }
  const views = o.expensive && !stats.aborted && !blocked;
  const byKey = views ? await fetchExpensive(o, slugs, clock, stats, log) : {};

  const builtAt = (o.now?.() ?? new Date()).toISOString();
  const file: EdhrecFile = { schemaVersion: EDHREC_SCHEMA_VERSION, builtAt, commanders };
  const { gz, trimmedTo } = packWithCap(file);
  if (trimmedTo !== null) log(`edhrec: over size cap, trimmed card lists to ${trimmedTo}`);
  stats.gzBytes = gz.length;
  let expensive: FetchEdhrecResult["expensive"] = null;
  if (Object.keys(byKey).length > 0) {
    const f: EdhrecExpensiveFile = { schemaVersion: EDHREC_SCHEMA_VERSION, builtAt, commanders: byKey };
    const packed = packWithCap(f);
    if (packed.trimmedTo !== null)
      log(`edhrec expensive: over size cap, trimmed card lists to ${packed.trimmedTo}`);
    stats.expensiveGzBytes = packed.gz.length;
    expensive = { file: f, gz: packed.gz };
  }
  return { file, gz, expensive, stats };
}
