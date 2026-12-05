/** Test helpers for the matchup model (not exported from the package). */
import type { Rng } from "../sim/rng.ts";
import { REFERENCE_PACE } from "./features.ts";
import { type DeckFeatures, FEATURE_NAMES, type FeatureName, TERM_NAMES, type Weights } from "./types.ts";

/** A deck at the reference point, with chosen scaled feature values and pace. */
export function deck(
  id: string,
  v: Partial<Record<FeatureName, number>> = {},
  pace = REFERENCE_PACE,
): DeckFeatures {
  const values = Object.fromEntries(FEATURE_NAMES.map((k) => [k, v[k] ?? 0])) as Record<FeatureName, number>;
  // Interaction load follows the scaled removal/counterspell/sweeper values (reference = 12 cards).
  const removal = 8 + 4 * values.removal;
  const counterspell = 2 + 3 * values.counterspell;
  const sweeper = 2 + 2 * values.sweeper;
  return {
    deck: id,
    values,
    pace,
    interactionLoad: Math.max(0, removal + counterspell + sweeper) / 10,
    roleOnly: false,
    missing: [],
    counts: { removal, counterspell, sweeper, tutor: 2, protection: 3 },
    goldfish: { killTurn: 9, commanderTurn: 4, consistency: 0.6 },
    bracket: 3,
  };
}

export function randomDeck(rng: Rng, id: string): DeckFeatures {
  const v: Partial<Record<FeatureName, number>> = {};
  for (const k of FEATURE_NAMES) v[k] = rng.next() * 3 - 1.5;
  return deck(id, v, rng.next());
}

/** Random weights inside the model's constraint set (interaction terms >= 0). */
export function randomWeights(rng: Rng): Weights {
  const coef = Object.fromEntries(TERM_NAMES.map((t) => [t, rng.next() * 2 - 1])) as Weights["coef"];
  for (const t of ["removal", "counterspell", "sweeper", "interactionVsPace"] as const)
    coef[t] = Math.abs(coef[t]);
  return { coef, draw: rng.next() * 4 - 4, weightsSource: "fitted", n: 1000 };
}
