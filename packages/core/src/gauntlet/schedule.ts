/**
 * Which 4-player pods a Forge run plays. Two shapes:
 * - subject plan: every subject deck plays `podsPerSubject` pods against three pool decks, meeting each pool
 *   deck equally often (+-1); pool decks share the opponent load as evenly as that allows.
 * - round robin (subject and pool hold the same decks): every deck plays `podsPerSubject` pods (+-1 when
 *   the pod count is not whole), and pairs of decks meet as evenly as a greedy pick manages.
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
    out.push(shuffled(pod, rng));
  }
  return out;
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
