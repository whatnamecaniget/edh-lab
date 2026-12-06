import { describe, expect, it } from "vitest";
import { createRng, type Rng } from "../sim/rng.ts";
import { designExperiment } from "./design.ts";
import {
  accumulate,
  holm,
  judge,
  PLACEMENT_SCORES,
  placementScore,
  scoreSd,
  scoreSummary,
  twoProportionZ,
  welchZ,
} from "./judge.ts";
import type { ArmCounts, Judgement } from "./types.ts";

const arm = (key: string, wins: number, games: number, extra: Partial<ArmCounts> = {}): ArmCounts => ({
  key,
  wins,
  games,
  ...extra,
});

/**
 * Runs a multi-night experiment the way the optimiser does: each night designExperiment plans the
 * remainder (`played`), the arms play it, and judge looks at the running totals with minGames set to
 * the design's requiredGamesPerArm. Stops when the design says the sample is complete. Returns every look.
 */
function nights(
  rng: Rng,
  keys: readonly string[],
  rate: (key: string) => number,
  gamesBudget: number,
  minEffect = 0.05,
): Judgement[] {
  const looks: Judgement[] = [];
  const totals = new Map<string, number>([["b", 0], ...keys.map((k): [string, number] => [k, 0])]);
  let played = 0;
  for (let night = 0; night < 50; night++) {
    const d = designExperiment({ baseline: "b", variants: keys, gamesBudget, minEffect, played });
    if (d.complete || d.gamesPerArm === 0) break;
    for (const [k, w] of totals) totals.set(k, w + binomial(rng, d.gamesPerArm, k === "b" ? 0.25 : rate(k)));
    played += d.gamesPerArm;
    looks.push(
      judge({
        baseline: arm("b", totals.get("b") as number, played),
        variants: keys.map((k) => arm(k, totals.get(k) as number, played)),
        minGames: d.requiredGamesPerArm,
      }),
    );
  }
  return looks;
}

/** Seeded binomial draw: n Bernoulli trials at rate p. */
function binomial(rng: Rng, n: number, p: number): number {
  let k = 0;
  for (let i = 0; i < n; i++) if (rng.next() < p) k++;
  return k;
}

describe("holm", () => {
  it("holm: matches R p.adjust(c(.01,.04,.03,.005), 'holm') = .03 .06 .06 .02", () => {
    const adj = holm([0.01, 0.04, 0.03, 0.005]);
    expect(adj).toHaveLength(4);
    for (const [i, v] of [0.03, 0.06, 0.06, 0.02].entries()) expect(adj[i]).toBeCloseTo(v, 12);
  });

  it("holm: caps at 1, keeps order monotone, one p-value is unchanged, empty is empty", () => {
    expect(holm([0.5, 0.6])).toEqual([1, 1]);
    expect(holm([0.2])).toEqual([0.2]);
    expect(holm([])).toEqual([]);
    // Ties: R gives .03 .03 .03 for c(.01,.01,.01).
    for (const v of holm([0.01, 0.01, 0.01])) expect(v).toBeCloseTo(0.03, 12);
  });

  it("holm: rejects p-values outside [0, 1]", () => {
    expect(() => holm([0.1, -0.1])).toThrow();
    expect(() => holm([Number.NaN])).toThrow();
  });
});

describe("twoProportionZ", () => {
  it("twoProportionZ: 250/1000 vs 300/1000 gives z 2.5039, one-sided p 0.00614 (hand computed)", () => {
    // pooled 0.275, se = sqrt(0.275 * 0.725 * 2 / 1000) = 0.0199687, z = 0.05 / se.
    const t = twoProportionZ({ wins: 250, games: 1000 }, { wins: 300, games: 1000 });
    expect(t.z).toBeCloseTo(2.50392, 4);
    expect(t.pBetter).toBeCloseTo(0.006141, 5);
    expect(t.pWorse).toBeCloseTo(1 - 0.006141, 5);
  });

  it("twoProportionZ: unequal arms 30/120 vs 45/150 gives z 0.9115, p 0.1810 (hand computed)", () => {
    const t = twoProportionZ({ wins: 30, games: 120 }, { wins: 45, games: 150 });
    expect(t.z).toBeCloseTo(0.91147, 4);
    expect(t.pBetter).toBeCloseTo(0.181, 3);
  });

  it("twoProportionZ: a worse variant has a negative z and a small p for worse", () => {
    const t = twoProportionZ({ wins: 300, games: 1000 }, { wins: 250, games: 1000 });
    expect(t.z).toBeCloseTo(-2.50392, 4);
    expect(t.pWorse).toBeCloseTo(0.006141, 5);
  });

  it("twoProportionZ: no games or no spread gives z 0 and p 0.5 instead of NaN", () => {
    for (const t of [
      twoProportionZ({ wins: 0, games: 0 }, { wins: 0, games: 0 }),
      twoProportionZ({ wins: 0, games: 10 }, { wins: 0, games: 10 }),
      twoProportionZ({ wins: 10, games: 10 }, { wins: 10, games: 10 }),
      twoProportionZ({ wins: 3, games: 10 }, { wins: 0, games: 0 }),
    ]) {
      expect(t.z).toBe(0);
      expect(t.pBetter).toBe(0.5);
      expect(t.pWorse).toBe(0.5);
    }
  });

  it("twoProportionZ: rejects impossible counts", () => {
    expect(() => twoProportionZ({ wins: 5, games: 4 }, { wins: 1, games: 4 })).toThrow();
    expect(() => twoProportionZ({ wins: 1.5, games: 4 }, { wins: 1, games: 4 })).toThrow();
  });
});

describe("judge", () => {
  it("judge: win rates with intervals, difference, Holm-adjusted p and verdicts", () => {
    const j = judge({
      baseline: arm("base", 250, 1000),
      variants: [arm("good", 320, 1000), arm("same", 255, 1000), arm("bad", 180, 1000)],
    });
    expect(j.alpha).toBe(0.05);
    expect(j.baseline.winRate.p).toBe(0.25);
    expect(j.baseline.nights).toBe(1);
    const [good, same, bad] = j.variants;
    expect(good?.key).toBe("good");
    expect(good?.diff).toBeCloseTo(0.07, 12);
    expect(good?.winRate.lo).toBeLessThan(0.32);
    expect(good?.winRate.hi).toBeGreaterThan(0.32);
    expect(good?.diffInterval.lo).toBeGreaterThan(0);
    expect(good?.diffInterval.hi).toBeGreaterThan(0.07);
    expect(good?.verdict).toBe("better");
    expect(same?.verdict).toBe("inconclusive");
    expect(bad?.verdict).toBe("worse");
    expect(bad?.diffInterval.hi).toBeLessThan(0);
    const ps = j.variants.map((v) => v.p);
    expect(j.variants.map((v) => v.adjustedP)).toEqual(holm(ps));
    const worse = holm(ps.map((p) => 1 - p));
    for (const [i, v] of j.variants.entries()) expect(v.adjustedPWorse).toBeCloseTo(worse[i] as number, 12);
  });

  it("judge: better needs adjusted p < 0.05; a raw p under 0.05 can stay inconclusive after Holm", () => {
    // Raw one-sided p about 0.04 for each of three variants: Holm makes the smallest 3 * 0.04 > 0.05.
    const v = (key: string) => arm(key, 285, 1000);
    const j = judge({ baseline: arm("base", 250, 1000), variants: [v("a"), v("b"), v("c")] });
    for (const x of j.variants) {
      expect(x.p).toBeLessThan(0.05);
      expect(x.adjustedP).toBeGreaterThanOrEqual(0.05);
      expect(x.verdict).toBe("inconclusive");
    }
    // Alone it is better.
    const one = judge({ baseline: arm("base", 250, 1000), variants: [v("a")] });
    expect(one.variants[0]?.verdict).toBe("better");
  });

  it("judge: an arm with no games is inconclusive, never NaN", () => {
    const j = judge({ baseline: arm("base", 0, 0), variants: [arm("v", 0, 0)] });
    const v = j.variants[0];
    expect(v?.verdict).toBe("inconclusive");
    expect(Number.isFinite(v?.p)).toBe(true);
    expect(Number.isFinite(v?.diffInterval.lo)).toBe(true);
  });

  it("judge: no verdict below the default floor of 30 games per arm (3/4 vs 0/4 is not 'better')", () => {
    const j = judge({ baseline: arm("base", 0, 4), variants: [arm("v", 3, 4)] });
    expect(j.minGames).toBe(30);
    expect(j.variants[0]?.adjustedP).toBeLessThan(0.05);
    expect(j.variants[0]?.complete).toBe(false);
    expect(j.variants[0]?.verdict).toBe("inconclusive");
    const big = judge({ baseline: arm("base", 0, 30), variants: [arm("v", 20, 30)] });
    expect(big.variants[0]?.complete).toBe(true);
    expect(big.variants[0]?.verdict).toBe("better");
  });

  it("judge: with minGames, both arms need it before a verdict", () => {
    const counts = { baseline: arm("base", 250, 1000), variants: [arm("v", 330, 1000)] };
    expect(judge({ ...counts, minGames: 1000 }).variants[0]).toMatchObject({
      complete: true,
      verdict: "better",
    });
    expect(judge({ ...counts, minGames: 1001 }).variants[0]).toMatchObject({
      complete: false,
      verdict: "inconclusive",
    });
    const shortBase = judge({
      baseline: arm("base", 100, 400),
      variants: [arm("v", 330, 1000)],
      minGames: 988,
    });
    expect(shortBase.variants[0]?.complete).toBe(false);
    expect(shortBase.variants[0]?.verdict).toBe("inconclusive");
    expect(() => judge({ ...counts, minGames: -1 })).toThrow();
    expect(() => judge({ ...counts, minGames: Number.NaN })).toThrow();
  });

  it("judge: 286/1000 vs 250/1000 never says 'better' with an interval that reaches below 0", () => {
    const v = judge({ baseline: arm("base", 250, 1000), variants: [arm("v", 286, 1000)] }).variants[0];
    if (v?.verdict === "better") expect(v.diffInterval.lo).toBeGreaterThan(0);
    // The interval is one-sided at alpha: z = 1.645, narrower than a 95% two-sided interval.
    const wide = judge({ baseline: arm("base", 250, 1000), variants: [arm("v", 286, 1000)], alpha: 0.025 });
    expect(wide.variants[0]?.diffInterval.lo).toBeLessThan(v?.diffInterval.lo as number);
  });

  it("judge: over a grid of counts, a single variant's 'better' has diffInterval.lo > 0 and 'worse' hi < 0", () => {
    let better = 0;
    let worse = 0;
    for (const nb of [30, 47, 100, 333, 1000]) {
      for (const nv of [30, 61, 100, 500, 1000]) {
        const stepB = Math.max(1, Math.floor(nb / 25));
        for (let wb = 0; wb <= nb; wb += stepB) {
          for (let wv = 0; wv <= nv; wv += nv > 100 ? 2 : 1) {
            const v = judge({ baseline: arm("b", wb, nb), variants: [arm("v", wv, nv)] }).variants[0];
            if (v?.verdict === "better") {
              better++;
              expect(v.diffInterval.lo, `${wv}/${nv} vs ${wb}/${nb}`).toBeGreaterThan(0);
            } else if (v?.verdict === "worse") {
              worse++;
              expect(v.diffInterval.hi, `${wv}/${nv} vs ${wb}/${nb}`).toBeLessThan(0);
            }
          }
        }
      }
    }
    expect(better).toBeGreaterThan(1000);
    expect(worse).toBeGreaterThan(1000);
  });

  it("judge: rejects a variant that shares the baseline's key or another variant's", () => {
    expect(() => judge({ baseline: arm("x", 1, 4), variants: [arm("x", 1, 4)] })).toThrow();
    expect(() => judge({ baseline: arm("b", 1, 4), variants: [arm("x", 1, 4), arm("x", 1, 4)] })).toThrow();
  });

  it("simulated null experiments: 'better' in <= 6% of 2,000 trials (one variant, designed sample)", () => {
    const d = designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 1e6 });
    const n = d.gamesPerArm;
    const rng = createRng(20261206);
    let hits = 0;
    const trials = 2000;
    for (let t = 0; t < trials; t++) {
      const j = judge({
        baseline: arm("b", binomial(rng, n, 0.25), n),
        variants: [arm("v", binomial(rng, n, 0.25), n)],
      });
      if (j.variants[0]?.verdict === "better") hits++;
    }
    expect(hits / trials).toBeLessThanOrEqual(0.06);
  });

  it("simulated null experiments: any 'better' among 3 variants in <= 6% of 2,000 trials (Holm)", () => {
    const keys = ["v1", "v2", "v3"];
    const d = designExperiment({ baseline: "b", variants: keys, gamesBudget: 1e6 });
    const n = d.gamesPerArm;
    const rng = createRng(7);
    let hits = 0;
    const trials = 2000;
    for (let t = 0; t < trials; t++) {
      const j = judge({
        baseline: arm("b", binomial(rng, n, 0.25), n),
        variants: keys.map((k) => arm(k, binomial(rng, n, 0.25), n)),
      });
      if (j.variants.some((v) => v.verdict === "better")) hits++;
    }
    expect(hits / trials).toBeLessThanOrEqual(0.06);
  });

  it("simulated experiments: power >= 75% at the designed sample for the designed effect (1 variant)", () => {
    const d = designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 1e6, minEffect: 0.05 });
    const n = d.gamesPerArm;
    expect(n).toBe(d.requiredGamesPerArm);
    const rng = createRng(99);
    let hits = 0;
    const trials = 2000;
    for (let t = 0; t < trials; t++) {
      const j = judge({
        baseline: arm("b", binomial(rng, n, 0.25), n),
        variants: [arm("v", binomial(rng, n, 0.3), n)],
      });
      if (j.variants[0]?.verdict === "better") hits++;
    }
    expect(hits / trials).toBeGreaterThanOrEqual(0.75);
  });

  it("simulated experiments: power >= 75% for the one real variant among 3 (Holm, designed sample)", () => {
    const keys = ["real", "null1", "null2"];
    const d = designExperiment({ baseline: "b", variants: keys, gamesBudget: 1e6, minEffect: 0.08 });
    const n = d.gamesPerArm;
    const rng = createRng(4242);
    let hits = 0;
    const trials = 2000;
    for (let t = 0; t < trials; t++) {
      const j = judge({
        baseline: arm("b", binomial(rng, n, 0.25), n),
        variants: keys.map((k) => arm(k, binomial(rng, n, k === "real" ? 0.33 : 0.25), n)),
      });
      if (j.variants[0]?.verdict === "better") hits++;
    }
    expect(hits / trials).toBeGreaterThanOrEqual(0.75);
  });

  it("simulated peeking: judged after every night, 3 null variants say 'better' in <= 6% of 2,000 runs", () => {
    // One night (2,190 games) gives 544 per arm; the design needs 1,408, so each run has 3 looks.
    const rng = createRng(31337);
    let hits = 0;
    let looks = 0;
    const trials = 2000;
    for (let t = 0; t < trials; t++) {
      const run = nights(rng, ["v1", "v2", "v3"], () => 0.25, 2190);
      looks += run.length;
      if (run.some((j) => j.variants.some((v) => v.verdict === "better"))) hits++;
    }
    expect(looks / trials).toBe(3);
    expect(hits / trials).toBeLessThanOrEqual(0.06);
  });

  it("simulated peeking: one null variant over 5 small nights says 'better' in <= 6% of 2,000 runs", () => {
    // 400 games a night: 200 per arm, 988 needed, so 5 looks.
    const rng = createRng(8080);
    let hits = 0;
    const trials = 2000;
    for (let t = 0; t < trials; t++) {
      const run = nights(rng, ["v"], () => 0.25, 400);
      expect(run.length).toBe(5);
      if (run.some((j) => j.variants[0]?.verdict === "better")) hits++;
    }
    expect(hits / trials).toBeLessThanOrEqual(0.06);
  });

  it("simulated peeking: a real +5 point variant among 3 is 'better' once complete in >= 75% of 2,000 runs", () => {
    const rng = createRng(2027);
    let hits = 0;
    const trials = 2000;
    for (let t = 0; t < trials; t++) {
      const run = nights(rng, ["real", "n1", "n2"], (k) => (k === "real" ? 0.3 : 0.25), 2190);
      // Before the planned sample every verdict is inconclusive.
      for (const j of run.slice(0, -1)) {
        for (const v of j.variants) {
          expect(v.complete).toBe(false);
          expect(v.verdict).toBe("inconclusive");
        }
      }
      const last = run[run.length - 1];
      expect(last?.variants[0]?.complete).toBe(true);
      if (last?.variants[0]?.verdict === "better") hits++;
    }
    expect(hits / trials).toBeGreaterThanOrEqual(0.75);
  });
});

describe("accumulate", () => {
  it("accumulate: sums games, wins, nights and per-opponent records by deck key", () => {
    const night1 = [
      arm("a", 10, 40, { opponents: { o1: { games: 20, wins: 6 }, o2: { games: 20, wins: 4 } } }),
      arm("b", 9, 40),
    ];
    const night2 = [arm("a", 12, 40, { opponents: { o1: { games: 40, wins: 12 } } }), arm("c", 1, 4)];
    const out = accumulate([night1, night2]);
    expect(out.map((x) => x.key)).toEqual(["a", "b", "c"]);
    expect(out[0]).toEqual({
      key: "a",
      games: 80,
      wins: 22,
      nights: 2,
      opponents: { o1: { games: 60, wins: 18 }, o2: { games: 20, wins: 4 } },
    });
    expect(out[1]).toEqual({ key: "b", games: 40, wins: 9, nights: 1 });
  });

  it("accumulate: carries earlier totals' night counts and does not change its inputs", () => {
    const totals = [arm("a", 30, 100, { nights: 3 })];
    const out = accumulate([totals, [arm("a", 5, 20)]]);
    expect(out[0]).toEqual({ key: "a", games: 120, wins: 35, nights: 4 });
    expect(totals[0]).toEqual({ key: "a", games: 100, wins: 30, nights: 3 });
  });

  it("accumulate: an opponent named __proto__ is an ordinary record", () => {
    const opponents = JSON.parse('{"__proto__": {"games": 4, "wins": 1}, "o1": {"games": 4, "wins": 2}}');
    const out = accumulate([[arm("a", 3, 8, { opponents })], [arm("a", 1, 4, { opponents })]]);
    const opp = out[0]?.opponents as Record<string, { games: number; wins: number }>;
    expect(Object.hasOwn(opp, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(opp)).toBe(Object.prototype);
    expect(Object.keys(opp)).toEqual(["__proto__", "o1"]);
    expect(JSON.parse(JSON.stringify(opp))).toEqual(
      JSON.parse('{"__proto__": {"games": 8, "wins": 2}, "o1": {"games": 8, "wins": 4}}'),
    );
    expect(Object.getOwnPropertyDescriptor(opp, "__proto__")?.value).toEqual({ games: 8, wins: 2 });
  });

  it("accumulate: rejects impossible counts and a key twice in one night", () => {
    expect(() => accumulate([[arm("a", 5, 4)]])).toThrow();
    expect(() => accumulate([[arm("a", 1, 4), arm("a", 1, 4)]])).toThrow();
  });
});

/** An arm from counts of 1st, 2nd, 3rd and 4th places: wins are the 1sts, every game has a place. */
function placed(key: string, places: readonly number[], extra: Partial<ArmCounts> = {}): ArmCounts {
  const games = places.reduce((a, b) => a + b, 0);
  let sum = 0;
  let sq = 0;
  places.forEach((n, i) => {
    sum += n * placementScore(i + 1);
    sq += n * placementScore(i + 1) ** 2;
  });
  return { key, games, wins: places[0] ?? 0, placeGames: games, placeSum: sum, placeSumSq: sq, ...extra };
}

/** Drops the placement sums: the same arm as a file from before T-121b. */
const winsOnly = ({ placeGames: _g, placeSum: _s, placeSumSq: _q, ...rest }: ArmCounts): ArmCounts => rest;

/** Seeded draw of n games with place probabilities `p` (1st..4th): counts per place. */
function drawPlaces(rng: Rng, n: number, p: readonly number[]): number[] {
  const out = p.map(() => 0);
  for (let i = 0; i < n; i++) {
    let u = rng.next();
    let k = 0;
    while (k < p.length - 1 && u >= (p[k] as number)) u -= p[k++] as number;
    out[k] = (out[k] as number) + 1;
  }
  return out;
}

describe("placement score (T-121b)", () => {
  it("scores 1st 1, 2nd 0.5, 3rd 0.2, 4th 0; below 4th is 0; a bad place throws", () => {
    expect(PLACEMENT_SCORES).toEqual([1, 0.5, 0.2, 0]);
    expect([1, 2, 3, 4, 5].map(placementScore)).toEqual([1, 0.5, 0.2, 0, 0]);
    expect(() => placementScore(0)).toThrow();
    expect(() => placementScore(1.5)).toThrow();
    expect(Object.isFrozen(PLACEMENT_SCORES)).toBe(true);
  });

  it("scoreSummary: mean and sample sd from the sums, null without placements, throws on impossible sums", () => {
    // 1 win, 1 second, 2 fourths: scores 1, 0.5, 0, 0 -> mean 0.375, sample variance 0.229166...
    const s = scoreSummary(placed("a", [1, 1, 0, 2]));
    expect(s?.games).toBe(4);
    expect(s?.mean).toBeCloseTo(0.375, 12);
    expect(s?.sd).toBeCloseTo(Math.sqrt((1.25 - 1.5 ** 2 / 4) / 3), 12);
    expect(scoreSummary(arm("a", 1, 4))).toBeNull();
    expect(scoreSd(placed("a", [1, 1, 0, 2]))).toBeCloseTo(s?.sd ?? 0, 12);
    expect(() => scoreSummary(arm("a", 1, 4, { placeGames: 4, placeSum: 5, placeSumSq: 5 }))).toThrow();
    expect(() => scoreSummary(arm("a", 1, 4, { placeGames: 5, placeSum: 1, placeSumSq: 1 }))).toThrow();
    expect(() => scoreSummary(arm("a", 1, 4, { placeGames: 4, placeSum: 1 }))).toThrow();
    // (sum)^2 > n * sum of squares cannot come from real scores.
    expect(() => scoreSummary(arm("a", 1, 4, { placeGames: 4, placeSum: 2, placeSumSq: 0.5 }))).toThrow();
  });

  it("welchZ: matches the textbook formula and is flat without spread", () => {
    const b = { games: 100, mean: 0.4, sd: 0.3 };
    const v = { games: 200, mean: 0.5, sd: 0.4 };
    const t = welchZ(b, v);
    const se = Math.sqrt(0.09 / 100 + 0.16 / 200);
    expect(t.se).toBeCloseTo(se, 12);
    expect(t.z).toBeCloseTo(0.1 / se, 12);
    expect(t.pBetter + t.pWorse).toBeCloseTo(1, 12);
    expect(welchZ({ games: 10, mean: 0, sd: 0 }, { games: 10, mean: 0, sd: 0 })).toEqual({
      z: 0,
      pBetter: 0.5,
      pWorse: 0.5,
      se: 0,
    });
  });

  it("legacy counts (no placements) judge exactly as before: wins only, Holm over the win tests", () => {
    const input = {
      baseline: arm("b", 250, 1000),
      variants: [arm("v1", 320, 1000), arm("v2", 260, 1000)],
      minGames: 1000,
    };
    const j = judge(input);
    expect(j.baseline.score).toBeUndefined();
    expect(j.variants.every((v) => v.score === undefined)).toBe(true);
    const ps = input.variants.map((v) => twoProportionZ(input.baseline, v).pBetter);
    expect(j.variants.map((v) => v.adjustedP)).toEqual(holm(ps));
    expect(j.variants.map((v) => v.verdict)).toEqual(["better", "inconclusive"]);
    // A placed baseline against a legacy variant: that variant still has its win test only.
    const mixed = judge({ baseline: placed("b", [250, 250, 250, 250]), variants: [arm("v1", 320, 1000)] });
    expect(mixed.variants[0]?.score).toBeUndefined();
    expect(mixed.baseline.score?.mean).toBeCloseTo(0.425, 12);
  });

  it("flat win rate, better placements: the score test calls it better, wins alone do not", () => {
    // Same 25% wins; the variant turns 3rds and 4ths into 2nds (mean score 0.425 -> 0.49).
    const baseline = placed("b", [250, 250, 250, 250]);
    const variant = placed("v", [250, 400, 200, 150]);
    const j = judge({ baseline, variants: [variant], minGames: 1000 });
    const v = j.variants[0];
    expect(v?.diff).toBe(0);
    expect(v?.adjustedP).toBeGreaterThan(0.05);
    expect(v?.score?.diff).toBeCloseTo(0.065, 12);
    expect(v?.score?.z).toBeGreaterThan(3.5);
    expect(v?.score?.adjustedP).toBeLessThan(0.001);
    expect(v?.score?.diffInterval.lo).toBeGreaterThan(0);
    expect(v?.verdict).toBe("better");
    const wins = judge({ baseline: winsOnly(baseline), variants: [winsOnly(variant)], minGames: 1000 });
    expect(wins.variants[0]?.verdict).toBe("inconclusive");
  });

  it("one Holm family over every win test and every score test", () => {
    const baseline = placed("b", [250, 250, 250, 250]);
    const variants = [placed("v1", [280, 260, 240, 220]), placed("v2", [250, 300, 250, 200])];
    const j = judge({ baseline, variants });
    const base = scoreSummary(baseline);
    const win = variants.map((v) => twoProportionZ(baseline, v).pBetter);
    const sc = variants.map((v) => welchZ(base as never, scoreSummary(v) as never).pBetter);
    const adj = holm([...win, ...sc]);
    expect(j.variants.map((v) => v.adjustedP)).toEqual(adj.slice(0, 2));
    expect(j.variants.map((v) => v.score?.adjustedP)).toEqual(adj.slice(2));
  });

  it("win rate and placement pointing opposite ways stay inconclusive", () => {
    // More wins (40% vs 25%) but every other game 4th: mean score 0.4 against 0.625.
    const j = judge({
      baseline: placed("b", [250, 750, 0, 0]),
      variants: [placed("v", [400, 0, 0, 600])],
      minGames: 1000,
    });
    expect(j.variants[0]?.adjustedP).toBeLessThan(0.05);
    expect(j.variants[0]?.score?.adjustedPWorse).toBeLessThan(0.05);
    expect(j.variants[0]?.verdict).toBe("inconclusive");
  });

  it("a variant that places clearly worse with flat wins is worse", () => {
    const j = judge({
      baseline: placed("b", [250, 400, 200, 150]),
      variants: [placed("v", [250, 250, 250, 250])],
      minGames: 1000,
    });
    expect(j.variants[0]?.verdict).toBe("worse");
  });

  /** Share of null experiments (every arm drawn alike) with any variant called better, and called worse. */
  function nullRates(seed: number, p: readonly number[], variants: number, n = 400, trials = 2000) {
    const rng = createRng(seed);
    let better = 0;
    let worse = 0;
    for (let t = 0; t < trials; t++) {
      const j = judge({
        baseline: placed("b", drawPlaces(rng, n, p)),
        variants: Array.from({ length: variants }, (_, i) => placed(`v${i}`, drawPlaces(rng, n, p))),
        minGames: n,
      });
      if (j.variants.some((v) => v.verdict === "better")) better++;
      if (j.variants.some((v) => v.verdict === "worse")) worse++;
    }
    return { better: better / trials, worse: worse / trials };
  }

  it("type I error: a null variant is called better in at most alpha + 0.01 of 2,000 experiments", () => {
    const r = nullRates(121, [0.25, 0.25, 0.25, 0.25], 1);
    expect(r.better).toBeLessThanOrEqual(0.06);
    expect(r.worse).toBeLessThanOrEqual(0.06);
  });

  it("type I error: uneven places (30% wins, few 2nds) and three null variants stay within alpha + 0.01", () => {
    const uneven = nullRates(122, [0.3, 0.15, 0.25, 0.3], 1);
    expect(uneven.better).toBeLessThanOrEqual(0.06);
    expect(uneven.worse).toBeLessThanOrEqual(0.06);
    // Family-wise: any of three null variants called better.
    const three = nullRates(123, [0.25, 0.25, 0.25, 0.25], 3);
    expect(three.better).toBeLessThanOrEqual(0.06);
    expect(three.worse).toBeLessThanOrEqual(0.06);
  });

  it("accumulate: placement sums add up across nights; a legacy night adds games but no placed games", () => {
    const n1 = [placed("a", [10, 10, 10, 10]), placed("b", [5, 5, 5, 5])];
    const n2 = [placed("a", [1, 2, 3, 4])];
    const out = accumulate([n1, n2]);
    const a = out.find((c) => c.key === "a");
    const direct = placed("a", [11, 12, 13, 14]);
    expect(a?.placeGames).toBe(50);
    expect(a?.placeSum).toBeCloseTo(direct.placeSum as number, 9);
    expect(a?.placeSumSq).toBeCloseTo(direct.placeSumSq as number, 9);
    // Merging the totals of the first night with the second gives the same as merging all at once.
    expect(accumulate([accumulate([n1]), n2])).toEqual(out);
    const legacy = accumulate([[winsOnly(placed("a", [10, 10, 10, 10]))], n2]);
    expect(legacy[0]).toMatchObject({ games: 50, wins: 11, placeGames: 10 });
    expect(accumulate([[winsOnly(placed("a", [1, 1, 1, 1]))]])[0]).toEqual({
      key: "a",
      games: 4,
      wins: 1,
      nights: 1,
    });
    expect(() => accumulate([[arm("a", 1, 4, { placeGames: 4, placeSum: 9, placeSumSq: 9 })]])).toThrow();
  });
});
