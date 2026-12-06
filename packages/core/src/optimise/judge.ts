/**
 * Judging an optimiser experiment: each variant's win rate against the baseline's with a pooled one-sided
 * two-proportion z test, Holm-corrected across variants. When both arms carry placements (T-121b) a second
 * test compares the mean placement score (PLACEMENT_SCORES) with a one-sided Welch z test; every win test and
 * every score test then form one Holm family, and a variant is better when either of its tests passes at its
 * Holm level (and neither "worse" test does). Holm holds the family-wise error at alpha for any dependence
 * between the tests, so adding the score test costs the win test a little power but never inflates false
 * positives. Counts without placements (files before T-121b) are judged on wins alone, exactly as before. "better" needs the Holm-adjusted p below alpha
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
import type {
  ArmCounts,
  JudgeInput,
  Judgement,
  ScoreJudgement,
  ScoreSummary,
  VariantJudgement,
} from "./types.ts";

/**
 * Score of each finishing place in a 4-player pod (T-121b): 1st (the winner) 1, 2nd 0.5, 3rd 0.2, 4th 0. A
 * win still dominates, but outlasting two players is worth something, so each game carries more than one bit.
 */
export const PLACEMENT_SCORES: readonly number[] = Object.freeze([1, 0.5, 0.2, 0]);

/** The score of finishing `place` (1-based); 0 below 4th. Throws on a place that is not a whole number >= 1. */
export function placementScore(place: number): number {
  if (!(Number.isInteger(place) && place >= 1)) {
    throw new Error(`placementScore: place must be a whole number >= 1, got ${place}`);
  }
  return PLACEMENT_SCORES[place - 1] ?? 0;
}

/** Float slack for sums of scores (0.5 and 0.2 are not exact in binary). */
const EPS = 1e-9;

function assertScoreCounts(fn: string, c: ArmCounts): void {
  const { placeGames: n, placeSum: s, placeSumSq: q } = c;
  if (n === undefined && s === undefined && q === undefined) return;
  const ok =
    n !== undefined &&
    s !== undefined &&
    q !== undefined &&
    Number.isInteger(n) &&
    n >= 0 &&
    n <= c.games &&
    Number.isFinite(s) &&
    Number.isFinite(q) &&
    s >= -EPS &&
    s <= n + EPS &&
    q >= -EPS &&
    // Scores lie in [0, 1], so each square is at most the score, and (sum)^2 <= n * sum of squares.
    q <= s + EPS &&
    s * s <= n * q + EPS * Math.max(1, n);
  if (!ok) {
    throw new Error(
      `${fn}: placement sums of ${c.key} are impossible (placeGames ${n}, placeSum ${s}, placeSumSq ${q}, games ${c.games})`,
    );
  }
}

/**
 * Mean and sample standard deviation of one arm's placement score, or null when it has no placements (older
 * files). Throws on impossible sums.
 */
export function scoreSummary(c: ArmCounts): ScoreSummary | null {
  assertScoreCounts("scoreSummary", c);
  const n = c.placeGames ?? 0;
  if (n === 0) return null;
  const sum = c.placeSum ?? 0;
  const sq = c.placeSumSq ?? 0;
  const variance = n > 1 ? Math.max(0, (sq - (sum * sum) / n) / (n - 1)) : 0;
  return { games: n, mean: sum / n, sd: Math.sqrt(variance) };
}

/** Standard deviation of one game's placement score for `c` (design input `scoreSd`), or null without placements. */
export const scoreSd = (c: ArmCounts): number | null => scoreSummary(c)?.sd ?? null;

export interface WelchTest extends ZTest {
  /** Standard error of the difference in means; 0 when either arm has fewer than 2 games or no spread. */
  se: number;
}

/** One-sided Welch z test of the variant's mean score against the baseline's (unpaired, unequal variances). */
export function welchZ(baseline: ScoreSummary, variant: ScoreSummary): WelchTest {
  const flat = { z: 0, pBetter: 0.5, pWorse: 0.5, se: 0 };
  if (baseline.games < 2 || variant.games < 2) return flat;
  const se = Math.sqrt(baseline.sd ** 2 / baseline.games + variant.sd ** 2 / variant.games);
  if (!(se > 0)) return flat;
  const z = (variant.mean - baseline.mean) / se;
  return { z, pBetter: normalUpper(z), pWorse: normalUpper(-z), se };
}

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
  const baseScore = scoreSummary(baseline);
  const scores = variants.map((v) => {
    const s = scoreSummary(v);
    return baseScore && s ? { summary: s, test: welchZ(baseScore, s) } : null;
  });
  // One Holm family: every variant's win test, then the score test of each variant that has one.
  const scoreSlot: (number | null)[] = [];
  let next = variants.length;
  for (const s of scores) scoreSlot.push(s ? next++ : null);
  const family = (side: "pBetter" | "pWorse"): number[] =>
    holm([...tests.map((t) => t[side]), ...scores.flatMap((s) => (s ? [s.test[side]] : []))]);
  const adjusted = family("pBetter");
  const adjustedWorse = family("pWorse");
  return {
    alpha,
    minGames,
    baseline: {
      key: baseline.key,
      games: baseline.games,
      wins: baseline.wins,
      nights: baseline.nights ?? 1,
      winRate: base,
      ...(baseScore ? { score: baseScore } : {}),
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
      const s = scores[i];
      const slot = scoreSlot[i];
      let score: ScoreJudgement | undefined;
      if (s && baseScore && slot != null) {
        const sDiff = s.summary.mean - baseScore.mean;
        score = {
          ...s.summary,
          diff: sDiff,
          diffInterval: { lo: sDiff - zOne * s.test.se, hi: sDiff + zOne * s.test.se },
          z: s.test.z,
          p: s.test.pBetter,
          adjustedP: adjusted[slot] as number,
          adjustedPWorse: adjustedWorse[slot] as number,
        };
      }
      // The interval must agree too: z test and Newcombe interval differ slightly at tiny or extreme
      // counts, and requiring both keeps the verdict and the interval from contradicting each other.
      const better =
        (adjustedP < alpha && lo > 0) ||
        (score !== undefined && score.adjustedP < alpha && score.diffInterval.lo > 0);
      const worse =
        (adjustedPWorse < alpha && hi < 0) ||
        (score !== undefined && score.adjustedPWorse < alpha && score.diffInterval.hi < 0);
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
        ...(score ? { score } : {}),
        complete,
        // Win and score pointing opposite ways (one better, one worse) stays inconclusive.
        verdict: !complete
          ? "inconclusive"
          : better && !worse
            ? "better"
            : worse && !better
              ? "worse"
              : "inconclusive",
      };
    }),
  };
}

/** Rounds float noise off summed scores (sums of 0.5 and 0.2 are not exact in binary). */
const tidy = (x: number): number => Math.round(x * 1e9) / 1e9;

/**
 * Sums counts by deck key over nights (or over earlier totals plus a new night): games, wins, nights (a
 * record without `nights` counts as one), placement sums (kept when any night had them; a night without
 * them adds no placed games) and per-opponent records. Sorted by key; inputs are not changed.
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
      assertScoreCounts("accumulate", c);
      const t = totals.get(c.key) ?? { key: c.key, games: 0, wins: 0, nights: 0 };
      t.games += c.games;
      t.wins += c.wins;
      t.nights = (t.nights ?? 0) + (c.nights ?? 1);
      if (c.placeGames !== undefined) {
        t.placeGames = (t.placeGames ?? 0) + c.placeGames;
        t.placeSum = tidy((t.placeSum ?? 0) + (c.placeSum ?? 0));
        t.placeSumSq = tidy((t.placeSumSq ?? 0) + (c.placeSumSq ?? 0));
      }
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
