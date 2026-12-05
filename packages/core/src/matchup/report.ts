/**
 * Matchup report (F10) for one subject deck: who it beats, who beats it, pros and cons, and a ranked
 * threat list, from Forge results (`DeckStats` + `PodResult`) and, where Forge is thin, the matchup model.
 * Every statement carries `evidence` that points at the data behind it; the page turns that into expanders
 * and replay links.
 *
 * Rules (each pinned by report.test.ts):
 * - Baseline. The fair share of wins is draw-adjusted, `(1 - drawRate) / 4`. The overall pro/con uses the
 *   subject's overall draw rate. Each head-to-head uses the draw rate of the pods the two decks shared
 *   (`vsDeck[X].draws`, or the input pods when they cover every shared game). When that is unknown, the bar
 *   is never lowered: "beats" is tested against the higher value (25%, no draw adjustment) and "loses to"
 *   against the lower (the overall draw-adjusted baseline).
 * - Multiple comparisons. Every opponent with >= MIN_WEAK_GAMES games is one test of the head-to-head
 *   family (`comparisons` on the report). Their exact two-sided p-values are adjusted with
 *   Benjamini-Hochberg; a claim is `strong` only when the adjusted q < 0.05, the unadjusted exact binomial
 *   p < 0.05 (`compareToBaseline`; a Wilson interval alone lets 3 wins of 4 through at p = 0.051), the Wilson
 *   interval is clear of the baseline on the claimed side, and there are >= MIN_CLAIM_GAMES (30) games.
 * - A head-to-head that fails that is `weak` (worded "Early sign", "Not proven yet") only with >=
 *   MIN_WEAK_GAMES games and unadjusted p < 0.05, at most MAX_WEAK_CLAIMS per list (smallest p first), and
 *   omitted otherwise. The overall win rate is a single test with the same thresholds.
 * - Model claims are made only for opponents with fewer than MIN_CLAIM_GAMES Forge games against the subject
 *   and no measured claim; they are `model-only`, start with "Model estimates" and say "Not measured in
 *   Forge". The estimate puts the subject in a pod with three copies of the opponent: a model device for a
 *   pure head-to-head read, not a pod Forge plays. A role-only deck (no goldfish report, so scored at
 *   reference speed) is named in the text. Measured claims never use the words "model estimates".
 * - Pods vs stats. `games`, `winRate` and head-to-head counts come from `stats` (all games). Threats and
 *   the win-speed claim rest only on the pods given (`podsUsed`); when those are fewer than `games`, their
 *   text says "From N of M games".
 * - `threats` rank opponents by how many pods that included the subject they won, then by share, then by
 *   mean winning turn; each carries its winning turns and its pods (all shared, and the ones it won).
 * - Every claim and threat has >= 1 evidence item; every pod id in evidence is an input pod; every deck
 *   named (in text or evidence) comes from the input. Cards are never named. `reportProblems` checks this.
 */
import { BASELINE_4P, compareToBaseline, mergeResults, winRate } from "../gauntlet/stats.ts";
import type { DeckStats, HeadToHeadRecord, PodResult, WinRate } from "../gauntlet/types.ts";
import { DEFAULT_WEIGHTS, explain, predictPodOutcome, termValues, weightsConfidence } from "./model.ts";
import {
  type DeckFeatures,
  TERM_NAMES,
  type TermName,
  type Weights,
  type WeightsConfidence,
} from "./types.ts";

/** Games against an opponent (or overall) needed before a measured claim can be `strong`. */
export const MIN_CLAIM_GAMES = 30;
/** Games needed before a head-to-head is tested at all (and so counted in `comparisons`). */
export const MIN_WEAK_GAMES = 10;
/** Level for the exact test, and for the Benjamini-Hochberg adjusted q of a strong head-to-head. */
export const CLAIM_ALPHA = 0.05;
/** At most this many weak ("early sign") claims per list. */
export const MAX_WEAK_CLAIMS = 3;
/** Seats in a Commander pod, for the fair share. */
export const POD_SEATS = 4;
/** Model claims need the estimate this far from the model's fair share (ratio), either way. */
export const MODEL_BEATS_RATIO = 1.25;
export const MODEL_LOSES_RATIO = 0.8;
/** Model pros/cons: terms that move log-strength at least this much, at most this many per side. */
export const MODEL_TERM_MIN = 0.1;
export const MODEL_TERMS_MAX = 3;
/** `Evidence.winsOf` for wins by any deck other than the subject. */
export const OTHER_WINNERS = "opponents";

/** Win-speed claim: wins needed on each side, |z| and turn gap (strong needs n >= 30 on both sides). */
const TURN_STRONG = { n: 30, z: 1.96, gap: 0.5 } as const;
const TURN_WEAK = { n: 5, z: 1.28, gap: 1 } as const;

export type ClaimStrength = "strong" | "weak" | "model-only";

/**
 * A pointer at the data behind a claim. Two consistency rules hold for every item:
 * - when both `podIds` and `games` are set, `podIds.length === games` (the pods are exactly those games);
 * - `wins` counts the wins of `winsOf` (a deck id, or OTHER_WINNERS for any deck but the subject), and when
 *   `wonPodIds` is set it lists exactly those won pods (`wonPodIds.length === wins`, a subset of `podIds`).
 */
export interface Evidence {
  /** pods: links to games; stats: Forge totals; feature: a matchup-model term of a deck. */
  kind: "pods" | "stats" | "feature";
  /** Ids of input pods behind the claim (replay links). */
  podIds?: string[];
  /** The pods among `podIds` that `winsOf` won. */
  wonPodIds?: string[];
  /** The deck this evidence is about: the opponent for head-to-head, else the deck named. */
  deck?: string;
  games?: number;
  wins?: number;
  /** Whose wins `wins` counts: a deck id or OTHER_WINNERS. */
  winsOf?: string;
  /** Wilson 95% interval of wins / games. */
  interval?: [number, number];
  /** Fair share the wins were tested against. */
  baseline?: number;
  /** Mean winning turn of the pods, with its 95% t interval. */
  meanTurn?: number;
  turnInterval?: [number, number];
  /** Model term (feature evidence). */
  feature?: TermName;
}

export interface Claim {
  text: string;
  evidence: Evidence[];
  strength: ClaimStrength;
  /** The opponent the claim is about (beats / loses-to claims), for art and grouping. */
  opponent?: string;
}

export interface Threat {
  deck: string;
  /** Input pods that included the subject and this deck. */
  pods: number;
  /** Of those, pods this deck won (always >= 1: decks that never won are not threats). */
  won: number;
  share: WinRate;
  meanWinTurn: number;
  fastestWinTurn: number;
  text: string;
  evidence: Evidence[];
}

export interface MatchupReport {
  subject: string;
  /** All of the subject's games in `stats`. */
  games: number;
  winRate: WinRate;
  /** Share of the subject's games with no winner. */
  drawRate: number;
  /** Overall draw-adjusted fair share of wins, (1 - drawRate) / 4. */
  baseline: number;
  /** Subject's pods in the input `pods`: what threats and the win-speed claim rest on. */
  podsUsed: number;
  /** Head-to-head tests run (opponents with >= MIN_WEAK_GAMES games), the Benjamini-Hochberg family size. */
  comparisons: number;
  beats: Claim[];
  losesTo: Claim[];
  pros: Claim[];
  cons: Claim[];
  threats: Threat[];
  /** Weights behind model-only claims; null when the model was not used (no subject features). */
  model: WeightsConfidence | null;
}

export interface MatchupReportInput {
  subject: string;
  stats: readonly DeckStats[];
  pods: readonly PodResult[];
  features?: ReadonlyMap<string, DeckFeatures>;
  /** Defaults to the bundled default weights (reported as uncalibrated) when features are given. */
  weights?: Weights;
}

/** Fair shares a head-to-head is tested against: equal when the matchup's draw rate is known. */
export interface Baselines {
  beats: number;
  losesTo: number;
}

export interface HeadToHead {
  strength: "strong" | "weak" | null;
  direction: "above" | "below" | "even";
  /** Observed win share. */
  share: number;
  /** Baseline used on the observed side. */
  baseline: number;
  /** Exact two-sided binomial p-value against `baseline`. */
  pValue: number;
  /** Multiplicity-adjusted p-value used for `strong` (equals pValue when not adjusted). */
  qValue: number;
  interval: WinRate;
}

const cmpStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Benjamini-Hochberg adjusted p-values (q), in input order. */
export function benjaminiHochberg(ps: readonly number[]): number[] {
  const m = ps.length;
  const order = ps.map((_, i) => i).sort((a, b) => (ps[a] as number) - (ps[b] as number) || a - b);
  const q = new Array<number>(m).fill(1);
  let min = 1;
  for (let r = m - 1; r >= 0; r--) {
    const i = order[r] as number;
    min = Math.min(min, ((ps[i] as number) * m) / (r + 1));
    q[i] = min;
  }
  return q;
}

const asBaselines = (b: number | Baselines): Baselines =>
  typeof b === "number" ? { beats: b, losesTo: b } : b;

/** Which side of the baselines `wins` of `games` sits on, with the exact test on that side. */
function testSide(wins: number, games: number, b: Baselines): Omit<HeadToHead, "strength" | "qValue"> {
  const share = games === 0 ? 0 : wins / games;
  const side = games === 0 ? "even" : share > b.beats ? "above" : share < b.losesTo ? "below" : "even";
  const baseline = side === "below" ? b.losesTo : b.beats;
  const c = compareToBaseline(wins, games, baseline);
  return {
    direction: side,
    share,
    baseline,
    pValue: side === "even" ? 1 : c.pValue,
    interval: c.interval,
  };
}

/**
 * The claim rule for `wins` of `games` against the fair share(s) (see the module comment). `qValue` is the
 * multiplicity-adjusted p-value from the family; a single test passes none (q = p).
 */
export function classifyHeadToHead(
  wins: number,
  games: number,
  baselines: number | Baselines,
  qValue?: number,
): HeadToHead {
  const t = testSide(wins, games, asBaselines(baselines));
  const q = qValue ?? t.pValue;
  const clear = t.direction === "above" ? t.interval.lo > t.baseline : t.interval.hi < t.baseline;
  let strength: HeadToHead["strength"] = null;
  if (t.direction !== "even" && games >= MIN_WEAK_GAMES && t.pValue < CLAIM_ALPHA) {
    strength = games >= MIN_CLAIM_GAMES && clear && q < CLAIM_ALPHA ? "strong" : "weak";
  }
  return { ...t, strength, qValue: q };
}

const pct = (x: number): number => Math.round(x * 100);
const turn = (x: number): string => x.toFixed(1);
const rateText = (wins: number, games: number, iv: WinRate): string =>
  `${pct(games === 0 ? 0 : wins / games)}% of ${games} games (${pct(iv.lo)}-${pct(iv.hi)}%)`;
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const strengthRank: Record<ClaimStrength, number> = { strong: 0, weak: 1, "model-only": 2 };
const ids = (pods: readonly PodResult[]): string[] => pods.map((p) => p.podId);
const winnerOf = (p: PodResult): string | null => (p.winner === null ? null : (p.seats[p.winner] ?? null));

function measuredText(h: HeadToHead, wins: number, games: number, where: string): string {
  const rate = rateText(wins, games, h.interval);
  return h.strength === "strong"
    ? `Wins ${rate} ${where}. Fair share is ${pct(h.baseline)}%.`
    : `Early sign: wins ${rate} ${where}. Not proven yet.`;
}

/** " From N of M games." when the pods given are a sample of the subject's games. */
const sampleNote = (podsUsed: number, games: number): string =>
  podsUsed < games ? ` From ${podsUsed} of ${games} games.` : "";

/** Pods evidence: exactly these pods, and how many `winsOf` won (with their ids). */
function podsEvidence(pods: readonly PodResult[], winsOf: string, deck?: string): Evidence {
  const won = pods.filter((p) => winnerOf(p) === winsOf);
  const e: Evidence = {
    kind: "pods",
    podIds: ids(pods),
    games: pods.length,
    wins: won.length,
    winsOf,
    wonPodIds: ids(won),
  };
  if (deck !== undefined) e.deck = deck;
  return e;
}

function validateInput(input: MatchupReportInput): void {
  const seen = new Set<string>();
  for (const p of input.pods) {
    if (seen.has(p.podId)) throw new Error(`buildMatchupReport: pod ${p.podId} appears twice in pods`);
    seen.add(p.podId);
  }
  const entries = input.stats.filter((s) => s.deck === input.subject).length;
  if (entries > 1) {
    throw new Error(`buildMatchupReport: stats hold ${entries} entries for ${input.subject}, need at most 1`);
  }
}

function subjectStatsOf(input: MatchupReportInput, subjectPods: readonly PodResult[]): DeckStats | null {
  const found = input.stats.find((s) => s.deck === input.subject);
  if (found) return found;
  if (subjectPods.length === 0) return null;
  return mergeResults(subjectPods).find((s) => s.deck === input.subject) ?? null;
}

/**
 * Fair shares for one opponent: from the draws of the pods the two decks shared when known (`draws` on
 * the record, or input pods covering every shared game); otherwise never below the overall-baseline rule.
 */
export function opponentBaselines(
  rec: HeadToHeadRecord,
  shared: readonly PodResult[],
  overall: number,
): Baselines & { known: boolean } {
  let draws: number | null = rec.draws ?? null;
  if (draws === null && shared.length === rec.games) draws = shared.filter((p) => p.winner === null).length;
  if (draws !== null && rec.games > 0) {
    const b = (1 - draws / rec.games) / POD_SEATS;
    return { beats: b, losesTo: b, known: true };
  }
  return { beats: Math.max(BASELINE_4P, overall), losesTo: Math.min(BASELINE_4P, overall), known: false };
}

interface Measured {
  opponent: string;
  claim: Claim;
  h: HeadToHead;
}

/** Head-to-head claims over the whole family (BH-adjusted), weak ones capped per list. */
function headToHeadClaims(
  subject: string,
  stats: DeckStats,
  subjectPods: readonly PodResult[],
  overall: number,
): { measured: Measured[]; claimed: Set<string>; comparisons: number } {
  const family = Object.entries(stats.vsDeck)
    .filter(([, rec]) => rec.games >= MIN_WEAK_GAMES)
    .map(([opponent, rec]) => {
      const shared = subjectPods.filter((p) => p.seats.includes(opponent));
      const baselines = opponentBaselines(rec, shared, overall);
      return { opponent, rec, shared, baselines, p: testSide(rec.wins, rec.games, baselines).pValue };
    });
  const q = benjaminiHochberg(family.map((f) => f.p));
  const all: Measured[] = [];
  family.forEach((f, i) => {
    const h = classifyHeadToHead(f.rec.wins, f.rec.games, f.baselines, q[i]);
    if (h.strength === null || h.direction === "even") return;
    const evidence: Evidence[] = [
      {
        kind: "stats",
        deck: f.opponent,
        games: f.rec.games,
        wins: f.rec.wins,
        winsOf: subject,
        interval: [h.interval.lo, h.interval.hi],
        baseline: h.baseline,
      },
    ];
    if (f.shared.length > 0) evidence.push(podsEvidence(f.shared, subject, f.opponent));
    all.push({
      opponent: f.opponent,
      h,
      claim: {
        text: measuredText(h, f.rec.wins, f.rec.games, `against ${f.opponent}`),
        evidence,
        strength: h.strength,
        opponent: f.opponent,
      },
    });
  });
  const claimed = new Set(all.map((m) => m.opponent));
  const capped = (["above", "below"] as const).flatMap((dir) => {
    const side = all.filter((m) => m.h.direction === dir);
    const weak = side
      .filter((m) => m.h.strength === "weak")
      .sort((a, b) => a.h.pValue - b.h.pValue || cmpStr(a.opponent, b.opponent))
      .slice(0, MAX_WEAK_CLAIMS);
    return [...side.filter((m) => m.h.strength === "strong"), ...weak];
  });
  return { measured: capped, claimed, comparisons: family.length };
}

function overallClaim(
  subject: string,
  stats: DeckStats,
  subjectPods: readonly PodResult[],
  baseline: number,
): { claim: Claim; direction: "above" | "below" } | null {
  const h = classifyHeadToHead(stats.wins, stats.games, baseline);
  if (h.strength === null || h.direction === "even") return null;
  const evidence: Evidence[] = [
    {
      kind: "stats",
      deck: subject,
      games: stats.games,
      wins: stats.wins,
      winsOf: subject,
      interval: [h.interval.lo, h.interval.hi],
      baseline,
    },
  ];
  if (subjectPods.length > 0) evidence.push(podsEvidence(subjectPods, subject, subject));
  return {
    claim: { text: measuredText(h, stats.wins, stats.games, "overall"), evidence, strength: h.strength },
    direction: h.direction,
  };
}

/** Two-sided 95% t critical values for df 1..30; df > 30 uses 1.96. */
const T_975 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131,
  2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];
const tCritical = (df: number): number => (df >= 1 && df <= 30 ? (T_975[df - 1] as number) : 1.96);

interface TurnSummary {
  n: number;
  mean: number;
  variance: number;
  interval: [number, number];
}

function summarise(turns: readonly number[]): TurnSummary {
  const n = turns.length;
  const mean = turns.reduce((s, x) => s + x, 0) / n;
  const variance = n < 2 ? 0 : turns.reduce((s, x) => s + (x - mean) * (x - mean), 0) / (n - 1);
  const half = n < 2 ? 0 : tCritical(n - 1) * Math.sqrt(variance / n);
  return { n, mean, variance, interval: [mean - half, mean + half] };
}

/**
 * Does the subject win sooner or later than the decks that win its other pods? Welch z on the turns of
 * the input pods: strong needs >= 30 wins on each side, |z| >= 1.96 and a 0.5-turn gap; weak needs >= 5,
 * |z| >= 1.28 and a 1-turn gap. Each mean carries its 95% t interval.
 */
function winSpeedClaim(
  subject: string,
  subjectPods: readonly PodResult[],
  games: number,
): { claim: Claim; faster: boolean } | null {
  const own = subjectPods.filter((p) => winnerOf(p) === subject);
  const other = subjectPods.filter((p) => p.winner !== null && winnerOf(p) !== subject);
  if (own.length < TURN_WEAK.n || other.length < TURN_WEAK.n) return null;
  const a = summarise(own.map((p) => p.turns));
  const b = summarise(other.map((p) => p.turns));
  const diff = a.mean - b.mean;
  const se = Math.sqrt(a.variance / a.n + b.variance / b.n);
  const z = se === 0 ? (diff === 0 ? 0 : Number.POSITIVE_INFINITY) : Math.abs(diff / se);
  const passes = (r: { n: number; z: number; gap: number }): boolean =>
    a.n >= r.n && b.n >= r.n && z >= r.z && Math.abs(diff) >= r.gap;
  const strength = passes(TURN_STRONG) ? "strong" : passes(TURN_WEAK) ? "weak" : null;
  if (strength === null) return null;
  const iv = (s: TurnSummary): string => `(${turn(s.interval[0])}-${turn(s.interval[1])})`;
  const lead = strength === "weak" ? "Early sign: wins" : "Wins";
  const ownEv = { ...podsEvidence(own, subject, subject), meanTurn: a.mean, turnInterval: a.interval };
  const otherEv = { ...podsEvidence(other, OTHER_WINNERS), meanTurn: b.mean, turnInterval: b.interval };
  // Every pod in `other` was won by a deck other than the subject.
  otherEv.wins = other.length;
  otherEv.wonPodIds = ids(other);
  return {
    claim: {
      text:
        `${lead} on turn ${turn(a.mean)} on average ${iv(a)}. ` +
        `Opponents in its pods win on turn ${turn(b.mean)} ${iv(b)}.${sampleNote(subjectPods.length, games)}`,
      evidence: [ownEv, otherEv],
      strength,
    },
    faster: diff < 0,
  };
}

function threatsOf(input: MatchupReportInput, subjectPods: readonly PodResult[], games: number): Threat[] {
  const { subject } = input;
  const byDeck = new Map<string, PodResult[]>();
  for (const p of subjectPods) {
    for (const d of p.seats) {
      if (d === subject) continue;
      const list = byDeck.get(d) ?? [];
      list.push(p);
      byDeck.set(d, list);
    }
  }
  const out: Threat[] = [];
  for (const [deck, shared] of byDeck) {
    const wonPods = shared.filter((p) => winnerOf(p) === deck);
    const won = wonPods.length;
    if (won === 0) continue;
    const share = winRate(won, shared.length);
    const turns = wonPods.map((p) => p.turns);
    const meanWinTurn = turns.reduce((s, x) => s + x, 0) / won;
    const fastestWinTurn = Math.min(...turns);
    const evidence: Evidence[] = [
      { ...podsEvidence(shared, deck, deck), interval: [share.lo, share.hi], meanTurn: meanWinTurn },
    ];
    const rec = input.stats.find((s) => s.deck === deck)?.vsDeck[subject];
    if (rec) {
      const iv = winRate(rec.wins, rec.games);
      evidence.push({
        kind: "stats",
        deck,
        games: rec.games,
        wins: rec.wins,
        winsOf: deck,
        interval: [iv.lo, iv.hi],
      });
    }
    out.push({
      deck,
      pods: shared.length,
      won,
      share,
      meanWinTurn,
      fastestWinTurn,
      text:
        `${deck} won ${won} of ${shared.length} pods with ${subject} (${pct(share.lo)}-${pct(share.hi)}%). ` +
        `Average winning turn ${turn(meanWinTurn)}, fastest ${fastestWinTurn}.${sampleNote(subjectPods.length, games)}`,
      evidence,
    });
  }
  return out.sort(
    (x, y) =>
      y.won - x.won || y.share.p - x.share.p || x.meanWinTurn - y.meanWinTurn || cmpStr(x.deck, y.deck),
  );
}

const roleOnlyNote = (d: string): string => ` No goldfish report for ${d}, so its speed is assumed average.`;

/**
 * Model estimate for the subject in a pod with three copies of `opp`: a model device for a pure
 * head-to-head read (Forge never plays such a pod).
 */
function modelClaim(
  subject: string,
  opp: string,
  fs: DeckFeatures,
  fo: DeckFeatures,
  weights: Weights,
  forge: HeadToHeadRecord | undefined,
  shared: readonly PodResult[],
): { claim: Claim; direction: "above" | "below"; share: number } | null {
  const pod = [fs, fo, fo, fo];
  const out = predictPodOutcome(pod, weights);
  const share = out.win[0] as number;
  const fair = (1 - out.draw) / POD_SEATS;
  const ratio = fair > 0 ? share / fair : 1;
  const direction = ratio >= MODEL_BEATS_RATIO ? "above" : ratio <= MODEL_LOSES_RATIO ? "below" : null;
  if (direction === null) return null;

  const [ts, to] = termValues(pod) as [Record<TermName, number>, Record<TermName, number>];
  const drivers = TERM_NAMES.map((t) => ({ t, gap: weights.coef[t] * (ts[t] - to[t]) }))
    .filter((d) => d.gap !== 0)
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap) || cmpStr(a.t, b.t))
    .slice(0, 2);
  const evidence: Evidence[] = drivers.flatMap(({ t }): Evidence[] => [
    { kind: "feature", deck: subject, feature: t },
    { kind: "feature", deck: opp, feature: t },
  ]);
  if (evidence.length === 0) evidence.push({ kind: "feature", deck: subject });

  let text = `Model estimates ${pct(share)}% wins against ${opp}, fair share ${pct(fair)}%. Not measured in Forge.`;
  if (forge && forge.games > 0) {
    const iv = winRate(forge.wins, forge.games);
    evidence.push({
      kind: "stats",
      deck: opp,
      games: forge.games,
      wins: forge.wins,
      winsOf: subject,
      interval: [iv.lo, iv.hi],
    });
    if (shared.length > 0) evidence.push(podsEvidence(shared, subject, opp));
    text += ` Forge so far: ${plural(forge.wins, "win", "wins")} in ${plural(forge.games, "game", "games")}.`;
  }
  if (fs.roleOnly) text += roleOnlyNote(subject);
  if (fo.roleOnly) text += roleOnlyNote(opp);
  return { claim: { text, evidence, strength: "model-only", opponent: opp }, direction, share };
}

/** Plain description of a term's value for a deck ("more removal than a typical deck (12 cards)"). */
function describeTerm(t: TermName, f: DeckFeatures, value: number): string {
  const up = value > 0;
  const cards = (n: number): string => plural(n, "card", "cards");
  switch (t) {
    case "speed": {
      const k = f.goldfish.killTurn;
      const when = k === null ? "no goldfish kill" : `goldfish kill turn ${k}`;
      return `${up ? "kills faster" : "kills slower"} than a typical deck (${when})`;
    }
    case "commanderSpeed": {
      const c = f.goldfish.commanderTurn;
      return `commander arrives ${up ? "earlier" : "later"} than usual${c === null ? "" : ` (turn ${c})`}`;
    }
    case "consistency": {
      const c = f.goldfish.consistency;
      return `${up ? "steadier" : "shakier"} mana than a typical deck${c === null ? "" : ` (${pct(c)}% by turn 4)`}`;
    }
    case "removal":
      return `${up ? "more" : "less"} removal than a typical deck (${cards(f.counts.removal)})`;
    case "counterspell":
      return `${up ? "more" : "fewer"} counterspells than a typical deck (${cards(f.counts.counterspell)})`;
    case "sweeper":
      return `${up ? "more" : "fewer"} sweepers than a typical deck (${cards(f.counts.sweeper)})`;
    case "tutor":
      return `${up ? "more" : "fewer"} tutors than a typical deck (${cards(f.counts.tutor)})`;
    case "protection":
      return `${up ? "more" : "less"} protection than a typical deck (${cards(f.counts.protection)})`;
    case "bracket":
      return `${up ? "higher" : "lower"} bracket than a typical deck (bracket ${f.bracket})`;
    case "interactionVsPace":
      return `${up ? "more" : "less"} interaction than a typical deck, which matters more at a fast table`;
  }
}

function modelProsCons(
  subject: string,
  fs: DeckFeatures,
  weights: Weights,
): { pros: Claim[]; cons: Claim[] } {
  const terms = explain(fs, weights).filter((c) => Math.abs(c.contribution) >= MODEL_TERM_MIN);
  const make = (c: (typeof terms)[number], plus: boolean): Claim => {
    let text = `Model estimates a ${plus ? "plus" : "minus"}: ${describeTerm(c.feature, fs, c.value)}.`;
    if (fs.roleOnly) text += roleOnlyNote(subject);
    return {
      text,
      evidence: [{ kind: "feature", deck: subject, feature: c.feature }],
      strength: "model-only",
    };
  };
  return {
    pros: terms
      .filter((c) => c.contribution > 0)
      .slice(0, MODEL_TERMS_MAX)
      .map((c) => make(c, true)),
    cons: terms
      .filter((c) => c.contribution < 0)
      .slice(0, MODEL_TERMS_MAX)
      .map((c) => make(c, false)),
  };
}

interface Ranked {
  claim: Claim;
  /** Sort key within a strength: larger effect first. */
  key: number;
}

export function buildMatchupReport(input: MatchupReportInput): MatchupReport {
  validateInput(input);
  const { subject } = input;
  const subjectPods = input.pods.filter((p) => p.seats.includes(subject));
  const stats = subjectStatsOf(input, subjectPods);
  const games = stats?.games ?? 0;
  const drawRate = stats && games > 0 ? stats.draws / games : 0;
  const baseline = (1 - drawRate) / POD_SEATS;

  const beats: Ranked[] = [];
  const losesTo: Ranked[] = [];
  const pros: Claim[] = [];
  const cons: Claim[] = [];

  const h2h = stats
    ? headToHeadClaims(subject, stats, subjectPods, baseline)
    : { measured: [], claimed: new Set<string>(), comparisons: 0 };
  for (const { claim, h } of h2h.measured) {
    if (h.direction === "above") beats.push({ claim, key: -(h.share - h.baseline) });
    else losesTo.push({ claim, key: h.share - h.baseline });
  }

  if (stats) {
    const overall = overallClaim(subject, stats, subjectPods, baseline);
    if (overall) (overall.direction === "above" ? pros : cons).push(overall.claim);
  }
  const speed = winSpeedClaim(subject, subjectPods, games);
  if (speed) (speed.faster ? pros : cons).push(speed.claim);

  const fs = input.features?.get(subject);
  let model: WeightsConfidence | null = null;
  if (fs && input.features) {
    const weights = input.weights ?? DEFAULT_WEIGHTS;
    model = weightsConfidence(weights);
    for (const [opp, fo] of input.features) {
      if (opp === subject || h2h.claimed.has(opp)) continue;
      const forge = stats?.vsDeck[opp];
      if (forge && forge.games >= MIN_CLAIM_GAMES) continue;
      const shared = subjectPods.filter((p) => p.seats.includes(opp));
      const m = modelClaim(subject, opp, fs, fo, weights, forge, shared);
      if (!m) continue;
      if (m.direction === "above") beats.push({ claim: m.claim, key: -m.share });
      else losesTo.push({ claim: m.claim, key: m.share });
    }
    const mpc = modelProsCons(subject, fs, weights);
    pros.push(...mpc.pros);
    cons.push(...mpc.cons);
  }

  const order = (xs: Ranked[]): Claim[] =>
    xs
      .sort(
        (a, b) =>
          strengthRank[a.claim.strength] - strengthRank[b.claim.strength] ||
          a.key - b.key ||
          cmpStr(a.claim.opponent ?? "", b.claim.opponent ?? ""),
      )
      .map((x) => x.claim);
  const byStrength = (xs: Claim[]): Claim[] =>
    xs
      .map((c, i) => ({ c, i }))
      .sort((a, b) => strengthRank[a.c.strength] - strengthRank[b.c.strength] || a.i - b.i)
      .map((x) => x.c);

  return {
    subject,
    games,
    winRate: stats?.winRate ?? winRate(0, 0),
    drawRate,
    baseline,
    podsUsed: subjectPods.length,
    comparisons: h2h.comparisons,
    beats: order(beats),
    losesTo: order(losesTo),
    pros: byStrength(pros),
    cons: byStrength(cons),
    threats: threatsOf(input, subjectPods, games),
    model,
  };
}

/**
 * Broken report rules, as readable lines (empty = honest): a claim or threat without evidence, a pod id
 * not in the input, a deck absent from the input, evidence whose pod lists disagree with its counts, a
 * model-only claim not worded as an estimate, or a measured claim worded as one. For tests and the gate
 * check (F10: every claim links to its data).
 */
export function reportProblems(report: MatchupReport, input: MatchupReportInput): string[] {
  const podIds = new Set(input.pods.map((p) => p.podId));
  const decks = new Set<string>([input.subject]);
  for (const s of input.stats) {
    decks.add(s.deck);
    for (const k of Object.keys(s.vsDeck)) decks.add(k);
  }
  for (const p of input.pods) for (const d of p.seats) decks.add(d);
  for (const k of input.features?.keys() ?? []) decks.add(k);

  const problems: string[] = [];
  const checkEvidence = (text: string, e: Evidence): void => {
    for (const id of [...(e.podIds ?? []), ...(e.wonPodIds ?? [])]) {
      if (!podIds.has(id)) problems.push(`"${text}" links pod ${id}, which is not in the input`);
    }
    if (e.deck !== undefined && !decks.has(e.deck)) {
      problems.push(`"${text}" names deck ${e.deck}, which is not in the input`);
    }
    if (e.winsOf !== undefined && e.winsOf !== OTHER_WINNERS && !decks.has(e.winsOf)) {
      problems.push(`"${text}" counts wins of ${e.winsOf}, which is not in the input`);
    }
    if (e.podIds && e.games !== undefined && e.podIds.length !== e.games) {
      problems.push(`"${text}" lists ${e.podIds.length} pods for ${e.games} games`);
    }
    if (e.wonPodIds && e.wins !== undefined && e.wonPodIds.length !== e.wins) {
      problems.push(`"${text}" lists ${e.wonPodIds.length} won pods for ${e.wins} wins`);
    }
    if (e.wonPodIds && e.podIds) {
      const all = new Set(e.podIds);
      if (e.wonPodIds.some((id) => !all.has(id))) problems.push(`"${text}" has won pods outside its pods`);
    }
  };
  const check = (
    text: string,
    evidence: readonly Evidence[],
    strength?: ClaimStrength,
    opponent?: string,
  ) => {
    if (evidence.length === 0) problems.push(`"${text}" has no evidence`);
    for (const e of evidence) checkEvidence(text, e);
    if (opponent !== undefined && !decks.has(opponent)) {
      problems.push(`"${text}" is about deck ${opponent}, which is not in the input`);
    }
    if (strength === "model-only" && !text.startsWith("Model estimates")) {
      problems.push(`"${text}" is model-only: it must be worded as model estimates`);
    }
    if (strength !== undefined && strength !== "model-only" && /model estimates/i.test(text)) {
      problems.push(`"${text}" is measured but worded as model estimates`);
    }
  };
  for (const c of [...report.beats, ...report.losesTo, ...report.pros, ...report.cons]) {
    check(c.text, c.evidence, c.strength, c.opponent);
  }
  for (const t of report.threats) check(t.text, t.evidence, undefined, t.deck);
  return problems;
}
