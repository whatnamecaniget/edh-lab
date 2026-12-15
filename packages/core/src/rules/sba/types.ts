/**
 * Structural input and output types for the state-based actions module (CR 704).
 *
 * The view is a minimal, read-only, JSON-serialisable picture of the game that an engine layer builds
 * from the table state. Every field the engine cannot compute is optional and means "unknown, leave it
 * to the players" rather than "zero": a creature with an unknown toughness is never killed by 704.5f/g.
 */

export type PlayerId = string;
export type ObjectId = string;

/** Zones other than the battlefield (CR 400.1). */
export type CardZone = "library" | "hand" | "graveyard" | "exile" | "command" | "stack";

export interface SbaPlayer {
  readonly id: PlayerId;
  readonly life: number;
  /** Poison counters (CR 122.1f). */
  readonly poison?: number;
  /** Attempted to draw from an empty library since state-based actions were last checked (CR 704.5b). */
  readonly drewFromEmptyLibrary?: boolean;
  /** Combat damage dealt to this player by each commander over the game, keyed by commander card id (CR 903.10a). */
  readonly commanderDamage?: Readonly<Record<ObjectId, number>>;
  /** Conceded (CR 104.3a). Concession can't be stopped by "can't lose" effects. */
  readonly conceded?: boolean;
  /** Has left the game (lost, conceded or eliminated). Left players are ignored by every check. */
  readonly left?: boolean;
  /** An effect says this player can't lose the game (e.g. Platinum Angel). Engine-derived. */
  readonly cantLose?: boolean;
  /** Speed (CR 702.179). Undefined or null means the player has no speed. */
  readonly speed?: number | null;
  /** Dungeon the player is venturing into (CR 309), if any. */
  readonly dungeon?: SbaDungeon | null;
  /** Protection qualities the player has (e.g. "everything" from Teferi's Protection, CR 702.16c/j). */
  readonly protectionFrom?: readonly string[];
}

export interface SbaDungeon {
  readonly name?: string;
  /** The venture marker is on the bottommost room (CR 704.5t). */
  readonly onBottomRoom: boolean;
  /** A room ability of this dungeon has triggered and not yet left the stack. */
  readonly roomAbilityPending?: boolean;
}

export type AttachTarget =
  | { readonly kind: "permanent"; readonly id: ObjectId }
  | { readonly kind: "player"; readonly id: PlayerId };

/**
 * One alternative of an Aura's enchant ability, e.g. "artifact creature" or "nonblack creature".
 * Names are matched against the permanent's card types, subtypes and supertypes (case-insensitive).
 */
export interface PermanentFilter {
  /** Every name must match (e.g. ["Artifact", "Creature"]). Empty: any permanent. */
  readonly is: readonly string[];
  /** No name may match (e.g. ["Land"] for "nonland"). */
  readonly not?: readonly string[];
  /** The permanent must have at least one of these colours (WUBRG letters). */
  readonly colorsAnyOf?: string;
  /** The permanent must have none of these colours (WUBRG letters). */
  readonly colorsNoneOf?: string;
  /** The permanent must be tapped ("Enchant tapped creature"). */
  readonly tapped?: boolean;
}

/** An Aura's enchant ability (CR 702.5), relative to the Aura's controller. */
export type EnchantSpec =
  | { readonly target: "player"; readonly controller?: "opponent" | "you" }
  | {
      readonly target: "permanent";
      /** Any one alternative must match ("artifact or creature"). */
      readonly alternatives: readonly PermanentFilter[];
      readonly controller?: "you" | "opponent" | "not-you";
    };

/** A static ability saying the legend rule doesn't apply (Mirror Box, Sakashima, The Master, Multiplied…). */
export interface LegendRuleExemption {
  /** "controller": to permanents the source's controller controls; "everyone": to all permanents (Mirror Gallery). */
  readonly scope: "controller" | "everyone";
  /** Only permanents matching this filter are exempt (e.g. { is: ["Sliver"] }). */
  readonly filter?: PermanentFilter;
  readonly tokensOnly?: boolean;
  readonly commandersOnly?: boolean;
}

export interface SbaPermanent {
  readonly id: ObjectId;
  /** Name for the legend rule. Face-down permanents have no name: pass "" (CR 708.2). */
  readonly name: string;
  readonly owner: PlayerId;
  readonly controller: PlayerId;
  /**
   * Set when a control-changing effect gives `controller` control: the player who would control the
   * permanent without that effect (CR 110.2, 800.4a/c). Undefined: `controller` is the default controller.
   */
  readonly defaultController?: PlayerId;
  /** Card types: "Creature", "Planeswalker", "Battle", "Artifact", "Enchantment", "Land"… */
  readonly types: readonly string[];
  /** "Aura", "Equipment", "Fortification", "Saga", "Role", "Siege", creature types… */
  readonly subtypes?: readonly string[];
  /** "Legendary", "World", "Basic", "Snow"… */
  readonly supertypes?: readonly string[];
  /** Colours as WUBRG letters ("" or undefined: colourless). */
  readonly colors?: string;
  /** Current toughness after all effects. Undefined: unknown (the toughness checks are skipped). */
  readonly toughness?: number;
  /** Damage marked on it this turn (CR 120.3e, 120.6). */
  readonly damage?: number;
  /** Dealt damage by a source with deathtouch since SBAs were last checked (CR 704.5h). */
  readonly deathtouchDamaged?: boolean;
  readonly indestructible?: boolean;
  /** Regeneration shields that apply the next time it would be destroyed this turn (CR 701.19a). */
  readonly regenerationShields?: number;
  /** "Can't be regenerated" (CR 701.19c). */
  readonly cantBeRegenerated?: boolean;
  /**
   * Counters by kind: "+1/+1", "-1/-1", "loyalty", "defense", "lore"… A planeswalker without a "loyalty"
   * entry or a battle without a "defense" entry has unknown loyalty/defense and is never put into the
   * graveyard by 704.5i / 704.5v / 704.5w; pass 0 explicitly when it is 0.
   */
  readonly counters?: Readonly<Record<string, number>>;
  /** "Can't have more than N counters of a kind on it" (CR 704.5r), e.g. { dream: 7 }. */
  readonly counterLimits?: Readonly<Record<string, number>>;
  /**
   * What it is attached to. `null`: explicitly unattached (an Aura then goes to the graveyard, CR 704.5m).
   * `undefined`: the engine doesn't track it, so attachment checks are skipped (left to the players).
   */
  readonly attachedTo?: AttachTarget | null;
  /**
   * A bestowed Aura (CR 702.103b). If it becomes unattached or is attached illegally it becomes unattached,
   * stops being bestowed and stays on the battlefield as a creature instead of going to the graveyard
   * (CR 702.103f, an exception to 704.5m).
   */
  readonly bestowed?: boolean;
  /** An Aura's enchant abilities; all must be satisfied (CR 702.5c). Undefined: only existence is checked. */
  readonly enchant?: readonly EnchantSpec[];
  /** Umbra armor (CR 702.89): destruction of the enchanted permanent destroys this Aura instead. */
  readonly umbraArmor?: boolean;
  /**
   * Protection qualities (CR 702.16): colour letters "W".."G", "multicolored", "monocolored", "colorless",
   * "everything", "player:<id>" (objects controlled by that player), or a card type/subtype/supertype name.
   */
  readonly protectionFrom?: readonly string[];
  readonly isToken?: boolean;
  /** This permanent is a commander (CR 903.3: the designation stays with the card across zones). */
  readonly isCommander?: boolean;
  /** Timestamp (CR 613.7); larger is newer. Used for the world rule, Roles and default choices. */
  readonly timestamp: number;
  /** Saga final chapter number; 0 or undefined when it has no chapter abilities (CR 715.2d, 715.4, 704.5s). */
  readonly finalChapter?: number;
  /** A chapter ability (Saga) or the Siege defeat trigger of this permanent is on the stack or waiting. */
  readonly abilityPending?: boolean;
  /** Battle protector (CR 310.9). */
  readonly protector?: PlayerId | null;
  /** Creatures are attacking this battle right now (CR 704.5x). */
  readonly beingAttacked?: boolean;
  /** Has start your engines! (CR 702.179). */
  readonly startYourEngines?: boolean;
  /** This permanent has an ability that turns the legend rule off for some permanents. */
  readonly legendRuleExemption?: LegendRuleExemption;
  /** Engine-derived: the legend rule doesn't apply to this permanent for some other reason. */
  readonly exemptFromLegendRule?: boolean;
  /** Phased-out permanents are treated as though they don't exist (CR 702.26b). */
  readonly phasedOut?: boolean;
  readonly tapped?: boolean;
  /** Attacking or blocking (CR 506.4: regeneration removes it from combat). */
  readonly inCombat?: boolean;
  /** Opaque passthrough for the engine (e.g. the Scryfall oracle_id or a table card id). */
  readonly ref?: string;
}

/** An object in a zone other than the battlefield (cards, tokens, copies, and stack objects). */
export interface SbaCard {
  readonly id: ObjectId;
  readonly owner: PlayerId;
  readonly zone: CardZone;
  readonly name?: string;
  /** Controller, for stack objects (CR 800.4a). Defaults to the owner. */
  readonly controller?: PlayerId;
  readonly isToken?: boolean;
  /** A copy of a spell or card (CR 704.5e). */
  readonly isCopy?: boolean;
  /** A stack object not represented by a card: an activated or triggered ability (CR 800.4a). */
  readonly isAbility?: boolean;
  readonly isCommander?: boolean;
  /** Put into its current zone since SBAs were last checked (CR 704.6d / 903.9a). */
  readonly enteredSinceLastCheck?: boolean;
  readonly ref?: string;
}

export type GameResult = { readonly kind: "win"; readonly winner: PlayerId } | { readonly kind: "draw" };

export interface SbaView {
  /** All players, in turn order (APNAP order starts from the active player). */
  readonly players: readonly SbaPlayer[];
  readonly activePlayer?: PlayerId | null;
  /**
   * Whose turn it is, even after that player has left (CR 800.4j: the turn goes on without an active player).
   * Used to find "the next player in turn order" for the monarch and initiative (CR 726.4, 727.4).
   * Defaults to `activePlayer`.
   */
  readonly turnOwner?: PlayerId | null;
  readonly permanents: readonly SbaPermanent[];
  /** Objects in every other zone. Only tokens, copies, commanders and stack objects matter here. */
  readonly cards: readonly SbaCard[];
  /** The monarch (CR 726). */
  readonly monarch?: PlayerId | null;
  /** The player who has the initiative (CR 727). */
  readonly initiative?: PlayerId | null;
  /** Set once the game has ended (CR 104.2a, 104.4a). */
  readonly result?: GameResult;
}

// ---------------------------------------------------------------------------------------------- actions

export type LossReason = "life" | "empty-library" | "poison" | "commander-damage" | "conceded";

interface ActionBase {
  /** Stable id for this action within one check; decisions are keyed by it. */
  readonly id: string;
  /** The Comprehensive Rules number that requires the action. */
  readonly rule: string;
}

export interface LoseAction extends ActionBase {
  readonly kind: "lose";
  readonly rule: "704.5a" | "704.5b" | "704.5c" | "704.6c" | "104.3a";
  readonly player: PlayerId;
  readonly reason: LossReason;
  /** For commander damage: the commander that dealt 21 or more. */
  readonly commander?: ObjectId;
}

export interface CeaseToExistAction extends ActionBase {
  readonly kind: "cease-to-exist";
  readonly rule: "704.5d" | "704.5e";
  readonly card: ObjectId;
}

export interface GraveyardAction extends ActionBase {
  readonly kind: "put-into-graveyard";
  readonly rule:
    | "704.5f"
    | "704.5i"
    | "704.5k"
    | "704.5m"
    | "704.5v"
    | "704.5w"
    | "704.5x"
    | "704.5y"
    | "704.5z";
  readonly permanent: ObjectId;
}

export interface DestroyAction extends ActionBase {
  readonly kind: "destroy";
  readonly rule: "704.5g" | "704.5h";
  readonly permanent: ObjectId;
}

export interface SacrificeAction extends ActionBase {
  readonly kind: "sacrifice";
  readonly rule: "704.5s";
  readonly permanent: ObjectId;
}

export interface UnattachAction extends ActionBase {
  readonly kind: "unattach";
  readonly rule: "704.5n" | "704.5p" | "702.103f";
  readonly permanent: ObjectId;
}

export interface RemoveCountersAction extends ActionBase {
  readonly kind: "remove-counters";
  readonly rule: "704.5q" | "704.5r";
  readonly permanent: ObjectId;
  readonly counters: Readonly<Record<string, number>>;
}

export interface CompleteDungeonAction extends ActionBase {
  readonly kind: "complete-dungeon";
  readonly rule: "704.5t";
  readonly player: PlayerId;
}

export interface SetSpeedAction extends ActionBase {
  readonly kind: "set-speed";
  readonly rule: "704.5aa";
  readonly player: PlayerId;
  readonly speed: 1;
}

export interface SetProtectorAction extends ActionBase {
  readonly kind: "set-protector";
  readonly rule: "704.5x" | "704.5y";
  readonly permanent: ObjectId;
  readonly protector: PlayerId;
}

/** Legend rule: `player` keeps one of `permanents`; the rest go to their owners' graveyards (CR 704.5j). */
export interface ChooseLegendAction extends ActionBase {
  readonly kind: "choose-legend";
  readonly rule: "704.5j";
  readonly player: PlayerId;
  readonly name: string;
  readonly permanents: readonly ObjectId[];
}

/** The battle's controller picks a new protector among `options` (CR 704.5x/y, 310.11). */
export interface ChooseProtectorAction extends ActionBase {
  readonly kind: "choose-protector";
  readonly rule: "704.5x" | "704.5y";
  readonly player: PlayerId;
  readonly permanent: ObjectId;
  readonly options: readonly PlayerId[];
}

/** The owner may put the commander into the command zone (CR 704.6d, 903.9a). */
export interface CommandZoneAction extends ActionBase {
  readonly kind: "command-zone-option";
  readonly rule: "704.6d";
  readonly player: PlayerId;
  readonly card: ObjectId;
  readonly from: "graveyard" | "exile";
}

export type SbaChoice = ChooseLegendAction | ChooseProtectorAction | CommandZoneAction;

export type SbaAction =
  | LoseAction
  | CeaseToExistAction
  | GraveyardAction
  | DestroyAction
  | SacrificeAction
  | UnattachAction
  | RemoveCountersAction
  | CompleteDungeonAction
  | SetSpeedAction
  | SetProtectorAction
  | SbaChoice;

/** Answers to choice actions, keyed by action id. */
export type SbaDecision =
  | { readonly kind: "keep"; readonly permanent: ObjectId }
  | { readonly kind: "protector"; readonly player: PlayerId }
  | { readonly kind: "command-zone"; readonly move: boolean };

export type SbaDecisions = Readonly<Record<string, SbaDecision>>;

// ----------------------------------------------------------------------------------------------- events

export type SbaEvent =
  | {
      readonly type: "zone-change";
      readonly object: ObjectId;
      readonly from: "battlefield" | CardZone;
      readonly to: CardZone | "left-game";
      readonly owner: PlayerId;
      /** Last known controller (CR 704.8). */
      readonly controller: PlayerId;
      readonly rule: string;
      readonly name?: string;
      /** A creature put into a graveyard from the battlefield ("dies", CR 700.4). */
      readonly dies?: boolean;
      readonly isToken?: boolean;
      readonly isCommander?: boolean;
      readonly ref?: string;
    }
  | { readonly type: "ceased-to-exist"; readonly object: ObjectId; readonly rule: string }
  | {
      readonly type: "destruction-replaced";
      readonly permanent: ObjectId;
      readonly by: "regeneration" | "umbra-armor";
      readonly aura?: ObjectId;
    }
  | { readonly type: "unattached"; readonly permanent: ObjectId; readonly rule: string }
  | {
      readonly type: "counters-removed";
      readonly permanent: ObjectId;
      readonly counters: Readonly<Record<string, number>>;
      readonly rule: string;
    }
  | { readonly type: "dungeon-completed"; readonly player: PlayerId }
  | { readonly type: "speed-set"; readonly player: PlayerId; readonly speed: number }
  | {
      readonly type: "protector-set";
      readonly permanent: ObjectId;
      readonly protector: PlayerId;
      readonly rule: string;
    }
  | {
      readonly type: "legend-kept";
      readonly player: PlayerId;
      readonly name: string;
      readonly kept: ObjectId;
    }
  | {
      readonly type: "player-lost";
      readonly player: PlayerId;
      readonly reasons: readonly LossReason[];
      readonly rules: readonly string[];
    }
  | { readonly type: "player-left"; readonly player: PlayerId }
  /** Summary per zone of the cards a leaving player owned that left the game with them (CR 800.4a). */
  | {
      readonly type: "cards-left-game";
      readonly player: PlayerId;
      readonly zone: CardZone;
      readonly count: number;
      readonly objects: readonly ObjectId[];
    }
  | {
      readonly type: "control-reverted";
      readonly permanent: ObjectId;
      readonly from: PlayerId;
      readonly to: PlayerId;
    }
  | { readonly type: "monarch-changed"; readonly from: PlayerId; readonly to: PlayerId | null }
  | { readonly type: "initiative-changed"; readonly from: PlayerId; readonly to: PlayerId | null }
  | { readonly type: "game-over"; readonly result: GameResult };
