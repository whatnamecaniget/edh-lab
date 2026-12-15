import { normaliseColours } from "../colour.ts";
import { createRng, deriveSeed } from "../sim/rng.ts";
import type { ManaCost } from "../sim/types.ts";
import type { TableCard, TableFace, TablePlayer, TableSetup, TableState, Zones } from "./types.ts";

export const STARTING_LIFE = 40;
/** Seed stream for the order library ids are handed out in, apart from the shuffle streams. */
const ID_STREAM = 0x1d5eed;
export const OPENING_HAND = 7;
export const MAX_PLAYERS = 8;
export const UNDO_LIMIT = 50;
/** Public reveals kept for the table to read back. */
export const REVEAL_LIMIT = 10;
/** CR 903.10a: 21 combat damage from one commander. */
export const COMMANDER_DAMAGE_LIMIT = 21;
/** CR 704.5c: ten poison counters. */
export const POISON_LIMIT = 10;

/** CR 903.8: {2} more for each previous cast from the command zone. */
export const commanderTax = (casts: number): number => 2 * Math.max(0, casts);

/** A commander's cost after `casts` previous casts from the command zone (CR 903.8). */
export function withTax(cost: ManaCost, casts: number): ManaCost {
  const tax = commanderTax(casts);
  return tax === 0 ? cost : { ...cost, generic: cost.generic + tax, mv: cost.mv + tax };
}

/** Cards a player puts on the bottom after keeping: one per mulligan, the first one free (CR 103.5, 103.5c). */
export const mulliganBottomCount = (mulligans: number): number => Math.max(0, mulligans - 1);

/** CR 903.4: a player's colour identity is that of their commanders together (partners combine). */
export const commanderIdentity = (player: TablePlayer): string =>
  normaliseColours(player.commanders.map((c) => c.ci ?? "").join(""));

/**
 * Whether the player has lost: 0 or less life (CR 704.5a), drew from an empty library (704.5b), ten poison
 * (704.5c) or 21 combat damage from one commander (903.10a). Derived, so correcting the cause undoes it.
 */
export function hasLost(player: TablePlayer): boolean {
  return (
    player.life <= 0 ||
    player.drewFromEmpty ||
    (player.counters.poison ?? 0) >= POISON_LIMIT ||
    player.commanderDamage.some((row) => row.some((d) => d >= COMMANDER_DAMAGE_LIMIT))
  );
}

/**
 * The library with a fresh block of ids (`nextId` up), handed out in a seeded order of its own. Called on every
 * shuffle, every card put into a library and every look, so a library card's id says nothing about when it
 * got there or where it lies. The caller advances `nextId` by the library's length.
 */
export function issueLibraryIds(library: readonly TableCard[], seed: number, nextId: number): TableCard[] {
  const ids = seededShuffle(
    library.map((_, i) => nextId + i),
    deriveSeed(seed, ID_STREAM),
    nextId,
  );
  return library.map((c, i) => ({ ...c, id: ids[i] as number }));
}

/** Fisher–Yates on a copy, with stream `n` of `seed` (the same algorithm as sim/rng `shuffle`). */
export function seededShuffle<T>(items: readonly T[], seed: number, n: number): T[] {
  const a = items.slice();
  const rng = createRng(deriveSeed(seed, n));
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const t = a[i] as T;
    a[i] = a[j] as T;
    a[j] = t;
  }
  return a;
}

const newCard = (id: number, owner: number, face: TableFace, commander: number | null): TableCard => ({
  id,
  owner,
  controller: owner,
  face,
  token: false,
  commander,
  tapped: false,
  faceDown: false,
  counters: {},
  attachedTo: null,
});

/**
 * A new game: commanders in the command zone (CR 903.6), libraries shuffled (CR 103.3), 40 life and seven
 * cards each (CR 903.7), before the first turn (`turn` 0, the mulligan stage). Library ids come from
 * `issueLibraryIds`, so an id tells neither where a card lies nor where it was in the deck list. Throws on a setup the host should never build (no players, more
 * than `MAX_PLAYERS`, a first player who is not a seat).
 */
export function createTable(setup: TableSetup): TableState {
  const n = setup.players.length;
  if (n < 1 || n > MAX_PLAYERS) throw new Error(`A table seats 1 to ${MAX_PLAYERS} players`);
  const first = setup.firstPlayer ?? 0;
  if (!Number.isInteger(first) || first < 0 || first >= n) throw new Error("First player is not a seat");
  let nextId = 1;
  let shuffles = 0;
  const players = setup.players.map((p, seat): TablePlayer => {
    const command = p.commanders.map((face, i) => newCard(nextId++, seat, face, i));
    const faces = seededShuffle(p.deck, setup.seed, shuffles++);
    const library = issueLibraryIds(
      faces.map((face) => newCard(0, seat, face, null)),
      setup.seed,
      nextId,
    );
    nextId += library.length;
    const hand = library.splice(0, OPENING_HAND).map((c) => ({ ...c, id: nextId++ }));
    const zones: Zones = { library, hand, battlefield: [], graveyard: [], exile: [], command };
    return {
      seat,
      name: p.name,
      life: STARTING_LIFE,
      commanders: p.commanders.slice(),
      commanderCasts: p.commanders.map(() => 0),
      commanderDamage: setup.players.map((q) => q.commanders.map(() => 0)),
      counters: {},
      mulligans: 0,
      drewFromEmpty: false,
      zones,
    };
  });
  return {
    v: 1,
    seed: setup.seed,
    shuffles,
    nextId,
    turn: 0,
    active: first,
    firstPlayer: first,
    players,
    stack: [],
    looks: [],
    revealed: [],
    undo: [],
  };
}
