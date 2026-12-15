/**
 * Structural input and output types of the combat rules module (CR 506-511).
 * Everything is plain, readonly, JSON-serialisable data: the engine adapts the table state to these shapes,
 * sends them over the relay and stores them in IndexedDB.
 */
import type { ColourString } from "../../card.ts";

export type CombatPlayerId = string;
export type CombatObjectId = string;

/** Keywords that change how combat works. Lower-case, as written in rules text. */
export const COMBAT_KEYWORDS = [
  "flying",
  "reach",
  "shadow",
  "horsemanship",
  "intimidate",
  "fear",
  "skulk",
  "menace",
  "first strike",
  "double strike",
  "deathtouch",
  "lifelink",
  "trample",
  "infect",
  "wither",
  "indestructible",
  "haste",
  "defender",
  "vigilance",
] as const;
export type CombatKeyword = (typeof COMBAT_KEYWORDS)[number];

/**
 * One protection quality (CR 702.16a). `type` matches a card type or subtype of the source
 * ("Creature", "Artifact", "Dragon"); `player` is "protection from [player]" (sources that player controls).
 */
export type ProtectionQuality =
  | { readonly kind: "colour"; readonly colour: "W" | "U" | "B" | "R" | "G" }
  | { readonly kind: "everything" }
  | { readonly kind: "multicolored" }
  | { readonly kind: "monocolored" }
  | { readonly kind: "type"; readonly type: string }
  | { readonly kind: "player"; readonly player: CombatPlayerId };

/** A creature's characteristics as far as combat cares. Power and toughness already include counters. */
export interface CombatCreature {
  readonly id: CombatObjectId;
  readonly name: string;
  readonly controller: CombatPlayerId;
  /** Owner, if not the controller (stolen or borrowed creatures). Matters when a player leaves the game. */
  readonly owner?: CombatPlayerId;
  readonly power: number;
  readonly toughness: number;
  /** Colours, WUBRG letters; "" for colourless. */
  readonly colours: ColourString;
  /** Card types and subtypes, e.g. ["Artifact", "Creature", "Golem"]. */
  readonly types: readonly string[];
  readonly keywords: readonly CombatKeyword[];
  readonly protection?: readonly ProtectionQuality[];
  /** Landwalk land types, e.g. ["Island"] for islandwalk (CR 702.14). */
  readonly landwalk?: readonly string[];
  /** Damage already marked on it this turn (CR 120.6). */
  readonly damage?: number;
  /** Counters on it, by kind ("+1/+1", "-1/-1", ...). Informational: power and toughness already include them. */
  readonly counters?: Readonly<Record<string, number>>;
  readonly tapped?: boolean;
  /** Not continuously controlled since the controller's most recent turn began (CR 302.6). */
  readonly summoningSick?: boolean;
  /** Deals commander damage (CR 903.10a). */
  readonly isCommander?: boolean;
  /** Stable key for commander damage across zone changes; defaults to `id`. */
  readonly commanderId?: string;
  readonly cantAttack?: boolean;
  readonly cantBlock?: boolean;
  /** "Attacks each combat if able." */
  readonly mustAttack?: boolean;
  /** "Blocks each combat if able." */
  readonly mustBlock?: boolean;
  /** Players who goaded it: it must attack, and attack a player other than them if able. */
  readonly goadedBy?: readonly CombatPlayerId[];
  /** "Can only attack alone" (CR 506.5 defines attacking alone). */
  readonly attacksAlone?: boolean;
  readonly cantBeBlocked?: boolean;
  /** Minimum number of blockers; menace means 2. */
  readonly minBlockers?: number;
  /** "Can't be blocked by more than one creature" = 1. */
  readonly maxBlockers?: number;
  /** "Can't be blocked by creatures with power N or less." */
  readonly cantBeBlockedByPowerAtMost?: number;
  /** "Can't be blocked by Walls" = ["Wall"]: blockers with any of these types or subtypes are not allowed. */
  readonly cantBeBlockedByTypes?: readonly string[];
  /** Extra attackers it may block: a number, or "any" for "can block any number of creatures". */
  readonly blockAdditional?: number | "any";
  /** "All creatures able to block it do so" (Lure). */
  readonly lure?: boolean;
}

export interface CombatPlayer {
  readonly id: CombatPlayerId;
  readonly name?: string;
  readonly life: number;
  readonly poison?: number;
  /** Combat damage taken from each commander so far this game, keyed by commanderId (CR 903.10a). */
  readonly commanderDamage?: Readonly<Record<string, number>>;
  readonly protection?: readonly ProtectionQuality[];
  /**
   * Generic mana the attacker pays per creature attacking this player (Ghostly Prison, Propaganda). Never
   * charged for battles this player protects.
   */
  readonly attackTax?: number;
  /** The tax also applies to creatures attacking this player's planeswalkers (Sphere of Safety wording). */
  readonly attackTaxIncludesPlaneswalkers?: boolean;
  /** Land subtypes this player controls, for landwalk (CR 702.14c). */
  readonly landTypes?: readonly string[];
  /** "Creatures can't attack you." */
  readonly cantBeAttacked?: boolean;
}

export interface CombatPlaneswalker {
  readonly id: CombatObjectId;
  readonly name: string;
  readonly controller: CombatPlayerId;
  readonly owner?: CombatPlayerId;
  readonly loyalty: number;
  readonly protection?: readonly ProtectionQuality[];
}

export interface CombatBattle {
  readonly id: CombatObjectId;
  readonly name: string;
  readonly controller: CombatPlayerId;
  /** The player who protects it; that player is the defending player for creatures attacking it. */
  readonly protector: CombatPlayerId;
  readonly owner?: CombatPlayerId;
  readonly defense: number;
  /** A Siege battle; decides which state-based action rule applies at 0 defense (704.5v / 704.5w). */
  readonly siege?: boolean;
  readonly protection?: readonly ProtectionQuality[];
}

export type AttackTarget =
  | { readonly kind: "player"; readonly player: CombatPlayerId }
  | { readonly kind: "planeswalker"; readonly id: CombatObjectId }
  | { readonly kind: "battle"; readonly id: CombatObjectId };

export interface AttackDeclaration {
  readonly attackerId: CombatObjectId;
  readonly target: AttackTarget;
  /**
   * Optional preference for how the attacker's damage is divided among its blockers (front first).
   * Since the Foundations rules update (Nov 2024) there is no damage assignment order: the attacking player
   * divides damage freely when it is assigned (CR 510.1c). This order only drives the automatic division.
   */
  readonly damageOrder?: readonly CombatObjectId[];
}

export interface BlockDeclaration {
  readonly blockerId: CombatObjectId;
  /** Attackers it blocks; more than one only with blockAdditional. Order = preference for its damage. */
  readonly attackerIds: readonly CombatObjectId[];
}

/** What the attack and block validators look at. */
export interface CombatBoard {
  readonly activePlayer: CombatPlayerId;
  /** Players still in the game. Every other player is an opponent (free-for-all Commander). */
  readonly players: readonly CombatPlayer[];
  readonly creatures: readonly CombatCreature[];
  readonly planeswalkers?: readonly CombatPlaneswalker[];
  readonly battles?: readonly CombatBattle[];
  /** "No more than N creatures can attack each combat" (Silent Arbiter). */
  readonly maxAttackers?: number;
  /** "No more than N creatures can block each combat" (Silent Arbiter). */
  readonly maxBlockers?: number;
}

export interface CombatViolation {
  /** Stable machine code, e.g. "tapped", "summoning-sick", "flying". */
  readonly code: string;
  readonly message: string;
  /** Comprehensive Rules reference, e.g. "702.9b". */
  readonly cr: string;
  readonly objectId?: CombatObjectId;
}

export interface CombatValidation {
  readonly ok: boolean;
  readonly errors: readonly CombatViolation[];
}

export interface AttackValidation extends CombatValidation {
  /** Each player being attacked (directly, via a planeswalker or via a battle they protect). */
  readonly defendingPlayers: readonly CombatPlayerId[];
  /** Attackers that become tapped (no vigilance), CR 508.1f. */
  readonly tapped: readonly CombatObjectId[];
  /** Generic mana owed to attack, per taxing player (attack taxes), CR 508.1h. */
  readonly attackTax: Readonly<Record<CombatPlayerId, number>>;
  readonly totalAttackTax: number;
}

export type CombatDamageTarget =
  | { readonly kind: "creature"; readonly id: CombatObjectId }
  | { readonly kind: "player"; readonly id: CombatPlayerId }
  | { readonly kind: "planeswalker"; readonly id: CombatObjectId }
  | { readonly kind: "battle"; readonly id: CombatObjectId };

export interface CombatAssignedDamage {
  readonly target: CombatDamageTarget;
  readonly amount: number;
}

/** Damage division chosen by the players for one step, keyed by the source creature's id. */
export type CombatDamageAssignmentMap = Readonly<Record<CombatObjectId, readonly CombatAssignedDamage[]>>;

export type CombatDamageStepKind = "first-strike" | "regular";

export interface CombatDamageInput {
  readonly players: readonly CombatPlayer[];
  /** Creatures on the battlefield that matter: every attacker and blocker still there. */
  readonly creatures: readonly CombatCreature[];
  readonly planeswalkers?: readonly CombatPlaneswalker[];
  readonly battles?: readonly CombatBattle[];
  readonly attacks: readonly AttackDeclaration[];
  /**
   * Blocks as declared. A block whose blocker has since left `creatures` still makes its attacker blocked
   * (CR 509.1h), so a blocked attacker with no blockers left deals no damage unless it has trample.
   */
  readonly blocks: readonly BlockDeclaration[];
  /** Prevent all combat damage this turn (Fog). */
  readonly preventAllCombatDamage?: boolean;
  /**
   * Set by the first-strike step: creatures that dealt damage in it. In the regular step they deal damage
   * again only if they have double strike (CR 510.4).
   */
  readonly firstStrikeDealers?: readonly CombatObjectId[];
  /**
   * Creatures still on the battlefield but removed from combat (CR 506.4), e.g. after a control change.
   * They deal and receive no combat damage; an attacker they blocked stays blocked (509.1h).
   */
  readonly removedFromCombat?: readonly CombatObjectId[];
}

/** One lifelink life-gain event; each source is a separate event (CR 702.15e). */
export interface CombatLifeGain {
  readonly step: CombatDamageStepKind;
  readonly sourceId: CombatObjectId;
  readonly player: CombatPlayerId;
  readonly amount: number;
}

export interface CombatDamageEvent {
  readonly step: CombatDamageStepKind;
  readonly sourceId: CombatObjectId;
  readonly target: CombatDamageTarget;
  /** Damage assigned. */
  readonly assigned: number;
  /** Damage actually dealt after prevention. */
  readonly dealt: number;
  /** How it was dealt: marked damage, -1/-1 counters, life loss, poison, loyalty or defense removed. */
  readonly result: "damage" | "-1/-1 counters" | "life" | "poison" | "loyalty" | "defense";
  readonly deathtouch: boolean;
  readonly lifelink: boolean;
  readonly commander: boolean;
}

export interface CombatCommanderDamage {
  readonly commanderId: string;
  readonly sourceId: CombatObjectId;
  readonly player: CombatPlayerId;
  readonly amount: number;
  readonly total: number;
}

export interface CombatDestroyed {
  readonly id: CombatObjectId;
  readonly reason: "lethal-damage" | "deathtouch" | "zero-toughness";
  readonly cr: string;
}

export interface CombatPlayerLoss {
  readonly player: CombatPlayerId;
  readonly reason: "life" | "poison" | "commander-damage";
  readonly cr: string;
  readonly commanderId?: string;
}

export interface CombatDamageStepResult {
  readonly step: CombatDamageStepKind;
  readonly events: readonly CombatDamageEvent[];
  readonly assignments: CombatDamageAssignmentMap;
  readonly log: readonly string[];
}

export interface CombatDamageResult {
  readonly steps: readonly CombatDamageStepResult[];
  readonly events: readonly CombatDamageEvent[];
  /** Marked damage after combat, for every creature that took any (total, not delta). */
  readonly markedDamage: Readonly<Record<CombatObjectId, number>>;
  /** -1/-1 counters added (wither, infect). */
  readonly minusCounters: Readonly<Record<CombatObjectId, number>>;
  /** Creatures that left the battlefield through state-based actions between or after the steps. */
  readonly destroyed: readonly CombatDestroyed[];
  /** Net life change per player (damage and lifelink together). */
  readonly lifeChanges: Readonly<Record<CombatPlayerId, number>>;
  readonly lifelinkGains: Readonly<Record<CombatPlayerId, number>>;
  /** Per-source lifelink events, in order (CR 702.15e). */
  readonly lifelinkEvents: readonly CombatLifeGain[];
  readonly poisonAdded: Readonly<Record<CombatPlayerId, number>>;
  readonly commanderDamage: readonly CombatCommanderDamage[];
  readonly loyaltyLost: Readonly<Record<CombatObjectId, number>>;
  readonly defenseLost: Readonly<Record<CombatObjectId, number>>;
  /** Planeswalkers with no loyalty left (CR 704.5i). */
  readonly planeswalkersDied: readonly CombatObjectId[];
  /** Battles with no defense left (CR 704.5v for Sieges, 704.5w for other battles). */
  readonly battlesDefeated: readonly CombatObjectId[];
  readonly losses: readonly CombatPlayerLoss[];
  /** Final player state after combat. */
  readonly players: readonly CombatPlayer[];
  readonly log: readonly string[];
}
