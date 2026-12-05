/**
 * Matchup model (plan §Simulation layers 3): speed vs interaction, a transparent stand-in for Forge where
 * Forge has no data, and a way to explain Forge results.
 *
 * Plackett-Luce style, first place only. Deck i in a pod has log-strength
 *   z_i = sum_k w_k * x_ik + w_ivp * (load_i - REF_LOAD) * meanPace(opponents of i)
 * where x are the scaled features (reference deck = 0, see features.ts). The pod has one more competitor,
 * "no winner" (draw or timeout), with log-strength `draw`. Then
 *   P(i wins) = exp(z_i) / (exp(draw) + sum_j exp(z_j)),  P(no winner) = exp(draw) / (same).
 *
 * Properties the tests pin down:
 * - Seat order never enters (no seat feature, opponents enter only through a mean): permuting the pod
 *   permutes the probabilities.
 * - Win probabilities sum to 1 - P(no winner) <= 1; the draw mass is explicit.
 * - Interaction weights (removal, counterspell, sweeper, interactionVsPace) are constrained >= 0, and an
 *   opponent's interaction enters only that opponent's own strength (pace >= 0), so giving an opponent more
 *   interaction can never raise our win chance.
 */
import raw from "./default-weights.json" with { type: "json" };
import { REFERENCE_PACE } from "./features.ts";
import {
  type Contribution,
  type DeckFeatures,
  FEATURE_NAMES,
  type PodOutcome,
  TERM_NAMES,
  type TermName,
  type Weights,
  type WeightsConfidence,
} from "./types.ts";

/** Fits on fewer pods than this are shown as low confidence. */
export const LOW_CONFIDENCE_N = 500;

/** Interaction load of the reference deck (8 removal + 2 counterspells + 2 sweepers, per 10 cards). */
export const REFERENCE_LOAD = 1.2;

/** Terms whose weight must be >= 0 (needed for "more opposing interaction never helps us"). */
export const NON_NEGATIVE_TERMS: readonly TermName[] = [
  "removal",
  "counterspell",
  "sweeper",
  "interactionVsPace",
];

const isFiniteNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Validates weights read from JSON (the bundled defaults or a fitted file from the data branch). */
export function parseWeights(input: unknown): Weights {
  if (typeof input !== "object" || input === null) throw new Error("parseWeights: not an object");
  const o = input as Record<string, unknown>;
  if (o.weightsSource !== "default" && o.weightsSource !== "fitted") {
    throw new Error(`parseWeights: weightsSource must be "default" or "fitted"`);
  }
  if (!isFiniteNumber(o.n) || !Number.isInteger(o.n) || o.n < 0) {
    throw new Error("parseWeights: n must be a whole number >= 0");
  }
  if (!isFiniteNumber(o.draw)) throw new Error("parseWeights: draw must be a finite number");
  const c = o.coef;
  if (typeof c !== "object" || c === null) throw new Error("parseWeights: coef missing");
  const coefIn = c as Record<string, unknown>;
  const coef = {} as Record<TermName, number>;
  for (const t of TERM_NAMES) {
    const v = coefIn[t];
    if (!isFiniteNumber(v)) throw new Error(`parseWeights: coef.${t} must be a finite number`);
    if (NON_NEGATIVE_TERMS.includes(t) && v < 0) throw new Error(`parseWeights: coef.${t} must be >= 0`);
    coef[t] = v;
  }
  return { coef, draw: o.draw, weightsSource: o.weightsSource, n: o.n };
}

/** Hand-set weights (reasoning in default-weights.md) until a Forge fit replaces them. */
export const DEFAULT_WEIGHTS: Weights = parseWeights(raw);

/** Term values per deck for this pod (the pod term depends on the other decks). */
export function termValues(pod: readonly DeckFeatures[]): Record<TermName, number>[] {
  const totalPace = pod.reduce((s, d) => s + d.pace, 0);
  return pod.map((d) => {
    const opponents = pod.length - 1;
    const meanPace = opponents > 0 ? (totalPace - d.pace) / opponents : REFERENCE_PACE;
    return termsFor(d, meanPace);
  });
}

function termsFor(d: DeckFeatures, opponentPace: number): Record<TermName, number> {
  const out = {} as Record<TermName, number>;
  for (const k of FEATURE_NAMES) out[k] = d.values[k];
  out.interactionVsPace = (d.interactionLoad - REFERENCE_LOAD) * opponentPace;
  return out;
}

const strength = (t: Record<TermName, number>, w: Weights): number =>
  TERM_NAMES.reduce((s, k) => s + w.coef[k] * t[k], 0);

/** Softmax over the decks' strengths and the "no winner" outcome (last entry), computed stably. */
export function outcomeProbabilities(logits: readonly number[], draw: number): PodOutcome {
  const max = Math.max(draw, ...logits);
  const e = logits.map((z) => Math.exp(z - max));
  const eDraw = Math.exp(draw - max);
  const total = e.reduce((s, x) => s + x, eDraw);
  return { win: e.map((x) => x / total), draw: eDraw / total };
}

/** Win probability per seat plus the explicit no-winner probability. */
export function predictPodOutcome(features: readonly DeckFeatures[], weights: Weights): PodOutcome {
  if (features.length === 0) throw new Error("predictPod: empty pod");
  const logits = termValues(features).map((t) => strength(t, weights));
  return outcomeProbabilities(logits, weights.draw);
}

/** Win probability per seat, in input order. The sum is <= 1; the rest is the no-winner mass. */
export function predictPod(features: readonly DeckFeatures[], weights: Weights): number[] {
  return predictPodOutcome(features, weights).win;
}

/**
 * Why the model rates a deck as it does: weight x value per term, relative to the reference deck (whose
 * contributions are all 0), largest effect first. Without `opponents` the table is assumed to have
 * reference pace.
 */
export function explain(
  features: DeckFeatures,
  weights: Weights,
  opponents?: readonly DeckFeatures[],
): Contribution[] {
  const pace =
    opponents && opponents.length > 0
      ? opponents.reduce((s, d) => s + d.pace, 0) / opponents.length
      : REFERENCE_PACE;
  const t = termsFor(features, pace);
  return TERM_NAMES.map((k) => ({ feature: k, value: t[k], contribution: weights.coef[k] * t[k] })).sort(
    (a, b) => Math.abs(b.contribution) - Math.abs(a.contribution) || (a.feature < b.feature ? -1 : 1),
  );
}

/** How far to trust the weights; the UI must never present default weights as calibrated. */
export function weightsConfidence(weights: Weights): WeightsConfidence {
  const { weightsSource: source, n } = weights;
  if (source === "default") {
    return { source, n, level: "low", note: "Default weights, set by hand. Not calibrated against Forge." };
  }
  if (n < LOW_CONFIDENCE_N) {
    return {
      source,
      n,
      level: "low",
      note: `Fitted on ${n} Forge pods, under ${LOW_CONFIDENCE_N}: low confidence.`,
    };
  }
  return { source, n, level: "normal", note: `Fitted on ${n} Forge pods (${LOW_CONFIDENCE_N} or more).` };
}
