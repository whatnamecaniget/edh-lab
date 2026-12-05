import { describe, expect, it } from "vitest";
import type { PodResult } from "../gauntlet/types.ts";
import { createRng, type Rng } from "../sim/rng.ts";
import { fitWeights, trainingFromPods } from "./fit.ts";
import { predictPodOutcome } from "./model.ts";
import { deck, randomDeck } from "./test-utils.ts";
import { type DeckFeatures, TERM_NAMES, type TermName, type TrainingPod, type Weights } from "./types.ts";

const TRUE: Weights = {
  coef: {
    speed: 1.0,
    bracket: 0.7,
    interactionVsPace: 0.6,
    consistency: 0.5,
    tutor: 0.35,
    removal: 0.3,
    sweeper: 0.2,
    counterspell: 0.15,
    protection: -0.3,
    commanderSpeed: -0.5,
  },
  draw: -1.5,
  weightsSource: "fitted",
  n: 0,
};

function sample(rng: Rng, probs: readonly number[]): number {
  let u = rng.next();
  for (let i = 0; i < probs.length; i++) {
    u -= probs[i] as number;
    if (u < 0) return i;
  }
  return probs.length - 1;
}

/** Pods of 4 random decks whose winners are drawn from the model with weights `w`. */
function world(w: Weights, pods: number, seed: number): TrainingPod[] {
  const rng = createRng(seed);
  const decks = Array.from({ length: 200 }, (_, i) => randomDeck(rng, `d${i}`));
  return Array.from({ length: pods }, () => {
    const features = Array.from({ length: 4 }, () => decks[rng.int(decks.length)] as DeckFeatures);
    const { win, draw } = predictPodOutcome(features, w);
    const k = sample(rng, [...win, draw]);
    return { features, winner: k === 4 ? null : k };
  });
}

describe("fitWeights", () => {
  const training = world(TRUE, 4000, 11);
  const fit = fitWeights(training, {});

  it("in a synthetic world with known weights the fit recovers every sign", () => {
    for (const t of TERM_NAMES) expect(Math.sign(fit.weights.coef[t]), t).toBe(Math.sign(TRUE.coef[t]));
    expect(fit.weights.draw).toBeCloseTo(TRUE.draw, 0);
  });

  it("recovers the ordering of terms whose true weights differ by 0.3 or more", () => {
    for (const a of TERM_NAMES) {
      for (const b of TERM_NAMES) {
        if (TRUE.coef[a] - TRUE.coef[b] >= 0.3) {
          expect(fit.weights.coef[a], `${a} > ${b}`).toBeGreaterThan(fit.weights.coef[b]);
        }
      }
    }
  });

  it("beats the feature-free baseline log-loss", () => {
    expect(fit.converged).toBe(true);
    // Newton steps with an exact Hessian: a handful of iterations, not thousands.
    expect(fit.iterations).toBeLessThan(20);
    expect(fit.logLoss).toBeLessThan(fit.baselineLogLoss - 0.05);
    expect(fit.baselineLogLoss).toBeLessThan(Math.log(5));
  });

  it("labels the result fitted with its pod count", () => {
    expect(fit.weights.weightsSource).toBe("fitted");
    expect(fit.weights.n).toBe(4000);
  });

  it("is deterministic", () => {
    expect(fitWeights(training.slice(0, 500), {})).toEqual(fitWeights(training.slice(0, 500), {}));
  });

  it("keeps interaction weights at or above 0 even when the data says interaction hurts", () => {
    const perverse: Weights = {
      ...TRUE,
      coef: { ...TRUE.coef, removal: -0.8, counterspell: -0.5, interactionVsPace: -1 } as Record<
        TermName,
        number
      >,
    };
    const f = fitWeights(world(perverse, 3000, 12), {});
    for (const t of ["removal", "counterspell", "sweeper", "interactionVsPace"] as const) {
      expect(f.weights.coef[t], t).toBeGreaterThanOrEqual(0);
    }
    expect(f.weights.coef.speed).toBeGreaterThan(0.5);
  });

  it("finds no strong effects in a world without any", () => {
    const flat: Weights = {
      ...TRUE,
      coef: Object.fromEntries(TERM_NAMES.map((t) => [t, 0])) as Record<TermName, number>,
    };
    const f = fitWeights(world(flat, 3000, 13), {});
    for (const t of TERM_NAMES) expect(Math.abs(f.weights.coef[t]), t).toBeLessThan(0.15);
    expect(f.logLoss).toBeLessThanOrEqual(f.baselineLogLoss + 1e-6);
  });

  it("a larger lambda shrinks the weights", () => {
    const small = training.slice(0, 300);
    const loose = fitWeights(small, { lambda: 0.1 });
    const tight = fitWeights(small, { lambda: 300 });
    const norm = (w: Weights) => TERM_NAMES.reduce((s, t) => s + w.coef[t] ** 2, 0);
    expect(norm(tight.weights)).toBeLessThan(norm(loose.weights));
  });

  it("handles a pod set with no draws", () => {
    const noDraws = training.filter((p) => p.winner !== null).slice(0, 400);
    const f = fitWeights(noDraws, {});
    expect(Number.isFinite(f.logLoss)).toBe(true);
    // The weak prior on the draw weight keeps it finite (no run to -infinity) and the fit quick.
    expect(f.converged).toBe(true);
    expect(f.iterations).toBeLessThan(50);
    expect(f.weights.draw).toBeLessThan(-3);
    expect(f.weights.draw).toBeGreaterThan(-10);
  });

  it("rejects empty training data and out-of-range winners", () => {
    expect(() => fitWeights([], {})).toThrow(/no training pods/);
    expect(() => fitWeights([{ features: [deck("a"), deck("b")], winner: 2 }], {})).toThrow(/winner/);
  });
});

describe("trainingFromPods", () => {
  it("turns Forge pod results into training pods and skips pods with unknown decks", () => {
    const features = new Map(["a", "b", "c", "d"].map((id) => [id, deck(id)]));
    const pods: PodResult[] = [
      { podId: "p1", seats: ["a", "b", "c", "d"], winner: 2, turns: 9, endReason: "win" },
      { podId: "p2", seats: ["d", "c", "b", "a"], winner: null, turns: 30, endReason: "timeout" },
      { podId: "p3", seats: ["a", "b", "c", "x"], winner: 0, turns: 8, endReason: "win" },
    ];
    const { training, skipped } = trainingFromPods(pods, features);
    expect(skipped).toEqual(["p3"]);
    expect(training).toHaveLength(2);
    expect(training[0]?.winner).toBe(2);
    expect(training[0]?.features.map((f) => f.deck)).toEqual(["a", "b", "c", "d"]);
    expect(training[1]?.winner).toBeNull();
  });
});
