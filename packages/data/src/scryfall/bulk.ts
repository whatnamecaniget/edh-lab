import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

export const BULK_DATA_URL = "https://api.scryfall.com/bulk-data";
export const USER_AGENT = "EDH-Lab/0.1 (+https://github.com/whatnamecaniget/edh-lab)";
export const MIN_REQUEST_GAP_MS = 100;

export type BulkType = "oracle_cards" | "default_cards";
const WANTED: readonly BulkType[] = ["oracle_cards", "default_cards"];

export interface BulkEntry {
  type: string;
  updated_at: string;
  /** Current Scryfall shape: gzipped JSON Lines. */
  jsonl_download_uri?: string;
  /** Old shape (plain JSON array); fallback only. */
  download_uri?: string;
}

export interface DownloadedBulk {
  path: string;
  updatedAt: string;
}

export type BulkDownloads = Record<BulkType, DownloadedBulk>;

export interface BulkDeps {
  fetch: typeof fetch;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
}

const defaultDeps: BulkDeps = {
  fetch: (input, init) => fetch(input, init),
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** Returns a function that waits so that calls are at least `gapMs` apart. */
export function createThrottle(gapMs: number, deps: Pick<BulkDeps, "now" | "sleep">): () => Promise<void> {
  let last = Number.NEGATIVE_INFINITY;
  return async () => {
    const wait = last + gapMs - deps.now();
    if (wait > 0) await deps.sleep(wait);
    last = deps.now();
  };
}

const headers = (accept: string) => ({
  "User-Agent": USER_AGENT,
  Accept: accept,
});

/** Picks the two bulk files we use from the /bulk-data listing. */
export function pickBulk(listing: { data: BulkEntry[] }): Record<BulkType, BulkEntry> {
  const out: Partial<Record<BulkType, BulkEntry>> = {};
  for (const type of WANTED) {
    const entry = listing.data.find((e) => e.type === type);
    if (!entry) throw new Error(`Scryfall bulk-data has no "${type}" entry`);
    out[type] = entry;
  }
  return out as Record<BulkType, BulkEntry>;
}

const stamp = (updatedAt: string) => updatedAt.replace(/[^0-9A-Za-z]/g, "");

/** True if the file exists and gunzips to the end without error (catches truncated or corrupt caches). */
export async function isValidGzip(path: string): Promise<boolean> {
  try {
    if ((await stat(path)).size === 0) return false;
    await pipeline(createReadStream(path), createGunzip(), new Writable({ write: (_c, _e, cb) => cb() }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Downloads oracle_cards and default_cards into `cacheDir`.
 * Files are named by Scryfall's updated_at, so an unchanged bulk file is reused.
 * Only bulk files are fetched (never per-card API endpoints); requests are >= 100 ms apart.
 */
export async function downloadBulk(
  cacheDir: string,
  overrides: Partial<BulkDeps> = {},
): Promise<BulkDownloads> {
  const deps = { ...defaultDeps, ...overrides };
  const throttle = createThrottle(MIN_REQUEST_GAP_MS, deps);
  await mkdir(cacheDir, { recursive: true });

  await throttle();
  const res = await deps.fetch(BULK_DATA_URL, {
    headers: headers("application/json;q=0.9,*/*;q=0.8"),
  });
  if (!res.ok) throw new Error(`bulk-data listing failed: HTTP ${res.status}`);
  const picked = pickBulk((await res.json()) as { data: BulkEntry[] });

  const result = {} as BulkDownloads;
  for (const type of WANTED) {
    const entry = picked[type];
    const path = join(cacheDir, `${type}-${stamp(entry.updated_at)}.jsonl.gz`);
    result[type] = { path, updatedAt: entry.updated_at };
    if (await isValidGzip(path)) continue;
    await rm(path, { force: true }); // corrupt or truncated cache: download again

    const uri = entry.jsonl_download_uri ?? entry.download_uri;
    if (!uri) throw new Error(`bulk-data entry "${type}" has no download uri`);
    await throttle();
    const dl = await deps.fetch(uri, {
      headers: headers("application/gzip,application/octet-stream;q=0.9,*/*;q=0.8"),
    });
    if (!dl.ok || !dl.body) throw new Error(`download of ${type} failed: HTTP ${dl.status}`);
    const part = `${path}.part`;
    await pipeline(
      Readable.fromWeb(dl.body as import("node:stream/web").ReadableStream),
      createWriteStream(part),
    );
    await rename(part, path);

    // drop stale versions of this file
    for (const f of await readdir(cacheDir)) {
      if (f.startsWith(`${type}-`) && join(cacheDir, f) !== path) {
        await rm(join(cacheDir, f), { force: true });
      }
    }
  }
  return result;
}
