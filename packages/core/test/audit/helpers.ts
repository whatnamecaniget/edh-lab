/** Real cards for the audit tests, copied from the data branch (fixtures/cards.json). */
import type { CompactCard } from "../../src/card.ts";
import raw from "./fixtures/cards.json" with { type: "json" };

export const CARDS = (raw as unknown as { cards: CompactCard[] }).cards;
const BY_NAME = new Map(CARDS.map((c) => [c.name, c]));

export function card(name: string): CompactCard {
  const c = BY_NAME.get(name);
  if (!c) throw new Error(`not in the audit fixtures: ${name}`);
  return c;
}
