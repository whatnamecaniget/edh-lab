/** Pod decks → the gauntlet JSON a later simulation task reads. Card identity is the oracle id. */
import type { CompactCard } from "../card.ts";
import type { DeckEntry } from "../deck.ts";

export const GAUNTLET_SCHEMA_VERSION = 1;

export interface GauntletSource {
  id: string;
  name: string;
  commanders: readonly CompactCard[];
  cards: readonly DeckEntry[];
  companion?: CompactCard;
  /** Names missing from the card data, kept so a reader can see the deck was incomplete. */
  unmatched: readonly { name: string; qty: number }[];
  legal: boolean;
  bracket: number;
  power: number;
}

export interface GauntletDeck {
  id: string;
  name: string;
  legal: boolean;
  bracket: number;
  power: number;
  commanders: { oid: string; name: string }[];
  companion?: { oid: string; name: string };
  cards: { oid: string; name: string; qty: number }[];
  unmatched: { name: string; qty: number }[];
}

export interface Gauntlet {
  app: "edh-lab";
  kind: "gauntlet";
  schema: number;
  exportedAt: string;
  decks: GauntletDeck[];
}

const ref = (c: CompactCard): { oid: string; name: string } => ({ oid: c.oid, name: c.name });

export function buildGauntlet(decks: readonly GauntletSource[], now: Date = new Date()): Gauntlet {
  return {
    app: "edh-lab",
    kind: "gauntlet",
    schema: GAUNTLET_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    decks: decks.map((d) => ({
      id: d.id,
      name: d.name,
      legal: d.legal,
      bracket: d.bracket,
      power: d.power,
      commanders: d.commanders.map(ref),
      ...(d.companion ? { companion: ref(d.companion) } : {}),
      cards: d.cards.map((e) => ({ ...ref(e.card), qty: e.qty })),
      unmatched: d.unmatched.map((u) => ({ name: u.name, qty: u.qty })),
    })),
  };
}
