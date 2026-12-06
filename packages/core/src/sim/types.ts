/**
 * Shared types for the goldfish simulator (F7). Everything here is plain data and structured-cloneable,
 * so a compiled deck and game records can cross the Web Worker boundary.
 */

/** Bit set of mana types: W 1, U 2, B 4, R 8, G 16, colourless mana (C) 32. */
export type ColourMask = number;

/** The `ColourMask` bit of each mana type. */
export const MANA = { W: 1, U: 2, B: 4, R: 8, G: 16, C: 32 } as const;

/**
 * A parsed mana cost. Every symbol lands in exactly one field: numbers and {S} in `generic`, {X} in `x`,
 * {C} in `colourless`, coloured and hybrid symbols in `pips`, {2/W}-style symbols in `twoBrid`, and
 * Phyrexian symbols in `phyrexian`.
 */
export interface ManaCost {
  /** Mana value (CR 202.3): X counts 0, {2/W} counts 2. */
  mv: number;
  /** Generic mana from numerical symbols, plus {S} (snow sources are not tracked). */
  generic: number;
  /** Number of variable symbols ({X}, {Y}, {Z}). */
  x: number;
  /** Number of {C} symbols: each needs one colourless mana (CR 107.4c). */
  colourless: number;
  /** One mask per coloured or hybrid symbol: the mana types that can pay it ({W/U} = W|U, {C/W} = C|W). */
  pips: number[];
  /** One mask per monocoloured hybrid symbol such as {2/W}: one mana of that colour or two generic. */
  twoBrid: number[];
  /** One mask per Phyrexian symbol ({G/P} = G, {G/U/P} = G|U): one mana of those colours or 2 life. */
  phyrexian: number[];
}

export type CardKind = "land" | "creature" | "permanent" | "spell";

export type TutorFilter = "any" | "creature" | "artifact" | "enchantment" | "instant" | "sorcery" | "land";

/** Bit set of card types (CR 205.2a); kindred is not tracked. */
export type CardTypeMask = number;

/** The `CardTypeMask` bit of each card type. */
export const CARD_TYPE = {
  artifact: 1,
  creature: 2,
  enchantment: 4,
  instant: 8,
  land: 16,
  planeswalker: 32,
  sorcery: 64,
  battle: 128,
} as const;

/** What the simulator knows about one card. Filled by `profileCard` (T-051); declared here. */
export interface CardProfile {
  oid: string;
  name: string;
  kind: CardKind;
  cost: ManaCost;
  /**
   * A land: colours it taps for, mana per tap, when it enters tapped, and what it fetches (fetch lands).
   * `tapped: "unless"` (CR 614.1d) always comes with exactly one condition, `otherLands` or `opponentsMin`;
   * "never" and "always" come with neither.
   */
  land?: {
    colours: ColourMask;
    amount: number;
    tapped: "never" | "always" | "unless";
    fetch?: ColourMask;
    /**
     * With `tapped: "unless"`: the land enters untapped iff the number of OTHER lands you control as it
     * enters is in [min, max], both inclusive. max 99 means no upper bound (99, not Infinity, keeps the
     * profile JSON-safe). Check lands and snarls [1, 99], battle and slow lands [2, 99], fast lands and
     * Starting Town [0, 2], threshold lands such as Mystic Sanctuary [3, 99], "If you control two or more
     * other lands, this land enters tapped" [0, 1].
     */
    otherLands?: [number, number];
    /**
     * With `tapped: "unless"`: the land enters untapped iff the game has at least this many opponents
     * (`GoldfishOptions.opponents`). Crowd lands ("unless you have two or more opponents") have 2.
     */
    opponentsMin?: number;
    /**
     * Basic land types of the card (Forest G, Island U…; Breeding Pool G|U), for fetches and land searches.
     * Filled by `compileDeck` (T-055) from the front-face type line; absent = none.
     */
    types?: ColourMask;
    /** A basic land card (CR 205.4c). Filled by `compileDeck` (T-055); absent = not basic. */
    basic?: boolean;
  };
  /**
   * A nonland mana source: rocks, dorks (`sick`), rituals and Treasure makers (`once`). With `treasure`
   * the card creates `amount` Treasure tokens as it resolves (CR 111.10a): single-use mana of `colours`
   * that is ready at once and stays on the battlefield across turns until spent; the card itself is then
   * not a mana source. Absent `treasure`, a spell with `mana` is a ritual (its mana lasts this phase only).
   */
  mana?: { amount: number; colours: ColourMask; sick: boolean; once: boolean; treasure?: boolean };
  /** Land ramp: lands put onto the battlefield and into hand; `types` 0 = any basic. */
  rampLands?: { battlefield: number; tapped: boolean; hand: number; types: ColourMask };
  draw?: { onCast: number; perTurn: number };
  extraLandDrops?: number;
  /**
   * A tutor. `filter` reads the profile kind (see engine.ts). `mask` narrows it by card type (CR 205.2a):
   * the found card must have at least one of the types in `mask`, or every one of them with `maskAll`
   * ("an artifact creature card" = artifact | creature with `maskAll`). Absent `mask` = no narrowing.
   */
  tutor?: {
    filter: TutorFilter;
    to: "hand" | "battlefield" | "top";
    mask?: CardTypeMask;
    maskAll?: boolean;
  };
  /**
   * Card types of the card (front face), for tutor masks. Absent = read from `kind`: land, creature,
   * spell = instant or sorcery, permanent = artifact, enchantment, planeswalker or battle.
   */
  cardTypes?: CardTypeMask;
  power: number;
  haste: boolean;
  /** Where the behaviour came from: Oracle text patterns, a hand model, or nothing. */
  source: "text" | "model" | "none";
  /** Roles the card has that the simulator does not model (e.g. "removal"). */
  unmodelled: string[];
}

export interface CompiledCombo {
  id: string;
  /** Profile indices of the pieces. */
  pieces: number[];
  win: "table" | "one" | null;
}

export interface ProfileCoverage {
  modelled: number;
  textOnly: number;
  unmodelled: { oid: string; name: string; roles: string[] }[];
}

/** A deck compiled once for many games: plain data, structured-cloneable. */
export interface CompiledDeck {
  profiles: CardProfile[];
  /** The library as profile indices: 99 (98 with partners), basics repeated. Commanders are not in it. */
  library: Uint16Array;
  /** Profile indices of the commander(s), which start in the command zone (CR 903.6). */
  commanders: number[];
  identity: ColourMask;
  combos: CompiledCombo[];
  coverage: ProfileCoverage;
  warnings: string[];
}

/**
 * Deterministic London mulligan policy. Keep iff the lands in the drawn seven are in
 * [minLands, maxLands]; the last allowed attempt is always kept. When bottoming, a land goes while lands in
 * hand exceed `bottomLandsAbove`, otherwise the highest mana value nonland, otherwise a land.
 */
export interface MulliganRule {
  minLands: number;
  maxLands: number;
  /** Mulligans allowed, the free one included (clamped so the hand never goes below zero cards). */
  maxMulligans: number;
  /** CR 103.5c: in multiplayer the first mulligan is free. */
  freeFirst: boolean;
  bottomLandsAbove: number;
  /**
   * Keep only with at least this many nonland cards in the seven whose mana value is at most the lands in
   * the seven plus one (absent or 0 = no such requirement). A play-policy decision (T-113).
   */
  minPlays?: number;
}

export interface GoldfishOptions {
  games: number;
  seed: number;
  /** Turns per game, 1..20 (default 10). */
  maxTurns: number;
  mulligan: MulliganRule;
  /** Draw on turn 1 (default true: CR 103.8c, no player skips the first draw in multiplayer). */
  firstDraw: boolean;
  /** Goldfish opponents to kill (default 1). */
  opponents: 1 | 3;
  /** Turns on which the commander is removed (default []). */
  commanderRemovedOnTurns: number[];
}

/** 0 none, 1 combat damage, 2 commander damage, 3 combo. */
export type KillCause = 0 | 1 | 2 | 3;

/**
 * The outcome of one game. Preallocated once per worker and reused (`resetGameRecord`). Per-turn arrays
 * have length maxTurns and are indexed by turn − 1 (index 0 = end of turn 1). Turn fields use 0 = never.
 */
export interface GameRecord {
  /** Mulligans taken, the free one included. */
  mulligans: number;
  /** Cards in the kept hand after bottoming. */
  handSize: number;
  /** Lands in the kept hand after bottoming. */
  openingLands: number;
  landsInPlay: Uint8Array;
  manaAvailable: Uint8Array;
  manaSpent: Uint8Array;
  /** Mask of the mana colours producible at the end of each turn. */
  colours: Uint8Array;
  /** First turn without a land drop, 0 = none. */
  firstMissedDrop: number;
  /** Cards seen by turn min(8, maxTurns): the kept hand plus draws, bottomed cards excluded. */
  cardsSeen: number;
  /** Lands seen by turn min(8, maxTurns). */
  landsSeen: number;
  /** Turn each commander was first cast, per commander, 0 = never. */
  commanderTurn: Uint8Array;
  comboTurn: number;
  /** Index into `CompiledDeck.combos`, −1 = none. */
  comboIndex: number;
  killTurn: number;
  killCause: KillCause;
  /** The game ended by drawing from an empty library (CR 704.5b). */
  decked: boolean;
}

export function createGameRecord(maxTurns: number, commanders: number): GameRecord {
  return {
    mulligans: 0,
    handSize: 0,
    openingLands: 0,
    landsInPlay: new Uint8Array(maxTurns),
    manaAvailable: new Uint8Array(maxTurns),
    manaSpent: new Uint8Array(maxTurns),
    colours: new Uint8Array(maxTurns),
    firstMissedDrop: 0,
    cardsSeen: 0,
    landsSeen: 0,
    commanderTurn: new Uint8Array(commanders),
    comboTurn: 0,
    comboIndex: -1,
    killTurn: 0,
    killCause: 0,
    decked: false,
  };
}

/** Clears a record in place for the next game (no allocation). */
export function resetGameRecord(rec: GameRecord): void {
  rec.mulligans = 0;
  rec.handSize = 0;
  rec.openingLands = 0;
  rec.landsInPlay.fill(0);
  rec.manaAvailable.fill(0);
  rec.manaSpent.fill(0);
  rec.colours.fill(0);
  rec.firstMissedDrop = 0;
  rec.cardsSeen = 0;
  rec.landsSeen = 0;
  rec.commanderTurn.fill(0);
  rec.comboTurn = 0;
  rec.comboIndex = -1;
  rec.killTurn = 0;
  rec.killCause = 0;
  rec.decked = false;
}
