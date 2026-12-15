/**
 * The mana pool (CR 106.4): mana added by abilities waits here until it is spent or the step or phase ends
 * (CR 500.5, 703.4q). Each mana remembers its type, its source, snow, restrictions (CR 106.6) and whether an
 * effect keeps it from emptying (Birgi, Upwelling).
 */
import { MANA_TYPES } from "./symbols.ts";
import type { ManaPoolState, ManaType, ManaUnit } from "./types.ts";

export const EMPTY_MANA_POOL: ManaPoolState = { units: [] };

/** Adds mana to the pool (CR 106.4). */
export function addMana(pool: ManaPoolState, units: readonly ManaUnit[]): ManaPoolState {
  return { units: [...pool.units, ...units] };
}

/** Mana of each type in the pool. */
export function poolCounts(pool: ManaPoolState): Record<ManaType, number> {
  const out: Record<ManaType, number> = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  for (const u of pool.units) out[u.type]++;
  return out;
}

export function poolTotal(pool: ManaPoolState): number {
  return pool.units.length;
}

/** The pool without the units at `indexes` (spent mana, CR 118.3a). */
export function removeFromPool(pool: ManaPoolState, indexes: readonly number[]): ManaPoolState {
  const drop = new Set(indexes);
  return { units: pool.units.filter((_, i) => !drop.has(i)) };
}

/** "{W}{U}{U}{C}" — what a player announces is in the pool (CR 106.4a, 106.4b). */
export function formatPool(pool: ManaPoolState): string {
  const counts = poolCounts(pool);
  return MANA_TYPES.map((t) => `{${t}}`.repeat(counts[t])).join("");
}

/** What emptying the pool did (CR 500.5): the pool left and the mana lost. */
export interface PoolEmptying {
  readonly pool: ManaPoolState;
  readonly lost: readonly ManaUnit[];
}

/**
 * Empties the pool as a step or phase ends (CR 500.5, 703.4q). Mana an effect keeps "until end of turn" stays
 * until the turn's last step ends (`endOfTurn`); mana kept "always" stays.
 */
export function emptyManaPool(pool: ManaPoolState, options: { endOfTurn?: boolean } = {}): PoolEmptying {
  const kept: ManaUnit[] = [];
  const lost: ManaUnit[] = [];
  for (const u of pool.units) {
    const stays = u.keep === "always" || (u.keep === "endOfTurn" && !options.endOfTurn);
    (stays ? kept : lost).push(u);
  }
  return { pool: { units: kept }, lost };
}
