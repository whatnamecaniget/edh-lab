import { describe, expect, it } from "vitest";
import { createRng } from "../sim/rng.ts";
import {
  type CalibrationMetricId,
  type CalibrationReport,
  type CalibrationRow,
  DEFAULT_CALIBRATION_TOLERANCE,
  type PooledCalibrationRow,
  poolCalibration,
  t975,
} from "./calibrate.ts";

const UNITS: Record<CalibrationMetricId, CalibrationRow["unit"]> = {
  commanderTurn: "turns",
  commanderLate: "share",
  lands3: "lands",
  lands5: "lands",
  lands7: "lands",
  mulliganRate: "share",
  endTurn: "turns",
};
const METRICS = Object.keys(UNITS) as CalibrationMetricId[];

/** Goldfish means the synthetic decks share (a plausible deck). */
const GOLDFISH: Record<CalibrationMetricId, number> = {
  commanderTurn: 3.6,
  commanderLate: 0.02,
  lands3: 3,
  lands5: 4.6,
  lands7: 6,
  mulliganRate: 0.2,
  endTurn: 9,
};

/**
 * A per-deck report whose Forge means are goldfish + `delta` (only the metrics given; the rest have no Forge
 * data). Per-deck rows are informational for the pooled verdict, so their own status does not matter here.
 */
function deckReport(deltas: Partial<Record<CalibrationMetricId, number>>, games = 40): CalibrationReport {
  const rows = METRICS.map((metric): CalibrationRow => {
    const unit = UNITS[metric];
    const g = GOLDFISH[metric];
    const d = deltas[metric];
    const goldfish = { mean: g, lo: g - 0.05, hi: g + 0.05, n: 10_000 };
    const forge = d === undefined ? null : { mean: g + d, lo: null, hi: null, n: games };
    return {
      metric,
      label: metric,
      unit,
      forge,
      goldfish,
      delta: d ?? null,
      deltaCi: null,
      tolerance: null,
      within: null,
      status: d === undefined ? "no data" : "info",
      fix: null,
      note: "",
    };
  });
  return { status: "ok", forgeGames: games, goldfishGames: 10_000, horizon: 7, commander: 0, rows };
}

const pooledRow = (rows: readonly PooledCalibrationRow[], m: CalibrationMetricId): PooledCalibrationRow => {
  const r = rows.find((x) => x.metric === m);
  if (!r) throw new Error(`no row ${m}`);
  return r;
};

/** `k` decks whose commander/lands/mulligan deltas are `bias` plus normal noise of sd `noise` (seeded). */
function biasedDecks(k: number, bias: Partial<Record<CalibrationMetricId, number>>, noise: number, seed = 7) {
  const rng = createRng(seed);
  // Box-Muller: deterministic normal noise from the seeded stream.
  const normal = (): number => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
  return Array.from({ length: k }, () =>
    deckReport({
      commanderTurn: (bias.commanderTurn ?? 0) + noise * normal(),
      lands5: (bias.lands5 ?? 0) + noise * normal(),
      mulliganRate: (bias.mulliganRate ?? 0) + (noise / 10) * normal(),
    }),
  );
}

describe("poolCalibration: the verdict is the mean delta over decks with a CI over decks", () => {
  it("mean delta is the mean of the per-deck deltas; the 95% CI is t(k-1) x sd / sqrt(k) over decks", () => {
    const deltas = [0.2, 0.6, -0.1, 0.5];
    const pooled = poolCalibration(deltas.map((d) => deckReport({ commanderTurn: d })));
    const row = pooledRow(pooled.rows, "commanderTurn");
    const mean = deltas.reduce((s, d) => s + d, 0) / 4;
    const sd = Math.sqrt(deltas.reduce((s, d) => s + (d - mean) ** 2, 0) / 3);
    expect(row.decks).toBe(4);
    expect(row.delta).toBeCloseTo(mean, 12);
    expect(row.deltaCi?.lo).toBeCloseTo(mean - (t975(3) * sd) / 2, 12);
    expect(row.deltaCi?.hi).toBeCloseTo(mean + (t975(3) * sd) / 2, 12);
    expect(row.forge?.mean).toBeCloseTo(GOLDFISH.commanderTurn + mean, 12);
    expect(row.goldfish?.mean).toBeCloseTo(GOLDFISH.commanderTurn, 12);
    expect(row.forge?.n).toBe(160);
    expect(row.tolerance).toBe(DEFAULT_CALIBRATION_TOLERANCE.commanderTurn);
  });

  it("a systematic +1.2 turn commander bias over 30 noisy decks is a confident miss pointing at the harness", () => {
    const pooled = poolCalibration(biasedDecks(30, { commanderTurn: 1.2 }, 0.6));
    const row = pooledRow(pooled.rows, "commanderTurn");
    expect(row.delta).toBeGreaterThan(0.95);
    expect(row.deltaCi?.lo).toBeGreaterThan(0.75);
    expect(row).toMatchObject({ status: "miss", fix: "harness", within: false });
    expect(pooled.status).toBe("miss");
  });

  it("no bias but noisy decks (several past the tolerance one by one) pools to ok", () => {
    const decks = biasedDecks(30, {}, 0.6);
    const singleMisses = decks.filter(
      (d) => Math.abs(d.rows.find((r) => r.metric === "commanderTurn")?.delta ?? 0) > 0.75,
    );
    expect(singleMisses.length).toBeGreaterThan(0);
    const pooled = poolCalibration(decks);
    for (const m of ["commanderTurn", "lands5", "mulliganRate"] as const) {
      expect(pooledRow(pooled.rows, m).status).toBe("ok");
    }
    expect(pooled.status).toBe("ok");
  });

  it("fewer lands by 0.9 on average (Forge logs land drops only) is a miss pointing at the harness", () => {
    const row = pooledRow(poolCalibration(biasedDecks(30, { lands5: -0.9 }, 0.4)).rows, "lands5");
    expect(row).toMatchObject({ status: "miss", fix: "harness" });
  });

  it("a mulligan rate 20 points under goldfish across decks is a miss pointing at the goldfish model", () => {
    const row = pooledRow(poolCalibration(biasedDecks(30, { mulliganRate: -0.2 }, 0.6)).rows, "mulliganRate");
    expect(row).toMatchObject({ status: "miss", fix: "goldfish model" });
    expect(row.note).not.toContain("expected direction");
  });

  it("CR 103.5: the mulligan tolerance is 10 points (a keep-rule gap that size moves the judged means < 0.1)", () => {
    expect(DEFAULT_CALIBRATION_TOLERANCE.mulliganRate).toBe(0.1);
  });

  it("CR 103.5: first real run, Forge mulligans 7.5 points more (+3.7..+11.3): ok, the expected direction", () => {
    // forge-calibrate run 47560912426: 30 decks x 40 games, mean delta +7.5 points, between-deck sd ~10 points.
    const pooled = poolCalibration(biasedDecks(30, { mulliganRate: 0.075 }, 1));
    const row = pooledRow(pooled.rows, "mulliganRate");
    expect(row.delta).toBeGreaterThan(0.05);
    expect(row.delta).toBeLessThan(0.1);
    expect(row.deltaCi?.hi).toBeGreaterThan(0.1);
    expect(row).toMatchObject({ status: "ok", within: true, fix: null });
    expect(row.note).toMatch(
      /^Forge higher by \d+\.\d points \(expected direction: Forge's AI keeps by a hand score/,
    );
    expect(row.note).toContain("within tolerance");
  });

  it("a bias past the tolerance over three widely spread decks is inconclusive, not a miss", () => {
    const pooled = poolCalibration([0.1, 2.5, 0.4].map((d) => deckReport({ commanderTurn: d })));
    expect(pooledRow(pooled.rows, "commanderTurn")).toMatchObject({ status: "inconclusive", decks: 3 });
    expect(pooled.status).toBe("inconclusive");
  });

  it("one deck gives a mean but no interval; decks without the metric are left out of its pool", () => {
    const pooled = poolCalibration([deckReport({ commanderTurn: 1 }), deckReport({ lands5: 0.1 })]);
    const cmd = pooledRow(pooled.rows, "commanderTurn");
    expect(cmd).toMatchObject({ decks: 1, deltaCi: null, status: "inconclusive" });
    expect(pooledRow(pooled.rows, "lands5").decks).toBe(1);
    expect(pooledRow(pooled.rows, "lands3")).toMatchObject({ decks: 0, status: "no data", delta: null });
  });

  it("a share's interval over decks stays inside 0..1 (the delta's interval is not clipped)", () => {
    const pooled = poolCalibration([-0.15, 0.1, -0.18].map((d) => deckReport({ mulliganRate: d })));
    const row = pooledRow(pooled.rows, "mulliganRate");
    expect(row.forge?.lo).toBe(0);
    expect(row.deltaCi?.lo).toBeLessThan(-0.2);
  });

  it("rows without a default tolerance are reported, not judged", () => {
    const pooled = poolCalibration(biasedDecks(10, {}, 0.3).map((r) => r));
    for (const m of ["commanderLate", "lands3", "lands7", "endTurn"] as const) {
      expect(pooledRow(pooled.rows, m).tolerance).toBeNull();
    }
  });

  it("with no Forge games every pooled row is pending and the decks count is 0", () => {
    const pending: CalibrationReport = {
      ...deckReport({}),
      status: "pending",
      forgeGames: 0,
      rows: deckReport({}).rows.map((r) => ({ ...r, status: "pending" as const })),
    };
    const pooled = poolCalibration([pending, pending]);
    expect(pooled.status).toBe("pending");
    expect(pooled.decks).toBe(0);
    for (const r of pooled.rows) expect(r.status).toBe("pending");
  });

  it("has every metric in compareMetrics' order, labelled with the per-deck reports' horizon", () => {
    const pooled = poolCalibration([deckReport({ commanderTurn: 0 })]);
    expect(pooled.rows.map((r) => r.metric)).toEqual(METRICS);
    expect(pooled.horizon).toBe(7);
    expect(pooled.rows[0]?.label).toBe("Commander cast turn (cast by turn 7)");
    expect(pooled.forgeGames).toBe(40);
    expect(pooled.decks).toBe(1);
  });
});
