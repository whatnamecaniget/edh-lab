/**
 * Optimiser candidates: variant decks built from the budget upgrader's swaps, and `deckKey`, the content
 * hash that names a deck list in Forge requests and results so nights for the same list add up.
 *
 * Variants: the upgrader's swaps are taken owned cards first (free), then buys (best value per EUR first),
 * and cut into consecutive groups of at most 5. Each group is one variant, so variants never share a swap
 * and a verdict points at one set of cards. Groups are ranked by expected value (sum of the swaps' value
 * scores). The commanders never change; every variant is checked with validateCommanderDeck.
 */
import type { BuiltDeck } from "../build/types.ts";
import { type DeckEntry, validateCommanderDeck } from "../deck.ts";
import { suggestUpgrades } from "../upgrade/upgrade.ts";
import type {
  DeckKeyEntry,
  DeckKeyInput,
  Variant,
  VariantContext,
  VariantProposal,
  VariantSwap,
} from "./types.ts";

/** Most cards a variant may swap. */
export const MAX_VARIANT_SWAPS = 5;

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const entryOid = (e: DeckKeyEntry): string => ("card" in e ? e.card.oid : e.oid);

/** Sums quantities per id; drops ids that sum to zero or less. Sorted by id. */
function tally(items: Iterable<[string, number]>): [string, number][] {
  const m = new Map<string, number>();
  for (const [id, n] of items) m.set(id, (m.get(id) ?? 0) + n);
  return [...m].filter(([, n]) => n > 0).sort((a, b) => cmp(a[0], b[0]));
}

/** 64-bit string hash as 16 hex characters (cyrb53's two 32-bit lanes, both kept). */
function hash64(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, "0");
  return hex(h2) + hex(h1);
}

/**
 * Stable content hash of a deck list: commanders, companion, the cards by oracle id with quantities, and
 * unmatched names (case and outer spaces ignored). Independent of order and of entry shape; any change to
 * a card or a quantity changes it. A card as commander and the same card in the 99 hash differently.
 */
export function deckKey(deck: DeckKeyInput): string {
  const canonical = {
    v: 1,
    commanders: deck.commanders.map((c) => c.oid).sort(cmp),
    companion: deck.companion?.oid ?? null,
    cards: tally(deck.cards.map((e): [string, number] => [entryOid(e), e.qty])),
    unmatched: tally(
      (deck.unmatched ?? []).map((u): [string, number] => [u.name.trim().toLowerCase(), u.qty]),
    ),
  };
  return hash64(JSON.stringify(canonical));
}

const round2 = (x: number): number => Math.round(x * 100) / 100;
const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/**
 * Up to `k` variant decks of `deck`, best first, each swapping 1..5 cards (`ctx.swapsPerVariant`, default
 * 5) suggested by `suggestUpgrades`: a legal card in the commander's colour identity (CR 903.4), new to
 * the deck (CR 903.5b), for one of the deck's nonland cards. Fewer than `k` when the upgrader has too few
 * swaps; none when it has none. `k` = Infinity gives every group. Deterministic.
 */
export function proposeVariants(deck: BuiltDeck, ctx: VariantContext, k: number): VariantProposal {
  const baseCards: DeckEntry[] = deck.picks.map((p) => ({ card: p.card, qty: p.qty }));
  const baseKey = deckKey({ commanders: deck.commanders, cards: baseCards });
  const proposal: VariantProposal = {
    baseline: { key: baseKey, commanders: [...deck.commanders], cards: baseCards },
    variants: [],
  };
  // k = Infinity means every group the upgrader's swaps make; NaN or less than 1 means none.
  const want =
    k === Number.POSITIVE_INFINITY
      ? Number.MAX_SAFE_INTEGER
      : Number.isFinite(k)
        ? Math.max(0, Math.floor(k))
        : 0;
  if (want === 0) return proposal;
  const per = ctx.swapsPerVariant;
  const size = Number.isFinite(per) ? Math.min(MAX_VARIANT_SWAPS, Math.max(1, Math.floor(per as number))) : 5;

  const upgrade = ctx.upgrade ?? {};
  const result = suggestUpgrades(
    deck,
    ctx.collection,
    ctx.cards,
    ctx.edhrec,
    ctx.roles,
    ctx.prices ?? new Map(),
    upgrade,
  );
  const scale = upgrade.priceScaleEur ?? 10;
  const commanderOids = new Set(deck.commanders.map((c) => c.oid));
  const swaps: VariantSwap[] = [];
  for (const [owned, list] of [
    [true, result.freeSwaps],
    [false, result.buys],
  ] as const) {
    for (const s of list) {
      if (!s.replaces || commanderOids.has(s.replaces.oid)) continue;
      swaps.push({
        in: s.card,
        out: s.replaces,
        eur: owned ? 0 : s.eur,
        owned,
        valueScore: s.valueScore,
        gain: round3((s.valueScore * (1 + (owned ? 0 : s.eur) / scale)) / 100),
        reasons: [...s.reasons],
      });
    }
  }

  const baseCodes = new Set(deck.validation.errors.map((e) => e.code));
  const baseErrors = deck.validation.errors.length;
  const built: (Omit<Variant, "id"> & { order: number })[] = [];
  const keys = new Set([baseKey]);
  for (let start = 0; start < swaps.length && built.length < want; start += size) {
    const group = swaps.slice(start, start + size);
    const swapIn = new Map(group.map((s) => [s.out.oid, s.in]));
    const cards = baseCards.map((e) => {
      const c = swapIn.get(e.card.oid);
      return c ? { card: c, qty: 1 } : { card: e.card, qty: e.qty };
    });
    const validation = validateCommanderDeck({ commanders: deck.commanders, cards });
    const worse =
      validation.errors.length > baseErrors || validation.errors.some((e) => !baseCodes.has(e.code));
    const key = deckKey({ commanders: deck.commanders, cards });
    if (worse || keys.has(key)) continue;
    keys.add(key);
    built.push({
      key,
      commanders: [...deck.commanders],
      cards,
      swaps: group,
      costEur: round2(group.reduce((n, s) => n + (s.owned ? 0 : s.eur), 0)),
      expectedValue: round3(group.reduce((n, s) => n + s.valueScore, 0)),
      expectedGain: round3(group.reduce((n, s) => n + s.gain, 0)),
      validation,
      order: built.length,
    });
  }
  built.sort((a, b) => b.expectedValue - a.expectedValue || a.costEur - b.costEur || a.order - b.order);
  proposal.variants = built.map(({ order: _order, ...v }, i): Variant => ({ id: `v${i + 1}`, ...v }));
  return proposal;
}
