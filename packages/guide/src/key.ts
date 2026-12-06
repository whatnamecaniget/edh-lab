/**
 * `deckKey`: a stable content hash of a deck list, so a guide belongs to the exact list it was written for
 * (`guide/<deckKey>.json` on `data`). Only card identity counts: commander oracle ids, companion oracle id
 * and `oracle id x quantity` of the other cards (repeated entries summed). Order, names, deck id and deck name
 * do not. Pure (no Node APIs), so the web app can compute the same key.
 *
 * Canonical string: `c:<sorted commander oids joined by ,>|p:<companion oid or empty>|<sorted "oid*qty"
 * joined by ,>`, hashed with 64-bit FNV-1a over its UTF-16 code units, written as 16 lower-case hex digits.
 */

interface Ref {
  oid: string;
  /** Not part of the key. */
  name?: string;
}

export interface KeyedDeck {
  commanders: readonly Ref[];
  companion?: Ref;
  cards: readonly (Ref & { qty: number })[];
}

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK = 0xffffffffffffffffn;

function fnv1a64(s: string): string {
  let h = FNV_OFFSET;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * FNV_PRIME) & MASK;
  }
  return h.toString(16).padStart(16, "0");
}

export function canonicalDeck(deck: KeyedDeck): string {
  const qty = new Map<string, number>();
  for (const c of deck.cards) qty.set(c.oid, (qty.get(c.oid) ?? 0) + c.qty);
  const cards = [...qty]
    .map(([oid, q]) => `${oid}*${q}`)
    .sort()
    .join(",");
  const commanders = deck.commanders
    .map((c) => c.oid)
    .sort()
    .join(",");
  return `c:${commanders}|p:${deck.companion?.oid ?? ""}|${cards}`;
}

export function deckKey(deck: KeyedDeck): string {
  return fnv1a64(canonicalDeck(deck));
}
