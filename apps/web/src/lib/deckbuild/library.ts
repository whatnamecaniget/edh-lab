import type { SavedDeck } from "./store";

/** Cards in a saved deck: every copy of every pick, plus the commander or the pair. */
export const cardCount = (d: SavedDeck): number =>
  d.picks.reduce((n, p) => n + p.qty, 0) + (d.partner ? 2 : 1);

/** Opens a saved deck in the builder. */
export const buildHref = (base: string, id: string): string =>
  `${base}/decks/build/?deck=${encodeURIComponent(id)}`;
