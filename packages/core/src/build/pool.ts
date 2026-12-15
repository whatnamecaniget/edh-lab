/**
 * Work done once per card pool (the 30,000-card catalogue is the same for every build), kept per pool object.
 * T-152: a pool changed in place (a card added, removed or replaced in the same array or map) must not get the
 * old work back, so each entry keeps a copy of the pool's cards and is used only while the pool still holds
 * exactly those cards, in that order. Checking costs one pass over the pool, far less than the work it saves.
 */
import type { CompactCard } from "../card.ts";

export type CardPool = ReadonlyMap<string, CompactCard> | readonly CompactCard[];

const cardsOf = (pool: CardPool): readonly CompactCard[] =>
  Array.isArray(pool)
    ? (pool as readonly CompactCard[])
    : [...(pool as ReadonlyMap<string, CompactCard>).values()];

function same(a: readonly CompactCard[], b: readonly CompactCard[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** A cache of one value per card pool, rebuilt when the pool's cards change. */
export class PoolCache<T> {
  private readonly known = new WeakMap<object, { cards: readonly CompactCard[]; value: T }>();

  /** The value for `pool`, made by `make` (given the pool's cards) when there is none or the pool changed. */
  get(pool: CardPool, make: (cards: readonly CompactCard[]) => T): T {
    const cards = cardsOf(pool);
    const hit = this.known.get(pool);
    if (hit && same(hit.cards, cards)) return hit.value;
    const value = make(cards);
    this.known.set(pool, { cards: [...cards], value });
    return value;
  }
}
