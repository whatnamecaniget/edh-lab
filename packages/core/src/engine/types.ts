/**
 * Types of the rules engine (T-171): the authoritative game state of the shared pod table, the intents players
 * send, the decisions the engine waits for, the events it logs and the views it sends each seat.
 *
 * Everything here is plain JSON: the host stores the state in IndexedDB and sends each seat only its view.
 */
import type { CompactCard } from "../card.ts";
import type * as Mana from "../rules/mana/types.ts";
import type { GameSetup } from "../rules/setup/types.ts";
import type { TargetSpec } from "../rules/targeting/types.ts";
import type { TurnState } from "../rules/turn/types.ts";
import type { CardView, TableAction, TableCard, TableState, TableView } from "../table/types.ts";

/**
 * - strict: illegal intents are refused with a message and a CR number.
 * - assist: illegal intents come back as a warning (`confirmable: true`); sent again with `confirm: true` they
 *   go through and the log marks them as an override.
 * - off: the pure table (T-141): only manual table actions, concede and undo.
 */
export type RuleMode = "strict" | "assist" | "off";

/** One card of a deck: the real card data plus the printing to show (Scryfall `id`). */
export interface GameCardInput {
  readonly card: CompactCard;
  readonly printingId?: string;
  /** Copies (basic lands); default 1. */
  readonly qty?: number;
}

export interface GameSeatInput {
  readonly name: string;
  /** One commander, or two with partner / background. */
  readonly commanders: readonly GameCardInput[];
  /** The 99 (or 98). */
  readonly cards: readonly GameCardInput[];
}

export interface CreateGameOptions {
  readonly seed: number;
  readonly ruleMode?: RuleMode;
  /** Seat that takes the first turn; otherwise chosen from the seed (CR 103.1). */
  readonly startingSeat?: number;
  /** Skip the Commander deck check (tests, house rules). */
  readonly skipDeckValidation?: boolean;
}

export type CreateGameResult =
  | { readonly ok: true; readonly state: GameState }
  | { readonly ok: false; readonly errors: readonly string[] };

/** A target a player names: a player (seat), a card or permanent (table id), or a stack object. */
export type TargetChoice =
  | { readonly player: number }
  | { readonly card: number }
  | { readonly stack: string };

/** Targets per target spec id ("t0", "t1", ... as the targeting parser numbers them). */
export type TargetChoices = Readonly<Record<string, readonly TargetChoice[]>>;

export type ManaLetter = "W" | "U" | "B" | "R" | "G" | "C";

/** Explicit payment: only these permanents may be tapped or used (the solver still picks colours). */
export interface PaymentChoice {
  readonly sources: readonly number[];
}

export type AttackTargetChoice = { readonly player: number } | { readonly planeswalker: number };

export interface DamageAssignmentChoice {
  readonly target: { readonly card: number } | { readonly player: number };
  readonly amount: number;
}

/** What a player sends. The actor comes from the connection, never from here. */
export type Intent = IntentBody & { readonly confirm?: boolean };

export type IntentBody =
  | { readonly type: "keepHand"; readonly bottom?: readonly number[] }
  | { readonly type: "mulligan" }
  | { readonly type: "pregameAction"; readonly play: readonly { card: number; exile?: readonly number[] }[] }
  | { readonly type: "playLand"; readonly card: number; readonly face?: number }
  | {
      readonly type: "castSpell";
      readonly card: number;
      readonly from?: "hand" | "command" | "exile";
      readonly face?: number;
      readonly targets?: TargetChoices;
      readonly modes?: readonly number[];
      readonly x?: number;
      readonly kicked?: number;
      readonly payment?: PaymentChoice;
      /**
       * Pay an alternative cost instead of the mana cost (CR 118.9, 601.2b): the card's evoke (702.74a), overload
       * (702.96a), "rather than pay this spell's mana cost" or "without paying its mana cost" cost, when the
       * engine can pay it (CastHint.alternatives); otherwise a manual cost window (assist).
       */
      readonly alternativeCost?: boolean;
      /** Cards from your hand exiled to pay the alternative cost (Force of Will's blue card; T-182b). */
      readonly exile?: readonly number[];
      /** Cards from your graveyard exiled for delve (CR 702.66a); without it auto-pay picks the oldest. */
      readonly delve?: readonly number[];
      readonly faceDown?: boolean;
    }
  | {
      readonly type: "activateAbility";
      readonly card: number;
      readonly ability: number;
      readonly targets?: TargetChoices;
      readonly x?: number;
      readonly payment?: PaymentChoice;
      /** Mana types for "add one mana of any color" style abilities, in order. */
      readonly mana?: readonly ManaLetter[];
    }
  | { readonly type: "passPriority" }
  | {
      readonly type: "declareAttackers";
      readonly attackers: readonly { card: number; target: AttackTargetChoice }[];
    }
  | {
      readonly type: "declareBlockers";
      readonly blockers: readonly { card: number; attackers: readonly number[] }[];
    }
  | {
      readonly type: "assignCombatDamage";
      readonly assignments: Readonly<Record<string, readonly DamageAssignmentChoice[]>>;
    }
  | { readonly type: "answerDecision"; readonly decision: string; readonly answer: DecisionAnswer }
  | { readonly type: "manual"; readonly action: TableAction }
  | { readonly type: "requestManual"; readonly reason?: string }
  /**
   * T-193: in a manual window (or with the rules off), make a permanent a creature: "becomes a P/T creature
   * [with haste] in addition to its other types" (Earthbend, Awaken, animate-land effects). `counters`: +1/+1
   * counters to put on it; `until`: "leaves" (no end) or "turn" (until end of turn); `returns`: Earthbend's
   * "when it dies or is put into exile, return it to the battlefield tapped under your control" (CR 701.66a).
   */
  | {
      readonly type: "animate";
      readonly card: number;
      readonly power: number;
      readonly toughness: number;
      readonly haste?: boolean;
      readonly counters?: number;
      readonly until?: "leaves" | "turn";
      readonly returns?: boolean;
    }
  | { readonly type: "concede" }
  | { readonly type: "requestUndo" }
  | { readonly type: "answerUndo"; readonly accept: boolean }
  /** The requester withdraws their undo request. */
  | { readonly type: "cancelUndo" }
  /**
   * A seat that can't vote (disconnected, skipped) abstains, which declines the request. Only the host session
   * may send it: `submit` refuses it unless `SubmitOptions.host` is true (never set it for a relayed message).
   */
  | { readonly type: "abstainUndo"; readonly seat: number }
  | { readonly type: "setAutoPass"; readonly on: boolean; readonly stops?: Partial<AutoPassStops> }
  /** Stop at this seat's next priority whatever the auto-pass settings (to reach manual or unread actions). */
  | { readonly type: "holdPriority" };

/**
 * Where auto-pass stops for a seat (when it is on). A stop happens only at one of these points and only if the
 * seat has something to do there (a land, a castable spell, an activatable ability).
 */
export interface AutoPassStops {
  /** Your own main phases. Default on. */
  readonly ownMain: boolean;
  /** Something is on the stack (a spell or ability to respond to). Default on. */
  readonly stack: boolean;
  /** An opponent's end step. Default on. */
  readonly opponentEndStep: boolean;
  /** The declare attackers step of any combat with attackers. Default on. */
  readonly attackers: boolean;
  /** Every priority while you have something castable (the old behaviour). Default off. */
  readonly always: boolean;
  /** Abilities the engine can't read (resolved by hand) count as something to do. Default on. */
  readonly manualOptions: boolean;
}

export const DEFAULT_STOPS: AutoPassStops = {
  ownMain: true,
  stack: true,
  opponentEndStep: true,
  attackers: true,
  always: false,
  manualOptions: true,
};

export type IntentType = IntentBody["type"];

export type DecisionAnswer =
  | { readonly done: true }
  | { readonly keep: number }
  | { readonly move: boolean }
  | { readonly cards: readonly number[] }
  | { readonly order: readonly string[] }
  | { readonly targets: TargetChoices }
  | { readonly auto: true }
  | { readonly assignments: Readonly<Record<string, readonly DamageAssignmentChoice[]>> }
  | { readonly effect: EffectAnswer };

/**
 * A choice an effect runtime asks for while a spell or ability resolves (T-172): scry, surveil, search, look at
 * the top cards, choose objects, choose mana, "you may", "unless … pays", modes, CR 903.9b, a confirmation.
 * Card ids are table ids the deciding seat may see (the engine opens a look at a library for them).
 */
export interface EffectPrompt {
  readonly type:
    | "scry"
    | "surveil"
    | "search"
    | "dig"
    | "choose"
    | "mana"
    | "optional"
    | "unless"
    | "pay"
    | "modes"
    | "commanderZone"
    | "confirm";
  /** Plain-English prompt (may quote the ability text; never names a card hidden from another seat). */
  readonly text: string;
  /** Cards looked at, in library order (scry, surveil, dig). */
  readonly cards?: readonly number[];
  /** Cards that may be chosen (search, dig, choose). */
  readonly candidates?: readonly number[];
  readonly min?: number;
  readonly max?: number;
  /** Mana symbols to choose from (mana) or mode texts (modes). */
  readonly options?: readonly string[];
  /** How many mana symbols to choose (mana). */
  readonly count?: number;
  /** The cost to pay (unless, pay). */
  readonly cost?: string;
  /** unless / pay: whether the seat can pay the cost now (answering yes otherwise is refused). */
  readonly payable?: boolean;
  /** What the choice is for (choose: "Sacrifice", "Discard", …; search: "hand", "battlefield", …). */
  readonly purpose?: string;
  /** dig: where the cards that are not taken go, in the order shown. */
  readonly rest?: "top" | "bottom" | "graveyard";
}

/** The answer to an effect prompt; which fields count depends on the prompt type. */
export interface EffectAnswer {
  /** scry / surveil / dig: the cards to keep on top, top first (the rest go to the bottom or graveyard). */
  readonly top?: readonly number[];
  /** search / dig / choose: the chosen cards (search to "split": the first goes onto the battlefield). */
  readonly chosen?: readonly number[];
  /** mana: the symbols chosen, e.g. "{G}{G}". */
  readonly mana?: string;
  /** optional, unless, pay, commanderZone, confirm. unless / pay: true = pay the cost now. */
  readonly yes?: boolean;
  /** modes: chosen mode indexes. */
  readonly modes?: readonly number[];
}

/** A cost modifier from a static ability (CR 601.2f), as data the engine applies to matching spells. */
export interface CostModData {
  /** Seats whose spells it applies to. */
  readonly seats: readonly number[];
  readonly kind: "increase" | "reduce";
  readonly mana: string;
  /** The spell must have all of these card types / at least one of these / none of these. */
  readonly types?: readonly string[];
  readonly anyTypes?: readonly string[];
  readonly notTypes?: readonly string[];
  /** The spell must have at least one of these colours, WUBRG letters ("Green spells you cast", T-180). */
  readonly colours?: string;
  /** Only this table card ("This spell costs {1} less for each …", a self cost reduction). */
  readonly card?: number;
  readonly source: string;
}

/**
 * Continuous effects an effect runtime computed (T-172; CR 613 layers 6 and 7c only): power/toughness changes
 * and granted keywords per permanent, cost modifiers and flash grants. The engine reads them; absent = none.
 */
export interface ContinuousMods {
  /** Table id → power/toughness change. */
  readonly pt: Readonly<Record<string, { readonly power: number; readonly toughness: number }>>;
  /** Table id → keywords granted (lower case: "flying", "trample"). */
  readonly keywords: Readonly<Record<string, readonly string[]>>;
  readonly costs: readonly CostModData[];
  /** CR 702.8a: spells these seats may cast as though they had flash (types as in CostModData). */
  readonly flash: readonly Omit<CostModData, "kind" | "mana">[];
  /** T-193, layer 4 (CR 613.1d): table id → card types a static ability adds ("artifacts are lands"). */
  readonly types?: Readonly<Record<string, readonly string[]>>;
  /** CR 615.1: all combat damage this turn is prevented (Fog, Holy Day; T-180). */
  readonly preventCombatDamage?: boolean;
}

/** Why a manual-resolution window is open. */
export type ManualReason =
  /** A spell or ability resolves and its text isn't automated. */
  | "resolve"
  /** A cost the engine can't pay by itself (sacrifice a creature, discard, an alternative cost). */
  | "cost"
  /** A permanent entered with a choice or replacement the engine doesn't model ("enters tapped unless"). */
  | "enter"
  /** The player asked for one (the "resolve manually" button). */
  | "request";

interface DecisionBase {
  readonly id: string;
  /** The seat that must decide. */
  readonly seat: number;
  readonly cr?: string;
  /** Short plain-English prompt. Never names a card the other seats can't see. */
  readonly title: string;
}

export type Decision =
  | (DecisionBase & {
      readonly kind: "manual";
      readonly reason: ManualReason;
      /** The rules text to carry out by hand. */
      readonly text: string;
      readonly card?: { readonly id: number; readonly name: string };
      readonly stack?: string;
      readonly targets?: TargetChoices;
      /** T-182a: libraries searched by hand in this window (one search each, CR 701.23a). */
      readonly searched?: readonly number[];
    })
  | (DecisionBase & { readonly kind: "legend"; readonly name: string; readonly options: readonly number[] })
  | (DecisionBase & {
      readonly kind: "commanderZone";
      readonly card: number;
      readonly from: "graveyard" | "exile";
    })
  | (DecisionBase & { readonly kind: "discard"; readonly count: number })
  /**
   * A choice asked by the effect runtime while `stack` resolves (T-172), or (`entering`, T-183a) by the engine
   * for a permanent's own entering replacement (CR 614.12a): pay 2 life, reveal a card, choose a colour.
   */
  | (DecisionBase & {
      readonly kind: "effect";
      readonly prompt: EffectPrompt;
      readonly stack?: string;
      readonly entering?: EnteringMark;
    })
  | (DecisionBase & {
      readonly kind: "orderTriggers";
      readonly triggers: readonly { readonly id: string; readonly name: string }[];
    })
  | (DecisionBase & {
      readonly kind: "triggerTargets";
      readonly stack: string;
      readonly specs: readonly TargetSpecHint[];
      /**
       * T-182b: new targets for a copy of a spell (CR 707.10c). Its current targets may be kept as they are, even
       * if illegal (answer with `current`); new ones must be legal.
       */
      readonly copy?: boolean;
      readonly current?: TargetChoices;
    })
  | (DecisionBase & {
      readonly kind: "combatDamage";
      readonly step: "first-strike" | "regular";
      readonly attackers: readonly {
        readonly card: number;
        readonly power: number;
        readonly blockers: readonly number[];
        readonly trample: boolean;
        readonly suggested: readonly DamageAssignmentChoice[];
      }[];
    });

export type DecisionKind = Decision["kind"];

/** A target spec with every legal choice right now (for the UI and for validation hints). */
export interface TargetSpecHint {
  readonly id: string;
  readonly text: string;
  readonly min: number;
  readonly max: number | null;
  readonly candidates: readonly TargetChoice[];
  /** T-183b: "X target creatures" (exactly X) / "up to X targets": the count follows the X announced (CR 601.2c). */
  readonly variable?: "X" | "upToX";
}

/** One line of the game log. Text is public: it never names a card hidden from any seat. */
export interface GameEvent {
  readonly seq: number;
  readonly turn: number;
  readonly kind: string;
  readonly text: string;
  readonly seat?: number;
  readonly cr?: string;
  /** An assist-mode override or a manual table action. */
  readonly override?: boolean;
}

/** How a spell or ability on the stack was put there (turn module ids, "s12"). */
export interface StackDetail {
  readonly id: string;
  readonly kind: "spell" | "ability";
  readonly abilityKind?: "activated" | "triggered" | "loyalty";
  /** Spell: its card on the table stack. Ability: the permanent or card it comes from. */
  readonly card: number;
  readonly oracleId: string;
  readonly controller: number;
  readonly name: string;
  readonly text: string;
  readonly face: number;
  readonly ability?: number;
  readonly targets: TargetChoices;
  readonly modes: readonly number[];
  readonly x: number;
  readonly kicked: number;
  readonly from: "hand" | "command" | "battlefield" | "trigger" | "other" | "exile";
  readonly commander: boolean;
  /** How it resolves: a permanent entering, a known engine effect, or by hand. */
  readonly effect: "permanent" | "manual" | "equip" | "attach";
  readonly payment?: PaymentRecord;
  readonly override?: boolean;
  /** Abilities and triggers: the target specs they were announced with (expanded). */
  readonly specs?: readonly TargetSpec[];
  /** Triggers: what the runtime attached to the trigger instance (plain JSON, T-172). */
  readonly data?: unknown;
  /** T-182b: the alternative cost it was cast for (CR 118.9): evoke (702.74a), overload (702.96a), other. */
  readonly alternative?: AlternativeCostKind;
  /**
   * T-182b: a copy of a spell (CR 707.10): no card of its own (`card` is the copied spell's card, for its
   * characteristics); it ceases to exist when it leaves the stack (707.10a).
   */
  readonly copy?: boolean;
  /** T-182b: colours a copy effect gave it ("except that the copy is red", Fork; CR 707.9b). */
  readonly colours?: string;
}

/** Kinds of alternative cost the engine pays (T-182b, CR 118.9). */
export type AlternativeCostKind = "evoke" | "overload" | "alternative" | "free";

export interface PaymentRecord {
  readonly cost: string;
  readonly tapped: readonly number[];
  readonly sacrificed: readonly number[];
  readonly life: number;
  readonly mana: readonly ManaLetter[];
}

/** Engine-only facts about a permanent (the table has no room for them). Keyed by table card id. */
export interface PermanentInfo {
  readonly controller: number;
  /** Tick at which it came under this controller (summoning sickness, CR 302.6). */
  readonly since: number;
  /** Face up (0 = front; MDFC back face played, transformed). */
  readonly face: number;
  /** Damage marked this turn (CR 120.3e). */
  readonly damage: number;
  /** Dealt damage by a deathtouch source since the last SBA check (CR 704.5h). */
  readonly deathtouched: boolean;
  /**
   * The permanent has had loyalty counters: when the last one is removed (the table drops a counter kind at 0)
   * its loyalty is 0, not unknown, and it goes to the graveyard (CR 704.5i, 306.5c).
   */
  readonly hadLoyalty?: boolean;
  /**
   * T-193: effects that make it a creature ("becomes a 0/0 land creature with haste", Earthbend, Awaken, the
   * manual "make a creature" action), oldest first. They end when it leaves the battlefield (CR 400.7, 611.2a)
   * or, "until end of turn", in the cleanup step (CR 514.2).
   */
  readonly animations?: readonly Animation[];
  /** T-193, CR 601.2h: the total mana spent to cast it (a permanent spell that resolved). */
  readonly manaSpent?: number;
  /**
   * T-183a, CR 614.12: what its controller chose as it entered ("As this land enters, choose a color"): a WUBRG
   * letter, a creature, card or basic land type, or a seat.
   */
  readonly chosen?: ChosenAsEntered;
}

/** T-183a: the answers to a permanent's "as it enters, choose …" replacements (CR 614.12). */
export interface ChosenAsEntered {
  readonly colour?: string;
  readonly creatureType?: string;
  readonly cardType?: string;
  readonly basicLandType?: string;
  readonly player?: number;
}

/**
 * T-183a: an engine prompt for a permanent's entering replacement (CR 614.12a): the permanent, the step of its
 * entering choices being asked, and whether its "enters" event (held back until the choices are made, so "enters
 * tapped" and "enters untapped" triggers see the result) is a land's.
 */
export interface EnteringMark {
  readonly card: number;
  readonly step: number;
  readonly land: boolean;
  /** The "enters" event was held back and fires when the last choice is made. */
  readonly held: boolean;
  /** Permanents put onto the battlefield at the same time (CR 614.12: a condition doesn't count them). */
  readonly together?: readonly number[];
}

/**
 * T-193: one effect that makes a permanent a creature: card types added (layer 4, CR 613.1d), base power and
 * toughness set (layer 7b, CR 613.4b), keywords gained (layer 6, CR 613.1f). Counters and pumps still apply on
 * top (layer 7c-d). It isn't a copiable value (CR 707.2): a copy of the permanent is a plain copy.
 */
export interface Animation {
  /** Card types it gains in addition to its other types ("Creature"). */
  readonly types: readonly string[];
  /** Base power and toughness it gets; absent: unchanged. */
  readonly power?: number;
  readonly toughness?: number;
  /** Keywords it gains, lower case ("haste"). */
  readonly keywords: readonly string[];
  /** "leaves": for as long as it stays on the battlefield; "turn": until the end of turn `turn`. */
  readonly until: "leaves" | "turn";
  /** The turn number it was made in. */
  readonly turn: number;
  /** Timestamp (CR 613.7): a later base P/T wins. */
  readonly tick: number;
  /** What did it, for the log ("Earthbend 2", "Badgermole Cub", "by hand"). */
  readonly source: string;
  /**
   * CR 701.66a (Earthbend): "When that land dies or is put into exile, return it to the battlefield tapped under
   * your control": the seat it returns under.
   */
  readonly returnTo?: number;
}

export interface CombatRecord {
  readonly attacks: readonly { readonly card: number; readonly target: AttackTargetChoice }[];
  readonly blocks: readonly { readonly card: number; readonly attackers: readonly number[] }[];
  /** CR 510.4: creatures that dealt first-strike damage. */
  readonly firstStrikeDealers: readonly number[];
  /** A damage step waiting for the attacking player's division (CR 510.1c). */
  readonly pendingStep: "first-strike" | "regular" | null;
}

export interface UndoEntry {
  readonly actor: number;
  readonly label: string;
  /** T-141 undo entries the step added (taken back one by one). */
  readonly tableEntries: number;
  readonly tableTurn: number;
  readonly tableActive: number;
  readonly snapshot: GameSnapshot;
}

/** Everything but the table, the card data, the log and the undo machinery. */
export type GameSnapshot = Omit<GameState, "table" | "cards" | "log" | "history" | "undoRequest" | "seq">;

export interface UndoRequest {
  readonly by: number;
  readonly label: string;
  readonly approvals: readonly number[];
}

export interface GameResult {
  readonly winner: number | null;
  readonly reason: string;
}

export interface LeftInfo {
  readonly reason: "life" | "empty-library" | "poison" | "commander-damage" | "conceded";
  readonly turn: number;
  readonly cr: string;
}

export interface GameState {
  readonly v: 1;
  readonly ruleMode: RuleMode;
  readonly seed: number;
  readonly phase: "setup" | "playing" | "ended";
  readonly names: readonly string[];
  /** Mulligans and opening-hand actions (T-164); null once the game has started. */
  readonly setup: GameSetup | null;
  /** During setup: table card id → setup card id. */
  readonly setupIds: Readonly<Record<string, string>>;
  readonly table: TableState;
  /** Turn structure, priority and the stack (T-161); null during setup. */
  readonly turn: TurnState | null;
  /** Card data for every card in the game, by oracle id. */
  readonly cards: Readonly<Record<string, CompactCard>>;
  /** Printing ids by "seat:oracleId". */
  readonly printings: Readonly<Record<string, string>>;
  readonly permanents: Readonly<Record<string, PermanentInfo>>;
  readonly stack: Readonly<Record<string, StackDetail>>;
  /** First come, first decided. */
  readonly decisions: readonly Decision[];
  readonly combat: CombatRecord | null;
  /** Floating mana per seat (CR 106.4). */
  readonly pools: readonly Mana.ManaPoolState[];
  readonly autoPass: readonly boolean[];
  /** Per seat: where auto-pass stops (missing in older states: DEFAULT_STOPS). */
  readonly autoPassStops?: readonly AutoPassStops[];
  /** Per seat: stop at the next priority regardless (holdPriority). */
  readonly holds?: readonly boolean[];
  readonly left: readonly (LeftInfo | null)[];
  readonly result: GameResult | null;
  /** Monotonic counter used as a timestamp. */
  readonly tick: number;
  /** Tick at which each seat's most recent turn began (CR 302.6). */
  readonly turnStarts: readonly (number | null)[];
  /** Commander card ids in graveyards or exile at the last SBA check (CR 903.9a "since the last check"). */
  readonly commandersSeen: readonly number[];
  readonly nextDecision: number;
  readonly seq: number;
  readonly log: readonly GameEvent[];
  readonly history: readonly UndoEntry[];
  readonly undoRequest: UndoRequest | null;
  /** Plain-JSON state owned by the effect runtime (pending effect decisions, durations); never in a view. */
  readonly runtimeData?: unknown;
  /**
   * T-193, CR 701.65a: airbended cards in exile (table id → owner seat): their owner may cast them for {2} rather
   * than their mana cost for as long as they remain exiled (ids change when they leave, CR 400.7).
   */
  readonly airbended?: Readonly<Record<string, number>>;
  /**
   * T-193, CR 603.7: delayed triggered abilities waiting for a step ("transform ~ at the beginning of the next
   * upkeep"): `whose` "next" is any player's, "yourNext" its controller's. `data` is what the runtime resolves.
   */
  readonly delayed?: readonly DelayedTrigger[];
  /**
   * T-193: combat phases in which only land creatures can attack (Bumi, Unleashed): turn number and combat index
   * (0: the turn's first combat, as `combats` counts them).
   */
  readonly landAttackOnly?: readonly { readonly turn: number; readonly combat: number }[];
  /** Continuous effects the effect runtime computed (T-172); absent with the default runtime. */
  readonly mods?: ContinuousMods;
  /** T-182b: this turn's combat phases (CR 500.8, 506.1); absent before the first one. */
  readonly combats?: CombatLog;
  /**
   * T-183b, CR 608.2h: permanents as they last existed on the battlefield (by their battlefield table id), kept
   * while a spell or ability on the stack or waiting to go there comes from them: a source sacrificed to pay a
   * cost (Culling Dais), an Aura put into a graveyard before its trigger resolves (Private Research).
   */
  readonly lastKnown?: Readonly<Record<string, TableCard>>;
}

/**
 * T-182b: the combat phases of the current turn: how many began, and the creatures declared as attackers in
 * each (index 0: the first combat). "Attacked this turn" and "for the first time each turn" read it.
 */
export interface CombatLog {
  readonly turn: number;
  readonly attacked: readonly (readonly number[])[];
}

export interface EngineError {
  readonly code: EngineErrorCode;
  readonly message: string;
  readonly cr?: string;
  /** assist mode: send the intent again with `confirm: true` to override. */
  readonly confirmable?: boolean;
}

export const ENGINE_ERRORS = [
  "bad-intent",
  "not-seated",
  "left-game",
  "game-over",
  "not-now",
  "no-card",
  "wrong-zone",
  "not-yours",
  "no-priority",
  "timing",
  "land-drop",
  "cost",
  "target",
  "mode",
  "attack",
  "block",
  "damage",
  "decision",
  "not-automated",
  "manual-only",
  "undo",
  "table",
  "internal",
] as const;
export type EngineErrorCode = (typeof ENGINE_ERRORS)[number];

export type SubmitResult =
  | { readonly ok: true; readonly state: GameState; readonly events: readonly GameEvent[] }
  | { readonly ok: false; readonly error: EngineError };

// ---------------------------------------------------------------------------------------------------- views

export interface StackItemView {
  readonly id: string;
  /** The object is resolving right now (a manual window may be open for it). */
  readonly resolving: boolean;
  readonly kind: "spell" | "ability";
  readonly controller: number;
  readonly name: string;
  readonly text: string;
  readonly card: CardView | null;
  readonly source: number;
  readonly targets: TargetChoices;
  readonly x: number;
}

export interface TurnView {
  readonly number: number;
  readonly active: number;
  readonly phase: string;
  readonly step: string;
  readonly priority: number | null;
  readonly landsPlayed: number;
  readonly extra: boolean;
}

export interface DecisionView {
  readonly id: string;
  readonly seat: number;
  readonly kind: DecisionKind;
  readonly title: string;
  readonly cr?: string;
  /** The full decision, only in the deciding seat's own view (manual windows are public). */
  readonly detail: Decision | null;
}

export interface CastHint {
  readonly card: number;
  /** T-193: "exile" for an airbended card (CR 701.65a). */
  readonly from: "hand" | "command" | "exile";
  readonly face: number;
  readonly name: string;
  readonly cost: string;
  readonly castable: boolean;
  readonly reasons: readonly string[];
  readonly targets: readonly TargetSpecHint[];
  /** Mode choice (CR 700.2), when the spell is modal. */
  readonly modes?: {
    readonly min: number;
    readonly max: number;
    readonly texts: readonly string[];
    /** Target specs (with legal choices) of each mode on its own. */
    readonly targets: readonly (readonly TargetSpecHint[])[];
    /** Modes that have legal targets now (CR 700.2a). */
    readonly legal: readonly number[];
  };
  readonly hasX: boolean;
  /** Permanents auto-pay would tap. */
  readonly preview: readonly number[];
  /** T-182b: alternative costs the engine can pay (send `alternativeCost: true`, and `exile` when asked). */
  readonly alternatives?: readonly AlternativeCostHint[];
}

/** An alternative cost of a spell (CR 118.9) the engine pays itself (T-182b). */
export interface AlternativeCostHint {
  readonly kind: AlternativeCostKind;
  /** The card's line ("Evoke {2}{U}", "You may pay 1 life and exile a blue card …"). */
  readonly text: string;
  /** Total mana to pay with this cost, commander tax and cost changes included ("{2}{U}", "{0}"). */
  readonly cost: string;
  readonly life: number;
  /** Cards from your hand to exile: how many, which kind, and the ones that qualify now. */
  readonly exile?: { readonly count: number; readonly what: string; readonly candidates: readonly number[] };
  readonly castable: boolean;
  readonly reasons: readonly string[];
  /** Overload: the spell has no targets (CR 702.96b). */
  readonly untargeted?: boolean;
}

export interface AbilityHint {
  readonly card: number;
  readonly ability: number;
  readonly kind: "mana" | "loyalty" | "activated" | "manual";
  readonly text: string;
  /** The cost before the colon ("+1", "{2}, {T}"). */
  readonly cost: string;
  readonly activatable: boolean;
  readonly reasons: readonly string[];
  readonly targets: readonly TargetSpecHint[];
  readonly hasX: boolean;
}

export interface LegalIntents {
  readonly seat: number;
  /** The seat must do something before the game can go on. */
  readonly mustAct: boolean;
  readonly setup: {
    readonly mulligan: boolean;
    readonly keep: boolean;
    readonly bottom: number;
    readonly pregame: readonly { readonly card: number; readonly name: string; readonly exile: number }[];
  } | null;
  readonly pass: boolean;
  readonly lands: readonly { readonly card: number; readonly face: number; readonly name: string }[];
  readonly casts: readonly CastHint[];
  readonly abilities: readonly AbilityHint[];
  readonly attack: {
    readonly candidates: readonly {
      readonly card: number;
      readonly targets: readonly AttackTargetChoice[];
    }[];
  } | null;
  readonly block: {
    readonly candidates: readonly { readonly card: number; readonly attackers: readonly number[] }[];
  } | null;
  readonly decisions: readonly Decision[];
  /** Inside a manual window (or 'off' mode): raw table actions are allowed. */
  readonly manual: boolean;
  readonly requestManual: boolean;
  readonly concede: boolean;
  readonly undo: { readonly request: boolean; readonly answer: boolean; readonly cancel?: boolean };
  /** holdPriority is useful now (auto-pass would skip this seat's next priority). */
  readonly hold?: boolean;
}

/** T-193: a delayed triggered ability (CR 603.7) the engine puts on the stack when its step begins. */
export interface DelayedTrigger {
  readonly step: "upkeep" | "end";
  readonly whose: "next" | "yourNext";
  readonly controller: number;
  readonly source: number;
  readonly name: string;
  readonly text: string;
  readonly oracleId: string;
  readonly data: unknown;
}

/** T-193: what an animation effect made of a permanent (see `GameView.animated`). */
export interface AnimatedView {
  readonly types: readonly string[];
  readonly power: number | null;
  readonly toughness: number | null;
  readonly keywords: readonly string[];
  /** It returns to the battlefield when it dies or is exiled (Earthbend, CR 701.66a). */
  readonly returns: boolean;
  /** Until end of turn only. */
  readonly endOfTurn: boolean;
}

export interface GameView {
  readonly you: number;
  readonly ruleMode: RuleMode;
  readonly phase: GameState["phase"];
  readonly names: readonly string[];
  readonly table: TableView;
  readonly setup: {
    readonly phase: string;
    readonly startingSeat: number;
    readonly waitingOn: number | null;
    readonly kept: readonly boolean[];
    readonly mulligans: readonly number[];
  } | null;
  readonly turn: TurnView | null;
  readonly stack: readonly StackItemView[];
  readonly decisions: readonly DecisionView[];
  readonly combat: CombatRecord | null;
  /**
   * T-193: permanents an effect made a creature (public): table id → its types, base power and toughness
   * (counters not included) and the keywords it gained. Absent when there are none.
   */
  readonly animated?: Readonly<Record<string, AnimatedView>>;
  readonly pools: readonly string[];
  readonly left: readonly (LeftInfo | null)[];
  readonly result: GameResult | null;
  readonly autoPass: boolean;
  /** The viewer's auto-pass stops (null for spectators). */
  readonly autoPassStops?: AutoPassStops | null;
  readonly undoRequest: UndoRequest | null;
  readonly log: readonly GameEvent[];
  readonly legal: LegalIntents | null;
}
