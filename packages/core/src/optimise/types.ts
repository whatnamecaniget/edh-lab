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
}

export interface ExperimentArm {
  key: string;
  role: "baseline" | "variant";
  games: number;
}

export interface ExperimentDesign {
  arms: ExperimentArm[];
  /** Games for every arm (same opponents and seats for each); a multiple of `seats`. */
  gamesPerArm: number;
  totalGames: number;
  /** Games per arm needed to detect `minEffect` at `power`, rounded up to a multiple of `seats`. */
  requiredGamesPerArm: number;
  /** Smallest gain in win rate this design detects at `power` (1 - baseRate when it has no games). */
  minDetectableEffect: number;
  /** Nights at this budget for every arm to reach `requiredGamesPerArm` (Infinity with no games). */
  nightsNeeded: number;
  /** Per-comparison level used for the design (Bonferroni, the first step of Holm). */
  alphaPerTest: number;
  baseRate: number;
  minEffect: number;
  power: number;
  alpha: number;
  seats: number;
  /** Plain sentence when the budget cannot detect `minEffect`; absent when it can. */
  warning?: string;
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
}

export interface JudgeInput {
  baseline: ArmCounts;
  variants: readonly ArmCounts[];
  /** Family-wise level for the verdicts. Default 0.05. */
  alpha?: number;
}

export type Verdict = "better" | "worse" | "inconclusive";

export interface VariantJudgement {
  key: string;
  games: number;
  wins: number;
  nights: number;
  winRate: WinRate;
  /** Variant win rate minus baseline win rate. */
  diff: number;
  /** 95% Newcombe (hybrid Wilson) interval of the difference. */
  diffInterval: { lo: number; hi: number };
  /** Pooled two-proportion z statistic (positive: variant wins more). */
  z: number;
  /** One-sided p-value for "the variant is better". */
  p: number;
  /** `p` after Holm correction across the variants. */
  adjustedP: number;
  /** One-sided p-value for "the variant is worse", Holm-adjusted across the variants. */
  adjustedPWorse: number;
  /** better: adjusted p < alpha. worse: adjusted p for worse < alpha. Otherwise inconclusive. */
  verdict: Verdict;
}

export interface Judgement {
  baseline: { key: string; games: number; wins: number; nights: number; winRate: WinRate };
  variants: VariantJudgement[];
  alpha: number;
}
