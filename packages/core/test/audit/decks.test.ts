/** T-196b: decks for the sweep from text exports, the engine fixture and the EDHREC cache. */
import { describe, expect, it } from "vitest";
import {
  deckFromEdhrec,
  deckFromText,
  decksFromEdhrec,
  defaultOut,
  nameIndex,
  parseDeckText,
  tableFor,
  tableForSeed,
} from "../../src/audit/decks.ts";
import { CARDS, card } from "./helpers.ts";

const BY_NAME = nameIndex(CARDS);

describe("deck sweep: deck lists", () => {
  it("CR 903.3: an MTGA export names its commander in the Commander section; counts repeat a card", () => {
    const text = [
      "Commander",
      "1 Isamaru, Hound of Konda (CHK) 19",
      "",
      "Deck",
      "1 Soul Warden (M10) 34 *F*",
      "12 Forest",
      "1x Lotus Cobra #Ramp ^Have^",
      "Sideboard",
      "1 Fog",
    ].join("\n");
    expect(parseDeckText(text)).toEqual({
      commanders: ["Isamaru, Hound of Konda"],
      cards: ["Soul Warden", ...Array(12).fill("Forest"), "Lotus Cobra"],
    });
    const { deck, unknown } = deckFromText("x", text, BY_NAME);
    expect(deck.commanders.map((c) => c.name)).toEqual(["Isamaru, Hound of Konda"]);
    expect(deck.cards).toHaveLength(14);
    expect(unknown).toEqual([]);
  });

  it("CR 903.3: a plain list without sections takes the commander from the file name, else a legendary creature", () => {
    const text = [
      "1 Forest",
      "1 Suki, Courageous Rescuer",
      "1 Katara, Waterbending Master",
      "1 Not A Real Card",
    ].join("\n");
    const named = deckFromText("katara-waterbending-master", text, BY_NAME);
    expect(named.deck.commanders.map((c) => c.name)).toEqual(["Katara, Waterbending Master"]);
    expect(named.deck.cards.map((c) => c.name)).toEqual(["Forest", "Suki, Courageous Rescuer"]);
    expect(named.unknown).toEqual(["Not A Real Card"]);
    const fallback = deckFromText("my-deck", text, BY_NAME);
    expect(fallback.deck.commanders.map((c) => c.name)).toEqual(["Suki, Courageous Rescuer"]);
  });

  it("CR 903.4: an EDHREC deck keeps to the commander's colour identity and fills up to 99 with its basics", () => {
    const isamaru = card("Isamaru, Hound of Konda");
    const list = CARDS.map((c, i) => [c.oid, 100 - i] as const);
    // The audit fixtures have no Plains: one made from Forest's record stands in for it.
    const plains = { ...card("Forest"), oid: "plains", name: "Plains", type: "Basic Land — Plains", ci: "W" };
    const byName = nameIndex([...CARDS, plains]);
    const deck = deckFromEdhrec(isamaru, list, new Map(CARDS.map((c) => [c.oid, c])), byName);
    expect(deck.commanders).toEqual([isamaru]);
    expect(deck.cards).toHaveLength(99);
    expect(deck.cards.every((c) => /^W?$/.test(c.ci))).toBe(true);
    expect(deck.cards.some((c) => c.name === "Soul Warden")).toBe(true);
    expect(deck.cards.some((c) => c.name === "Lotus Cobra")).toBe(false);
    expect(deck.cards.filter((c) => c.name === "Plains").length).toBeGreaterThan(70);
    const top = decksFromEdhrec(
      { commanders: { [isamaru.oid]: { deckCount: 5, cards: list }, nope: { deckCount: 9, cards: list } } },
      CARDS,
      100,
    );
    expect(top.map((d) => d.name)).toEqual(["Isamaru, Hound of Konda"]);
  });

  it("CR 103.1: with four decks or more each game takes the next four; with fewer they rotate through the seats", () => {
    const many = ["a", "b", "c", "d", "e", "f"];
    expect(tableFor(many, 0)).toEqual(["a", "b", "c", "d"]);
    expect(tableFor(many, 1)).toEqual(["e", "f", "a", "b"]);
    expect(tableFor(["a", "b"], 0)).toEqual(["a", "b", "a", "b"]);
    expect(tableFor(["a", "b"], 1)).toEqual(["b", "a", "b", "a"]);
  });
});

describe("deck sweep: seating and output", () => {
  it("CR 903.2: a game's table depends on its seed alone, whatever the run's first seed or deck count", () => {
    for (const n of [2, 3, 4, 5, 6, 9, 100]) {
      const decks = Array.from({ length: n }, (_, i) => `d${i}`);
      for (const seed of [1, 2, 7, 25]) {
        const alone = tableForSeed(decks, seed);
        expect(alone).toEqual(tableFor(decks, seed - 1));
      }
    }
  });

  it("the ledger goes outside the repo for the owner's decks, to audit-out otherwise", () => {
    expect(defaultOut({})).toBe("D:/Claude/edh-lab-private/ledger");
    expect(defaultOut({ decks: "D:\\Claude\\edh-lab-private\\decks" })).toBe(
      "D:/Claude/edh-lab-private/ledger",
    );
    expect(defaultOut({ decks: "test/engine/fixtures/decks.json" })).toBe("audit-out/decks");
    expect(defaultOut({ edhrec: "edhrec.json.gz" })).toBe("audit-out/decks");
  });
});
