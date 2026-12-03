import { describe, expect, it } from "vitest";
import type { CompactCard } from "../card.ts";
import type { DeckEntry } from "../deck.ts";
import { archidektDeckId, parseArchidektJson } from "./archidekt.ts";
import { estimateBracket, isExtraTurn, isMassLandDenial, isTutor } from "./bracket.ts";
import { buildGauntlet } from "./gauntlet.ts";

const c = (name: string, over: Partial<CompactCard> = {}): CompactCard => ({
  oid: `oid-${name}`,
  name,
  layout: "normal",
  mc: "",
  mv: 0,
  type: "Artifact",
  text: "",
  ci: "",
  colors: "",
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
  ...over,
});
const e = (card: CompactCard, qty = 1): DeckEntry => ({ card, qty });
const forest = c("Forest", { type: "Basic Land — Forest", ci: "G" });
const gc = (n: string) => c(n, { gc: true, mv: 3 });

describe("tutors, extra turns and land denial", () => {
  it("CR 701.23: search for a non-land card counts as a tutor", () => {
    expect(
      isTutor(c("Demonic Tutor", { text: "Search your library for a card, put that card into your hand." })),
    ).toBe(true);
    expect(
      isTutor(
        c("Rampant Growth", {
          text: "Search your library for a basic land card, put it onto the battlefield tapped.",
        }),
      ),
    ).toBe(false);
    expect(
      isTutor(c("Evolving Wilds", { type: "Land", text: "Search your library for a basic land card." })),
    ).toBe(false);
  });
  it("CR 500.7: extra turn cards are found by text", () => {
    expect(isExtraTurn(c("Time Warp", { text: "Target player takes an extra turn after this one." }))).toBe(
      true,
    );
    expect(isExtraTurn(c("Plain", { text: "Draw a card." }))).toBe(false);
  });
  it("mass land denial by name or text", () => {
    expect(isMassLandDenial(c("Armageddon"))).toBe(true);
    expect(isMassLandDenial(c("Made Up", { text: "Destroy all lands." }))).toBe(true);
    expect(isMassLandDenial(c("Wrath of God", { text: "Destroy all creatures." }))).toBe(false);
  });
});

describe("estimateBracket", () => {
  it("a deck with no flags is bracket 2 and counts the curve without lands", () => {
    const r = estimateBracket({
      entries: [
        e(c("Bear", { mv: 2, type: "Creature" }), 4),
        e(c("Big", { mv: 9, type: "Creature" })),
        e(forest, 30),
      ],
    });
    expect(r.bracket).toBe(2);
    expect(r.nonLands).toBe(5);
    expect(r.curve[2]).toBe(4);
    expect(r.curve[7]).toBe(1);
    expect(r.avgMv).toBe(3.4);
    expect(r.reasons).toEqual([]);
  });
  it("one to three Game Changers is bracket 3, more is bracket 4", () => {
    expect(estimateBracket({ entries: [e(gc("A"))] }).bracket).toBe(3);
    expect(estimateBracket({ entries: [e(gc("A")), e(gc("B")), e(gc("C"))] }).bracket).toBe(3);
    const four = estimateBracket({ entries: ["A", "B", "C", "D"].map((n) => e(gc(n))) });
    expect(four.bracket).toBe(4);
    expect(four.gameChangers).toBe(4);
    expect(four.gameChangerNames).toEqual(["A", "B", "C", "D"]);
  });
  it("mass land denial raises to bracket 4", () => {
    expect(estimateBracket({ entries: [e(c("Armageddon", { mv: 4 }))] }).bracket).toBe(4);
  });
  it("tutors and combos raise the bracket in steps", () => {
    const tutor = c("T", { text: "Search your library for a card.", mv: 2 });
    expect(estimateBracket({ entries: [e(tutor, 3)] }).bracket).toBe(3);
    expect(estimateBracket({ entries: [e(tutor, 6)] }).bracket).toBe(4);
    expect(estimateBracket({ entries: [], comboCount: 1 }).bracket).toBe(3);
    expect(estimateBracket({ entries: [], comboCount: 3 }).bracket).toBe(4);
    expect(estimateBracket({ entries: [] }).combos).toBeUndefined();
  });
  it("power stays between 1 and 10", () => {
    expect(estimateBracket({ entries: [e(c("Fatty", { mv: 12 }), 90)] }).power).toBe(1);
    expect(estimateBracket({ entries: [e(gc("A"), 30)] }).power).toBe(10);
  });
});

describe("archidekt", () => {
  it("reads deck ids from URLs", () => {
    expect(archidektDeckId("https://archidekt.com/decks/123456/my_deck")).toBe("123456");
    expect(archidektDeckId("archidekt.com/decks/9")).toBe("9");
    expect(archidektDeckId("https://moxfield.com/decks/abc")).toBeUndefined();
    expect(archidektDeckId("https://evil.com/?u=archidekt.com/decks/1")).toBeUndefined();
  });
  it("turns API JSON into a list, dropping the sideboard", () => {
    const row = (name: string, quantity: number, categories: string[]) => ({
      quantity,
      categories,
      card: { oracleCard: { name } },
    });
    const out = parseArchidektJson({
      name: "Angels",
      cards: [
        row("Atraxa", 1, ["Commander"]),
        row("Sol Ring", 1, ["Ramp"]),
        row("Forest", 30, []),
        row("Nope", 1, ["Maybeboard"]),
      ],
    });
    expect(out?.name).toBe("Angels");
    expect(out?.text).toBe("Commander\n1 Atraxa\n\nDeck\n1 Sol Ring\n30 Forest");
    expect(parseArchidektJson({ nothing: true })).toBeUndefined();
    expect(parseArchidektJson(null)).toBeUndefined();
  });
});

describe("gauntlet export", () => {
  it("lists commanders and cards by oracle id", () => {
    const cmd = c("Boss", { type: "Legendary Creature" });
    const g = buildGauntlet(
      [
        {
          id: "1",
          name: "D",
          commanders: [cmd],
          cards: [e(forest, 99)],
          unmatched: [{ name: "X", qty: 1 }],
          legal: true,
          bracket: 2,
          power: 3,
        },
      ],
      new Date("2026-01-01T00:00:00Z"),
    );
    expect(g.kind).toBe("gauntlet");
    expect(g.exportedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(g.decks[0]?.commanders).toEqual([{ oid: "oid-Boss", name: "Boss" }]);
    expect(g.decks[0]?.cards[0]).toEqual({ oid: "oid-Forest", name: "Forest", qty: 99 });
    expect(JSON.parse(JSON.stringify(g))).toEqual(g);
  });
});
