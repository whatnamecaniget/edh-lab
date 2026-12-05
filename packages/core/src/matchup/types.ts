/**
 * Shapes for the matchup model (plan §Simulation layers 3): a deck becomes a handful of named, scaled
 * features; a pod's win chances come from a Plackett-Luce style softmax over per-deck strengths, with a
 * "no winner" outcome as an explicit extra competitor.
 */

/** Per-deck features. Each is scaled so the reference deck (see features.ts) scores 0. */
export const FEATURE_NAMES = [
  "speed",
  "commanderSpeed",
  "consistency",
  "removal",
  "counterspell",
  "sweeper",
  "tutor",
  "protection",
  "bracket",
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];

/**
 * Model terms: every feature, plus one pod term, `interactionVsPace` = the deck's interaction load times the
 * mean pace of its opponents (interaction is worth more at a fast table, and fast decks suffer from it).
 */
export const TERM_NAMES = [...FEATURE_NAMES, "interactionVsPace"] as const;

export type TermName = (typeof TERM_NAMES)[number];

/** Interaction roles counted from Scryfall Tagger tags (see `MATCHUP_ROLE_TAGS`). */
export type MatchupRole = "removal" | "counterspell" | "sweeper" | "tutor" | "protection";

export interface DeckFeatures {
  deck: string;
  /** Scaled features; the reference deck scores 0 on each. */
  values: Record<FeatureName, number>;
  /** 0..1, how fast the deck kills (1 = turn 6 or sooner, 0 = turn 14 or later). Used by `interactionVsPace`. */
  pace: number;
  /** Removal + counterspells + sweepers, per 10 cards (>= 0). Used by `interactionVsPace`. */
  interactionLoad: number;
  /** True when there was no goldfish report: the goldfish features take reference values (0). */
  roleOnly: boolean;
  /** Features that fell back to the reference value because their data was missing. */
  missing: FeatureName[];
  /** Card counts per interaction role (each card counted once among removal/counterspell/sweeper). */
  counts: Record<MatchupRole, number>;
  /** Goldfish inputs as read, null when missing. */
  goldfish: { killTurn: number | null; commanderTurn: number | null; consistency: number | null };
  bracket: number;
}

export type WeightsSource = "default" | "fitted";

export interface Weights {
  /** Strength per unit of each term (log-odds scale). */
  coef: Record<TermName, number>;
  /** Log-strength of the "no winner" outcome (draw or timeout) against reference decks. */
  draw: number;
  /** "default" = hand-set from reasoning, never calibrated; "fitted" = fitted to Forge pods. */
  weightsSource: WeightsSource;
  /** Training pods behind the weights (0 for default weights). */
  n: number;
}

export interface PodOutcome {
  /** Win probability per seat, in input order. */
  win: number[];
  /** Probability that the pod ends with no winner. win sum + draw = 1. */
  draw: number;
}

export interface TrainingPod {
  features: DeckFeatures[];
  /** Index into `features` of the winner, or null for a draw or a timeout. */
  winner: number | null;
}

export interface FitOptions {
  /**
   * L2 penalty on the term weights, as in sum(NLL) + lambda / 2 * |w|^2. Default 1. (The draw weight has its
   * own weak prior, see fit.ts.)
   */
  lambda?: number;
  /** Newton iterations. Default 100 (a fit usually needs under 20). */
  maxIter?: number;
  /** Stop when the projected gradient step is shorter than this. Default 1e-9. */
  tol?: number;
}

export interface FitResult {
  weights: Weights;
  /** Mean negative log-likelihood per pod of the fitted model on the training pods. */
  logLoss: number;
  /** Same for the feature-free baseline: seats equally likely, no-winner share as observed. */
  baselineLogLoss: number;
  iterations: number;
  converged: boolean;
}

export interface Contribution {
  feature: TermName;
  /** Term value for this deck (scaled; reference deck = 0). */
  value: number;
  /** weight x value: how much this term moves the deck's log-strength away from the reference deck. */
  contribution: number;
}

export interface WeightsConfidence {
  source: WeightsSource;
  n: number;
  /** "low" for default weights and for fits on fewer than `LOW_CONFIDENCE_N` pods. */
  level: "low" | "normal";
  note: string;
}
