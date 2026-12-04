import { describe, expect, it } from "vitest";
import {
  type Accumulator,
  addGame,
  createAccumulator,
  mergeAccumulators,
  toReport,
  wilson,
} from "../../src/sim/report.ts";
import { createRng } from "../../src/sim/rng.ts";
import { type CompiledDeck, createGameRecord, type GameRecord, MANA } from "../../src/sim/types.ts";
import { compileForTest, landsAndFillers, simCard } from "./fixtures.ts";

type DeckShape = Pick<CompiledDeck, "identity" | "commanders" | "combos">;

const G = MANA.G;
const U = MANA.U;

const deck = (over: Partial<DeckShape> = {}): DeckShape => ({
  identity: G,
  commanders: [0],
  combos: [],
  ...over,
});

function record(maxTurns: number, commanders: number, set: Partial<GameRecord> = {}): GameRecord {
  return Object.assign(createGameRecord(maxTurns, commanders), set);
}

function fold(d: DeckShape, maxTurns: number, recs: GameRecord[]): Accumulator {
  const acc = createAccumulator(d, maxTurns);
  for (const r of recs) addGame(acc, r);
  return acc;
}

describe("wilson", () => {
  it("matches reference values: 50/100 and 0/40", () => {
    const a = wilson(50, 100);
    expect(a.p).toBe(0.5);
    expect(a.lo).toBeCloseTo(0.4038, 4);
    expect(a.hi).toBeCloseTo(0.5962, 4);
    const b = wilson(0, 40);
    expect(b.lo).toBe(0);
    expect(b.hi).toBeCloseTo(0.0876, 4);
  });

  it("is [0, 1] with no games and stays inside [0, 1] at the extremes", () => {
    expect(wilson(0, 0)).toEqual({ p: 0, lo: 0, hi: 1 });
    const all = wilson(40, 40);
    expect(all.hi).toBe(1);
    expect(all.lo).toBeCloseTo(0.9124, 4);
  });
});

function randomRecord(
  rng: ReturnType<typeof createRng>,
  maxTurns: number,
  commanders: number,
  combos: number,
): GameRecord {
  const rec = createGameRecord(maxTurns, commanders);
  rec.mulligans = rng.int(4);
  rec.handSize = 7 - Math.max(0, rec.mulligans - 1);
  rec.openingLands = rng.int(8);
  for (let t = 0; t < maxTurns; t++) {
    const lands = Math.min(t + 1, rng.int(t + 2));
    const avail = lands + rng.int(3);
    rec.landsInPlay[t] = lands;
    rec.manaAvailable[t] = avail;
    rec.manaSpent[t] = rng.int(avail + 1);
    rec.colours[t] = rng.int(2) ? G : G | U;
  }
  rec.firstMissedDrop = rng.int(3) === 0 ? 0 : 1 + rng.int(maxTurns);
  rec.cardsSeen = 10 + rng.int(5);
  rec.landsSeen = rng.int(9);
  for (let c = 0; c < commanders; c++) rec.commanderTurn[c] = rng.int(maxTurns + 1);
  if (combos > 0 && rng.int(3) === 0) {
    rec.comboTurn = 1 + rng.int(maxTurns);
    rec.comboIndex = rng.int(combos);
  }
  if (rng.int(2)) {
    rec.killTurn = 1 + rng.int(maxTurns);
    rec.killCause = (1 + rng.int(3)) as 1 | 2 | 3;
  }
  rec.decked = rng.int(50) === 0;
  return rec;
}

describe("mergeAccumulators", () => {
  const combos = [
    { id: "c1", pieces: [1, 2], win: "table" as const },
    { id: "c2", pieces: [3, 4], win: null },
  ];
  const d = deck({ commanders: [0, 1], combos, identity: G | U });
  const maxTurns = 10;
  const rng = createRng(42);
  const recs = Array.from({ length: 10_000 }, () => randomRecord(rng, maxTurns, 2, 2));

  it("folding 10,000 records in one go equals folding 7 random chunks and merging", () => {
    const whole = fold(d, maxTurns, recs);
    const cuts = Array.from({ length: 6 }, () => rng.int(recs.length)).sort((a, b) => a - b);
    const bounds = [0, ...cuts, recs.length];
    const parts = bounds.slice(1).map((end, i) => fold(d, maxTurns, recs.slice(bounds[i], end)));
    expect(parts.length).toBe(7);
    expect(parts.reduce((a, b) => mergeAccumulators(a, b))).toEqual(whole);
    expect(whole.games).toBe(10_000);
  });

  it("is commutative and associative, and does not change its inputs", () => {
    const a = fold(d, maxTurns, recs.slice(0, 3000));
    const b = fold(d, maxTurns, recs.slice(3000, 6000));
    const c = fold(d, maxTurns, recs.slice(6000));
    const snapshot = structuredClone(a);
    expect(mergeAccumulators(a, b)).toEqual(mergeAccumulators(b, a));
    expect(mergeAccumulators(mergeAccumulators(a, b), c)).toEqual(
      mergeAccumulators(a, mergeAccumulators(b, c)),
    );
    expect(a).toEqual(snapshot);
  });

  it("refuses accumulators of different shape", () => {
    expect(() => mergeAccumulators(createAccumulator(d, 10), createAccumulator(d, 9))).toThrow();
  });

  it("structuredClone round-trips; maxTurns 20 with 2 commanders stays under 20 KB as JSON", () => {
    const big = fold(
      d,
      20,
      Array.from({ length: 2000 }, () => randomRecord(rng, 20, 2, 2)),
    );
    expect(structuredClone(big)).toEqual(big);
    expect(JSON.stringify(big).length).toBeLessThan(20_000);
  });
});

describe("toReport definitions (hand-made records)", () => {
  it("on-curve lands at turn t means a land drop every turn 1..t", () => {
    const recs = [
      record(6, 1), // never missed
      record(6, 1, { firstMissedDrop: 3 }), // on curve through turn 2
      record(6, 1, { firstMissedDrop: 1 }),
    ];
    const r = toReport(fold(deck(), 6, recs));
    expect(r.lands.onCurve[0]?.p).toBeCloseTo(2 / 3);
    expect(r.lands.onCurve[1]?.p).toBeCloseTo(2 / 3);
    expect(r.lands.onCurve[2]?.p).toBeCloseTo(1 / 3);
  });

  it("curve-out needs mana spent >= t on each of turns 2, 3 and 4", () => {
    const spent = (xs: number[]): GameRecord => {
      const r = record(5, 1);
      r.manaSpent.set(xs);
      return r;
    };
    const recs = [
      spent([0, 2, 3, 4, 0]),
      spent([0, 2, 3, 3, 9]),
      spent([9, 1, 9, 9, 9]),
      spent([0, 5, 5, 5, 5]),
    ];
    expect(toReport(fold(deck(), 5, recs)).curveOut.p).toBe(0.5);
  });

  it("curve-out is false when maxTurns < 4", () => {
    const r = record(3, 1);
    r.manaSpent.set([9, 9, 9]);
    expect(toReport(fold(deck(), 3, [r])).curveOut.p).toBe(0);
  });

  it("flood means lands are at least 60% of the cards seen", () => {
    const recs = [
      record(8, 1, { cardsSeen: 15, landsSeen: 9 }), // exactly 60%
      record(8, 1, { cardsSeen: 15, landsSeen: 8 }),
      record(8, 1, { cardsSeen: 10, landsSeen: 10 }),
      record(8, 1, { cardsSeen: 0, landsSeen: 0 }),
    ];
    expect(toReport(fold(deck(), 8, recs)).flood.p).toBe(0.5);
  });

  it("all-colours[t] is true when every identity colour is producible at the end of turn t", () => {
    const both = record(3, 1);
    both.colours.set([G, G | U, G | U]);
    const one = record(3, 1);
    one.colours.set([G, G, G | MANA.C]);
    const r = toReport(fold(deck({ identity: G | U }), 3, [both, one]));
    expect(r.mana.allColours.map((e) => e.p)).toEqual([0, 0.5, 0.5]);
  });

  it("a colourless identity is always all-colours", () => {
    const r = toReport(fold(deck({ identity: 0 }), 3, [record(3, 1)]));
    expect(r.mana.allColours.map((e) => e.p)).toEqual([1, 1, 1]);
  });

  it("commander byTurn is cumulative, per commander, with the median and a never share", () => {
    const d = deck({ commanders: [0, 1] });
    const recs = [
      record(6, 2, { commanderTurn: Uint8Array.of(3, 0) }),
      record(6, 2, { commanderTurn: Uint8Array.of(4, 5) }),
      record(6, 2, { commanderTurn: Uint8Array.of(3, 6) }),
      record(6, 2, { commanderTurn: Uint8Array.of(0, 0) }),
    ];
    const r = toReport(fold(d, 6, recs)).commander;
    expect(r.byTurn[0]?.map((e) => e.p)).toEqual([0, 0, 0.5, 0.75, 0.75, 0.75]);
    expect(r.median).toEqual([3, 6]);
    expect(r.byTurn[1]?.map((e) => e.p)).toEqual([0, 0, 0, 0, 0.25, 0.5]);
    expect(r.never.map((e) => e.p)).toEqual([0.25, 0.5]);
  });

  it("median is null when under 50% by maxTurns", () => {
    const recs = [record(5, 1, { killTurn: 5, killCause: 1 }), record(5, 1), record(5, 1)];
    const k = toReport(fold(deck(), 5, recs)).kill;
    expect(k.byTurn.map((e) => e.p).at(-1)).toBeCloseTo(1 / 3);
    expect(k.median).toBeNull();
  });

  it("kill byTurn is cumulative and counts causes", () => {
    const recs = [
      record(6, 1, { killTurn: 4, killCause: 1 }),
      record(6, 1, { killTurn: 6, killCause: 2 }),
      record(6, 1, { killTurn: 5, killCause: 3 }),
      record(6, 1, { killTurn: 4, killCause: 3 }),
    ];
    const k = toReport(fold(deck(), 6, recs)).kill;
    expect(k.byTurn.map((e) => e.p)).toEqual([0, 0, 0, 0.5, 0.75, 1]);
    expect(k.median).toBe(4);
    expect(k.causes).toEqual({ damage: 1, commander: 1, combo: 2 });
  });

  it("combo is null without combos; otherwise cumulative with a top list and considered count", () => {
    expect(toReport(fold(deck(), 4, [record(4, 1)])).combo).toBeNull();
    const d = deck({
      combos: [
        { id: "a", pieces: [1], win: "table" },
        { id: "b", pieces: [2], win: "table" },
      ],
    });
    const recs = [
      record(4, 1, { comboTurn: 2, comboIndex: 1 }),
      record(4, 1, { comboTurn: 3, comboIndex: 1 }),
      record(4, 1, { comboTurn: 3, comboIndex: 0 }),
      record(4, 1),
    ];
    const c = toReport(fold(d, 4, recs)).combo;
    expect(c?.byTurn.map((e) => e.p)).toEqual([0, 0.25, 0.75, 0.75]);
    expect(c?.median).toBe(3);
    expect(c?.top).toEqual([
      { id: "b", share: 0.5 },
      { id: "a", share: 0.25 },
    ]);
    expect(c?.considered).toBe(2);
  });

  it("mulligan: keep7 is no mulligan, mean and shares by count; opening lands shares; means per turn", () => {
    const recs = [
      record(2, 1, { mulligans: 0, openingLands: 3 }),
      record(2, 1, { mulligans: 1, openingLands: 3 }),
      record(2, 1, { mulligans: 2, openingLands: 4 }),
      record(2, 1, { mulligans: 1, openingLands: 2 }),
    ];
    recs[0]?.landsInPlay.set([1, 2]);
    recs[1]?.landsInPlay.set([1, 1]);
    recs[0]?.manaSpent.set([0, 3]);
    const r = toReport(fold(deck(), 2, recs));
    expect(r.mulligan.keep7.p).toBe(0.25);
    expect(r.mulligan.mean).toBe(1);
    expect(r.mulligan.shares.slice(0, 3)).toEqual([0.25, 0.5, 0.25]);
    expect(r.lands.openingShares[3]).toBe(0.5);
    expect(r.lands.meanInPlay).toEqual([0.5, 0.75]);
    expect(r.mana.meanSpent).toEqual([0, 0.75]);
  });

  it("an empty accumulator reports zeros and full-width intervals without NaN", () => {
    const r = toReport(createAccumulator(deck(), 3));
    expect(r.games).toBe(0);
    expect(r.mulligan.mean).toBe(0);
    expect(r.lands.meanInPlay).toEqual([0, 0, 0]);
    expect(r.curveOut).toEqual({ p: 0, lo: 0, hi: 1 });
  });

  it("decked counts games ended by an empty library", () => {
    const r = toReport(fold(deck(), 3, [record(3, 1, { decked: true }), record(3, 1)]));
    expect(r.decked.p).toBe(0.5);
  });
});

describe("fixtures (T-050 review follow-ups)", () => {
  it("landsAndFillers sets the commander cost, and its mana value follows from it", () => {
    const input = landsAndFillers({ lands: 36, fillerMv: 3, colours: "G", commanderCost: "{2}{G}{G}" });
    expect(input.commanders[0]?.mc).toBe("{2}{G}{G}");
    expect(input.commanders[0]?.mv).toBe(4);
    expect(landsAndFillers({ lands: 36, fillerMv: 3, colours: "G" }).commanders[0]?.mv).toBe(3);
    expect(compileForTest(input).profiles[0]?.cost.mv).toBe(4);
  });

  it("simCard takes its mana value from the cost when mv is not given", () => {
    expect(simCard({ name: "A", mc: "{1}{U}{U}" }).mv).toBe(3);
    expect(simCard({ name: "B", mc: "{1}{U}{U}", mv: 9 }).mv).toBe(9);
  });
});
