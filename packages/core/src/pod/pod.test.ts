import { describe, expect, it } from "vitest";
import type { CompactCard } from "../card.ts";
import type { DeckEntry } from "../deck.ts";
import { archidektDeckId, parseArchidektJson } from "./archidekt.ts";
import {
  BRACKET_LIMITS,
  BRACKET_NAMES,
  estimateBracket,
  GAME_CHANGER_FAST_MANA,
  isExtraTurn,
  isGameChangerFastMana,
  isMassLandDenial,
  isTutor,
} from "./bracket.ts";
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
    expect(isMassLandDenial(c("Blood Moon"))).toBe(true);
    expect(isMassLandDenial(c("Made Up", { text: "Destroy all lands." }))).toBe(true);
    expect(isMassLandDenial(c("Made Up 2", { text: "Each player sacrifices all lands they control." }))).toBe(
      true,
    );
    expect(isMassLandDenial(c("Made Up 3", { text: "Return all lands to their owners' hands." }))).toBe(true);
    expect(isMassLandDenial(c("Wrath of God", { text: "Destroy all creatures." }))).toBe(false);
  });
  it("Permanent Fast Mana Game Changers by name (Wizards, 2026-12-14)", () => {
    expect(GAME_CHANGER_FAST_MANA).toHaveLength(12);
    expect(isGameChangerFastMana(c("Mana Vault"))).toBe(true);
    expect(isGameChangerFastMana(c("Mox Opal"))).toBe(true);
    expect(isGameChangerFastMana(c("Sol Ring"))).toBe(false);
  });
});

describe("bracket table (Commander Brackets beta, 2026-12-14)", () => {
  it("names the five brackets", () => {
    expect(BRACKET_NAMES).toEqual({
      1: "Exhibition",
      2: "Battlecruiser",
      3: "Clash",
      4: "High-Power",
      5: "Unlimited",
    });
  });
  it("limits Game Changers 0/0/3/6/none and fast mana 0/0/0/3/none", () => {
    expect([1, 2, 3, 4, 5].map((b) => BRACKET_LIMITS[b as 1].gameChangers)).toEqual([0, 0, 3, 6, Infinity]);
    expect([1, 2, 3, 4, 5].map((b) => BRACKET_LIMITS[b as 1].fastMana)).toEqual([0, 0, 0, 3, Infinity]);
  });
});

describe("estimateBracket", () => {
  it("a deck with no flags is bracket 2 (Battlecruiser) and counts the curve without lands", () => {
    const r = estimateBracket({
      entries: [
        e(c("Bear", { mv: 2, type: "Creature" }), 4),
        e(c("Big", { mv: 9, type: "Creature" })),
        e(forest, 30),
      ],
    });
    expect(r.bracket).toBe(2);
    expect(r.name).toBe("Battlecruiser");
    expect(r.nonLands).toBe(5);
    expect(r.curve[2]).toBe(4);
    expect(r.curve[7]).toBe(1);
    expect(r.avgMv).toBe(3.4);
    expect(r.reasons).toEqual([]);
  });
  it("a theme-first deck with nothing above bracket 1 is Exhibition", () => {
    expect(estimateBracket({ entries: [], themeFirst: true }).bracket).toBe(1);
    expect(estimateBracket({ entries: [e(gc("A"))], themeFirst: true }).bracket).toBe(3);
  });
  it("one to three Game Changers is bracket 3, four to six is 4, more is 5", () => {
    const n = (k: number) =>
      estimateBracket({ entries: Array.from({ length: k }, (_, i) => e(gc(`G${i}`))) });
    expect(n(1).bracket).toBe(3);
    expect(n(3).bracket).toBe(3);
    const four = estimateBracket({ entries: ["A", "B", "C", "D"].map((x) => e(gc(x))) });
    expect(four.bracket).toBe(4);
    expect(four.name).toBe("High-Power");
    expect(four.gameChangers).toBe(4);
    expect(four.gameChangerNames).toEqual(["A", "B", "C", "D"]);
    expect(n(6).bracket).toBe(4);
    expect(n(7).bracket).toBe(5);
    expect(n(7).name).toBe("Unlimited");
  });
  it("any Permanent Fast Mana Game Changer is bracket 4, more than three is 5", () => {
    const fm = (name: string) => c(name, { gc: true, mv: 0 });
    const one = estimateBracket({ entries: [e(fm("Mana Vault"))] });
    expect(one.bracket).toBe(4);
    expect(one.fastMana).toBe(1);
    expect(one.fastManaNames).toEqual(["Mana Vault"]);
    expect(one.reasons).toContain("1 fast mana Game Changer");
    const three = ["Mana Vault", "Chrome Mox", "Ancient Tomb"].map((x) => e(fm(x)));
    expect(estimateBracket({ entries: three }).bracket).toBe(4);
    expect(estimateBracket({ entries: [...three, e(fm("Mox Diamond"))] }).bracket).toBe(5);
  });
  it("a listed fast mana card counts as a Game Changer even before the data flags it", () => {
    const r = estimateBracket({ entries: [e(c("Mox Opal", { mv: 0 }))] });
    expect(r.gameChangers).toBe(1);
    expect(r.fastMana).toBe(1);
    expect(r.bracket).toBe(4);
  });
  it("mass land denial is barred in brackets 1 to 4, so it is bracket 5", () => {
    expect(estimateBracket({ entries: [e(c("Armageddon", { mv: 4 }))] }).bracket).toBe(5);
  });
  it("one extra-turn card is fine below bracket 4, two or more is bracket 4", () => {
    const turn = c("Time Warp", { text: "Target player takes an extra turn after this one.", mv: 5 });
    expect(estimateBracket({ entries: [e(turn)] }).bracket).toBe(2);
    expect(
      estimateBracket({ entries: [e(turn), e({ ...turn, name: "Temporal Manipulation" })] }).bracket,
    ).toBe(4);
  });
  it("tutors no longer move the bracket, only the power score", () => {
    const tutor = c("T", { text: "Search your library for a card.", mv: 2 });
    const r = estimateBracket({ entries: [e(tutor, 8)] });
    expect(r.bracket).toBe(2);
    expect(r.tutors).toBe(8);
    expect(r.power).toBeGreaterThan(estimateBracket({ entries: [] }).power);
  });
  it("any two-card combo is bracket 4", () => {
    expect(estimateBracket({ entries: [], comboCount: 1 }).bracket).toBe(4);
    expect(estimateBracket({ entries: [], comboCount: 3 }).bracket).toBe(4);
    expect(estimateBracket({ entries: [], comboCount: 0 }).bracket).toBe(2);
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
