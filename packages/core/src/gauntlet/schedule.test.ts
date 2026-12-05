import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { gamesPerNight, nightCapacity, planPods, splitShards } from "./schedule.ts";
import type { PodPlan } from "./types.ts";

const ids = (prefix: string, n: number): string[] =>
  Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(2, "0")}`);

const SUBJECTS = ids("s", 12);
const POOL = ids("a", 10);

function seatCounts(plan: readonly PodPlan[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const pod of plan) {
    pod.seats.forEach((deck, seat) => {
      const row = out.get(deck) ?? [0, 0, 0, 0];
      row[seat] = (row[seat] ?? 0) + 1;
      out.set(deck, row);
    });
  }
  return out;
}

function spread(xs: readonly number[]): number {
  return Math.max(...xs) - Math.min(...xs);
}

/** How often each subject met each deck of its opponent pool. */
function meetings(plan: readonly PodPlan[], subjects: readonly string[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const s of subjects) out.set(s, new Map());
  for (const pod of plan) {
    for (const s of pod.seats) {
      const row = out.get(s);
      if (!row) continue;
      for (const o of pod.seats) if (o !== s) row.set(o, (row.get(o) ?? 0) + 1);
    }
  }
  return out;
}

function expectWellFormed(plan: readonly PodPlan[]): void {
  for (const pod of plan) {
    expect(pod.seats).toHaveLength(4);
    expect(new Set(pod.seats).size).toBe(4);
    expect(Number.isInteger(pod.seed) && pod.seed >= 0).toBe(true);
  }
  expect(new Set(plan.map((p) => p.id)).size).toBe(plan.length);
}

describe("planPods", () => {
  it("planPods: subject plan size and shape", () => {
    const plan = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 6, seed: 7 });
    expect(plan).toHaveLength(72);
    expectWellFormed(plan);
    for (const pod of plan) {
      const subjects = pod.seats.filter((d) => SUBJECTS.includes(d));
      expect(subjects).toHaveLength(1);
    }
  });

  it("planPods: deterministic by seed", () => {
    const a = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 5, seed: 99 });
    const b = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 5, seed: 99 });
    const c = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 5, seed: 100 });
    expect(b).toEqual(a);
    expect(c).not.toEqual(a);
  });

  it("planPods: seat balance (every deck within +-1 in every seat)", () => {
    for (const [pps, seed] of [
      [1, 1],
      [3, 2],
      [6, 3],
      [10, 4],
      [13, 5],
    ] as const) {
      const plan = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: pps, seed });
      for (const [deck, row] of seatCounts(plan)) {
        expect(spread(row), `${deck} seats ${row.join("/")} (pps ${pps})`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("planPods: seat balance holds across a sweep of plan sizes and seeds", () => {
    for (let s = 1; s <= 13; s += 3) {
      for (let p = 3; p <= 12; p += 2) {
        for (let pps = 1; pps <= 9; pps += 2) {
          const seed = s * 1000 + p * 10 + pps;
          const plan = planPods({ subject: ids("s", s), pool: ids("a", p), podsPerSubject: pps, seed });
          expectWellFormed(plan);
          for (const [deck, row] of seatCounts(plan)) {
            expect(spread(row), `${deck} in ${s}x${p} pps ${pps}`).toBeLessThanOrEqual(1);
          }
        }
      }
    }
    for (let n = 4; n <= 24; n += 5) {
      for (let pps = 1; pps <= 12; pps += 3) {
        const decks = ids("r", n);
        const plan = planPods({ subject: decks, pool: decks, podsPerSubject: pps, seed: n * pps });
        expectWellFormed(plan);
        for (const [deck, row] of seatCounts(plan)) {
          expect(spread(row), `${deck} in round robin ${n} pps ${pps}`).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it("planPods: no deck twice in a pod even when a subject is also in the pool", () => {
    const pool = [...POOL, "s01", "s02"];
    const plan = planPods({ subject: SUBJECTS, pool, podsPerSubject: 8, seed: 11 });
    expectWellFormed(plan);
    for (const [deck, row] of seatCounts(plan)) expect(spread(row), deck).toBeLessThanOrEqual(1);
  });

  it("planPods: each subject meets each pool deck equally (+-1)", () => {
    const plan = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 7, seed: 5 });
    for (const [s, row] of meetings(plan, SUBJECTS)) {
      const counts = POOL.map((o) => row.get(o) ?? 0);
      expect(spread(counts), `${s}: ${counts.join(",")}`).toBeLessThanOrEqual(1);
      expect(counts.reduce((a, b) => a + b, 0)).toBe(21);
    }
  });

  it("planPods: pool decks share the opponent load evenly (+-1)", () => {
    const plan = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 5, seed: 3 });
    const load = POOL.map((o) => plan.filter((p) => p.seats.includes(o)).length);
    expect(spread(load)).toBeLessThanOrEqual(1);
  });

  it("planPods: a pool of exactly 3 opponents puts all of them in every pod", () => {
    const pool = ["x", "y", "z"];
    const plan = planPods({ subject: SUBJECTS, pool, podsPerSubject: 4, seed: 1 });
    expect(plan).toHaveLength(48);
    for (const pod of plan) for (const o of pool) expect(pod.seats).toContain(o);
    for (const [deck, row] of seatCounts(plan)) expect(spread(row), deck).toBeLessThanOrEqual(1);
  });

  it("planPods: all-pool round robin (subject = pool)", () => {
    const decks = ids("r", 30);
    const plan = planPods({ subject: decks, pool: decks, podsPerSubject: 10, seed: 21 });
    expect(plan).toHaveLength(75);
    expectWellFormed(plan);
    const games = decks.map((d) => plan.filter((p) => p.seats.includes(d)).length);
    expect(games.every((g) => g === 10)).toBe(true);
    for (const [deck, row] of seatCounts(plan)) expect(spread(row), deck).toBeLessThanOrEqual(1);
  });

  it("planPods: round robin with a pod count that does not divide evenly (+-1 games)", () => {
    const decks = ids("r", 9);
    const plan = planPods({ subject: decks, pool: [...decks].reverse(), podsPerSubject: 5, seed: 2 });
    expect(plan).toHaveLength(12);
    const games = decks.map((d) => plan.filter((p) => p.seats.includes(d)).length);
    expect(spread(games)).toBeLessThanOrEqual(1);
    for (const [deck, row] of seatCounts(plan)) expect(spread(row), deck).toBeLessThanOrEqual(1);
  });

  it("planPods: round robin spreads meetings (every pair meets, spread <= 2)", () => {
    const decks = ids("r", 12);
    const plan = planPods({ subject: decks, pool: decks, podsPerSubject: 33, seed: 8 });
    for (const [d, row] of meetings(plan, decks)) {
      const counts = decks.filter((o) => o !== d).map((o) => row.get(o) ?? 0);
      expect(Math.min(...counts), d).toBeGreaterThan(0);
      expect(spread(counts), `${d}: ${counts.join(",")}`).toBeLessThanOrEqual(2);
    }
  });

  it("planPods: id prefix and per-pod seeds", () => {
    const plan = planPods({ subject: ["s"], pool: POOL, podsPerSubject: 3, seed: 4, idPrefix: "n12-" });
    expect(plan.map((p) => p.id)).toEqual(["n12-0001", "n12-0002", "n12-0003"]);
    expect(new Set(plan.map((p) => p.seed)).size).toBe(3);
  });

  it("planPods: empty inputs and bad inputs", () => {
    expect(planPods({ subject: [], pool: POOL, podsPerSubject: 3, seed: 1 })).toEqual([]);
    expect(planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 0, seed: 1 })).toEqual([]);
    expect(() => planPods({ subject: ["s"], pool: ["a", "b"], podsPerSubject: 1, seed: 1 })).toThrow(/3/);
    expect(() => planPods({ subject: ["a"], pool: ["a", "b", "c"], podsPerSubject: 1, seed: 1 })).toThrow(
      /3/,
    );
    expect(() =>
      planPods({ subject: ["a", "b", "c"], pool: ["a", "b", "c"], podsPerSubject: 1, seed: 1 }),
    ).toThrow(/4/);
    expect(() => planPods({ subject: ["s", "s"], pool: POOL, podsPerSubject: 1, seed: 1 })).toThrow(/twice/);
    expect(() => planPods({ subject: ["s"], pool: POOL, podsPerSubject: 1.5, seed: 1 })).toThrow();
  });

  it("planPods: a plan for 12 subjects x 3 opponents is stable (golden file)", () => {
    const plan = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 4, seed: 20261205 });
    const file = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "plan-12x3.json");
    if (process.env.UPDATE_GOLDEN || !existsSync(file)) {
      if (!process.env.UPDATE_GOLDEN)
        throw new Error(`missing golden file ${file}; run with UPDATE_GOLDEN=1`);
      writeFileSync(file, `${JSON.stringify(plan, null, 2)}\n`);
    }
    expect(plan).toEqual(JSON.parse(readFileSync(file, "utf8")));
  });
});

describe("splitShards", () => {
  const plan = planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 5, seed: 1 });

  it("splitShards: balanced +-1 and order-stable", () => {
    for (const k of [1, 2, 7, 8, 59, 60, 61]) {
      const shards = splitShards(plan, k);
      expect(shards).toHaveLength(k);
      expect(spread(shards.map((s) => s.length))).toBeLessThanOrEqual(1);
      expect(shards.flat()).toEqual(plan);
    }
  });

  it("splitShards: rejects a non-positive shard count", () => {
    expect(() => splitShards(plan, 0)).toThrow();
    expect(() => splitShards(plan, 2.5)).toThrow();
  });
});

describe("gamesPerNight", () => {
  it("gamesPerNight: one game per pod", () => {
    expect(gamesPerNight(planPods({ subject: SUBJECTS, pool: POOL, podsPerSubject: 5, seed: 1 }))).toBe(60);
    expect(gamesPerNight([])).toBe(0);
  });

  it("nightCapacity: shards x concurrency x minutes / minutes per game, rounded down", () => {
    expect(nightCapacity({ shards: 8, concurrency: 2, minutes: 110, minutesPerGame: 1.5 })).toBe(1173);
    expect(nightCapacity({ shards: 8, concurrency: 3, minutes: 120, minutesPerGame: 1 })).toBe(2880);
    expect(() => nightCapacity({ shards: 8, concurrency: 3, minutes: 120, minutesPerGame: 0 })).toThrow();
  });
});
