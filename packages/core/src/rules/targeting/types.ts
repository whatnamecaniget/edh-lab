/**
 * Targeting types (CR 115). Everything here is plain JSON: specs are stored with the game and sent over
 * the relay. Input views (TargetObject, TargetPlayer, TargetContext) are small readonly structural types so
 * the engine can adapt its own table state to them without this module importing it.
 */
import type { ColourString } from "../../card.ts";

/** Zones an object can be targeted in (CR 400.1). Permanents are on the battlefield; spells and abilities on the stack. */
export type Zone = "battlefield" | "stack" | "graveyard" | "hand" | "library" | "exile" | "command";

/** Zones a "target ... card" can be in. */
export type CardZone = "graveyard" | "hand" | "library" | "exile" | "command";

/**
 * Who a player reference means, seen from the controller of the spell or ability ("you").
 * - any: any player; you: the controller; notYou: anyone but the controller ("you don't control");
 * - opponent: an opponent of the controller (CR 102.2/102.3: in free-for-all Commander every other player);
 * - defending: the defending player of the current combat (context.defendingPlayer);
 * - contextPlayer: "that player" from a trigger (context.contextPlayer);
 * - spec: the player chosen for another target of the same ability ("target creature that player controls"
 *   after "target opponent", or "target player's graveyard").
 */
export type PlayerRef =
  | { readonly rel: "any" }
  | { readonly rel: "you" }
  | { readonly rel: "notYou" }
  | { readonly rel: "opponent" }
  | { readonly rel: "defending" }
  | { readonly rel: "contextPlayer" }
  | { readonly rel: "spec"; readonly spec: string }
  /** "for each opponent, ... target ... that player controls": filled per player by expandPerPlayer. */
  | { readonly rel: "perPlayer" }
  /** One specific player (after expandPerPlayer). */
  | { readonly rel: "player"; readonly id: string };

/** A numeric comparison; "X" is read from context.x. */
export interface NumberFilter {
  readonly op: ">=" | "<=" | "=" | "<" | ">";
  readonly value: number | "X";
}

export interface ColourFilter {
  /** At least one of these colours ("target red or green creature"). */
  readonly anyOf?: ColourString;
  /** None of these colours ("target nonblack creature"). */
  readonly noneOf?: ColourString;
  /** true: colourless; false: one or more colours ("that's one or more colors"). */
  readonly colourless?: boolean;
  readonly multicoloured?: boolean;
  readonly monocoloured?: boolean;
}

/**
 * Characteristics and state an object must have. All fields are and-ed. Type words inside one option are
 * all required ("artifact creature"); alternatives ("artifact or creature") are separate TargetOptions.
 */
export interface ObjectFilter {
  readonly types?: readonly string[];
  readonly notTypes?: readonly string[];
  readonly subtypes?: readonly string[];
  readonly notSubtypes?: readonly string[];
  readonly supertypes?: readonly string[];
  readonly notSupertypes?: readonly string[];
  readonly colours?: ColourFilter;
  readonly power?: NumberFilter;
  readonly toughness?: NumberFilter;
  readonly manaValue?: NumberFilter;
  /** Keyword abilities it must have, lower case ("flying"). */
  readonly keywords?: readonly string[];
  /** Keyword abilities it must not have ("without flying"). */
  readonly notKeywords?: readonly string[];
  readonly tapped?: boolean;
  /** true: attacking anyone; "you": attacking the controller of the source (not a planeswalker or battle). */
  readonly attacking?: true | "you";
  readonly blocking?: boolean;
  readonly attackingOrBlocking?: true;
  /** Attacking and not blocked (CR 509.1h). */
  readonly unblocked?: true;
  readonly faceDown?: boolean;
  readonly token?: boolean;
  readonly commander?: boolean;
  /** A spell or ability with exactly one target ("with a single target"). */
  readonly singleTarget?: true;
  readonly dealtDamageThisTurn?: true;
  readonly enteredThisTurn?: true;
  /** Historic: artifact, legendary or Saga (CR 700.6). */
  readonly historic?: true;
  /** Has a counter on it; "any" or a counter kind such as "+1/+1". */
  readonly counter?: string;
  /** Has the subtype in context.chosenType ("of the chosen type"). */
  readonly chosenType?: true;
  /** Has the colour in context.chosenColour ("of the chosen color"). */
  readonly chosenColour?: true;
  readonly controller?: PlayerRef;
  /** Owner; for cards in a graveyard, hand, library or exile this is "whose graveyard". */
  readonly owner?: PlayerRef;
}

/** One alternative of a target ("artifact or enchantment" is two options). */
export type TargetOption =
  | { readonly kind: "player"; readonly who: PlayerRef }
  | { readonly kind: "permanent"; readonly filter: ObjectFilter }
  | { readonly kind: "spell"; readonly filter: ObjectFilter }
  | {
      readonly kind: "ability";
      readonly abilityKinds: readonly ("activated" | "triggered")[];
      readonly filter: ObjectFilter;
    }
  | { readonly kind: "card"; readonly zone: CardZone; readonly filter: ObjectFilter };

/** Additional costs that can add or swap targets (CR 601.2c): kicker (702.33), bargain, gift. */
export type AdditionalCost = "kicked" | "bargained" | "gift";

/** What was paid while casting: number of kicks, bargain, gift promised. */
export interface PaidCosts {
  readonly kicked?: number;
  readonly bargained?: boolean;
  readonly gift?: boolean;
}

/** One instance of the word "target" (CR 115.1, 601.2c). */
export interface TargetSpec {
  /** Unique within its ability ("t0", "t1", ...). */
  readonly id: string;
  /** The phrase as printed, e.g. "target creature an opponent controls". */
  readonly text: string;
  /** Fewest targets to choose: 0 for "up to" / "any number of". */
  readonly min: number;
  /** Most targets; null when unbounded ("any number of") or variable (see variable). */
  readonly max: number | null;
  /**
   * "X target creatures": exactly X (context.x); "up to X target creatures": zero to X; "another target for
   * each time this spell was kicked": one per kick (context.kicked, CR 702.33c/d).
   */
  readonly variable?: "X" | "upToX" | "kicks";
  /**
   * "for each opponent/player, ... target ... that player controls": one copy of this target per such player
   * (expandPerPlayer), each with the controller fixed to that player.
   */
  readonly perPlayer?: "opponent" | "player";
  /**
   * The target exists only if an additional cost was (paid: true) or was not (paid: false) paid: "If this
   * spell was kicked, ... target ..." and the target it replaces "instead" (CR 601.2c).
   */
  readonly condition?: { readonly cost: AdditionalCost; readonly paid: boolean };
  /** Any one option makes a candidate acceptable. */
  readonly options: readonly TargetOption[];
  /** "another target creature" on a permanent's ability: not the source object itself. */
  readonly excludeSource?: boolean;
  /** Chosen objects/players must differ from those chosen for these specs ("other target", "another target"). */
  readonly distinctFrom?: readonly string[];
  /** "controlled by different players": no two chosen objects share a controller. */
  readonly differentControllers?: boolean;
  /** "from a single graveyard": every chosen card has the same owner. */
  readonly sameOwner?: boolean;
  /** Damage or counters divided among the targets as you choose (CR 601.2d). */
  readonly divided?: boolean;
  /** Spell is an Aura: target comes from its enchant ability (CR 303.4a). */
  readonly fromEnchant?: boolean;
  /** Targets belong to a reflexive trigger ("When you do, ...", CR 603.12), chosen when it triggers. */
  readonly reflexive?: boolean;
}

export interface UnparsedTarget {
  /** The text around the word "target" that was not understood. */
  readonly phrase: string;
  readonly reason: string;
  /** Normalised template for coverage reports (numbers as N, names as ~). */
  readonly template: string;
}

export interface ParsedMode {
  readonly index: number;
  readonly text: string;
  /** Spree mode cost (CR 702.172), e.g. "{1}". */
  readonly cost?: string;
  readonly targets: readonly TargetSpec[];
  readonly unparsed: readonly UnparsedTarget[];
}

export interface ModeChoice {
  readonly min: number;
  readonly max: number;
  /** "You may choose the same mode more than once." (CR 700.2d) */
  readonly repeatable?: boolean;
  /** "If you control a commander as you cast this spell, you may choose both instead." */
  readonly conditionalMax?: number;
  readonly spree?: boolean;
  readonly modes: readonly ParsedMode[];
}

export type AbilityKind =
  | "spell"
  | "activated"
  | "triggered"
  | "static"
  | "keyword"
  /** An ability in quotes that the card grants to another object or a token. */
  | "granted";

export interface ParsedAbility {
  readonly index: number;
  readonly kind: AbilityKind;
  readonly text: string;
  /** Activated abilities: the cost before the colon (CR 602.1a). */
  readonly cost?: string;
  /** Targets not tied to a mode. */
  readonly targets: readonly TargetSpec[];
  readonly modes?: ModeChoice;
  /** Target phrases that could not be parsed: the engine offers "resolve manually" for this ability. */
  readonly unparsed: readonly UnparsedTarget[];
  /** Players/objects affected without targeting ("each opponent", CR 115.10a). */
  readonly affects: readonly string[];
  /** The card has overload: cast overloaded, "target" reads "each" and the spell has no targets (CR 702.96b). */
  readonly overload?: boolean;
}

/** none: no targets at all; parsed: every target understood; unparsed: at least one target phrase was not. */
export type ParseStatus = "none" | "parsed" | "unparsed";

export interface ParsedTargets {
  readonly abilities: readonly ParsedAbility[];
  readonly status: ParseStatus;
}

export interface ParsedFaceTargets extends ParsedTargets {
  readonly face: string;
}

export interface ParsedCardTargets {
  readonly name: string;
  readonly faces: readonly ParsedFaceTargets[];
  readonly status: ParseStatus;
}

// ---------------------------------------------------------------------------------------------------------
// Inputs: views of the game the engine adapts its state to.

/** Where an attacking creature is attacking (CR 506.2, 508.1b): a player, a planeswalker or a battle. */
export interface AttackInfo {
  readonly defenderKind: "player" | "planeswalker" | "battle";
  /** Player id, or the planeswalker/battle's object id. */
  readonly defender: string;
  /** The defending player (the planeswalker's controller or battle's protector for those). */
  readonly defendingPlayer: string;
}

/** An object as seen for targeting: a permanent, a spell or ability on the stack, or a card in a zone. */
export interface TargetObject {
  readonly id: string;
  /** Zone-change counter: a different value means a new object (CR 400.7). */
  readonly zcc?: number;
  readonly zone: Zone;
  readonly owner: string;
  /** Controller on the battlefield or stack; the owner elsewhere. */
  readonly controller: string;
  readonly name: string;
  readonly types: readonly string[];
  readonly subtypes: readonly string[];
  readonly supertypes: readonly string[];
  readonly colours: ColourString;
  readonly manaValue: number;
  readonly power?: number;
  readonly toughness?: number;
  /**
   * Ability texts it has right now: keyword lines ("Flying, hexproof", "Ward {2}", "Protection from red",
   * "Hexproof from black") and lines such as "This creature can't be the target of ...". Lines that grant
   * abilities to other objects are ignored.
   */
  readonly abilities?: readonly string[];
  /** For objects on the stack. */
  readonly stackKind?: "spell" | "activated" | "triggered";
  readonly tapped?: boolean;
  readonly attacking?: AttackInfo;
  readonly blocking?: boolean;
  /** Attacking creature that has been blocked (CR 509.1h). */
  readonly blocked?: boolean;
  readonly token?: boolean;
  readonly faceDown?: boolean;
  readonly phasedOut?: boolean;
  /** Spells and abilities on the stack: how many targets they have. */
  readonly targetCount?: number;
  readonly dealtDamageThisTurn?: boolean;
  readonly enteredThisTurn?: boolean;
  readonly isCommander?: boolean;
  readonly counters?: Readonly<Record<string, number>>;
}

export interface TargetPlayer {
  readonly id: string;
  /** "You have hexproof", "Protection from everything" (Teferi's Protection), "Shroud". */
  readonly abilities?: readonly string[];
  /** Left the game (lost, conceded): no longer a player for targeting (CR 800.4a). */
  readonly left?: boolean;
  /** Team id for team variants; absent in free-for-all, where every other player is an opponent. */
  readonly team?: string;
}

export interface GameView {
  readonly players: readonly TargetPlayer[];
  readonly objects: readonly TargetObject[];
}

/** The spell, or the source of the ability, that is targeting. */
export interface TargetSource {
  /** The source object: the spell itself, or the permanent/card the ability comes from. */
  readonly id: string;
  readonly controller: string;
  /** "spell" for a spell; otherwise the kind of ability. */
  readonly kind: "spell" | "activated" | "triggered";
  /** The ability's own id on the stack, when it is an ability (CR 115.5: it can't target itself). */
  readonly stackId?: string;
  readonly name?: string;
  readonly colours: ColourString;
  readonly types: readonly string[];
  readonly subtypes?: readonly string[];
  readonly supertypes?: readonly string[];
  /** For "protection from mana value 3 or greater". */
  readonly manaValue?: number;
}

export type TargetRef =
  | { readonly kind: "player"; readonly id: string }
  | { readonly kind: "object"; readonly id: string; readonly zcc?: number };

export interface TargetContext {
  readonly source: TargetSource;
  /** Player list for opponent relationships; taken from the GameView when legalTargets is used. */
  readonly players?: readonly TargetPlayer[];
  readonly defendingPlayer?: string;
  /** "that player" of a trigger. */
  readonly contextPlayer?: string;
  readonly chosenType?: string;
  /** A colour letter (W, U, B, R, G). */
  readonly chosenColour?: string;
  readonly x?: number;
  /** Times the spell was kicked (multikicker targets, CR 702.33d). */
  readonly kicked?: number;
  /** Targets already chosen for this spell or ability, by spec id. */
  readonly chosen?: Readonly<Record<string, readonly TargetRef[]>>;
  /** The game, when known: lets "controlled by different players" compare against earlier choices. */
  readonly view?: GameView;
}

export type TargetCandidate =
  | { readonly kind: "player"; readonly player: TargetPlayer }
  | { readonly kind: "object"; readonly object: TargetObject };

export type IllegalReason =
  | "kind"
  | "zone"
  | "filter"
  | "hexproof"
  | "shroud"
  | "protection"
  | "restriction"
  | "phased-out"
  | "self"
  | "source"
  | "duplicate"
  | "left-game"
  | "missing"
  | "new-object"
  /** An ability (protection, hexproof from, "can't be the target") was not understood: resolve manually. */
  | "unparsed";

export type TargetCheck =
  | { readonly legal: true }
  | { readonly legal: false; readonly reason: IllegalReason; readonly rule: string; readonly detail: string };
