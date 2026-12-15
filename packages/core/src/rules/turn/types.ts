/**
 * Types of the turn-structure, priority and stack state machine (CR 500–514, 117, 405, 608, 101.4).
 * Everything here is plain JSON: the state travels over the pod relay and is stored in IndexedDB.
 */

/** A player's stable id at the table (seat id, peer id: whatever the engine uses). */
export type PlayerId = string;

/** CR 500.1: the five phases. Both main phases share the kind "main" (CR 505.1a tells them apart). */
export type PhaseKind = "beginning" | "main" | "combat" | "ending";

/**
 * Steps. A main phase has no steps (CR 505.2); it is modelled as one pseudo-step "main" so that the position
 * in the turn is always (phase, step). "firstStrikeDamage" is the extra combat damage step of CR 510.4.
 */
export type StepKind =
  | "untap"
  | "upkeep"
  | "draw"
  | "main"
  | "beginCombat"
  | "declareAttackers"
  | "declareBlockers"
  | "firstStrikeDamage"
  | "combatDamage"
  | "endCombat"
  | "end"
  | "cleanup";

/** What a skip effect can skip (CR 500.11): a step, a whole phase, or a whole turn. */
export type SkipTarget = StepKind | PhaseKind | "turn";

/** Mana in a pool, by symbol: five colours plus colourless. */
export interface ManaAmounts {
  readonly W: number;
  readonly U: number;
  readonly B: number;
  readonly R: number;
  readonly G: number;
  readonly C: number;
}
export type ManaSymbol = keyof ManaAmounts;

/** What a spell or ability targets. "object" = a permanent or a card in a zone; "stack" = another stack object. */
export type TargetRef =
  | { readonly kind: "player"; readonly id: PlayerId }
  | { readonly kind: "object"; readonly id: string }
  | { readonly kind: "stack"; readonly id: string };

/** JSON values allowed in an opaque payload the engine attaches to stack objects. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [k: string]: JsonValue };

/** A spell or ability on the stack (CR 405.1, 113.7, 112.1). */
export interface StackObject {
  /** Unique within the game, e.g. "s12". */
  readonly id: string;
  readonly kind: "spell" | "ability";
  /** For abilities: activated (CR 602) or triggered (CR 603). */
  readonly abilityKind?: "activated" | "triggered";
  readonly controller: PlayerId;
  /** CR 108.3: the owner of a spell is the owner of its card; an ability is owned by its controller here. */
  readonly owner: PlayerId;
  /** The card or permanent it comes from (engine id). */
  readonly source: string;
  /** Display name, e.g. "Counterspell" or "Rhystic Study trigger". */
  readonly name: string;
  readonly oracleId?: string;
  readonly targets: readonly TargetRef[];
  /** CR 702.61a: while this is on the stack, no spells can be cast and no non-mana abilities activated. */
  readonly splitSecond?: boolean;
  /** CR 707.10: a copy of a spell (it ceases to exist rather than going to a graveyard). */
  readonly copy?: boolean;
  /** Engine data carried along untouched (modes chosen, X, parsed effect, ...). */
  readonly payload?: { readonly [k: string]: JsonValue };
}

/** Input for putting a spell or activated ability on the stack. The id is assigned by the module. */
export type NewStackObject = Omit<StackObject, "id" | "owner"> & { readonly owner?: PlayerId };

/** A triggered ability that has triggered but is not on the stack yet (CR 603.2, 603.3). */
export interface PendingTrigger {
  readonly id: string;
  readonly controller: PlayerId;
  readonly source: string;
  readonly name: string;
  readonly oracleId?: string;
  readonly targets: readonly TargetRef[];
  readonly payload?: { readonly [k: string]: JsonValue };
}
export type NewTrigger = Omit<PendingTrigger, "id" | "targets"> & { readonly targets?: readonly TargetRef[] };

/** A skip effect waiting to apply (CR 500.11), e.g. "skip your next untap step" (uses 1) or Necropotence ("always"). */
export interface SkipEffect {
  readonly id: string;
  readonly player: PlayerId;
  readonly what: SkipTarget;
  readonly uses: number | "always";
  /** Where it came from, for the log ("Necropotence"). */
  readonly source?: string;
}

/** An extra turn waiting to be taken (CR 500.7). Kept in creation order; the last one is taken first. */
export interface ExtraTurn {
  readonly id: string;
  readonly player: PlayerId;
  readonly source?: string;
}

/** A turn-based action that needs a choice before anyone gets priority. */
export type Awaiting =
  /** CR 508.1: the active player declares attackers (possibly none). */
  | { readonly kind: "declareAttackers"; readonly player: PlayerId }
  /** CR 509.1, 101.4: each defending player declares blockers, in APNAP order; the first listed is next. */
  | { readonly kind: "declareBlockers"; readonly players: readonly PlayerId[] }
  /**
   * CR 514.1–514.3: the engine performs cleanup (discard down to maximum hand size, then remove damage and end
   * "until end of turn" effects), queues any triggers, then calls finishCleanup. `discard` is how many cards the
   * active player must discard when hand sizes were known, null when the engine must work it out.
   */
  | {
      readonly kind: "cleanup";
      readonly player: PlayerId;
      readonly maxHandSize: number | null;
      readonly discard: number | null;
    }
  /**
   * CR 608.2: the top object left the stack and is resolving. Nobody has priority (CR 117.2e). The engine applies
   * its effect (and may put copies or cast spells with putOnStack, CR 707.10), then calls finishResolution.
   */
  | { readonly kind: "resolving"; readonly object: StackObject; readonly fizzled: boolean };

export interface CombatInfo {
  /** CR 508.8: whether any creature was declared as an attacker (or put onto the battlefield attacking). */
  readonly attackers: boolean;
  /** CR 506.2, 508.1b: the players being attacked (directly, or through their planeswalkers or battles). */
  readonly defenders: readonly PlayerId[];
  /** CR 510.4: some attacking or blocking creature has first strike or double strike. */
  readonly firstStrike: boolean;
}

export interface TurnInfo {
  /** 1-based count of turns taken in the game, extra turns included. 0 before the game starts. */
  readonly number: number;
  readonly active: PlayerId;
  readonly extra: boolean;
  /** The phases of this turn in order; extra phases are inserted here (CR 500.8). */
  readonly phases: readonly PhaseKind[];
  readonly phaseIndex: number;
  readonly step: StepKind;
  readonly landsPlayed: Readonly<Record<PlayerId, number>>;
  /** One-shot "you may play an additional land this turn" effects (CR 305.2). */
  readonly extraLandDrops: Readonly<Record<PlayerId, number>>;
  readonly spellsCast: Readonly<Record<PlayerId, number>>;
  /** Activations this turn by key "source#ability" (CR 602.5b, 606.3). */
  readonly activations: Readonly<Record<string, number>>;
  readonly combat: CombatInfo | null;
  /** CR 514.3a: how many cleanup steps this turn has had. */
  readonly cleanupCount: number;
}

/** How the first turn's draw works. "auto" follows CR 103.8a/103.8c from the player count. */
export type FirstDrawRule = "auto" | "startingPlayerSkips" | "nobodySkips";

export interface TurnOptions {
  readonly firstDraw: FirstDrawRule;
  /** CR 402.2: normally seven. */
  readonly defaultMaxHandSize: number;
}

export interface TurnState {
  readonly v: 1;
  /** Seating, clockwise = turn order (CR 101.4 "usually the player seated to the active player's left"). */
  readonly seats: readonly PlayerId[];
  readonly startingPlayer: PlayerId;
  /** CR 800.4: players who have left the game, in the order they left. */
  readonly eliminated: readonly PlayerId[];
  readonly gameOver: boolean;
  /** CR 104.2a; null with gameOver = a draw. */
  readonly winner: PlayerId | null;
  readonly turn: TurnInfo;
  /** The player whose natural (non-extra) turn came last; the next natural turn is the next seat after it. */
  readonly lastNaturalTurn: PlayerId | null;
  readonly turnsTaken: Readonly<Record<PlayerId, number>>;
  /** Who has priority; null while nobody does (untap, cleanup, a turn-based action awaiting a choice). */
  readonly priority: PlayerId | null;
  /** CR 117.4: players who passed since the last action, in order. */
  readonly passed: readonly PlayerId[];
  /** Index 0 = bottom, last = top (CR 405.2). */
  readonly stack: readonly StackObject[];
  readonly pendingTriggers: readonly PendingTrigger[];
  /** CR 603.3b: trigger orders players have submitted (bottom first), kept until the triggers are stacked. */
  readonly triggerOrders: Readonly<Record<PlayerId, readonly string[]>>;
  readonly awaiting: Awaiting | null;
  readonly extraTurns: readonly ExtraTurn[];
  readonly skips: readonly SkipEffect[];
  readonly manaPools: Readonly<Record<PlayerId, ManaAmounts>>;
  /** Mana that doesn't empty (Upwelling, Omnath, Kruphix): per player, the symbols kept, e.g. "G" or "WUBRGC". */
  readonly manaRetention: Readonly<Record<PlayerId, string>>;
  /** Per-player maximum hand size override; null = no maximum (Reliquary Tower). Missing = options default. */
  readonly maxHandSize: Readonly<Record<PlayerId, number | null>>;
  readonly nextId: number;
  readonly options: TurnOptions;
}

/** Something the engine has to apply or show. Every transition returns these in order. */
export type TurnEvent =
  | { readonly type: "gameStart"; readonly startingPlayer: PlayerId }
  | { readonly type: "turnStart"; readonly turn: number; readonly player: PlayerId; readonly extra: boolean }
  | {
      readonly type: "stepStart";
      readonly phase: PhaseKind;
      readonly step: StepKind;
      readonly player: PlayerId;
      /** CR 505.1a: only the first main phase of a turn is precombat. */
      readonly precombatMain?: boolean;
    }
  | { readonly type: "stepEnd"; readonly phase: PhaseKind; readonly step: StepKind }
  | { readonly type: "skipped"; readonly what: SkipTarget; readonly player: PlayerId; readonly rule: string }
  /** CR 502.1–502.3: phasing, day/night, then the active player untaps. */
  | { readonly type: "untap"; readonly player: PlayerId }
  /** CR 504.1 */
  | { readonly type: "draw"; readonly player: PlayerId }
  /** CR 510.1–510.2: combat damage is dealt; firstStrike = the CR 510.4 first-strike step. */
  | { readonly type: "combatDamage"; readonly firstStrike: boolean }
  /** CR 511.3: everything is removed from combat. */
  | { readonly type: "combatEnd" }
  /** CR 514.2: damage removed, "until end of turn" and "this turn" effects end. */
  | { readonly type: "cleanupDamage"; readonly cleanup: number }
  | { readonly type: "manaEmptied"; readonly player: PlayerId; readonly lost: ManaAmounts }
  | { readonly type: "priority"; readonly player: PlayerId }
  | { readonly type: "pushed"; readonly object: StackObject }
  | { readonly type: "resolve"; readonly object: StackObject; readonly illegalTargets: readonly TargetRef[] }
  /** CR 608.2b: every target illegal, so the spell or ability doesn't resolve. */
  | { readonly type: "fizzle"; readonly object: StackObject }
  /** CR 701.6a */
  | { readonly type: "countered"; readonly object: StackObject }
  /**
   * CR 800.4a: the object left the stack because its owner or controller left the game: a card the leaver owns
   * leaves the game; an object not represented by a card (ability, copy) ceases to exist; anything else they
   * controlled is exiled.
   */
  | {
      readonly type: "removedFromStack";
      readonly object: StackObject;
      readonly reason: "playerLeft";
      readonly fate: "leftGame" | "ceasedToExist" | "exiled";
    }
  | { readonly type: "landPlayed"; readonly player: PlayerId }
  | { readonly type: "attackersDeclared"; readonly player: PlayerId; readonly defenders: readonly PlayerId[] }
  | { readonly type: "blockersDeclared"; readonly player: PlayerId }
  | { readonly type: "playerLeft"; readonly player: PlayerId }
  | { readonly type: "gameOver"; readonly winner: PlayerId | null };

export interface TurnResult {
  readonly state: TurnState;
  readonly events: readonly TurnEvent[];
}

/** Context the engine passes into transitions; nothing in it is stored. */
export interface TurnContext {
  /** Hand sizes, used for the CR 514.1 discard count. */
  readonly handSizes?: Readonly<Record<PlayerId, number>>;
  /** CR 608.2b: whether a target is still legal as the object resolves. Missing = all legal. */
  readonly isTargetLegal?: (target: TargetRef, object: StackObject) => boolean;
}

/** A legality verdict: ok, or why not with the rule that says so. */
export type Verdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string; readonly rule: string };

export type Speed = "instant" | "sorcery";
