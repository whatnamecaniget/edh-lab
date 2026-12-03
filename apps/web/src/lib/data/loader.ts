import { CARD_SCHEMA_VERSION } from "@edh-lab/core";
import type { Parsed } from "./parse";

export interface DataMeta {
  schemaVersion: number;
  builtAt: string;
  counts?: { cards: number; prints: number };
}

export interface CachedFile {
  name: string;
  builtAt: string;
  bytes: ArrayBuffer;
}

export interface FileCache {
  get(name: string): Promise<CachedFile | undefined>;
  put(file: CachedFile): Promise<void>;
  delete(name: string): Promise<void>;
}

export type Parser = (files: { cards: ArrayBuffer; prints: ArrayBuffer }) => Promise<Parsed>;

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
}

export interface LoadResult extends Parsed {
  meta: DataMeta;
  /** True when the network failed and the cached copy was used. */
  stale: boolean;
}

export class DataError extends Error {
  override name = "DataError";
}

/** Thrown for a schema we must not read; never papered over by the cache fallback. */
class SchemaError extends DataError {}

const META = "meta.json";
const CARDS = "cards.json.gz";
const PRINTS = "prints.json.gz";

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

interface CachedSet {
  meta: CachedFile;
  cards: CachedFile;
  prints: CachedFile;
}

async function fromCache(opts: LoadOptions, cached: CachedSet, stale: boolean): Promise<LoadResult> {
  const meta = parseMeta(cached.meta.bytes);
  opts.onProgress?.({ file: CARDS, phase: "parse", loaded: cached.cards.bytes.byteLength });
  const parsed = await opts.parse({ cards: cached.cards.bytes, prints: cached.prints.bytes });
  return { ...parsed, meta, stale };
}

async function dropCache(cache: FileCache): Promise<void> {
  for (const name of [META, CARDS, PRINTS]) await cache.delete(name).catch(() => undefined);
}

async function readCache(cache: FileCache): Promise<CachedSet | undefined> {
  try {
    const [meta, cards, prints] = await Promise.all([cache.get(META), cache.get(CARDS), cache.get(PRINTS)]);
    return meta && cards && prints ? { meta, cards, prints } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Load card data. Always asks for meta.json; downloads the big files only when `builtAt` differs
 * from the cached copy. If the network fails and a cache exists, uses it and marks the result stale.
 */
export async function loadCardData(opts: LoadOptions): Promise<LoadResult> {
  let cached = await readCache(opts.cache);
  let meta: DataMeta;
  let metaBytes: ArrayBuffer;
  let cardsBytes: ArrayBuffer;
  let printsBytes: ArrayBuffer;
  try {
    metaBytes = await download(opts, META, "meta");
    meta = parseMeta(metaBytes);
    if (cached && cached.cards.builtAt === meta.builtAt && cached.prints.builtAt === meta.builtAt) {
      try {
        return await fromCache(opts, { ...cached, meta: { ...cached.meta, bytes: metaBytes } }, false);
      } catch (err) {
        if (err instanceof SchemaError) throw err;
        // Corrupt cache: drop it and download fresh copies below.
        await dropCache(opts.cache);
        cached = undefined;
      }
    }
    cardsBytes = await download(opts, CARDS, "download");
    printsBytes = await download(opts, PRINTS, "download");
  } catch (err) {
    if (err instanceof SchemaError) throw err;
    if (cached) {
      try {
        return await fromCache(opts, cached, true);
      } catch (e) {
        if (e instanceof SchemaError) throw e;
        await dropCache(opts.cache);
        throw new DataError(
          "The saved card data is damaged and the network is unavailable. Reconnect and reload to download it again.",
        );
      }
    }
    const why = err instanceof Error ? err.message : String(err);
    throw new DataError(`Could not download the card data (${why}). Check your connection and try again.`);
  }
  for (const [name, bytes] of [
    [META, metaBytes],
    [CARDS, cardsBytes],
    [PRINTS, printsBytes],
  ] as const) {
    await opts.cache.put({ name, builtAt: meta.builtAt, bytes }).catch(() => undefined);
  }
  opts.onProgress?.({ file: CARDS, phase: "parse", loaded: cardsBytes.byteLength });
  const parsed = await opts.parse({ cards: cardsBytes, prints: printsBytes });
  return { ...parsed, meta, stale: false };
}
