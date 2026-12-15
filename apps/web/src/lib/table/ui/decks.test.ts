import type { CompactCard } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import type { SavedDeck } from "$lib/deckbuild/store";
import { pastedOffer, savedDeckOffer } from "./decks";

const c = (oid: string, name: string) => ({ oid, name }) as CompactCard;
const cards = new Map(
  [c("a", "Meren of Clan Nel Toth"), c("b", "Sol Ring"), c("f", "Swamp")].map((x) => [x.oid, x]),
);

describe("lobby deck offers", () => {
  it("CR 903.3: a saved deck names its commander in its own section and as a pick", () => {
    const saved = {
      id: "1",
      name: "Meren",
      commander: "a",
      seed: 1,
      variety: 0,
      budgetEur: 0,
      savedAt: 0,
      picks: [
        { oid: "b", qty: 1, source: "owned", why: "", reason: "", eur: null },
        { oid: "f", qty: 30, source: "basic", why: "", reason: "", eur: null },
        { oid: "gone", qty: 1, source: "owned", why: "", reason: "", eur: null },
      ],
    } as SavedDeck;
    const offer = savedDeckOffer(saved, cards);
    expect(offer.picks).toEqual(["a"]);
    expect(offer.text).toBe("Commander\n1 Meren of Clan Nel Toth\n\nDeck\n1 Sol Ring\n30 Swamp");
  });

  it("a pasted list keeps the hand-picked commander", () => {
    expect(pastedOffer("", "1 Sol Ring", "a")).toEqual({
      name: "Pasted deck",
      text: "1 Sol Ring",
      picks: ["a"],
    });
  });
});
