/**
 * Input and output shapes of the deck builder (F5). Inputs reuse the ranker's shapes (rank/types.ts), which
 * mirror the `data` branch files: `edhrec.json.gz` (EdhrecInput), `roles.json` (RolesInput).
 */
import type { ColourString, CompactCard } from "../card.ts";
import type { Colour } from "../colour.ts";
import type { DeckValidation } from "../deck.ts";
import type { ComboInput, EdhrecExpensiveInput, PriceInput } from "../rank/types.ts";

/** Deck roles the builder fills. Each maps to one or more Scryfall Tagger tags (see DEFAULT_ROLE_TAGS). */
export type BuildRole = "ramp" | "draw" | "removal" | "wipe" | "tutor" | "protection" | "wincon";

/** How many cards of a role the deck wants: at least `min`, never more than `max` from the builder. */
export interface RoleTarget {
  min: number;
  max: number;
}

export interface BuildTargets {
  /** Land cards in the deck (basics included). Default 37. */
  lands?: number;
  /** Per role; roles left out keep their defaults. */
  roles?: Partial<Record<BuildRole, Partial<RoleTarget>>>;
  /**
   * Share of nonland cards per mana value: index 0..6 = MV 0..6, index 7 = MV 7 or more. Normalised to sum
   * to 1. A soft target: cards in a bucket that is already full score lower.
   */
  curve?: readonly number[];
}

/** Targets after defaults are applied. */
export interface ResolvedTargets {
  lands: number;
  roles: Record<BuildRole, RoleTarget>;
  /** Wanted nonland cards per MV bucket (0..6, 7+), rounded up. */
  curve: number[];
}

export interface BuildOptions {
  /** Seed for tie-breaks and `variety`. Same inputs + same seed = same deck. Default 1. */
  seed?: number;
  /** 0..1: seeded random spread on card scores, to get a different deck per seed. Default 0. */
  variety?: number;
  /** EUR to spend on cards you do not own. Default 0 (owned cards and basic lands only). */
  budgetEur?: number;
  /** Most EUR for any one bought card. Default: no limit (the budget still applies). */
  maxCardEur?: number;
  /** Lowest EDHREC inclusion % for a card to be bought outside a role need. Default 10, easing to 5 with the budget. */
  minBuyInclusion?: number;
  /** EUR per oracle_id; overrides `CompactCard.eur`. */
  prices?: PriceInput;
  /** Oracle ids never to pick. */
  exclude?: readonly string[];
  /** Tagger tags per role; roles left out keep DEFAULT_ROLE_TAGS. */
  roleTags?: Partial<Record<BuildRole, readonly string[]>>;
  /** Commander Spellbook combos (`combos.json.gz`): cards that complete one with the commander come first. */
  combos?: readonly ComboInput[];
  /** Spend what the foundation leaves on upgrades (stage 2). Default true; false builds the foundation only. */
  upgrades?: boolean;
  /**
   * EDHREC's expensive view (`edhrec-expensive.json.gz`, T-154): in the upgrade stage, cards the most
   * expensive decks of the commander play count more, as far as the budget eases the limits, up to its 500 EUR
   * level (expensiveWeightFor, T-157).
   */
  expensive?: EdhrecExpensiveInput;
  /**
   * Commander bracket the deck is built for (1-5, pod/bracket.ts BRACKET_LIMITS; T-173): Game Changers, fast mana
   * Game Changers and extra-turn cards stay under its caps, two-card combos and mass land denial come in only
   * where it allows them, in both stages. Default 3.
   */
  bracket?: 1 | 2 | 3 | 4 | 5;
}

/** Why a card is in the deck. "combo": completes a combo with the commander; "upgrade": bought in stage 2. */
export type PickWhy =
  | "role"
  | "staple"
  | "synergy"
  | "filler"
  | "land"
  | "basic"
  | "manual"
  | "combo"
  | "upgrade";

/** A swap the builder made with the budget the foundation left (stage 2). */
export interface DeckUpgrade {
  card: CompactCard;
  /** The card it replaced (one copy, for a basic land). */
  replaces: CompactCard;
  /** EUR for one copy. */
  eur: number;
  /** Quality the swap added (see upgrade/swaps.ts). */
  gain: number;
  /** Short sentences for the UI. */
  reasons: string[];
}

/** Where the card comes from: your collection, a buy, or a basic land (free, any number). */
export type PickSource = "owned" | "buy" | "basic";

export interface BuildPick {
  card: CompactCard;
  /** 1, except basic lands. */
  qty: number;
  source: PickSource;
  why: PickWhy;
  /** One short sentence for the UI. */
  reason: string;
  /** Roles the card fills (from Tagger tags). */
  roles: BuildRole[];
  /** EDHREC inclusion % for the commander(s); undefined when the card is not on the list. */
  inclusion?: number;
  synergy?: number;
  /** EUR per copy; null when unknown. */
  eur: number | null;
  land: boolean;
}

export interface RoleReport {
  role: BuildRole;
  min: number;
  max: number;
  /** Nonland cards in the role; only these count toward min and max. */
  count: number;
  /** Lands that also fill the role, shown beside the count. */
  lands: number;
  /** "no-data": none of the role's tags are in the roles input, so the role is not counted. */
  status: "ok" | "short" | "over" | "no-data";
}

/**
 * role: a role below its minimum; nonland: too few playable nonland cards (basics filled in);
 * lands: too few lands; size: the deck could not reach 100 cards at all.
 */
export type ShortfallKind = "role" | "nonland" | "lands" | "size";

/**
 * Why the builder fell short (T-173): the budget ran out, the bracket kept cards out, the collection (and the
 * page) had no more, or an upgrade swapped a card out. Set by buildDeck; edits leave it out.
 */
export type ShortfallCause = "budget" | "bracket" | "collection" | "upgrade";

/** Something the builder could not do; the deck is still as legal as the inputs allow. */
export interface Shortfall {
  kind: ShortfallKind;
  cause?: ShortfallCause;
  role?: BuildRole;
  wanted: number;
  got: number;
  message: string;
}

export interface BuildStats {
  /** Cards in the deck, commanders included. */
  total: number;
  lands: number;
  nonlands: number;
  /** Nonland cards per MV, index 7 = 7 or more. Commanders not included. */
  curve: number[];
  /** Mean MV of the nonland cards (commanders not included); 0 for none. */
  averageMv: number;
  /** Lands that make each colour (a dual counts for both). */
  colourSources: Record<Colour, number>;
  /** Coloured mana symbols in the nonland cards' costs (hybrid split between its colours). */
  pips: Record<Colour, number>;
  /** Nonland cards per role (what the min/max targets apply to). */
  roleCounts: Record<BuildRole, number>;
  /** Lands that also fill a role (Phyrexian Tower = ramp); reported beside the count, not against targets. */
  landRoleCounts: Record<BuildRole, number>;
}

export interface BuiltDeck {
  commanders: CompactCard[];
  colourIdentity: ColourString;
  /** The 99 (or 98 with two commanders): one entry per card; basics carry their count in `qty`. */
  picks: BuildPick[];
  targets: ResolvedTargets;
  seed: number;
  validation: DeckValidation;
  stats: BuildStats;
  roles: RoleReport[];
  shortfalls: Shortfall[];
  buys: { count: number; totalEur: number; unpriced: number };
  /** Swaps bought with what the foundation left of the budget; set by buildDeck, dropped by edits. */
  upgrades?: DeckUpgrade[];
  /** Why the upgrades end where they do, in one sentence; set by buildDeck when it had money left. */
  upgradeStop?: string;
}
