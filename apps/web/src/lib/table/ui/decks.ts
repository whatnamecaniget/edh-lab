/** Lobby decks: a saved deck or a pasted list as the text the table session takes (`DeckOffer`). */
import type { CardIndex, CompactCard } from "@edh-lab/core";
import type { SavedDeck } from "$lib/deckbuild/store";
import { evaluate, type PodDeckView } from "$lib/pod/evaluate";
import type { DeckOffer } from "../session/game";
import { MAX_DECK_NAME_CHARS, MAX_DECK_TEXT } from "../session/protocol";

/**
 * A saved deck as a list: commanders in their own section and also as picks, so the host's check finds them by
 * oracle id even if a name changed. Cards gone from the card data are left out (the check reports the count).
 */
export function savedDeckOffer(saved: SavedDeck, cards: ReadonlyMap<string, CompactCard>): DeckOffer {
  const commanders = [saved.commander, saved.partner].filter((x): x is string => !!x);
  const lines = [
    "Commander",
    ...commanders.flatMap((oid) => (cards.get(oid) ? [`1 ${cards.get(oid)?.name}`] : [])),
    "",
    "Deck",
  ];
  for (const p of saved.picks) {
    const card = cards.get(p.oid);
    if (card && !commanders.includes(p.oid)) lines.push(`${p.qty} ${card.name}`);
  }
  return {
    name: (saved.name || "Untitled deck").slice(0, MAX_DECK_NAME_CHARS),
    text: lines.join("\n").slice(0, MAX_DECK_TEXT),
    picks: commanders,
  };
}

export function pastedOffer(name: string, text: string, pick: string): DeckOffer {
  return {
    name: (name.trim() || "Pasted deck").slice(0, MAX_DECK_NAME_CHARS),
    text: text.slice(0, MAX_DECK_TEXT),
    picks: pick ? [pick] : [],
  };
}

/** The same check the host runs (the pod page's `evaluate`), to show legality and bracket before sending. */
export function previewDeck(offer: DeckOffer, index: CardIndex): PodDeckView {
  return evaluate(
    { id: "lobby", name: offer.name, text: offer.text, source: "paste", picks: offer.picks, addedAt: 0 },
    index,
  );
}
