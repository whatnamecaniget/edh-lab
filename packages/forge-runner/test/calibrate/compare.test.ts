import {
  type CalibrationMetrics,
  type CalibrationReport,
  type CalibrationRow,
  compareMetrics,
  comparePooledMulligan,
  compileDeck,
  DEFAULT_CALIBRATION_TOLERANCE,
  PENDING_REAL_RUN,
  poolCalibration,
  resolveOptions,
  runGoldfish,
  t975,
  toReport,
} from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { extractMetrics } from "../../src/calibrate/metrics.ts";
import { parseGameLog } from "../../src/parse/log.ts";
import { t059Deck, t059Report } from "./goldfish.ts";

const report = t059Report();

const rowOf = (r: CalibrationReport, metric: CalibrationRow["metric"]): CalibrationRow => {
  const row = r.rows.find((x) => x.metric === metric);
  if (!row) throw new Error(`no row ${metric}`);
  return row;
};

/** `n` synthetic games, the first `k` of them with a mulligan. */
const mulled = (k: number, n: number): CalibrationMetrics[] =>
  Array.from({ length: n }, (_, i) => game(4, 8, i < k ? 1 : 0));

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

  it("default tolerances: commander +-0.75, lands at 5 +-0.6, mulligan rate +-10 points (T-086)", () => {
    expect(DEFAULT_CALIBRATION_TOLERANCE).toEqual({ commanderTurn: 0.75, lands5: 0.6, mulliganRate: 0.1 });
    expect(cmd.tolerance).toBe(0.75);
    expect(rowOf(r, "lands5").tolerance).toBe(0.6);
    expect(rowOf(r, "mulliganRate").tolerance).toBe(0.1);
    for (const m of ["commanderLate", "lands3", "lands7", "endTurn"] as const) {
      expect(rowOf(r, m).tolerance).toBeNull();
    }
    for (const m of ["commanderLate", "lands3", "lands7"] as const) expect(rowOf(r, m).status).toBe("info");
  });

  it("within tolerance is |delta| <= tolerance, judged on both sides of it", () => {
    const d = Math.abs(cmd.delta ?? 0);
    const tol = (t: number) => ({ ...DEFAULT_CALIBRATION_TOLERANCE, commanderTurn: t, mulliganRate: 1 });
    expect(rowOf(compareMetrics(forge, report, tol(d + 0.01)), "commanderTurn")).toMatchObject({
      within: true,
      status: "ok",
      fix: null,
    });
    // Four games: the delta's interval is wide, so just past the tolerance is not a confident miss.
    const past = compareMetrics(forge, report, tol(Math.max(0, d - 0.01)));
    expect(rowOf(past, "commanderTurn")).toMatchObject({ within: false, status: "inconclusive" });
    expect(rowOf(past, "commanderTurn").note).toContain("inconclusive, more Forge games needed");
    expect(past.status).toBe("inconclusive");
  });

  it("a miss is confident only when the delta's interval lies wholly outside the tolerance band", () => {
    for (const row of compareMetrics([game(9), game(10), game(9), game(10)], report).rows) {
      if (row.status !== "miss") continue;
      const { lo, hi } = row.deltaCi ?? { lo: 0, hi: 0 };
      expect(lo > (row.tolerance ?? 0) || hi < -(row.tolerance ?? 0)).toBe(true);
    }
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

  it("a game that neither reached the horizon nor was won is left out of both commander rows, cast or not", () => {
    const short = compareMetrics(
      [game(4), game(3, 6, 0, null), game(null, 6, 0, null), game(null, 10)],
      report,
    );
    expect(rowOf(short, "commanderTurn").forge).toMatchObject({ mean: 4, n: 1 });
    expect(rowOf(short, "commanderLate").forge).toMatchObject({ mean: 0.5, n: 2 });
  });

  it("a game won before the horizon stays in the commander rows, cast or not", () => {
    const won = compareMetrics([game(3, 6), game(null, 6)], report);
    expect(rowOf(won, "commanderTurn").forge).toMatchObject({ mean: 3, n: 1 });
    expect(rowOf(won, "commanderLate").forge).toMatchObject({ mean: 0.5, n: 2 });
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

  it("mulligan rate: Wilson interval for Forge; past 10 points at n = 10 it is inconclusive, not a miss", () => {
    // This deck mulligans in about 88% of goldfish games (38 lands in 42 cards: flooded hands go back).
    const row = rowOf(compareMetrics(mulled(7, 10), report), "mulliganRate");
    expect(row.forge?.mean).toBeCloseTo(0.7, 12);
    expect(row.forge?.lo).toBeCloseTo(0.3968, 4);
    expect(row.forge?.hi).toBeCloseTo(0.8922, 4);
    expect(row.delta).toBeLessThan(-0.1);
    expect(row).toMatchObject({ status: "inconclusive", fix: "goldfish model" });
    expect(row.deltaCi?.lo).toBeLessThan(row.delta ?? 0);
    expect(row.deltaCi?.hi).toBeGreaterThan(-0.1);
  });

  it("mulligan rate: the same gap over 300 games is a confident miss pointing at the goldfish model", () => {
    const row = rowOf(compareMetrics(mulled(210, 300), report), "mulliganRate");
    expect(row).toMatchObject({ status: "miss", fix: "goldfish model" });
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

describe("mulligan rate: both sides count the same thing (T-086)", () => {
  // Real lines of the first calibration run (forge/calibration-logs/2026-12-05-c0001.log, game 1): the
  // calibration deck takes only the free mulligan, the do-nothing decks go down to five.
  const FREE_ONLY = [
    "Ai(1)-Zhulodok, Void Gorger vs Ai(2)-Do nothing 1 vs Ai(3)-Do nothing 2 vs Ai(4)-Do nothing 3 - five games of Commander seed 387205640",
    "Mulligan: Ai(1)-Zhulodok, Void Gorger has mulliganed down to 7 cards.",
    "Mulligan: Ai(2)-Do nothing 1 has mulliganed down to 7 cards.",
    "Mulligan: Ai(2)-Do nothing 1 has mulliganed down to 6 cards.",
    "Mulligan: Ai(2)-Do nothing 1 has mulliganed down to 5 cards.",
    "Mulligan: Ai(1)-Zhulodok, Void Gorger has kept a hand of 7 cards",
    "Mulligan: Ai(2)-Do nothing 1 has kept a hand of 5 cards",
    "Turn: Turn 1 (Ai(1)-Zhulodok, Void Gorger)",
  ].join("\n");

  it("CR 103.5c: Forge logs the free first mulligan as 'down to 7 cards' and it counts as one mulligan", () => {
    const events = parseGameLog(FREE_ONLY);
    expect(extractMetrics(events, 0).mulligans).toBe(1);
    expect(extractMetrics(events, 1).mulligans).toBe(3);
  });

  it("CR 103.5c: goldfish counts the free first mulligan too, so a free-only game is a game with a mulligan", () => {
    // Goldfish that never keeps its first seven and must keep after one (free) mulligan: every game mulligans.
    const freeOnly = toReport(
      runGoldfish(
        compileDeck(t059Deck()),
        resolveOptions({
          games: 200,
          seed: 1,
          maxTurns: 10,
          opponents: 3,
          mulligan: { minLands: 8, maxLands: 8, maxMulligans: 1, freeFirst: true, bottomLandsAbove: 3 },
        }),
      ),
    );
    expect(freeOnly.mulligan.keep7.p).toBe(0);
    const forge = parseGameLog(FREE_ONLY);
    const row = rowOf(compareMetrics([extractMetrics(forge, 0)], freeOnly), "mulliganRate");
    expect(row.forge?.mean).toBe(1);
    expect(row.goldfish?.mean).toBe(1);
    expect(row.delta).toBe(0);
  });

  it("Forge mulligans more than goldfish: the expected direction (Forge's AI scores its hand)", () => {
    const row = rowOf(compareMetrics(mulled(300, 300), report), "mulliganRate");
    expect(row.delta).toBeGreaterThan(0);
    expect(row.note).toContain("(expected direction: Forge's AI keeps by a hand score");
  });
});

describe("comparePooledMulligan", () => {
  const rate = 1 - report.mulligan.keep7.p;
  const other = { ...report, mulligan: { ...report.mulligan, keep7: { p: 0.5, lo: 0.49, hi: 0.51 } } };

  it("without Forge games it is pending and goldfish is the plain mean of the decks", () => {
    const row = comparePooledMulligan([
      { forge: [], goldfish: report },
      { forge: [], goldfish: other },
    ]);
    expect(row.status).toBe("pending");
    expect(row.goldfish?.mean).toBeCloseTo((rate + 0.5) / 2, 12);
    expect(row.goldfish?.n).toBe(10000);
  });

  it("pools Forge games over decks and weights each deck's goldfish rate by its Forge games", () => {
    const row = comparePooledMulligan([
      { forge: mulled(10, 30), goldfish: report },
      { forge: mulled(5, 10), goldfish: other },
    ]);
    expect(row.label).toBe("Games with a mulligan, all decks pooled");
    expect(row.forge).toMatchObject({ n: 40 });
    expect(row.forge?.mean).toBeCloseTo(15 / 40, 12);
    expect(row.goldfish?.mean).toBeCloseTo(0.75 * rate + 0.25 * 0.5, 12);
    expect(row.goldfish?.lo).toBeLessThan(row.goldfish?.mean ?? 0);
    expect(row.delta).toBeCloseTo(15 / 40 - (0.75 * rate + 0.25 * 0.5), 12);
    expect(row.tolerance).toBe(0.1);
  });

  it("pooling turns per-deck noise into a verdict: 10 decks x 30 games agreeing with goldfish is ok", () => {
    const k = Math.round(rate * 30);
    const decks = Array.from({ length: 10 }, () => ({ forge: mulled(k, 30), goldfish: report }));
    const pooled = comparePooledMulligan(decks);
    expect(Math.abs(pooled.delta ?? 1)).toBeLessThanOrEqual(0.1);
    expect(pooled.status).toBe("ok");
  });

  it("a 20-point pooled gap over 300 games is a confident miss", () => {
    const k = Math.round((rate - 0.2) * 30);
    const decks = Array.from({ length: 10 }, () => ({ forge: mulled(k, 30), goldfish: report }));
    expect(comparePooledMulligan(decks)).toMatchObject({ status: "miss", fix: "goldfish model" });
  });
});

describe("poolCalibration over real goldfish reports (synthetic Forge bias)", () => {
  const gMean = rowOf(compareMetrics([], report), "commanderTurn").goldfish?.mean ?? Number.NaN;

  /** 40 Forge games whose commander turns average `target` (a mix of the two whole turns around it). */
  const gamesAveraging = (target: number): CalibrationMetrics[] => {
    const lo = Math.floor(target);
    const high = Math.round((target - lo) * 40);
    return Array.from({ length: 40 }, (_, i) => game(i < high ? lo + 1 : lo));
  };
  /** 30 decks: deck k's Forge commander turn is goldfish + bias + a spread of -0.6..+0.6 that averages 0. */
  const decks = (bias: number): CalibrationReport[] =>
    Array.from({ length: 30 }, (_, k) =>
      compareMetrics(gamesAveraging(gMean + bias + ((k % 5) - 2) * 0.3), report),
    );

  it("no bias: decks scattered past the tolerance one by one still pool to ok", () => {
    const reports = decks(0);
    expect(reports.some((r) => Math.abs(rowOf(r, "commanderTurn").delta ?? 0) > 0.55)).toBe(true);
    const row = poolCalibration(reports).rows.find((r) => r.metric === "commanderTurn");
    expect(Math.abs(row?.delta ?? 1)).toBeLessThan(0.05);
    expect(row).toMatchObject({ status: "ok", decks: 30 });
  });

  it("Forge 1.5 turns slower on every deck: a confident pooled miss pointing at the harness", () => {
    const row = poolCalibration(decks(1.5)).rows.find((r) => r.metric === "commanderTurn");
    expect(row?.delta).toBeCloseTo(1.5, 1);
    expect(row).toMatchObject({ status: "miss", fix: "harness" });
  });

  it("Forge 0.9 turns slower over 3 decks only: past the tolerance but inconclusive", () => {
    const row = poolCalibration(decks(0.9).slice(1, 4)).rows.find((r) => r.metric === "commanderTurn");
    expect(row).toMatchObject({ status: "inconclusive", decks: 3 });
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
