/**
 * Input and output shapes of the commander ranker (F4). Inputs mirror the files on the `data` branch
 * (see packages/data/README.md) so the app can pass the parsed JSON straight in:
 * `edhrec.json.gz` (EdhrecInput), `combos.json.gz` (ComboInput[]), `roles.json` (RolesInput).
 */
import type { ColourString } from "../card.ts";

/** One owned card. The collection importer's `MatchedEntry` fits; several entries per oid are summed. */
export interface OwnedCard {
  /** Scryfall oracle_id */
  oid: string;
  qty: number;
}

/** `[oracle_id, inclusion %, synergy]`, as in `edhrec.json.gz`. Inclusion is 0..100, synergy roughly -1..1. */
export type EdhrecCardEntry = readonly [oid: string, inclusion: number, synergy: number];

/** One commander page in `edhrec.json.gz`. */
export interface EdhrecCommanderInput {
  /** EDHREC popularity rank, 1 = most played. */
  n?: number;
  deckCount: number;
  themes: readonly string[];
  /** By inclusion, descending. */
  cards: readonly EdhrecCardEntry[];
}

/** `edhrec.json.gz`: commander oracle_id (or partner-pair key, see pair.ts) -> page. Only these are ranked. */
export interface EdhrecInput {
  commanders: Readonly<Record<string, EdhrecCommanderInput>>;
}

/** One commander (or pair) in `edhrec-expensive.json.gz`: what the most expensive decks play. */
export interface EdhrecExpensiveCommanderInput {
  /** Decks in EDHREC's "Expensive" view, about a tenth of the commander's decks. */
  deckCount: number;
  /** Inclusion is the percent of those expensive decks. By inclusion, descending. */
  cards: readonly EdhrecCardEntry[];
}

/** `edhrec-expensive.json.gz`, keyed like `edhrec.json.gz`. Loaded only when needed; a key may be missing. */
export interface EdhrecExpensiveInput {
  commanders: Readonly<Record<string, EdhrecExpensiveCommanderInput>>;
}

/** Reads the parsed file; a missing (older data) or unreadable one gives no commanders. */
export function parseEdhrecExpensive(value: unknown): EdhrecExpensiveInput {
  const commanders = (value as { commanders?: unknown } | null | undefined)?.commanders;
  if (typeof commanders !== "object" || commanders === null || Array.isArray(commanders))
    return { commanders: {} };
  return value as EdhrecExpensiveInput;
}

/** One piece of a Commander Spellbook combo. */
export interface ComboPieceInput {
  name: string;
  oracleId?: string;
  /** The combo needs this card to be your commander. */
  commander?: boolean;
  /** Copies needed, when more than one (Commander is singleton, CR 903.5b). */
  qty?: number;
}

/** An extra piece Spellbook describes by a template ("Persist Creature"): any card that fits. */
export interface ComboRequirementInput {
  name: string;
  /** Copies needed; 1 if absent. */
  qty?: number;
  /** The template must be your commander. */
  commander?: boolean;
}

/** One Commander Spellbook variant from `combos.json.gz`. */
export interface ComboInput {
  id: string;
  cards: readonly ComboPieceInput[];
  /** Extra pieces beyond the named cards (older data has none). */
  requires?: readonly ComboRequirementInput[];
  produces: readonly string[];
  /** WUBRG order, "" = colourless. */
  identity: ColourString;
  popularity?: number;
}

/** `roles.json`: Scryfall Tagger tag -> oracle_ids. */
export type RolesInput = Readonly<Record<string, readonly string[]>>;

/** EUR price per oracle_id; overrides `CompactCard.eur`. A `null` value means "no price known". */
export type PriceInput = ReadonlyMap<string, number | null>;

/** Relative weights of the five components; they are normalised to sum to 1. */
export interface RankWeights {
  staples: number;
  synergy: number;
  combos: number;
  cost: number;
  viability: number;
}

export interface RankOptions {
  weights?: Partial<RankWeights>;
  /** Missing cards below this EDHREC inclusion % are never priced for the cost component. Default 10. */
  minPricedInclusion?: number;
  /** @deprecated Old name of `minPricedInclusion`; used only when that is not set. */
  highInclusion?: number;
  /** How many of the most-included missing cards are priced for the cost component. Default 30. */
  missingToPrice?: number;
  /** Staples share at which cost and viability count fully (they scale with staples below it). Default 0.25. */
  stapleGate?: number;
  /** Owned nonland playables (besides the commander) a deck needs to be viable. Default 60. */
  minNonlandPlayables?: number;
  /** Owned cards per role a deck wants, by Tagger tag. Tags absent from `roles` are ignored. */
  roleTargets?: Readonly<Record<string, number>>;
  /** EUR at which the cost component falls to 0.5. Default 50. */
  costScaleEur?: number;
  /**
   * The cost score counts each missing card at no more than this many EUR, so one luxury card most decks
   * skip cannot decide a ranking (the commander's own price is never capped). `buyEur` still reports the
   * real total. Default 20; `Infinity` turns the cap off.
   */
  maxCardEur?: number;
  /** Owned nonland cards of a colour at which that colour counts as fully covered. Default 12. */
  minColourCards?: number;
  /** Score multiplier when some identity colour has no owned card (coverage 0); 1 turns coverage off. Default 0.1. */
  coverageFloor?: number;
  /** Most missing pieces a combo may have and still be listed (0..2). Default 2. */
  maxMissingComboPieces?: number;
  /** Combo raw score at which the combo component reaches 1 - 1/e (~0.63). Default 3. */
  comboSaturation?: number;
  /** Only this many of the best complete combos (by weight) add to the raw combo score; near misses are capped separately. At least 1; smaller or invalid values use the default 5. */
  comboTopN?: number;
  /** Also rank partner pairs that have a pair page (CR 702.124). Default false: the UI cannot show them yet. */
  includePairs?: boolean;
  /** Rank only commanders you own. Default false. */
  ownedCommandersOnly?: boolean;
  /** Drop commanders that are not viable. Default false. */
  viableOnly?: boolean;
  /** Return at most this many commanders. Default: all. */
  limit?: number;
  /** Longest card/combo list in each breakdown (totals always cover everything). Default 20. */
  maxListed?: number;
}

/** A card that adds to a score; `contribution` is its share of that component (the shares sum to the score). */
export interface ContributingCard {
  oid: string;
  name: string;
  inclusion: number;
  synergy: number;
  contribution: number;
}

/** A card from the commander's EDHREC list that you do not own. */
export interface MissingCard {
  oid: string;
  name: string;
  inclusion: number;
  synergy: number;
  /** null when no price is known */
  eur: number | null;
}

export interface ComboMissingPiece {
  oid: string;
  name: string;
  eur: number | null;
}

/**
 * Something the named pieces do not cover. A template is any card that fits ("Persist Creature"), not checked
 * against the collection; copies means the combo needs more than one of a card, which a singleton deck allows
 * only for cards that say so (CR 903.5b).
 */
export type ComboExtra =
  | { kind: "template"; name: string; qty: number; commander: boolean }
  | { kind: "copies"; name: string; qty: number };

export interface ComboMatch {
  id: string;
  /** Piece names, in Spellbook order. */
  pieces: string[];
  produces: string[];
  popularity?: number;
  /** The commander is one of the pieces (for the score it is always available, owned or not). */
  usesCommander: boolean;
  /** Pieces you own, in Spellbook order (the commander only when you own it). */
  have: string[];
  /** Pieces you would need to buy, the commander excluded (see commanderToBuy). */
  missing: ComboMissingPiece[];
  /** The commander, when it is a piece of this combo and you do not own it. */
  commanderToBuy: ComboMissingPiece[];
  /** Template requirements and extra copies; shown with the combo, never treated as owned. */
  extras: ComboExtra[];
  /** You can play it now: every piece owned (the commander too), no extras. Only this earns "Ready to play". */
  ready: boolean;
  /** EUR to buy the missing pieces (not the commander); null if any missing piece has no price. 0 when complete. */
  missingEur: number | null;
  /** This combo's weight; complete combos: the comboTopN largest weights sum into the raw combo score; near-misses are capped below 1 (see rank.ts). */
  weight: number;
  /** Spellbook variants with the same pieces, merged into this one. */
  variants: number;
}

export interface RoleCount {
  role: string;
  owned: number;
  target: number;
}

/** Owned cards in one colour of the commander's identity. */
export interface ColourCoverage {
  /** "W", "U", "B", "R" or "G". */
  colour: string;
  /** Owned nonland cards inside the identity whose colour identity contains this colour (not the commander, not basics). */
  owned: number;
  /** min(1, owned / minColourCards). */
  score: number;
}

export interface CommanderBreakdown {
  /** Owned EDHREC cards, inclusion-weighted (0..1). */
  staples: {
    score: number;
    /** Owned cards from the EDHREC list (after filtering). */
    owned: number;
    /** Cards in the EDHREC list that count (legal, in identity, not basic lands). */
    listed: number;
    cards: ContributingCard[];
  };
  /** Owned positive-synergy cards, weighted by synergy x inclusion (0..1). */
  synergy: { score: number; owned: number; cards: ContributingCard[] };
  /** Complete combos and near misses (≤ maxMissingComboPieces missing). */
  combos: {
    score: number;
    /** Top complete-combo weights plus the capped near-miss term (see rank.ts). */
    raw: number;
    /** Pieces all available, the commander counted as available (what the score uses). */
    completeCount: number;
    /** Complete combos that are also `ready`: commander owned, no extra requirement, one copy each. */
    readyCount: number;
    nearCount: number;
    complete: ComboMatch[];
    near: ComboMatch[];
  };
  /** What you would buy: the most-included missing cards, plus the commander if not owned. */
  cost: {
    /** costScaleEur / (costScaleEur + scoredEur). */
    score: number;
    /** missingStaplesEur + the commander's price when not owned + estimatedEur: the real money. */
    buyEur: number;
    /** What the score counts: buyEur with each missing card (known or estimated) capped at maxCardEur; the commander uncapped. */
    scoredEur: number;
    /** Missing cards whose price (known or estimated) is above maxCardEur. */
    cappedCount: number;
    maxCardEur: number;
    /** Known prices of the priced missing cards. */
    missingStaplesEur: number;
    /** Missing cards priced (at most missingToPrice). */
    missingCount: number;
    /** missingToPrice: the most missing cards priced. */
    maxPriced: number;
    /** minPricedInclusion: missing cards below this EDHREC inclusion % are not priced. */
    minInclusion: number;
    /** Priced cards (and the commander) with no known price. */
    unpricedCount: number;
    /** unpricedCount x the median known price of the priced cards. */
    estimatedEur: number;
    cards: MissingCard[];
  };
  /** Enough owned playables in colour identity to build the deck. */
  viability: {
    score: number;
    viable: boolean;
    nonlandPlayables: number;
    landPlayables: number;
    minNonlandPlayables: number;
    roles: RoleCount[];
  };
  /** min(1, staples / stapleGate): how much cost and viability count. */
  gate: number;
  /**
   * Owned cards in each colour of the identity (combined identity for a pair, CR 702.124c). The weakest colour
   * decides: a WUR commander for a white-only collection has coverage 0.
   */
  coverage: {
    /** min over the identity colours of their score; 1 for a colourless commander. */
    score: number;
    /** coverageFloor + (1 − coverageFloor) · score; the whole score is multiplied by it. */
    factor: number;
    minColourCards: number;
    /** One entry per identity colour, WUBRG order. */
    colours: ColourCoverage[];
    /** Identity colours with no owned card, WUBRG order ("" if none): "you own no red cards". */
    uncovered: ColourString;
  };
}

export interface RankedCommander {
  /** 1-based position. */
  rank: number;
  /** Oracle id, or the pair key (see pair.ts) for a partner pair. */
  oid: string;
  /** "A + B" for a partner pair. */
  name: string;
  /** Set for a partner pair (CR 702.124): its two commanders, in pair-key order. */
  pair?: { oid: string; name: string }[];
  colourIdentity: ColourString;
  /** 0..100 */
  score: number;
  /** Each component 0..1 (same keys as the weights). */
  components: RankWeights;
  commander: { owned: boolean; eur: number | null };
  edhrec: { popularityRank?: number; deckCount: number; themes: string[] };
  breakdown: CommanderBreakdown;
}
