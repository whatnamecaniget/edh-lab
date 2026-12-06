/**
 * Goldfish play-policy search (T-113). For one compiled deck, searches `Policy` (policy.ts) for the lowest
 * mean objective per game: the turn the deck's plan is online (every commander cast, or a combo assembled,
 * whichever is first; never = maxTurns + 1) minus `manaWeight` per mana spent over the game.
 *
 * Deviation from the card (T-113 asks for the median turn): the search minimises the MEAN key turn (plus the
 * mana term). The median is a whole turn and moves only when half the games move across a turn boundary, so
 * it cannot rank policies that differ by a few percent of games; the mean is smooth and its paired
 * differences have usable intervals. The median is still reported (`Distribution.keyTurn.median`); see
 * docs/goldfish-notes.md.
 *
 * Stages: random search (the default policy included), local refinement (steepest descent over ±1 steps of
 * one field at a time) and a tie prune (a field goes back to its default when that scores as well), all on
 * SELECTION games; then an ablation prune on ABLATION games: a changed field is kept only if putting it back
 * to its default makes the paired score worse by more than `pruneMargin` standard errors. The pruned
 * winner and the default policy are then played on HELD-OUT games, and only those numbers are reported.
 *
 * Seeds: game i of a run seeded `seed` plays with its own generator, `createRng(deriveSeed(seed, i))`, so
 * every policy meets the same shuffles (common random numbers: differences between policies are paired).
 * Selection games are i in [0, 2^30), ablation games [ABLATION_FIRST = 2^30, 2^31), held-out games
 * [HELD_OUT_FIRST = 2^31, 2^32). `deriveSeed(seed, ·)` is one-to-one on 32-bit indices, so the three sets
 * of seeds never meet. A second run with the same `seed` replays the same held-out games: give each run its
 * own seed (the workflow uses the run id) so a rerun's report is not on games an earlier choice was made on.
 *
 * Claim: the tuned policy is published only when, on held-out games, (1) the 95% interval of the paired
 * objective difference (tuned − default) lies entirely below zero, (2) its mean gain is at least
 * `minEffect`, and (3) the key turn is not worse: the mean paired key-turn difference is ≤ 0. The key-turn
 * and mana differences are reported separately, each with its interval, so a trade-off is visible.
 */
import { createGameState, playGame } from "./engine.ts";
import {
  changedParams,
  DEFAULT_POLICY,
  normalisePolicy,
  POLICY_PARAMS,
  type Policy,
  type PolicyKey,
  policyKey,
  withPolicy,
} from "./policy.ts";
import { type Accumulator, addGame, createAccumulator, type GoldfishReport, toReport } from "./report.ts";
import { createRng, deriveSeed, type Rng } from "./rng.ts";
import { resolveOptions } from "./run.ts";
import {
  type CompiledDeck,
  createGameRecord,
  type GameRecord,
  type GoldfishOptions,
  resetGameRecord,
} from "./types.ts";

/** Index of the first ablation game (2^30): selection games stay below it. */
export const ABLATION_FIRST = 0x40000000;
/** Index of the first held-out game (2^31): selection and ablation games stay below it. */
export const HELD_OUT_FIRST = 0x80000000;
const Z = 1.96;

export interface Objective {
  /**
   * Turns of the objective per mana spent over the game (0.05: 20 mana spent = one turn earlier; why 0.05
   * and not 0.01: docs/goldfish-notes.md, "Play-policy search").
   */
  manaWeight: number;
}

export const DEFAULT_OBJECTIVE: Readonly<Objective> = Object.freeze({ manaWeight: 0.05 });

/**
 * The turn the deck's plan is online: every commander has been cast, or a combo was assembled, whichever
 * came first; `maxTurns + 1` when neither happened.
 */
export function keyTurn(rec: GameRecord, maxTurns: number): number {
  let commanders = rec.commanderTurn.length > 0 ? 0 : maxTurns + 1;
  for (let c = 0; c < rec.commanderTurn.length; c++) {
    const t = rec.commanderTurn[c] as number;
    commanders = t === 0 ? maxTurns + 1 : Math.max(commanders, t);
  }
  const combo = rec.comboTurn === 0 ? maxTurns + 1 : rec.comboTurn;
  return Math.min(commanders, combo);
}

function manaSpent(rec: GameRecord): number {
  let m = 0;
  for (let i = 0; i < rec.manaSpent.length; i++) m += rec.manaSpent[i] as number;
  return m;
}

/** One game's objective (lower is better). */
export function gameScore(rec: GameRecord, maxTurns: number, objective: Readonly<Objective>): number {
  return keyTurn(rec, maxTurns) - objective.manaWeight * manaSpent(rec);
}

export interface PlayedGames {
  /** Objective per game, in game order. */
  scores: Float64Array;
  keyTurns: Uint8Array;
  manaSpent: Float64Array;
  acc: Accumulator;
}

/**
 * Plays games `first`, `first + 1`, …, `first + games − 1` of a run seeded `seed` with `policy`; game i
 * uses `createRng(deriveSeed(seed, i))`. `opts` gives the turns, opponents and so on (its `games`, `seed`
 * and `mulligan` are not read; the mulligan comes from the policy, `freeFirst` from `opts`).
 */
export function playPolicy(
  deck: CompiledDeck,
  policy: Readonly<Policy>,
  opts: GoldfishOptions,
  seed: number,
  first: number,
  games: number,
  objective: Readonly<Objective> = DEFAULT_OBJECTIVE,
): PlayedGames {
  const o = withPolicy(opts, policy);
  const state = createGameState(deck, o, policy);
  const rec = createGameRecord(o.maxTurns, deck.commanders.length);
  const acc = createAccumulator(deck, o.maxTurns);
  const scores = new Float64Array(games);
  const keyTurns = new Uint8Array(games);
  const spent = new Float64Array(games);
  for (let g = 0; g < games; g++) {
    resetGameRecord(rec);
    playGame(deck, o, createRng(deriveSeed(seed, (first + g) >>> 0)), state, rec);
    addGame(acc, rec);
    const k = keyTurn(rec, o.maxTurns);
    const m = manaSpent(rec);
    keyTurns[g] = k;
    spent[g] = m;
    scores[g] = k - objective.manaWeight * m;
  }
  return { scores, keyTurns, manaSpent: spent, acc };
}

const mean = (a: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] as number;
  return a.length > 0 ? s / a.length : 0;
};

export interface Interval {
  mean: number;
  /** Standard error of the mean. */
  se: number;
  lo: number;
  hi: number;
}

/** Mean of `after − before` per game with a 95% normal interval (paired; the arrays have equal length). */
export function pairedInterval(before: ArrayLike<number>, after: ArrayLike<number>): Interval {
  const n = Math.min(before.length, after.length);
  if (n === 0) return { mean: 0, se: 0, lo: 0, hi: 0 };
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (after[i] as number) - (before[i] as number);
  const m = sum / n;
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const d = (after[i] as number) - (before[i] as number) - m;
    ss += d * d;
  }
  const se = n > 1 ? Math.sqrt(ss / (n - 1) / n) : Number.POSITIVE_INFINITY;
  return { mean: m, se, lo: m - Z * se, hi: m + Z * se };
}

/**
 * The objective part of the claim: the whole interval is below zero and the mean gain is at least
 * `minEffect`.
 */
export const isImprovement = (d: Pick<Interval, "mean" | "lo" | "hi">, minEffect = 0): boolean =>
  d.hi < 0 && -d.mean >= minEffect;

/**
 * The full claim (see the module comment): the objective improves (`isImprovement`) and the key turn is not
 * worse on average (mean paired key-turn difference ≤ 0), so a gain in mana spent never buys a later plan.
 */
export const claimImprovement = (
  objective: Pick<Interval, "mean" | "lo" | "hi">,
  keyTurn: Pick<Interval, "mean">,
  minEffect: number,
): boolean => isImprovement(objective, minEffect) && keyTurn.mean <= 0;

export interface Distribution {
  /** Mean objective per game (lower is better). */
  objective: number;
  keyTurn: {
    /** First turn by which at least half the games had the plan online; null when not within maxTurns. */
    median: number | null;
    /** Mean, never counted as maxTurns + 1. */
    mean: number;
    /** Share of games online by the end of turn t (index t − 1). */
    byTurn: number[];
  };
  /** Mean mana spent per game over all turns. */
  manaSpent: number;
  /** The full goldfish report of these games. */
  report: GoldfishReport;
}

function distribution(played: PlayedGames, maxTurns: number): Distribution {
  const n = played.keyTurns.length;
  const counts = new Array<number>(maxTurns).fill(0);
  for (let g = 0; g < n; g++) {
    const k = played.keyTurns[g] as number;
    if (k >= 1 && k <= maxTurns) counts[k - 1] = (counts[k - 1] as number) + 1;
  }
  let cum = 0;
  const byTurn = counts.map((c) => {
    cum += c;
    return n > 0 ? cum / n : 0;
  });
  const i = byTurn.findIndex((p) => p >= 0.5);
  return {
    objective: mean(played.scores),
    keyTurn: { median: i < 0 ? null : i + 1, mean: mean(played.keyTurns), byTurn },
    manaSpent: mean(played.manaSpent),
    report: toReport(played.acc),
  };
}

export interface TuneConfig {
  /** Base seed of every game (selection and held-out) and of the random candidates. */
  seed: number;
  /** Random policies tried besides the default (stage 1). */
  candidates: number;
  /** Selection games per policy in stage 1 (games 0 … selectGames − 1). */
  selectGames: number;
  /** Selection games per policy in the refinement (games 0 … refineGames − 1). */
  refineGames: number;
  /** Most refinement steps. */
  refineRounds: number;
  /** Ablation games per policy in the ablation prune (games ABLATION_FIRST …). */
  ablationGames: number;
  /** A changed field survives the ablation prune only if it helps by more than this many standard errors. */
  pruneMargin: number;
  /** Held-out games for the final comparison (games HELD_OUT_FIRST …). */
  heldOutGames: number;
  /** Smallest mean held-out gain (objective units, turns) that counts as an improvement. */
  minEffect: number;
  objective: Objective;
  /** Turns, opponents and so on (`games`, `seed` and `mulligan` are ignored). */
  options: Partial<GoldfishOptions>;
}

export const DEFAULT_TUNE: Readonly<TuneConfig> = Object.freeze({
  seed: 1,
  candidates: 40,
  selectGames: 1000,
  refineGames: 3000,
  refineRounds: 10,
  ablationGames: 3000,
  pruneMargin: 2,
  heldOutGames: 10_000,
  minEffect: 0.02,
  objective: DEFAULT_OBJECTIVE,
  options: {},
});

export interface TuneResult {
  /** The policy to play: `tuned` when it improved on held-out games, else the default. */
  policy: Policy;
  /** The search's winner on the selection games. */
  tuned: Policy;
  /** Fields of `tuned` that differ from the default. */
  changed: PolicyKey[];
  /** `claimImprovement` on the held-out games (objective below zero by ≥ minEffect, key turn not worse). */
  improved: boolean;
  objective: Objective & { maxTurns: number; minEffect: number; description: string };
  /** How the search ran (how many policies were tried); no selection results, on purpose. */
  search: {
    seed: number;
    tried: number;
    candidates: number;
    selectGames: number;
    refineGames: number;
    refineSteps: number;
    ablationGames: number;
    /** Fields of the refined policy put back to their default by the ablation prune. */
    pruned: PolicyKey[];
  };
  /** Default (before) and tuned (after) on the held-out games. */
  heldOut: {
    games: number;
    seed: number;
    /** Game indices [first, first + games): never used by the search. */
    first: number;
    before: Distribution;
    after: Distribution;
    /** Objective per game, after − before (negative = better), mean and 95% interval. */
    difference: Interval;
    /** Key turn per game, after − before (negative = earlier), mean and 95% interval. */
    keyTurnDifference: Interval;
    /** Mana spent per game, after − before (positive = more mana spent), mean and 95% interval. */
    manaDifference: Interval;
    /** The trade-off in one plain sentence. */
    tradeOff: string;
  };
}

function randomPolicy(rng: Rng): Policy {
  const p = { ...DEFAULT_POLICY };
  for (const { key, min, max } of POLICY_PARAMS) p[key] = min + rng.int(max - min + 1);
  return normalisePolicy(p);
}

/** Policies one step away: one field ±1 within its range. */
function neighbours(p: Readonly<Policy>): Policy[] {
  const out: Policy[] = [];
  const seen = new Set<string>([policyKey(p)]);
  for (const { key, min, max } of POLICY_PARAMS) {
    for (const step of [-1, 1]) {
      const v = p[key] + step;
      if (v < min || v > max) continue;
      const q = normalisePolicy({ ...p, [key]: v });
      const k = policyKey(q);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(q);
    }
  }
  return out;
}

/** Lower score first; on a tie the policy closer to the default (fewer changed fields), then the earlier. */
function better(a: { score: number; p: Policy }, b: { score: number; p: Policy }): boolean {
  if (a.score !== b.score) return a.score < b.score;
  return changedParams(a.p).length < changedParams(b.p).length;
}

const signed = (x: number, d: number): string => `${x > 0 ? "+" : ""}${x.toFixed(d)}`;
const range = (i: Interval, d: number): string =>
  `${signed(i.mean, d)} (95% CI ${signed(i.lo, d)} to ${signed(i.hi, d)})`;

function tradeOff(keyTurnD: Interval, manaD: Interval): string {
  const turn = keyTurnD.hi < 0 ? "earlier" : keyTurnD.lo > 0 ? "later" : "not clearly different";
  const mana = manaD.lo > 0 ? "more" : manaD.hi < 0 ? "less" : "about the same";
  return `Plan online ${turn}: ${range(keyTurnD, 3)} turns per game; ${mana} mana spent: ${range(manaD, 2)} per game.`;
}

/** Searches a policy for `deck` and reports it against the default on held-out games. */
export function tunePolicy(deck: CompiledDeck, config: Partial<TuneConfig> = {}): TuneResult {
  const cfg: TuneConfig = { ...DEFAULT_TUNE, ...config };
  const seed = cfg.seed >>> 0;
  const opts = resolveOptions({ ...cfg.options, games: 1, seed });
  const maxTurns = opts.maxTurns;
  const span = ABLATION_FIRST; // games per seed range
  const selectGames = Math.max(1, Math.min(Math.floor(cfg.selectGames), span));
  const refineGames = Math.max(1, Math.min(Math.floor(cfg.refineGames), span));
  const ablationGames = Math.max(2, Math.min(Math.floor(cfg.ablationGames), span));
  const heldOutGames = Math.max(2, Math.min(Math.floor(cfg.heldOutGames), HELD_OUT_FIRST));
  const tried = new Set<string>();
  const cache = new Map<string, number>();
  const score = (p: Policy, games: number): number => {
    const key = `${games}|${policyKey(p)}`;
    tried.add(policyKey(p));
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const s = mean(playPolicy(deck, p, opts, seed, 0, games, cfg.objective).scores);
    cache.set(key, s);
    return s;
  };

  // Stage 1: random search, the default first.
  const rng = createRng(deriveSeed(seed ^ 0x5eed, 0xffffffff));
  const pool: Policy[] = [normalisePolicy(DEFAULT_POLICY)];
  const keys = new Set(pool.map(policyKey));
  for (let attempt = 0; pool.length < cfg.candidates + 1 && attempt < cfg.candidates * 20; attempt++) {
    const p = randomPolicy(rng);
    const k = policyKey(p);
    if (keys.has(k)) continue;
    keys.add(k);
    pool.push(p);
  }
  let best = { p: pool[0] as Policy, score: score(pool[0] as Policy, selectGames) };
  for (const p of pool.slice(1)) {
    const c = { p, score: score(p, selectGames) };
    if (better(c, best)) best = c;
  }

  // Stage 2: local refinement on more selection games, from the better of the stage-1 winner and the default.
  const def = { p: pool[0] as Policy, score: score(pool[0] as Policy, refineGames) };
  let current = { p: best.p, score: score(best.p, refineGames) };
  if (better(def, current)) current = def;
  let steps = 0;
  for (let round = 0; round < cfg.refineRounds; round++) {
    let step = current;
    for (const q of neighbours(current.p)) {
      const c = { p: q, score: score(q, refineGames) };
      if (better(c, step)) step = c;
    }
    if (step === current) break;
    current = step;
    steps++;
  }
  // Pruning: a field whose default does as well goes back to the default (fewer changes, less overfitting).
  for (let again = true; again; ) {
    again = false;
    for (const key of changedParams(current.p)) {
      const q = normalisePolicy({ ...current.p, [key]: DEFAULT_POLICY[key] });
      const c = { p: q, score: score(q, refineGames) };
      if (c.score <= current.score) {
        current = c;
        again = true;
      }
    }
  }
  // Ablation prune on games neither the search nor the report uses: drop the changed field that helps least
  // (reverting it costs the fewest standard errors) while it does not help by more than pruneMargin SEs.
  const ablation = new Map<string, Float64Array>();
  const ablate = (p: Policy): Float64Array => {
    const key = policyKey(p);
    tried.add(key);
    let s = ablation.get(key);
    if (!s) {
      s = playPolicy(deck, p, opts, seed, ABLATION_FIRST, ablationGames, cfg.objective).scores;
      ablation.set(key, s);
    }
    return s;
  };
  const pruned: PolicyKey[] = [];
  let tuned = current.p;
  for (;;) {
    const fields = changedParams(tuned);
    if (fields.length === 0) break;
    const base = ablate(tuned);
    let drop: { key: PolicyKey; p: Policy; z: number } | null = null;
    for (const key of fields) {
      const q = normalisePolicy({ ...tuned, [key]: DEFAULT_POLICY[key] });
      const d = pairedInterval(base, ablate(q)); // reverted − kept: positive = the field helps
      if (d.mean > cfg.pruneMargin * d.se) continue;
      const z = d.se > 0 ? d.mean / d.se : d.mean > 0 ? Number.POSITIVE_INFINITY : d.mean < 0 ? -Infinity : 0;
      if (drop === null || z < drop.z) drop = { key, p: q, z };
    }
    if (drop === null) break;
    pruned.push(drop.key);
    tuned = drop.p;
  }

  // Held-out games: the only results reported.
  const before = playPolicy(deck, DEFAULT_POLICY, opts, seed, HELD_OUT_FIRST, heldOutGames, cfg.objective);
  const same = policyKey(tuned) === policyKey(DEFAULT_POLICY);
  const after = same
    ? before
    : playPolicy(deck, tuned, opts, seed, HELD_OUT_FIRST, heldOutGames, cfg.objective);
  const difference = pairedInterval(before.scores, after.scores);
  const keyTurnDifference = pairedInterval(before.keyTurns, after.keyTurns);
  const manaDifference = pairedInterval(before.manaSpent, after.manaSpent);
  const improved = !same && claimImprovement(difference, keyTurnDifference, cfg.minEffect);
  return {
    policy: improved ? tuned : { ...DEFAULT_POLICY },
    tuned,
    changed: changedParams(tuned),
    improved,
    objective: {
      ...cfg.objective,
      maxTurns,
      minEffect: cfg.minEffect,
      description: `turn every commander is cast or a combo is assembled (whichever is first; never = ${maxTurns + 1}) minus ${cfg.objective.manaWeight} per mana spent in ${maxTurns} turns; lower is better`,
    },
    search: {
      seed,
      tried: tried.size,
      candidates: pool.length - 1,
      selectGames,
      refineGames,
      refineSteps: steps,
      ablationGames,
      pruned,
    },
    heldOut: {
      games: heldOutGames,
      seed,
      first: HELD_OUT_FIRST,
      before: distribution(before, maxTurns),
      after: distribution(after, maxTurns),
      difference,
      keyTurnDifference,
      manaDifference,
      tradeOff: tradeOff(keyTurnDifference, manaDifference),
    },
  };
}
