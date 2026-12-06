/**
 * Judging an optimiser experiment: each variant's win rate against the baseline's with a pooled one-sided
 * two-proportion z test, Holm-corrected across variants. "better" needs the Holm-adjusted p below alpha
 * (default 0.05); "worse" is the mirror test, Holm-corrected on its own. Counts from several nights for the
 * same deck key add up with `accumulate`.
 */

import { winRate } from "../gauntlet/stats.ts";
import type { SeatRecord } from "../gauntlet/types.ts";
import { normalUpper } from "./design.ts";
import type { ArmCounts, JudgeInput, Judgement, VariantJudgement } from "./types.ts";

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
 * Per variant: win rate (Wilson 95%), difference to the baseline with a Newcombe hybrid interval, one-sided
 * z test p, Holm-adjusted p, and a verdict. Throws on impossible counts or a repeated deck key.
 */
export function judge(input: JudgeInput): Judgement {
  const alpha = input.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 1)) throw new Error(`judge: alpha must be in (0, 1), got ${alpha}`);
  const { baseline, variants } = input;
  const keys = new Set([baseline.key, ...variants.map((v) => v.key)]);
  if (keys.size !== variants.length + 1) throw new Error("judge: every deck key must be different");
  assertCounts("judge", baseline.wins, baseline.games);
  const base = winRate(baseline.wins, baseline.games);
  const tests = variants.map((v) => twoProportionZ(baseline, v));
  const adjusted = holm(tests.map((t) => t.pBetter));
  const adjustedWorse = holm(tests.map((t) => t.pWorse));
  return {
    alpha,
    baseline: {
      key: baseline.key,
      games: baseline.games,
      wins: baseline.wins,
      nights: baseline.nights ?? 1,
      winRate: base,
    },
    variants: variants.map((v, i): VariantJudgement => {
      const rate = winRate(v.wins, v.games);
      const t = tests[i] as ZTest;
      const adjustedP = adjusted[i] as number;
      const adjustedPWorse = adjustedWorse[i] as number;
      const diff = rate.p - base.p;
      return {
        key: v.key,
        games: v.games,
        wins: v.wins,
        nights: v.nights ?? 1,
        winRate: rate,
        diff,
        diffInterval: {
          lo: diff - Math.hypot(rate.p - rate.lo, base.hi - base.p),
          hi: diff + Math.hypot(rate.hi - rate.p, base.p - base.lo),
        },
        z: t.z,
        p: t.pBetter,
        adjustedP,
        adjustedPWorse,
        verdict: adjustedP < alpha ? "better" : adjustedPWorse < alpha ? "worse" : "inconclusive",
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
  const totals = new Map<string, ArmCounts>();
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
        const opp: Record<string, SeatRecord> = t.opponents ?? {};
        for (const [o, r] of Object.entries(c.opponents)) {
          assertCounts("accumulate", r.wins, r.games);
          const prev = opp[o] ?? { games: 0, wins: 0 };
          opp[o] = { games: prev.games + r.games, wins: prev.wins + r.wins };
        }
        t.opponents = opp;
      }
      totals.set(c.key, t);
    }
  });
  return [...totals.values()]
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((t) =>
      t.opponents
        ? {
            ...t,
            opponents: Object.fromEntries(
              Object.keys(t.opponents)
                .sort()
                .map((k) => [k, (t.opponents as Record<string, SeatRecord>)[k] as SeatRecord]),
            ),
          }
        : t,
    );
}
