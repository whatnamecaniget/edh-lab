/**
 * How far the calibration games of a run got (T-084): the share whose deck took own turn 7 (the report's
 * horizon and the lands-at-7 row), why the others stopped (a win, or the clock), clock stops and Forge's game
 * time. This is what shows whether the short calibration clock is long enough.
 */
import type { CalibrationRun } from "./collect.ts";

/** Own turn the calibration clock should let games reach. */
export const REACH_TURN = 7;

export interface CalibrationRunStats {
  games: number;
  reachTurn: number;
  /** Games whose deck took at least `reachTurn` own turns. */
  reached: number;
  /** Games the deck won before own turn `reachTurn` (they end early by a win, not by the clock). */
  wonBefore: number;
  /** Games stopped by a clock before own turn `reachTurn` (the clock is too short for them). */
  cutBefore: number;
  /** Games stopped by a clock (Forge's `-c` or the wall-clock limit). */
  clockStops: number;
  /** Games Forge called a draw. */
  draws: number;
  ownTurns: { p10: number; median: number; p90: number } | null;
  ms: { mean: number; median: number; p90: number } | null;
}

/** The sorted value at index floor(p x n); null without values. */
export function quantile(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] as number;
}

export function calibrationRunStats(
  runs: readonly CalibrationRun[],
  reachTurn = REACH_TURN,
): CalibrationRunStats {
  const before = runs.filter((r) => r.ownTurns < reachTurn);
  const turns = runs.map((r) => r.ownTurns);
  const ms = runs.map((r) => r.ms);
  const q = (xs: number[], p: number): number => quantile(xs, p) as number;
  return {
    games: runs.length,
    reachTurn,
    reached: runs.length - before.length,
    wonBefore: before.filter((r) => r.won).length,
    cutBefore: before.filter((r) => r.endReason === "timeout").length,
    clockStops: runs.filter((r) => r.endReason === "timeout").length,
    draws: runs.filter((r) => r.endReason === "draw").length,
    ownTurns: runs.length === 0 ? null : { p10: q(turns, 0.1), median: q(turns, 0.5), p90: q(turns, 0.9) },
    ms:
      runs.length === 0
        ? null
        : {
            mean: Math.round(ms.reduce((s, x) => s + x, 0) / ms.length),
            median: q(ms, 0.5),
            p90: q(ms, 0.9),
          },
  };
}
