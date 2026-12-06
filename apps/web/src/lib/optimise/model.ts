/**
 * Pure helpers for the optimiser page (F12): the experiment design for a baseline and its variants, and the
 * view of the results that Forge published for them. All maths is core's (`designExperiment`, `judge`); this
 * file only wires the page's data into it and shapes the numbers for display.
 *
 * Keys: every deck is named by the `deckKey` the request carried for it (`buildOptimiseRequest().keys`).
 * Results are looked up by those keys and never recomputed from saved picks.
 */
import {
  type ArmCounts,
  deckKey,
  designExperiment,
  type ExperimentDesign,
  judge,
  PREFILTER_CANDIDATES,
  PREFILTER_SEED,
  type PrefilterCandidate,
  type ScoredVariant,
  type ScoreSummary,
  scoreSd,
  type VariantJudgement,
  type Verdict,
  type WinRate,
} from "@edh-lab/core";
// Type-only: scripts/gate/optimise-gate.mjs loads this file in Node, where the $lib alias does not resolve.
import type { BuiltOptimiseRequest } from "$lib/forge/request";
import type { OptimiseCounts, OptimiseRun, OptimiseTotals } from "$lib/forge/results";

/** Games one nightly run can play (see forge-nightly.yml); optimise requests count against the same budget. */
export const NIGHT_GAMES = 2192;
/** Seats per planned block: 4 rotations x 2 games per pod. `games = design.totalGames` loses nothing to rounding. */
export const SEATS_PER_BLOCK = 8;
export const MAX_VARIANTS = 4;
export const DEFAULT_VARIANTS = 2;
export const MIN_EFFECT = 0.05;
/**
 * Placed baseline games before the design trusts its spread of placement scores (T-121b) and plans the score
 * test too; with fewer, the plan is the win-rate plan alone.
 */
export const MIN_SCORE_GAMES = 100;

export interface ArmRef {
  key: string;
  label: string;
}

/** Games each arm already has in the totals; the smallest arm sets how much is left to play. */
export function playedOf(keys: readonly string[], totals: OptimiseTotals | null): number {
  if (!totals || keys.length === 0) return 0;
  const by = new Map(totals.counts.map((c) => [c.key, c.games]));
  return Math.min(...keys.map((k) => by.get(k) ?? 0));
}

/**
 * Spread of the baseline's placement score in the totals (T-121b), once it has `MIN_SCORE_GAMES` placed games
 * with some spread; otherwise undefined.
 */
export function baselineScoreSd(key: string, totals: OptimiseTotals | null): number | undefined {
  const c = totals?.counts.find((x) => x.key === key);
  if (!c || (c.placeGames ?? 0) < MIN_SCORE_GAMES) return undefined;
  const sd = scoreSd(c);
  return sd !== null && sd > 0 ? sd : undefined;
}

/**
 * The experiment for the baseline (first key) and its variants, within one night's games. `played` is the
 * smallest arm total in the totals, so a second night plans only the remainder. When the baseline has enough
 * placed games, the design also plans the placement-score test from their spread (core `scoreSd`). Null with
 * no variant.
 */
export function designFor(keys: readonly string[], totals: OptimiseTotals | null): ExperimentDesign | null {
  const [baseline, ...variants] = keys;
  if (baseline === undefined || variants.length === 0) return null;
  const sd = baselineScoreSd(baseline, totals);
  return designExperiment({
    baseline,
    variants,
    gamesBudget: NIGHT_GAMES,
    minEffect: MIN_EFFECT,
    seats: SEATS_PER_BLOCK,
    played: playedOf(keys, totals),
    ...(sd !== undefined ? { scoreSd: sd } : {}),
  });
}

/**
 * Name of one experiment, as the runner writes it into `optimise-<date>-<experiment>.json.gz`: core `deckKey`
 * over the baseline key (as the commander) and the variant keys (as cards); the same for any variant order.
 */
export function experimentId(baseline: string, variants: readonly string[]): string {
  return deckKey({ commanders: [{ oid: baseline }], cards: variants.map((k) => ({ oid: k, qty: 1 })) });
}

/** The runs of one experiment among the totals' `<date>/<experiment>` entries. */
export function runsOf(totals: OptimiseTotals, experiment: string): string[] {
  return totals.nights.filter((n) => n.endsWith(`/${experiment}`));
}

export interface ArmView {
  key: string;
  label: string;
  games: number;
  wins: number;
  nights: number;
  /** Win rate with its 95% interval. */
  winRate: WinRate;
  /** Mean placement score (1st 1, 2nd 0.5, 3rd 0.2, 4th 0), when the arm has placements (T-121b). */
  score: ScoreSummary | null;
  /** Games stopped by a clock; they count as games nobody won. */
  timeouts: number;
  opponents: { id: string; games: number; wins: number }[];
}

export type VariantState = "collecting" | Verdict;

export interface VariantView extends ArmView {
  judgement: VariantJudgement;
  state: VariantState;
  /** Games of the smaller of the two arms, against `required` per arm. */
  collected: number;
}

export interface ResultsView {
  baseline: ArmView;
  variants: VariantView[];
  /** Games per arm every verdict waits for. */
  required: number;
  /** Runs counted in the totals for this experiment, and how many of their night files could be read. */
  runs: { counted: number; read: number };
  /** Opponent groups planned and played in full, over the runs read. */
  groups: { planned: number; complete: number };
  /** True when no arm has a game yet. */
  empty: boolean;
}

const zero = (key: string): OptimiseCounts => ({ key, games: 0, wins: 0, nights: 0, opponents: {} });

function armView(
  ref: ArmRef,
  c: OptimiseCounts,
  winRate: WinRate,
  score: ScoreSummary | undefined,
  totals: OptimiseTotals,
  runs: readonly OptimiseRun[],
): ArmView {
  // The totals hold every run's timeouts per key; a night file only fills in when the totals lack the key.
  const fromRuns = runs.reduce((n, r) => n + (r.timeouts[ref.key] ?? 0), 0);
  return {
    key: ref.key,
    label: ref.label,
    games: c.games,
    wins: c.wins,
    nights: c.nights,
    winRate,
    score: score ?? null,
    timeouts: totals.timeouts[ref.key] ?? fromRuns,
    opponents: Object.entries(c.opponents)
      .map(([id, r]) => ({ id, games: r.games, wins: r.wins }))
      .sort((a, b) => b.games - a.games || (a.id < b.id ? -1 : 1)),
  };
}

/**
 * The published counts for the arms, judged against the baseline. `required` is the design's
 * `requiredGamesPerArm`: until the baseline and a variant both have that many games the variant is
 * "collecting" and gets no verdict. `runs` are the night files of this experiment that could be read.
 */
export function viewResults(
  baseline: ArmRef,
  variants: readonly ArmRef[],
  totals: OptimiseTotals,
  runs: readonly OptimiseRun[],
  required: number,
): ResultsView {
  const by = new Map(totals.counts.map((c) => [c.key, c]));
  const get = (k: string): OptimiseCounts => by.get(k) ?? zero(k);
  const counts = (k: string): ArmCounts => {
    const c = get(k);
    const places =
      c.placeGames !== undefined
        ? { placeGames: c.placeGames, placeSum: c.placeSum ?? 0, placeSumSq: c.placeSumSq ?? 0 }
        : {};
    return { key: c.key, games: c.games, wins: c.wins, nights: Math.max(1, c.nights), ...places };
  };
  const j = judge({
    baseline: counts(baseline.key),
    variants: variants.map((v) => counts(v.key)),
    minGames: required,
  });
  const experiment = experimentId(
    baseline.key,
    variants.map((v) => v.key),
  );
  const counted = runsOf(totals, experiment);
  const mine = runs.filter((r) => r.experiment === experiment);
  const base = get(baseline.key);
  return {
    baseline: armView(baseline, base, j.baseline.winRate, j.baseline.score, totals, mine),
    variants: variants.map((ref, i): VariantView => {
      const judgement = j.variants[i] as VariantJudgement;
      const c = get(ref.key);
      return {
        ...armView(ref, c, judgement.winRate, judgement.score, totals, mine),
        judgement,
        state: judgement.complete ? judgement.verdict : "collecting",
        collected: Math.min(base.games, c.games),
      };
    }),
    required,
    runs: { counted: counted.length, read: mine.length },
    groups: {
      planned: mine.reduce((n, r) => n + r.groups.planned, 0),
      complete: mine.reduce((n, r) => n + r.groups.complete, 0),
    },
    empty: [baseline, ...variants].every((a) => get(a.key).games === 0),
  };
}

const trim = (s: string): string => (s.endsWith(".0") ? s.slice(0, -2) : s);

/** 0.0624 -> "6.2%". */
export const pct = (x: number): string => `${trim((x * 100).toFixed(1))}%`;

/** A difference in win rate as points: 0.0624 -> "+6.2 points", -0.03 -> "-3 points". */
export function points(x: number): string {
  const v = Math.round(x * 1000) / 10;
  const text = trim(Math.abs(v).toFixed(1));
  const sign = v > 0 ? "+" : v < 0 ? "-" : "";
  return `${sign}${text} ${text === "1" ? "point" : "points"}`;
}

/** A mean placement score: 0.4249 -> "0.42". */
export const score = (x: number): string => (Math.round(x * 100) / 100).toFixed(2);

/** A difference in placement score: 0.065 -> "+0.07", -0.03 -> "-0.03", 0.001 -> "0.00". */
export function scoreDiff(x: number): string {
  const v = Math.round(x * 100) / 100;
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(2)}`;
}

/** How places score (core PLACEMENT_SCORES), for the page. */
export const SCORE_SCALE = "1st 1, 2nd 0.5, 3rd 0.2, 4th 0";

/** Family-wise level the page judges at (core `judge`'s default). */
const ALPHA = 0.05;

export interface ScoreLine {
  /** Variant mean score, "0.49". */
  mean: string;
  /** Baseline mean score, "0.43". */
  base: string;
  /** Signed difference, "+0.07". */
  diff: string;
}

/**
 * The placement-score figures next to a variant's win rate (T-121b), or null when the published counts have
 * no placements. The page writes "Placement score 0.49 against 0.43, a difference of +0.07".
 */
export function scoreLine(v: VariantView, baseline: ArmView): ScoreLine | null {
  const s = v.judgement.score;
  if (!s || !baseline.score) return null;
  return { mean: score(s.mean), base: score(baseline.score.mean), diff: scoreDiff(s.diff) };
}

/**
 * Which test carries a "better" or "worse" verdict: the win test when it passes on its own (Holm-adjusted p
 * under 0.05 and its interval clear of 0), otherwise the placement-score test. Null without a verdict.
 */
export function decidedBy(v: VariantView): "win" | "score" | null {
  const j = v.judgement;
  if (v.state === "better") return j.adjustedP < ALPHA && j.diffInterval.lo > 0 ? "win" : "score";
  if (v.state === "worse") return j.adjustedPWorse < ALPHA && j.diffInterval.hi < 0 ? "win" : "score";
  return null;
}

/**
 * The range sentence under a verdict: the win-rate interval, or, when the placement score decided the verdict,
 * its interval, so a "Better" never sits next to a win range that includes 0 without saying why.
 */
export function rangeText(v: VariantView): string {
  const s = v.judgement.score;
  if (decidedBy(v) === "score" && s) {
    return `Proven on placement score: range ${scoreDiff(s.diffInterval.lo)} to ${scoreDiff(s.diffInterval.hi)}. Win rate range ${points(v.judgement.diffInterval.lo)} to ${points(v.judgement.diffInterval.hi)}.`;
  }
  return `Range ${points(v.judgement.diffInterval.lo)} to ${points(v.judgement.diffInterval.hi)}.`;
}

/**
 * The Holm-adjusted p-value behind a variant's verdict: for "worse" the smaller of its two "worse" tests,
 * otherwise the smaller of its two "better" tests (the win test alone when there are no placements).
 */
export function verdictP(v: VariantView): number {
  const j = v.judgement;
  return v.state === "worse"
    ? Math.min(j.adjustedPWorse, j.score?.adjustedPWorse ?? 1)
    : Math.min(j.adjustedP, j.score?.adjustedP ?? 1);
}

/** A p-value for reading: "0.012", or "under 0.001". */
export const pValue = (p: number): string => (p < 0.001 ? "under 0.001" : p.toFixed(3));

export const plural = (n: number, one: string, many = `${one}s`): string => (n === 1 ? one : many);

// --- goldfish pre-filter (T-121a) ---------------------------------------------------------------------

/** Shared with scripts/gate/optimise-request.mjs: both live in core (prefilter.ts). */
export { PREFILTER_CANDIDATES, PREFILTER_SEED };
/** Goldfish games per step between paints; a step takes a few tens of milliseconds. */
export const PREFILTER_STEP = 200;

/** The best `n` scored variants (ranked, not dropped), best first. */
export function keptVariants<V extends PrefilterCandidate>(
  scored: readonly ScoredVariant<V>[],
  n: number,
): ScoredVariant<V>[] {
  return scored
    .filter((s) => s.rank !== null)
    .sort((a, b) => (a.rank as number) - (b.rank as number))
    .slice(0, Math.max(0, Math.floor(n)));
}

/** Two decimals, three below 0.1 so small deltas and their ranges do not all read "0.01". */
const num = (x: number): string => Math.abs(x).toFixed(Math.abs(x) < 0.1 ? 3 : 2);

const turns = (x: number): string => {
  const t = num(x);
  return `${t} ${t === "1.00" ? "turn" : "turns"}`;
};

/**
 * The goldfish delta as plain words (shown after the label "Goldfish estimate, not a result"). Lower scores
 * are better, so a negative delta is "faster". Only an interval clear of zero gets a direction.
 */
export function goldfishHint(s: Pick<ScoredVariant, "delta" | "interval" | "dropped">): string {
  if (s.delta === null || s.interval === null)
    return `Not played in the goldfish: ${s.dropped ?? "no score"}.`;
  const { lo, hi } = s.interval;
  if (hi < 0) return `${turns(s.delta)} faster than your deck (${num(hi)} to ${num(lo)}).`;
  if (lo > 0) return `${turns(s.delta)} slower than your deck (${num(lo)} to ${num(hi)}).`;
  return "About as fast as your deck.";
}

const r4 = (x: number): number => Math.round(x * 10_000) / 10_000;

/** What a request deck's `meta.goldfish` holds (the runner ignores `meta`). */
export interface GoldfishMeta {
  role: "baseline" | "variant";
  note: "goldfish estimate, not a result";
  games: number;
  seed: number;
  /** Candidates the filter scored, the dropped ones included. */
  candidates: number;
  /** Variants only: rank among the candidates, and the paired objective difference (variant − baseline). */
  rank?: number;
  delta?: number;
  lo?: number;
  hi?: number;
  se?: number;
}

/** `meta.goldfish` for the baseline (first) and each kept variant, in request order. */
export function goldfishMetas(
  kept: readonly ScoredVariant[],
  candidates: number,
  seed = PREFILTER_SEED,
): GoldfishMeta[] {
  const common = { note: "goldfish estimate, not a result" as const, seed, candidates };
  const games = kept[0]?.games ?? 0;
  return [
    { role: "baseline", ...common, games },
    ...kept.map(
      (s): GoldfishMeta => ({
        role: "variant",
        ...common,
        games: s.games,
        ...(s.rank !== null ? { rank: s.rank } : {}),
        ...(s.interval
          ? {
              delta: r4(s.interval.mean),
              lo: r4(s.interval.lo),
              hi: r4(s.interval.hi),
              se: r4(s.interval.se),
            }
          : {}),
      }),
    ),
  ];
}

/**
 * The request with `meta: { goldfish }` on each deck (by position; null leaves a deck as it is), so a later
 * task can line up goldfish deltas with Forge's. Keys are untouched (`deckKey` reads only the list). The
 * size checks are redone on the new JSON against `maxChars` (pass `REQUEST_MAX_CHARS` from forge/request).
 */
export function withGoldfishMeta(
  built: BuiltOptimiseRequest,
  metas: readonly (GoldfishMeta | null)[],
  maxChars: number,
): BuiltOptimiseRequest {
  if (metas.every((m) => m === null)) return built;
  const request = JSON.parse(built.json) as { gauntlet: { decks: Record<string, unknown>[] } };
  request.gauntlet.decks.forEach((d, i) => {
    const m = metas[i];
    if (m) d.meta = { ...(d.meta as Record<string, unknown> | undefined), goldfish: m };
  });
  const json = JSON.stringify(request);
  const over = json.length > maxChars;
  return {
    ...built,
    json,
    byteLength: new TextEncoder().encode(json).length,
    tooLong: built.tooLong || over,
    message:
      built.message ??
      (over
        ? `The request is ${json.length.toLocaleString("en")} characters; the limit is ${maxChars.toLocaleString("en")}. Test fewer variants.`
        : null),
  };
}
