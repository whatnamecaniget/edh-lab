import type { CardIndex, CompactCard, CompactPrint } from "@edh-lab/core";
import { base } from "$app/paths";
import { loadChunk } from "../stale";
import type { namesOnly, withPrints } from "./index-builder";
import type { DataMeta, LoadOptions, loadCards, loadPrints, Progress } from "./loader";

export type DataStatus = "idle" | "loading" | "ready" | "error";

/** What the store needs from the loader; injected so the store can be tested without a worker. */
export interface StoreDeps {
  loadCards: typeof loadCards;
  loadPrints: typeof loadPrints;
  namesOnly: typeof namesOnly;
  withPrints: typeof withPrints;
  options(onProgress: (p: Progress) => void, onMeta: (m: DataMeta) => void): LoadOptions;
}

async function browserDeps(): Promise<StoreDeps> {
  // Lazy: the loader, the index builder and the worker stay out of the initial bundle.
  const [loader, index, worker] = await loadChunk(() =>
    Promise.all([import("./loader"), import("./index-builder"), import("./worker-client")]),
  );
  const backend = worker.createDataBackend();
  return {
    loadCards: loader.loadCards,
    loadPrints: loader.loadPrints,
    namesOnly: index.namesOnly,
    withPrints: index.withPrints,
    options: (onProgress, onMeta) => ({
      fetch: (input, init) => fetch(input, init),
      base,
      cache: backend.cache,
      parse: backend.parse,
      onProgress: throttled(onProgress),
      onMeta,
    }),
  };
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/**
 * Card data for the app. The cards (every page that needs card data) and the printings (per-printing
 * prices and set + collector number matching: the collection and the import page) have their own status,
 * so a failed printings download never takes down a page that only needs the cards.
 */
export class CardDataStore {
  /** The cards: every card-data page waits for these. */
  status = $state<DataStatus>("idle");
  error = $state<string | null>(null);
  progress = $state.raw<Progress | null>(null);
  cards = $state.raw<CompactCard[]>([]);
  meta = $state.raw<DataMeta | null>(null);
  /** True when the network failed and the cards from the last visit are shown. */
  stale = $state(false);

  /** The printings: only pages that call `loadPrints()` wait for these. */
  printsStatus = $state<DataStatus>("idle");
  printsError = $state<string | null>(null);
  printsProgress = $state.raw<Progress | null>(null);
  /** Empty until the printings are loaded. */
  prints = $state.raw<CompactPrint[]>([]);
  /** True when the network failed and printings from an earlier visit are shown. */
  printsStale = $state(false);

  /**
   * Name lookup once the cards are loaded. byPrintId, bySetCn and printsByOid stay empty until the
   * printings are loaded (`printsReady`); code that matches printings must call `loadPrints()` first.
   */
  index = $state.raw<CardIndex | null>(null);

  private deps: Promise<StoreDeps> | null = null;
  private cardsTask: Promise<void> | null = null;
  private printsTask: Promise<void> | null = null;
  /** The build being loaded, as soon as meta.json (or the cached copy) says which. */
  private build: { promise: Promise<DataMeta>; resolve: (m: DataMeta) => void; reject: (e: unknown) => void };

  constructor(private readonly makeDeps: () => Promise<StoreDeps> = browserDeps) {
    this.build = this.newBuild();
  }

  get printsReady(): boolean {
    return this.printsStatus === "ready";
  }

  /** Load the cards once; later calls share the same promise. After an error, calling again retries. */
  load(): Promise<void> {
    if (this.status === "ready") return Promise.resolve();
    this.cardsTask ??= this.runCards();
    return this.cardsTask;
  }

  /**
   * Load the cards and the printings. The printings start as soon as the build is known, alongside the
   * cards. After a printings error, calling again retries the printings only.
   */
  loadPrints(): Promise<void> {
    const cards = this.load();
    if (this.printsStatus === "ready") return cards;
    this.printsTask ??= this.runPrints();
    return Promise.all([cards, this.printsTask]).then(() => undefined);
  }

  /** Retry after an error (cards only; pages that need printings call `loadPrints()`). */
  reload(): Promise<void> {
    return this.load();
  }

  private newBuild() {
    let resolve: (m: DataMeta) => void = () => {};
    let reject: (e: unknown) => void = () => {};
    const promise = new Promise<DataMeta>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    promise.catch(() => undefined); // awaited by the printings; a cards failure is reported there
    return { promise, resolve, reject };
  }

  private getDeps(): Promise<StoreDeps> {
    this.deps ??= this.makeDeps().catch((err: unknown) => {
      this.deps = null; // a failed chunk load may succeed on retry
      throw err;
    });
    return this.deps;
  }

  private async runCards(): Promise<void> {
    this.status = "loading";
    this.error = null;
    try {
      const deps = await this.getDeps();
      const opts = deps.options(
        (p) => {
          this.progress = p;
        },
        (m) => this.build.resolve(m),
      );
      const r = await deps.loadCards(opts);
      this.cards = r.cards;
      this.index = deps.namesOnly(r.byName);
      this.meta = r.meta;
      this.stale = r.stale;
      this.build.resolve(r.meta);
      this.status = "ready";
    } catch (err) {
      this.error = message(err);
      this.status = "error";
      this.build.reject(err);
      this.build = this.newBuild();
    } finally {
      this.cardsTask = null;
    }
  }

  private async runPrints(): Promise<void> {
    this.printsStatus = "loading";
    this.printsError = null;
    try {
      const deps = await this.getDeps();
      const opts = deps.options(
        (p) => {
          this.printsProgress = p;
        },
        () => {},
      );
      const r = await deps.loadPrints(opts, this.meta ?? this.build.promise);
      if (this.status !== "ready") await this.load();
      if (this.status !== "ready" || !this.index) throw new Error(this.error ?? "The cards did not load.");
      this.prints = r.prints;
      this.index = deps.withPrints(this.index.byName, r.prints);
      this.printsStale = r.stale;
      this.printsStatus = "ready";
    } catch (err) {
      this.printsError = message(err);
      this.printsStatus = "error";
    } finally {
      this.printsTask = null;
    }
  }
}

/**
 * Progress arrives per network chunk (hundreds per file); passing each one to the UI re-renders the
 * gate that often. Pass meta/parse events and finished downloads, and at most one other per 100 ms.
 */
function throttled(fn: (p: Progress) => void, ms = 100): (p: Progress) => void {
  let last = 0;
  return (p) => {
    const now = Date.now();
    const finished = p.total !== undefined && p.loaded >= p.total;
    if (p.phase !== "download" || finished || now - last >= ms) {
      last = now;
      fn(p);
    }
  };
}

export const cardData = new CardDataStore();
