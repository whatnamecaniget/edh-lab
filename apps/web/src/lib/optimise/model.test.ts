import { type CompactCard, deckKey, type GauntletDeck } from "@edh-lab/core";
import { describe, expect, it, vi } from "vitest";
import { buildOptimiseRequest } from "$lib/forge/request";
import {
  loadOptimiseRuns,
  loadOptimiseTotals,
  type OptimiseTotals,
  parseOptimiseRun,
  parseOptimiseTotals,
} from "$lib/forge/results";
import {
  baselineScoreSd,
  decidedBy,
  designFor,
  experimentId,
  MIN_SCORE_GAMES,
  NIGHT_GAMES,
  playedOf,
  points,
  pValue,
  rangeText,
  runsOf,
  score,
  scoreDiff,
  scoreLine,
  verdictP,
  viewResults,
} from "./model";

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
const boss = card("Boss", { type: "Legendary Creature — Human", ci: "G", colors: "G" });
const fillers = Array.from({ length: 5 }, (_, i) => card(`Filler ${i}`));
const better = card("Better card");

const base = { id: "d", name: "Deck", commanders: [boss], cards: fillers.map((c) => ({ card: c, qty: 1 })) };
const variant = {
  id: "d-v1",
  name: "Deck v1",
  commanders: [boss],
  cards: [...fillers.slice(1), better].map((c) => ({ card: c, qty: 1 })),
};

describe("optimiser request", () => {
  const built = buildOptimiseRequest({ decks: [base, variant], games: 2192 });
  const parsed = JSON.parse(built.json) as {
    schema: number;
    games: number;
    opponents: string;
    purpose: string;
    gauntlet: { decks: (GauntletDeck & { key: string })[] };
  };

  it("is a schema 1 optimise request against the archetypes, baseline first", () => {
    expect(parsed.schema).toBe(1);
    expect(parsed.purpose).toBe("optimise");
    expect(parsed.opponents).toBe("archetypes");
    expect(parsed.games).toBe(2192);
    expect(parsed.gauntlet.decks.map((d) => d.id)).toEqual(["d", "d-v1"]);
  });

  it("carries each deck's key: deckKey of the gauntlet deck exactly as sent", () => {
    for (const d of parsed.gauntlet.decks) {
      const { key, ...sent } = d;
      expect(key).toBe(deckKey(sent));
    }
    expect(built.keys.map((k) => k.key)).toEqual(parsed.gauntlet.decks.map((d) => d.key));
    expect(new Set(built.keys.map((k) => k.key)).size).toBe(2);
  });

  it("needs a variant, and stays inside the workflow input limit", () => {
    expect(buildOptimiseRequest({ decks: [base], games: 100 }).tooLong).toBe(true);
    expect(built.tooLong).toBe(false);
  });
});

const totals = (over: Partial<OptimiseTotals> = {}): OptimiseTotals => ({
  updated: "2026-12-01",
  nights: [],
  counts: [],
  timeouts: {},
  ...over,
});
const arm = (key: string, games: number, wins: number, nights = 1) => ({
  key,
  games,
  wins,
  nights,
  opponents: { "arch-a": { games, wins } },
});

describe("experiment design", () => {
  it("plans whole blocks of 8 inside one night's games", () => {
    const d = designFor(["b", "v1"], null);
    expect(d).not.toBeNull();
    expect(d?.gamesPerArm).toBeGreaterThan(0);
    expect((d?.gamesPerArm ?? 1) % 8).toBe(0);
    expect(d?.totalGames).toBeLessThanOrEqual(NIGHT_GAMES);
    expect(designFor(["b"], null)).toBeNull();
  });

  it("plans only the remainder once earlier nights are in the totals", () => {
    const fresh = designFor(["b", "v1"], null);
    const t = totals({ counts: [arm("b", 800, 200), arm("v1", 640, 180)] });
    expect(playedOf(["b", "v1"], t)).toBe(640);
    const later = designFor(["b", "v1"], t);
    expect(later?.played).toBe(640);
    expect(later?.gamesPerArm).toBeLessThan(fresh?.gamesPerArm ?? 0);
  });

  it("names an experiment the same for any variant order", () => {
    expect(experimentId("b", ["x", "y"])).toBe(experimentId("b", ["y", "x"]));
    expect(experimentId("b", ["x"])).not.toBe(experimentId("c", ["x"]));
    expect(runsOf(totals({ nights: ["2026-12-01/abc", "2026-12-02/def"] }), "abc")).toEqual([
      "2026-12-01/abc",
    ]);
  });
});

describe("viewResults", () => {
  const required = 1000;
  const refs = [
    { key: "b", label: "Baseline" },
    { key: "v1", label: "Variant 1" },
    { key: "v2", label: "Variant 2" },
  ];
  const run = (counts: ReturnType<typeof arm>[], timeouts: Record<string, number> = {}) =>
    viewResults(refs[0] as (typeof refs)[0], refs.slice(1), totals({ counts, timeouts }), [], required);

  it("calls a clear gain better and a flat arm inconclusive", () => {
    const v = run([arm("b", 1000, 250), arm("v1", 1000, 340), arm("v2", 1000, 252)]);
    expect(v.variants.map((x) => x.state)).toEqual(["better", "inconclusive"]);
    expect(v.variants[0]?.judgement.diff).toBeCloseTo(0.09, 5);
  });

  it("gives no verdict while an arm is short of the planned games", () => {
    const v = run([arm("b", 1000, 250), arm("v1", 400, 150), arm("v2", 1000, 250)]);
    expect(v.variants[0]?.state).toBe("collecting");
    expect(v.variants[0]?.collected).toBe(400);
  });

  it("reports timeouts from the totals and an empty view when no arm has games", () => {
    const v = run([arm("b", 1000, 250), arm("v1", 1000, 250), arm("v2", 1000, 250)], { v1: 7 });
    expect(v.variants[0]?.timeouts).toBe(7);
    expect(run([]).empty).toBe(true);
  });
});

/** An arm with places: counts of 1st..4th (wins are the 1sts), sums as the runner writes them. */
const placedArm = (key: string, places: [number, number, number, number]) => {
  const scores = [1, 0.5, 0.2, 0];
  const games = places.reduce((a, b) => a + b, 0);
  return {
    ...arm(key, games, places[0]),
    placeGames: games,
    placeSum: places.reduce((s, n, i) => s + n * (scores[i] as number), 0),
    placeSumSq: places.reduce((s, n, i) => s + n * (scores[i] as number) ** 2, 0),
  };
};

describe("placement score (T-121b)", () => {
  const refs = [
    { key: "b", label: "Baseline" },
    { key: "v1", label: "Variant 1" },
  ];
  const view = (counts: ReturnType<typeof arm>[]) =>
    viewResults(refs[0] as (typeof refs)[0], refs.slice(1), totals({ counts }), [], 1000);

  it("shows the placement score and its difference next to the win rate when the counts have places", () => {
    const v = view([placedArm("b", [250, 250, 250, 250]), placedArm("v1", [250, 400, 200, 150])]);
    const first = v.variants[0];
    expect(v.baseline.score?.mean).toBeCloseTo(0.425, 9);
    expect(first?.score?.mean).toBeCloseTo(0.49, 9);
    expect(first?.judgement.diff).toBe(0);
    expect(first?.state).toBe("better");
    expect(scoreLine(first as never, v.baseline)).toEqual({ mean: "0.49", base: "0.43", diff: "+0.07" });
    // The score test decided: the card shows its range, not only a win range around 0.
    expect(decidedBy(first as never)).toBe("score");
    expect(rangeText(first as never)).toMatch(
      /^Proven on placement score: range \+0\.0\d to \+0\.\d\d\. Win rate range -/,
    );
    // The verdict's p-value is the score test's: the win test alone is far from 0.05.
    expect(verdictP(first as never)).toBe(first?.judgement.score?.adjustedP);
    expect(verdictP(first as never)).toBeLessThan(0.05);
  });

  it("older counts without places: no placement line, the verdict is the win test's", () => {
    const v = view([arm("b", 1000, 250), arm("v1", 1000, 340)]);
    const first = v.variants[0];
    expect(v.baseline.score).toBeNull();
    expect(first?.score).toBeNull();
    expect(scoreLine(first as never, v.baseline)).toBeNull();
    expect(decidedBy(first as never)).toBe("win");
    expect(rangeText(first as never)).toMatch(/^Range \+\d/);
    const flat = view([arm("b", 1000, 250), arm("v1", 1000, 252)]).variants[0];
    expect(decidedBy(flat as never)).toBeNull();
    expect(verdictP(first as never)).toBe(first?.judgement.adjustedP);
  });

  it("formats scores with two decimals and signed differences", () => {
    expect(score(0.4249)).toBe("0.42");
    expect(scoreDiff(0.065)).toBe("+0.07");
    expect(scoreDiff(-0.03)).toBe("-0.03");
    expect(scoreDiff(0.001)).toBe("0.00");
  });

  it("plans the score test once the baseline has enough placed games, the win plan before that", () => {
    const few = totals({ counts: [placedArm("b", [10, 10, 10, 10])] });
    expect(baselineScoreSd("b", few)).toBeUndefined();
    expect(designFor(["b", "v1"], few)?.score).toBeUndefined();
    const many = totals({ counts: [placedArm("b", [50, 50, 50, 50])] });
    expect(MIN_SCORE_GAMES).toBeLessThanOrEqual(200);
    const sd = baselineScoreSd("b", many);
    expect(sd).toBeGreaterThan(0.3);
    const d = designFor(["b", "v1"], many);
    expect(d?.score?.sd).toBe(sd);
    // Planned on the win test at alpha / 2m, so the 5-point promise holds: more games than wins-only at alpha / m.
    expect(d?.requiredGamesPerArm).toBeGreaterThanOrEqual(
      designFor(["b", "v1"], null)?.requiredGamesPerArm ?? 0,
    );
    expect((d?.requiredGamesPerArm ?? 1) % 8).toBe(0);
  });

  it("reads placement sums from the totals and refuses broken ones", () => {
    const t = parseOptimiseTotals({
      schema: 1,
      updated: "2026-12-01",
      nights: [],
      counts: [{ key: "k", games: 10, wins: 3, placeGames: 10, placeSum: 4.2, placeSumSq: 3.3 }],
    });
    expect(t.counts[0]).toMatchObject({ placeGames: 10, placeSum: 4.2, placeSumSq: 3.3 });
    const broken = (c: Record<string, unknown>) => () =>
      parseOptimiseTotals({
        schema: 1,
        updated: "x",
        nights: [],
        counts: [{ key: "k", games: 10, wins: 3, ...c }],
      });
    expect(broken({ placeGames: 11, placeSum: 1, placeSumSq: 1 })).toThrow(/malformed/);
    expect(broken({ placeGames: 10 })).toThrow(/malformed/);
    expect(broken({ placeGames: 2.5, placeSum: 1, placeSumSq: 1 })).toThrow(/malformed/);
  });
});

describe("formatting", () => {
  it("writes differences as points", () => {
    expect(points(0.0624)).toBe("+6.2 points");
    expect(points(-0.03)).toBe("-3 points");
    expect(points(0.01)).toBe("+1 point");
    expect(pValue(0.0004)).toBe("under 0.001");
    expect(pValue(0.0123)).toBe("0.012");
  });
});

describe("optimise files", () => {
  it("parses totals and night files, and refuses broken counts", () => {
    const t = parseOptimiseTotals({
      schema: 1,
      updated: "2026-12-01",
      nights: ["2026-12-01/abc"],
      counts: [{ key: "k", games: 10, wins: 3, nights: 1, opponents: { a: { games: 10, wins: 3 } } }],
      timeouts: { k: 1 },
    });
    expect(t.counts[0]?.opponents.a).toEqual({ games: 10, wins: 3 });
    expect(() =>
      parseOptimiseTotals({ schema: 1, updated: "x", nights: [], counts: [{ key: "k", games: 1, wins: 2 }] }),
    ).toThrow();
    expect(() => parseOptimiseTotals({ schema: 2, updated: "x", nights: [], counts: [] })).toThrow(/newer/);
    const r = parseOptimiseRun({
      schema: 1,
      date: "2026-12-01",
      experiment: "abc",
      arms: [{ key: "k" }, { key: "m" }],
      timeouts: [2, 0],
      groups: { planned: 10, complete: 9 },
    });
    expect(r.timeouts).toEqual({ k: 2, m: 0 });
    expect(r.inTotals).toBe(true);
  });

  it("loads totals: 404 is none, other failures are errors", async () => {
    const f404 = vi.fn(async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    expect((await loadOptimiseTotals({ base: "", fetch: f404 })).status).toBe("none");
    const f500 = vi.fn(async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    expect((await loadOptimiseTotals({ base: "", fetch: f500 })).status).toBe("error");
    expect(await loadOptimiseRuns({ base: "", fetch: f404 }, ["2026-12-01/abc"])).toEqual([]);
  });
});
