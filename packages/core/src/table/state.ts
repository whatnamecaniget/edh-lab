import { normaliseColours } from "../colour.ts";
import { createRng, deriveSeed } from "../sim/rng.ts";
import type { ManaCost } from "../sim/types.ts";
import type { TableCard, TableFace, TablePlayer, TableSetup, TableState, Zones } from "./types.ts";

export const STARTING_LIFE = 40;
export const OPENING_HAND = 7;
export const MAX_PLAYERS = 8;
export const UNDO_LIMIT = 50;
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
 * cards each (CR 903.7), before the first turn (`turn` 0, the mulligan stage). Library ids follow deck
 * order and are given before the shuffle, so an id says nothing about where a card lies.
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
    const ordered = p.deck.map((face) => newCard(nextId++, seat, face, null));
    const library = seededShuffle(ordered, setup.seed, shuffles++);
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
    undo: [],
  };
}
