/** A request deck (oracle id references) resolved to full cards, plus the facts the guide header must state. */
import {
  type CommanderDeckInput,
  type CompactCard,
  combinedColourIdentity,
  deckKey,
  type GauntletDeck,
} from "@edh-lab/core";

export interface DeckFacts {
  commanders: string[];
  /** WUBRG order, "" for colourless. */
  colourIdentity: string;
  /** Commanders included (the `Guide.cardCount` the checker expects). */
  cardCount: number;
}

export interface ResolvedDeck {
  id: string;
  name: string;
  /** Core `deckKey` (T-093): the same key as the optimiser and the deck page. */
  key: string;
  input: CommanderDeckInput;
  facts: DeckFacts;
  /** Lines of the owner's list the app could not match to a card (not in `input`, not in the guide). */
  unmatched: { name: string; qty: number }[];
}

/** Resolves every reference by oracle id; throws naming the cards that `cards.json.gz` does not have. */
export function resolveDeck(deck: GauntletDeck, cards: ReadonlyMap<string, CompactCard>): ResolvedDeck {
  const missing: string[] = [];
  const get = (r: { oid: string; name: string }): CompactCard | undefined => {
    const c = cards.get(r.oid);
    if (!c) missing.push(r.name);
    return c;
  };
  const commanders = deck.commanders.map(get);
  const companion = deck.companion ? get(deck.companion) : undefined;
  const entries = deck.cards.map((e) => ({ card: get(e), qty: e.qty }));
  if (missing.length > 0) {
    throw new Error(
      `deck "${deck.name}": ${missing.length} card(s) are not in cards.json.gz: ${missing.join(", ")}`,
    );
  }
  const input: CommanderDeckInput = {
    commanders: commanders as CompactCard[],
    cards: entries as { card: CompactCard; qty: number }[],
    ...(companion ? { companion } : {}),
  };
  return {
    id: deck.id,
    name: deck.name,
    key: deckKey(deck),
    input,
    facts: deckFacts(input),
    unmatched: (deck.unmatched ?? []).map((u) => ({ name: u.name, qty: u.qty })),
  };
}

export function deckFacts(input: CommanderDeckInput): DeckFacts {
  return {
    commanders: input.commanders.map((c) => c.name),
    colourIdentity: combinedColourIdentity(input.commanders),
    cardCount: input.commanders.length + input.cards.reduce((s, e) => s + e.qty, 0),
  };
}
