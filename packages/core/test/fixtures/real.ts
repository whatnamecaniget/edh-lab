/**
 * Real card records (oracle text, colour identity, legality as of the 2026-12-14 data build) for the cards the
 * deck-construction and companion tests name. Extracted from `cards.v2.json.gz` on the data branch; fields the
 * rules do not read (image, price, rank) are dropped.
 */

import type { CompactCard } from "../../src/card.ts";
import { decodeCards } from "../../src/card-wire.ts";
import records from "./real-cards.json" with { type: "json" };

const cards: CompactCard[] = decodeCards(structuredClone(records) as unknown[]);
const byName = new Map(cards.map((c) => [c.name, c]));

/** A real card by its exact name; throws if the fixture file does not have it. */
export function real(name: string): CompactCard {
  const card = byName.get(name);
  if (!card) throw new Error(`real-cards.json has no card named ${name}`);
  return card;
}
