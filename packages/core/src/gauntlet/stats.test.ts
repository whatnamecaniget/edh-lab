import { describe, expect, it } from "vitest";
import { createRng } from "../sim/rng.ts";
import { planPods } from "./schedule.ts";
import { binomialTwoSided, chiSquareP, compareToBaseline, mergeResults, seatBias, winRate } from "./stats.ts";
import type { PodPlan, PodResult } from "./types.ts";

const pod = (podId: string, seats: string[], winner: number | null, turns = 8): PodResult => ({
  podId,
  seats,
  winner,
  turns,
  endReason: winner === null ? "draw" : "life",
});

describe("winRate", () => {
  it("winRate: Wilson known values (0/10, 5/10, 100/100)", () => {
    const zero = winRate(0, 10);
    expect(zero.p).toBe(0);
    expect(zero.lo).toBe(0);
    expect(zero.hi).toBeCloseTo(0.27754, 5);

    const half = winRate(5, 10);
    expect(half.p).toBe(0.5);
    expect(half.lo).toBeCloseTo(0.23659, 5);
    expect(half.hi).toBeCloseTo(0.76341, 5);

    const all = winRate(100, 100);
    expect(all.p).toBe(1);
    expect(all.lo).toBeCloseTo(0.963, 4);
    expect(all.hi).toBe(1);
  });

  it("winRate: z changes the width; no games means a 0-1 interval", () => {
    const narrow = winRate(25, 100, 1);
    const wide = winRate(25, 100, 2.576);
    expect(narrow.hi - narrow.lo).toBeLessThan(wide.hi - wide.lo);
    expect(winRate(0, 0)).toEqual({ p: 0, lo: 0, hi: 1 });
  });

  it("winRate: rejects impossible counts", () => {
    expect(() => winRate(11, 10)).toThrow();
    expect(() => winRate(-1, 10)).toThrow();
    expect(() => winRate(1.5, 10)).toThrow();
  });
});

describe("compareToBaseline", () => {
  it("binomialTwoSided: exact two-sided p-values match hand-computed values (n = 4, p0 = 0.25)", () => {
    // P(X = 0..4) = 0.31640625, 0.421875, 0.2109375, 0.046875, 0.00390625.
    expect(binomialTwoSided(0, 4, 0.25)).toBeCloseTo(0.578125, 12); // 0, 2, 3, 4
    expect(binomialTwoSided(1, 4, 0.25)).toBeCloseTo(1, 12);
    expect(binomialTwoSided(2, 4, 0.25)).toBeCloseTo(0.26171875, 12); // 2, 3, 4
    expect(binomialTwoSided(3, 4, 0.25)).toBeCloseTo(0.05078125, 12); // 3, 4
    expect(binomialTwoSided(4, 4, 0.25)).toBeCloseTo(0.00390625, 12);
  });

  it("binomialTwoSided: hand-computed values for n = 10, p0 = 0.25", () => {
    // P(0) = 0.0563135; outcomes no more likely: 0 and 6..10 (P(5) = 0.0583992 is more likely).
    expect(binomialTwoSided(0, 10, 0.25)).toBeCloseTo(0.0760412, 6);
    // P(6) = 0.0162220; outcomes no more likely: 6..10.
    expect(binomialTwoSided(6, 10, 0.25)).toBeCloseTo(0.0197277, 6);
    // Fair coin is symmetric: 2 of 10 = P(X <= 2) + P(X >= 8) = 2 x 56 / 1024.
    expect(binomialTwoSided(2, 10, 0.5)).toBeCloseTo(112 / 1024, 12);
  });

  it("compareToBaseline: reports side, p-value and interval against 25%", () => {
    const strong = compareToBaseline(45, 100);
    expect(strong.baseline).toBe(0.25);
    expect(strong.direction).toBe("above");
    expect(strong.pValue).toBeLessThan(1e-4);
    expect(strong.interval.lo).toBeGreaterThan(0.25);

    const even = compareToBaseline(25, 100);
    expect(even.direction).toBe("even");
    expect(even.pValue).toBeCloseTo(1, 10);

    const small = compareToBaseline(3, 4);
    expect(small.direction).toBe("above");
    expect(small.pValue).toBeCloseTo(0.05078125, 12);
    // On tiny samples Wilson can clear the baseline (lo 0.3006) while the exact test does not (p > 0.05).
    expect(small.interval.lo).toBeCloseTo(0.30064, 4);
    expect(small.pValue).toBeGreaterThan(0.05);

    expect(compareToBaseline(10, 100).direction).toBe("below");
    expect(compareToBaseline(0, 0)).toMatchObject({ pValue: 1, direction: "even" });
    expect(compareToBaseline(30, 100, 0.3).direction).toBe("even");
  });

  it("binomialTwoSided: large n stays finite and sums to at most 1", () => {
    const p = binomialTwoSided(600, 2000, 0.25);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1e-5);
    expect(binomialTwoSided(500, 2000, 0.25)).toBeCloseTo(1, 10);
  });
});

describe("chiSquareP", () => {
  it("chiSquareP: critical values give p = 0.05; closed form for df 2", () => {
    expect(chiSquareP(3.841459, 1)).toBeCloseTo(0.05, 6);
    expect(chiSquareP(5.991465, 2)).toBeCloseTo(0.05, 6);
    expect(chiSquareP(7.814728, 3)).toBeCloseTo(0.05, 6);
    expect(chiSquareP(11.344867, 3)).toBeCloseTo(0.01, 6);
    expect(chiSquareP(2, 2)).toBeCloseTo(Math.exp(-1), 10);
    expect(chiSquareP(0, 3)).toBe(1);
    expect(chiSquareP(200, 3)).toBeLessThan(1e-40);
  });
});

describe("mergeResults", () => {
  it("mergeResults: counts games, wins, draws, seats, win turns and head-to-head", () => {
    const results = [
      pod("p1", ["a", "b", "c", "d"], 0, 7),
      pod("p2", ["b", "a", "d", "c"], 1, 9),
      pod("p3", ["c", "d", "a", "b"], null, 20),
      pod("p4", ["d", "c", "b", "e"], 3, 6),
    ];
    const stats = mergeResults(results);
    expect(stats.map((s) => s.deck)).toEqual(["a", "b", "c", "d", "e"]);
    const a = stats[0];
    expect(a).toMatchObject({ deck: "a", games: 3, wins: 2, draws: 1, meanWinTurn: 8 });
    expect(a?.bySeat).toEqual([
      { games: 1, wins: 1 },
      { games: 1, wins: 1 },
      { games: 1, wins: 0 },
      { games: 0, wins: 0 },
    ]);
    expect(a?.vsDeck).toEqual({
      b: { games: 3, wins: 2, draws: 1 },
      c: { games: 3, wins: 2, draws: 1 },
      d: { games: 3, wins: 2, draws: 1 },
    });
    expect(a?.winRate).toEqual(winRate(2, 3));
    const b = stats[1];
    expect(b).toMatchObject({ games: 4, wins: 0, draws: 1, meanWinTurn: null });
    expect(b?.vsDeck.e).toEqual({ games: 1, wins: 0, draws: 0 });
    // Head-to-head draws count only the shared pods with no winner (p3 for a, b, c, d; e never drew).
    expect(stats[2]?.vsDeck).toMatchObject({
      a: { draws: 1 },
      b: { draws: 1 },
      d: { draws: 1 },
      e: { draws: 0 },
    });
    expect(stats[4]).toMatchObject({ deck: "e", games: 1, wins: 1, meanWinTurn: 6 });
    expect(stats[4]?.bySeat[3]).toEqual({ games: 1, wins: 1 });
  });

  it("mergeResults: rejects a repeated pod id, a deck twice in a pod and negative turns (names the pod)", () => {
    const ok = pod("p1", ["a", "b", "c", "d"], 0);
    expect(() => mergeResults([ok, pod("p1", ["e", "f", "g", "h"], 1)])).toThrow(/p1.*twice/);
    expect(() => mergeResults([pod("p7", ["a", "b", "a", "d"], 0)])).toThrow(/p7/);
    expect(() => mergeResults([pod("p8", ["a", "b", "c", "d"], 0, -1)])).toThrow(/p8/);
    expect(() => mergeResults([pod("p9", ["a", "b", "c", "d"], 0, Number.NaN)])).toThrow(/p9/);
    expect(mergeResults([ok, pod("p2", ["a", "b", "c", "d"], null, 0)])).toHaveLength(4);
  });

  it("mergeResults: rejects a winner that is not a seat", () => {
    expect(() => mergeResults([pod("p1", ["a", "b", "c", "d"], 4)])).toThrow(/p1/);
    expect(() => mergeResults([pod("p1", ["a", "b", "c", "d"], -1)])).toThrow(/p1/);
    expect(mergeResults([])).toEqual([]);
  });

  /**
   * A synthetic 2,000-game round robin of 16 decks. Each deck has a planted strength; a pod has no winner
   * 5% of the time, otherwise deck i wins with probability strength_i / sum of the pod's strengths. The
   * planted win rate of a deck is that probability averaged over the pods it actually played.
   */
  function syntheticRun(seatEdge: number): {
    plan: PodPlan[];
    results: PodResult[];
    planted: Map<string, number>;
  } {
    const decks = Array.from({ length: 16 }, (_, i) => `d${String(i).padStart(2, "0")}`);
    const strength = new Map(decks.map((d, i) => [d, 0.5 + i * 0.1]));
    const plan = planPods({ subject: decks, pool: decks, podsPerSubject: 500, seed: 2026 });
    const rng = createRng(12345);
    const DRAW = 0.05;
    const sums = new Map<string, number>(decks.map((d) => [d, 0]));
    const results = plan.map((p): PodResult => {
      const w = p.seats.map((d, seat) => (strength.get(d) ?? 0) * (seat === 0 ? seatEdge : 1));
      const total = w.reduce((x, y) => x + y, 0);
      p.seats.forEach((d, seat) => {
        sums.set(d, (sums.get(d) ?? 0) + ((1 - DRAW) * (w[seat] ?? 0)) / total);
      });
      let winner: number | null = null;
      if (rng.next() >= DRAW) {
        let r = rng.next() * total;
        winner = 0;
        while (winner < 3 && r >= (w[winner] ?? 0)) {
          r -= w[winner] ?? 0;
          winner++;
        }
      }
      return {
        podId: p.id,
        seats: p.seats,
        winner,
        turns: 6 + rng.int(8),
        endReason: winner === null ? "draw" : "life",
      };
    });
    const planted = new Map(decks.map((d) => [d, (sums.get(d) ?? 0) / 500]));
    return { plan, results, planted };
  }

  it("mergeResults: a 2,000-game synthetic run recovers the planted win rates within the interval", () => {
    const { results, planted } = syntheticRun(1);
    expect(results).toHaveLength(2000);
    const stats = mergeResults(results);
    expect(stats).toHaveLength(16);
    let inside = 0;
    for (const s of stats) {
      const truth = planted.get(s.deck) ?? Number.NaN;
      expect(s.games).toBe(500);
      if (truth >= s.winRate.lo && truth <= s.winRate.hi) inside++;
      // Never far off: every deck within the 99.9% interval.
      const wide = winRate(s.wins, s.games, 3.29);
      expect(truth, s.deck).toBeGreaterThanOrEqual(wide.lo);
      expect(truth, s.deck).toBeLessThanOrEqual(wide.hi);
    }
    // 95% intervals: with 16 decks about 15 cover the truth; this seed's run must cover at least 14.
    expect(inside).toBeGreaterThanOrEqual(14);
    // Strongest deck clearly above the 4-player baseline, weakest clearly below.
    const top = stats.find((s) => s.deck === "d15");
    const bottom = stats.find((s) => s.deck === "d00");
    expect(compareToBaseline(top?.wins ?? 0, top?.games ?? 0)).toMatchObject({ direction: "above" });
    expect(compareToBaseline(top?.wins ?? 0, top?.games ?? 0).pValue).toBeLessThan(0.001);
    expect(compareToBaseline(bottom?.wins ?? 0, bottom?.games ?? 0).pValue).toBeLessThan(0.001);
    const draws = stats.reduce((n, s) => n + s.draws, 0) / 4;
    expect(draws / 2000).toBeGreaterThan(0.03);
    expect(draws / 2000).toBeLessThan(0.07);
  });

  it("seatBias: a fair harness shows no seat bias; a seat-0 edge is visible", () => {
    const fair = seatBias(syntheticRun(1).results);
    expect(fair.df).toBe(3);
    expect(fair.wins.reduce((a, b) => a + b, 0)).toBe(fair.decided);
    expect(fair.expected.every((e) => Math.abs(e - fair.decided / 4) < 1e-9)).toBe(true);
    expect(fair.p).toBeGreaterThan(0.01);

    const biased = seatBias(syntheticRun(1.5).results);
    expect(biased.wins[0]).toBeGreaterThan(biased.expected[0] ?? 0);
    expect(biased.p).toBeLessThan(0.001);
  });

  it("seatBias: hand-computed chi-square; 3-player pods expect a third each; no decided pods means p = 1", () => {
    // 40 decided 4-seat pods, wins 16/8/8/8: expected 10 each, chi-square = (36 + 4 + 4 + 4) / 10 = 4.8.
    const results: PodResult[] = [];
    const wins = [16, 8, 8, 8];
    wins.forEach((n, seat) => {
      for (let i = 0; i < n; i++) results.push(pod(`p${seat}-${i}`, ["a", "b", "c", "d"], seat));
    });
    results.push(pod("draw", ["a", "b", "c", "d"], null));
    const bias = seatBias(results);
    expect(bias.decided).toBe(40);
    expect(bias.wins).toEqual(wins);
    expect(bias.chiSquare).toBeCloseTo(4.8, 10);
    expect(bias.p).toBeCloseTo(chiSquareP(4.8, 3), 12);

    const three = seatBias([pod("t1", ["a", "b", "c"], 0), pod("t2", ["a", "b", "c", "d"], 1)]);
    expect(three.expected).toEqual([0.25 + 1 / 3, 0.25 + 1 / 3, 0.25 + 1 / 3, 0.25]);

    expect(seatBias([pod("x", ["a", "b", "c", "d"], null)])).toMatchObject({
      decided: 0,
      chiSquare: 0,
      p: 1,
    });
  });
});
