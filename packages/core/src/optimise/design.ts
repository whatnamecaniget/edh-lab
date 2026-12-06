/**
 * Experiment design for the optimiser: how many Forge games each deck (baseline and variants) needs so a
 * one-sided two-proportion z test, Holm-corrected across variants, detects a given gain in win rate.
 * Sizing uses alpha / m (Bonferroni, Holm's first and strictest step), so Holm's real power is at least the
 * planned power. Every arm gets the same number of games, a multiple of the seat count, so the forge
 * runner can give every arm the same opponents in every seat. A budget too small for the wanted effect is
 * planned anyway, with a plain warning and the number of nights needed (counts add up across nights).
 *
 * With `scoreSd` (T-121b: the baseline's spread of placement scores) the design also sizes the Welch test on
 * mean placement score. Win and score tests then share one Holm family of 2 x variants tests, so both are
 * sized at alpha / (2 x variants), and the plan takes the larger of the two needs (in practice the win test's).
 * So the promise stays the same as without placements: a gain of `minEffect` in win rate is detected with at
 * least the planned power by the win test alone. The score test is extra power on top (variants that place
 * better without winning more); its own detectable effect is reported in `score.minDetectableEffect`.
 */
import { BASELINE_4P, chiSquareP } from "../gauntlet/stats.ts";
import type { DesignInput, ExperimentArm, ExperimentDesign } from "./types.ts";

/** P(Z > z) for a standard normal Z, accurate in the far tails (via the chi-square tail with 1 df). */
export function normalUpper(z: number): number {
  if (Number.isNaN(z)) throw new Error("normalUpper: z is NaN");
  const half = chiSquareP(z * z, 1) / 2;
  return z >= 0 ? half : 1 - half;
}

/** Standard normal quantile: the x with P(Z <= x) = p, for 0 < p < 1 (Acklam, then Halley refinement). */
export function normalQuantile(p: number): number {
  if (!(p > 0 && p < 1)) throw new Error(`normalQuantile: p must be in (0, 1), got ${p}`);
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716,
    2.506628277459239,
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572,
  ];
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968,
    2.938163982698783,
  ];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const [a0, a1, a2, a3, a4, a5] = a as [number, number, number, number, number, number];
  const [b0, b1, b2, b3, b4] = b as [number, number, number, number, number];
  const [c0, c1, c2, c3, c4, c5] = c as [number, number, number, number, number, number];
  const [d0, d1, d2, d3] = d as [number, number, number, number];
  const low = 0.02425;
  let x: number;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    x =
      (((((c0 * q + c1) * q + c2) * q + c3) * q + c4) * q + c5) /
      ((((d0 * q + d1) * q + d2) * q + d3) * q + 1);
  } else if (p <= 1 - low) {
    const q = p - 0.5;
    const r = q * q;
    x =
      ((((((a0 * r + a1) * r + a2) * r + a3) * r + a4) * r + a5) * q) /
      (((((b0 * r + b1) * r + b2) * r + b3) * r + b4) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log1p(-p));
    x =
      -(((((c0 * q + c1) * q + c2) * q + c3) * q + c4) * q + c5) /
      ((((d0 * q + d1) * q + d2) * q + d3) * q + 1);
  }
  // Halley steps against the accurate CDF; the lower tail is computed directly so small p keep precision.
  for (let i = 0; i < 2; i++) {
    const e = x < 0 ? normalUpper(-x) - p : 1 - p - normalUpper(x);
    const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
    x -= u / (1 + (x * u) / 2);
  }
  return x;
}

/**
 * Games per arm for a one-sided two-proportion z test (pooled variance under H0, no continuity
 * correction) to detect `effect` above `baseRate` at level `alpha` with probability `power`. Not rounded.
 */
export function requiredGames(baseRate: number, effect: number, alpha: number, power: number): number {
  const p1 = baseRate;
  const p2 = baseRate + effect;
  const bar = (p1 + p2) / 2;
  const za = normalQuantile(1 - alpha);
  const zb = normalQuantile(power);
  const root = za * Math.sqrt(2 * bar * (1 - bar)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2));
  return (root / effect) ** 2;
}

/** Smallest gain above `baseRate` that `games` per arm detect at `alpha` and `power`; 1 - baseRate if none. */
export function minDetectableEffect(games: number, baseRate: number, alpha: number, power: number): number {
  const most = 1 - baseRate;
  if (!(games > 0)) return most;
  let lo = 0;
  let hi = most * (1 - 1e-12);
  if (requiredGames(baseRate, hi, alpha, power) > games) return most;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (requiredGames(baseRate, mid, alpha, power) > games) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * Games per arm for a one-sided two-sample z test on mean placement score (equal spread `sd` in both arms, as
 * estimated from the baseline) to detect a gain of `effect` at level `alpha` with probability `power`:
 * 2 ((z_alpha + z_power) sd / effect)^2. Not rounded.
 */
export function requiredScoreGames(sd: number, effect: number, alpha: number, power: number): number {
  const z = normalQuantile(1 - alpha) + normalQuantile(power);
  return 2 * ((z * sd) / effect) ** 2;
}

/** Smallest gain in mean placement score that `games` per arm detect at `alpha` and `power`; at most 1. */
export function minDetectableScoreEffect(games: number, sd: number, alpha: number, power: number): number {
  if (!(games > 0)) return 1;
  const z = normalQuantile(1 - alpha) + normalQuantile(power);
  return Math.min(1, z * sd * Math.sqrt(2 / games));
}

const inOpen01 = (x: number): boolean => x > 0 && x < 1;

/** "5", "8.6": a share as percentage points, one decimal at most. */
const points = (x: number): string => {
  const s = (Math.round(x * 1000) / 10).toFixed(1);
  return s.endsWith(".0") ? s.slice(0, -2) : s;
};

/** 0.0512 -> "0.05": a placement score gain, two decimals. */
const scorePoints = (x: number): string => (Math.round(x * 100) / 100).toFixed(2);

/** 1408 -> "1,408". */
const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/**
 * Plans games per arm for the baseline and its variants within `gamesBudget` (games = pods; each pod holds
 * one deck under test and three opponents). Takes only what `minEffect` needs when the budget allows more;
 * with `played` (games each arm already has from earlier nights) it plans only the remainder, and none
 * once the sample is complete (then judge once, with `minGames` = requiredGamesPerArm).
 * Throws on impossible settings (repeated keys, rates outside 0..1, a negative budget); a budget that is
 * merely too small gives a `warning`, not an error.
 */
export function designExperiment(input: DesignInput): ExperimentDesign {
  const baseRate = input.baseRate ?? BASELINE_4P;
  const minEffect = input.minEffect ?? 0.05;
  const power = input.power ?? 0.8;
  const alpha = input.alpha ?? 0.05;
  const seats = input.seats ?? 4;
  const played = input.played ?? 0;
  const { baseline, variants, gamesBudget, scoreSd } = input;
  const minScoreEffect = input.minScoreEffect ?? 0.05;
  if (variants.length === 0) throw new Error("designExperiment: need at least one variant");
  const keys = new Set([baseline, ...variants]);
  if (keys.size !== variants.length + 1) {
    throw new Error("designExperiment: every deck key must be different (baseline and variants)");
  }
  if (!(Number.isFinite(gamesBudget) && gamesBudget >= 0)) {
    throw new Error(`designExperiment: gamesBudget must be a number >= 0, got ${gamesBudget}`);
  }
  if (!(Number.isInteger(played) && played >= 0)) {
    throw new Error(`designExperiment: played must be a whole number >= 0, got ${played}`);
  }
  if (!inOpen01(baseRate)) throw new Error(`designExperiment: baseRate must be in (0, 1), got ${baseRate}`);
  if (!(minEffect > 0 && baseRate + minEffect < 1)) {
    throw new Error(
      `designExperiment: minEffect must be > 0 with baseRate + minEffect < 1, got ${minEffect}`,
    );
  }
  if (!inOpen01(power)) throw new Error(`designExperiment: power must be in (0, 1), got ${power}`);
  if (!inOpen01(alpha)) throw new Error(`designExperiment: alpha must be in (0, 1), got ${alpha}`);
  if (!(Number.isInteger(seats) && seats > 0)) {
    throw new Error(`designExperiment: seats must be a whole number > 0, got ${seats}`);
  }
  if (scoreSd !== undefined && !(Number.isFinite(scoreSd) && scoreSd > 0 && scoreSd <= 1)) {
    throw new Error(`designExperiment: scoreSd must be in (0, 1], got ${scoreSd}`);
  }
  if (!(minScoreEffect > 0 && minScoreEffect <= 1)) {
    throw new Error(`designExperiment: minScoreEffect must be in (0, 1], got ${minScoreEffect}`);
  }

  const armCount = variants.length + 1;
  const withScore = scoreSd !== undefined;
  const alphaPerTest = alpha / (variants.length * (withScore ? 2 : 1));
  // A tiny slack keeps float noise (e.g. 988.0000000001) from adding a whole round of seats.
  const roundUp = (games: number): number => Math.ceil(games / seats - 1e-9) * seats;
  const winRequired = roundUp(requiredGames(baseRate, minEffect, alphaPerTest, power));
  const scoreRequired = withScore
    ? roundUp(requiredScoreGames(scoreSd, minScoreEffect, alphaPerTest, power))
    : 0;
  const requiredGamesPerArm = withScore ? Math.max(winRequired, scoreRequired) : winRequired;
  const cap = Math.floor(Math.floor(gamesBudget / armCount) / seats) * seats;
  const complete = played >= requiredGamesPerArm;
  const toPlay = Math.ceil(Math.max(0, requiredGamesPerArm - played) / seats) * seats;
  const gamesPerArm = Math.min(toPlay, cap);
  const total = played + gamesPerArm;
  const mde = minDetectableEffect(total, baseRate, alphaPerTest, power);
  const nightsNeeded = complete ? 0 : cap > 0 ? Math.ceil(toPlay / cap) : null;
  const arms: ExperimentArm[] = [
    { key: baseline, role: "baseline", games: gamesPerArm },
    ...variants.map((key): ExperimentArm => ({ key, role: "variant", games: gamesPerArm })),
  ];

  const design: ExperimentDesign = {
    arms,
    gamesPerArm,
    totalGames: gamesPerArm * armCount,
    requiredGamesPerArm,
    minDetectableEffect: mde,
    played,
    complete,
    nightsNeeded,
    alphaPerTest,
    baseRate,
    minEffect,
    power,
    alpha,
    seats,
  };
  const scoreMde = withScore ? minDetectableScoreEffect(total, scoreSd, alphaPerTest, power) : 0;
  if (withScore) {
    design.score = {
      sd: scoreSd,
      minEffect: minScoreEffect,
      requiredGamesPerArm: scoreRequired,
      minDetectableEffect: scoreMde,
    };
  }
  if (total < requiredGamesPerArm) {
    const need = `A gain of ${points(minEffect)} points needs ${thousands(requiredGamesPerArm)} games per deck (${thousands(requiredGamesPerArm * armCount)} in all).`;
    const seen = withScore
      ? `a gain of ${points(mde)} points (${scorePoints(scoreMde)} in placement score)`
      : `a gain of ${points(mde)} points`;
    design.warning =
      cap === 0
        ? `This budget is too small: ${armCount} decks need at least ${thousands(armCount * seats)} games for one game in each seat. ${need}`
        : `This budget gives ${thousands(gamesPerArm)} games per deck${played > 0 ? ` (${thousands(total)} with earlier nights)` : ""}, enough to detect ${seen}, not ${points(minEffect)} points. ${need} Run it on ${nightsNeeded} ${played > 0 ? "more " : ""}nights; the counts add up.`;
  }
  return design;
}
