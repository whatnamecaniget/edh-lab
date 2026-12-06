import type { CardIndex, CompactCard, CompactPrint } from "@edh-lab/core";
import { base } from "$app/paths";
import { loadChunk } from "../stale";
import type { DataMeta, Progress } from "./loader";

export type DataStatus = "idle" | "loading" | "ready" | "error";

class CardDataStore {
  status = $state<DataStatus>("idle");
  cards = $state.raw<CompactCard[]>([]);
  prints = $state.raw<CompactPrint[]>([]);
  index = $state.raw<CardIndex | null>(null);
  meta = $state.raw<DataMeta | null>(null);
  progress = $state.raw<Progress | null>(null);
  /** True when the network failed and cached data is shown. */
  stale = $state(false);
  error = $state<string | null>(null);

  private inflight: Promise<void> | null = null;

  /** Load once; later calls share the same promise. Call `reload()` to retry after an error. */
  load(): Promise<void> {
    if (this.status === "ready") return Promise.resolve();
    this.inflight ??= this.run();
    return this.inflight;
  }

  reload(): Promise<void> {
    this.inflight = null;
    return this.load();
  }

  private async run(): Promise<void> {
    this.status = "loading";
    this.error = null;
    try {
      // Lazy: Dexie, the loader and the worker stay out of the initial bundle.
      const [{ loadCardData }, { DexieFileCache }, { createWorkerParser }] = await loadChunk(() =>
        Promise.all([import("./loader"), import("./cache"), import("./worker-parser")]),
      );
      const r = await loadCardData({
        fetch: (input, init) => fetch(input, init),
        base,
        cache: new DexieFileCache(),
        parse: createWorkerParser(),
        onProgress: (p) => {
          this.progress = p;
        },
      });
      this.cards = r.cards;
      this.prints = r.prints;
      this.index = r.index;
      this.meta = r.meta;
      this.stale = r.stale;
      this.status = "ready";
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      this.status = "error";
      this.inflight = null;
    }
  }
}

export const cardData = new CardDataStore();
