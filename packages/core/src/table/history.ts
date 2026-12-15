/**
 * Undo history as per-action changes: for each action only the piles and player fields it changed, as they
 * were before it. Card objects are never mutated (apply replaces them), so a pile's unchanged cards are
 * found by identity and a draw records one card, not a whole library.
 */

import type {
  PileChange,
  PlayerChange,
  PlayerFields,
  PlayerZone,
  TableCard,
  TableChange,
  TablePlayer,
  TableState,
} from "./types.ts";
import { PLAYER_ZONES } from "./types.ts";

/** The splice that turns `after` back into `before`, or undefined when they hold the same objects. */
export function pileChange(
  before: readonly TableCard[],
  after: readonly TableCard[],
): PileChange | undefined {
  const n = Math.min(before.length, after.length);
  let head = 0;
  while (head < n && before[head] === after[head]) head++;
  if (head === before.length && head === after.length) return undefined;
  let tail = 0;
  while (tail < n - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return { at: head, count: after.length - head - tail, cards: before.slice(head, before.length - tail) };
}

function revertPile(pile: readonly TableCard[], change: PileChange | undefined): readonly TableCard[] {
  if (!change) return pile;
  const out = pile.slice();
  out.splice(change.at, change.count, ...change.cards);
  return out;
}

const fieldsOf = (p: TablePlayer): PlayerFields => ({
  life: p.life,
  commanderCasts: p.commanderCasts,
  commanderDamage: p.commanderDamage,
  counters: p.counters,
  mulligans: p.mulligans,
  drewFromEmpty: p.drewFromEmpty,
});

const sameJson = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

function playerChange(before: TablePlayer, after: TablePlayer): PlayerChange | undefined {
  const zones: Partial<Record<PlayerZone, PileChange>> = {};
  let anyZone = false;
  for (const zone of PLAYER_ZONES) {
    const c = pileChange(before.zones[zone], after.zones[zone]);
    if (c) {
      zones[zone] = c;
      anyZone = true;
    }
  }
  const fields = fieldsOf(before);
  const fieldsChanged = !sameJson(fields, fieldsOf(after));
  if (!anyZone && !fieldsChanged) return undefined;
  return { seat: before.seat, ...(fieldsChanged && { fields }), ...(anyZone && { zones }) };
}

/** What `after` changed relative to `before` (same table, one action apart). */
export function tableChange(before: TableState, after: Omit<TableState, "undo">): TableChange {
  const players: PlayerChange[] = [];
  before.players.forEach((p, i) => {
    const c = playerChange(p, after.players[i] as TablePlayer);
    if (c) players.push(c);
  });
  const stack = pileChange(before.stack, after.stack);
  const looksChanged = !sameJson(before.looks, after.looks);
  const revealedChanged = !sameJson(before.revealed, after.revealed);
  return {
    shuffles: before.shuffles,
    turn: before.turn,
    active: before.active,
    ...(stack && { stack }),
    ...(looksChanged && { looks: before.looks }),
    ...(revealedChanged && { revealed: before.revealed }),
    players,
  };
}

/** `state` with `change` taken back (the undo list itself is left to the caller). */
export function revert(state: TableState, change: TableChange): TableState {
  const bySeat = new Map(change.players.map((c) => [c.seat, c]));
  return {
    ...state,
    shuffles: change.shuffles,
    turn: change.turn,
    active: change.active,
    stack: revertPile(state.stack, change.stack),
    looks: change.looks ?? state.looks,
    revealed: change.revealed ?? state.revealed,
    players: state.players.map((p) => {
      const c = bySeat.get(p.seat);
      if (!c) return p;
      const zones = c.zones;
      return {
        ...p,
        ...c.fields,
        zones: zones
          ? {
              library: revertPile(p.zones.library, zones.library),
              hand: revertPile(p.zones.hand, zones.hand),
              battlefield: revertPile(p.zones.battlefield, zones.battlefield),
              graveyard: revertPile(p.zones.graveyard, zones.graveyard),
              exile: revertPile(p.zones.exile, zones.exile),
              command: revertPile(p.zones.command, zones.command),
            }
          : p.zones,
      };
    }),
  };
}
