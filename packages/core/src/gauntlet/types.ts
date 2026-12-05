/**
 * Shapes for planning Forge gauntlet runs and reading their results back. Decks are opaque ids (the
 * `GauntletDeck.id` of `pod/gauntlet.ts`); nothing here knows about Forge, results arrive as plain data.
 */

export interface PlanInput {
  /** Decks under test. Each plays `podsPerSubject` pods against three decks from `pool`. */
  subject: readonly string[];
  /** Opponent decks. When it holds exactly the subject decks the plan is an all-pool round robin. */
  pool: readonly string[];
  /** Pods per subject deck (round robin: pods each deck plays, +-1 so the pod count is whole). */
  podsPerSubject: number;
  seed: number;
  /** Prefix for pod ids, so plans made for one night do not collide (default "pod-"). */
  idPrefix?: string;
}

export interface PodPlan {
  id: string;
  /** Deck ids by seat; seat 0 takes the first turn. */
  seats: string[];
  /** Seed for this pod's game, derived from the plan seed and the pod index. */
  seed: number;
}

export interface PodResult {
  podId: string;
  seats: string[];
  /** Winning seat index, or null for a draw or a timeout (no winner). */
  winner: number | null;
  turns: number;
  endReason: string;
}

export interface WinRate {
  /** Observed share of games won. 0 when there are no games (then lo = 0, hi = 1). */
  p: number;
  /** Lower end of the Wilson interval. */
  lo: number;
  /** Upper end of the Wilson interval. */
  hi: number;
}

export interface SeatRecord {
  games: number;
  wins: number;
}

/** Head-to-head record against one opponent. */
export interface HeadToHeadRecord extends SeatRecord {
  /**
   * Shared pods that ended with no winner. `mergeResults` always sets it; optional because results files
   * written before it existed lack it (then only the deck's overall draw rate is known).
   */
  draws?: number;
}

export interface DeckStats {
  deck: string;
  games: number;
  wins: number;
  /** Games this deck played that ended with no winner (draw or timeout). */
  draws: number;
  /** Games and wins by seat index. */
  bySeat: SeatRecord[];
  winRate: WinRate;
  /** Mean turn count of the games this deck won; null without wins. */
  meanWinTurn: number | null;
  /** For each opponent: games that shared a pod with it, how many of those this deck won, and draws. */
  vsDeck: Record<string, HeadToHeadRecord>;
}

export interface BaselineComparison {
  /** Observed win share. */
  p: number;
  baseline: number;
  /** Exact two-sided binomial p-value of the observed wins under the baseline. */
  pValue: number;
  /** Which side of the baseline the observed share is on. */
  direction: "above" | "below" | "even";
  interval: WinRate;
}

export interface SeatBias {
  /** Pods that had a winner. */
  decided: number;
  /** Wins by seat index. */
  wins: number[];
  /** Expected wins by seat if seats do not matter. */
  expected: number[];
  chiSquare: number;
  df: number;
  /** Chi-square p-value: small means seat order affects who wins (a biased harness). */
  p: number;
}

export interface NightBudget {
  shards: number;
  /** Games run in parallel on one shard. */
  concurrency: number;
  /** Wall-clock minutes each shard may spend playing. */
  minutes: number;
  /** Measured wall-clock minutes per game. */
  minutesPerGame: number;
}
