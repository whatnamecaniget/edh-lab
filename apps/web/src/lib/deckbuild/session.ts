import {
  addCard,
  type BuildPick,
  type BuiltDeck,
  buildDeck,
  type ComboInput,
  type CompactCard,
  type EdhrecExpensiveInput,
  type EdhrecInput,
  type OwnedCard,
  type PickWhy,
  type RolesInput,
  removeCard,
} from "@edh-lab/core";
import type { SavedDeck, SavedPick } from "./store";

export interface BuildParams {
  seed: number;
  variety: number;
  budgetEur: number;
  /** Commander bracket to build for (T-173, core BRACKET_LIMITS); the core's default, 3, when left out. */
  bracket?: 1 | 2 | 3 | 4 | 5;
}

export interface BuildInputs {
  /** Every card, by oracle id. */
  cards: ReadonlyMap<string, CompactCard>;
  owned: readonly OwnedCard[];
  edhrec: EdhrecInput;
  roles: RolesInput;
  /** Spellbook combos: a card that completes one with the commander comes first; none when not loaded. */
  combos?: readonly ComboInput[];
  /** What the most expensive decks play (T-154): counts with budgets over 100 EUR; none when not loaded. */
  expensive?: EdhrecExpensiveInput;
}

/** A fresh deck for the commander, or the partner pair (CR 702.124), from the collection plus buys under the budget. */
export function generate(
  commanders: CompactCard | readonly CompactCard[],
  p: BuildParams,
  inp: BuildInputs,
): BuiltDeck {
  return buildDeck(
    commanders,
    inp.owned,
    inp.cards,
    inp.edhrec,
    inp.roles,
    {},
    {
      seed: p.seed,
      variety: p.variety,
      budgetEur: Math.max(0, p.budgetEur),
      ...(p.bracket ? { bracket: p.bracket } : {}),
      ...(inp.combos ? { combos: inp.combos } : {}),
      ...(inp.expensive ? { expensive: inp.expensive } : {}),
    },
  );
}

/** What is stored of a deck: card ids, counts, where each came from and why. */
export function toSavedPicks(deck: BuiltDeck): SavedPick[] {
  return deck.picks.map((p) => ({
    oid: p.card.oid,
    qty: p.qty,
    source: p.source,
    why: p.why,
    reason: p.reason,
    eur: p.eur,
    ...(p.inclusion !== undefined ? { inclusion: p.inclusion } : {}),
    ...(p.synergy !== undefined ? { synergy: p.synergy } : {}),
  }));
}

/**
 * Rebuilds a saved deck: starts from an empty-collection build (basic lands only), edits it to the saved
 * card list with the core editors, so validation, stats and role reports are computed by the same code as
 * for a fresh build, then puts the saved reasons back. Null when a commander or a card is gone from the data.
 */
export function restoreDeck(saved: SavedDeck, inp: BuildInputs): BuiltDeck | null {
  const lead = inp.cards.get(saved.commander);
  if (!lead) return null;
  const partner = saved.partner ? inp.cards.get(saved.partner) : undefined;
  if (saved.partner && !partner) return null;
  let deck = buildDeck(
    partner ? [lead, partner] : lead,
    [],
    inp.cards,
    inp.edhrec,
    inp.roles,
    {},
    { seed: saved.seed, variety: saved.variety, budgetEur: 0 },
  );
  const want = new Map(saved.picks.map((p) => [p.oid, p]));
  for (const p of [...deck.picks]) {
    const target = want.get(p.card.oid)?.qty ?? 0;
    for (let n = p.qty; n > target; n--) deck = removeCard(deck, p.card.oid);
  }
  for (const s of saved.picks) {
    const card = inp.cards.get(s.oid);
    if (!card) continue;
    const have = deck.picks.find((p) => p.card.oid === s.oid)?.qty ?? 0;
    for (let n = have; n < s.qty; n++) {
      deck = addCard(deck, card, inp.roles, { source: s.source, eur: s.eur });
    }
  }
  const meta = new Map(saved.picks.map((s) => [s.oid, s]));
  const picks: BuildPick[] = deck.picks.map((p) => {
    const s = meta.get(p.card.oid);
    if (!s) return p;
    return {
      ...p,
      why: s.why as PickWhy,
      reason: s.reason,
      ...(s.inclusion !== undefined ? { inclusion: s.inclusion } : {}),
      ...(s.synergy !== undefined ? { synergy: s.synergy } : {}),
    };
  });
  return { ...deck, picks };
}
