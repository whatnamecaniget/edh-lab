/**
 * The goldfish game engine (T-055): plays one seeded game of a compiled deck against opponents who never
 * act, turn by turn, with a fixed greedy policy, and fills a preallocated `GameRecord`.
 *
 * Everything a game touches lives in a `GameState` built once per deck (`createGameState`): per-profile
 * tables (typed arrays) and zone buffers. `playGame` allocates nothing apart from `openingHand`'s small
 * result object.
 *
 * Turn (CR 500.1), for t = 1..maxTurns:
 *  1. Commanders listed for this turn in `commanderRemovedOnTurns` are removed (as if an opponent removed
 *     them between your turns) and go back to the command zone (CR 903.9a).
 *  2. Untap (CR 502.3): every permanent untaps. Mana sources are re-read from the battlefield each turn, so
 *     a land or source that entered tapped or summoning sick (CR 302.6) gives mana from the next turn.
 *  3. Upkeep: per-turn draw engines draw (`draw.perTurn`, permanents that were there when the turn began).
 *  4. Draw step: one card (CR 504.1), skipped on turn 1 when `firstDraw` is false (CR 103.8a). Drawing
 *     from an empty library ends the game: `decked`, the turn is recorded as it stands (CR 704.5b).
 *  5. Main phase, the policy below.
 *  6. Combat: every untapped creature with power that has haste or was controlled since the turn began
 *     attacks (CR 508.1a, 702.10c); a creature that tapped for mana this turn does not; no blockers.
 *  7. Cleanup: discard down to seven (CR 514.1).
 * Games are played to maxTurns even after a kill or a combo, so per-turn statistics are never cut short;
 * `killTurn` and `comboTurn` record the first time.
 *
 * Main-phase policy (greedy, deterministic), repeated until nothing changes:
 *  a. Land drops: while a land drop is left (one, plus `extraLandDrops` of permanents and of spells cast
 *     this turn, CR 305.2), play the land that adds the most missing identity colours; among equal ones an
 *     untapped land when its mana is needed this turn, else a tapped one (needed = the most mana value the
 *     hand could spend grows with one more mana, counted without colours); then the land making more colours,
 *     then more mana. A fetch land is valued as the land it would fetch.
 *  b. Combos are checked (see below).
 *  c. A commander in the command zone is cast as soon as it can be paid, tax included (CR 903.8).
 *  d. A mana source that pays for itself this turn (not sick, makes at least the mana it costs: Sol Ring,
 *     Lotus Petal) is cast before planning.
 *  e. Plan: among the nonland cards in hand that can be paid now, choose the set with the most total mana
 *     (counted without colours, so a colour clash is found when paying: that card is skipped) preferring
 *     higher mana values, ramp on ties; cast ramp in it first, then the highest mana value; plan again after
 *     every cast (ramp may add mana, draws add cards). When the set has no ramp, a ramp card left out whose
 *     mana arrives this turn (an untapped rock, Treasure, untapped land ramp) is cast first if it plus the
 *     best set for the mana then left spends more (a {3} rock tapping for two, then a 4-drop, from 5 mana).
 *  f. X spells: cast with the largest X the remaining mana pays (CR 107.3a), only if X ≥ 1.
 *  g. Rituals (instants and sorceries that add mana) only when their mana lets another spell be cast.
 * Second pass: a card skipped in this main phase (a colour clash, X = 0, a ritual that enabled nothing) is
 * reconsidered after every later cast, since mana and the hand have changed.
 * Draws: a card that draws on resolution (`draw.onCast`) is cast, from hand or the command zone, only while
 * the library has more cards than it draws plus one, so the policy never decks the player by a draw spell;
 * the natural draw and upkeep draws still lose on an empty library (CR 704.5b).
 * Mana: `pay` (mana.ts) keeps the most identity colours producible (plus {C} when the deck has {C}
 * symbols); each cost is paid from lands and rocks if they can, else with mana creatures too (a creature
 * that taps for mana cannot attack that turn), else with single-use sources (Treasures, Lotus Petal,
 * rituals);
 * Phyrexian symbols are paid with 2 life (life-first; the player's life is not tracked).
 *
 * Effects on resolution: land ramp (`rampLands`: basics, or lands with the listed basic land types, chosen
 * for missing colours, then the library is shuffled), tutors (`tutor`), draws (`draw.onCast`). Permanents
 * enter the battlefield; spells go to the graveyard (not tracked).
 *
 * Combos: a combo is assembled when every piece is on the battlefield, or in hand (a commander: in the
 * command zone) with enough unspent mana to cast all such pieces (paid one after the other, tax included;
 * a land piece needs a land drop left). Checked after the land drops, before each spell, and when the main
 * phase ends, so a combo the player can complete counts even when the spending policy prefers other
 * spells. The first assembly sets `comboTurn` / `comboIndex` (a winning combo is preferred among those
 * assembled on the same turn). A "table" combo kills; a "one" combo kills only with one opponent.
 *
 * Kills: the opponents start at 40 life (CR 103.4c); `opponents: 3` needs 120 damage in all. A commander
 * that has dealt 21 combat damage kills the opponent it attacked (CR 903.10a): all of a commander's damage
 * goes to one opponent until that one is dead (the damage dealt up to then is credited to it), the rest of
 * the damage to the others. Kill cause: combat damage when the life totals alone are enough, else commander
 * damage. The kill turn is the turn the last opponent reaches 0 life (CR 704.5a).
 *
 * Further assumptions:
 *  - Fetch lands are cracked at once and find the best land for missing colours (`land.fetch` 0 = a basic
 *    land card, else a land with one of those basic land types, duals included); the fetched land enters
 *    tapped if the fetch says so or the fetched land itself enters tapped. With nothing to find the fetch
 *    stays as a land that makes no mana. Searches shuffle the library (the mulligan's bottomed cards too).
 *  - `tapped: "unless"` lands: `otherLands` counts the lands you control as the land enters (a fetch land
 *    is gone by then); `opponentsMin` compares with `opts.opponents`.
 *  - Tutors: a missing piece of the combo with the fewest missing pieces (all of them still in the
 *    library) first; else, for a land tutor, the land adding the most missing colours; else the matching
 *    card with the highest mana value castable next turn (repeatable mana + 1), else the cheapest. Tutor
 *    filters read the profile kind: creature, land; artifact and enchantment = noncreature permanents;
 *    instant and sorcery = spells. A tutor `mask` narrows that by card type (CR 205.2a): the card found has
 *    one of the mask's types, or all of them with `maskAll` (an artifact creature tutor finds neither an
 *    artifact-only nor a creature-only card). Card types come from `cardTypes`, else from the kind (a
 *    noncreature permanent counts as artifact, enchantment, planeswalker and battle; a spell as instant and
 *    sorcery). A mask of the land type alone searches like a land tutor.
 *  - Single-use mana permanents (Treasures, Lotus Petal, Mana Vault) keep their unused mana across turns,
 *    and stay on the battlefield when used up (exact for Treasures; slightly generous for the others).
 *  - A card with `mana.treasure` creates that many Treasure tokens as it resolves (CR 111.10a): token
 *    mana is ready at once, spent after lands, rocks and dorks, and kept across turns until spent. The card
 *    is ramp (planned, never a ritual) and is not a mana source itself. Tokens with the same mana types are
 *    merged at the start of each turn (each mana of a source may be any of its types, so this is exact).
 *  - Discard (cleanup): cards that can never be cast first, then a land while three or more lands are in
 *    hand, then the highest mana value nonland that is not a combo piece, then a land, then any card.
 *  - Mana available on a turn = mana spent + unspent mana of repeatable sources at the end of the main
 *    phase (unused single-use mana is not counted). Colours at the end of a turn = the mana types the
 *    permanents on the battlefield make (tapped or summoning sick included).
 *  - Cards seen = the kept hand plus every card drawn by turn min(8, maxTurns) (not tutored cards).
 *  - A decked game sets `firstMissedDrop` to the decking turn when no drop was missed before and no land
 *    was played that turn.
 *  - `createGameState(deck, opts)` reads maxTurns, opponents, firstDraw and the removal turns from `opts`;
 *    `playGame` must get the same options (it reads only `opts.mulligan` itself).
 *
 * Play policy (T-113): `createGameState(deck, opts, policy)` takes the decisions above from a `Policy`
 * (policy.ts); its mulligan fields reach the game through `opts.mulligan` (`withPolicy`). With
 * `DEFAULT_POLICY` (the default) every game is exactly the one described above. The other settings:
 *  - `landTapped` / `landColoursFirst` change the order of the land-drop tie-breaks in (a);
 *  - `rampFirst` 1: every ramp card that can be paid is cast after (c) and (d), before planning (the one
 *    adding the most mana this turn, first in hand on ties); 2: the same before the commander (c);
 *  - `drawFirst`: card draw that can be paid (the most cards, first in hand on ties) right after that;
 *  - `cheapFirst`: the plan (e) prefers lower mana values instead of higher ones;
 *  - `holdOnceMana`: while a commander is in the command zone, or the deck has combos and none has been
 *    assembled yet, single-use mana (Treasures, Lotus Petal, ritual mana) pays only for commanders and combo
 *    pieces, and (g) casts a ritual only when it lets one of those be cast; after that it is spent as usual;
 *  - `discardLandsAbove`: the cleanup discard drops a land first while more lands than this are in hand.
 */
import {
  addManaSource,
  canPay,
  clearManaPool,
  createManaPool,
  type ManaPool,
  maxX,
  pay,
  totalMana,
} from "./mana.ts";
import { openingHand } from "./mulligan.ts";
import { DEFAULT_POLICY, type Policy } from "./policy.ts";
import { type Rng, shuffle } from "./rng.ts";
import type { CardProfile, CompiledDeck, GameRecord, GoldfishOptions, ManaCost } from "./types.ts";
import { CARD_TYPE, MANA } from "./types.ts";

// Profile kinds.
const LAND = 0;
const CREATURE = 1;
const PERMANENT = 2;
const SPELL = 3;
// Enters-tapped codes.
const T_NEVER = 0;
const T_ALWAYS = 1;
const T_OTHER_LANDS = 2;
const T_OPPONENTS = 3;
// Profile flags.
const F_CASTABLE = 1;
const F_RAMP = 2;
const F_RITUAL = 4;
const F_X = 8;
const F_PIECE = 16;
const F_HASTE = 32;
const F_BASIC = 64;
const F_FREE_RAMP = 128;
// Tutor filters and destinations.
const TUTOR_CODE: Readonly<Record<string, number>> = {
  any: 0,
  creature: 1,
  land: 2,
  artifact: 3,
  enchantment: 3,
  instant: 4,
  sorcery: 4,
};
const TO_HAND = 0;
const TO_BATTLEFIELD = 1;
const TO_TOP = 2;
/** Card types read from the profile kind when a profile has no `cardTypes` (index = kind code). */
const KIND_TYPES: readonly number[] = [
  CARD_TYPE.land,
  CARD_TYPE.creature,
  CARD_TYPE.artifact | CARD_TYPE.enchantment | CARD_TYPE.planeswalker | CARD_TYPE.battle,
  CARD_TYPE.instant | CARD_TYPE.sorcery,
];
/** Pool entries of Treasure tokens have `poolField` = TOKEN_FIELD − token index (−1 is ritual mana). */
const TOKEN_FIELD = -2;

const HAND_SIZE = 7;
const LIFE = 40;
const COMMANDER_DAMAGE = 21;
const MAX_ITEMS = 32;
const MAX_MANA = 255;
/** Main-phase actions per turn before the loop gives up (a safety net; never reached in practice). */
const MAX_ACTIONS = 400;

/** Preallocated state for playing games of one compiled deck. Fields are readable for tests and tools. */
export interface GameState {
  // ----- per-profile tables, built once from the deck -----
  readonly kind: Uint8Array;
  /** Costs with Phyrexian symbols removed (paid with life). */
  readonly cost: readonly ManaCost[];
  /** Mana a cost needs (generic, {C}, coloured and hybrid pips, one per two-brid symbol). */
  readonly need: Uint8Array;
  readonly mv: Uint8Array;
  readonly flags: Uint8Array;
  readonly landColours: Uint8Array;
  readonly landAmount: Uint8Array;
  readonly landTapped: Uint8Array;
  readonly landMin: Uint8Array;
  readonly landMax: Uint8Array;
  /** Fetch mask (0 = a basic land card), −1 = not a fetch land. */
  readonly fetch: Int8Array;
  /** Basic land types of a land. */
  readonly landTypes: Uint8Array;
  readonly manaColours: Uint8Array;
  readonly manaAmount: Uint8Array;
  readonly manaSick: Uint8Array;
  readonly manaOnce: Uint8Array;
  readonly rampBf: Uint8Array;
  readonly rampHand: Uint8Array;
  readonly rampTapped: Uint8Array;
  /** Land types a ramp spell finds (0 = a basic land card), −1 = none. */
  readonly rampTypes: Int8Array;
  readonly drawCast: Uint8Array;
  readonly drawTurn: Uint8Array;
  readonly extraDrops: Uint8Array;
  /** Tutor filter code, −1 = not a tutor. */
  readonly tutor: Int8Array;
  readonly tutorTo: Uint8Array;
  /** Tutor card-type mask (0 = none) and whether the found card needs all of its types. */
  readonly tutorMask: Uint8Array;
  readonly tutorAll: Uint8Array;
  /** Card types of each profile (`cardTypes`, else read from the kind). */
  readonly cardTypes: Uint8Array;
  /** Treasure tokens a card makes as it resolves, and their mana types. */
  readonly treasure: Uint8Array;
  readonly treasureColours: Uint8Array;
  /** Mana a ramp card adds on the turn it is cast (for planning the second pass). */
  readonly rampNow: Uint8Array;
  readonly power: Uint8Array;
  /** Commander number of a profile, −1 = not a commander. */
  readonly commanderOf: Int8Array;
  /** Per commander: cost with k previous casts (k = 0..maxTurns), CR 903.8. */
  readonly commanderCost: readonly (readonly ManaCost[])[];
  /** Turns on which the commanders are removed (index = turn). */
  readonly removeOn: Uint8Array;
  readonly identity: number;
  /** Mana types `pay` keeps producible: identity colours, plus C when the deck has {C} symbols. */
  readonly keep: number;
  readonly hasWinCombo: boolean;

  // ----- play policy (T-113), read from `Policy` -----
  readonly polLandTapped: number;
  readonly polLandColoursFirst: boolean;
  readonly polRamp: number;
  readonly polDraw: boolean;
  readonly polCheap: boolean;
  readonly polHold: boolean;
  readonly polDiscardLands: number;

  // ----- zones (reset each game) -----
  /** Library: lib[libTop..libSize) is the library, top first. */
  readonly lib: Uint16Array;
  readonly libSize: number;
  libTop: number;
  readonly hand: Uint16Array;
  handN: number;
  /** Copies in hand / on the battlefield, per profile. */
  readonly inHand: Uint8Array;
  readonly onField: Uint8Array;
  /** Battlefield: profile, turn it entered, first turn it can tap for mana, single-use mana left. */
  readonly fieldProfile: Uint16Array;
  readonly fieldTurn: Uint8Array;
  readonly fieldReady: Uint8Array;
  readonly fieldOnce: Uint8Array;
  /** Turn a creature last tapped for mana (it cannot attack that turn, CR 508.1a); 0 = never. */
  readonly fieldTapped: Uint8Array;
  fieldN: number;
  /** Treasure tokens (CR 111.10a): mana types and mana left per entry; entries with 0 left are dropped. */
  readonly tokenColours: Uint8Array;
  readonly tokenLeft: Uint8Array;
  tokenN: number;
  landsOnField: number;
  /** Mana types of the permanents on the battlefield (for land choices). */
  fieldColours: number;
  extraOnField: number;
  drawOnField: number;
  /** Per commander: 1 = in the command zone, casts from it, combat damage dealt, damage credited. */
  readonly commandZone: Uint8Array;
  readonly casts: Uint8Array;
  readonly commanderDamage: Int32Array;
  readonly credited: Int32Array;
  damage: number;
  /** Opponents killed by commander damage. */
  commanderKills: number;

  // ----- the turn -----
  turn: number;
  landsPlayed: number;
  extraThisTurn: number;
  spent: number;
  decked: boolean;
  seenCards: number;
  seenLands: number;
  combosDone: boolean;
  readonly pool: ManaPool;
  /** Pool entry → battlefield index (−1: ritual mana, ≤ −2: Treasure token, `TOKEN_FIELD`); single-use flag. */
  readonly poolField: Int16Array;
  readonly poolOnce: Uint8Array;
  poolOnceN: number;
  /** Pool entry is a repeatable creature source (a dork): spent after lands and rocks. */
  readonly poolCreature: Uint8Array;
  poolCreatureN: number;
  readonly used: Uint8Array;
  readonly hidden: Uint8Array;
  readonly snapshot: Uint8Array;
  readonly skip: Uint8Array;
  /** Profiles marked in `skip`. */
  skipN: number;
  // Planner scratch.
  readonly itemHand: Int16Array;
  readonly itemW: Uint8Array;
  readonly itemMv: Uint8Array;
  readonly itemRamp: Uint8Array;
  readonly itemTake: Uint8Array;
  readonly reach: Uint8Array;
  itemN: number;

  // ----- the game -----
  deck: CompiledDeck;
  opponents: number;
  firstDraw: boolean;
  maxTurns: number;
  rng: Rng;
  rec: GameRecord;
}

function popcount(m: number): number {
  let n = 0;
  for (let v = m; v; v &= v - 1) n++;
  return n;
}

function manaNeed(c: ManaCost): number {
  return c.generic + c.colourless + c.pips.length + c.twoBrid.length;
}

/** Life-first Phyrexian payment: a copy of the cost without its Phyrexian symbols (2 life each). */
function lifeFirst(c: ManaCost): ManaCost {
  return c.phyrexian.length === 0 ? c : { ...c, phyrexian: [] };
}

function withTax(c: ManaCost, tax: number): ManaCost {
  return tax === 0 ? c : { ...c, generic: c.generic + tax, mv: c.mv + tax };
}

const KIND_CODE: Readonly<Record<CardProfile["kind"], number>> = {
  land: LAND,
  creature: CREATURE,
  permanent: PERMANENT,
  spell: SPELL,
};

const clamp8 = (n: number): number => Math.max(0, Math.min(n, MAX_MANA));

/**
 * Builds the per-deck tables and zone buffers for `playGame`, playing with `policy` (its mulligan fields
 * are not read here: they reach `playGame` through `opts.mulligan`, see `withPolicy`).
 */
export function createGameState(
  deck: CompiledDeck,
  opts: GoldfishOptions,
  policy: Readonly<Policy> = DEFAULT_POLICY,
): GameState {
  const profiles = deck.profiles;
  const n = profiles.length;
  const u8 = (): Uint8Array => new Uint8Array(n);
  const i8 = (): Int8Array => new Int8Array(n).fill(-1);
  const kind = u8();
  const need = u8();
  const mv = u8();
  const flags = u8();
  const landColours = u8();
  const landAmount = u8();
  const landTapped = u8();
  const landMin = u8();
  const landMax = u8();
  const fetch = i8();
  const landTypes = u8();
  const manaColours = u8();
  const manaAmount = u8();
  const manaSick = u8();
  const manaOnce = u8();
  const rampBf = u8();
  const rampHand = u8();
  const rampTapped = u8();
  const rampTypes = i8();
  const drawCast = u8();
  const drawTurn = u8();
  const extraDrops = u8();
  const tutor = i8();
  const tutorTo = u8();
  const tutorMask = u8();
  const tutorAll = u8();
  const cardTypes = u8();
  const treasure = u8();
  const treasureColours = u8();
  const rampNow = u8();
  const power = u8();
  const commanderOf = i8();
  const cost: ManaCost[] = [];
  let hasC = false;

  profiles.forEach((p, i) => {
    const k = KIND_CODE[p.kind];
    kind[i] = k;
    const c = lifeFirst(p.cost);
    cost.push(c);
    need[i] = clamp8(manaNeed(c));
    mv[i] = clamp8(p.cost.mv);
    if (p.cost.colourless > 0) hasC = true;
    cardTypes[i] = (p.cardTypes ?? KIND_TYPES[k] ?? 0) & 255;
    let f = 0;
    if (k !== LAND && !p.unmodelled.includes("no-mana-cost")) f |= F_CASTABLE;
    if (p.cost.x > 0) f |= F_X;
    if (p.haste) f |= F_HASTE;
    if (k === LAND) {
      const land = p.land;
      if (land) {
        landColours[i] = land.colours & 63;
        landAmount[i] = clamp8(land.amount);
        if (land.fetch !== undefined) fetch[i] = land.fetch & 31;
        landTypes[i] = (land.types ?? 0) & 31;
        if (land.basic) f |= F_BASIC;
        if (land.tapped === "always") landTapped[i] = T_ALWAYS;
        else if (land.tapped === "unless" && land.otherLands) {
          landTapped[i] = T_OTHER_LANDS;
          landMin[i] = clamp8(land.otherLands[0]);
          landMax[i] = clamp8(land.otherLands[1]);
        } else if (land.tapped === "unless" && land.opponentsMin !== undefined) {
          landTapped[i] = T_OPPONENTS;
          landMin[i] = clamp8(land.opponentsMin);
        } else if (land.tapped === "unless") landTapped[i] = T_ALWAYS; // no condition: the conservative reading
      }
    } else if (p.mana?.treasure && p.mana.amount > 0 && p.mana.colours !== 0) {
      // CR 111.10a: Treasure tokens are mana permanents of their own, ready at once (no {T} of a creature),
      // so the card is ramp, never a ritual, and pays for itself when it makes at least its cost.
      treasure[i] = clamp8(p.mana.amount);
      treasureColours[i] = p.mana.colours & 63;
      rampNow[i] = treasure[i] as number;
      f |= F_RAMP;
      if (p.mana.amount >= manaNeed(c)) f |= F_FREE_RAMP;
    } else if (p.mana && p.mana.amount > 0 && p.mana.colours !== 0) {
      manaColours[i] = p.mana.colours & 63;
      manaAmount[i] = clamp8(p.mana.amount);
      manaSick[i] = p.mana.sick ? 1 : 0;
      manaOnce[i] = p.mana.once || k === SPELL ? 1 : 0;
      if (k === SPELL) f |= F_RITUAL;
      else {
        f |= F_RAMP;
        if (!p.mana.sick) {
          rampNow[i] = manaAmount[i] as number;
          if (p.mana.amount >= manaNeed(c)) f |= F_FREE_RAMP;
        }
      }
    }
    if (k !== LAND && p.rampLands) {
      rampBf[i] = clamp8(p.rampLands.battlefield);
      rampHand[i] = clamp8(p.rampLands.hand);
      rampTapped[i] = p.rampLands.tapped ? 1 : 0;
      rampTypes[i] = p.rampLands.types & 31;
      // Untapped land ramp adds mana now (approximate: the land found may still enter tapped).
      if (!p.rampLands.tapped) rampNow[i] = clamp8((rampNow[i] as number) + (rampBf[i] as number));
      f |= F_RAMP;
    }
    if (k !== LAND && p.draw) {
      drawCast[i] = clamp8(p.draw.onCast);
      if (k !== SPELL) drawTurn[i] = clamp8(p.draw.perTurn);
    }
    if (k !== LAND && (p.extraLandDrops ?? 0) > 0) {
      extraDrops[i] = clamp8(p.extraLandDrops ?? 0);
      f |= F_RAMP;
    }
    if (k !== LAND && p.tutor) {
      tutor[i] = TUTOR_CODE[p.tutor.filter] ?? 0;
      tutorTo[i] = p.tutor.to === "battlefield" ? TO_BATTLEFIELD : p.tutor.to === "top" ? TO_TOP : TO_HAND;
      tutorMask[i] = (p.tutor.mask ?? 0) & 255;
      tutorAll[i] = p.tutor.maskAll ? 1 : 0;
    }
    if (k === CREATURE) power[i] = clamp8(p.power);
    flags[i] = f;
  });
  for (const combo of deck.combos) for (const p of combo.pieces) flags[p] = (flags[p] ?? 0) | F_PIECE;

  const maxTurns = opts.maxTurns;
  const commanderCost = deck.commanders.map((p, c) => {
    commanderOf[p] = c;
    const base = cost[p] as ManaCost;
    return Array.from({ length: maxTurns + 1 }, (_, k) => withTax(base, 2 * k));
  });
  const removeOn = new Uint8Array(maxTurns + 2);
  for (const t of opts.commanderRemovedOnTurns) if (t >= 1 && t <= maxTurns) removeOn[t] = 1;

  const libSize = deck.library.length;
  const cap = libSize + deck.commanders.length + 16;
  const commanders = deck.commanders.length;
  // One token entry per resolved card at most: library cards plus commander casts (one per turn, plus one).
  const tokenCap = libSize + commanders * (maxTurns + 1) + 1;
  return {
    kind,
    cost,
    need,
    mv,
    flags,
    landColours,
    landAmount,
    landTapped,
    landMin,
    landMax,
    fetch,
    landTypes,
    manaColours,
    manaAmount,
    manaSick,
    manaOnce,
    rampBf,
    rampHand,
    rampTapped,
    rampTypes,
    drawCast,
    drawTurn,
    extraDrops,
    tutor,
    tutorTo,
    tutorMask,
    tutorAll,
    cardTypes,
    treasure,
    treasureColours,
    rampNow,
    power,
    commanderOf,
    commanderCost,
    removeOn,
    identity: deck.identity,
    keep: deck.identity | (hasC ? MANA.C : 0),
    hasWinCombo: deck.combos.some((c) => c.win !== null),
    polLandTapped: policy.landTapped,
    polLandColoursFirst: policy.landColoursFirst !== 0,
    polRamp: policy.rampFirst,
    polDraw: policy.drawFirst !== 0,
    polCheap: policy.cheapFirst !== 0,
    polHold: policy.holdOnceMana !== 0,
    polDiscardLands: policy.discardLandsAbove,
    lib: new Uint16Array(Math.max(libSize, HAND_SIZE)),
    libSize,
    libTop: 0,
    hand: new Uint16Array(cap),
    handN: 0,
    inHand: u8(),
    onField: u8(),
    fieldProfile: new Uint16Array(cap),
    fieldTurn: new Uint8Array(cap),
    fieldReady: new Uint8Array(cap),
    fieldOnce: new Uint8Array(cap),
    fieldTapped: new Uint8Array(cap),
    fieldN: 0,
    tokenColours: new Uint8Array(tokenCap),
    tokenLeft: new Uint8Array(tokenCap),
    tokenN: 0,
    landsOnField: 0,
    fieldColours: 0,
    extraOnField: 0,
    drawOnField: 0,
    commandZone: new Uint8Array(commanders),
    casts: new Uint8Array(commanders),
    commanderDamage: new Int32Array(commanders),
    credited: new Int32Array(commanders),
    damage: 0,
    commanderKills: 0,
    turn: 0,
    landsPlayed: 0,
    extraThisTurn: 0,
    spent: 0,
    decked: false,
    seenCards: 0,
    seenLands: 0,
    combosDone: true,
    pool: createManaPool(cap * 2),
    poolField: new Int16Array(cap * 2),
    poolOnce: new Uint8Array(cap * 2),
    poolOnceN: 0,
    poolCreature: new Uint8Array(cap * 2),
    poolCreatureN: 0,
    used: new Uint8Array(cap * 2),
    hidden: new Uint8Array(cap * 2),
    snapshot: new Uint8Array(cap * 2),
    skip: u8(),
    skipN: 0,
    itemHand: new Int16Array(MAX_ITEMS),
    itemW: new Uint8Array(MAX_ITEMS),
    itemMv: new Uint8Array(MAX_ITEMS),
    itemRamp: new Uint8Array(MAX_ITEMS),
    itemTake: new Uint8Array(MAX_ITEMS),
    reach: new Uint8Array((MAX_ITEMS + 1) * (MAX_MANA + 2)),
    itemN: 0,
    deck,
    opponents: opts.opponents,
    firstDraw: opts.firstDraw,
    maxTurns,
    rng: { next: () => 0, int: () => 0 },
    rec: {} as GameRecord,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Zones

function addToHand(s: GameState, p: number): void {
  s.hand[s.handN++] = p;
  s.inHand[p] = (s.inHand[p] as number) + 1;
}

function removeFromHand(s: GameState, h: number): number {
  const p = s.hand[h] as number;
  s.hand[h] = s.hand[--s.handN] as number;
  s.inHand[p] = (s.inHand[p] as number) - 1;
  return p;
}

/** Draws `k` cards; false when the library ran out (the game is lost, CR 704.5b). */
function draw(s: GameState, k: number): boolean {
  for (let i = 0; i < k; i++) {
    if (s.libTop >= s.libSize) {
      s.decked = true;
      return false;
    }
    const p = s.lib[s.libTop++] as number;
    addToHand(s, p);
    s.seenCards++;
    if (s.kind[p] === LAND) s.seenLands++;
  }
  return true;
}

/** Removes the card at library position `pos` (order is not kept: a shuffle follows). */
function takeFromLibrary(s: GameState, pos: number): number {
  const p = s.lib[pos] as number;
  s.lib[pos] = s.lib[s.libTop] as number;
  s.libTop++;
  return p;
}

function shuffleLibrary(s: GameState): void {
  shuffle(s.lib, s.rng, s.libTop, s.libSize);
}

/** Mana types a permanent of this profile makes (0 = none). */
function sourceColours(s: GameState, p: number): number {
  return s.kind[p] === LAND
    ? (s.landAmount[p] as number) > 0
      ? (s.landColours[p] as number)
      : 0
    : (s.manaColours[p] as number);
}

function addPoolEntry(s: GameState, colours: number, amount: number, field: number, once: boolean): void {
  const pool = s.pool;
  // A repeatable creature source (a dork) taps the creature: it is spent after other repeatable sources.
  const creature = !once && field >= 0 && s.kind[s.fieldProfile[field] as number] === CREATURE;
  s.poolField[pool.count] = field;
  s.poolOnce[pool.count] = once ? 1 : 0;
  s.poolCreature[pool.count] = creature ? 1 : 0;
  if (once) s.poolOnceN++;
  if (creature) s.poolCreatureN++;
  addManaSource(pool, colours, amount);
}

/** Puts a permanent onto the battlefield; it makes mana from turn `ready`. */
function enter(s: GameState, p: number, ready: number): void {
  const i = s.fieldN++;
  const t = s.turn;
  s.fieldProfile[i] = p;
  s.fieldTurn[i] = t;
  s.fieldReady[i] = ready;
  s.fieldOnce[i] = s.manaOnce[p] ? (s.manaAmount[p] as number) : 0;
  s.fieldTapped[i] = 0;
  s.onField[p] = (s.onField[p] as number) + 1;
  s.extraOnField += s.extraDrops[p] as number;
  s.drawOnField += s.drawTurn[p] as number;
  const colours = sourceColours(s, p);
  s.fieldColours |= colours;
  if (s.kind[p] === LAND) s.landsOnField++;
  if (colours !== 0 && ready <= t) {
    const once = s.kind[p] !== LAND && s.manaOnce[p] === 1;
    addPoolEntry(s, colours, once ? (s.fieldOnce[i] as number) : sourceAmount(s, p), i, once);
  }
}

function sourceAmount(s: GameState, p: number): number {
  return s.kind[p] === LAND ? (s.landAmount[p] as number) : (s.manaAmount[p] as number);
}

/** Does this land enter tapped now (CR 614.1c, 614.1d)? */
function entersTapped(s: GameState, p: number): boolean {
  switch (s.landTapped[p]) {
    case T_NEVER:
      return false;
    case T_OTHER_LANDS:
      return s.landsOnField < (s.landMin[p] as number) || s.landsOnField > (s.landMax[p] as number);
    case T_OPPONENTS:
      return s.opponents < (s.landMin[p] as number);
    default:
      return true;
  }
}

function enterLand(s: GameState, p: number, tapped: boolean): void {
  enter(s, p, tapped ? s.turn + 1 : s.turn);
}

function recomputeFieldColours(s: GameState): void {
  let m = 0;
  for (let i = 0; i < s.fieldN; i++) {
    const p = s.fieldProfile[i] as number;
    if (s.kind[p] !== LAND && s.manaOnce[p] && s.fieldOnce[i] === 0) continue;
    m |= sourceColours(s, p);
  }
  for (let j = 0; j < s.tokenN; j++) if ((s.tokenLeft[j] as number) > 0) m |= s.tokenColours[j] as number;
  s.fieldColours = m;
}

/** CR 111.10a: card `p` creates its Treasure tokens; their mana can be spent at once. */
function makeTreasure(s: GameState, p: number): void {
  const k = s.tokenN;
  if (k >= s.tokenColours.length) return; // unreachable: at most one entry per resolved card
  const colours = s.treasureColours[p] as number;
  const amount = s.treasure[p] as number;
  s.tokenN++;
  s.tokenColours[k] = colours;
  s.tokenLeft[k] = amount;
  s.fieldColours |= colours;
  addPoolEntry(s, colours, amount, TOKEN_FIELD - k, true);
}

/** Drops used-up Treasure entries and merges those making the same mana types (order kept). */
function compactTokens(s: GameState): void {
  const { tokenColours, tokenLeft } = s;
  let n = 0;
  for (let j = 0; j < s.tokenN; j++) {
    const left = tokenLeft[j] as number;
    if (left === 0) continue;
    const colours = tokenColours[j] as number;
    let m = 0;
    while (m < n && (tokenColours[m] !== colours || (tokenLeft[m] as number) + left > MAX_MANA)) m++;
    if (m < n) tokenLeft[m] = (tokenLeft[m] as number) + left;
    else {
      tokenColours[n] = colours;
      tokenLeft[n] = left;
      n++;
    }
  }
  s.tokenN = n;
}

/** CR 903.9a: commanders on the battlefield go back to the command zone. */
function removeCommanders(s: GameState): void {
  for (let i = s.fieldN - 1; i >= 0; i--) {
    const p = s.fieldProfile[i] as number;
    const c = s.commanderOf[p] as number;
    if (c < 0) continue;
    s.onField[p] = (s.onField[p] as number) - 1;
    s.extraOnField -= s.extraDrops[p] as number;
    s.drawOnField -= s.drawTurn[p] as number;
    if (s.kind[p] === LAND) s.landsOnField--;
    const last = --s.fieldN;
    s.fieldProfile[i] = s.fieldProfile[last] as number;
    s.fieldTurn[i] = s.fieldTurn[last] as number;
    s.fieldReady[i] = s.fieldReady[last] as number;
    s.fieldOnce[i] = s.fieldOnce[last] as number;
    s.fieldTapped[i] = s.fieldTapped[last] as number;
    s.commandZone[c] = 1;
  }
  recomputeFieldColours(s);
}

// ---------------------------------------------------------------------------------------------------------
// Mana

/** Mana sources for this turn: everything on the battlefield that is ready (CR 502.3: all untapped). */
function buildPool(s: GameState): void {
  clearManaPool(s.pool);
  s.poolOnceN = 0;
  s.poolCreatureN = 0;
  const t = s.turn;
  for (let i = 0; i < s.fieldN; i++) {
    const p = s.fieldProfile[i] as number;
    const colours = sourceColours(s, p);
    if (colours === 0 || (s.fieldReady[i] as number) > t) continue;
    const once = s.kind[p] !== LAND && s.manaOnce[p] === 1;
    const amount = once ? (s.fieldOnce[i] as number) : sourceAmount(s, p);
    if (amount > 0) addPoolEntry(s, colours, amount, i, once);
  }
  if (s.tokenN === 0) return;
  compactTokens(s);
  for (let j = 0; j < s.tokenN; j++) {
    addPoolEntry(s, s.tokenColours[j] as number, s.tokenLeft[j] as number, TOKEN_FIELD - j, true);
  }
}

function saveAmounts(s: GameState, to: Uint8Array): number {
  const { amount, count } = s.pool;
  for (let j = 0; j < count; j++) to[j] = amount[j] as number;
  return count;
}

function restoreAmounts(s: GameState, from: Uint8Array, count: number): void {
  const pool = s.pool;
  let once = 0;
  let creatures = 0;
  for (let j = 0; j < count; j++) {
    pool.amount[j] = from[j] as number;
    if (s.poolOnce[j]) once++;
    if (s.poolCreature[j]) creatures++;
  }
  pool.count = count;
  s.poolOnceN = once;
  s.poolCreatureN = creatures;
}

/** Is pool entry `j` held back at payment tier `tier` (0: creatures and single-use, 1: single-use)? */
function heldBack(s: GameState, j: number, tier: number): boolean {
  return s.poolOnce[j] === 1 || (tier === 0 && s.poolCreature[j] === 1);
}

/**
 * Pays `cost` with X = `x` in tiers: non-creature repeatable sources (lands, rocks) first, then mana
 * creatures too (tapping one keeps it from attacking, CR 508.1a), then single-use sources. Returns the mana
 * spent, −1 when it cannot be paid. With `commit`, single-use permanents remember the mana they have left
 * and creatures that tapped for mana are marked tapped for this turn. With `holdOnce`, single-use sources
 * are not spent (the last tier is skipped when the pool has any).
 */
function payCost(s: GameState, cost: ManaCost, x: number, commit: boolean, holdOnce = false): number {
  const pool = s.pool;
  const before = totalMana(pool);
  const count = pool.count;
  const tiers = holdOnce && s.poolOnceN > 0 ? 2 : 3;
  let ok = false;
  for (let tier = 0; tier < tiers && !ok; tier++) {
    // Skip a tier that would hold nothing back beyond the next one.
    if (tier === 0 && s.poolCreatureN === 0) continue;
    if (tier === 1 && s.poolOnceN === 0) continue;
    if (tier < 2) {
      for (let j = 0; j < count; j++) {
        if (!heldBack(s, j, tier)) continue;
        s.hidden[j] = pool.amount[j] as number;
        pool.amount[j] = 0;
      }
    }
    s.used.fill(0, 0, count);
    ok = pay(pool, cost, x, s.used, s.keep).ok;
    if (tier < 2)
      for (let j = 0; j < count; j++) if (heldBack(s, j, tier)) pool.amount[j] = s.hidden[j] as number;
  }
  if (!ok) return -1;
  if (commit) {
    for (let j = 0; j < count; j++) {
      const f = s.poolField[j] as number;
      if ((s.used[j] as number) === 0 || f === -1) continue;
      if (f <= TOKEN_FIELD) {
        s.tokenLeft[TOKEN_FIELD - f] = pool.amount[j] as number;
        continue;
      }
      if (s.poolOnce[j]) s.fieldOnce[f] = pool.amount[j] as number;
      if (s.poolCreature[j]) s.fieldTapped[f] = s.turn;
    }
  }
  return before - totalMana(pool);
}

/** Unspent mana of repeatable sources. */
function unspentRepeatable(s: GameState): number {
  const pool = s.pool;
  let m = 0;
  for (let j = 0; j < pool.count; j++) if (!s.poolOnce[j]) m += pool.amount[j] as number;
  return m;
}

function commanderCostNow(s: GameState, c: number): ManaCost {
  const costs = s.commanderCost[c] as readonly ManaCost[];
  return costs[Math.min(s.casts[c] as number, costs.length - 1)] as ManaCost;
}

// ---------------------------------------------------------------------------------------------------------
// Planning: subset of mana weights with the most total mana ≤ budget, preferring earlier (higher mana
// value, ramp first) items. `reach[i][m]` = sum m is reachable with items i..n−1.

function sortItems(s: GameState): void {
  const { itemHand, itemW, itemMv, itemRamp } = s;
  for (let a = 1; a < s.itemN; a++) {
    const h = itemHand[a] as number;
    const w = itemW[a] as number;
    const v = itemMv[a] as number;
    const r = itemRamp[a] as number;
    let b = a - 1;
    for (; b >= 0; b--) {
      const bv = itemMv[b] as number;
      if (bv > v || (bv === v && (itemRamp[b] as number) >= r)) break;
      itemHand[b + 1] = itemHand[b] as number;
      itemW[b + 1] = itemW[b] as number;
      itemMv[b + 1] = bv;
      itemRamp[b + 1] = itemRamp[b] as number;
    }
    itemHand[b + 1] = h;
    itemW[b + 1] = w;
    itemMv[b + 1] = v;
    itemRamp[b + 1] = r;
  }
}

/** Fills `reach` for a budget; returns the best reachable total. */
function fillReach(s: GameState, budget: number): number {
  const cap = Math.min(budget, MAX_MANA);
  const row = MAX_MANA + 2;
  const { reach, itemW } = s;
  const n = s.itemN;
  reach.fill(0, n * row, n * row + cap + 1);
  reach[n * row] = 1;
  for (let i = n - 1; i >= 0; i--) {
    const w = itemW[i] as number;
    const base = i * row;
    const next = base + row;
    for (let m = 0; m <= cap; m++) {
      reach[base + m] = reach[next + m] || (m >= w && reach[next + m - w]) ? 1 : 0;
    }
  }
  let best = cap;
  while (best > 0 && !reach[best]) best--;
  return best;
}

/** Marks the chosen items in `itemTake` for the best total; returns how many were chosen. */
function choose(s: GameState, budget: number): number {
  let target = fillReach(s, budget);
  const row = MAX_MANA + 2;
  let chosen = 0;
  for (let i = 0; i < s.itemN; i++) {
    const w = s.itemW[i] as number;
    const take = target >= w && s.reach[(i + 1) * row + target - w] === 1;
    s.itemTake[i] = take ? 1 : 0;
    if (take) {
      target -= w;
      chosen++;
    }
  }
  return chosen;
}

function pushItem(s: GameState, h: number, w: number, mv: number, ramp: boolean): void {
  if (s.itemN >= MAX_ITEMS) return;
  const k = s.itemN++;
  s.itemHand[k] = h;
  s.itemW[k] = w;
  s.itemMv[k] = mv;
  s.itemRamp[k] = ramp ? 1 : 0;
}

/**
 * Policy, not a rule: a card that draws on resolution is cast only while the library has more cards than it
 * draws plus one, so casting it never empties the library (CR 704.5b still applies to the natural draw).
 */
function drawSafe(s: GameState, p: number): boolean {
  const d = s.drawCast[p] as number;
  return d === 0 || s.libSize - s.libTop > d + 1;
}

/** Can this card be cast now as far as the policy goes (castable, draw-safe)? Its cost is not checked. */
function castable(s: GameState, p: number): boolean {
  return ((s.flags[p] as number) & F_CASTABLE) !== 0 && drawSafe(s, p);
}

/** Marks a hand card as skipped for the rest of the main phase, or until the next cast. */
function skipCard(s: GameState, p: number): void {
  if (s.skip[p] === 0) s.skipN++;
  s.skip[p] = 1;
}

/** Second pass: after a cast, cards skipped earlier in the main phase are reconsidered. */
function clearSkips(s: GameState): void {
  if (s.skipN === 0) return;
  s.skip.fill(0);
  s.skipN = 0;
}

/** Can this hand card be cast by the planner (not a land, ritual or X spell, not skipped, draw-safe)? */
function plannable(s: GameState, p: number): boolean {
  const f = s.flags[p] as number;
  return (f & F_CASTABLE) !== 0 && (f & (F_RITUAL | F_X)) === 0 && s.skip[p] === 0 && drawSafe(s, p);
}

/** Hand index of the next spell to cast, −1 when nothing fits. */
function planNext(s: GameState): number {
  s.itemN = 0;
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    if (!plannable(s, p) || !canPay(s.pool, s.cost[p] as ManaCost)) continue;
    // Items are ordered by this key, highest first: mana value, or (cheapFirst) the reverse.
    const order = s.polCheap ? MAX_MANA - (s.mv[p] as number) : (s.mv[p] as number);
    pushItem(s, h, s.need[p] as number, order, ((s.flags[p] as number) & F_RAMP) !== 0);
  }
  if (s.itemN === 0) return -1;
  sortItems(s);
  const budget = totalMana(s.pool);
  if (choose(s, budget) === 0) return -1;
  let first = -1;
  let planned = 0;
  for (let i = 0; i < s.itemN; i++) {
    if (!s.itemTake[i]) continue;
    if (s.itemRamp[i]) return s.itemHand[i] as number;
    if (first < 0) first = s.itemHand[i] as number;
    planned += s.itemW[i] as number;
  }
  const ramp = rampFirst(s, budget, planned);
  return ramp >= 0 ? ramp : first;
}

/**
 * Second look when the plan has no ramp: a ramp card left out whose mana arrives this turn (`rampNow`) is
 * cast first if it plus the best plan for the mana then left spends more than `planned`. Returns its hand
 * index (the one spending the most; ties: the first in plan order), −1 if none. Overwrites `reach`.
 */
function rampFirst(s: GameState, budget: number, planned: number): number {
  let best = -1;
  let bestTotal = planned;
  for (let i = 0; i < s.itemN; i++) {
    if (!s.itemRamp[i] || s.itemTake[i]) continue;
    const h = s.itemHand[i] as number;
    const now = s.rampNow[s.hand[h] as number] as number;
    const w = s.itemW[i] as number;
    if (now === 0 || budget + now <= bestTotal) continue; // cannot beat it even spending everything
    s.itemW[i] = 0; // left out of the plan for the mana that remains (weight 0 adds nothing)
    const total = w + fillReach(s, Math.min(budget - w + now, MAX_MANA));
    s.itemW[i] = w;
    if (total > bestTotal) {
      best = h;
      bestTotal = total;
    }
  }
  return best;
}

/** Is more mana useful this turn? (The most the hand and command zone could spend grows with one mana.) */
function manaNeeded(s: GameState): boolean {
  const m = totalMana(s.pool);
  if (m >= MAX_MANA) return false;
  s.itemN = 0;
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    if (plannable(s, p)) pushItem(s, h, s.need[p] as number, s.mv[p] as number, false);
  }
  for (let c = 0; c < s.commandZone.length; c++) {
    if (!s.commandZone[c]) continue;
    const p = s.deck.commanders[c] as number;
    if (!castable(s, p)) continue;
    pushItem(s, -1, clamp8(manaNeed(commanderCostNow(s, c))), 0, false);
  }
  if (s.itemN === 0) return false;
  return fillReach(s, m + 1) > fillReach(s, m);
}

// ---------------------------------------------------------------------------------------------------------
// Lands

/** Does land `q` match a search for `mask` (0 = a basic land card, else any of those basic land types)? */
function landMatches(s: GameState, q: number, mask: number): boolean {
  if (s.kind[q] !== LAND) return false;
  return mask === 0 ? ((s.flags[q] as number) & F_BASIC) !== 0 : ((s.landTypes[q] as number) & mask) !== 0;
}

/** Score of a land for colours: missing identity colours first, untapped, more identity colours. */
function landScore(s: GameState, q: number, have: number): number {
  const colours = sourceColours(s, q);
  const gain = popcount(colours & s.identity & ~have);
  return gain * 64 + (entersTapped(s, q) ? 0 : 16) + popcount(colours & (s.identity | MANA.C)) * 2;
}

/** Library position of the best land matching `mask` (−2 = any land), −1 if none. */
function bestLibraryLand(s: GameState, mask: number, have: number): number {
  let best = -1;
  let bestScore = -1;
  for (let pos = s.libTop; pos < s.libSize; pos++) {
    const q = s.lib[pos] as number;
    if (mask === -2 ? s.kind[q] !== LAND : !landMatches(s, q, mask)) continue;
    const score = landScore(s, q, have);
    if (score > bestScore) {
      best = pos;
      bestScore = score;
    }
  }
  return best;
}

/** Hand index of the land to play. */
function chooseLand(s: GameState): number {
  let best = -1;
  let bestGain = -1;
  let bestTapped = false;
  let bestColours = -1;
  let bestAmount = -1;
  let need = -1; // lazily computed: 1 = mana is needed this turn
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    if (s.kind[p] !== LAND) continue;
    let colours = sourceColours(s, p);
    let amount = s.landAmount[p] as number;
    let tapped = entersTapped(s, p);
    const mask = s.fetch[p] as number;
    if (mask >= 0) {
      const pos = bestLibraryLand(s, mask, s.fieldColours);
      if (pos >= 0) {
        const q = s.lib[pos] as number;
        colours = sourceColours(s, q);
        amount = s.landAmount[q] as number;
        tapped = tapped || entersTapped(s, q);
      }
    }
    const gain = popcount(colours & s.identity & ~s.fieldColours);
    const nColours = popcount(colours);
    let better: boolean;
    if (best < 0) better = true;
    else if (gain !== bestGain && (s.polLandColoursFirst || tapped === bestTapped)) better = gain > bestGain;
    else if (tapped !== bestTapped) {
      if (s.polLandTapped === 0) {
        if (need < 0) need = manaNeeded(s) ? 1 : 0;
        better = need === 1 ? !tapped : tapped;
      } else better = s.polLandTapped === 1 ? !tapped : tapped;
    } else better = nColours > bestColours || (nColours === bestColours && amount > bestAmount);
    if (better) {
      best = h;
      bestGain = gain;
      bestTapped = tapped;
      bestColours = nColours;
      bestAmount = amount;
    }
  }
  return best;
}

function playLand(s: GameState, h: number): void {
  const p = removeFromHand(s, h);
  s.landsPlayed++;
  const mask = s.fetch[p] as number;
  if (mask >= 0) {
    const pos = bestLibraryLand(s, mask, s.fieldColours);
    if (pos >= 0) {
      // The fetch land is sacrificed: the land it finds enters instead (tapped if either says so).
      const tapped = entersTapped(s, p);
      const q = takeFromLibrary(s, pos);
      shuffleLibrary(s);
      enterLand(s, q, tapped || entersTapped(s, q));
      return;
    }
  }
  enterLand(s, p, entersTapped(s, p));
}

function landDropsLeft(s: GameState): number {
  return 1 + s.extraOnField + s.extraThisTurn - s.landsPlayed;
}

function hasLandInHand(s: GameState): boolean {
  for (let h = 0; h < s.handN; h++) if (s.kind[s.hand[h] as number] === LAND) return true;
  return false;
}

function playLands(s: GameState): void {
  while (landDropsLeft(s) > 0 && hasLandInHand(s)) playLand(s, chooseLand(s));
}

// ---------------------------------------------------------------------------------------------------------
// Resolving spells

function rampLands(s: GameState, p: number): void {
  const bf = s.rampBf[p] as number;
  const toHand = s.rampHand[p] as number;
  if (bf + toHand === 0) return;
  const mask = s.rampTypes[p] as number;
  let found = false;
  for (let k = 0; k < bf; k++) {
    const pos = bestLibraryLand(s, mask, s.fieldColours);
    if (pos < 0) break;
    const q = takeFromLibrary(s, pos);
    enterLand(s, q, s.rampTapped[p] === 1 || entersTapped(s, q));
    found = true;
  }
  let have = s.fieldColours;
  for (let k = 0; k < toHand; k++) {
    const pos = bestLibraryLand(s, mask, have);
    if (pos < 0) break;
    const q = takeFromLibrary(s, pos);
    have |= sourceColours(s, q);
    addToHand(s, q);
    found = true;
  }
  if (found) shuffleLibrary(s);
}

/** Can tutor `t` find card `q`? Its filter (profile kind), then its card-type mask (CR 205.2a). */
function tutorMatches(s: GameState, q: number, t: number): boolean {
  const k = s.kind[q] as number;
  switch (s.tutor[t]) {
    case 0:
      break;
    case 1:
      if (k !== CREATURE) return false;
      break;
    case 2:
      if (k !== LAND) return false;
      break;
    case 3:
      if (k !== PERMANENT) return false;
      break;
    default:
      if (k !== SPELL) return false;
  }
  const mask = s.tutorMask[t] as number;
  if (mask === 0) return true;
  const types = s.cardTypes[q] as number;
  return s.tutorAll[t] ? (types & mask) === mask : (types & mask) !== 0;
}

/** Does tutor `t` look for lands only (a land filter, or a mask of the land type alone)? */
function landTutor(s: GameState, t: number): boolean {
  return s.tutor[t] === 2 || s.tutorMask[t] === CARD_TYPE.land;
}

function libraryPos(s: GameState, p: number): number {
  for (let pos = s.libTop; pos < s.libSize; pos++) if (s.lib[pos] === p) return pos;
  return -1;
}

/** A piece is at hand: on the battlefield, in hand, or a commander (never in the library). */
function pieceAtHand(s: GameState, p: number): boolean {
  return (s.onField[p] as number) > 0 || (s.inHand[p] as number) > 0 || (s.commanderOf[p] as number) >= 0;
}

/** Library position of a missing piece of the combo with the fewest missing pieces, −1 if none. */
function comboTarget(s: GameState, t: number): number {
  let best = -1;
  let bestMissing = 0;
  for (const combo of s.deck.combos) {
    let missing = 0;
    let target = -1;
    let complete = true;
    for (const p of combo.pieces) {
      if (pieceAtHand(s, p)) continue;
      missing++;
      const pos = libraryPos(s, p);
      if (pos < 0) {
        complete = false;
        break;
      }
      if (target < 0 && tutorMatches(s, p, t)) target = pos;
    }
    if (!complete || target < 0) continue;
    if (best < 0 || missing < bestMissing) {
      best = target;
      bestMissing = missing;
    }
  }
  return best;
}

/** Library position of the card tutor `t` finds, −1 if none. */
function tutorTarget(s: GameState, t: number): number {
  const combo = comboTarget(s, t);
  if (combo >= 0) return combo;
  if (landTutor(s, t)) return bestLibraryLand(s, -2, s.fieldColours);
  // The matching nonland card with the highest mana value castable next turn, else the cheapest.
  let budget = 1;
  for (let i = 0; i < s.fieldN; i++) {
    const q = s.fieldProfile[i] as number;
    if (s.kind[q] === LAND || !s.manaOnce[q]) budget += sourceAmount(s, q);
  }
  let best = -1;
  let bestMv = -1;
  let cheap = -1;
  let cheapMv = MAX_MANA + 1;
  for (let pos = s.libTop; pos < s.libSize; pos++) {
    const q = s.lib[pos] as number;
    if (s.kind[q] === LAND || !tutorMatches(s, q, t) || !((s.flags[q] as number) & F_CASTABLE)) continue;
    const v = s.mv[q] as number;
    if (v <= budget && v > bestMv) {
      best = pos;
      bestMv = v;
    }
    if (v < cheapMv) {
      cheap = pos;
      cheapMv = v;
    }
  }
  return best >= 0 ? best : cheap;
}

function tutor(s: GameState, p: number): void {
  if ((s.tutor[p] as number) < 0) return;
  const pos = tutorTarget(s, p);
  if (pos < 0) return;
  const q = takeFromLibrary(s, pos);
  shuffleLibrary(s);
  const to = s.tutorTo[p];
  if (to === TO_TOP) s.lib[--s.libTop] = q;
  else if (to === TO_BATTLEFIELD && s.kind[q] === LAND) enterLand(s, q, entersTapped(s, q));
  else if (to === TO_BATTLEFIELD && s.kind[q] !== SPELL) resolve(s, q);
  else addToHand(s, q);
}

/** A spell or permanent resolves (it has been paid for). */
function resolve(s: GameState, p: number): void {
  const k = s.kind[p];
  if (k === SPELL) {
    // Ritual mana: single use, this phase only (the pool is rebuilt next turn without it).
    if ((s.manaAmount[p] as number) > 0)
      addPoolEntry(s, s.manaColours[p] as number, s.manaAmount[p] as number, -1, true);
    s.extraThisTurn += s.extraDrops[p] as number;
  } else enter(s, p, s.manaSick[p] ? s.turn + 1 : s.turn);
  if ((s.treasure[p] as number) > 0) makeTreasure(s, p);
  rampLands(s, p);
  tutor(s, p);
  draw(s, s.drawCast[p] as number);
}

/**
 * Policy `holdOnceMana`: is single-use mana held now? Only while a commander is in the command zone, or the
 * deck has combos and none has been assembled yet.
 */
function holding(s: GameState): boolean {
  if (!s.polHold) return false;
  for (let c = 0; c < s.commandZone.length; c++) if (s.commandZone[c]) return true;
  return s.deck.combos.length > 0 && s.rec.comboTurn === 0;
}

/** Casts hand card `h`; false (and the card is skipped until the next cast) when it cannot be paid. */
function castFromHand(s: GameState, h: number, x: number): boolean {
  const p = s.hand[h] as number;
  const hold = ((s.flags[p] as number) & F_PIECE) === 0 && holding(s);
  const spent = payCost(s, s.cost[p] as ManaCost, x, true, hold);
  if (spent < 0) {
    skipCard(s, p);
    return false;
  }
  removeFromHand(s, h);
  s.spent += spent;
  resolve(s, p);
  return true;
}

function castCommanders(s: GameState): boolean {
  for (let c = 0; c < s.commandZone.length; c++) {
    if (!s.commandZone[c]) continue;
    const p = s.deck.commanders[c] as number;
    if (!castable(s, p)) continue;
    const spent = payCost(s, commanderCostNow(s, c), 0, true);
    if (spent < 0) continue;
    s.spent += spent;
    s.commandZone[c] = 0;
    s.casts[c] = (s.casts[c] as number) + 1;
    if (s.rec.commanderTurn[c] === 0) s.rec.commanderTurn[c] = s.turn;
    resolve(s, p);
    return true;
  }
  return false;
}

function castFreeRamp(s: GameState): boolean {
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    if (((s.flags[p] as number) & F_FREE_RAMP) === 0 || s.skip[p] || !castable(s, p)) continue;
    if (!canPay(s.pool, s.cost[p] as ManaCost)) continue;
    if (castFromHand(s, h, 0)) return true;
  }
  return false;
}

/** Policy `rampFirst`: casts the payable ramp card adding the most mana this turn (first in hand on ties). */
function castRamp(s: GameState): boolean {
  let pick = -1;
  let most = -1;
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    if (((s.flags[p] as number) & F_RAMP) === 0 || !plannable(s, p)) continue;
    if ((s.rampNow[p] as number) <= most || !canPay(s.pool, s.cost[p] as ManaCost)) continue;
    pick = h;
    most = s.rampNow[p] as number;
  }
  if (pick < 0) return false;
  // A card that cannot be paid after all is skipped (castFromHand): look again without it.
  return castFromHand(s, pick, 0) || castRamp(s);
}

/** Policy `drawFirst`: casts the payable card drawing the most on resolution (first in hand on ties). */
function castDraw(s: GameState): boolean {
  let pick = -1;
  let most = 0;
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    if ((s.drawCast[p] as number) <= most || !plannable(s, p)) continue;
    if (!canPay(s.pool, s.cost[p] as ManaCost)) continue;
    pick = h;
    most = s.drawCast[p] as number;
  }
  if (pick < 0) return false;
  return castFromHand(s, pick, 0) || castDraw(s);
}

/**
 * The casts that come before planning: the commander (c) and self-paying mana sources (d); with the policy,
 * ramp (before or after the commander) and card draw. True when a card was cast.
 */
function castFirst(s: GameState): boolean {
  if (s.polRamp === 2 && castRamp(s)) return true;
  if (castCommanders(s) || castFreeRamp(s)) return true;
  if (s.polRamp === 1 && castRamp(s)) return true;
  return s.polDraw && castDraw(s);
}

function castXSpell(s: GameState): boolean {
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    const f = s.flags[p] as number;
    if ((f & F_X) === 0 || s.skip[p] || !castable(s, p)) continue;
    const x = maxX(s.pool, s.cost[p] as ManaCost);
    if (x < 1) {
      skipCard(s, p);
      continue;
    }
    if (castFromHand(s, h, x)) return true;
  }
  return false;
}

/**
 * Can some spell in hand (not a ritual) or a commander be paid now? With `keyOnly` (`holdOnceMana`) only
 * combo pieces in hand count, besides the commanders.
 */
function anythingPayable(s: GameState, keyOnly: boolean): boolean {
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    if (keyOnly && ((s.flags[p] as number) & F_PIECE) === 0) continue;
    if (plannable(s, p) && canPay(s.pool, s.cost[p] as ManaCost)) return true;
  }
  for (let c = 0; c < s.commandZone.length; c++) {
    const p = s.deck.commanders[c] as number;
    if (s.commandZone[c] && castable(s, p) && canPay(s.pool, commanderCostNow(s, c))) return true;
  }
  return false;
}

/** Casts a ritual whose mana lets another spell be cast this turn. */
function tryRitual(s: GameState): boolean {
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    const f = s.flags[p] as number;
    if ((f & F_RITUAL) === 0 || s.skip[p] || !castable(s, p)) continue;
    const count = saveAmounts(s, s.snapshot);
    const onceN = s.poolOnceN;
    let enables = false;
    if (payCost(s, s.cost[p] as ManaCost, 0, false) >= 0) {
      addPoolEntry(s, s.manaColours[p] as number, s.manaAmount[p] as number, -1, true);
      enables = anythingPayable(s, holding(s));
    }
    restoreAmounts(s, s.snapshot, count);
    s.poolOnceN = onceN;
    if (enables && castFromHand(s, h, 0)) return true;
    skipCard(s, p);
  }
  return false;
}

// ---------------------------------------------------------------------------------------------------------
// Combos

/** Every piece on the battlefield, or in hand / command zone with enough unspent mana for all of those. */
function assembled(s: GameState, pieces: readonly number[]): boolean {
  let toCast = 0;
  let lands = 0;
  for (const p of pieces) {
    if ((s.onField[p] as number) > 0) continue;
    const c = s.commanderOf[p] as number;
    if (c >= 0 && s.commandZone[c]) {
      if (((s.flags[p] as number) & F_CASTABLE) === 0) return false;
      toCast++;
    } else if ((s.inHand[p] as number) > 0) {
      if (s.kind[p] === LAND) lands++;
      else if (((s.flags[p] as number) & F_CASTABLE) === 0) return false;
      else toCast++;
    } else return false;
  }
  if (lands > landDropsLeft(s)) return false;
  if (toCast === 0) return true;
  const count = saveAmounts(s, s.snapshot);
  const onceN = s.poolOnceN;
  let ok = true;
  for (const p of pieces) {
    if ((s.onField[p] as number) > 0 || s.kind[p] === LAND) continue;
    const c = s.commanderOf[p] as number;
    const cost = c >= 0 && s.commandZone[c] ? commanderCostNow(s, c) : (s.cost[p] as ManaCost);
    if (payCost(s, cost, 0, false) < 0) {
      ok = false;
      break;
    }
  }
  restoreAmounts(s, s.snapshot, count);
  s.poolOnceN = onceN;
  return ok;
}

function comboWins(s: GameState, i: number): boolean {
  const win = s.deck.combos[i]?.win;
  return win === "table" || (win === "one" && s.opponents === 1);
}

function checkCombos(s: GameState): void {
  if (s.combosDone) return;
  const rec = s.rec;
  const combos = s.deck.combos;
  for (let i = 0; i < combos.length; i++) {
    const wins = comboWins(s, i);
    // Once a combo was assembled only a winning one still matters (and only before the kill).
    if (rec.comboTurn !== 0 && (!wins || rec.killTurn !== 0)) continue;
    if (!assembled(s, (combos[i] as (typeof combos)[number]).pieces)) continue;
    if (rec.comboTurn === 0 || (rec.comboTurn === s.turn && !comboWins(s, rec.comboIndex))) {
      rec.comboTurn = s.turn;
      rec.comboIndex = i;
    }
    if (wins && rec.killTurn === 0) {
      rec.killTurn = s.turn;
      rec.killCause = 3;
    }
  }
  s.combosDone = rec.comboTurn !== 0 && (rec.killTurn !== 0 || !s.hasWinCombo);
}

// ---------------------------------------------------------------------------------------------------------
// Phases

function mainPhase(s: GameState): void {
  buildPool(s);
  s.skip.fill(0);
  s.skipN = 0;
  // Every pass either casts a card (it leaves the hand or the command zone) or marks one skipped, so the
  // loop ends; MAX_ACTIONS is a safety net.
  for (let action = 0; action < MAX_ACTIONS && !s.decked; action++) {
    playLands(s);
    checkCombos(s);
    if (castFirst(s)) {
      clearSkips(s);
      continue;
    }
    const h = planNext(s);
    if (h >= 0) {
      if (castFromHand(s, h, 0)) clearSkips(s);
      continue;
    }
    if (castXSpell(s) || tryRitual(s)) {
      clearSkips(s);
      continue;
    }
    break;
  }
  if (!s.decked) checkCombos(s);
}

function combat(s: GameState): void {
  const t = s.turn;
  let dealt = 0;
  for (let i = 0; i < s.fieldN; i++) {
    const p = s.fieldProfile[i] as number;
    const pow = s.power[p] as number;
    if (pow === 0 || s.kind[p] !== CREATURE) continue;
    // CR 508.1a: only untapped creatures that have haste or were controlled since the turn began attack; a
    // creature that tapped for mana this turn stays home.
    if (s.fieldTurn[i] === t && ((s.flags[p] as number) & F_HASTE) === 0) continue;
    if (s.fieldTapped[i] === t) continue;
    dealt += pow;
    const c = s.commanderOf[p] as number;
    if (c >= 0) {
      const before = s.commanderDamage[c] as number;
      const after = before + pow;
      s.commanderDamage[c] = after;
      // CR 903.10a: 21 combat damage from this commander kills the opponent it has been attacking.
      if (before < COMMANDER_DAMAGE && after >= COMMANDER_DAMAGE && s.commanderKills < s.opponents) {
        s.commanderKills++;
        s.credited[c] = after;
      }
    }
  }
  s.damage += dealt;
  const rec = s.rec;
  if (dealt === 0 || rec.killTurn !== 0) return;
  if (s.damage >= LIFE * s.opponents) {
    rec.killTurn = t;
    rec.killCause = 1;
    return;
  }
  if (s.commanderKills === 0) return;
  let credited = 0;
  for (let c = 0; c < s.credited.length; c++) credited += s.credited[c] as number;
  if (s.damage - credited >= LIFE * (s.opponents - s.commanderKills)) {
    rec.killTurn = t;
    rec.killCause = 2;
  }
}

/** Hand index to discard in cleanup. */
function chooseDiscard(s: GameState): number {
  let lands = 0;
  let firstLand = -1;
  let best = -1;
  let bestMv = -1;
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    const f = s.flags[p] as number;
    if (s.kind[p] === LAND) {
      lands++;
      if (firstLand < 0) firstLand = h;
      continue;
    }
    if ((f & F_CASTABLE) === 0) return h;
    if ((f & F_PIECE) === 0 && (s.mv[p] as number) > bestMv) {
      best = h;
      bestMv = s.mv[p] as number;
    }
  }
  if (lands > s.polDiscardLands) return firstLand;
  if (best >= 0) return best;
  if (firstLand >= 0) return firstLand;
  return 0;
}

function cleanup(s: GameState): void {
  while (s.handN > HAND_SIZE) removeFromHand(s, chooseDiscard(s));
}

function recordTurn(s: GameState): void {
  const rec = s.rec;
  const i = s.turn - 1;
  rec.landsInPlay[i] = clamp8(s.landsOnField);
  rec.manaSpent[i] = clamp8(s.spent);
  rec.manaAvailable[i] = clamp8(s.spent + unspentRepeatable(s));
  recomputeFieldColours(s);
  rec.colours[i] = s.fieldColours;
  if (s.turn <= Math.min(8, s.maxTurns)) {
    rec.cardsSeen = s.seenCards;
    rec.landsSeen = s.seenLands;
  }
}

function resetGame(s: GameState): void {
  s.inHand.fill(0);
  s.onField.fill(0);
  s.fieldN = 0;
  s.landsOnField = 0;
  s.fieldColours = 0;
  s.extraOnField = 0;
  s.drawOnField = 0;
  s.commandZone.fill(1);
  s.casts.fill(0);
  s.commanderDamage.fill(0);
  s.credited.fill(0);
  s.damage = 0;
  s.commanderKills = 0;
  s.tokenN = 0;
  s.decked = false;
  s.combosDone = s.deck.combos.length === 0;
  clearManaPool(s.pool);
  s.poolOnceN = 0;
  s.poolCreatureN = 0;
}

/**
 * Plays one game into `out` (which must be reset, `resetGameRecord`, and sized for `opts.maxTurns` and the
 * deck's commanders). `state` must come from `createGameState(deck, opts)`.
 */
export function playGame(
  deck: CompiledDeck,
  opts: GoldfishOptions,
  rng: Rng,
  state: GameState,
  out: GameRecord,
): void {
  const s = state;
  s.deck = deck;
  s.rng = rng;
  s.rec = out;
  resetGame(s);

  const opening = openingHand(deck, opts.mulligan, rng, s.lib, s.hand);
  s.handN = opening.handSize;
  s.libTop = opening.libraryTop;
  let lands = 0;
  for (let h = 0; h < s.handN; h++) {
    const p = s.hand[h] as number;
    s.inHand[p] = (s.inHand[p] as number) + 1;
    if (s.kind[p] === LAND) lands++;
  }
  out.mulligans = opening.mulligans;
  out.handSize = opening.handSize;
  out.openingLands = lands;
  s.seenCards = opening.handSize;
  s.seenLands = lands;

  for (let t = 1; t <= s.maxTurns; t++) {
    s.turn = t;
    s.landsPlayed = 0;
    s.extraThisTurn = 0;
    s.spent = 0;
    clearManaPool(s.pool);
    s.poolOnceN = 0;
    s.poolCreatureN = 0;
    if (s.removeOn[t]) removeCommanders(s);
    if (s.drawOnField > 0) draw(s, s.drawOnField);
    if (!s.decked && (t > 1 || s.firstDraw)) draw(s, 1);
    if (!s.decked) mainPhase(s);
    if (s.decked) {
      out.decked = true;
      if (out.firstMissedDrop === 0 && s.landsPlayed === 0) out.firstMissedDrop = t;
      recordTurn(s);
      return;
    }
    combat(s);
    cleanup(s);
    if (s.landsPlayed === 0 && out.firstMissedDrop === 0) out.firstMissedDrop = t;
    recordTurn(s);
  }
}
