/**
 * Exact probabilities for the goldfish simulator (no sampling): the referee for the P3 gate.
 *
 * Opening hands are hypergeometric; the London mulligan (CR 103.5) runs under the same deterministic
 * policy as the engine (keep iff lands in the drawn hand are in [minLands, maxLands], the last allowed
 * attempt is kept unconditionally; bottom a land while lands exceed `bottomLandsAbove`, else the highest-MV
 * nonland, else a land). `maxMulligans` counts every mulligan, the free one included, as in the engine: the
 * default {2, 5, 3, true, 3} allows attempts 0..3, P(keep on attempt i) = q(1 − q)^i for i < 3 and the last
 * attempt absorbs the remainder (1 − q)^3. After the keep, the cards put on the bottom are unreachable, so the draw pool is the library minus the
 * last drawn hand, holding K − L lands where L is the lands in that hand.
 *
 * Plain doubles throughout (multiplicative binomials, log-space only when they would overflow).
 * Self-contained on purpose: `ExactMulliganRule` has the field names of the engine's `MulliganRule`.
 */

/** Same fields as the engine's `MulliganRule`, so either is assignable to the other. */
export interface ExactMulliganRule {
  readonly minLands: number;
  readonly maxLands: number;
  /**
   * Mulligans allowed, the free one included (engine semantics); clamped to hand size + free so the hand
   * never goes below zero cards (CR 103.5). The last allowed attempt is kept whatever it holds.
   */
  readonly maxMulligans: number;
  /** CR 103.5c: in multiplayer the first mulligan is free (nothing bottomed, not counted). */
  readonly freeFirst: boolean;
  readonly bottomLandsAbove: number;
}

/** Cards that each produce every colour in `mask` (a `ColourMask`: W 1, U 2, B 4, R 8, G 16, C 32). */
export interface ColourGroup {
  readonly mask: number;
  readonly count: number;
}

export interface MulliganOutcome {
  /** P(keep on attempt i), i = 0 .. mulligans allowed (the last entry absorbs the remainder). */
  keepAttempt: number[];
  /** P(m counted mulligans), m = 0 .. mulligans allowed − free (each counted one bottoms a card). */
  counted: number[];
  /** Joint P(final hand size h, lands in it l) after bottoming: finalLands[h][l], l = 0..h. */
  finalLands: number[][];
}

const HAND = 7;
const MAX_GROUPS = 6;
const ALL_COLOURS = 63;

// ---------------------------------------------------------------------------------------------
// Binomials and the hypergeometric distribution

function assertCount(name: string, v: number): void {
  if (!Number.isInteger(v) || v < 0) throw new RangeError(`${name} must be a non-negative integer, got ${v}`);
}

function assertDeck(N: number, K: number, n: number): void {
  assertCount("N", N);
  assertCount("K", K);
  assertCount("n", n);
  if (K > N) throw new RangeError(`K (${K}) exceeds N (${N})`);
  if (n > N) throw new RangeError(`n (${n}) exceeds N (${N})`);
}

/** C(n, k) as a double, multiplicatively (relative error ≈ k ulp); Infinity when it overflows. */
function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  const j = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= j; i++) r = (r * (n - j + i)) / i;
  return r;
}

function lnChoose(n: number, k: number): number {
  const j = Math.min(k, n - k);
  let r = 0;
  for (let i = 1; i <= j; i++) r += Math.log((n - j + i) / i);
  return r;
}

const clamp01 = (p: number): number => Math.min(1, Math.max(0, p));

/** P(exactly k of the K successes in n cards drawn from N without replacement). */
export function hypergeometricPmf(N: number, K: number, n: number, k: number): number {
  assertDeck(N, K, n);
  if (!Number.isInteger(k) || k < 0 || k > K || k > n || n - k > N - K) return 0;
  const total = choose(N, n);
  // Σ_k C(K,k)·C(N−K,n−k) = C(N,n), so the numerator is finite whenever the denominator is.
  if (Number.isFinite(total)) return clamp01((choose(K, k) * choose(N - K, n - k)) / total);
  return clamp01(Math.exp(lnChoose(K, k) + lnChoose(N - K, n - k) - lnChoose(N, n)));
}

/** P(at least k successes): 1 for k ≤ the forced minimum, 0 beyond the support. */
export function atLeast(N: number, K: number, n: number, k: number): number {
  assertDeck(N, K, n);
  const lo = Math.max(0, n - (N - K));
  const hi = Math.min(n, K);
  if (k <= lo) return 1;
  if (k > hi) return 0;
  let s = 0;
  for (let i = Math.ceil(k); i <= hi; i++) s += hypergeometricPmf(N, K, n, i);
  return clamp01(s);
}

/** C(M, n) / C(N, n) = P(all n cards come from a fixed M-card subset), as a stable product. */
function allFrom(M: number, N: number, n: number): number {
  if (n > M) return 0;
  let r = 1;
  for (let i = 0; i < n; i++) r *= (M - i) / (N - i);
  return r;
}

const popcount = (x: number): number => {
  let c = 0;
  for (let v = x; v !== 0; v &= v - 1) c++;
  return c;
};

/**
 * P(n cards from N contain, for every colour in `required`, at least one card whose group supplies it).
 * Multivariate hypergeometric over ≤ 6 groups plus "others" (N − Σ counts), by inclusion–exclusion over
 * the required colours: Σ_S (−1)^|S| · C(N − m_S, n) / C(N, n), m_S = cards supplying any colour of S.
 */
export function pColoursCovered(
  N: number,
  groups: readonly ColourGroup[],
  n: number,
  required: number,
): number {
  assertCount("N", N);
  assertCount("n", n);
  if (n > N) throw new RangeError(`n (${n}) exceeds N (${N})`);
  if (groups.length > MAX_GROUPS)
    throw new RangeError(`at most ${MAX_GROUPS} colour groups, got ${groups.length}`);
  if (!Number.isInteger(required) || required < 0 || required > ALL_COLOURS) {
    throw new RangeError(`required must be a colour mask in 0..${ALL_COLOURS}, got ${required}`);
  }
  let cards = 0;
  for (const g of groups) {
    assertCount("group count", g.count);
    cards += g.count;
  }
  if (cards > N) throw new RangeError(`colour groups hold ${cards} cards, more than N (${N})`);

  let p = 0;
  // Every submask S of `required`, including the empty one (term 1).
  for (let s = required; ; s = (s - 1) & required) {
    let m = 0;
    for (const g of groups) if ((g.mask & s) !== 0) m += g.count;
    const term = allFrom(N - m, N, n);
    p += popcount(s) % 2 === 0 ? term : -term;
    if (s === 0) break;
  }
  return clamp01(p);
}

// ---------------------------------------------------------------------------------------------
// London mulligan under the deterministic policy

/** One way the mulligan can end: the kept attempt, its counted mulligans and lands before/after bottoming. */
interface KeptState {
  weight: number;
  attempt: number;
  counted: number;
  /** Lands among the cards drawn on the kept attempt (decides the draw pool). */
  drawnLands: number;
  handSize: number;
  handLands: number;
}

function assertRule(rule: ExactMulliganRule): void {
  for (const [name, v] of [
    ["minLands", rule.minLands],
    ["maxLands", rule.maxLands],
    ["maxMulligans", rule.maxMulligans],
    ["bottomLandsAbove", rule.bottomLandsAbove],
  ] as const) {
    if (Number.isNaN(v)) throw new RangeError(`rule.${name} is NaN`);
  }
}

/** Lands left after bottoming `m` of `drawn` cards holding `lands` lands, per the policy. */
function landsAfterBottom(lands: number, drawn: number, m: number, landsAbove: number): number {
  let l = lands;
  let spells = drawn - lands;
  for (let b = 0; b < m; b++) {
    if ((l > landsAbove && l > 0) || spells === 0) l--;
    else spells--;
  }
  return l;
}

const freeMulligans = (rule: ExactMulliganRule): number => (rule.freeFirst ? 1 : 0);

/**
 * Mulligans allowed, the free one included, as the engine clamps them: no further mulligan once the hand
 * would be zero cards (CR 103.5), i.e. at most `drawn` counted ones plus the free one.
 */
const allowedMulligans = (rule: ExactMulliganRule, drawn: number): number =>
  drawn === 0 ? 0 : Math.min(Math.max(0, Math.floor(rule.maxMulligans)), drawn + freeMulligans(rule));

function keptStates(N: number, K: number, rule: ExactMulliganRule, handSize: number): KeptState[] {
  assertCount("handSize", handSize);
  assertDeck(N, K, 0);
  assertRule(rule);
  const drawn = Math.min(handSize, N);
  const free = freeMulligans(rule);
  const attempts = allowedMulligans(rule, drawn) + 1;
  const pmf: number[] = [];
  let fail = 0;
  const keeps = (l: number): boolean => l >= rule.minLands && l <= rule.maxLands;
  for (let l = 0; l <= drawn; l++) {
    const p = hypergeometricPmf(N, K, drawn, l);
    pmf.push(p);
    if (!keeps(l)) fail += p;
  }
  const states: KeptState[] = [];
  let reach = 1; // P(attempt a is reached) = fail^a
  for (let a = 0; a < attempts; a++) {
    const last = a === attempts - 1;
    const counted = Math.max(0, a - free);
    for (let l = 0; l <= drawn; l++) {
      if (!last && !keeps(l)) continue;
      const weight = reach * (pmf[l] as number);
      if (weight === 0) continue;
      const handLands = landsAfterBottom(l, drawn, counted, rule.bottomLandsAbove);
      states.push({ weight, attempt: a, counted, drawnLands: l, handSize: drawn - counted, handLands });
    }
    reach *= fail;
  }
  return states;
}

/** Distribution of the mulligan: attempt kept, counted mulligans, and (final hand size, lands) jointly. */
export function mulliganOutcome(
  N: number,
  K: number,
  rule: ExactMulliganRule,
  handSize = HAND,
): MulliganOutcome {
  const drawn = Math.min(handSize, N);
  const allowed = allowedMulligans(rule, drawn);
  const counted = Math.max(0, allowed - freeMulligans(rule));
  const out: MulliganOutcome = {
    keepAttempt: new Array<number>(allowed + 1).fill(0),
    counted: new Array<number>(counted + 1).fill(0),
    finalLands: Array.from({ length: drawn + 1 }, (_, h) => new Array<number>(h + 1).fill(0)),
  };
  for (const s of keptStates(N, K, rule, handSize)) {
    out.keepAttempt[s.attempt] = (out.keepAttempt[s.attempt] as number) + s.weight;
    out.counted[s.counted] = (out.counted[s.counted] as number) + s.weight;
    const row = out.finalLands[s.handSize] as number[];
    row[s.handLands] = (row[s.handLands] as number) + s.weight;
  }
  out.keepAttempt = out.keepAttempt.map(clamp01);
  out.counted = out.counted.map(clamp01);
  out.finalLands = out.finalLands.map((r) => r.map(clamp01));
  return out;
}

// ---------------------------------------------------------------------------------------------
// After the keep: draws, lands seen, land drops

function assertTurn(turn: number): void {
  if (!Number.isInteger(turn) || turn < 1) throw new RangeError(`turn must be an integer ≥ 1, got ${turn}`);
}

/** Does turn t have a draw step draw? CR 103.8a: the first player skips it on turn 1; CR 103.8c: no one does. */
const drawsOn = (t: number, firstDraw: boolean): boolean => t > 1 || firstDraw;

/** Cards drawn by the end of turn `turn`'s draw step, capped at the draw pool (decking is not modelled). */
const drawsBy = (turn: number, firstDraw: boolean, pool: number): number =>
  Math.min(pool, turn - 1 + (firstDraw ? 1 : 0));

/** Merge kept states by (drawn lands, kept lands): the draw-phase maths only depends on those. */
function byLands(states: readonly KeptState[]): { drawnLands: number; handLands: number; weight: number }[] {
  const merged = new Map<number, { drawnLands: number; handLands: number; weight: number }>();
  for (const s of states) {
    const key = s.drawnLands * 64 + s.handLands;
    const cur = merged.get(key);
    if (cur === undefined)
      merged.set(key, { drawnLands: s.drawnLands, handLands: s.handLands, weight: s.weight });
    else cur.weight += s.weight;
  }
  return [...merged.values()];
}

/**
 * P(lands seen by turn `turn` ≥ k): lands in the kept hand plus lands drawn, with draws coming from the
 * N − drawn cards below the last drawn hand (K − L lands).
 */
export function pLandsSeenAtLeast(
  N: number,
  K: number,
  rule: ExactMulliganRule,
  turn: number,
  k: number,
  firstDraw: boolean,
  handSize = HAND,
): number {
  assertTurn(turn);
  const drawn = Math.min(handSize, N);
  const pool = N - drawn;
  const d = drawsBy(turn, firstDraw, pool);
  let p = 0;
  for (const s of byLands(keptStates(N, K, rule, handSize))) {
    p += s.weight * atLeast(pool, K - s.drawnLands, d, k - s.handLands);
  }
  return clamp01(p);
}

/**
 * Distribution of lands played by the end of turn `turn` (one land per turn, CR 305.2), for a kept hand
 * with `handLands` lands and a draw pool of `pool` cards holding `poolLands` lands. Markov DP over
 * (lands drawn x, lands played p); lands in hand = handLands + x − p.
 */
function playedDistribution(
  handLands: number,
  pool: number,
  poolLands: number,
  turn: number,
  firstDraw: boolean,
): Float64Array {
  const maxDraws = drawsBy(turn, firstDraw, pool);
  const width = turn + 1; // p = 0..turn
  let cur = new Float64Array((maxDraws + 1) * width);
  let next = new Float64Array((maxDraws + 1) * width);
  cur[0] = 1;
  let draws = 0;
  for (let t = 1; t <= turn; t++) {
    const draw = drawsOn(t, firstDraw) && draws < pool;
    next.fill(0);
    for (let x = 0; x <= draws; x++) {
      for (let p = 0; p < t; p++) {
        const w = cur[x * width + p] as number;
        if (w === 0) continue;
        if (draw) {
          const pLand = (poolLands - x) / (pool - draws);
          if (pLand > 0) play(next, width, x + 1, p, handLands, w * pLand);
          if (pLand < 1) play(next, width, x, p, handLands, w * (1 - pLand));
        } else play(next, width, x, p, handLands, w);
      }
    }
    if (draw) draws++;
    [cur, next] = [next, cur];
  }
  const played = new Float64Array(width);
  for (let x = 0; x <= draws; x++) {
    for (let p = 0; p <= turn; p++) played[p] = (played[p] as number) + (cur[x * width + p] as number);
  }
  return played;
}

/** Land step of one turn: play a land if one is in hand (CR 305.2: at most one). */
function play(into: Float64Array, width: number, x: number, p: number, handLands: number, w: number): void {
  const i = x * width + (handLands + x - p > 0 ? p + 1 : p);
  into[i] = (into[i] as number) + w;
}

function playedAtLeast(
  N: number,
  K: number,
  rule: ExactMulliganRule,
  turn: number,
  k: number,
  firstDraw: boolean,
  handSize: number,
): number {
  assertTurn(turn);
  if (k <= 0) return 1;
  if (k > turn) return 0;
  const drawn = Math.min(handSize, N);
  const pool = N - drawn;
  let p = 0;
  for (const s of byLands(keptStates(N, K, rule, handSize))) {
    const dist = playedDistribution(s.handLands, pool, K - s.drawnLands, turn, firstDraw);
    let tail = 0;
    for (let i = Math.ceil(k); i <= turn; i++) tail += dist[i] as number;
    p += s.weight * tail;
  }
  return clamp01(p);
}

/** P(a land drop on every turn 1..turn). Non-increasing in `turn`. */
export function pOnCurveLandDrops(
  N: number,
  K: number,
  rule: ExactMulliganRule,
  turn: number,
  firstDraw: boolean,
  handSize = HAND,
): number {
  return playedAtLeast(N, K, rule, turn, turn, firstDraw, handSize);
}

/** P(lands played by the end of turn `turn` ≥ k), one land drop per turn (CR 305.2). */
export function pLandsPlayedAtLeast(
  N: number,
  K: number,
  rule: ExactMulliganRule,
  turn: number,
  k: number,
  firstDraw: boolean,
  handSize = HAND,
): number {
  return playedAtLeast(N, K, rule, turn, k, firstDraw, handSize);
}
