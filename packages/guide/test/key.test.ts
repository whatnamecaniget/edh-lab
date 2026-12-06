import { describe, expect, it } from "vitest";
import { deckKey } from "../src/key.ts";
import { DECK } from "./fixtures.ts";

describe("deckKey", () => {
  it("is 16 lower-case hex characters and stable", () => {
    expect(deckKey(DECK)).toMatch(/^[0-9a-f]{16}$/);
    expect(deckKey(DECK)).toBe(deckKey(structuredClone(DECK)));
  });

  it("does not depend on card order, names, deck id or deck name", () => {
    const shuffled = {
      ...DECK,
      id: "other",
      name: "Renamed",
      cards: [...DECK.cards].reverse().map((c) => ({ ...c, name: c.name.toUpperCase() })),
    };
    expect(deckKey(shuffled)).toBe(deckKey(DECK));
  });

  it("sums repeated entries of one card", () => {
    const split = {
      ...DECK,
      cards: DECK.cards.flatMap((c) =>
        c.qty > 1
          ? [
              { ...c, qty: 1 },
              { ...c, qty: c.qty - 1 },
            ]
          : [c],
      ),
    };
    expect(deckKey(split)).toBe(deckKey(DECK));
  });

  it("changes with any card, quantity, commander or companion change", () => {
    const base = deckKey(DECK);
    const [first, ...rest] = DECK.cards;
    if (!first) throw new Error("fixture");
    expect(deckKey({ ...DECK, cards: rest })).not.toBe(base);
    expect(deckKey({ ...DECK, cards: [{ ...first, qty: 2 }, ...rest] })).not.toBe(base);
    expect(deckKey({ ...DECK, cards: [{ ...first, oid: "x" }, ...rest] })).not.toBe(base);
    expect(deckKey({ ...DECK, commanders: [{ oid: "y", name: "Y" }] })).not.toBe(base);
    expect(deckKey({ ...DECK, companion: { oid: "z", name: "Z" } })).not.toBe(base);
  });
});
