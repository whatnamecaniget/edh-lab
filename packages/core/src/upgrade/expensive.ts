/**
 * What the most expensive decks of a commander play (T-154): EDHREC's "Expensive" view
 * (`edhrec-expensive.json.gz`, T-153), about the tenth of the commander's decks that cost the most. A card
 * those decks play more often than the average deck is often left out for its price, not its strength, so with
 * money to spend its inclusion is lifted toward theirs. The lift is weighed twice: by the view's deck count
 * (a few hundred decks say more than a handful; EXPENSIVE_PRIOR_DECKS decks count half) and by a weight the
 * caller gives (the builder uses how far the budget eases its limits, so small budgets are unchanged). It never
 * lowers a card: expensive decks skipping a card may have cut it for a dearer one, not because it is weak.
 *
 * The file is checked only for its outer shape when parsed (parseEdhrecExpensive), so every page and entry is
 * checked here: a broken one is skipped, never thrown on.
 */
import { pairKey } from "../rank/pair.ts";
import type { EdhrecCardEntry, EdhrecExpensiveInput } from "../rank/types.ts";

/** Decks of the expensive view at which its lift counts half (n / (n + this)). */
export const EXPENSIVE_PRIOR_DECKS = 100;

/** One checked page of the expensive view. */
export interface ExpensivePage {
  deckCount: number;
  cards: EdhrecCardEntry[];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** A well-formed entry: an oracle id, inclusion 0..100 and a finite synergy. */
const goodEntry = (e: unknown): e is EdhrecCardEntry =>
  Array.isArray(e) &&
  typeof e[0] === "string" &&
  e[0] !== "" &&
  typeof e[1] === "number" &&
  Number.isFinite(e[1]) &&
  e[1] >= 0 &&
  e[1] <= 100 &&
  typeof e[2] === "number" &&
  Number.isFinite(e[2]);

function checkPage(v: unknown): ExpensivePage | undefined {
  if (!isObj(v) || !Array.isArray(v.cards)) return undefined;
  const n = v.deckCount;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return undefined;
  return { deckCount: n, cards: v.cards.filter(goodEntry).map((e) => [e[0], e[1], e[2]] as const) };
}

/**
 * The expensive pages for a deck's commanders, as edhrecPagesFor picks the normal ones: with two commanders
 * the pair's own view when the file has it (CR 702.124), else each commander's. Broken pages and entries are
 * left out.
 */
export function expensivePagesFor(
  commanders: readonly { oid: string }[],
  input: EdhrecExpensiveInput | undefined,
): ExpensivePage[] {
  const all = isObj(input) && isObj(input.commanders) ? input.commanders : undefined;
  if (!all) return [];
  const [a, b] = commanders;
  if (a && b && commanders.length === 2) {
    const pair = checkPage(all[pairKey(a.oid, b.oid)]);
    if (pair) return [pair];
  }
  return commanders.flatMap((c) => {
    const page = checkPage(all[c.oid]);
    return page ? [page] : [];
  });
}

/**
 * A card's inclusion (%) lifted toward the expensive view's: normal + weight · n / (n + EXPENSIVE_PRIOR_DECKS)
 * · (expensive − normal) when the expensive decks play it more, else normal. `weight` is clamped to 0..1.
 */
export function liftedInclusion(
  normal: number,
  expensive: number,
  deckCount: number,
  weight: number,
): number {
  const w = Math.min(1, Math.max(0, Number.isFinite(weight) ? weight : 0));
  const n = Number.isFinite(deckCount) && deckCount > 0 ? deckCount : 0;
  if (w === 0 || n === 0 || !(expensive > normal)) return normal;
  return normal + w * (n / (n + EXPENSIVE_PRIOR_DECKS)) * (expensive - normal);
}
