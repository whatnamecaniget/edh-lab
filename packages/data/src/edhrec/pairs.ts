/**
 * Which partner pairs the EDHREC step fetches, and how a pair is named.
 *
 * Key in edhrec.json.gz: `pairKey(oidA, oidB)` from @edh-lab/core (sorted oracle ids joined by "+").
 * URL: `commanders/<slugA>-<slugB>.json`, the two commander slugs sorted alphabetically and joined with "-"
 * (e.g. `thrasios-triton-hero-tymna-the-weaver`). NOT verified against the live site from here (no
 * network): if EDHREC answers 404 for every pair, the step still succeeds with zero pairs.
 */
import {
  type CompactCard,
  canBeCommander,
  type PartnerAbility,
  pairKey,
  partnerAbilities,
  validateCommanderPair,
} from "@edh-lab/core";
import { slugify } from "./edhrec.ts";

const PARTNER_KINDS: ReadonlySet<PartnerAbility["kind"]> = new Set([
  "partner",
  "partnerWith",
  "partnerText",
  "friendsForever",
]);

/** Pairs fetched per run at most (one request each, 1 req/s). */
export const DEFAULT_MAX_PAIRS = 150;

export interface CommanderPair {
  key: string;
  /** Slug of the pair page (`commanders/<slug>.json`). */
  slug: string;
  /** The two cards in pair-key order. */
  cards: [CompactCard, CompactCard];
}

/** EDHREC pair slug: the two commander slugs in alphabetical order joined with "-". */
export function pairSlug(nameA: string, nameB: string): string {
  return [slugify(nameA), slugify(nameB)].sort().join("-");
}

/**
 * Pairs worth fetching: both commanders already fetched (so only popular ones), legal commanders that can
 * legally pair by Partner / Partner with / Partner—X (CR 702.124h, j, i). Backgrounds and Doctor pairs are
 * left out (too many combinations, one side is rarely popular). Most popular first (lowest rank sum; a
 * missing rank counts as worst), then by key, so the choice is deterministic. At most `max`.
 */
export function selectPairs(
  cards: readonly CompactCard[],
  fetched: ReadonlyMap<string, { n?: number }>,
  max: number = DEFAULT_MAX_PAIRS,
  /** Pair keys already stored (e.g. from the listing): not selected again. */
  exclude: ReadonlySet<string> = new Set(),
): CommanderPair[] {
  if (max <= 0) return [];
  const eligible = cards
    .filter((c) => fetched.has(c.oid) && c.leg?.commander === "legal" && typeof c.text === "string")
    .filter(canBeCommander)
    .filter((c) => partnerAbilities(c).some((a) => PARTNER_KINDS.has(a.kind)))
    .sort((a, b) => (a.oid < b.oid ? -1 : a.oid > b.oid ? 1 : 0));
  const rank = (c: CompactCard): number => fetched.get(c.oid)?.n ?? Number.MAX_SAFE_INTEGER / 4;
  const out: (CommanderPair & { weight: number })[] = [];
  for (let i = 0; i < eligible.length; i++) {
    for (let j = i + 1; j < eligible.length; j++) {
      const a = eligible[i] as CompactCard;
      const b = eligible[j] as CompactCard;
      const r = validateCommanderPair(a, b);
      // Background (CR 702.124k) and Doctor's companion (702.124m) pairs are left out on purpose.
      if (!r.ok || r.via === "background" || r.via === "doctor") continue;
      if (exclude.has(pairKey(a.oid, b.oid))) continue;
      out.push({
        key: pairKey(a.oid, b.oid),
        slug: pairSlug(a.name, b.name),
        cards: a.oid < b.oid ? [a, b] : [b, a],
        weight: rank(a) + rank(b),
      });
    }
  }
  out.sort((x, y) => x.weight - y.weight || (x.key < y.key ? -1 : 1));
  return out.slice(0, max).map(({ weight: _w, ...p }) => p);
}
