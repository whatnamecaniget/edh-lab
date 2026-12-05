import { describe, expect, it } from "vitest";
import { createRng } from "../sim/rng.ts";
import {
  DEFAULT_WEIGHTS,
  explain,
  LOW_CONFIDENCE_N,
  parseWeights,
  predictPod,
  predictPodOutcome,
  termValues,
  weightsConfidence,
} from "./model.ts";
import { deck, randomDeck, randomWeights } from "./test-utils.ts";
import { type DeckFeatures, TERM_NAMES } from "./types.ts";

describe("predictPod", () => {
  it("reference decks split the non-draw mass evenly", () => {
    const pod = ["a", "b", "c", "d"].map((id) => deck(id));
    const { win, draw } = predictPodOutcome(pod, DEFAULT_WEIGHTS);
    for (const p of win) expect(p).toBeCloseTo((1 - draw) / 4, 12);
    expect(draw).toBeGreaterThan(0);
    expect(draw).toBeCloseTo(Math.exp(DEFAULT_WEIGHTS.draw) / (Math.exp(DEFAULT_WEIGHTS.draw) + 4), 12);
  });

  it("win probabilities sum to 1 minus the explicit draw mass, so never above 1", () => {
    const rng = createRng(1);
    for (let t = 0; t < 200; t++) {
      const pod = ["a", "b", "c", "d"].map((id) => randomDeck(rng, id));
      const w = randomWeights(rng);
      const { win, draw } = predictPodOutcome(pod, w);
      const sum = win.reduce((s, p) => s + p, 0);
      expect(sum + draw).toBeCloseTo(1, 12);
      expect(sum).toBeLessThanOrEqual(1);
      expect(predictPod(pod, w)).toEqual(win);
    }
  });

  it("probabilities are symmetric under seat permutation", () => {
    const rng = createRng(2);
    const perms = [
      [1, 0, 2, 3],
      [3, 2, 1, 0],
      [2, 3, 0, 1],
      [1, 2, 3, 0],
    ];
    for (let t = 0; t < 50; t++) {
      const pod = ["a", "b", "c", "d"].map((id) => randomDeck(rng, id));
      const w = randomWeights(rng);
      const base = predictPod(pod, w);
      for (const perm of perms) {
        const shuffled = perm.map((i) => pod[i] as DeckFeatures);
        const p = predictPod(shuffled, w);
        for (const [to, from] of perm.entries()) expect(p[to]).toBeCloseTo(base[from] as number, 12);
      }
    }
  });

  it("adding interaction to an opponent never raises our predicted win chance", () => {
    const rng = createRng(3);
    const weightSets = [DEFAULT_WEIGHTS, ...Array.from({ length: 30 }, () => randomWeights(rng))];
    for (const w of weightSets) {
      for (let t = 0; t < 20; t++) {
        const pod = ["us", "b", "c", "d"].map((id) => randomDeck(rng, id));
        const before = predictPod(pod, w)[0] as number;
        for (const role of ["removal", "counterspell", "sweeper"] as const) {
          const opp = pod[1 + rng.int(3)] as DeckFeatures;
          const more = deck(opp.deck, { ...opp.values, [role]: opp.values[role] + 1 }, opp.pace);
          const after = predictPod(
            pod.map((d) => (d === opp ? more : d)),
            w,
          )[0] as number;
          expect(after).toBeLessThanOrEqual(before + 1e-15);
        }
      }
    }
  });

  it("a faster deck is favoured under the default weights", () => {
    const pod = [deck("fast", { speed: 1.5 }, 0.9), deck("b"), deck("c"), deck("d")];
    const p = predictPod(pod, DEFAULT_WEIGHTS);
    expect(p[0]).toBeGreaterThan(p[1] as number);
  });

  it("interaction is worth more at a fast table (interactionVsPace)", () => {
    const control = deck("control", { removal: 1.5, counterspell: 1.5 });
    const slowTable = [control, deck("b", {}, 0.2), deck("c", {}, 0.2), deck("d", {}, 0.2)];
    const fastTable = [control, deck("b", {}, 0.9), deck("c", {}, 0.9), deck("d", {}, 0.9)];
    const t = (pod: DeckFeatures[]) => termValues(pod)[0]?.interactionVsPace as number;
    expect(t(fastTable)).toBeGreaterThan(t(slowTable));
  });

  it("rejects an empty pod", () => {
    expect(() => predictPod([], DEFAULT_WEIGHTS)).toThrow(/empty/);
  });
});

describe("explain", () => {
  it("names every term with weight x value, largest effect first", () => {
    const d = deck("d", { speed: 1, removal: -0.5, bracket: 1 });
    const out = explain(d, DEFAULT_WEIGHTS);
    expect(out.map((c) => c.feature).sort()).toEqual([...TERM_NAMES].sort());
    const speed = out.find((c) => c.feature === "speed");
    expect(speed?.contribution).toBeCloseTo(DEFAULT_WEIGHTS.coef.speed * 1, 12);
    const mags = out.map((c) => Math.abs(c.contribution));
    expect(mags).toEqual([...mags].sort((a, b) => b - a));
  });

  it("contributions sum to the deck's strength above the reference deck", () => {
    const rng = createRng(4);
    const w = randomWeights(rng);
    const pod = ["a", "b", "c", "d"].map((id) => randomDeck(rng, id));
    const [us, ...opps] = pod as [DeckFeatures, ...DeckFeatures[]];
    const total = explain(us, w, opps).reduce((s, c) => s + c.contribution, 0);
    // Same pace as us, so the opponents' own interactionVsPace terms do not change.
    const ref = deck("ref", {}, us.pace);
    const pRef = predictPodOutcome([ref, ...opps], w);
    const pUs = predictPodOutcome(pod, w);
    // Same opponents: the log-odds of us vs any opponent shift by exactly our strength difference.
    const shift = Math.log((pUs.win[0] as number) / (pUs.win[1] as number));
    const shiftRef = Math.log((pRef.win[0] as number) / (pRef.win[1] as number));
    expect(shift - shiftRef).toBeCloseTo(total, 9);
  });
});

describe("weights", () => {
  it("default weights are labelled default with no training pods, and read as low confidence", () => {
    expect(DEFAULT_WEIGHTS.weightsSource).toBe("default");
    expect(DEFAULT_WEIGHTS.n).toBe(0);
    const c = weightsConfidence(DEFAULT_WEIGHTS);
    expect(c.level).toBe("low");
    expect(c.note).toMatch(/not calibrated/i);
  });

  it("default weights respect the model's sign constraints", () => {
    for (const t of ["removal", "counterspell", "sweeper", "interactionVsPace"] as const) {
      expect(DEFAULT_WEIGHTS.coef[t]).toBeGreaterThanOrEqual(0);
    }
  });

  it(`fitted weights on fewer than ${LOW_CONFIDENCE_N} pods are low confidence`, () => {
    const few = { ...DEFAULT_WEIGHTS, weightsSource: "fitted" as const, n: LOW_CONFIDENCE_N - 1 };
    const many = { ...few, n: LOW_CONFIDENCE_N };
    expect(weightsConfidence(few).level).toBe("low");
    expect(weightsConfidence(many).level).toBe("normal");
    expect(weightsConfidence(many).note).toMatch(/500/);
  });

  it("parseWeights round-trips and rejects missing or non-finite terms", () => {
    expect(parseWeights(JSON.parse(JSON.stringify(DEFAULT_WEIGHTS)))).toEqual(DEFAULT_WEIGHTS);
    const { speed: _, ...rest } = DEFAULT_WEIGHTS.coef;
    expect(() => parseWeights({ ...DEFAULT_WEIGHTS, coef: rest })).toThrow(/speed/);
    expect(() => parseWeights({ ...DEFAULT_WEIGHTS, draw: "x" })).toThrow(/draw/);
    expect(() => parseWeights({ ...DEFAULT_WEIGHTS, weightsSource: "guess" })).toThrow(/weightsSource/);
    expect(() =>
      parseWeights({ ...DEFAULT_WEIGHTS, coef: { ...DEFAULT_WEIGHTS.coef, removal: -1 } }),
    ).toThrow(/removal/);
  });
});
