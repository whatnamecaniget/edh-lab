/** The lobby's deck check: the pod page's `evaluate` (legality and commander) on the host's card data. */
import type { CardIndex, CompactCard, TableFace } from "@edh-lab/core";
import { evaluate } from "$lib/pod/evaluate";
import type { DeckChecker } from "./game";
import type { TableDeck } from "./table-game";

/** More cards than any Commander deck: a list past it is not built into a game at all. */
export const MAX_DECK_CARDS = 250;

const face = (card: CompactCard): TableFace => ({ oracleId: card.oid, name: card.name, ci: card.ci });

export function podDeckChecker(index: CardIndex): DeckChecker<TableDeck> {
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
        commanders: view.check.commanders.map(face),
        deck: entries.flatMap((e) => Array.from({ length: e.qty }, () => face(e.card))),
      },
    };
  };
}
