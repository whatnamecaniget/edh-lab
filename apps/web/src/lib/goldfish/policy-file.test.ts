import { type CompactCard, DEFAULT_POLICY, deckKey, type GauntletDeck } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import type { SavedDeck } from "$lib/deckbuild/store";
import { buildRequest } from "$lib/forge/request";
import { guideKeyFor } from "$lib/guide/model";
import { fromSavedDeck } from "./deck-source";
import { parsePolicyFile, policyKeyFor } from "./policy-file";

const dist = (median: number | null, mean: number, mana: number) => ({
  objective: 0,
  keyTurn: { median, mean, byTurn: [] },
  manaSpent: mana,
});
const iv = (mean: number) => ({ mean, se: 0.1, lo: mean - 0.2, hi: mean + 0.2 });
const file = (over: Record<string, unknown> = {}) => ({
  improved: true,
  verdict: "Tuned policy published.",
  policy: { ...DEFAULT_POLICY, rampFirst: 2 },
  objective: { maxTurns: 10 },
  heldOut: {
    games: 10000,
    before: dist(5, 5.4, 31),
    after: dist(null, 4.9, 30),
    keyTurnDifference: iv(-0.5),
    manaDifference: iv(-1),
    tradeOff: "Earlier for less mana.",
  },
  ...over,
});

describe("parsePolicyFile", () => {
  it("reads the held-out numbers and the changed settings", () => {
    const p = parsePolicyFile(file());
    expect(p.improved).toBe(true);
    expect(p.changes).toEqual([
      {
        key: "rampFirst",
        lead: "Ramp",
        value: "first, even before the commander",
        was: "as the spending plan says",
      },
    ]);
    expect(p.after.keyTurnMedian).toBeNull();
    expect(p.games).toBe(10000);
    expect(p.opponents).toBeNull();
    expect(p.rules.length).toBeGreaterThan(3);
  });
  it("is not an improvement when the tuner kept the default", () => {
    const p = parsePolicyFile(file({ improved: false, policy: {} }));
    expect(p.improved).toBe(false);
    expect(p.changes).toEqual([]);
  });
  it("reads the opponents the tuner played against", () => {
    expect(parsePolicyFile(file({ options: { maxTurns: 10, opponents: 3 } })).opponents).toBe(3);
  });
  it("rejects a bad policy or missing numbers instead of guessing", () => {
    expect(() => parsePolicyFile(file({ policy: { rampFirst: 9 } }))).toThrow();
    expect(() => parsePolicyFile(file({ heldOut: {} }))).toThrow();
    expect(() => parsePolicyFile("x")).toThrow();
  });
});

describe("policy key", () => {
  const c = (oid: string, over: Partial<CompactCard> = {}): CompactCard =>
    ({
      oid,
      name: oid,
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
    }) as CompactCard;
  const legend = { type: "Legendary Creature — Human", ci: "G", colors: "G" };
  const cards = new Map(
    [c("A", legend), c("B", legend), c("Sol Ring"), c("Forest", { type: "Basic Land — Forest" })].map((x) => [
      x.oid,
      x,
    ]),
  );
  const pick = (oid: string, qty: number) => ({
    oid,
    qty,
    source: "owned" as const,
    why: "",
    reason: "",
    eur: null,
  });
  const saved = (over: Partial<SavedDeck>): SavedDeck => ({
    id: "s",
    name: "S",
    commander: "A",
    seed: 1,
    variety: 0,
    budgetEur: 0,
    picks: [pick("Sol Ring", 1), pick("Forest", 38)],
    savedAt: 1,
    ...over,
  });
  const decks: [string, SavedDeck][] = [
    ["a plain deck", saved({})],
    [
      "a deck with a card missing from the data",
      saved({ picks: [pick("Sol Ring", 1), pick("Gone", 2), pick("Forest", 36)] }),
    ],
    ["a deck with a partner", saved({ partner: "B" })],
    ["a deck with a missing partner", saved({ partner: "Lost" })],
    [
      "a deck with a missing card and a missing partner",
      saved({ partner: "Lost", picks: [pick("Gone", 3), pick("Forest", 30)] }),
    ],
  ];
  it.each(decks)("the page's key equals the guide's and the tuner's for %s", (_n, d) => {
    const src = fromSavedDeck(d, cards);
    if (!src.input) throw new Error("no input");
    const page = policyKeyFor(src.input, src.unmatched);
    expect(page).toBe(guideKeyFor(d, cards));
    const req = JSON.parse(
      buildRequest([d], { cards, games: 100, opponents: "both", now: new Date(0) }).json,
    );
    expect(page).toBe(deckKey(req.gauntlet.decks[0] as GauntletDeck));
  });
});
