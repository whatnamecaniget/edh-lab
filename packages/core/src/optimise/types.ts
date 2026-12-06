/**
 * Shapes for the optimiser (F12): variant decks proposed from the upgrader, the experiment that tests them
 * against the baseline in Forge, and the judgement of the results. Decks are identified by `deckKey`, a
 * content hash, so counts from different nights for the same list add up.
 */
import type { CompactCard } from "../card.ts";
import type { DeckEntry, DeckValidation } from "../deck.ts";
import type { SeatRecord, WinRate } from "../gauntlet/types.ts";
import type { EdhrecInput, OwnedCard, PriceInput, RolesInput } from "../rank/types.ts";
import type { UpgradeOptions } from "../upgrade/upgrade.ts";

/** A card in a deck for hashing: a card reference with an oracle id, or a deck entry holding one. */
export type DeckKeyEntry = { oid: string; qty: number } | { card: { oid: string }; qty: number };

/**
 * Anything with commanders and a card list: a `CommanderDeckInput`, a gauntlet deck, a proposed variant.
 * `unmatched` holds card names with no oracle id (gauntlet decks keep them); they count by name.
 */
export interface DeckKeyInput {
  commanders: readonly { oid: string }[];
  cards: readonly DeckKeyEntry[];
  companion?: { oid: string } | undefined;
  unmatched?: readonly { name: string; qty: number }[] | undefined;
}

/** Everything `proposeVariants` needs besides the deck: the same inputs `suggestUpgrades` takes. */
export interface VariantContext {
  collection: readonly OwnedCard[];
  cards: ReadonlyMap<string, CompactCard> | readonly CompactCard[];
  edhrec: EdhrecInput;
  roles: RolesInput;
  prices?: PriceInput;
  /** Passed through to `suggestUpgrades` (budget, per-card cap, minimum gain, ...). */
  upgrade?: UpgradeOptions;
  /** Swaps per variant, 1..5 (default 5). Values above 5 are capped at 5. */
  swapsPerVariant?: number;
}

/** One card in, one card out. */
export interface VariantSwap {
  in: CompactCard;
  out: CompactCard;
  /** EUR for the card coming in; 0 when owned. */
  eur: number;
  owned: boolean;
  /** The upgrader's value score (quality gain per price). */
  valueScore: number;
  /** Quality gain of the swap, price aside (about 0..1.5). */
  gain: number;
  reasons: string[];
}

export interface Variant {
  /** "v1", "v2", ... in rank order. */
  id: string;
  /** `deckKey` of the variant's list. */
  key: string;
  /** The baseline's commanders, unchanged. */
  commanders: CompactCard[];
  /** The 99 (or 98) after the swaps. */
  cards: DeckEntry[];
  swaps: VariantSwap[];
  /** EUR to buy the cards it adds that you do not own. */
  costEur: number;
  /** Sum of the swaps' value scores (gain per price, as the upgrader ranks): the ranking key. */
  expectedValue: number;
  /** Sum of the swaps' quality gains, price aside. */
  expectedGain: number;
  validation: DeckValidation;
}

export interface VariantProposal {
  baseline: { key: string; commanders: CompactCard[]; cards: DeckEntry[] };
  /** Best first; at most k, fewer when the upgrader has too few swaps. */
  variants: Variant[];
}

export interface DesignInput {
  /** `deckKey` of the baseline deck. */
  baseline: string;
  /** `deckKey` of each variant; must differ from each other and from the baseline. */
  variants: readonly string[];
  /** Games (pods) available, e.g. one night (~2,190). Each pod holds one deck under test. */
  gamesBudget: number;
  /** Baseline win rate. Default 0.25 (fair share in a 4-player pod). */
  baseRate?: number;
  /** Smallest gain in win rate worth detecting, as a share (0.05 = 5 points). Default 0.05. */
  minEffect?: number;
  /** Chance to detect `minEffect` when it is real. Default 0.8. */
  power?: number;
  /** Family-wise false-positive rate across variants. Default 0.05. */
  alpha?: number;
  /** Seats per pod; games per arm are a multiple of it so every arm sits in every seat equally. Default 4. */
  seats?: number;
  /**
   * Standard deviation of one game's placement score for the baseline (from `scoreSd` on its counts). When
   * given, the design also plans the score test: both tests share one Holm family (alpha / (2 x variants) per
   * test) and `requiredGamesPerArm` is the larger of the two needs, so a gain of `minEffect` in win rate is
   * still detected at `power` by the win test alone; the score test adds power on top. Absent: win rate
   * only, as before T-121b.
   */
  scoreSd?: number;
  /** Smallest gain in mean placement score worth detecting (score units, 0..1). Default 0.05. */
  minScoreEffect?: number;
  /**
   * Games each arm has already played on earlier nights (from accumulated counts; pass the smallest arm's
   * games). Night 2 onwards then plans only the remainder. Default 0.
   */
  played?: number;
}

export interface ExperimentArm {
  key: string;
  role: "baseline" | "variant";
  games: number;
}

export interface ExperimentDesign {
  arms: ExperimentArm[];
  /** Games to play now for every arm (same opponents and seats for each); a multiple of `seats`. */
  gamesPerArm: number;
  totalGames: number;
  /** Games per arm needed to detect `minEffect` at `power`, rounded up to a multiple of `seats`. */
  requiredGamesPerArm: number;
  /**
   * Smallest gain in win rate detected at `power` once this plan is played (games already played plus
   * `gamesPerArm`); 1 - baseRate with no games.
   */
  minDetectableEffect: number;
  /** Games each arm had already played (the `played` input). */
  played: number;
  /** True when `played` already reaches `requiredGamesPerArm`: stop and judge, no games are planned. */
  complete: boolean;
  /**
   * Nights at this budget, this one included, until every arm reaches `requiredGamesPerArm`; 0 when
   * complete. null when the budget cannot fit one game per seat for every arm (never Infinity, which JSON
   * would turn into null anyway).
   */
  nightsNeeded: number | null;
  /** Per-comparison level used for the design (Bonferroni, the first step of Holm). */
  alphaPerTest: number;
  baseRate: number;
  minEffect: number;
  power: number;
  alpha: number;
  seats: number;
  /** The placement-score test's plan (T-121b), when `scoreSd` was given. */
  score?: ScoreDesign;
  /** Plain sentence when the budget cannot detect `minEffect`; absent when it can. */
  warning?: string;
}

export interface ScoreDesign {
  /** The baseline's score standard deviation the plan assumes (the `scoreSd` input). */
  sd: number;
  minEffect: number;
  /** Games per arm the score test needs for `minEffect` at `power`, rounded up to a multiple of `seats`. */
  requiredGamesPerArm: number;
  /** Smallest gain in mean score detected at `power` once this plan is played; at most 1. */
  minDetectableEffect: number;
}

/** Games and wins of one deck, summed over nights. */
export interface ArmCounts {
  key: string;
  games: number;
  wins: number;
  /** Nights the counts come from (accumulate adds them; 1 when absent). */
  nights?: number;
  /** Per opponent deck: games and wins against it. */
  opponents?: Record<string, SeatRecord>;
  /**
   * Placement score (T-121b): games whose finishing place is known (at most `games`), the sum of their
   * `placementScore`s and the sum of the squared scores. All additive, so nights add up; absent in files
   * written before T-121b, which are then judged on wins only. A game killed by the runner's wall clock (no
   * result block, so no places) counts in `games` as a game nobody won but not in `placeGames`.
   */
  placeGames?: number;
  placeSum?: number;
  placeSumSq?: number;
}

export interface JudgeInput {
  baseline: ArmCounts;
  variants: readonly ArmCounts[];
  /** Family-wise level for the verdicts. Default 0.05. */
  alpha?: number;
  /**
   * Games both arms need before a verdict: pass the design's `requiredGamesPerArm`. Until baseline and
   * variant both have this many, the verdict stays inconclusive (judging every night before the planned
   * sample is reached would inflate false positives). Default MIN_JUDGE_GAMES (30).
   */
  minGames?: number;
}

export type Verdict = "better" | "worse" | "inconclusive";

/** Mean placement score of one arm (T-121b). */
export interface ScoreSummary {
  /** Games with a known place. */
  games: number;
  mean: number;
  /** Sample standard deviation of one game's score (0 with fewer than 2 games). */
  sd: number;
}

/** The placement-score test of one variant against the baseline (T-121b). */
export interface ScoreJudgement extends ScoreSummary {
  /** Variant mean score minus baseline mean score. */
  diff: number;
  /** Welch interval of the difference at z = normalQuantile(1 - alpha) (one-sided bounds, like diffInterval). */
  diffInterval: { lo: number; hi: number };
  /** Welch z statistic (positive: the variant places better). */
  z: number;
  /** One-sided p-value for "the variant places better". */
  p: number;
  /** `p` after Holm correction over every test of the judgement (win and score tests of every variant). */
  adjustedP: number;
  /** One-sided p-value for "the variant places worse", Holm-adjusted the same way. */
  adjustedPWorse: number;
}

export interface VariantJudgement {
  key: string;
  games: number;
  wins: number;
  nights: number;
  winRate: WinRate;
  /** Variant win rate minus baseline win rate. */
  diff: number;
  /**
   * Newcombe (hybrid Wilson) interval of the difference at z = normalQuantile(1 - alpha), so each end is a
   * one-sided bound matched to the per-variant test (a 90% two-sided interval at alpha 0.05). Not
   * Holm-adjusted: with several variants a verdict can stay inconclusive while lo > 0.
   */
  diffInterval: { lo: number; hi: number };
  /** Pooled two-proportion z statistic (positive: variant wins more). */
  z: number;
  /** One-sided p-value for "the variant is better". */
  p: number;
  /** `p` after Holm correction across the variants. */
  adjustedP: number;
  /** One-sided p-value for "the variant is worse", Holm-adjusted across the variants. */
  adjustedPWorse: number;
  /**
   * The placement-score test, when both arms have placements (T-121b). Then the Holm family holds every win
   * test and every score test, so `adjustedP` above is adjusted over that larger family too.
   */
  score?: ScoreJudgement;
  /** Both arms have at least `minGames` games; until then the verdict is inconclusive. */
  complete: boolean;
  /**
   * better: complete, and the win test (adjusted p < alpha and diffInterval.lo > 0) or the score test
   * (score.adjustedP < alpha and score.diffInterval.lo > 0) passes, and neither "worse" test does. worse: the
   * mirror. Otherwise (also when the two tests point opposite ways) inconclusive.
   */
  verdict: Verdict;
}

export interface Judgement {
  baseline: {
    key: string;
    games: number;
    wins: number;
    nights: number;
    winRate: WinRate;
    /** Mean placement score, when the baseline has placements (T-121b). */
    score?: ScoreSummary;
  };
  variants: VariantJudgement[];
  alpha: number;
  /** Games per arm required for a verdict (the `minGames` input or its default). */
  minGames: number;
}
