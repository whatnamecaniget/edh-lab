import {
  type CalibrationMetrics,
  type CalibrationReport,
  type CalibrationRow,
  compareMetrics,
  compileDeck,
  DEFAULT_CALIBRATION_TOLERANCE,
  PENDING_REAL_RUN,
  resolveOptions,
  runGoldfish,
  t975,
} from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { t059Deck, t059Report } from "./goldfish.ts";

const report = t059Report();

const rowOf = (r: CalibrationReport, metric: CalibrationRow["metric"]): CalibrationRow => {
  const row = r.rows.find((x) => x.metric === metric);
  if (!row) throw new Error(`no row ${metric}`);
  return row;
};

/** A synthetic Forge game: commander on `cmd`, one land a turn for `turns` turns, `mull` mulligans. */
const game = (cmd: number | null, turns = 8, mull = 0, end: number | null = turns): CalibrationMetrics => ({
  commanderTurn: cmd,
  landsByTurn: Array.from({ length: turns }, (_, i) => i + 1),
  mulligans: mull,
  endTurn: end,
});

describe("the T-059 goldfish report (real engine run)", () => {
  // Independent path: the accumulator's raw counts, not the report's cumulative estimates.
  const acc = runGoldfish(
    compileDeck(t059Deck()),
    resolveOptions({ games: 5000, seed: 1, maxTurns: 10, opponents: 3 }),
  );
  const hist = acc.commanderTurn[0] ?? [];
  const cast = hist.reduce((s, c) => s + c, 0);
  const meanTurn = hist.reduce((s, c, i) => s + c * (i + 1), 0) / cast;
  const pending = compareMetrics([], report);

  it("is a real run: 5,000 games over 10 turns, commander usually cast", () => {
    expect(report.games).toBe(5000);
    expect(report.maxTurns).toBe(10);
    expect(cast).toBeGreaterThan(4000);
  });

  it("goldfish commander turn is the mean among games cast by the horizon", () => {
    const g = rowOf(pending, "commanderTurn").goldfish;
    expect(g?.mean).toBeCloseTo(meanTurn, 9);
    expect(g?.n).toBe(cast);
    expect(g?.lo).toBeLessThan(meanTurn);
    expect(g?.hi).toBeGreaterThan(meanTurn);
  });

  it("goldfish lands at turn 5 and mulligan rate come from the same games", () => {
    expect(rowOf(pending, "lands5").goldfish?.mean).toBeCloseTo((acc.landsInPlaySum[4] ?? 0) / 5000, 9);
    expect(rowOf(pending, "mulliganRate").goldfish?.mean).toBeCloseTo(1 - acc.keep7 / 5000, 9);
    expect(rowOf(pending, "commanderLate").goldfish?.mean).toBeCloseTo((5000 - cast) / 5000, 9);
  });
});

describe("compareMetrics without Forge games", () => {
  const r = compareMetrics([], report);

  it("says pending real run on every row and keeps the goldfish side", () => {
    expect(r.status).toBe("pending");
    expect(r.forgeGames).toBe(0);
    expect(r.goldfishGames).toBe(5000);
    for (const row of r.rows) {
      expect(row.status).toBe("pending");
      expect(row.forge).toBeNull();
      expect(row.delta).toBeNull();
      expect(row.note).toContain(PENDING_REAL_RUN);
    }
    expect(rowOf(r, "lands5").goldfish?.mean).toBeGreaterThan(3);
    expect(PENDING_REAL_RUN).toBe("pending real run");
  });
});

describe("compareMetrics with synthetic Forge games", () => {
  const forge = [game(4), game(5), game(6), game(5)];
  const r = compareMetrics(forge, report);
  const cmd = rowOf(r, "commanderTurn");

  it("Forge mean with a Student t interval (n = 4, df = 3)", () => {
    const sd = Math.sqrt(2 / 3);
    expect(cmd.forge?.mean).toBe(5);
    expect(cmd.forge?.n).toBe(4);
    expect(cmd.forge?.lo).toBeCloseTo(5 - (3.182 * sd) / 2, 9);
    expect(cmd.forge?.hi).toBeCloseTo(5 + (3.182 * sd) / 2, 9);
  });

  it("signed delta is Forge minus goldfish, with an interval around it", () => {
    const g = cmd.goldfish?.mean ?? Number.NaN;
    expect(cmd.delta).toBeCloseTo(5 - g, 12);
    expect(cmd.deltaCi?.lo).toBeLessThan(cmd.delta ?? 0);
    expect(cmd.deltaCi?.hi).toBeGreaterThan(cmd.delta ?? 0);
  });

  it("default tolerances are the card's: commander +-0.75, lands at 5 +-0.6, mulligan rate +-5 points", () => {
    expect(DEFAULT_CALIBRATION_TOLERANCE).toEqual({ commanderTurn: 0.75, lands5: 0.6, mulliganRate: 0.05 });
    expect(cmd.tolerance).toBe(0.75);
    expect(rowOf(r, "lands5").tolerance).toBe(0.6);
    expect(rowOf(r, "mulliganRate").tolerance).toBe(0.05);
    for (const m of ["commanderLate", "lands3", "lands7", "endTurn"] as const) {
      expect(rowOf(r, m).tolerance).toBeNull();
    }
    for (const m of ["commanderLate", "lands3", "lands7"] as const) expect(rowOf(r, m).status).toBe("info");
  });

  it("within tolerance is |delta| <= tolerance, judged on both sides of it", () => {
    const d = Math.abs(cmd.delta ?? 0);
    const tol = (t: number) => ({ ...DEFAULT_CALIBRATION_TOLERANCE, commanderTurn: t });
    expect(rowOf(compareMetrics(forge, report, tol(d + 0.01)), "commanderTurn")).toMatchObject({
      within: true,
      status: "ok",
      fix: null,
    });
    expect(rowOf(compareMetrics(forge, report, tol(Math.max(0, d - 0.01))), "commanderTurn")).toMatchObject({
      within: false,
      status: "miss",
    });
  });

  it("a slower Forge is reported as the expected direction; past tolerance it points at the harness", () => {
    const slow = compareMetrics([game(9), game(10), game(9), game(10)], report);
    const row = rowOf(slow, "commanderTurn");
    expect(row.delta).toBeGreaterThan(0.75);
    expect(row).toMatchObject({ status: "miss", fix: "harness" });
    expect(row.note).toMatch(/^Forge slower by \d+\.\d\d turns \(expected direction: the Forge AI/);
    expect(slow.status).toBe("miss");
  });

  it("a faster Forge past tolerance points at the goldfish model (pessimistic goldfish)", () => {
    const row = rowOf(compareMetrics([game(1), game(1), game(1)], report), "commanderTurn");
    expect(row.delta).toBeLessThan(-0.75);
    expect(row).toMatchObject({ status: "miss", fix: "goldfish model" });
    expect(row.note).toMatch(/^Forge faster by/);
  });

  it("commander turns after the horizon (or never) leave the mean and count as not cast", () => {
    const late = compareMetrics([game(4), game(11, 12), game(null, 12), game(6)], report);
    expect(rowOf(late, "commanderTurn").forge).toMatchObject({ mean: 5, n: 2 });
    expect(rowOf(late, "commanderLate").forge).toMatchObject({ mean: 0.5, n: 4 });
  });

  it("a game that ended before the horizon without a cast is censored, not counted as late", () => {
    const short = compareMetrics([game(4), game(null, 6), game(null, 10)], report);
    expect(rowOf(short, "commanderLate").forge).toMatchObject({ mean: 0.5, n: 2 });
  });

  it("lands at a turn use only games that reached that own turn", () => {
    const short = compareMetrics([game(3, 4), game(3, 8), game(3, 8)], report);
    expect(rowOf(short, "lands3").forge?.n).toBe(3);
    expect(rowOf(short, "lands5").forge).toMatchObject({ mean: 5, n: 2 });
    expect(rowOf(short, "lands7").forge).toMatchObject({ mean: 7, n: 2 });
  });

  it("fewer Forge lands past tolerance point at the harness (Forge logs land drops only)", () => {
    const few: CalibrationMetrics[] = [1, 2, 3].map(() => ({ ...game(4), landsByTurn: [1, 1, 1, 1, 1] }));
    const row = rowOf(compareMetrics(few, report), "lands5");
    expect(row.delta).toBeLessThan(-0.6);
    expect(row).toMatchObject({ status: "miss", fix: "harness" });
  });

  it("mulligan rate: Wilson interval for Forge; a gap past 5 points points at the goldfish model", () => {
    const ten = [...Array(3)].map(() => game(4, 8, 1)).concat([...Array(7)].map(() => game(4)));
    const row = rowOf(compareMetrics(ten, report), "mulliganRate");
    expect(row.forge?.mean).toBeCloseTo(0.3, 12);
    expect(row.forge?.lo).toBeCloseTo(0.1078, 4);
    expect(row.forge?.hi).toBeCloseTo(0.6032, 4);
    expect(Math.abs(row.delta ?? 0)).toBeGreaterThan(0.05);
    expect(row).toMatchObject({ status: "miss", fix: "goldfish model" });
    expect(row.deltaCi?.lo).toBeLessThan(row.delta ?? 0);
    expect(row.deltaCi?.hi).toBeGreaterThan(row.delta ?? 0);
  });

  it("this deck never kills three opponents in 10 goldfish turns, so the end turn has no goldfish side", () => {
    expect(report.kill.byTurn[9]?.p).toBe(0);
    expect(rowOf(r, "endTurn")).toMatchObject({ goldfish: null, status: "no data", delta: null });
  });

  it("end turn ignores timeouts and games won after the horizon", () => {
    const ends = compareMetrics(
      [game(4, 8, 0, 7), game(4, 8, 0, null), game(4, 12, 0, 12), game(4, 9)],
      report,
    );
    expect(rowOf(ends, "endTurn").forge).toMatchObject({ mean: 8, n: 2 });
  });

  it("a judged metric without Forge data makes the report incomplete, not ok", () => {
    const none = compareMetrics([game(null), game(null)], report, {
      commanderTurn: 0.75,
      lands5: 99,
      mulliganRate: 1,
    });
    expect(rowOf(none, "commanderTurn").status).toBe("no data");
    expect(none.status).toBe("incomplete");
  });

  it("all judged rows within tolerance make the report ok", () => {
    const wide = { commanderTurn: 99, lands5: 99, mulliganRate: 1 };
    expect(compareMetrics(forge, report, wide).status).toBe("ok");
  });

  it("a single game has a mean but no interval", () => {
    const one = rowOf(compareMetrics([game(4)], report), "commanderTurn");
    expect(one.forge).toEqual({ mean: 4, lo: null, hi: null, n: 1 });
    expect(one.deltaCi).toBeNull();
  });

  it("a goldfish horizon shorter than turn 7 has no goldfish lands at 7", () => {
    const short = {
      ...report,
      maxTurns: 5,
      lands: { ...report.lands, meanInPlay: report.lands.meanInPlay.slice(0, 5) },
    };
    expect(rowOf(compareMetrics(forge, short), "lands7")).toMatchObject({
      goldfish: null,
      status: "no data",
    });
  });
});

describe("t975", () => {
  it("matches the t table and tends to 1.96", () => {
    expect(t975(1)).toBe(12.706);
    expect(t975(10)).toBe(2.228);
    expect(t975(30)).toBe(2.042);
    expect(t975(40)).toBeCloseTo(2.021, 3);
    expect(t975(120)).toBeCloseTo(1.98, 3);
    expect(t975(1e9)).toBeCloseTo(1.96, 6);
    expect(t975(0)).toBe(Number.POSITIVE_INFINITY);
  });
});
