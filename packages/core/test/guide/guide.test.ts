/** Guide checker: card names (bracket and plain), not-in-deck rules, name variants, and deck-fact claims. */
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import type { CommanderDeckInput } from "../../src/deck.ts";
import { checkGuide, formatGuideIssues, type Guide, parseGuide } from "../../src/guide/index.ts";
import { commander, mk } from "../build/fixtures.ts";

const atraxa = commander("Atraxa, Praetors' Voice", "WUBG");
const fireIce: CompactCard = {
  ...mk({ name: "Fire // Ice", type: "Instant // Instant", ci: "UR" }),
  layout: "split",
  faces: [
    { name: "Fire", mc: "{1}{R}", type: "Instant", text: "" },
    { name: "Ice", mc: "{1}{U}", type: "Instant", text: "" },
  ],
};
const deckCards = [
  mk({ name: "Sol Ring" }),
  mk({ name: "Urza's Saga", type: "Land" }),
  mk({ name: "Rhystic Study", ci: "U" }),
  mk({ name: "Éomer of the Riddermark", ci: "W" }),
  fireIce,
];
const deck: CommanderDeckInput = { commanders: [atraxa], cards: deckCards.map((card) => ({ card, qty: 1 })) };
const oracle = [
  ...[atraxa, ...deckCards].map((c) => c.name),
  "Wrath of God",
  "Cyclonic Rift",
  "Counterspell",
];

const para = (text: string) => [{ text }];
const guide = (over: Partial<Guide> = {}): Guide => ({
  schema: 1,
  commanders: [atraxa.name],
  colourIdentity: "WUBG",
  cardCount: 6,
  planSummary: para("Ramp with [[Sol Ring]] and land Atraxa, Praetors' Voice."),
  openingHands: para("Keep hands with [[Urza's Saga]] and a drawing engine."),
  mulligan: para("Mulligan hands without lands."),
  turnByTurn: [{ turn: 1, text: "Play [[Sol Ring]]." }],
  combos: [],
  matchups: [{ opponent: "Control", text: "Expect Wrath of God; bait with [[Rhystic Study]]." }],
  mistakes: para("Do not tap out into Cyclonic Rift."),
  ...over,
});

describe("checkGuide", () => {
  it("passes a valid guide", () => {
    const r = checkGuide(guide({ mistakes: [] }), deck, oracle);
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.cards).toContain("Sol Ring");
  });

  it("fails an invented bracket name with the text and a suggestion", () => {
    const r = checkGuide(guide({ planSummary: para("Cast [[Sol Rign]] early.") }), deck, oracle);
    const i = r.issues.find((x) => x.code === "unknown-card");
    expect(i?.text).toBe("[[Sol Rign]]");
    expect(i?.suggestion).toBe("Sol Ring");
    expect(i?.path).toBe("planSummary[0].text");
  });

  it("fails a name with no near match and gives no suggestion", () => {
    const r = checkGuide(guide({ planSummary: para("Cast [[Zzzzzzzzzzzzzz Qqqqq]].") }), deck, oracle);
    expect(r.issues[0]?.code).toBe("unknown-card");
    expect(r.issues[0]?.suggestion).toBeUndefined();
  });

  it("flags a real card not in the deck outside matchup notes", () => {
    const r = checkGuide(
      guide({ mistakes: [], planSummary: para("Hold up [[Counterspell]].") }),
      deck,
      oracle,
    );
    expect(r.issues.map((i) => i.code)).toEqual(["not-in-deck"]);
  });

  it("flags a plain-text real card not in the deck, allows it in matchup notes", () => {
    const bad = checkGuide(guide({ mistakes: para("Do not tap out into Cyclonic Rift.") }), deck, oracle);
    expect(bad.issues.some((i) => i.code === "not-in-deck" && i.section === "mistakes")).toBe(true);
    const ok = checkGuide(guide({ mistakes: [] }), deck, oracle);
    expect(ok.issues).toEqual([]);
    expect(ok.cards).toContain("Wrath of God");
  });

  it("resolves split and double-faced names, front face alone included", () => {
    for (const n of ["Fire // Ice", "Fire", "Ice", "fire // ice"]) {
      const r = checkGuide(guide({ mistakes: [], planSummary: para(`Cast [[${n}]].`) }), deck, oracle);
      expect(r.issues, n).toEqual([]);
      expect(r.cards).toContain("Fire // Ice");
    }
  });

  it("resolves case, accent and apostrophe variants", () => {
    const text =
      "[[sol ring]] [[Urza\u2019s Saga]] [[URZAS SAGA]] [[Eomer of the Riddermark]] [[rhystic  study]]";
    const r = checkGuide(guide({ mistakes: [], planSummary: para(text) }), deck, oracle);
    expect(r.issues.filter((i) => i.code !== "unknown-card")).toEqual([]);
    expect(r.issues.map((i) => i.text)).toEqual(["[[URZAS SAGA]]"]);
  });

  it("finds curly-apostrophe plain mentions of deck cards without complaint", () => {
    const r = checkGuide(
      guide({ mistakes: [], planSummary: para("Fetch Urza\u2019s Saga, then Rhystic Study.") }),
      deck,
      oracle,
    );
    expect(r.issues).toEqual([]);
  });

  it("flags number claims that contradict the deck", () => {
    const r = checkGuide(
      guide({ mistakes: [], planSummary: para("This 100-card deck is mono-red and three-colour.") }),
      deck,
      oracle,
    );
    expect(r.issues.map((i) => i.code).sort()).toEqual(["card-count", "colour-count", "colour-count"]);
  });

  it("accepts a correct count and colour claim", () => {
    const r = checkGuide(
      guide({ mistakes: [], planSummary: para("This 6-card deck is four-colour.") }),
      deck,
      oracle,
    );
    expect(r.issues).toEqual([]);
  });

  it("flags wrong header facts", () => {
    const r = checkGuide(
      guide({ mistakes: [], cardCount: 100, colourIdentity: "WU", commanders: ["Sol Ring"] }),
      deck,
      oracle,
    );
    expect(r.issues.map((i) => i.code).sort()).toEqual(["card-count", "colour-identity", "commander"]);
    expect(formatGuideIssues(r.issues)).toHaveLength(3);
  });
});

describe("parseGuide", () => {
  it("accepts a well-formed guide and rejects broken ones with readable errors", () => {
    expect(parseGuide(guide()).ok).toBe(true);
    const bad = parseGuide({ ...guide(), schema: 2, turnByTurn: [{ turn: 0, text: "x" }], mulligan: "no" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.length).toBe(3);
    expect(parseGuide(null).ok).toBe(false);
  });
});
