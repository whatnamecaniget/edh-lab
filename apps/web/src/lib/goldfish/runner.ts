import {
  type Accumulator,
  BATCH_SIZE,
  type CompiledDeck,
  createAccumulator,
  type GoldfishOptions,
  mergeAccumulators,
  runBatch,
} from "@edh-lab/core";
import type { WorkerRequest, WorkerResponse } from "./protocol";

export interface GoldfishProgress {
  games: number;
  total: number;
  gamesPerMin: number;
  partial: Accumulator;
}

export interface GoldfishRunner {
  run(
    deck: CompiledDeck,
    opts: GoldfishOptions,
    onProgress: (p: GoldfishProgress) => void,
  ): Promise<Accumulator>;
  /** Rejects the active run; batches still in flight are discarded when they come back. */
  cancel(): void;
  /** Terminates all workers (they are recreated by the next run) and rejects the active run. */
  dispose(): void;
}

export interface RunnerOptions {
  poolSize?: number;
  workerFactory?: () => Worker;
}

/** Pool size: leave one core for the UI thread, at most 8. */
export function defaultPoolSize(): number {
  const cores = typeof navigator === "undefined" ? 1 : navigator.hardwareConcurrency || 1;
  return Math.max(1, Math.min(8, cores - 1));
}

function runSafely(
  deck: CompiledDeck | undefined,
  cache: { runId: number; deck: CompiledDeck } | null,
  m: WorkerRequest,
): { response: WorkerResponse; cache: { runId: number; deck: CompiledDeck } | null } {
  const next = deck ? { runId: m.runId, deck } : cache;
  try {
    if (!next || next.runId !== m.runId) throw new Error("deck not loaded for this run");
    const t0 = performance.now();
    const acc = runBatch(next.deck, m.opts, m.batchIndex, m.games);
    const ms = performance.now() - t0;
    return { response: { type: "done", runId: m.runId, batchIndex: m.batchIndex, acc, ms }, cache: next };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { response: { type: "error", runId: m.runId, batchIndex: m.batchIndex, message }, cache: next };
  }
}

/** A same-thread stand-in for a Worker, used when Worker is unavailable. Yields to the event loop per batch. */
class InlineWorker {
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  private cache: { runId: number; deck: CompiledDeck } | null = null;
  private dead = false;
  postMessage(m: WorkerRequest): void {
    setTimeout(() => {
      if (this.dead) return;
      const r = runSafely(m.deck, this.cache, m);
      this.cache = r.cache;
      this.onmessage?.({ data: r.response } as MessageEvent<WorkerResponse>);
    }, 0);
  }
  terminate(): void {
    this.dead = true;
  }
}

function defaultFactory(): Worker {
  if (typeof Worker === "undefined") return new InlineWorker() as unknown as Worker;
  return new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" });
}

interface Slot {
  worker: Worker;
  /** Batch index in flight, or null when idle. */
  batch: number | null;
  /** Run whose deck this worker has cached. */
  deckRun: number;
}

interface ActiveRun {
  id: number;
  deck: CompiledDeck;
  opts: GoldfishOptions;
  next: number;
  batches: number;
  total: number;
  done: number;
  acc: Accumulator;
  started: number;
  onProgress: (p: GoldfishProgress) => void;
  resolve: (a: Accumulator) => void;
  reject: (e: Error) => void;
}

export function createGoldfishRunner(options: RunnerOptions = {}): GoldfishRunner {
  const factory = options.workerFactory ?? defaultFactory;
  const size = Math.max(1, Math.floor(options.poolSize ?? defaultPoolSize()));
  let slots: Slot[] = [];
  let runCounter = 0;
  let active: ActiveRun | null = null;

  const terminate = (): void => {
    for (const s of slots) s.worker.terminate();
    slots = [];
  };

  const fail = (run: ActiveRun, message: string): void => {
    active = null;
    terminate();
    run.reject(new Error(message));
  };

  const pump = (): void => {
    const run = active;
    if (!run) return;
    for (const slot of slots) {
      if (run.next >= run.batches) break;
      if (slot.batch !== null) continue;
      const batchIndex = run.next++;
      const games = Math.min(BATCH_SIZE, run.total - batchIndex * BATCH_SIZE);
      const msg: WorkerRequest = { type: "run", runId: run.id, opts: run.opts, batchIndex, games };
      if (slot.deckRun !== run.id) {
        msg.deck = run.deck;
        slot.deckRun = run.id;
      }
      slot.batch = batchIndex;
      slot.worker.postMessage(msg);
    }
  };

  const onMessage = (slot: Slot, m: WorkerResponse): void => {
    slot.batch = null;
    const run = active;
    if (!run || m.runId !== run.id) {
      pump(); // a discarded batch of a cancelled run: this worker is free again
      return;
    }
    if (m.type === "error") {
      fail(run, `Batch ${m.batchIndex + 1} of ${run.batches} failed: ${m.message}`);
      return;
    }
    run.acc = mergeAccumulators(run.acc, m.acc);
    run.done += 1;
    const elapsedMin = (performance.now() - run.started) / 60_000;
    try {
      run.onProgress({
        games: run.acc.games,
        total: run.total,
        gamesPerMin: elapsedMin > 0 ? run.acc.games / elapsedMin : 0,
        partial: run.acc,
      });
    } catch {
      // a throwing progress callback must not break the run
    }
    if (run.done === run.batches) {
      active = null;
      run.resolve(run.acc);
    } else pump();
  };

  const onError = (slot: Slot, message: string): void => {
    const run = active;
    const batch = slot.batch;
    if (!run || batch === null) {
      terminate();
      return;
    }
    fail(run, `Batch ${batch + 1} of ${run.batches} failed: ${message}`);
  };

  const ensurePool = (): void => {
    if (slots.length > 0) return;
    slots = Array.from({ length: size }, () => {
      const slot: Slot = { worker: factory(), batch: null, deckRun: -1 };
      slot.worker.onmessage = (e: MessageEvent<WorkerResponse>) => onMessage(slot, e.data);
      slot.worker.onerror = (e: ErrorEvent) => onError(slot, e.message || "Worker failed");
      return slot;
    });
  };

  return {
    run(deck, opts, onProgress) {
      active?.reject(new Error("Run cancelled"));
      active = null;
      ensurePool();
      const total = opts.games;
      return new Promise<Accumulator>((resolve, reject) => {
        active = {
          id: ++runCounter,
          deck,
          opts,
          next: 0,
          batches: Math.ceil(total / BATCH_SIZE),
          total,
          done: 0,
          acc: createAccumulator(deck, opts.maxTurns),
          started: performance.now(),
          onProgress,
          resolve,
          reject,
        };
        pump();
      });
    },
    cancel() {
      const run = active;
      active = null;
      run?.reject(new Error("Run cancelled"));
    },
    dispose() {
      const run = active;
      active = null;
      terminate();
      run?.reject(new Error("Run cancelled"));
    },
  };
}
