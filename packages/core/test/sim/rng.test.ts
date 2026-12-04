import { describe, expect, it } from "vitest";
import { createRng, deriveSeed, shuffle } from "../../src/sim/rng.ts";

/** Upper critical values of the chi-square distribution at p = 0.001. */
const CHI2_P001: Readonly<Record<number, number>> = { 9: 27.877, 23: 49.728 };

function chiSquare(observed: readonly number[], expected: number): number {
  let sum = 0;
  for (const o of observed) sum += ((o - expected) * (o - expected)) / expected;
  return sum;
}

describe("createRng", () => {
  it("same seed gives the same sequence", () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });

  it("different seeds give different sequences", () => {
    const a = createRng(1);
    const b = createRng(2);
    const xs = Array.from({ length: 8 }, () => a.next());
    const ys = Array.from({ length: 8 }, () => b.next());
    expect(xs).not.toEqual(ys);
  });

  it("next() is in [0, 1) and int(n) in 0..n-1", () => {
    const r = createRng(7);
    let bad = 0;
    for (let i = 0; i < 100_000; i++) {
      const x = r.next();
      const k = r.int(13);
      if (!(x >= 0 && x < 1) || !Number.isInteger(k) || k < 0 || k >= 13) bad++;
    }
    expect(bad).toBe(0);
  });

  it("int(10) over 1,000,000 draws passes chi-square (9 df, p > 0.001)", () => {
    const r = createRng(2026);
    const counts = new Array<number>(10).fill(0);
    const n = 1_000_000;
    for (let i = 0; i < n; i++) {
      const k = r.int(10);
      counts[k] = (counts[k] ?? 0) + 1;
    }
    expect(chiSquare(counts, n / 10)).toBeLessThan(CHI2_P001[9] ?? 0);
  });

  it("10,000,000 next() calls take under 200 ms", () => {
    const r = createRng(99);
    // Warm up so the JIT has compiled next() before timing.
    for (let i = 0; i < 1_000_000; i++) r.next();
    const t0 = performance.now();
    let acc = 0;
    for (let i = 0; i < 10_000_000; i++) acc += r.next();
    const ms = performance.now() - t0;
    expect(acc).toBeGreaterThan(0);
    expect(ms).toBeLessThan(200);
  });
});

describe("deriveSeed", () => {
  it("streams 0..999 all start with different values", () => {
    for (const seed of [0, 1, 12345, 0xffffffff]) {
      const firsts = new Set<number>();
      for (let i = 0; i < 1000; i++) firsts.add(createRng(deriveSeed(seed, i)).next());
      expect(firsts.size).toBe(1000);
    }
  });

  it("is deterministic and depends on both the seed and the stream", () => {
    expect(deriveSeed(5, 3)).toBe(deriveSeed(5, 3));
    expect(deriveSeed(5, 3)).not.toBe(deriveSeed(6, 3));
    expect(deriveSeed(5, 3)).not.toBe(deriveSeed(5, 4));
  });

  it("returns an unsigned 32-bit integer", () => {
    for (let i = 0; i < 100; i++) {
      const s = deriveSeed(-17, i);
      expect(Number.isInteger(s) && s >= 0 && s <= 0xffffffff).toBe(true);
    }
  });
});

describe("shuffle", () => {
  it("keeps the same elements", () => {
    const a = Uint16Array.from({ length: 99 }, (_, i) => i);
    shuffle(a, createRng(3));
    expect([...a].sort((x, y) => x - y)).toEqual(Array.from({ length: 99 }, (_, i) => i));
  });

  it("only touches the range [from, to)", () => {
    const a = Uint16Array.from({ length: 20 }, (_, i) => i);
    shuffle(a, createRng(4), 5, 15);
    expect([...a.subarray(0, 5)]).toEqual([0, 1, 2, 3, 4]);
    expect([...a.subarray(15)]).toEqual([15, 16, 17, 18, 19]);
    expect([...a.subarray(5, 15)].sort((x, y) => x - y)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });

  it("a 4-element array over 240,000 shuffles gives all 24 permutations (chi-square 23 df, p > 0.001)", () => {
    const r = createRng(11);
    const a = new Uint16Array(4);
    const counts = new Map<number, number>();
    const n = 240_000;
    for (let i = 0; i < n; i++) {
      a[0] = 0;
      a[1] = 1;
      a[2] = 2;
      a[3] = 3;
      shuffle(a, r);
      const key = (a[0] ?? 0) * 64 + (a[1] ?? 0) * 16 + (a[2] ?? 0) * 4 + (a[3] ?? 0);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    expect(chiSquare([...counts.values()], n / 24)).toBeLessThan(CHI2_P001[23] ?? 0);
  });
});
