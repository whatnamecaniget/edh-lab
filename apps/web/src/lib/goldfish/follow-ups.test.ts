import {
  compileDeck,
  resolveOptions,
  runBatch,
  syntheticBenchCombos,
  syntheticBenchDeck,
} from "@edh-lab/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleBatch } from "./batch";
import type { WorkerRequest } from "./protocol";
import type { GoldfishRunner } from "./runner";
import { createRunnerHolder } from "./runner-holder";
import { createAnnouncer } from "./throttle";

describe("progress announcer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("announces at most once per 2 s while progress arrives every 100 ms, and the latest value wins", () => {
    const said: number[] = [];
    const a = createAnnouncer<number>((v) => said.push(v));
    for (let i = 1; i <= 100; i++) {
      a.push(i);
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(2000);
    expect(said.length).toBeLessThanOrEqual(6);
    expect(said[0]).toBe(1);
    expect(said.at(-1)).toBe(100);
    expect(said).toEqual([...said].sort((x, y) => x - y));
  });

  it("the final result is announced at once, even inside the interval, and nothing stale follows it", () => {
    const said: string[] = [];
    const a = createAnnouncer<string>((v) => said.push(v));
    a.push("1 of 10");
    a.push("2 of 10");
    a.final("done");
    expect(said).toEqual(["1 of 10", "done"]);
    vi.advanceTimersByTime(10_000);
    expect(said).toEqual(["1 of 10", "done"]);
  });

  it("cancel drops a waiting value", () => {
    const said: number[] = [];
    const a = createAnnouncer<number>((v) => said.push(v));
    a.push(1);
    a.push(2);
    a.cancel();
    vi.advanceTimersByTime(10_000);
    expect(said).toEqual([1]);
  });
});

describe("runner holder (bench page lifecycle)", () => {
  const fakeRunner = () => {
    const dispose = vi.fn();
    const runner: GoldfishRunner = { run: vi.fn(), cancel: vi.fn(), dispose };
    return { runner, dispose };
  };

  it("disposes the runner on unmount", () => {
    const { runner, dispose } = fakeRunner();
    const holder = createRunnerHolder(() => runner);
    expect(holder.get()).toBe(runner);
    expect(holder.get()).toBe(runner);
    holder.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("creates nothing before first use and disposes nothing then", () => {
    const create = vi.fn();
    const holder = createRunnerHolder(create);
    holder.dispose();
    expect(create).not.toHaveBeenCalled();
  });

  it("hands out no runner after dispose, so a late start cannot leak a worker pool", () => {
    const { runner } = fakeRunner();
    const create = vi.fn(() => runner);
    const holder = createRunnerHolder(create);
    holder.dispose();
    expect(holder.get()).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });
});

describe("shared batch handler (worker and inline fallback)", () => {
  const deck = compileDeck(syntheticBenchDeck(), { combos: syntheticBenchCombos() });
  const opts = resolveOptions({ games: 40, seed: 3, maxTurns: 10 });
  const req = (over: Partial<WorkerRequest> = {}): WorkerRequest => ({
    type: "run",
    runId: 1,
    opts,
    batchIndex: 0,
    games: 40,
    ...over,
  });

  it("plays the batch and caches the deck for later batches of the run", () => {
    const first = handleBatch(null, req({ deck }));
    expect(first.response).toMatchObject({ type: "done", runId: 1, batchIndex: 0 });
    if (first.response.type !== "done") throw new Error("expected done");
    expect(first.response.acc).toEqual(runBatch(deck, opts, 0, 40));
    const second = handleBatch(first.cache, req({ batchIndex: 1 }));
    expect(second.response.type).toBe("done");
  });

  it("answers a batch without a deck for this run with an error, not a throw", () => {
    const r = handleBatch(null, req());
    expect(r.response).toEqual({
      type: "error",
      runId: 1,
      batchIndex: 0,
      message: "deck not loaded for this run",
    });
    const cached = handleBatch(null, req({ deck }));
    expect(handleBatch(cached.cache, req({ runId: 2 })).response.type).toBe("error");
  });
});
