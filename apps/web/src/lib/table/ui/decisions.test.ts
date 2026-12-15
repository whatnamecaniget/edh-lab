import { describe, expect, it } from "vitest";
import {
  addPick,
  backToTop,
  type CardRow,
  filterRows,
  groupRows,
  manaAnswer,
  mayParts,
  modeAnswer,
  moveCard,
  pickAnswer,
  pickLabel,
  quoteOf,
  removePick,
  scryAnswer,
  sendOut,
  toggleMode,
  typeFacets,
} from "./decisions";

const row = (id: number, name: string, type: string, text = "", cost = ""): CardRow => ({
  id,
  name,
  type,
  text,
  cost,
  oracleId: name,
});

describe("CR 701.22a: scry puts any number of the cards on the bottom and the rest on top in any order", () => {
  it("moves a card earlier or later and stops at the ends", () => {
    expect(moveCard([1, 2, 3], 3, -1)).toEqual([1, 3, 2]);
    expect(moveCard([1, 2, 3], 1, 1)).toEqual([2, 1, 3]);
    expect(moveCard([1, 2, 3], 1, -1)).toEqual([1, 2, 3]);
    expect(moveCard([1, 2, 3], 3, 1)).toEqual([1, 2, 3]);
    expect(moveCard([1, 2, 3], 9, 1)).toEqual([1, 2, 3]);
  });

  it("sends a card out of the top and brings it back at the end of the top", () => {
    const start = { top: [1, 2, 3], out: [] as number[] };
    const away = sendOut(start, 2, [1, 2, 3]);
    expect(away).toEqual({ top: [1, 3], out: [2] });
    expect(backToTop(away, 2, [1, 2, 3])).toEqual({ top: [1, 3, 2], out: [] });
  });

  it("keeps the cards that go out in the order they were looked at", () => {
    let piles = { top: [1, 2, 3, 4], out: [] as number[] };
    piles = sendOut(piles, 3, [1, 2, 3, 4]);
    piles = sendOut(piles, 1, [1, 2, 3, 4]);
    expect(piles.out).toEqual([1, 3]);
  });

  it("answers with the cards kept on top, top first; the rest follow the card's own rule", () => {
    expect(scryAnswer([3, 1])).toEqual({ effect: { top: [3, 1] } });
    expect(scryAnswer([])).toEqual({ effect: { top: [] } });
  });
});

describe("CR 701.23b: a search for a stated quality may find nothing", () => {
  const rows = [
    row(1, "Forest", "Basic Land — Forest"),
    row(2, "Forest", "Basic Land — Forest"),
    row(3, "Island", "Basic Land — Island"),
    row(4, "Demonic Tutor", "Sorcery", "Search your library for a card"),
    row(5, "Sol Ring", "Artifact", "{T}: Add {C}{C}.", "{1}"),
  ];

  it("groups identical cards and keeps their ids", () => {
    const g = groupRows(rows);
    expect(g.map((x) => [x.name, x.ids])).toEqual([
      ["Demonic Tutor", [4]],
      ["Forest", [1, 2]],
      ["Island", [3]],
      ["Sol Ring", [5]],
    ]);
  });

  it("keeps the order the cards came in when asked (the top of the library first)", () => {
    expect(groupRows(rows, false).map((x) => x.name)).toEqual([
      "Forest",
      "Island",
      "Demonic Tutor",
      "Sol Ring",
    ]);
  });

  it("counts the cards that match, by name, type or text", () => {
    const g = groupRows(rows);
    const n = (q: string, types: string[] = []) =>
      filterRows(g, q, types).reduce((s, r) => s + r.ids.length, 0);
    expect(n("")).toBe(5);
    expect(n("forest")).toBe(2);
    expect(n("artifact")).toBe(1);
    expect(n("add {c}")).toBe(1);
    expect(n("", ["Land"])).toBe(3);
    expect(n("island", ["Land"])).toBe(1);
    expect(n("zzz")).toBe(0);
  });

  it("lists the card types present with counts, most cards first", () => {
    expect(typeFacets(groupRows(rows))).toEqual([
      { type: "Land", count: 3 },
      { type: "Artifact", count: 1 },
      { type: "Sorcery", count: 1 },
    ]);
  });

  it("chooses up to the maximum: one replaces, several stop at the limit", () => {
    const g = groupRows(rows);
    const forest = g.find((x) => x.name === "Forest");
    const island = g.find((x) => x.name === "Island");
    if (!forest || !island) throw new Error("rows");
    expect(addPick([], forest, 1)).toEqual([1]);
    expect(addPick([1], island, 1)).toEqual([3]);
    expect(addPick([1], forest, 2)).toEqual([1, 2]);
    expect(addPick([1, 2], island, 2)).toEqual([1, 2]);
    expect(removePick([1, 2, 3], forest)).toEqual([1, 3]);
    expect(removePick([3], forest)).toEqual([3]);
  });

  it("answers with the chosen cards, or with none (fail to find)", () => {
    expect(pickAnswer([4])).toEqual({ effect: { chosen: [4] } });
    expect(pickAnswer([])).toEqual({ effect: { chosen: [] } });
  });
});

describe("CR 701.23: what the search button says", () => {
  it("names the cards and where they go", () => {
    expect(pickLabel("hand", ["Sol Ring"], 1)).toBe("Take Sol Ring");
    expect(pickLabel("battlefield", ["Forest", "Forest"], 2)).toBe("Put Forest onto the battlefield");
    expect(pickLabel("battlefield", ["Forest", "Island", "Swamp"], 3)).toBe(
      "Put 3 cards onto the battlefield",
    );
    expect(pickLabel("hand", [], 1)).toBe("Choose a card");
    expect(pickLabel("Sacrifice", ["Treasure"], 1)).toBe("Sacrifice Treasure");
  });
  it("drops the engine's trailing instruction from the quoted text", () => {
    expect(
      quoteOf("Search your library for a card, then shuffle. Choose up to 1 (you may find nothing)."),
    ).toBe("Search your library for a card, then shuffle.");
    expect(quoteOf("Draw a card.")).toBe("Draw a card.");
  });
});

describe("CR 700.2a: modes are chosen within the allowed number", () => {
  it("one replaces, several toggle up to the maximum", () => {
    expect(toggleMode([], 1, 1)).toEqual([1]);
    expect(toggleMode([1], 2, 1)).toEqual([2]);
    expect(toggleMode([1], 2, 2)).toEqual([1, 2]);
    expect(toggleMode([1, 2], 0, 2)).toEqual([1, 2]);
    expect(toggleMode([1, 2], 1, 2)).toEqual([2]);
  });
  it("answers with the mode numbers in order", () => {
    expect(modeAnswer([2, 0])).toEqual({ effect: { modes: [0, 2] } });
  });
});

describe("CR 106.1: choosing mana", () => {
  it("answers with the symbols", () => {
    expect(manaAnswer(["G", "G"])).toEqual({ effect: { mana: "{G}{G}" } });
  });
});

describe("CR 608.2d: a you-may choice quotes the optional clause", () => {
  it("marks the sentences that offer the choice", () => {
    const parts = mayParts("When this enters, you may return target card to your hand. Draw a card.");
    expect(parts).toEqual([
      { text: "When this enters, you may return target card to your hand.", may: true },
      { text: " Draw a card.", may: false },
    ]);
  });
  it("marks nothing when nothing says may", () => {
    expect(mayParts("Draw a card.")).toEqual([{ text: "Draw a card.", may: false }]);
  });
});
