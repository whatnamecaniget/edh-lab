import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import type { CommanderDeckInput } from "../../src/deck.ts";
import { compileDeck } from "../../src/sim/compile.ts";
import { DEFAULT_POLICY } from "../../src/sim/policy.ts";
import { deriveSeed } from "../../src/sim/rng.ts";
import { resolveOptions } from "../../src/sim/run.ts";
import {
  ABLATION_FIRST,
  claimImprovement,
  DEFAULT_OBJECTIVE,
  HELD_OUT_FIRST,
  isImprovement,
  keyTurn,
  pairedInterval,
  playPolicy,
  type TuneConfig,
  tunePolicy,
} from "../../src/sim/tune.ts";
import { createGameRecord } from "../../src/sim/types.ts";
import { simCard } from "./fixtures.ts";

const swamp = simCard({ oid: "swamp", name: "Swamp", type: "Basic Land — Swamp", ci: "B" });
const forest = simCard({ oid: "forest", name: "Forest", type: "Basic Land — Forest", ci: "G" });
const commander = (mc: string, ci: string): CompactCard =>
  simCard({ oid: "cmdr", name: "The Commander", type: "Legendary Creature — Human", ci, mc, pow: "3" });

/**
 * The toy deck whose best policy is known: a {4} commander, 38 Swamps, 15 Dark Ritual copies and 46
 * three-drops. Spending a ritual on a 3-drop on turn 1 (the default: a ritual is cast whenever it enables a
 * spell) gives up a turn-2 commander (two Swamps + ritual = 4 mana), so holding single-use mana for the
 * commander (`holdOnceMana: 1`) is better. No ramp, draw, tapped or coloured-choice lands: those fields
 * cannot matter here.
 */
function ritualDeck(): CommanderDeckInput {
  const cards: { card: CompactCard; qty: number }[] = [{ card: swamp, qty: 38 }];
  for (let i = 0; i < 15; i++) {
    const text = "Add {B}{B}{B}.";
    cards.push({
      card: simCard({ oid: `rit-${i}`, name: `Ritual ${i}`, type: "Instant", ci: "B", mc: "{B}", text }),
      qty: 1,
    });
  }
  for (let i = 0; i < 46; i++) {
    cards.push({ card: simCard({ oid: `three-${i}`, name: `Three ${i}`, type: "Artifact", mv: 3 }), qty: 1 });
  }
  return { commanders: [commander("{4}", "B")], cards };
}

const SMALL: Partial<TuneConfig> = {
  seed: 7,
  candidates: 10,
  selectGames: 300,
  refineGames: 600,
  refineRounds: 3,
  ablationGames: 600,
  heldOutGames: 3000,
  options: { maxTurns: 8 },
};

describe("tunePolicy", () => {
  const deck = compileDeck(ritualDeck());
  const result = tunePolicy(deck, SMALL);

  it("finds the known best policy on the toy deck: hold the rituals for the commander", () => {
    expect(result.tuned.holdOnceMana).toBe(1);
    expect(result.changed).toContain("holdOnceMana");
    // Fields that cannot matter in this deck stay at their defaults (pruning).
    for (const key of ["landTapped", "landColoursFirst", "rampFirst", "drawFirst", "cheapFirst"] as const) {
      expect(result.tuned[key]).toBe(DEFAULT_POLICY[key]);
    }
    expect(result.improved).toBe(true);
    expect(result.policy).toEqual(result.tuned);
    expect(result.heldOut.difference.hi).toBeLessThan(0);
    expect(result.heldOut.after.keyTurn.median).toBe(2);
    expect(result.heldOut.before.keyTurn.median).toBe(4);
  });

  it("reports held-out games only: the numbers are a fresh run on seeds the search never used", () => {
    const opts = resolveOptions({ ...SMALL.options, seed: 7 });
    const n = SMALL.heldOutGames as number;
    const before = playPolicy(deck, DEFAULT_POLICY, opts, 7, HELD_OUT_FIRST, n);
    const after = playPolicy(deck, result.tuned, opts, 7, HELD_OUT_FIRST, n);
    const mean = (a: Float64Array): number => a.reduce((s, v) => s + v, 0) / a.length;
    expect(result.heldOut.first).toBe(HELD_OUT_FIRST);
    expect(result.heldOut.games).toBe(n);
    expect(result.heldOut.before.objective).toBeCloseTo(mean(before.scores), 12);
    expect(result.heldOut.after.objective).toBeCloseTo(mean(after.scores), 12);
    expect(result.heldOut.difference).toEqual(pairedInterval(before.scores, after.scores));
    expect(result.heldOut.keyTurnDifference).toEqual(pairedInterval(before.keyTurns, after.keyTurns));
    expect(result.heldOut.manaDifference).toEqual(pairedInterval(before.manaSpent, after.manaSpent));
    expect(result.heldOut.tradeOff).toMatch(/^Plan online earlier: -/);
    expect(result.improved).toBe(
      claimImprovement(result.heldOut.difference, result.heldOut.keyTurnDifference, 0.02),
    );
    // The selection games give other numbers, and none of them is in the result.
    const selected = playPolicy(deck, DEFAULT_POLICY, opts, 7, 0, SMALL.selectGames as number);
    expect(mean(selected.scores)).not.toBeCloseTo(result.heldOut.before.objective, 6);
    expect(Object.keys(result.search).sort()).toEqual(
      [
        "ablationGames",
        "candidates",
        "pruned",
        "refineGames",
        "refineSteps",
        "seed",
        "selectGames",
        "tried",
      ].sort(),
    );
    expect(result.search.tried).toBeGreaterThan(SMALL.candidates as number);
  });

  it("selection, ablation and held-out games never share a seed", () => {
    const n = 20_000;
    const seen = new Set<number>();
    for (const first of [0, ABLATION_FIRST, HELD_OUT_FIRST]) {
      for (let i = 0; i < n; i++) seen.add(deriveSeed(7, (first + i) >>> 0));
    }
    expect(seen.size).toBe(3 * n);
  });

  it("every field kept helps by more than 2 standard errors on the ablation games", () => {
    const opts = resolveOptions({ ...SMALL.options, seed: 7 });
    const n = SMALL.ablationGames as number;
    const kept = playPolicy(deck, result.tuned, opts, 7, ABLATION_FIRST, n).scores;
    expect(result.changed.length).toBeGreaterThan(0);
    for (const key of result.changed) {
      const reverted = playPolicy(
        deck,
        { ...result.tuned, [key]: DEFAULT_POLICY[key] },
        opts,
        7,
        ABLATION_FIRST,
        n,
      );
      const d = pairedInterval(kept, reverted.scores);
      expect(d.mean).toBeGreaterThan(2 * d.se);
    }
    for (const key of result.search.pruned) expect(result.tuned[key]).toBe(DEFAULT_POLICY[key]);
  });

  it("is deterministic for a seed", () => {
    expect(tunePolicy(deck, SMALL)).toEqual(result);
  });

  it("claims nothing when no policy can matter: the default stays, the interval holds zero", () => {
    const flat = compileDeck({ commanders: [commander("{3}", "G")], cards: [{ card: forest, qty: 99 }] });
    const r = tunePolicy(flat, { ...SMALL, heldOutGames: 500 });
    expect(r.tuned).toEqual(DEFAULT_POLICY);
    expect(r.changed).toEqual([]);
    expect(r.improved).toBe(false);
    expect(r.policy).toEqual(DEFAULT_POLICY);
    expect(r.heldOut.difference).toEqual({ mean: 0, se: 0, lo: 0, hi: 0 });
    expect(r.heldOut.keyTurnDifference).toEqual({ mean: 0, se: 0, lo: 0, hi: 0 });
    expect(r.heldOut.manaDifference).toEqual({ mean: 0, se: 0, lo: 0, hi: 0 });
    expect(r.heldOut.after).toEqual(r.heldOut.before);
  });
});

describe("held-out interval", () => {
  it("pairedInterval: mean of after − before with a 95% normal interval", () => {
    const before = [3, 4, 5, 6];
    const after = [2, 4, 4, 6]; // differences −1, 0, −1, 0: mean −0.5, sd √(1/3)
    const d = pairedInterval(before, after);
    expect(d.mean).toBeCloseTo(-0.5, 12);
    const half = 1.96 * Math.sqrt(1 / 3 / 4);
    expect(d.lo).toBeCloseTo(-0.5 - half, 12);
    expect(d.hi).toBeCloseTo(-0.5 + half, 12);
  });

  it("an improvement is claimed only when the whole interval is below zero", () => {
    expect(isImprovement({ mean: -0.5, lo: -0.9, hi: -0.1 })).toBe(true);
    expect(isImprovement({ mean: -0.5, lo: -1.1, hi: 0.1 })).toBe(false);
    expect(isImprovement({ mean: 0, lo: 0, hi: 0 })).toBe(false);
    expect(isImprovement({ mean: 0.3, lo: 0.1, hi: 0.5 })).toBe(false);
    // Below the smallest gain that counts, even with the interval below zero.
    expect(isImprovement({ mean: -0.001, lo: -0.002, hi: -0.0001 }, 0.02)).toBe(false);
    expect(isImprovement({ mean: -0.05, lo: -0.08, hi: -0.02 }, 0.02)).toBe(true);
    // A small mean gain drowned in noise is not claimed.
    const before = Array.from({ length: 200 }, (_, i) => (i % 2 === 0 ? 3 : 7));
    const after = before.map((v, i) => v - 0.05 + (i % 4 < 2 ? 2 : -2));
    expect(isImprovement(pairedInterval(before, after))).toBe(false);
  });

  it("the claim also needs a key turn that is not worse: mana alone never buys a later plan", () => {
    const objective = { mean: -0.1, lo: -0.15, hi: -0.05 };
    expect(claimImprovement(objective, { mean: -0.2 }, 0.02)).toBe(true);
    expect(claimImprovement(objective, { mean: 0 }, 0.02)).toBe(true);
    expect(claimImprovement(objective, { mean: 0.01 }, 0.02)).toBe(false);
    expect(claimImprovement({ mean: -0.01, lo: -0.015, hi: -0.005 }, { mean: -0.01 }, 0.02)).toBe(false);
  });
});

describe("keyTurn", () => {
  it("CR 903.8: the turn every commander was cast, or the combo turn when earlier; never = maxTurns + 1", () => {
    const rec = createGameRecord(10, 2);
    expect(keyTurn(rec, 10)).toBe(11);
    rec.commanderTurn[0] = 3;
    expect(keyTurn(rec, 10)).toBe(11);
    rec.commanderTurn[1] = 5;
    expect(keyTurn(rec, 10)).toBe(5);
    rec.comboTurn = 4;
    expect(keyTurn(rec, 10)).toBe(4);
    rec.comboTurn = 7;
    expect(keyTurn(rec, 10)).toBe(5);
  });

  it("objective: key turn minus the mana weight per mana spent", () => {
    const deck = compileDeck(ritualDeck());
    const opts = resolveOptions({ maxTurns: 6 });
    const played = playPolicy(deck, DEFAULT_POLICY, opts, 3, 0, 50);
    for (let g = 0; g < 50; g++) {
      expect(played.scores[g]).toBeCloseTo(
        (played.keyTurns[g] as number) - DEFAULT_OBJECTIVE.manaWeight * (played.manaSpent[g] as number),
        12,
      );
    }
    expect(played.acc.games).toBe(50);
  });
});
