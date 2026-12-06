import { describe, expect, it } from "vitest";
import {
  designExperiment,
  minDetectableEffect,
  minDetectableScoreEffect,
  normalQuantile,
  normalUpper,
  requiredGames,
  requiredScoreGames,
} from "./design.ts";

describe("normal helpers", () => {
  it("normalUpper and normalQuantile: textbook values and round trip", () => {
    expect(normalUpper(0)).toBeCloseTo(0.5, 12);
    expect(normalUpper(1.959964)).toBeCloseTo(0.025, 7);
    expect(normalUpper(-1.644854)).toBeCloseTo(0.95, 6);
    expect(normalUpper(8)).toBeGreaterThan(0);
    expect(normalQuantile(0.5)).toBeCloseTo(0, 12);
    expect(normalQuantile(0.95)).toBeCloseTo(1.6448536, 6);
    expect(normalQuantile(0.8)).toBeCloseTo(0.8416212, 6);
    expect(normalQuantile(0.025)).toBeCloseTo(-1.959964, 6);
    for (const p of [1e-9, 0.001, 0.02, 0.3, 0.7, 0.99, 1 - 1e-9]) {
      expect(normalUpper(-normalQuantile(p))).toBeCloseTo(p, 9);
    }
    expect(() => normalQuantile(0)).toThrow();
    expect(() => normalQuantile(1)).toThrow();
  });
});

describe("requiredGames and minDetectableEffect", () => {
  it("requiredGames: 25% -> 30%, one-sided 0.05, power 0.8 needs 985.07 games per arm (hand computed)", () => {
    // ((1.6449 * sqrt(2 * .275 * .725) + 0.8416 * sqrt(.25 * .75 + .3 * .7)) / .05)^2 = 985.07
    expect(requiredGames(0.25, 0.05, 0.05, 0.8)).toBeCloseTo(985.07, 1);
  });

  it("minDetectableEffect inverts requiredGames and shrinks as games grow", () => {
    expect(minDetectableEffect(985.07, 0.25, 0.05, 0.8)).toBeCloseTo(0.05, 4);
    const a = minDetectableEffect(500, 0.25, 0.05, 0.8);
    const b = minDetectableEffect(2000, 0.25, 0.05, 0.8);
    expect(a).toBeGreaterThan(b);
    expect(minDetectableEffect(0, 0.25, 0.05, 0.8)).toBe(0.75);
  });
});

describe("designExperiment", () => {
  it("designExperiment: one variant in one night (2,190 games) fits; equal games per arm, multiple of 4 seats", () => {
    const d = designExperiment({ baseline: "base", variants: ["v1"], gamesBudget: 2190 });
    expect(d.requiredGamesPerArm).toBe(988);
    expect(d.gamesPerArm).toBe(988);
    expect(d.totalGames).toBe(1976);
    expect(d.arms).toEqual([
      { key: "base", role: "baseline", games: 988 },
      { key: "v1", role: "variant", games: 988 },
    ]);
    expect(d.warning).toBeUndefined();
    expect(d.nightsNeeded).toBe(1);
    expect(d.minDetectableEffect).toBeLessThanOrEqual(0.05);
    expect(d.alphaPerTest).toBe(0.05);
    expect(d).toMatchObject({ baseRate: 0.25, minEffect: 0.05, power: 0.8, alpha: 0.05, seats: 4 });
  });

  it("designExperiment: three variants in one night warn (no throw), say how many nights, and plan equal arms", () => {
    const d = designExperiment({ baseline: "base", variants: ["a", "b", "c"], gamesBudget: 2190 });
    expect(d.alphaPerTest).toBeCloseTo(0.05 / 3, 12);
    expect(d.gamesPerArm).toBe(544);
    expect(new Set(d.arms.map((a) => a.games))).toEqual(new Set([544]));
    expect(d.totalGames).toBeLessThanOrEqual(2190);
    expect(d.minDetectableEffect).toBeGreaterThan(0.05);
    expect(d.requiredGamesPerArm).toBeGreaterThan(544);
    expect(d.nightsNeeded).toBe(Math.ceil(d.requiredGamesPerArm / 544));
    expect(d.nightsNeeded).toBeGreaterThan(1);
    expect(d.warning).toMatch(/nights/);
    expect(d.warning).toMatch(/5 points/);
  });

  it("designExperiment: required games are the smallest multiple of 4 that detects the effect", () => {
    const d = designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 1e6 });
    expect(d.gamesPerArm % 4).toBe(0);
    expect(minDetectableEffect(d.gamesPerArm, 0.25, 0.05, 0.8)).toBeLessThanOrEqual(0.05);
    expect(minDetectableEffect(d.gamesPerArm - 4, 0.25, 0.05, 0.8)).toBeGreaterThan(0.05);
  });

  it("designExperiment: a zero budget warns and plans no games", () => {
    const d = designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 0 });
    expect(d.gamesPerArm).toBe(0);
    expect(d.totalGames).toBe(0);
    expect(d.minDetectableEffect).toBe(0.75);
    expect(d.nightsNeeded).toBeNull();
    expect(d.complete).toBe(false);
    expect(d.warning).toBeTruthy();
    expect(JSON.parse(JSON.stringify(d)).nightsNeeded).toBeNull();
  });

  it("designExperiment: with games already played, night 2+ plans only the remainder", () => {
    const keys = ["a", "b", "c"];
    const night1 = designExperiment({ baseline: "base", variants: keys, gamesBudget: 2190 });
    expect(night1.played).toBe(0);
    expect(night1.complete).toBe(false);
    const night2 = designExperiment({ baseline: "base", variants: keys, gamesBudget: 2190, played: 544 });
    expect(night2.gamesPerArm).toBe(544);
    expect(night2.nightsNeeded).toBe(2);
    expect(night2.warning).toMatch(/1,088 with earlier nights/);
    expect(night2.warning).toMatch(/2 more nights/);
    expect(night2.minDetectableEffect).toBeLessThan(night1.minDetectableEffect);
    const night3 = designExperiment({ baseline: "base", variants: keys, gamesBudget: 2190, played: 1088 });
    expect(night3.gamesPerArm).toBe(night3.requiredGamesPerArm - 1088);
    expect(night3.gamesPerArm % 4).toBe(0);
    expect(night3.nightsNeeded).toBe(1);
    expect(night3.warning).toBeUndefined();
    expect(night3.minDetectableEffect).toBeLessThanOrEqual(0.05);
    const done = designExperiment({
      baseline: "base",
      variants: keys,
      gamesBudget: 2190,
      played: night3.requiredGamesPerArm,
    });
    expect(done.complete).toBe(true);
    expect(done.gamesPerArm).toBe(0);
    expect(done.totalGames).toBe(0);
    expect(done.nightsNeeded).toBe(0);
    expect(done.warning).toBeUndefined();
    // A played count off the seat grid still plans whole rounds of seats.
    const odd = designExperiment({ baseline: "base", variants: ["a"], gamesBudget: 2190, played: 985 });
    expect(odd.gamesPerArm).toBe(4);
    expect(() => designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 9, played: -1 })).toThrow();
    expect(() => designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 9, played: 1.5 })).toThrow();
  });

  it("designExperiment: a budget smaller than one pod per seat per arm warns instead of throwing", () => {
    const d = designExperiment({ baseline: "b", variants: ["v1", "v2"], gamesBudget: 10 });
    expect(d.gamesPerArm).toBe(0);
    expect(d.warning).toBeTruthy();
  });

  it("designExperiment: honours seats, base rate, effect and power", () => {
    const d = designExperiment({
      baseline: "b",
      variants: ["v"],
      gamesBudget: 1e6,
      seats: 3,
      baseRate: 1 / 3,
      minEffect: 0.1,
      power: 0.9,
    });
    expect(d.gamesPerArm % 3).toBe(0);
    expect(d.gamesPerArm).toBeLessThan(988);
    expect(minDetectableEffect(d.gamesPerArm, 1 / 3, 0.05, 0.9)).toBeLessThanOrEqual(0.1);
  });

  it("designExperiment: rejects repeated keys and impossible settings", () => {
    expect(() => designExperiment({ baseline: "b", variants: ["b"], gamesBudget: 100 })).toThrow();
    expect(() => designExperiment({ baseline: "b", variants: ["v", "v"], gamesBudget: 100 })).toThrow();
    expect(() => designExperiment({ baseline: "b", variants: [], gamesBudget: 100 })).toThrow();
    expect(() => designExperiment({ baseline: "b", variants: ["v"], gamesBudget: -1 })).toThrow();
    expect(() => designExperiment({ baseline: "b", variants: ["v"], gamesBudget: Number.NaN })).toThrow();
    expect(() => designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 9, baseRate: 1 })).toThrow();
    expect(() =>
      designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 9, baseRate: 0.9, minEffect: 0.2 }),
    ).toThrow();
    expect(() => designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 9, power: 1 })).toThrow();
    expect(() => designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 9, seats: 0 })).toThrow();
  });
});

describe("placement score design (T-121b)", () => {
  it("requiredScoreGames: 2 ((z_a + z_b) sd / effect)^2, and minDetectableScoreEffect inverts it", () => {
    // sd 0.377, effect 0.05, one-sided 0.025, power 0.8: 2 * ((1.95996 + 0.84162) * 0.377 / 0.05)^2 = 892.5
    const n = requiredScoreGames(0.377, 0.05, 0.025, 0.8);
    expect(n).toBeCloseTo(2 * (((1.959964 + 0.841621) * 0.377) / 0.05) ** 2, 2);
    expect(minDetectableScoreEffect(n, 0.377, 0.025, 0.8)).toBeCloseTo(0.05, 9);
    expect(minDetectableScoreEffect(0, 0.377, 0.025, 0.8)).toBe(1);
    expect(minDetectableScoreEffect(1, 0.5, 0.0001, 0.99)).toBe(1);
  });

  it("without scoreSd the design is the win-rate design exactly", () => {
    const base = { baseline: "b", variants: ["v1", "v2"], gamesBudget: 2192 };
    const d = designExperiment(base);
    expect(d.score).toBeUndefined();
    expect(d.alphaPerTest).toBe(0.025);
  });

  it("with scoreSd: both tests share Holm (alpha / 2m), the plan takes the larger need, both effects reported", () => {
    const d = designExperiment({ baseline: "b", variants: ["v1", "v2"], gamesBudget: 2192, scoreSd: 0.377 });
    expect(d.alphaPerTest).toBe(0.0125);
    const win = Math.ceil(requiredGames(0.25, 0.05, 0.0125, 0.8) / 4 - 1e-9) * 4;
    const score = Math.ceil(requiredScoreGames(0.377, 0.05, 0.0125, 0.8) / 4 - 1e-9) * 4;
    expect(d.score?.requiredGamesPerArm).toBe(score);
    expect(d.requiredGamesPerArm).toBe(Math.max(win, score));
    // With a typical spread the win test needs more, so the 5-point promise holds on wins alone.
    expect(d.requiredGamesPerArm).toBe(win);
    expect(win).toBeGreaterThan(score);
    // Games per deck in blocks of 8 for 1, 2 and 4 variants: the win test's need at alpha / 2m.
    const need = (m: number) =>
      designExperiment({
        baseline: "b",
        variants: Array.from({ length: m }, (_, i) => `v${i}`),
        gamesBudget: 2192,
        seats: 8,
        scoreSd: 0.377,
      }).requiredGamesPerArm;
    expect([1, 2, 4].map(need)).toEqual([1256, 1520, 1784]);
    expect(d.score?.minDetectableEffect).toBeCloseTo(
      minDetectableScoreEffect(d.gamesPerArm, 0.377, 0.0125, 0.8),
      12,
    );
    expect(d.minDetectableEffect).toBeCloseTo(minDetectableEffect(d.gamesPerArm, 0.25, 0.0125, 0.8), 12);
    expect(d.warning).toContain("placement score");
    expect(() =>
      designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 100, scoreSd: 0 }),
    ).toThrow();
    expect(() =>
      designExperiment({ baseline: "b", variants: ["v"], gamesBudget: 100, scoreSd: 0.3, minScoreEffect: 0 }),
    ).toThrow();
  });
});
