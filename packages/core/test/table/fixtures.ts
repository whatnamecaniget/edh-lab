import { apply } from "../../src/table/apply.ts";
import { createTable } from "../../src/table/state.ts";
import type {
  TableAction,
  TableCard,
  TableError,
  TableFace,
  TableState,
  TableZone,
} from "../../src/table/types.ts";

/** A unique face per seat and slot, so a leaked card can be recognised by its oracle id or name. */
export const face = (seat: number, i: number): TableFace => ({
  oracleId: `oracle-${seat}-${i}`,
  name: `Card ${seat}-${String(i).padStart(2, "0")}`,
});

export const commanderFace = (seat: number, i = 0, ci = "G"): TableFace => ({
  oracleId: `commander-${seat}-${i}`,
  name: `Commander ${seat}-${i}`,
  ci,
});

/** `players` seats, each with 99 cards and one commander (two when `partners`). */
export function table(players = 4, seed = 1, partners = false): TableState {
  return createTable({
    seed,
    players: Array.from({ length: players }, (_, seat) => ({
      name: `P${seat}`,
      deck: Array.from({ length: partners ? 98 : 99 }, (_, i) => face(seat, i)),
      commanders: partners
        ? [commanderFace(seat, 0, "W"), commanderFace(seat, 1, "U")]
        : [commanderFace(seat)],
    })),
  });
}

/** `xs[i]` (negative counts from the end), failing the test when it is missing. */
export function nth<T>(xs: readonly T[] | null | undefined, i: number): T {
  const x = xs?.at(i);
  if (x === undefined) throw new Error(`no item ${i}`);
  return x;
}

/** The first n items as a tuple, failing the test when there are fewer. */
export function first<T>(xs: readonly T[], n: 2): [T, T];
export function first<T>(xs: readonly T[], n: 3): [T, T, T];
export function first<T>(xs: readonly T[], n: number): T[] {
  return Array.from({ length: n }, (_, i) => nth(xs, i));
}

/** The card with this id, failing the test when it is gone. */
export function cardOf(state: TableState, id: number): TableCard {
  const z = zoneOf(state, id);
  if (!z) throw new Error(`no card ${id}`);
  return z.card;
}

/** Applies and fails the test when refused. */
export function ok(state: TableState, action: TableAction, actor: number, allowed = false): TableState {
  const r = apply(state, action, actor, { allowed });
  if (!r.ok) throw new Error(`refused: ${r.error}`);
  return r.state;
}

export function refused(state: TableState, action: TableAction, actor: number, allowed = false): TableError {
  const r = apply(state, action, actor, { allowed });
  if (r.ok) throw new Error(`expected a refusal for ${action.type}`);
  return r.error;
}

export function zoneOf(
  state: TableState,
  id: number,
): { zone: TableZone; seat: number; card: TableCard } | null {
  const s = state.stack.find((c) => c.id === id);
  if (s) return { zone: "stack", seat: -1, card: s };
  for (const p of state.players) {
    for (const [zone, cards] of Object.entries(p.zones)) {
      const card = cards.find((c) => c.id === id);
      if (card) return { zone: zone as TableZone, seat: p.seat, card };
    }
  }
  return null;
}

export function deepFreeze<T>(x: T): T {
  if (typeof x === "object" && x !== null && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}
