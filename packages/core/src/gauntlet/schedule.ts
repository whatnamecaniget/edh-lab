/**
 * Which 4-player pods a Forge run plays. Two shapes:
 * - subject plan: every subject deck plays `podsPerSubject` pods against three pool decks, meeting each pool
 *   deck equally often (+-1). Pool load is only a tie-break: pool decks' pod counts usually differ by 0-2,
 *   at most 3 in a sweep of 8,000 plans. A subject that is also a pool deck plays its own pods plus pods
 *   as other subjects' opponent, so it plays more pods; its +-1 meeting balance holds within its own pods.
 * - round robin (subject and pool hold the same decks): every deck plays `podsPerSubject` pods (+-1 when
 *   the pod count is not whole). A greedy pick plus a swap search (`evenMeetings`) evens out how often
 *   pairs meet. Measured over n = 4..32 decks and many seeds: pair counts within +-1 (spread <= 1) for the
 *   realistic sizes (30 decks x 2,400 pods, 12 x 99, 16 x 80, 6 x 15 exact); in general spread <= 2 when
 *   every deck plays the same number of pods and <= 3 when they do not (some sizes allow no better, e.g.
 *   8 decks x 2 pods each must repeat a pair). The schedule tests sweep these bounds.
 * Seats are then assigned so every deck sits in every seat equally often (+-1), which is always possible
 * (an equitable edge colouring of the pod/deck graph, de Werra 1971). Same input, same plan.
 */
import { createRng, deriveSeed, type Rng } from "../sim/rng.ts";
import type { NightBudget, PlanInput, PodPlan } from "./types.ts";

const SEATS = 4;

function assertDistinct(name: string, decks: readonly string[]): void {
  const seen = new Set<string>();
  for (const d of decks) {
    if (seen.has(d)) throw new Error(`planPods: deck "${d}" appears twice in ${name}`);
    seen.add(d);
  }
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((d) => set.has(d));
}

/** The `need` decks with the lowest key, ties broken by a fresh random order. */
function pickLowest(
  candidates: readonly string[],
  need: number,
  key: (d: string) => number,
  rng: Rng,
): string[] {
  const keyed = candidates.map((d) => ({ d, k: key(d), r: rng.next() }));
  keyed.sort((x, y) => x.k - y.k || x.r - y.r);
  return keyed.slice(0, need).map((x) => x.d);
}

/** Subject plan: pods listed round by round (one pod per subject per round), so any prefix is balanced. */
function subjectPods(
  subject: readonly string[],
  pool: readonly string[],
  pods: number,
  rng: Rng,
): string[][] {
  const opponents = subject.map((s) => pool.filter((o) => o !== s));
  opponents.forEach((o, i) => {
    if (o.length < SEATS - 1) {
      throw new Error(`planPods: subject "${subject[i]}" needs at least 3 pool decks other than itself`);
    }
  });
  const met = subject.map(() => new Map<string, number>());
  const load = new Map<string, number>();
  const out: string[][] = [];
  for (let round = 0; round < pods; round++) {
    subject.forEach((s, i) => {
      const seen = met[i] as Map<string, number>;
      // Primary: this subject's meetings with the deck (keeps them +-1); then overall pool load.
      const key = (d: string): number => (seen.get(d) ?? 0) * 1e6 + (load.get(d) ?? 0);
      const picked = pickLowest(opponents[i] as string[], SEATS - 1, key, rng);
      for (const d of picked) {
        seen.set(d, (seen.get(d) ?? 0) + 1);
        load.set(d, (load.get(d) ?? 0) + 1);
      }
      out.push([s, ...picked]);
    });
  }
  return out;
}

/** Round robin: each pod takes the decks that have played least, preferring pairs that have met least. */
function roundRobinPods(decks: readonly string[], podsPerDeck: number, rng: Rng): string[][] {
  if (decks.length < SEATS) throw new Error("planPods: a round robin needs at least 4 decks");
  const total = Math.ceil((decks.length * podsPerDeck) / SEATS);
  const played = new Map<string, number>(decks.map((d) => [d, 0]));
  const met = new Map<string, number>();
  const pair = (a: string, b: string): string => (a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
  const out: string[][] = [];
  for (let p = 0; p < total; p++) {
    const order = decks.map((d) => ({ d, n: played.get(d) ?? 0 })).sort((x, y) => x.n - y.n);
    const cut = (order[SEATS - 1] as { n: number }).n;
    const pod = order.filter((x) => x.n < cut).map((x) => x.d);
    const tier = order.filter((x) => x.n === cut).map((x) => x.d);
    while (pod.length < SEATS) {
      const meets = (d: string): number => pod.reduce((sum, o) => sum + (met.get(pair(d, o)) ?? 0), 0);
      const [next] = pickLowest(tier, 1, meets, rng);
      const d = next as string;
      tier.splice(tier.indexOf(d), 1);
      pod.push(d);
    }
    for (let i = 0; i < SEATS; i++) {
      const a = pod[i] as string;
      played.set(a, (played.get(a) ?? 0) + 1);
      for (let j = i + 1; j < SEATS; j++) {
        const k = pair(a, pod[j] as string);
        met.set(k, (met.get(k) ?? 0) + 1);
      }
    }
    out.push(pod);
  }
  const index = new Map(decks.map((d, i) => [d, i]));
  const pods = out.map((pod) => pod.map((d) => index.get(d) as number));
  evenMeetings(pods, decks.length, rng);
  return pods.map((pod) => shuffled(pod, rng).map((i) => decks[i] as string));
}

/**
 * Evens out how often pairs of decks meet in a round robin. Local search over swaps of one deck of pod A
 * with one deck of pod B (games per deck stay the same; no deck twice in a pod): a swap is kept when it
 * lowers how far pair counts fall outside [floor(mean), ceil(mean)] (squared), or keeps that and lowers the
 * sum of squared pair counts. Every kept swap strictly lowers that pair of numbers, so the search ends;
 * it targets out-of-band pairs only and stops when none is left or no swap helps.
 */
function evenMeetings(pods: number[][], n: number, rng: Rng): void {
  const m = new Int32Array(n * n);
  const bump = (a: number, b: number, d: number): void => {
    m[a * n + b] = (m[a * n + b] as number) + d;
    m[b * n + a] = (m[b * n + a] as number) + d;
  };
  for (const pod of pods) {
    for (let i = 0; i < pod.length; i++) {
      for (let j = i + 1; j < pod.length; j++) bump(pod[i] as number, pod[j] as number, 1);
    }
  }
  const pairs = (n * (n - 1)) / 2;
  const mean = (pods.length * 6) / pairs;
  const lo = Math.floor(mean);
  const hi = Math.ceil(mean);
  const band = (v: number): number => (v > hi ? (v - hi) ** 2 : v < lo ? (lo - v) ** 2 : 0);
  const count = (a: number, b: number): number => m[a * n + b] as number;

  let dBand = 0;
  let dSq = 0;
  const change = (a: number, b: number, d: number): void => {
    const v = count(a, b);
    dBand += band(v + d) - band(v);
    dSq += (v + d) ** 2 - v ** 2;
    bump(a, b, d);
  };
  /** Moves A[i] to B and B[j] to A, tracking the change in (band, squares). Calling it again undoes it. */
  const swap = (A: number[], i: number, B: number[], j: number): void => {
    const x = A[i] as number;
    const y = B[j] as number;
    for (const u of A) if (u !== x) change(x, u, -1);
    for (const v of B) if (v !== y) change(y, v, -1);
    for (const v of B) if (v !== y) change(x, v, 1);
    for (const u of A) if (u !== x) change(y, u, 1);
    A[i] = y;
    B[j] = x;
  };
  let sideways = false;
  const tryImprove = (A: number[], i: number, B: number[], j: number): boolean => {
    if (A === B || B.includes(A[i] as number) || A.includes(B[j] as number)) return false;
    dBand = 0;
    dSq = 0;
    swap(A, i, B, j);
    if (dBand < 0 || (dBand === 0 && (sideways || dSq < 0))) return true;
    swap(A, i, B, j);
    return false;
  };
  const P = pods.length;
  /** Pair met too often: move a or b out of a pod they share. */
  const fixHigh = (a: number, b: number): boolean => {
    const start = rng.int(P);
    for (let s = 0; s < P; s++) {
      const A = pods[(start + s) % P] as number[];
      if (!A.includes(a) || !A.includes(b)) continue;
      for (const x of rng.next() < 0.5 ? [a, b] : [b, a]) {
        const from = rng.int(P);
        for (let t = 0; t < P; t++) {
          const B = pods[(from + t) % P] as number[];
          for (let j = 0; j < B.length; j++) if (tryImprove(A, A.indexOf(x), B, j)) return true;
        }
      }
    }
    return false;
  };
  /** Pair met too rarely: bring b into a pod of a (or a into a pod of b) in exchange for another deck. */
  const fixLow = (a: number, b: number): boolean => {
    for (const [p, q] of rng.next() < 0.5
      ? [[a, b] as const, [b, a] as const]
      : [[b, a] as const, [a, b] as const]) {
      const start = rng.int(P);
      for (let s = 0; s < P; s++) {
        const A = pods[(start + s) % P] as number[];
        if (!A.includes(p) || A.includes(q)) continue;
        const from = rng.int(P);
        for (let t = 0; t < P; t++) {
          const B = pods[(from + t) % P] as number[];
          if (!B.includes(q) || B.includes(p)) continue;
          const j = B.indexOf(q);
          for (let i = 0; i < A.length; i++) if (A[i] !== p && tryImprove(A, i, B, j)) return true;
        }
      }
    }
    return false;
  };

  const fix = (bad: readonly [number, number][]): boolean => {
    let improved = false;
    for (const [a, b] of shuffled(bad, rng)) {
      const v = count(a, b);
      if (band(v) === 0) continue;
      if (v > hi ? fixHigh(a, b) : fixLow(a, b)) improved = true;
    }
    return improved;
  };

  // Strict rounds; when they stall, one round of sideways swaps (band unchanged) as a kick, at most KICKS times.
  const KICKS = 60;
  let kicks = 0;
  for (let round = 0; round < 1000; round++) {
    const bad: [number, number][] = [];
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (band(count(a, b)) > 0) bad.push([a, b]);
    if (bad.length === 0) return;
    if (fix(bad)) continue;
    if (kicks++ >= KICKS) return;
    sideways = true;
    fix(bad);
    sideways = false;
  }
}

function shuffled<T>(xs: readonly T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const t = a[i] as T;
    a[i] = a[j] as T;
    a[j] = t;
  }
  return a;
}

/**
 * Makes the c1/c2 seat counts of every deck differ by at most 1 while each pod keeps one deck in each seat.
 * Every pod is an edge between its c1 deck and its c2 deck; walking trails through the unused edges (from
 * odd-degree decks first) orients each edge so every deck has as many outgoing (c1) as incoming (c2)
 * edges, +-1. Orientation tail takes seat c1, head takes seat c2.
 */
function balancePair(pods: string[][], c1: number, c2: number, decks: readonly string[]): void {
  const adj = new Map<string, number[]>(decks.map((d) => [d, []]));
  pods.forEach((pod, i) => {
    adj.get(pod[c1] as string)?.push(i);
    adj.get(pod[c2] as string)?.push(i);
  });
  const ends = pods.map((pod) => [pod[c1] as string, pod[c2] as string] as const);
  const used = new Array<boolean>(pods.length).fill(false);
  const left = new Map<string, number>(decks.map((d) => [d, adj.get(d)?.length ?? 0]));
  const cursor = new Map<string, number>(decks.map((d) => [d, 0]));
  const nextEdge = (d: string): number | undefined => {
    const list = adj.get(d) as number[];
    let at = cursor.get(d) ?? 0;
    while (at < list.length && used[list[at] as number]) at++;
    cursor.set(d, at);
    return list[at];
  };
  const walk = (start: string): void => {
    let at = start;
    for (let e = nextEdge(at); e !== undefined; e = nextEdge(at)) {
      used[e] = true;
      const [a, b] = ends[e] as readonly [string, string];
      const to = a === at ? b : a;
      const pod = pods[e] as string[];
      pod[c1] = at;
      pod[c2] = to;
      left.set(at, (left.get(at) ?? 0) - 1);
      left.set(to, (left.get(to) ?? 0) - 1);
      at = to;
    }
  };
  for (const d of decks) if ((left.get(d) ?? 0) % 2 === 1) walk(d);
  for (const d of decks) while ((left.get(d) ?? 0) > 0) walk(d);
}

function seatTable(pods: readonly string[][]): Map<string, number[]> {
  const counts = new Map<string, number[]>();
  for (const pod of pods) {
    pod.forEach((d, s) => {
      const row = counts.get(d) ?? new Array<number>(SEATS).fill(0);
      row[s] = (row[s] ?? 0) + 1;
      counts.set(d, row);
    });
  }
  return counts;
}

/** Equitable seat assignment: every deck sits in every seat floor or ceil of (its pods / 4) times. */
function balanceSeats(pods: string[][], decks: readonly string[]): void {
  // Each rebalanced pair strictly lowers the sum of squared seat counts, so this terminates; the cap is a guard.
  for (let pass = 0; pass < 1000; pass++) {
    const counts = seatTable(pods);
    let changed = false;
    for (let c1 = 0; c1 < SEATS; c1++) {
      for (let c2 = c1 + 1; c2 < SEATS; c2++) {
        const off = [...counts.values()].some((row) => Math.abs((row[c1] ?? 0) - (row[c2] ?? 0)) > 1);
        if (!off) continue;
        balancePair(pods, c1, c2, decks);
        changed = true;
        break;
      }
      if (changed) break;
    }
    if (!changed) return;
  }
  throw new Error("planPods: seat balancing did not converge");
}

function padId(prefix: string, i: number, total: number): string {
  return `${prefix}${String(i + 1).padStart(Math.max(4, String(total).length), "0")}`;
}

export function planPods(input: PlanInput): PodPlan[] {
  const { subject, pool, podsPerSubject, seed } = input;
  if (!Number.isInteger(podsPerSubject) || podsPerSubject < 0) {
    throw new Error(`planPods: podsPerSubject must be a whole number >= 0, got ${podsPerSubject}`);
  }
  if (!Number.isSafeInteger(seed)) throw new Error(`planPods: seed must be a whole number, got ${seed}`);
  assertDistinct("subject", subject);
  assertDistinct("pool", pool);
  if (subject.length === 0 || podsPerSubject === 0) return [];
  const rng = createRng(deriveSeed(seed, 0x9a7e));
  const roundRobin = sameSet(subject, pool);
  const pods = roundRobin
    ? roundRobinPods(subject, podsPerSubject, rng)
    : subjectPods(subject, pool, podsPerSubject, rng);
  const decks = [...new Set([...subject, ...pool])];
  balanceSeats(pods, decks);
  const prefix = input.idPrefix ?? "pod-";
  return pods.map((seats, i) => ({
    id: padId(prefix, i, pods.length),
    seats,
    seed: deriveSeed(seed, i + 1),
  }));
}

/** `shards` contiguous slices of the plan, sizes within 1 of each other; concatenated they are the plan. */
export function splitShards(plan: readonly PodPlan[], shards: number): PodPlan[][] {
  if (!Number.isInteger(shards) || shards < 1)
    throw new Error(`splitShards: shards must be >= 1, got ${shards}`);
  const base = Math.floor(plan.length / shards);
  const extra = plan.length % shards;
  const out: PodPlan[][] = [];
  let at = 0;
  for (let i = 0; i < shards; i++) {
    const size = base + (i < extra ? 1 : 0);
    out.push(plan.slice(at, at + size));
    at += size;
  }
  return out;
}

/** Games the plan plays: one game per pod. */
export function gamesPerNight(plan: readonly PodPlan[]): number {
  return plan.length;
}

/** Games that fit in a night: shards x concurrency x minutes / minutes per game, rounded down. */
export function nightCapacity(budget: NightBudget): number {
  const { shards, concurrency, minutes, minutesPerGame } = budget;
  if (!(minutesPerGame > 0)) throw new Error("nightCapacity: minutesPerGame must be > 0");
  return Math.floor((shards * concurrency * minutes) / minutesPerGame);
}
