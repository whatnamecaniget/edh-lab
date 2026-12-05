import {
  buildIndex,
  type CompactCard,
  compileDeck,
  type Estimate,
  type GoldfishReport,
  resolveOptions,
  runGoldfish,
  syntheticBenchCombos,
  syntheticBenchDeck,
  toReport,
  wilson,
} from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import type { SavedDeck } from "../deckbuild/store";
import {
  type ChartData,
  chartData,
  clampForm,
  commanderNames,
  DEFAULT_FORM,
  fromPastedList,
  fromSavedDeck,
  GAMES_MAX,
  GAMES_MIN,
  headlines,
  intervalText,
  killCauses,
  pct,
  readoutText,
  toOptions,
  topCombos,
} from "./deck-source";

const card = (name: string, over: Partial<CompactCard> = {}): CompactCard => ({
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

const atraxa = card("Atraxa, Praetors’ Voice", {
  type: "Legendary Creature — Phyrexian Angel Horror",
  mc: "{G}{W}{U}{B}",
  mv: 4,
  ci: "WUBG",
  colors: "WUBG",
});
const forest = card("Forest", { type: "Basic Land — Forest", ci: "G" });
const solRing = card("Sol Ring", { mc: "{1}", mv: 1 });
const all = [atraxa, forest, solRing];
const byOid = new Map(all.map((c) => [c.oid, c]));
const byName = buildIndex(all, []).byName;

const saved = (over: Partial<SavedDeck> = {}): SavedDeck => ({
  id: "d1",
  name: "Test",
  commander: atraxa.oid,
  seed: 1,
  variety: 0,
  budgetEur: 0,
  picks: [
    { oid: solRing.oid, qty: 1, source: "owned", why: "staple", reason: "", eur: null },
    { oid: forest.oid, qty: 98, source: "basic", why: "land", reason: "", eur: null },
  ],
  savedAt: 1,
  ...over,
});

describe("fromSavedDeck", () => {
  it("maps a saved deck to a commander deck input", () => {
    const s = fromSavedDeck(saved(), byOid);
    expect(s.error).toBeUndefined();
    expect(s.input?.commanders.map((c) => c.name)).toEqual([atraxa.name]);
    expect(s.input?.cards.map((e) => [e.card.name, e.qty])).toEqual([
      ["Sol Ring", 1],
      ["Forest", 98],
    ]);
    expect(s.unmatched).toEqual([]);
  });

  it("lists cards that are gone from the card data instead of dropping them", () => {
    const s = fromSavedDeck(
      saved({
        picks: [
          ...saved().picks,
          { oid: "gone", qty: 2, source: "owned", why: "staple", reason: "", eur: null },
        ],
      }),
      byOid,
    );
    expect(s.input?.cards).toHaveLength(2);
    expect(s.unmatched).toEqual([{ name: "Card gone", qty: 2 }]);
  });

  it("reports an error and lists the commander when it is missing", () => {
    const s = fromSavedDeck(saved({ commander: "nope" }), byOid);
    expect(s.input).toBeUndefined();
    expect(s.error).toMatch(/commander/);
    expect(s.unmatched[0]?.name).toContain("nope");
  });
});

describe("fromPastedList", () => {
  const list = "Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring\n97 Forest\n2 Imaginary Card";

  it("maps a pasted list and lists unmatched names with their counts", () => {
    const s = fromPastedList(list, byName);
    expect(s.input?.commanders.map((c) => c.name)).toEqual([atraxa.name]);
    expect(s.unmatched).toEqual([{ name: "Imaginary Card", qty: 2 }]);
  });

  it("asks for a commander when the list names none", () => {
    const s = fromPastedList("1 Atraxa, Praetors' Voice\n1 Sol Ring\n98 Forest", byName);
    expect(s.input).toBeUndefined();
    expect(s.needsCommander).toBe(true);
    expect(s.candidates.map((c) => c.name)).toEqual([atraxa.name]);
    const picked = fromPastedList("1 Atraxa, Praetors' Voice\n1 Sol Ring\n98 Forest", byName, [atraxa.oid]);
    expect(picked.input?.commanders).toHaveLength(1);
  });

  it("asks for a list when the text is empty", () => {
    expect(fromPastedList("  \n", byName).error).toMatch(/Paste/);
  });
});

describe("options form", () => {
  it("clamps games and turns into range and falls back on junk", () => {
    expect(clampForm({ ...DEFAULT_FORM, games: 5 }).games).toBe(GAMES_MIN);
    expect(clampForm({ ...DEFAULT_FORM, games: 5_000_000 }).games).toBe(GAMES_MAX);
    expect(clampForm({ ...DEFAULT_FORM, games: "" }).games).toBe(100_000);
    expect(clampForm({ ...DEFAULT_FORM, games: "abc" }).games).toBe(100_000);
    expect(clampForm({ ...DEFAULT_FORM, games: null as unknown as number }).games).toBe(100_000);
    expect(clampForm({ ...DEFAULT_FORM, maxTurns: 0 }).maxTurns).toBe(1);
    expect(clampForm({ ...DEFAULT_FORM, maxTurns: 99 }).maxTurns).toBe(20);
    expect(clampForm({ ...DEFAULT_FORM, maxTurns: 6.6 }).maxTurns).toBe(7);
    expect(clampForm({ ...DEFAULT_FORM, seed: -4 }).seed).toBe(0);
    expect(clampForm({ ...DEFAULT_FORM, opponents: "3" }).opponents).toBe(3);
    expect(clampForm({ ...DEFAULT_FORM, opponents: "2" }).opponents).toBe(1);
    expect(clampForm({ ...DEFAULT_FORM, mulligan: "weird" }).mulligan).toBe("standard");
  });

  it("builds simulator options from the form", () => {
    const o = toOptions({ ...DEFAULT_FORM, games: "20000", maxTurns: 8, opponents: "3", firstDraw: false });
    expect(o).toMatchObject({ games: 20000, maxTurns: 8, opponents: 3, firstDraw: false, seed: 1 });
    expect(o.mulligan.minLands).toBe(2);
    expect(toOptions({ ...DEFAULT_FORM, mulligan: "picky" }).mulligan).toMatchObject({
      minLands: 3,
      maxLands: 4,
    });
    expect(toOptions({ ...DEFAULT_FORM, mulligan: "keep" }).mulligan.maxMulligans).toBe(0);
  });

  it("always keep: every game keeps the opening seven as drawn", () => {
    const deck = compileDeck(syntheticBenchDeck());
    const r = toReport(runGoldfish(deck, toOptions({ ...DEFAULT_FORM, games: 1000, mulligan: "keep" })));
    expect(r.mulligan.keep7.p).toBe(1);
  });
});

describe("formatting", () => {
  it("never rounds a possible event to 0% or a miss to 100%", () => {
    expect(pct(0.624)).toBe("62%");
    expect(pct(0.001)).toBe("<1%");
    expect(pct(0.999)).toBe(">99%");
    expect(pct(0)).toBe("0%");
    expect(pct(1)).toBe("100%");
  });

  it("prints the 95% interval to one decimal", () => {
    expect(intervalText({ p: 0.62, lo: 0.6123, hi: 0.6288 })).toBe("95% interval 61.2 to 62.9%");
  });
});

/** A report with chosen numbers, to pin the sentences. */
function fakeReport(over: Partial<GoldfishReport> = {}): GoldfishReport {
  const n = 6;
  const cdf = (ps: number[]): Estimate[] => ps.map((p) => wilson(Math.round(p * 1000), 1000));
  return {
    games: 1000,
    maxTurns: n,
    mulligan: { keep7: wilson(780, 1000), mean: 0.3, shares: [0.78, 0.2, 0.02, 0, 0, 0, 0, 0] },
    lands: {
      onCurve: cdf([1, 0.95, 0.85, 0.75, 0.7, 0.65]),
      meanInPlay: [1, 2, 3, 3.5, 4, 4.4],
      openingShares: [0, 0.01, 0.1, 0.3, 0.3, 0.2, 0.08, 0.01],
    },
    mana: {
      meanAvailable: [1, 2, 3, 4, 5, 6],
      meanSpent: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5],
      allColours: cdf([0.2, 0.4, 0.6, 0.7, 0.8, 0.85]),
    },
    curveOut: wilson(300, 1000),
    flood: wilson(100, 1000),
    commander: {
      byTurn: [cdf([0, 0.05, 0.2, 0.62, 0.8, 0.9])],
      median: [4],
      never: [wilson(100, 1000)],
    },
    combo: null,
    kill: {
      byTurn: cdf([0, 0, 0, 0.1, 0.3, 0.45]),
      median: null,
      causes: { damage: 400, commander: 50, combo: 0 },
    },
    decked: wilson(0, 1000),
    ...over,
  };
}

describe("headlines", () => {
  it("states the commander turn in plain words", () => {
    const h = headlines(fakeReport(), ["Atraxa"]);
    const texts = h.map((x) => x.text);
    expect(texts).toContain("Commander out by turn 4 in 62% of games");
    expect(texts).toContain("Opening seven kept as drawn in 78% of games");
  });

  it("uses the last turn when a line never reaches 50%, and skips combos and decked when absent", () => {
    const h = headlines(fakeReport(), ["Atraxa"]);
    expect(h.find((x) => x.id === "kill")?.text).toBe("Opponents out by turn 6 in 45% of games");
    expect(h.some((x) => x.id === "combo")).toBe(false);
    expect(h.some((x) => x.id === "decked")).toBe(false);
  });

  it("names each partner and carries the interval for every sentence", () => {
    const cdf = fakeReport().commander.byTurn[0] as Estimate[];
    const r = fakeReport({
      commander: { byTurn: [cdf, cdf], median: [4, 4], never: [wilson(1, 10), wilson(1, 10)] },
    });
    const h = headlines(r, ["Tymna", "Kraum"]);
    expect(h.map((x) => x.text)).toContain("Tymna out by turn 4 in 62% of games");
    expect(h.map((x) => x.text)).toContain("Kraum out by turn 4 in 62% of games");
    for (const x of h) {
      expect(x.est.lo).toBeLessThanOrEqual(x.est.p);
      expect(x.est.hi).toBeGreaterThanOrEqual(x.est.p);
    }
  });

  it("adds the combo sentence and the decked sentence when they apply", () => {
    const r = fakeReport({
      combo: {
        byTurn: [0, 0.1, 0.3, 0.55, 0.7, 0.8].map((p) => wilson(p * 1000, 1000)),
        median: 4,
        top: [],
        considered: 3,
      },
      decked: wilson(20, 1000),
    });
    const texts = headlines(r, ["X"]).map((x) => x.text);
    expect(texts).toContain("A combo assembled by turn 4 in 55% of games");
    expect(texts).toContain("Decked before the last turn in 2% of games");
  });

  it("is empty for a report with no games", () => {
    expect(headlines(fakeReport({ games: 0 }), ["X"])).toEqual([]);
    expect(chartData(fakeReport({ games: 0 }), ["X"])).toEqual([]);
  });
});

describe("chart data", () => {
  it("has one commander line per partner and no combo chart without combos", () => {
    const cdf = fakeReport().commander.byTurn[0] as Estimate[];
    const r = fakeReport({
      commander: { byTurn: [cdf, cdf], median: [4, 4], never: [wilson(1, 10), wilson(1, 10)] },
    });
    const charts = chartData(r, ["Tymna", "Kraum"]);
    expect(charts.find((c) => c.id === "commander")?.series.map((s) => s.name)).toEqual(["Tymna", "Kraum"]);
    expect(charts.some((c) => c.id === "combo")).toBe(false);
  });

  it("shows the combo chart only when the deck has combos", () => {
    const withCombo = fakeReport({
      combo: { byTurn: fakeReport().kill.byTurn, median: null, top: [], considered: 2 },
    });
    expect(chartData(withCombo, ["X"]).some((c) => c.id === "combo")).toBe(true);
  });

  it("gives every probability point an interval around it and keeps means interval-free", () => {
    for (const c of chartData(fakeReport(), ["X"])) {
      for (const s of c.series) {
        for (const p of s.points) {
          if (s.interval) {
            expect(p.lo).toBeLessThanOrEqual(p.y);
            expect(p.hi).toBeGreaterThanOrEqual(p.y);
          } else {
            expect(p.lo).toBe(p.y);
          }
        }
      }
    }
  });

  it("trims empty trailing mulligan and opening-land categories", () => {
    const charts = chartData(fakeReport(), ["X"]);
    expect(charts.find((c) => c.id === "mulligans")?.series[0]?.points.map((p) => p.x)).toEqual([
      "0",
      "1",
      "2",
    ]);
    expect(charts.find((c) => c.id === "opening-lands")?.series[0]?.points).toHaveLength(8);
  });

  it("reads one point out with its interval", () => {
    const charts: ChartData[] = chartData(fakeReport(), ["X"]);
    const commander = charts.find((c) => c.id === "commander") as ChartData;
    expect(readoutText(commander, 3)).toMatch(/^Turn 4: 62% \(95% interval \d+\.\d to \d+\.\d%\)$/);
    const mana = charts.find((c) => c.id === "mana") as ChartData;
    expect(readoutText(mana, 1)).toBe("Turn 2: Available 2.00 mana, Spent 1.50 mana");
    expect(readoutText(commander, 99)).toBe("");
  });
});

describe("a real run", () => {
  const deck = compileDeck(syntheticBenchDeck(), { combos: syntheticBenchCombos() });
  const report = toReport(runGoldfish(deck, resolveOptions({ games: 4000, seed: 3, maxTurns: 8 })));

  it("names the commanders from the compiled deck", () => {
    expect(commanderNames(deck).length).toBe(deck.commanders.length);
    expect(commanderNames(deck)[0]).toBeTruthy();
  });

  it("produces headlines, charts and named combos", () => {
    const names = commanderNames(deck);
    expect(headlines(report, names).length).toBeGreaterThan(5);
    expect(chartData(report, names).some((c) => c.id === "combo")).toBe(true);
    for (const t of topCombos(report, deck)) expect(t.pieces).not.toBe("");
    const causes = killCauses(report);
    expect(causes.reduce((s, c) => s + c.games, 0)).toBeLessThanOrEqual(report.games);
  });
});
