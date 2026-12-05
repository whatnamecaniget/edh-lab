/**
 * Win rates from Forge pod results, kept honest for 4-player games: the fair share is 25%, a pod with no
 * winner (draw or timeout) counts as a game without a win for every seat, intervals are Wilson (they behave
 * at 0 and 100%), and the comparison with the baseline is an exact binomial test (no normal approximation).
 */
import type {
  BaselineComparison,
  DeckStats,
  HeadToHeadRecord,
  PodResult,
  SeatBias,
  SeatRecord,
  WinRate,
} from "./types.ts";

/** Fair share of wins in a 4-player pod. */
export const BASELINE_4P = 0.25;

function assertCounts(fn: string, wins: number, games: number): void {
  if (!Number.isInteger(wins) || !Number.isInteger(games) || wins < 0 || wins > games) {
    throw new Error(`${fn}: need whole numbers 0 <= wins <= games, got ${wins} of ${games}`);
  }
}

/** Observed win share with its Wilson score interval (z = 1.96 gives 95%). No games: p 0, interval 0-1. */
export function winRate(wins: number, games: number, z = 1.96): WinRate {
  assertCounts("winRate", wins, games);
  if (games === 0) return { p: 0, lo: 0, hi: 1 };
  const p = wins / games;
  const z2 = z * z;
  const denom = 1 + z2 / games;
  const centre = (p + z2 / (2 * games)) / denom;
  const half = (z / denom) * Math.sqrt((p * (1 - p)) / games + z2 / (4 * games * games));
  return {
    p,
    lo: wins === 0 ? 0 : Math.max(0, centre - half),
    hi: wins === games ? 1 : Math.min(1, centre + half),
  };
}

/** ln(k!) for k = 0..n. */
function logFactorials(n: number): Float64Array {
  const out = new Float64Array(n + 1);
  for (let k = 2; k <= n; k++) out[k] = (out[k - 1] as number) + Math.log(k);
  return out;
}

/**
 * Exact two-sided binomial p-value of `k` successes in `n` trials at rate `p0`: the total probability of
 * every outcome no more likely than the observed one (the rule R's binom.test uses, same relative slack).
 */
export function binomialTwoSided(k: number, n: number, p0: number): number {
  assertCounts("binomialTwoSided", k, n);
  if (!(p0 >= 0 && p0 <= 1)) throw new Error(`binomialTwoSided: p0 must be in [0, 1], got ${p0}`);
  if (n === 0) return 1;
  if (p0 === 0) return k === 0 ? 1 : 0;
  if (p0 === 1) return k === n ? 1 : 0;
  const lf = logFactorials(n);
  const lp = Math.log(p0);
  const lq = Math.log1p(-p0);
  const logPmf = (i: number): number =>
    (lf[n] as number) - (lf[i] as number) - (lf[n - i] as number) + i * lp + (n - i) * lq;
  const cut = logPmf(k) + Math.log1p(1e-7);
  let total = 0;
  for (let i = 0; i <= n; i++) {
    const l = logPmf(i);
    if (l <= cut) total += Math.exp(l);
  }
  return Math.min(1, total);
}

/**
 * Observed win share against a baseline (default 25%, the 4-player fair share) with an exact p-value.
 * On tiny samples the Wilson interval can clear the baseline while the exact test does not (3 wins of 4:
 * interval 30-95%, p = 0.051), so a claim of "better than average" should need both. With many draws the
 * fair share of wins is below 25%; pass `(1 - drawRate) / seats` as the baseline to account for that.
 */
export function compareToBaseline(wins: number, games: number, baseline = BASELINE_4P): BaselineComparison {
  const interval = winRate(wins, games);
  const p = interval.p;
  const pValue = binomialTwoSided(wins, games, baseline);
  const gap = p - baseline;
  const direction = games === 0 || Math.abs(gap) < 1e-12 ? "even" : gap > 0 ? "above" : "below";
  return { p, baseline, pValue, direction, interval };
}

/** ln Γ(x) for x > 0 (Lanczos, g = 7, 9 terms; about 15 significant digits). */
function logGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  const y = x - 1;
  let a = c[0] as number;
  const t = y + 7.5;
  for (let i = 1; i < 9; i++) a += (c[i] as number) / (y + i);
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularised upper incomplete gamma Q(a, x): series below a + 1, continued fraction above. */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const EPS = 1e-15;
  const lead = -x + a * Math.log(x) - logGamma(a);
  if (x < a + 1) {
    let ap = a;
    let del = 1 / a;
    let sum = del;
    for (let i = 0; i < 1000; i++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * EPS) break;
    }
    return Math.max(0, 1 - sum * Math.exp(lead));
  }
  const TINY = 1e-300;
  let b = x + 1 - a;
  let c = 1 / TINY;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.exp(lead) * h;
}

/** Upper-tail p-value of a chi-square statistic with `df` degrees of freedom. */
export function chiSquareP(chiSquare: number, df: number): number {
  if (!(df > 0)) throw new Error(`chiSquareP: df must be > 0, got ${df}`);
  return gammaQ(df / 2, chiSquare / 2);
}

/**
 * Do seats win equally often? Chi-square goodness of fit of wins by seat among pods with a winner; a pod
 * of k seats expects 1/k of a win in each of its seats. A small p means seat order matters (or the
 * harness is biased) and per-deck rates from unbalanced seat plans should be read with care.
 */
export function seatBias(results: readonly PodResult[]): SeatBias {
  const seats = results.reduce((m, r) => Math.max(m, r.seats.length), 0);
  const wins = new Array<number>(seats).fill(0);
  const expected = new Array<number>(seats).fill(0);
  let decided = 0;
  for (const r of results) {
    if (r.winner === null) continue;
    decided++;
    wins[r.winner] = (wins[r.winner] ?? 0) + 1;
    for (let s = 0; s < r.seats.length; s++) expected[s] = (expected[s] ?? 0) + 1 / r.seats.length;
  }
  let chiSquare = 0;
  let cells = 0;
  wins.forEach((o, s) => {
    const e = expected[s] ?? 0;
    if (e <= 0) return;
    cells++;
    chiSquare += ((o - e) * (o - e)) / e;
  });
  const df = Math.max(1, (decided === 0 ? seats : cells) - 1);
  return { decided, wins, expected, chiSquare, df, p: decided === 0 ? 1 : chiSquareP(chiSquare, df) };
}

interface Tally {
  games: number;
  wins: number;
  draws: number;
  winTurns: number;
  bySeat: SeatRecord[];
  vsDeck: Map<string, Required<HeadToHeadRecord>>;
}

/**
 * Per-deck totals over pod results, sorted by deck id. Head-to-head (`vsDeck`) counts every pod the two
 * decks shared, how many of those this deck won and how many had no winner. A pod with no winner is a
 * draw for every seat.
 * Throws (naming the pod) on a repeated pod id, a deck in two seats of one pod, a winner that is not a
 * seat, or a negative turn count: counting a game twice would overstate certainty.
 */
export function mergeResults(results: readonly PodResult[]): DeckStats[] {
  const seats = results.reduce((m, r) => Math.max(m, r.seats.length), 0);
  const tallies = new Map<string, Tally>();
  const tally = (deck: string): Tally => {
    let t = tallies.get(deck);
    if (!t) {
      t = {
        games: 0,
        wins: 0,
        draws: 0,
        winTurns: 0,
        bySeat: Array.from({ length: seats }, () => ({ games: 0, wins: 0 })),
        vsDeck: new Map(),
      };
      tallies.set(deck, t);
    }
    return t;
  };
  const podIds = new Set<string>();
  for (const r of results) {
    const { winner } = r;
    if (podIds.has(r.podId)) {
      throw new Error(
        `mergeResults: pod ${r.podId} appears twice (use a per-night idPrefix when merging nights)`,
      );
    }
    podIds.add(r.podId);
    if (new Set(r.seats).size !== r.seats.length) {
      throw new Error(`mergeResults: pod ${r.podId} has a deck in more than one seat`);
    }
    if (winner !== null && !(Number.isInteger(winner) && winner >= 0 && winner < r.seats.length)) {
      throw new Error(
        `mergeResults: pod ${r.podId} has winner ${winner}, not one of its ${r.seats.length} seats`,
      );
    }
    if (!(Number.isFinite(r.turns) && r.turns >= 0)) {
      throw new Error(`mergeResults: pod ${r.podId} has turns ${r.turns}, need a number >= 0`);
    }
    r.seats.forEach((deck, seat) => {
      const t = tally(deck);
      const won = winner === seat;
      const bySeat = t.bySeat[seat] as SeatRecord;
      t.games++;
      bySeat.games++;
      if (won) {
        t.wins++;
        bySeat.wins++;
        t.winTurns += r.turns;
      }
      if (winner === null) t.draws++;
      for (const other of r.seats) {
        if (other === deck) continue;
        const h = t.vsDeck.get(other) ?? { games: 0, wins: 0, draws: 0 };
        h.games++;
        if (won) h.wins++;
        if (winner === null) h.draws++;
        t.vsDeck.set(other, h);
      }
    });
  }
  const decks = [...tallies.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return decks.map((deck): DeckStats => {
    const t = tallies.get(deck) as Tally;
    const vsKeys = [...t.vsDeck.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return {
      deck,
      games: t.games,
      wins: t.wins,
      draws: t.draws,
      bySeat: t.bySeat,
      winRate: winRate(t.wins, t.games),
      meanWinTurn: t.wins > 0 ? t.winTurns / t.wins : null,
      vsDeck: Object.fromEntries(vsKeys.map((k) => [k, t.vsDeck.get(k) as HeadToHeadRecord])),
    };
  });
}
