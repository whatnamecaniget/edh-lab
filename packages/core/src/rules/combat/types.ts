/**
 * Structural input and output types of the combat rules module (CR 506-511).
 * Everything is plain, readonly, JSON-serialisable data: the engine adapts the table state to these shapes,
 * sends them over the relay and stores them in IndexedDB.
 */
import type { ColourString } from "../../card.ts";

export type PlayerId = string;
export type ObjectId = string;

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
  | { readonly kind: "player"; readonly player: PlayerId };

/** A creature's characteristics as far as combat cares. Power and toughness already include counters. */
export interface CombatCreature {
  readonly id: ObjectId;
  readonly name: string;
  readonly controller: PlayerId;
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
  readonly goadedBy?: readonly PlayerId[];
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
  readonly id: PlayerId;
  readonly name?: string;
  readonly life: number;
  readonly poison?: number;
  /** Combat damage taken from each commander so far this game, keyed by commanderId (CR 903.10a). */
  readonly commanderDamage?: Readonly<Record<string, number>>;
  readonly protection?: readonly ProtectionQuality[];
  /** Generic mana the attacker pays per creature attacking this player or their planeswalkers (Ghostly Prison). */
  readonly attackTax?: number;
  /** Land subtypes this player controls, for landwalk (CR 702.14c). */
  readonly landTypes?: readonly string[];
  /** "Creatures can't attack you." */
  readonly cantBeAttacked?: boolean;
}

export interface CombatPlaneswalker {
  readonly id: ObjectId;
  readonly name: string;
  readonly controller: PlayerId;
  readonly loyalty: number;
  readonly protection?: readonly ProtectionQuality[];
}

export interface CombatBattle {
  readonly id: ObjectId;
  readonly name: string;
  readonly controller: PlayerId;
  /** The player who protects it; that player is the defending player for creatures attacking it. */
  readonly protector: PlayerId;
  readonly defense: number;
  readonly protection?: readonly ProtectionQuality[];
}

export type AttackTarget =
  | { readonly kind: "player"; readonly player: PlayerId }
  | { readonly kind: "planeswalker"; readonly id: ObjectId }
  | { readonly kind: "battle"; readonly id: ObjectId };

export interface AttackDeclaration {
  readonly attackerId: ObjectId;
  readonly target: AttackTarget;
  /**
   * Optional preference for how the attacker's damage is divided among its blockers (front first).
   * Since the Foundations rules update (Nov 2024) there is no damage assignment order: the attacking player
   * divides damage freely when it is assigned (CR 510.1c). This order only drives the automatic division.
   */
  readonly damageOrder?: readonly ObjectId[];
}

export interface BlockDeclaration {
  readonly blockerId: ObjectId;
  /** Attackers it blocks; more than one only with blockAdditional. Order = preference for its damage. */
  readonly attackerIds: readonly ObjectId[];
}

/** What the attack and block validators look at. */
export interface CombatBoard {
  readonly activePlayer: PlayerId;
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

export interface RuleViolation {
  /** Stable machine code, e.g. "tapped", "summoning-sick", "flying". */
  readonly code: string;
  readonly message: string;
  /** Comprehensive Rules reference, e.g. "702.9b". */
  readonly cr: string;
  readonly objectId?: ObjectId;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly errors: readonly RuleViolation[];
}

export interface AttackValidation extends ValidationResult {
  /** Each player being attacked (directly, via a planeswalker or via a battle they protect). */
  readonly defendingPlayers: readonly PlayerId[];
  /** Attackers that become tapped (no vigilance), CR 508.1f. */
  readonly tapped: readonly ObjectId[];
  /** Generic mana owed to attack, per attacked player (attack taxes), CR 508.1g. */
  readonly attackTax: Readonly<Record<PlayerId, number>>;
  readonly totalAttackTax: number;
}

export type DamageTargetRef =
  | { readonly kind: "creature"; readonly id: ObjectId }
  | { readonly kind: "player"; readonly id: PlayerId }
  | { readonly kind: "planeswalker"; readonly id: ObjectId }
  | { readonly kind: "battle"; readonly id: ObjectId };

export interface AssignedDamage {
  readonly target: DamageTargetRef;
  readonly amount: number;
}

/** Damage division chosen by the players for one step, keyed by the source creature's id. */
export type DamageAssignmentMap = Readonly<Record<ObjectId, readonly AssignedDamage[]>>;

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
  readonly firstStrikeDealers?: readonly ObjectId[];
}

export interface DamageEvent {
  readonly step: CombatDamageStepKind;
  readonly sourceId: ObjectId;
  readonly target: DamageTargetRef;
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

export interface CommanderDamageChange {
  readonly commanderId: string;
  readonly sourceId: ObjectId;
  readonly player: PlayerId;
  readonly amount: number;
  readonly total: number;
}

export interface DestroyedCreature {
  readonly id: ObjectId;
  readonly reason: "lethal-damage" | "deathtouch" | "zero-toughness";
  readonly cr: string;
}

export interface PlayerLoss {
  readonly player: PlayerId;
  readonly reason: "life" | "poison" | "commander-damage";
  readonly cr: string;
  readonly commanderId?: string;
}

export interface CombatDamageStepResult {
  readonly step: CombatDamageStepKind;
  readonly events: readonly DamageEvent[];
  readonly assignments: DamageAssignmentMap;
  readonly log: readonly string[];
}

export interface CombatDamageResult {
  readonly steps: readonly CombatDamageStepResult[];
  readonly events: readonly DamageEvent[];
  /** Marked damage after combat, for every creature that took any (total, not delta). */
  readonly markedDamage: Readonly<Record<ObjectId, number>>;
  /** -1/-1 counters added (wither, infect). */
  readonly minusCounters: Readonly<Record<ObjectId, number>>;
  /** Creatures that left the battlefield through state-based actions between or after the steps. */
  readonly destroyed: readonly DestroyedCreature[];
  /** Net life change per player (damage and lifelink together). */
  readonly lifeChanges: Readonly<Record<PlayerId, number>>;
  readonly lifelinkGains: Readonly<Record<PlayerId, number>>;
  readonly poisonAdded: Readonly<Record<PlayerId, number>>;
  readonly commanderDamage: readonly CommanderDamageChange[];
  readonly loyaltyLost: Readonly<Record<ObjectId, number>>;
  readonly defenseLost: Readonly<Record<ObjectId, number>>;
  /** Planeswalkers with no loyalty left (CR 704.5i). */
  readonly planeswalkersDied: readonly ObjectId[];
  /** Battles with no defense left (CR 704.5v). */
  readonly battlesDefeated: readonly ObjectId[];
  readonly losses: readonly PlayerLoss[];
  /** Final player state after combat. */
  readonly players: readonly CombatPlayer[];
  readonly log: readonly string[];
}
