import { describe, expect, it } from "vitest";
import type { CalibrationRun } from "../../src/calibrate/collect.ts";
import { calibrationRunStats, quantile } from "../../src/calibrate/run.ts";

const run = (ownTurns: number, endReason: CalibrationRun["endReason"], ms: number): CalibrationRun => ({
  deck: "d",
  ownTurns,
  endReason,
  won: endReason !== "timeout" && endReason !== "draw",
  ms,
});

describe("calibrationRunStats: how far calibration games get (the clock check of T-084)", () => {
  it("counts games reaching own turn 7, and why the others did not: a win or the clock", () => {
    const s = calibrationRunStats([
      run(10, "life", 9_000),
      run(7, "poison", 6_000),
      run(6, "life", 3_000), // won before turn 7
      run(5, "timeout", 60_000), // the clock cut it before turn 7
      run(9, "timeout", 60_000),
      run(8, "draw", 58_000),
    ]);
    expect(s).toMatchObject({ games: 6, reachTurn: 7, reached: 4, wonBefore: 1, cutBefore: 1 });
    expect(s.clockStops).toBe(2);
    expect(s.draws).toBe(1);
    expect(s.ownTurns).toEqual({ p10: 5, median: 8, p90: 10 });
    expect(s.ms?.mean).toBe(32_667);
    expect(s.ms?.median).toBe(58_000);
  });

  it("takes another turn to reach", () => {
    expect(calibrationRunStats([run(10, "life", 1), run(8, "life", 1)], 10).reached).toBe(1);
  });

  it("is empty without games", () => {
    expect(calibrationRunStats([])).toMatchObject({ games: 0, reached: 0, ownTurns: null, ms: null });
  });

  it("quantile is the sorted value at index floor(p x n)", () => {
    expect(quantile([5, 1, 3], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.9)).toBe(10);
    expect(quantile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.1)).toBe(2);
    expect(quantile([], 0.5)).toBeNull();
  });
});
