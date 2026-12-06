/**
 * Judging an optimiser experiment: each variant's win rate against the baseline's with a pooled one-sided
 * two-proportion z test, Holm-corrected across variants. "better" needs the Holm-adjusted p below alpha
 * (default 0.05) and the difference interval's lower end above 0; "worse" is the mirror test, Holm-corrected
 * on its own, with the upper end below 0. Better and worse are separate Holm families, so across both
 * directions the chance of any false verdict can approach 2 * alpha.
 *
 * A verdict needs the planned sample: until baseline and variant both have `minGames` games (the design's
 * requiredGamesPerArm) it stays inconclusive, because judging after every night would give the test many
 * looks and inflate false positives. The design plans no more games once the sample is reached, so the
 * complete verdict is a single look; adding games after that and judging again would inflate it anew.
 * Counts from several nights for the same deck key add up with `accumulate`.
 */

import { winRate } from "../gauntlet/stats.ts";
import type { SeatRecord } from "../gauntlet/types.ts";
import { normalQuantile, normalUpper } from "./design.ts";
import type { ArmCounts, JudgeInput, Judgement, VariantJudgement } from "./types.ts";

/** Games per arm below which `judge` gives no verdict when `minGames` is not given. */
export const MIN_JUDGE_GAMES = 30;

function assertCounts(fn: string, wins: number, games: number): void {
  if (!Number.isInteger(wins) || !Number.isInteger(games) || wins < 0 || wins > games) {
    throw new Error(`${fn}: need whole numbers 0 <= wins <= games, got ${wins} of ${games}`);
  }
}

/**
 * Holm step-down adjusted p-values, in input order: the i-th smallest p times (m - i), made monotone and
 * capped at 1 (as R's p.adjust(p, "holm")).
 */
export function holm(ps: readonly number[]): number[] {
  for (const p of ps) {
    if (!(p >= 0 && p <= 1)) throw new Error(`holm: p-values must be in [0, 1], got ${p}`);
  }
  const m = ps.length;
  const order = ps.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p || a.i - b.i);
  const out = new Array<number>(m).fill(1);
  let running = 0;
  order.forEach(({ p, i }, rank) => {
    running = Math.max(running, Math.min(1, (m - rank) * p));
    out[i] = running;
  });
  return out;
}

export interface ZTest {
  /** Pooled z statistic; positive when the variant wins more. 0 when either arm has no games or no spread. */
  z: number;
  /** One-sided p for "variant better than baseline". */
  pBetter: number;
  /** One-sided p for "variant worse than baseline". */
  pWorse: number;
}

/** Pooled two-proportion z test of `variant` against `baseline`, both one-sided p-values. */
export function twoProportionZ(baseline: SeatRecord, variant: SeatRecord): ZTest {
  assertCounts("twoProportionZ", baseline.wins, baseline.games);
  assertCounts("twoProportionZ", variant.wins, variant.games);
  const n1 = baseline.games;
  const n2 = variant.games;
  if (n1 === 0 || n2 === 0) return { z: 0, pBetter: 0.5, pWorse: 0.5 };
  const pooled = (baseline.wins + variant.wins) / (n1 + n2);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  if (!(se > 0)) return { z: 0, pBetter: 0.5, pWorse: 0.5 };
  const z = (variant.wins / n2 - baseline.wins / n1) / se;
  return { z, pBetter: normalUpper(z), pWorse: normalUpper(-z) };
}

/**
 * Per variant: win rate (Wilson 95%), difference to the baseline with a Newcombe hybrid interval at the
 * one-sided level of the test, one-sided z test p, Holm-adjusted p (over every variant, complete or not),
 * whether both arms reached `minGames`, and a verdict. Throws on impossible counts, a repeated deck key
 * or a bad alpha / minGames.
 */
export function judge(input: JudgeInput): Judgement {
  const alpha = input.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 1)) throw new Error(`judge: alpha must be in (0, 1), got ${alpha}`);
  const minGames = input.minGames ?? MIN_JUDGE_GAMES;
  if (!(Number.isFinite(minGames) && minGames >= 0)) {
    throw new Error(`judge: minGames must be a number >= 0, got ${minGames}`);
  }
  const zOne = normalQuantile(1 - alpha);
  const { baseline, variants } = input;
  const keys = new Set([baseline.key, ...variants.map((v) => v.key)]);
  if (keys.size !== variants.length + 1) throw new Error("judge: every deck key must be different");
  assertCounts("judge", baseline.wins, baseline.games);
  const base = winRate(baseline.wins, baseline.games);
  const baseOne = winRate(baseline.wins, baseline.games, zOne);
  const tests = variants.map((v) => twoProportionZ(baseline, v));
  const adjusted = holm(tests.map((t) => t.pBetter));
  const adjustedWorse = holm(tests.map((t) => t.pWorse));
  return {
    alpha,
    minGames,
    baseline: {
      key: baseline.key,
      games: baseline.games,
      wins: baseline.wins,
      nights: baseline.nights ?? 1,
      winRate: base,
    },
    variants: variants.map((v, i): VariantJudgement => {
      const rate = winRate(v.wins, v.games);
      const one = winRate(v.wins, v.games, zOne);
      const complete = baseline.games >= minGames && v.games >= minGames;
      const t = tests[i] as ZTest;
      const adjustedP = adjusted[i] as number;
      const adjustedPWorse = adjustedWorse[i] as number;
      const diff = rate.p - base.p;
      const lo = diff - Math.hypot(one.p - one.lo, baseOne.hi - baseOne.p);
      const hi = diff + Math.hypot(one.hi - one.p, baseOne.p - baseOne.lo);
      return {
        key: v.key,
        games: v.games,
        wins: v.wins,
        nights: v.nights ?? 1,
        winRate: rate,
        diff,
        diffInterval: { lo, hi },
        z: t.z,
        p: t.pBetter,
        adjustedP,
        adjustedPWorse,
        complete,
        // The interval must agree too: z test and Newcombe interval differ slightly at tiny or extreme
        // counts, and requiring both keeps the verdict and the interval from contradicting each other.
        verdict: !complete
          ? "inconclusive"
          : adjustedP < alpha && lo > 0
            ? "better"
            : adjustedPWorse < alpha && hi < 0
              ? "worse"
              : "inconclusive",
      };
    }),
  };
}

/**
 * Sums counts by deck key over nights (or over earlier totals plus a new night): games, wins, nights (a
 * record without `nights` counts as one) and per-opponent records. Sorted by key; inputs are not changed.
 * Throws on impossible counts or a key listed twice in one night (counting games twice would overstate
 * certainty).
 */
export function accumulate(nights: readonly (readonly ArmCounts[])[]): ArmCounts[] {
  // Opponent ids are data: a Map keeps a key such as "__proto__" an ordinary entry.
  const totals = new Map<string, ArmCounts>();
  const opponents = new Map<string, Map<string, SeatRecord>>();
  nights.forEach((night, n) => {
    const seen = new Set<string>();
    for (const c of night) {
      if (seen.has(c.key)) throw new Error(`accumulate: deck ${c.key} appears twice in night ${n}`);
      seen.add(c.key);
      assertCounts("accumulate", c.wins, c.games);
      const t = totals.get(c.key) ?? { key: c.key, games: 0, wins: 0, nights: 0 };
      t.games += c.games;
      t.wins += c.wins;
      t.nights = (t.nights ?? 0) + (c.nights ?? 1);
      if (c.opponents) {
        const opp = opponents.get(c.key) ?? new Map<string, SeatRecord>();
        for (const [o, r] of Object.entries(c.opponents)) {
          assertCounts("accumulate", r.wins, r.games);
          const prev = opp.get(o) ?? { games: 0, wins: 0 };
          opp.set(o, { games: prev.games + r.games, wins: prev.wins + r.wins });
        }
        opponents.set(c.key, opp);
      }
      totals.set(c.key, t);
    }
  });
  return [...totals.values()]
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((t) => {
      const opp = opponents.get(t.key);
      if (!opp) return t;
      // Object.fromEntries defines own properties, so "__proto__" stays data here too.
      const sorted = [...opp].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      return { ...t, opponents: Object.fromEntries(sorted) };
    });
}
