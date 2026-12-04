/**
 * Partner-pair keys in `edhrec.json.gz` (CR 702.124a, 702.124c, 903.4).
 *
 * Canonical key: the two commanders' oracle ids, sorted ascending (plain string order) and joined by "+".
 * Oracle ids are UUIDs, so they never contain "+", and a single-commander key never does either.
 * The data step (packages/data/src/edhrec) builds the same key; its tests pin the format.
 */
import type { EdhrecCommanderInput, EdhrecInput } from "./types.ts";

export const PAIR_KEY_SEPARATOR = "+";

/** Canonical key for a commander pair (order of the arguments does not matter). */
export function pairKey(a: string, b: string): string {
  return a <= b ? `${a}${PAIR_KEY_SEPARATOR}${b}` : `${b}${PAIR_KEY_SEPARATOR}${a}`;
}

/** The two oracle ids of a pair key, or null for a single-commander key. */
export function splitPairKey(key: string): [string, string] | null {
  const parts = key.split(PAIR_KEY_SEPARATOR);
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return [parts[0], parts[1]];
}

/**
 * The EDHREC pages to merge for a deck's commanders. With two commanders and a pair page in the cache, only
 * the pair page (it is the pair's own list); otherwise each commander's own page, so a partner pair that was
 * not fetched still gets the union of both single lists instead of nothing.
 */
export function edhrecPagesFor(
  commanders: readonly { oid: string }[],
  edhrec: EdhrecInput,
): EdhrecCommanderInput[] {
  const [a, b] = commanders;
  if (a && b && commanders.length === 2) {
    const pair = edhrec.commanders[pairKey(a.oid, b.oid)];
    if (pair) return [pair];
  }
  return commanders.flatMap((c) => {
    const page = edhrec.commanders[c.oid];
    return page ? [page] : [];
  });
}
