import type { CardIndex, CompactCard, CompactPrint } from "@edh-lab/core";
import { base } from "$app/paths";
import { loadChunk } from "../stale";
import type { DataMeta, LoadOptions, PrintsResult, Progress } from "./loader";
import type { DataBackend } from "./worker-client";

export type DataStatus = "idle" | "loading" | "ready" | "error";

class CardDataStore {
  /** Status of everything asked for so far: the cards, plus the printings once `loadPrints()` was called. */
  status = $state<DataStatus>("idle");
  cards = $state.raw<CompactCard[]>([]);
  /** Empty until `loadPrints()` finished. */
  prints = $state.raw<CompactPrint[]>([]);
  /**
   * Name lookup once the cards are loaded. byPrintId, bySetCn and printsByOid stay empty until
   * `loadPrints()` finished (`printsReady`); code that matches printings must call it first.
   */
  index = $state.raw<CardIndex | null>(null);
  printsReady = $state(false);
  meta = $state.raw<DataMeta | null>(null);
  progress = $state.raw<Progress | null>(null);
  /** True when the network failed and cached data is shown. */
  stale = $state(false);
  error = $state<string | null>(null);

  private wantPrints = false;
  private cardsStale = false;
  private printsStale = false;
  private inflight: Promise<void> | null = null;
  private backend: DataBackend | null = null;

  /** Load the cards once; later calls share the same promise. After an error, calling again retries. */
  load(): Promise<void> {
    if (this.status === "ready") return Promise.resolve();
    this.inflight ??= this.run();
    return this.inflight;
  }

  /** Load the cards and the printings (per-printing prices, set + collector number matching). */
  loadPrints(): Promise<void> {
    this.wantPrints = true;
    if (this.printsReady) return Promise.resolve();
    this.inflight ??= this.run();
    return this.inflight;
  }

  reload(): Promise<void> {
    return this.load();
  }

  private async run(): Promise<void> {
    this.status = "loading";
    this.error = null;
    try {
      // Lazy: the loader, the index builder and the worker stay out of the initial bundle.
      const [{ loadCards, loadPrints }, { namesOnly, withPrints }, worker] = await loadChunk(() =>
        Promise.all([import("./loader"), import("./index-builder"), import("./worker-client")]),
      );
      this.backend ??= worker.createDataBackend();
      let meta: (m: DataMeta) => void = () => {};
      const metaKnown = new Promise<DataMeta>((resolve) => {
        meta = resolve;
      });
      if (this.meta) meta(this.meta);
      const opts: LoadOptions = {
        fetch: (input, init) => fetch(input, init),
        base,
        cache: this.backend.cache,
        parse: this.backend.parse,
        onProgress: throttled((p) => {
          this.progress = p;
        }),
        onMeta: meta,
      };
      // Printings, when asked for, download alongside the cards as soon as meta.json says which build.
      let prints: Promise<PrintsResult> | null = null;
      const startPrints = (): Promise<PrintsResult> | null => {
        if (this.wantPrints && !this.printsReady && !prints) {
          prints = loadPrints(opts, metaKnown);
          // Handled where it is awaited; this keeps an early failure from being reported as unhandled.
          prints.catch(() => undefined);
        }
        return prints;
      };
      startPrints();
      if (!this.index) {
        const r = await loadCards(opts);
        this.cards = r.cards;
        this.index = namesOnly(r.byName);
        this.meta = r.meta;
        this.cardsStale = r.stale;
      }
      // Checked again after the cards: loadPrints() may have been called while they were loading.
      const pendingPrints = startPrints();
      if (pendingPrints) {
        const r = await pendingPrints;
        this.prints = r.prints;
        this.index = withPrints((this.index as CardIndex).byName, r.prints);
        this.printsStale = r.stale;
        this.printsReady = true;
      }
      this.stale = this.cardsStale || this.printsStale;
      this.status = "ready";
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      this.status = "error";
    } finally {
      this.inflight = null;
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
