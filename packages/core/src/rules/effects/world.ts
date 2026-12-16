/**
 * The small structural world the effect interpreter works on (T-166). An engine adapts its table state to
 * this shape and back. Everything is plain JSON; nothing is mutated (every change returns a new world).
 */
import type { CardType, Duration, Effect, Filter, Zone } from "./types.ts";

export interface WPump {
  readonly power: number;
  readonly toughness: number;
  readonly keywords: readonly string[];
  readonly duration: Duration;
}

export interface WObject {
  /** Changes on every zone change (CR 400.7); see the ZoneChange event. */
  readonly id: string;
  readonly name: string;
  readonly owner: string;
  readonly controller: string;
  readonly zone: Zone;
  readonly types: readonly CardType[];
  readonly subtypes: readonly string[];
  readonly supertypes: readonly string[];
  /** WUBRG letters; "" colourless. */
  readonly colours: string;
  readonly manaCost: string;
  readonly mv: number;
  /** Printed (base) power and toughness, creatures only. */
  readonly power?: number;
  readonly toughness?: number;
  /** Keyword abilities, lower case ("flying", "deathtouch"). */
  readonly keywords: readonly string[];
  readonly tapped: boolean;
  /** Damage marked this turn (CR 120.3e). */
  readonly damage: number;
  /** Dealt damage by a source with deathtouch since the last SBA check (CR 702.2b, 704.5h). */
  readonly deathtouched?: boolean;
  readonly counters: Readonly<Record<string, number>>;
  readonly token: boolean;
  /** A commander (CR 903.3), for the command-zone choices of CR 903.9. */
  readonly commander: boolean;
  readonly attachedTo?: string;
  readonly combat?: "attacking" | "blocking";
  readonly pumps?: readonly WPump[];
  /** Regeneration shields this turn (CR 701.19a). */
  readonly regenerationShields?: number;
  /** Players who goaded it, until their next turn (CR 701.15a). */
  readonly goadedBy?: readonly string[];
  /** Control changes that end at cleanup: the controller to return to. */
  readonly controlRevertsTo?: string;
  readonly restrictions?: readonly {
    readonly restriction: "CantBeBlocked" | "CantBlock";
    readonly duration: Duration;
  }[];
  /** Impulse draw: the player may play this card from exile until the given time. */
  readonly playableBy?: { readonly player: string; readonly until: "EndOfTurn" | "NextTurn" };
  readonly uncounterable?: boolean;
  /** T-193, CR 601.2h: the total mana spent to cast this permanent (the engine sets it; absent: unknown, 0). */
  readonly manaSpent?: number;
  /**
   * Set by the engine while a prevention shield covers this permanent ("prevent all damage that would be dealt
   * to …", CR 615). The interpreter prevents all damage to it; other prevention is the engine's job.
   */
  readonly preventDamage?: boolean;
  /**
   * What the controller chose as this permanent entered (CR 614.12, the ChooseAsEnters replacement): a colour
   * (WUBRG letter), a creature or card type, a basic land type, or a player id. The engine sets it.
   */
  readonly chosen?: {
    readonly colour?: string;
    readonly creatureType?: string;
    readonly cardType?: string;
    readonly basicLandType?: string;
    readonly player?: string;
  };
}

export interface WPlayer {
  readonly id: string;
  readonly life: number;
  /** Counters on the player: "poison", "energy", "experience" … */
  readonly counters: Readonly<Record<string, number>>;
  /** Object ids, top of library first. */
  readonly library: readonly string[];
  readonly hand: readonly string[];
  /** Object ids, oldest first. */
  readonly graveyard: readonly string[];
  readonly exile: readonly string[];
  /** Unspent mana, as symbols ("{G}{G}{C}"). */
  readonly manaPool: string;
  /** The commander's colour identity (CR 903.4), for "commander's color identity" mana. */
  readonly commanderIdentity?: string;
  /** Tried to draw from an empty library since the last SBA check (CR 704.5b). */
  readonly drewFromEmpty?: boolean;
  /** Has left the game (CR 800.4a). */
  readonly lost?: boolean;
  /** Player keywords from effects: "hexproof", "shroud", "protection from everything" (CR 702.11c, 702.16b). */
  readonly keywords?: readonly string[];
  /** Set by the engine while all damage to this player is prevented (CR 615). */
  readonly preventDamage?: boolean;
  /** CR 702.131c: the player has the city's blessing (ascend). */
  readonly cityBlessing?: boolean;
}

/** What happened this turn, kept by the engine for "this turn" conditions. Missing: a person confirms. */
export interface TurnRecord {
  /** Life gained this turn, per player id. */
  readonly lifeGained: Readonly<Record<string, number>>;
  /** Players who attacked with one or more creatures this turn. */
  readonly attacked: readonly string[];
  /** Creatures that died this turn (any controller). */
  readonly creaturesDied: number;
  /** Tokens created this turn, per controller id. */
  readonly tokensCreated: Readonly<Record<string, number>>;
  /** Combat phases begun this turn, the current one included (CR 506.1). */
  readonly combatPhases: number;
}

export interface EffectWorld {
  /** Seating (turn) order. */
  readonly players: readonly WPlayer[];
  readonly objects: Readonly<Record<string, WObject>>;
  /** Battlefield object ids in timestamp order. */
  readonly battlefield: readonly string[];
  /** Stack object ids, bottom first. */
  readonly stack: readonly string[];
  readonly activePlayer: string;
  /** Counter for new object ids (tokens). */
  readonly nextId: number;
  readonly monarch?: string;
  /** A Fog resolved this turn (CR 615.1). */
  readonly combatDamagePrevented?: boolean;
  /** This turn's history for "this turn" conditions (the engine keeps it). */
  readonly turn?: TurnRecord;
  /** T-183a, CR 103.1: the player who took the game's first turn (absent: unknown, a person judges). */
  readonly startingPlayer?: string;
  /** T-183a: turns each player has begun, the current one included (absent: unknown). */
  readonly turnsTaken?: Readonly<Record<string, number>>;
}

/** What the controller chose when the spell or ability was put on the stack. */
export interface EffectContext {
  readonly controller: string;
  /** The source object id (the permanent or spell). */
  readonly source: string;
  /** Chosen targets per slot: object or player ids (CR 601.2c). */
  readonly targets?: Readonly<Record<number, readonly string[]>>;
  readonly x?: number;
  readonly kicked?: boolean;
  /** Chosen modes, 0-based, for Modal effects chosen on casting (CR 700.2a). */
  readonly modes?: readonly number[];
  readonly triggerObject?: string;
  readonly triggerPlayer?: string;
  readonly defendingPlayer?: string;
  /** Division of damage among targets (CR 601.2d): id → amount. */
  readonly division?: Readonly<Record<string, number>>;
  /** Seed for random choices (random discard, shuffles). */
  readonly seed?: number;
  /**
   * The amount of the trigger event ("Whenever you gain life, … loses that much life": the life gained; damage
   * dealt; counters put). "that much" in the first step reads it.
   */
  readonly eventAmount?: number;
  /**
   * The source's last known information when it has left the battlefield ("When ~ dies, … the number of
   * counters on ~", CR 603.10a, 608.2h). The engine passes it for leaves-the-battlefield triggers.
   */
  readonly sourceLki?: WObject;
  /**
   * T-183b: the trigger's object as it last existed on the battlefield, for leaves-the-battlefield triggers ("if it
   * had counters on it, put those counters on ~", CR 603.10a, 122.8).
   */
  readonly triggerLki?: WObject;
  /**
   * Last known information of the objects sacrificed to pay the cost ("the sacrificed creature's power",
   * CR 608.2h). The engine passes it for abilities and spells with a sacrifice cost.
   */
  readonly paidLki?: readonly WObject[];
  /** CR 702.174a: the gift was promised as the spell was cast. */
  readonly giftPromised?: boolean;
}

export type GameEvent =
  | {
      readonly kind: "ZoneChange";
      /** The id before the move; it no longer exists in the world. */
      readonly id: string;
      /**
       * CR 400.7: the object in the new zone is a new object with this new id. The engine owns ids: it should
       * re-key anything that tracks the card (its own maps, pending triggers that look back) by this event.
       */
      readonly newId: string;
      readonly from: Zone;
      readonly to: Zone;
      readonly cause: string;
    }
  | {
      readonly kind: "Damage";
      readonly source: string;
      readonly to: string;
      readonly amount: number;
      readonly combat: false;
    }
  | { readonly kind: "LifeGained"; readonly player: string; readonly amount: number }
  | { readonly kind: "LifeLost"; readonly player: string; readonly amount: number }
  | { readonly kind: "Drew"; readonly player: string; readonly id: string }
  | { readonly kind: "Discarded"; readonly player: string; readonly id: string }
  | { readonly kind: "Created"; readonly id: string }
  | { readonly kind: "CountersPut"; readonly on: string; readonly counter: string; readonly amount: number }
  | { readonly kind: "Tapped"; readonly id: string }
  | { readonly kind: "Untapped"; readonly id: string };

/**
 * T-198: a cost paid while resolving, split by who pays it: `mana` (the engine's auto-pay, CR 118.3a), `life`
 * (CR 119.4) and `energy` (CR 107.14) by the interpreter on "yes". `payable`: false when the life or energy isn't
 * there (the engine adds its own mana check). All absent for a cost with other parts (paid as text, as before).
 */
export interface PaySplit {
  readonly mana?: string;
  readonly life?: number;
  readonly energy?: number;
  readonly payable?: boolean;
}

/** A choice the interpreter needs from a player before it can go on. */
export type Decision =
  /** CR 701.22a: put any number on the bottom, the rest on top in any order. */
  | { readonly kind: "Scry"; readonly player: string; readonly cards: readonly string[] }
  /** CR 701.25a: any number into the graveyard, the rest on top in any order. */
  | { readonly kind: "Surveil"; readonly player: string; readonly cards: readonly string[] }
  | {
      readonly kind: "Search";
      readonly player: string;
      readonly candidates: readonly string[];
      readonly max: number;
      readonly to: "hand" | "battlefield" | "top" | "graveyard" | "split";
      readonly tapped: boolean;
      readonly shuffle: boolean;
      readonly library: string;
    }
  | {
      readonly kind: "Dig";
      readonly player: string;
      readonly cards: readonly string[];
      readonly candidates: readonly string[];
      readonly max: number;
      readonly to: "hand" | "battlefield";
      readonly tapped: boolean;
      readonly rest: "bottom" | "graveyard" | "top";
    }
  | {
      readonly kind: "ChooseObjects";
      readonly player: string;
      readonly purpose:
        | "Sacrifice"
        | "Discard"
        | "Bounce"
        | "PutOntoBattlefield"
        | "Proliferate"
        | "Exile"
        | "Tap";
      readonly candidates: readonly string[];
      readonly min: number;
      readonly max: number;
      readonly tapped?: boolean;
      /** Batch choices (CR 101.4): objects earlier players chose; nothing happens until the last player chooses. */
      readonly held?: readonly string[];
      /** Players still to choose after this one, in APNAP order. */
      readonly remaining?: readonly string[];
      readonly filter?: Filter;
      readonly count?: number;
    }
  | {
      readonly kind: "ChooseMana";
      readonly player: string;
      readonly options: readonly string[];
      readonly count: number;
    }
  | {
      readonly kind: "Optional";
      readonly player: string;
      readonly effect: Effect;
      readonly ifDone?: Effect;
      readonly ifNotDone?: Effect;
      /**
       * T-198, CR 118.3, 118.12: the "do" is a cost ("you may sacrifice a land. If you do, …"): whether the player
       * can pay it fully now. Absent when the effect isn't one of the costs the interpreter checks.
       */
      readonly payable?: boolean;
    }
  | ({
      readonly kind: "UnlessPays";
      readonly player: string;
      readonly cost: string;
      readonly effect: Effect;
    } & PaySplit)
  | ({
      readonly kind: "Pay";
      readonly player: string;
      readonly cost: string;
      /** "You may pay …. If you do / When you do, …" (CR 118.12): one choice, pay or not. */
      readonly ifDone?: Effect;
      readonly ifNotDone?: Effect;
    } & PaySplit)
  | {
      readonly kind: "Modal";
      readonly player: string;
      readonly min: number;
      readonly max: number;
      readonly texts: readonly string[];
      readonly modes: readonly Effect[];
    }
  /** CR 903.9b: a commander would go to its owner's hand or library; the owner may put it in the command zone. */
  | {
      readonly kind: "CommanderZone";
      readonly player: string;
      readonly id: string;
      readonly to: "hand" | "library";
      readonly position: "top" | "bottom" | "shuffle";
    }
  /** A condition the parser could not read: a person decides whether it holds. */
  | {
      readonly kind: "Confirm";
      readonly player: string;
      readonly text: string;
      readonly ifTrue: Effect;
      readonly otherwise?: Effect;
    }
  /** Text the parser could not read: a person does it by hand, then continues. */
  | { readonly kind: "Manual"; readonly player: string; readonly text: string };

export interface Answer {
  /** Scry: cards to keep on top (in order, top first); the rest go to the bottom. Surveil: same, the rest to the graveyard. */
  readonly top?: readonly string[];
  /** Search / Dig / ChooseObjects: chosen ids. Search "split": the first goes onto the battlefield. */
  readonly chosen?: readonly string[];
  /** ChooseMana: the symbols chosen ("{G}{G}"). */
  readonly mana?: string;
  /** Optional, UnlessPays, Pay, CommanderZone, Confirm: yes / no. Optional: accept. UnlessPays/Pay: paid. */
  readonly yes?: boolean;
  /** Modal: chosen mode indexes. */
  readonly modes?: readonly number[];
}

/** Interpreter memory across steps (and across a pending decision). */
export interface Memo {
  /** Numeric result of the last step ("that much", "the life lost this way"). */
  readonly last: number;
  /** Objects the last step created or moved ("it", "them"). */
  readonly previous: readonly string[];
  /** Whether the last step happened ("If you do"). */
  readonly did: boolean;
  /** Last known information of objects that left the battlefield or stack during this effect (CR 608.2h). */
  readonly lki?: Readonly<Record<string, WObject>>;
}

export interface Pending {
  readonly decision: Decision;
  /** Effects still to run after the decision, in order. */
  readonly queue: readonly Effect[];
  readonly memo: Memo;
}

export interface EffectResult {
  readonly world: EffectWorld;
  readonly log: readonly string[];
  readonly events: readonly GameEvent[];
  /** Effects outside this world model that the engine must carry out (copy a spell, transform, extra turn). */
  readonly actions: readonly Effect[];
  /** Set when a player must decide; call resolveDecision with the answer to continue. */
  readonly pending: Pending | null;
}
