/**
 * Matchup report (F10) for one subject deck: who it beats, who beats it, pros and cons, and a ranked
 * threat list, from Forge results (`DeckStats` + `PodResult`) and, where Forge is thin, the matchup model.
 * Every statement carries `evidence` that points at the data behind it; the page turns that into expanders
 * and replay links.
 *
 * Rules (each pinned by report.test.ts):
 * - Baseline: the fair share of wins is draw-adjusted, `(1 - drawRate) / 4`, where drawRate is the share
 *   of the subject's games that ended with no winner.
 * - A measured "beats X" / "loses to X" claim is `strong` only with >= MIN_CLAIM_GAMES (30) games against X,
 *   a Wilson interval clear of the baseline on the claimed side, AND an exact binomial p < 0.05
 *   (`compareToBaseline`; Wilson alone lets 3 wins of 4 through at p = 0.051). It is `weak` (worded
 *   "Early sign", "Not proven yet") with >= MIN_WEAK_GAMES games and p < WEAK_P on the claimed side, and
 *   omitted otherwise. The overall win rate pro/con follows the same rule.
 * - Model claims are made only for opponents with fewer than MIN_CLAIM_GAMES Forge games against the subject
 *   and no measured claim; they are `model-only`, start with "Model estimates" and say "Not measured in
 *   Forge". A role-only deck (no goldfish report, so scored at reference speed) is named in the text.
 *   Measured claims never use the words "model estimates".
 * - `threats` rank opponents by how many pods that included the subject they won, then by share, then by
 *   mean winning turn; each carries its winning turns and the ids of the pods it won.
 * - Every claim and threat has >= 1 evidence item; every pod id in evidence is an input pod; every deck
 *   named (in text or evidence) comes from the input. Cards are never named. `reportProblems` checks this.
 */
import { compareToBaseline, mergeResults, winRate } from "../gauntlet/stats.ts";
import type { DeckStats, PodResult, WinRate } from "../gauntlet/types.ts";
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
/** Games needed before a lopsided but unproven result is shown as a `weak` "early sign". */
export const MIN_WEAK_GAMES = 10;
/** Exact two-sided p-value a strong claim must beat. */
export const STRONG_P = 0.05;
/** Exact two-sided p-value under which a small sample is shown as a weak sign. */
export const WEAK_P = 0.2;
/** Seats in a Commander pod, for the fair share. */
export const POD_SEATS = 4;
/** Model claims need the estimate this far from the model's fair share (ratio), either way. */
export const MODEL_BEATS_RATIO = 1.25;
export const MODEL_LOSES_RATIO = 0.8;
/** Model pros/cons: terms that move log-strength at least this much, at most this many per side. */
export const MODEL_TERM_MIN = 0.1;
export const MODEL_TERMS_MAX = 3;
/** Wins needed on each side before mean winning turns are compared (weak needs fewer). */
const TURN_STRONG_N = 10;
const TURN_WEAK_N = 5;

export type ClaimStrength = "strong" | "weak" | "model-only";

export interface Evidence {
  /** pods: links to games; stats: Forge totals; feature: a matchup-model term of a deck. */
  kind: "pods" | "stats" | "feature";
  /** Ids of input pods behind the claim (replay links). */
  podIds?: string[];
  /** The deck this evidence is about: the opponent for head-to-head, else the deck named. */
  deck?: string;
  games?: number;
  wins?: number;
  /** Wilson 95% interval of wins / games. */
  interval?: [number, number];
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
  /** Pods that included the subject and this deck. */
  pods: number;
  /** Of those, pods this deck won. */
  won: number;
  share: WinRate;
  meanWinTurn: number | null;
  fastestWinTurn: number | null;
  text: string;
  evidence: Evidence[];
}

export interface MatchupReport {
  subject: string;
  games: number;
  winRate: WinRate;
  /** Share of the subject's games with no winner. */
  drawRate: number;
  /** Draw-adjusted fair share of wins, (1 - drawRate) / 4. */
  baseline: number;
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

export interface HeadToHead {
  strength: "strong" | "weak" | null;
  direction: "above" | "below" | "even";
  pValue: number;
  interval: WinRate;
}

/** The claim rule for `wins` of `games` against a fair share `baseline` (see the module comment). */
export function classifyHeadToHead(wins: number, games: number, baseline: number): HeadToHead {
  const c = compareToBaseline(wins, games, baseline);
  const { direction, pValue, interval } = c;
  const clear = direction === "above" ? interval.lo > baseline : interval.hi < baseline;
  let strength: HeadToHead["strength"] = null;
  if (direction !== "even") {
    if (games >= MIN_CLAIM_GAMES && clear && pValue < STRONG_P) strength = "strong";
    else if (games >= MIN_WEAK_GAMES && pValue < WEAK_P) strength = "weak";
  }
  return { strength, direction, pValue, interval };
}

const pct = (x: number): number => Math.round(x * 100);
const turn = (x: number): string => x.toFixed(1);
const rateText = (wins: number, games: number, iv: WinRate): string =>
  `${pct(games === 0 ? 0 : wins / games)}% of ${games} games (${pct(iv.lo)}-${pct(iv.hi)}%)`;
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const strengthRank: Record<ClaimStrength, number> = { strong: 0, weak: 1, "model-only": 2 };

function measuredText(h: HeadToHead, wins: number, games: number, where: string, baseline: number): string {
  const rate = rateText(wins, games, h.interval);
  return h.strength === "strong"
    ? `Wins ${rate} ${where}. Fair share is ${pct(baseline)}%.`
    : `Early sign: wins ${rate} ${where}. Not proven yet.`;
}

function subjectPodsOf(pods: readonly PodResult[], subject: string): PodResult[] {
  return pods.filter((p) => p.seats.includes(subject));
}

function subjectStatsOf(input: MatchupReportInput, subjectPods: readonly PodResult[]): DeckStats | null {
  const found = input.stats.find((s) => s.deck === input.subject);
  if (found) return found;
  if (subjectPods.length === 0) return null;
  return mergeResults(subjectPods).find((s) => s.deck === input.subject) ?? null;
}

/** Measured head-to-head claims, keyed by opponent. */
function headToHeadClaims(
  input: MatchupReportInput,
  stats: DeckStats,
  subjectPods: readonly PodResult[],
  baseline: number,
): Map<string, { claim: Claim; direction: "above" | "below"; p: number }> {
  const out = new Map<string, { claim: Claim; direction: "above" | "below"; p: number }>();
  for (const [opp, rec] of Object.entries(stats.vsDeck)) {
    const h = classifyHeadToHead(rec.wins, rec.games, baseline);
    if (h.strength === null || h.direction === "even") continue;
    const shared = subjectPods.filter((p) => p.seats.includes(opp));
    const evidence: Evidence[] = [
      {
        kind: "stats",
        deck: opp,
        games: rec.games,
        wins: rec.wins,
        interval: [h.interval.lo, h.interval.hi],
      },
    ];
    if (shared.length > 0) evidence.push(podsEvidence(shared, input.subject, opp));
    out.set(opp, {
      claim: {
        text: measuredText(h, rec.wins, rec.games, `against ${opp}`, baseline),
        evidence,
        strength: h.strength,
        opponent: opp,
      },
      direction: h.direction,
      p: h.interval.p,
    });
  }
  return out;
}

/** Pods evidence: the pods, how many there were and how many `winnerDeck` won. */
function podsEvidence(pods: readonly PodResult[], winnerDeck: string, deck?: string): Evidence {
  const wins = pods.filter((p) => p.winner !== null && p.seats[p.winner] === winnerDeck).length;
  const e: Evidence = { kind: "pods", podIds: pods.map((p) => p.podId), games: pods.length, wins };
  if (deck !== undefined) e.deck = deck;
  return e;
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
      interval: [h.interval.lo, h.interval.hi],
    },
  ];
  if (subjectPods.length > 0) evidence.push(podsEvidence(subjectPods, subject, subject));
  return {
    claim: {
      text: measuredText(h, stats.wins, stats.games, "overall", baseline),
      evidence,
      strength: h.strength,
    },
    direction: h.direction,
  };
}

const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
const variance = (xs: readonly number[], m: number): number =>
  xs.length < 2 ? 0 : xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1);

/** Does the subject win sooner or later than the decks that win its other pods? (Welch z on turns.) */
function winSpeedClaim(
  subject: string,
  subjectPods: readonly PodResult[],
): { claim: Claim; faster: boolean } | null {
  const own = subjectPods.filter((p) => p.winner !== null && p.seats[p.winner] === subject);
  const other = subjectPods.filter((p) => p.winner !== null && p.seats[p.winner] !== subject);
  if (own.length < TURN_WEAK_N || other.length < TURN_WEAK_N) return null;
  const a = own.map((p) => p.turns);
  const b = other.map((p) => p.turns);
  const ma = mean(a);
  const mb = mean(b);
  const diff = ma - mb;
  const se = Math.sqrt(variance(a, ma) / a.length + variance(b, mb) / b.length);
  const significant = se === 0 ? diff !== 0 : Math.abs(diff / se) >= 1.96;
  let strength: "strong" | "weak" | null = null;
  if (own.length >= TURN_STRONG_N && other.length >= TURN_STRONG_N && significant && Math.abs(diff) >= 0.5) {
    strength = "strong";
  } else if (Math.abs(diff) >= 1) strength = "weak";
  if (strength === null) return null;
  const lead = strength === "weak" ? "Early sign: wins" : "Wins";
  return {
    claim: {
      text: `${lead} on turn ${turn(ma)} on average. Opponents in its pods win on turn ${turn(mb)}.`,
      evidence: [podsEvidence(own, subject, subject), podsEvidence(other, subject)],
      strength,
    },
    faster: diff < 0,
  };
}

function threatsOf(subject: string, subjectPods: readonly PodResult[]): Threat[] {
  const byDeck = new Map<string, { pods: number; wonPods: PodResult[] }>();
  for (const p of subjectPods) {
    for (const d of p.seats) {
      if (d === subject) continue;
      const t = byDeck.get(d) ?? { pods: 0, wonPods: [] };
      t.pods++;
      if (p.winner !== null && p.seats[p.winner] === d) t.wonPods.push(p);
      byDeck.set(d, t);
    }
  }
  const out: Threat[] = [];
  for (const [deck, t] of byDeck) {
    const won = t.wonPods.length;
    if (won === 0) continue;
    const share = winRate(won, t.pods);
    const turns = t.wonPods.map((p) => p.turns);
    const meanWinTurn = mean(turns);
    const fastestWinTurn = Math.min(...turns);
    out.push({
      deck,
      pods: t.pods,
      won,
      share,
      meanWinTurn,
      fastestWinTurn,
      text:
        `${deck} won ${won} of ${t.pods} pods with ${subject} (${pct(share.lo)}-${pct(share.hi)}%). ` +
        `Average winning turn ${turn(meanWinTurn)}, fastest ${fastestWinTurn}.`,
      evidence: [{ kind: "pods", deck, podIds: t.wonPods.map((p) => p.podId), games: t.pods, wins: won }],
    });
  }
  return out.sort(
    (x, y) =>
      y.won - x.won ||
      y.share.p - x.share.p ||
      (x.meanWinTurn ?? 0) - (y.meanWinTurn ?? 0) ||
      (x.deck < y.deck ? -1 : x.deck > y.deck ? 1 : 0),
  );
}

const roleOnlyNote = (d: string): string => ` No goldfish report for ${d}, so its speed is assumed average.`;

/** Model estimate for the subject in a pod with three copies of `opp` (a pure head-to-head read). */
function modelClaim(
  subject: string,
  opp: string,
  fs: DeckFeatures,
  fo: DeckFeatures,
  weights: Weights,
  forge: { games: number; wins: number } | undefined,
  shared: readonly PodResult[],
): { claim: Claim; direction: "above" | "below" } | null {
  const pod = [fs, fo, fo, fo];
  const out = predictPodOutcome(pod, weights);
  const p = out.win[0] as number;
  const fair = (1 - out.draw) / POD_SEATS;
  const ratio = fair > 0 ? p / fair : 1;
  const direction = ratio >= MODEL_BEATS_RATIO ? "above" : ratio <= MODEL_LOSES_RATIO ? "below" : null;
  if (direction === null) return null;

  const [ts, to] = termValues(pod) as [Record<TermName, number>, Record<TermName, number>];
  const drivers = TERM_NAMES.map((t) => ({ t, gap: weights.coef[t] * (ts[t] - to[t]) }))
    .filter((d) => d.gap !== 0)
    .sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap) || (a.t < b.t ? -1 : 1))
    .slice(0, 2);
  const evidence: Evidence[] = drivers.flatMap(({ t }): Evidence[] => [
    { kind: "feature", deck: subject, feature: t },
    { kind: "feature", deck: opp, feature: t },
  ]);
  if (evidence.length === 0) evidence.push({ kind: "feature", deck: subject });

  let text = `Model estimates ${pct(p)}% wins against ${opp}, fair share ${pct(fair)}%. Not measured in Forge.`;
  if (forge && forge.games > 0) {
    const iv = winRate(forge.wins, forge.games);
    evidence.push({
      kind: "stats",
      deck: opp,
      games: forge.games,
      wins: forge.wins,
      interval: [iv.lo, iv.hi],
    });
    if (shared.length > 0) evidence.push(podsEvidence(shared, subject, opp));
    text += ` Forge so far: ${plural(forge.wins, "win", "wins")} in ${plural(forge.games, "game", "games")}.`;
  }
  if (fs.roleOnly) text += roleOnlyNote(subject);
  if (fo.roleOnly) text += roleOnlyNote(opp);
  return { claim: { text, evidence, strength: "model-only", opponent: opp }, direction };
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

export function buildMatchupReport(input: MatchupReportInput): MatchupReport {
  const { subject } = input;
  const subjectPods = subjectPodsOf(input.pods, subject);
  const stats = subjectStatsOf(input, subjectPods);
  const games = stats?.games ?? 0;
  const drawRate = stats && games > 0 ? stats.draws / games : 0;
  const baseline = (1 - drawRate) / POD_SEATS;

  const beats: { claim: Claim; key: number }[] = [];
  const losesTo: { claim: Claim; key: number }[] = [];
  const pros: Claim[] = [];
  const cons: Claim[] = [];

  const measured = stats ? headToHeadClaims(input, stats, subjectPods, baseline) : new Map();
  for (const { claim, direction, p } of measured.values()) {
    if (direction === "above") beats.push({ claim, key: -p });
    else losesTo.push({ claim, key: p });
  }

  if (stats) {
    const overall = overallClaim(subject, stats, subjectPods, baseline);
    if (overall) (overall.direction === "above" ? pros : cons).push(overall.claim);
  }
  const speed = winSpeedClaim(subject, subjectPods);
  if (speed) (speed.faster ? pros : cons).push(speed.claim);

  const fs = input.features?.get(subject);
  let model: WeightsConfidence | null = null;
  if (fs && input.features) {
    const weights = input.weights ?? DEFAULT_WEIGHTS;
    model = weightsConfidence(weights);
    for (const [opp, fo] of input.features) {
      if (opp === subject || measured.has(opp)) continue;
      const forge = stats?.vsDeck[opp];
      if (forge && forge.games >= MIN_CLAIM_GAMES) continue;
      const shared = subjectPods.filter((p) => p.seats.includes(opp));
      const m = modelClaim(subject, opp, fs, fo, weights, forge, shared);
      if (!m) continue;
      const p = predictPodOutcome([fs, fo, fo, fo], weights).win[0] as number;
      if (m.direction === "above") beats.push({ claim: m.claim, key: -p });
      else losesTo.push({ claim: m.claim, key: p });
    }
    const mpc = modelProsCons(subject, fs, weights);
    pros.push(...mpc.pros);
    cons.push(...mpc.cons);
  }

  const order = (xs: { claim: Claim; key: number }[]): Claim[] =>
    xs
      .sort(
        (a, b) =>
          strengthRank[a.claim.strength] - strengthRank[b.claim.strength] ||
          a.key - b.key ||
          ((a.claim.opponent ?? "") < (b.claim.opponent ?? "") ? -1 : 1),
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
    beats: order(beats),
    losesTo: order(losesTo),
    pros: byStrength(pros),
    cons: byStrength(cons),
    threats: threatsOf(subject, subjectPods),
    model,
  };
}

/**
 * Broken report rules, as readable lines (empty = honest): a claim or threat without evidence, a pod id
 * not in the input, a deck absent from the input, a model-only claim not worded as an estimate, or a
 * measured claim worded as one. For tests and the gate check (F10: every claim links to its data).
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
  const check = (
    text: string,
    evidence: readonly Evidence[],
    strength?: ClaimStrength,
    opponent?: string,
  ) => {
    if (evidence.length === 0) problems.push(`"${text}" has no evidence`);
    for (const e of evidence) {
      for (const id of e.podIds ?? []) {
        if (!podIds.has(id)) problems.push(`"${text}" links pod ${id}, which is not in the input`);
      }
      if (e.deck !== undefined && !decks.has(e.deck)) {
        problems.push(`"${text}" names deck ${e.deck}, which is not in the input`);
      }
    }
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
