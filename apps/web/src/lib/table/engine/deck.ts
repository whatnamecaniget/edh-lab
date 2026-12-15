/** The lobby's deck check for the rules engine: the pod page's `evaluate`, with the real card data. */
import type { CardIndex } from "@edh-lab/core";
import { evaluate } from "$lib/pod/evaluate";
import { MAX_DECK_CARDS } from "../session/deck";
import type { DeckChecker } from "../session/game";
import type { EngineDeck } from "./engine-game";

export function engineDeckChecker(index: CardIndex): DeckChecker<EngineDeck> {
  return (offer) => {
    const view = evaluate(
      { id: "lobby", name: offer.name, text: offer.text, source: "paste", picks: offer.picks, addedAt: 0 },
      index,
    );
    const label = { name: offer.name, commanders: view.check.commanders.map((c) => c.name) };
    const entries = view.check.input?.cards ?? [];
    const total = entries.reduce((n, e) => n + e.qty, 0);
    if (view.status === "needs-commander" || total > MAX_DECK_CARDS) {
      return { status: view.status === "legal" ? "illegal" : view.status, label, payload: null };
    }
    return {
      status: view.status,
      label,
      payload: {
        commanders: view.check.commanders.map((card) => ({ card })),
        cards: entries.map((e) => ({ card: e.card, qty: e.qty })),
      },
    };
  };
}
