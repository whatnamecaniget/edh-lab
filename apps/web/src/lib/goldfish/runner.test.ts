import {
  type Accumulator,
  type CompiledDeck,
  compileDeck,
  type GoldfishOptions,
  resolveOptions,
  runBatch,
  runGoldfish,
  syntheticBenchCombos,
  syntheticBenchDeck,
} from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import type { WorkerRequest, WorkerResponse } from "./protocol";
import { createGoldfishRunner } from "./runner";

const deck = compileDeck(syntheticBenchDeck(), { combos: syntheticBenchCombos() });
const opts = (games: number): GoldfishOptions => resolveOptions({ games, seed: 7, maxTurns: 10 });

/** Runs batches in-thread, answering asynchronously, like a Worker would (messages are structured-cloned). */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((e: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  received: WorkerRequest[] = [];
  held: (() => void)[] = [];
  private cache: { runId: number; deck: CompiledDeck } | null = null;
  constructor(private readonly mode: { hold?: boolean; failBatch?: number; throwError?: boolean } = {}) {
    FakeWorker.all.push(this);
  }
  postMessage(raw: WorkerRequest): void {
    const m = structuredClone(raw);
    this.received.push(m);
    const work = () => {
      if (this.terminated) return;
      if (m.deck) this.cache = { runId: m.runId, deck: m.deck };
      let r: WorkerResponse;
      if (this.mode.failBatch === m.batchIndex) {
        if (this.mode.throwError) {
          this.onerror?.({ message: "boom" } as ErrorEvent);
          return;
        }
        r = { type: "error", runId: m.runId, batchIndex: m.batchIndex, message: "boom" };
      } else if (!this.cache || this.cache.runId !== m.runId) {
        r = { type: "error", runId: m.runId, batchIndex: m.batchIndex, message: "no deck" };
      } else {
        const acc = runBatch(this.cache.deck, m.opts, m.batchIndex, m.games);
        r = { type: "done", runId: m.runId, batchIndex: m.batchIndex, acc, ms: 1 };
      }
      this.onmessage?.({ data: r } as MessageEvent<WorkerResponse>);
    };
    if (this.mode.hold) this.held.push(work);
    else setTimeout(work, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

const factory =
  (mode: ConstructorParameters<typeof FakeWorker>[0] = {}) =>
  () =>
    new FakeWorker(mode) as unknown as Worker;

describe("goldfish runner", () => {
  it("merges to the same result for pool sizes 1, 3 and 8", async () => {
    const o = opts(20_000);
    const expected = runGoldfish(deck, o);
    const results: Accumulator[] = [];
    for (const poolSize of [1, 3, 8]) {
      const runner = createGoldfishRunner({ poolSize, workerFactory: factory() });
      results.push(await runner.run(deck, o, () => {}));
      runner.dispose();
    }
    for (const r of results) expect(r).toEqual(expected);
    expect(expected.games).toBe(20_000);
  }, 30_000);

  it("progress is monotone and ends at games", async () => {
    FakeWorker.all = [];
    const o = opts(9_000);
    const seen: number[] = [];
    const runner = createGoldfishRunner({ poolSize: 3, workerFactory: factory() });
    await runner.run(deck, o, (p) => {
      seen.push(p.games);
      expect(p.total).toBe(9_000);
      expect(p.partial.games).toBe(p.games);
    });
    expect(seen.length).toBe(5);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1] ?? 0);
    expect(seen.at(-1)).toBe(9_000);
    // the deck is posted once per worker per run, not per batch
    const withDeck = FakeWorker.all.flatMap((w) => w.received).filter((m) => m.deck).length;
    expect(withDeck).toBe(3);
  });

  it("reuses workers across runs and re-sends the deck for each run", async () => {
    FakeWorker.all = [];
    const runner = createGoldfishRunner({ poolSize: 2, workerFactory: factory() });
    await runner.run(deck, opts(4_000), () => {});
    await runner.run(deck, opts(4_000), () => {});
    expect(FakeWorker.all.length).toBe(2);
    expect(FakeWorker.all.flatMap((w) => w.received).filter((m) => m.deck).length).toBe(4);
  });

  it("cancel discards in-flight batches (run id check)", async () => {
    FakeWorker.all = [];
    const runner = createGoldfishRunner({ poolSize: 2, workerFactory: factory({ hold: true }) });
    const first = runner.run(deck, opts(8_000), () => {});
    const firstResult = first.catch((e: Error) => e.message);
    runner.cancel();
    expect(await firstResult).toBe("Run cancelled");
    const second = runner.run(deck, opts(2_000), () => {});
    // release the stale batches of run 1, then the new ones as they appear
    for (let i = 0; i < 20; i++) {
      for (const w of FakeWorker.all) for (const f of w.held.splice(0)) f();
      await Promise.resolve();
    }
    const acc = await second;
    expect(acc).toEqual(runGoldfish(deck, opts(2_000)));
  });

  it("a worker error rejects the run naming the batch and terminates the pool", async () => {
    FakeWorker.all = [];
    const runner = createGoldfishRunner({ poolSize: 2, workerFactory: factory({ failBatch: 2 }) });
    await expect(runner.run(deck, opts(10_000), () => {})).rejects.toThrow(/Batch 3 of 5 failed: boom/);
    expect(FakeWorker.all.every((w) => w.terminated)).toBe(true);
  });

  it("an onerror event rejects the run naming the batch and terminates the pool", async () => {
    FakeWorker.all = [];
    const runner = createGoldfishRunner({
      poolSize: 2,
      workerFactory: factory({ failBatch: 1, throwError: true }),
    });
    await expect(runner.run(deck, opts(10_000), () => {})).rejects.toThrow(/Batch 2 of 5 failed: boom/);
    expect(FakeWorker.all.every((w) => w.terminated)).toBe(true);
  });

  it("falls back to in-thread batches without Worker", async () => {
    const o = opts(4_500);
    const runner = createGoldfishRunner({ poolSize: 2 });
    expect(typeof Worker).toBe("undefined");
    expect(await runner.run(deck, o, () => {})).toEqual(runGoldfish(deck, o));
  });
});
