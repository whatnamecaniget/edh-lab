import { buildGauntlet, deckKey, type GauntletDeck } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { savedToSource } from "$lib/forge/request";
import { GuideFileError, guideKeyFor, parseGuideFile, splitCardRefs } from "./model";

const guide = {
  schema: 1,
  commanders: ["Atraxa"],
  colourIdentity: "WUBG",
  cardCount: 100,
  planSummary: [{ text: "Play [[Sol Ring]]." }],
  openingHands: [],
  mulligan: [],
  turnByTurn: [{ turn: 1, text: "Land." }],
  combos: [],
  matchups: [],
  mistakes: [],
};
const file = {
  schema: 1,
  deckKey: "k",
  deckId: "d",
  deckName: "Deck",
  generatedAt: "2026-12-06T10:00:00.000Z",
  model: "m",
  attempts: 2,
  check: { ok: true, cards: ["Sol Ring"] },
  sources: { goldfishGames: 2000, matchupDate: null },
  guide,
};

describe("splitCardRefs", () => {
  it("splits text and card references", () => {
    expect(splitCardRefs("Cast [[Sol Ring]] then [[Fire // Ice]].")).toEqual([
      { kind: "text", text: "Cast " },
      { kind: "card", name: "Sol Ring" },
      { kind: "text", text: " then " },
      { kind: "card", name: "Fire // Ice" },
      { kind: "text", text: "." },
    ]);
  });
  it("leaves unclosed brackets as text", () => {
    expect(splitCardRefs("a [[b")).toEqual([{ kind: "text", text: "a [[b" }]);
  });
});

describe("parseGuideFile", () => {
  it("accepts a written file", () => {
    const f = parseGuideFile(file);
    expect(f.check.ok).toBe(true);
    expect(f.attempts).toBe(2);
    expect(f.guide.commanders).toEqual(["Atraxa"]);
  });
  it("rejects a newer schema, a malformed guide and non-objects", () => {
    expect(() => parseGuideFile({ ...file, schema: 2 })).toThrow(GuideFileError);
    expect(() => parseGuideFile({ ...file, guide: { schema: 1 } })).toThrow(/malformed/);
    expect(() => parseGuideFile("x")).toThrow(GuideFileError);
  });
});

describe("guideKeyFor", () => {
  const c = (oid: string, name: string) => ({
    oid,
    name,
    layout: "normal",
    mc: "",
    mv: 0,
    type: "Artifact",
    text: "",
    ci: "",
    colors: "",
    kw: [],
    leg: { commander: "legal" as const },
    eur: null,
    img: "",
    set: "tst",
  });
  const cards = new Map(
    [c("oid-A", "A"), c("oid-Sol Ring", "Sol Ring"), c("oid-Forest", "Forest")].map((x) => [x.oid, x]),
  );
  const saved = {
    id: "saved-1",
    name: "My deck",
    commander: "oid-A",
    seed: 1,
    variety: 0,
    budgetEur: 0,
    picks: [
      { oid: "oid-Sol Ring", qty: 1, source: "owned" as const, why: "staple", reason: "", eur: null },
      { oid: "oid-Forest", qty: 38, source: "basic" as const, why: "land", reason: "", eur: null },
    ],
    savedAt: 1,
  };
  it("is the key the writer computes for the same deck in a request", () => {
    const source = savedToSource(saved, cards);
    if (!source) throw new Error("no source");
    const request = buildGauntlet([source]);
    expect(guideKeyFor(saved, cards)).toBe(deckKey(request.decks[0] as GauntletDeck));
  });
  it("changes when the list changes and is null without a commander", () => {
    const more = {
      ...saved,
      picks: [
        ...saved.picks,
        { oid: "oid-Forest", qty: 1, source: "basic" as const, why: "land", reason: "", eur: null },
      ],
    };
    expect(guideKeyFor(more, cards)).not.toBe(guideKeyFor(saved, cards));
    expect(guideKeyFor({ ...saved, commander: "nope" }, cards)).toBeNull();
  });
});
