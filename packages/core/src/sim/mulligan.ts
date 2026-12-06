/**
 * Game setup for the goldfish simulator: the commanders stay in the command zone (CR 903.6, they are not
 * in `deck.library`), the library is shuffled, seven cards are drawn (CR 903.7), and the London mulligan
 * (CR 103.5) is applied with a deterministic keep/bottom policy (`MulliganRule`). The first mulligan is
 * free when `rule.freeFirst` (CR 103.5c, multiplayer). Reads only `kind === "land"` and `cost.mv`.
 * With `rule.minPlays` a seven is kept only if it also has that many nonland cards of mana value at most
 * its lands + 1.
 */
import { type Rng, shuffle } from "./rng.ts";
import type { CardProfile, CompiledDeck, MulliganRule } from "./types.ts";

export const DEFAULT_MULLIGAN: MulliganRule = {
  minLands: 2,
  maxLands: 5,
  maxMulligans: 3,
  freeFirst: true,
  bottomLandsAbove: 3,
};

/** Starting hand size (CR 103.5, CR 903.7). */
const HAND = 7;

export interface OpeningHand {
  /** Cards in the kept hand: hand[0..handSize). */
  handSize: number;
  /** Mulligans taken, the free one included. */
  mulligans: number;
  /** Index of the next card to draw in `lib` (= handSize; lib[0..handSize) holds a copy of the hand). */
  libraryTop: number;
  /** Bottomed cards are lib[libraryEnd..deck.library.length), in the order they were put there. */
  libraryEnd: number;
}

// Per-call scratch space (≤ 7 cards), reused so a game setup allocates only its result object.
const bottomed = new Uint16Array(HAND);
const taken = new Uint8Array(HAND);

const isLand = (profiles: readonly CardProfile[], i: number): boolean => profiles[i]?.kind === "land";

/**
 * Copies `deck.library` into `lib`, shuffles it, and mulligans until the policy keeps; then moves the
 * bottomed cards to the end of `lib` and the kept cards into `hand`. In place: `lib` needs room for the
 * library, `hand` for seven cards. The library is lib[libraryTop..deck.library.length).
 */
export function openingHand(
  deck: CompiledDeck,
  rule: MulliganRule,
  rng: Rng,
  lib: Uint16Array,
  hand: Uint16Array,
): OpeningHand {
  const profiles = deck.profiles;
  const n = deck.library.length;
  lib.set(deck.library);
  const drawn = Math.min(HAND, n);
  const free = rule.freeFirst ? 1 : 0;
  // CR 103.5: no further mulligans once the opening hand would be zero cards.
  const maxMulligans = drawn === 0 ? 0 : Math.min(Math.max(0, Math.floor(rule.maxMulligans)), drawn + free);

  const minPlays = rule.minPlays ?? 0;
  let mulligans = 0;
  for (;;) {
    shuffle(lib, rng, 0, n);
    if (mulligans >= maxMulligans) break;
    let lands = 0;
    for (let i = 0; i < drawn; i++) if (isLand(profiles, lib[i] as number)) lands++;
    if (
      lands >= rule.minLands &&
      lands <= rule.maxLands &&
      (minPlays <= 0 || plays(profiles, lib, drawn, lands) >= minPlays)
    )
      break;
    mulligans++;
  }

  const bottoms = Math.min(Math.max(0, mulligans - free), drawn);
  chooseBottom(profiles, lib, drawn, bottoms, rule.bottomLandsAbove);

  // Kept cards to hand and to the top of lib, the rest of the library up, bottomed cards last.
  let handSize = 0;
  for (let i = 0; i < drawn; i++) if (taken[i] === 0) hand[handSize++] = lib[i] as number;
  lib.copyWithin(handSize, drawn, n);
  for (let i = 0; i < handSize; i++) lib[i] = hand[i] as number;
  const libraryEnd = n - bottoms;
  for (let b = 0; b < bottoms; b++) lib[libraryEnd + b] = bottomed[b] as number;
  return { handSize, mulligans, libraryTop: handSize, libraryEnd };
}

/**
 * Picks `count` of lib[0..drawn) to bottom, filling `bottomed` in order and flagging them in `taken`:
 * a land while lands in hand exceed `landsAbove`, else the highest mana value nonland (first on ties),
 * else a land.
 */
function chooseBottom(
  profiles: readonly CardProfile[],
  lib: Uint16Array,
  drawn: number,
  count: number,
  landsAbove: number,
): void {
  let lands = 0;
  for (let i = 0; i < drawn; i++) {
    taken[i] = 0;
    if (isLand(profiles, lib[i] as number)) lands++;
  }
  for (let b = 0; b < count; b++) {
    let pick = -1;
    if (lands === 0 || lands <= landsAbove) pick = highestNonland(profiles, lib, drawn);
    if (pick < 0) pick = firstLand(profiles, lib, drawn);
    if (pick < 0) return;
    taken[pick] = 1;
    bottomed[b] = lib[pick] as number;
    if (isLand(profiles, lib[pick] as number)) lands--;
  }
}

/** Nonland cards of lib[0..drawn) with mana value at most `lands` + 1. */
function plays(profiles: readonly CardProfile[], lib: Uint16Array, drawn: number, lands: number): number {
  let n = 0;
  for (let i = 0; i < drawn; i++) {
    const p = profiles[lib[i] as number];
    if (p !== undefined && p.kind !== "land" && p.cost.mv <= lands + 1) n++;
  }
  return n;
}

function highestNonland(profiles: readonly CardProfile[], lib: Uint16Array, drawn: number): number {
  let pick = -1;
  let best = -1;
  for (let i = 0; i < drawn; i++) {
    if (taken[i] !== 0) continue;
    const p = profiles[lib[i] as number];
    if (p === undefined || p.kind === "land") continue;
    if (p.cost.mv > best) {
      best = p.cost.mv;
      pick = i;
    }
  }
  return pick;
}

function firstLand(profiles: readonly CardProfile[], lib: Uint16Array, drawn: number): number {
  for (let i = 0; i < drawn; i++) if (taken[i] === 0 && isLand(profiles, lib[i] as number)) return i;
  return -1;
}
