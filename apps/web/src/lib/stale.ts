/** Recovery from stale deploys: hashed chunks of an older build 404 after a new deploy. */

export const STALE_MESSAGE = "The app was updated. Reload to continue.";
const GUARD_KEY = "edh-lab:stale-reload";
/** A second chunk failure within this window of a reload is not retried, so a broken deploy cannot loop. */
const GUARD_MS = 30_000;

export class StaleAppError extends Error {
  constructor() {
    super(STALE_MESSAGE);
    this.name = "StaleAppError";
  }
}

const CHUNK_RE =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i;

export const isChunkMessage = (m: string): boolean => CHUNK_RE.test(m);

export function isChunkError(e: unknown): boolean {
  return e instanceof StaleAppError || (e instanceof Error && isChunkMessage(e.message));
}

export interface StaleDeps {
  storage: Pick<Storage, "getItem" | "setItem">;
  reload: () => void;
  now: () => number;
}

const browserDeps = (): StaleDeps => ({
  // Lazy: reading the global can itself throw (blocked storage, Safari private mode); reloadOnce catches it.
  storage: {
    getItem: (k) => sessionStorage.getItem(k),
    setItem: (k, v) => sessionStorage.setItem(k, v),
  },
  reload: () => location.reload(),
  now: () => Date.now(),
});

const listeners = new Set<() => void>();

/** Called when a chunk failed and the page was not reloaded (the layout shows a Reload banner). */
export function onStale(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Reloads unless we already did within the guard window. Returns true when a reload was started. */
function reloadOnce(d: StaleDeps): boolean {
  try {
    const last = Number(d.storage.getItem(GUARD_KEY) ?? 0);
    if (d.now() - last < GUARD_MS) return false;
    d.storage.setItem(GUARD_KEY, String(d.now()));
  } catch {
    return false; // no storage: cannot guard against a loop, so do not reload
  }
  d.reload();
  return true;
}

/**
 * Runs a dynamic import. On a chunk-load failure the page reloads once (the new HTML references the
 * new chunks); if that already happened it throws a StaleAppError and shows the Reload banner.
 */
export async function loadChunk<T>(load: () => Promise<T>, deps?: StaleDeps): Promise<T> {
  try {
    return await load();
  } catch (e) {
    if (!isChunkError(e)) throw e;
    if (reloadOnce(deps ?? browserDeps())) return new Promise<T>(() => {});
    for (const fn of listeners) fn();
    throw e instanceof StaleAppError ? e : new StaleAppError();
  }
}

/** Maps a raw failure message (e.g. an empty worker error event) to the stale text when it is a chunk failure. */
export const staleMessage = (message: string): string =>
  !message || isChunkMessage(message) ? STALE_MESSAGE : message;
