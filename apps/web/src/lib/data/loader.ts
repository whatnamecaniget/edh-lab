import { CARD_SCHEMA_VERSION, COMPACT_CARDS_FILE, type CompactCard, type CompactPrint } from "@edh-lab/core";

export interface DataMeta {
  schemaVersion: number;
  builtAt: string;
  counts?: { cards: number; prints: number };
  /** Card file of this build; absent before cards.v2.json.gz existed. */
  cardsFile?: string;
}

export interface CachedFile {
  name: string;
  builtAt: string;
  bytes: ArrayBuffer;
}

/** put() may take ownership of (detach) the bytes it is given. */
export interface FileCache {
  get(name: string): Promise<CachedFile | undefined>;
  put(file: CachedFile): Promise<void>;
  delete(name: string): Promise<void>;
}

export interface ParsedCards {
  cards: CompactCard[];
  /** core's CardIndex.byName for these cards. */
  byName: Map<string, CompactCard>;
}

export interface ParsedPrints {
  prints: CompactPrint[];
}

/** Decompress, parse and index one data file. The worker backend may detach (transfer) the bytes. */
export interface Parser {
  /** `signal` aborts a parse whose result is no longer wanted (stops the work and its hand-over). */
  cards(bytes: ArrayBuffer, signal?: AbortSignal): Promise<ParsedCards>;
  prints(bytes: ArrayBuffer, signal?: AbortSignal): Promise<ParsedPrints>;
}

export interface Progress {
  file: string;
  phase: "meta" | "download" | "parse";
  loaded: number;
  /** Bytes from Content-Length, if the server sent it. */
  total?: number;
}

export interface LoadOptions {
  fetch: typeof fetch;
  /** SvelteKit `base`, e.g. "/edh-lab" or "". */
  base: string;
  cache: FileCache;
  parse: Parser;
  onProgress?: (p: Progress) => void;
  /** Called once the build to load is known (fresh meta.json, or the cached one when offline). */
  onMeta?: (meta: DataMeta) => void;
}

export interface CardsResult extends ParsedCards {
  meta: DataMeta;
  /** True when the network failed and the cached copy was used. */
  stale: boolean;
}

export interface PrintsResult extends ParsedPrints {
  /** True when the network failed and a cached copy from an older build was used. */
  stale: boolean;
}

export class DataError extends Error {
  override name = "DataError";
}

/** Thrown for a schema we must not read; never papered over by the cache fallback. */
class SchemaError extends DataError {}

export const META = "meta.json";
export const CARDS = "cards.json.gz";
export const PRINTS = "prints.json.gz";

/**
 * The two card files, newest first. Each is cached under its own name, so an older app still open in another
 * tab never reads the new format from the row it knows (CARDS).
 */
const CARD_FILES = [COMPACT_CARDS_FILE, CARDS];

/** Only names this app can read; anything else (or nothing) means the original file. */
const cardsFileOf = (meta: DataMeta) => (meta.cardsFile === COMPACT_CARDS_FILE ? COMPACT_CARDS_FILE : CARDS);

const DAMAGED =
  "The saved card data is damaged and the network is unavailable. Reconnect and reload to download it again.";
const couldNotDownload = (err: unknown) =>
  new DataError(
    `Could not download the card data (${err instanceof Error ? err.message : String(err)}). Check your connection and try again.`,
  );

async function download(opts: LoadOptions, file: string, phase: Progress["phase"]): Promise<ArrayBuffer> {
  const res = await opts.fetch(`${opts.base}/data/${file}`, { cache: "no-cache" });
  if (!res.ok) throw new DataError(`${file}: HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length")) || undefined;
  if (!res.body) {
    const buf = await res.arrayBuffer();
    opts.onProgress?.({ file, phase, loaded: buf.byteLength, total: buf.byteLength });
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    opts.onProgress?.({ file, phase, loaded, total });
  }
  if (chunks.length === 0) opts.onProgress?.({ file, phase, loaded: 0, total });
  const out = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out.buffer;
}

function parseMeta(bytes: ArrayBuffer): DataMeta {
  const meta = JSON.parse(new TextDecoder().decode(bytes)) as DataMeta;
  if (Math.floor(meta.schemaVersion) > CARD_SCHEMA_VERSION) {
    throw new SchemaError(
      `The card data uses schema ${meta.schemaVersion}, which is newer than this app understands (${CARD_SCHEMA_VERSION}). Reload the page to get the latest app.`,
    );
  }
  return meta;
}

const getQuietly = (cache: FileCache, name: string) => cache.get(name).catch(() => undefined);
const dropQuietly = async (cache: FileCache, names: string[]) => {
  for (const name of names) await cache.delete(name).catch(() => undefined);
};

async function parseCards(
  opts: LoadOptions,
  file: string,
  bytes: ArrayBuffer,
  signal?: AbortSignal,
): Promise<ParsedCards> {
  opts.onProgress?.({ file, phase: "parse", loaded: bytes.byteLength });
  return opts.parse.cards(bytes, signal);
}

async function parsePrints(
  opts: LoadOptions,
  bytes: ArrayBuffer,
  signal?: AbortSignal,
): Promise<ParsedPrints> {
  opts.onProgress?.({ file: PRINTS, phase: "parse", loaded: bytes.byteLength });
  return opts.parse.prints(bytes, signal);
}

/**
 * Store fresh downloads, in order, stopping at the first failed write: a later file (meta.json) must never
 * describe an earlier one that was not saved. A failed write only costs a re-download next time.
 */
async function store(opts: LoadOptions, builtAt: string, files: [string, ArrayBuffer][]): Promise<boolean> {
  for (const [name, bytes] of files) {
    try {
      await opts.cache.put({ name, builtAt, bytes });
    } catch {
      return false;
    }
  }
  return true;
}

/** The cached card file, whichever of the two it is. */
async function cachedCardsFile(cache: FileCache): Promise<CachedFile | undefined> {
  for (const name of CARD_FILES) {
    const file = await getQuietly(cache, name);
    if (file) return file;
  }
  return undefined;
}

/**
 * Parse a cached file straight away, before meta.json says whether it is current: the IndexedDB read,
 * parse and hand-over then overlap the meta round trip. `cancel()` stops it once the copy is known to be
 * out of date. A failure is handled where the result is awaited.
 */
function speculate<T>(
  cached: CachedFile | undefined,
  parse: (bytes: ArrayBuffer, signal: AbortSignal) => Promise<T>,
): { result: Promise<T>; cancel(): void } | undefined {
  if (!cached) return undefined;
  const ctrl = new AbortController();
  const result = parse(cached.bytes, ctrl.signal);
  result.catch(() => undefined);
  return { result, cancel: () => ctrl.abort() };
}

/** Read and parse the cached copy again (after a speculative parse of it was cancelled). */
async function reparse<T>(
  opts: LoadOptions,
  name: string,
  parse: (bytes: ArrayBuffer) => Promise<T>,
): Promise<T> {
  const file = await getQuietly(opts.cache, name);
  if (!file) throw new DataError(DAMAGED);
  return parse(file.bytes);
}

/**
 * Load the cards (one record per oracle card). Always asks for meta.json; downloads the card file it names only
 * when `builtAt` differs from the cached copy. If the network fails and a cache exists, uses it and marks
 * the result stale; without a cache, a failed compact download falls back to CARDS. Printings are separate (loadPrints), so pages without prices never download them.
 */
export async function loadCards(opts: LoadOptions): Promise<CardsResult> {
  // Ask the network while the cache is read: the worker behind the cache may still be starting.
  const metaDownload = download(opts, META, "meta");
  metaDownload.catch(() => undefined); // awaited below; this keeps an early failure from being unhandled
  const [cachedMeta, cachedCards] = await Promise.all([
    getQuietly(opts.cache, META),
    cachedCardsFile(opts.cache),
  ]);
  const cachedName = cachedCards?.name ?? CARDS;
  const cached = cachedMeta && cachedCards ? { meta: cachedMeta, builtAt: cachedCards.builtAt } : undefined;
  let fromCache = speculate(cached && cachedCards, (b, s) => parseCards(opts, cachedName, b, s));
  let cancelled = false;
  let meta: DataMeta;
  let metaBytes: ArrayBuffer;
  let bytes: ArrayBuffer;
  let name: string;
  try {
    metaBytes = await metaDownload;
    meta = parseMeta(metaBytes);
    opts.onMeta?.(meta);
    if (fromCache && cached?.builtAt === meta.builtAt) {
      try {
        return { ...(await fromCache.result), meta, stale: false };
      } catch {
        // Corrupt cache: drop it and download a fresh copy below.
        await dropQuietly(opts.cache, [cachedName]);
        fromCache = undefined;
      }
    } else if (fromCache) {
      // Out of date: stop parsing it and handing it to the page.
      fromCache.cancel();
      cancelled = true;
    }
    name = cardsFileOf(meta);
    try {
      bytes = await download(opts, name, "download");
    } catch (err) {
      // With no cached copy to fall back on, the original file (still published) is better than an error.
      if (fromCache || name === CARDS) throw err;
      name = CARDS;
      bytes = await download(opts, name, "download");
    }
  } catch (err) {
    if (err instanceof SchemaError) throw err;
    if (cached && fromCache) {
      const old = parseMeta(cached.meta.bytes);
      opts.onMeta?.(old);
      try {
        const parsed = cancelled
          ? await reparse(opts, cachedName, (b) => parseCards(opts, cachedName, b))
          : await fromCache.result;
        return { ...parsed, meta: old, stale: true };
      } catch {
        await dropQuietly(opts.cache, [META, cachedName]);
        throw new DataError(DAMAGED);
      }
    }
    throw couldNotDownload(err);
  }
  // Cards before meta: a cached meta always describes a cached cards file.
  const storing = store(opts, meta.builtAt, [
    [name, bytes.slice(0)],
    [META, metaBytes],
  ]).then(async (saved) => {
    // One card file is kept: the other would take space, and be preferred or fallen back to when out of date.
    if (saved)
      await dropQuietly(
        opts.cache,
        CARD_FILES.filter((f) => f !== name),
      );
  });
  const parsed = await parseCards(opts, name, bytes);
  await storing;
  return { ...parsed, meta, stale: false };
}

/**
 * Load the printings (prices per printing, set + collector number matching) for the build `meta`
 * describes. Uses the cached copy when its builtAt matches; otherwise downloads, falling back to an older
 * cached copy (stale) when the network fails. `meta` may still be on its way: the cached copy is read
 * and parsed meanwhile.
 */
export async function loadPrints(
  opts: LoadOptions,
  meta: DataMeta | Promise<DataMeta>,
): Promise<PrintsResult> {
  const cached = await getQuietly(opts.cache, PRINTS);
  let fromCache = speculate(cached, (b, s) => parsePrints(opts, b, s));
  let cancelled = false;
  const { builtAt } = await meta;
  if (fromCache && cached?.builtAt === builtAt) {
    try {
      return { ...(await fromCache.result), stale: false };
    } catch {
      await dropQuietly(opts.cache, [PRINTS]);
      fromCache = undefined;
    }
  } else if (fromCache) {
    fromCache.cancel();
    cancelled = true;
  }
  let bytes: ArrayBuffer;
  try {
    bytes = await download(opts, PRINTS, "download");
  } catch (err) {
    if (fromCache) {
      try {
        const parsed = cancelled
          ? await reparse(opts, PRINTS, (b) => parsePrints(opts, b))
          : await fromCache.result;
        return { ...parsed, stale: true };
      } catch {
        await dropQuietly(opts.cache, [PRINTS]);
        throw new DataError(DAMAGED);
      }
    }
    throw couldNotDownload(err);
  }
  const storing = store(opts, builtAt, [[PRINTS, bytes.slice(0)]]);
  const parsed = await parsePrints(opts, bytes);
  await storing;
  return { ...parsed, stale: false };
}
