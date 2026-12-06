import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forgeSeed, isOutOfMemory, podOutcome, type RawRun } from "../../src/run/pod.ts";
import { pod } from "./helpers.ts";

const real = (f: string): string => readFileSync(join(import.meta.dirname, "../../fixtures/real", f), "utf8");
const raw = (over: Partial<RawRun>): RawRun => ({
  stdout: "",
  stderr: "",
  exitCode: 0,
  timedOut: false,
  ms: 1000,
  ...over,
});
const p = pod("n-a0001", ["a", "b", "c", "d"], 1);

describe("podOutcome", () => {
  it("one record per finished game, seats from the plan, ms from Forge", () => {
    const o = podOutcome(raw({ stdout: real("verbose-two-clock.stdout.txt") }), p, 2);
    expect(o.crashed).toBe(false);
    expect(o.results).toEqual([
      {
        podId: "n-a0001-g1",
        seats: p.seats,
        winner: null,
        turns: 13,
        endReason: "timeout",
        ms: 12106,
        firstSeat: 3,
        placements: [4, 4, 4, 4],
      },
      {
        podId: "n-a0001-g2",
        seats: p.seats,
        winner: null,
        turns: 20,
        endReason: "timeout",
        ms: 12001,
        firstSeat: 0,
        placements: [4, 4, 4, 4],
      },
    ]);
  });

  it("T-121b: carries each game's placements from the log; games killed by the wall clock have none", () => {
    const o = podOutcome(
      raw({ stdout: real("verbose.stdout.txt"), timedOut: true, exitCode: null, ms: 51_322 }),
      p,
      2,
    );
    expect(o.results.map((r) => r.placements)).toEqual([[1, 3, 2, 4], undefined]);
  });

  it("after a wall-clock kill, unfinished games are timeouts sharing the remaining wall time", () => {
    const o = podOutcome(
      raw({ stdout: real("verbose.stdout.txt"), timedOut: true, exitCode: null, ms: 51_322 }),
      p,
      3,
    );
    expect(o.crashed).toBe(false);
    expect(o.results.map((r) => [r.endReason, r.ms])).toEqual([
      ["life", 11322],
      ["timeout", 20000],
      ["timeout", 20000],
    ]);
  });

  it("a non-zero exit, a spawn error or missing games is a crash", () => {
    expect(podOutcome(raw({ exitCode: 1 }), p, 1)).toMatchObject({ crashed: true, message: "exit code 1" });
    expect(podOutcome(raw({ exitCode: null, error: "spawn java ENOENT" }), p, 1)).toMatchObject({
      crashed: true,
      message: "spawn failed: spawn java ENOENT",
    });
    const short = podOutcome(raw({ stdout: real("verbose.stdout.txt") }), p, 2);
    expect(short).toMatchObject({ crashed: true, message: "1 of 2 games finished" });
    expect(short.results).toHaveLength(1);
  });

  it("reads unknown cards from stderr", () => {
    const o = podOutcome(
      raw({ stdout: real("unknown-cards.stdout.txt"), stderr: real("unknown-cards.stderr.txt") }),
      p,
      1,
    );
    expect(o.unknownCards).toContain("Not A Real Card");
  });
});

describe("forgeSeed", () => {
  it("maps plan seeds (unsigned 32-bit) into Java's positive int range, deterministically", () => {
    expect(forgeSeed(1)).toBe(1);
    expect(forgeSeed(3314409330)).toBe(3314409330 - 2147483647);
    for (const s of [0, 2147483646, 2147483647, 4294967295]) {
      expect(forgeSeed(s)).toBeGreaterThanOrEqual(0);
      expect(forgeSeed(s)).toBeLessThan(2 ** 31);
    }
  });
});

describe("isOutOfMemory", () => {
  // stderr of the first 2,000-game nightly, pod a0203 (Krenko deck, -Xmx2g).
  const oom = [
    'Exception: java.lang.OutOfMemoryError thrown from the UncaughtExceptionHandler in thread "SentryExecutorServiceThreadFactory-0"',
    "main > java.lang.OutOfMemoryError: Java heap space",
    "== Report a crash ==",
  ].join("\n");

  it("sees a Java heap OutOfMemoryError in stderr or stdout", () => {
    expect(isOutOfMemory(raw({ exitCode: 1, stderr: oom }))).toBe(true);
    expect(isOutOfMemory(raw({ exitCode: 1, stdout: "java.lang.OutOfMemoryError: Java heap space" }))).toBe(
      true,
    );
  });

  it("is false for other crashes and for clean runs", () => {
    expect(isOutOfMemory(raw({ exitCode: 1, stderr: "java.lang.NullPointerException" }))).toBe(false);
    expect(isOutOfMemory(raw({}))).toBe(false);
  });
});
