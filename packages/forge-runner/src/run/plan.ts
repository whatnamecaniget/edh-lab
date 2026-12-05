/**
 * The plan of one night: which 4-player pods Forge plays, split over the shards of the nightly workflow.
 *
 * - Request pods first (the owner's decks from the workflow's `request` input, format of
 *   apps/web/src/lib/forge/request.ts), then calibration pods (when asked), then the archetype round robin
 *   (`archetypes.json` from `data`, T-073) with whatever is left of the games budget. Shards play their pods
 *   in plan order and stop starting pods when their time budget runs out, so the owner's pods come first.
 * - Every pod id starts with the night (`2026-12-05-a0001`): `mergeResults` throws on repeated pod ids and
 *   published files are pruned by that date.
 * - Pods are striped over shards (pod j → shard j mod S), so a shard that runs out of time drops pods from the
 *   end of the plan, not one contiguous block of it.
 */
import {
  deriveSeed,
  type Gauntlet,
  type GauntletDeck,
  nightCapacity,
  type PlanInput,
  type PodPlan,
  planPods,
} from "@edh-lab/core";
import { DO_NOTHING_IDS, doNothingDecks } from "./decks.ts";
import { type NightPlan, PLAN_SCHEMA } from "./types.ts";

export type Opponents = "archetypes" | "pod" | "both";

/** The workflow's `request` input (T-078): `{ schema: 1, games, opponents, gauntlet }`. */
export interface ForgeRequest {
  schema: number;
  games: number;
  opponents: Opponents;
  gauntlet: Gauntlet;
}

export const DEFAULT_GAMES = 2400;
export const DEFAULT_GAMES_PER_POD = 2;
export const DEFAULT_SAMPLE_PODS = 24;
/**
 * Wall minutes per regular game per Forge process on ubuntu-latest (4 vCPU, 2 processes), JVM starts and
 * timeouts included, as the SLOWEST runners need it. Runs so far: the first nightly (47547536411) 1.17; the
 * first 2,000-game nightly (47564014084, 12 shards, 1,894 games) averaged 1.29, with four shards at 1.47 (80 s a
 * game against 45-50 s on the fast ones: the same decks and turn counts, so it is runner speed, not the plan) and
 * 50 pods skipped on exactly those four. Planned for the slow runners, 1.45 gives 137 games a shard.
 */
export const DEFAULT_MIN_PER_GAME = 1.45;
/**
 * Calibration pods asked per archetype deck by the nightly's `--calibrate` path (off by default; calibration
 * has its own workflow, forge-calibrate.yml, T-084).
 */
export const DEFAULT_CALIBRATION_PODS = 10;
/**
 * Wall minutes a calibration game costs a Forge process (5 games per process, 60 s clock). First forge-calibrate
 * run (47560912426, T-086): 1,200 games on 5 shards of 2 processes, slowest shard 30.8 min, so 0.128 shard-min
 * and 0.26 process-min a game (Forge mean 12.6 s a game, 3.4% clock stops). 0.3 keeps ~15% margin for a slower
 * deck mix or runner; too high only ends shards early, too low skips the last rounds. (0.75 was planned from a
 * local probe before any runner data.)
 */
export const CALIBRATION_MIN_PER_GAME = 0.3;
/** Calibration may use at most this share of the night's capacity; the round robin keeps the rest. */
export const CALIBRATION_MAX_SHARE = 0.4;
/**
 * Games per calibration pod (one Forge process): one JVM start for five games. The games of a process are
 * independent shuffles from the pod's `-s` seed (docs/forge-notes.md); only who starts follows the previous game.
 */
export const CALIBRATION_GAMES_PER_POD = 5;
/**
 * Forge's clock for calibration games: games against idle decks mostly end by a win well inside it (local
 * median 6.1 s); a game that hits it keeps its turns so far (own turn >= 7 in the probe).
 */
export const CALIBRATION_CLOCK_SEC = 60;
export const MAX_REQUEST_GAMES = 10_000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isRef = (v: unknown): boolean => isObj(v) && typeof v.oid === "string" && typeof v.name === "string";

function checkDeck(v: unknown, i: number): GauntletDeck {
  const bad = (what: string): never => {
    throw new Error(`request: deck ${i + 1} has no valid ${what}`);
  };
  if (!isObj(v)) return bad("shape");
  if (typeof v.id !== "string" || v.id === "") bad("id");
  if (typeof v.name !== "string") bad("name");
  if (!Array.isArray(v.commanders) || v.commanders.length === 0 || !v.commanders.every(isRef)) {
    bad("commanders");
  }
  if (v.companion !== undefined && !isRef(v.companion)) bad("companion");
  const cards = v.cards;
  if (
    !Array.isArray(cards) ||
    !cards.every((c) => isRef(c) && Number.isInteger((c as Obj).qty) && ((c as Obj).qty as number) > 0)
  ) {
    bad("cards");
  }
  return v as unknown as GauntletDeck;
}

/** Validates the parsed `request` input; throws a plain message naming what is wrong. */
export function parseRequest(v: unknown): ForgeRequest {
  if (!isObj(v)) throw new Error("request: not a JSON object");
  if (v.schema !== 1) throw new Error(`request: schema ${String(v.schema)} is not supported (need 1)`);
  const games = v.games;
  if (typeof games !== "number" || !Number.isInteger(games) || games < 1 || games > MAX_REQUEST_GAMES) {
    throw new Error(`request: games must be a whole number from 1 to ${MAX_REQUEST_GAMES}`);
  }
  if (v.opponents !== "archetypes" && v.opponents !== "pod" && v.opponents !== "both") {
    throw new Error('request: opponents must be "archetypes", "pod" or "both"');
  }
  const g = v.gauntlet;
  if (!isObj(g) || g.kind !== "gauntlet" || !Array.isArray(g.decks)) {
    throw new Error("request: gauntlet is missing or not a gauntlet");
  }
  const decks = g.decks.map(checkDeck);
  if (decks.length === 0) throw new Error("request: the gauntlet has no decks");
  return { schema: 1, games, opponents: v.opponents, gauntlet: { ...(g as unknown as Gauntlet), decks } };
}

/** `games` spread over `shards` matrix jobs of `capacity` games each: 1..maxShards. */
export function shardCount(games: number, capacity: number, maxShards: number): number {
  if (!(capacity > 0)) throw new Error("shardCount: capacity must be > 0");
  return Math.min(maxShards, Math.max(1, Math.ceil(games / capacity)));
}

/** Shard i gets pods i, i + shards, i + 2 x shards, … (plan order kept within the shard). */
export function stripeShards<T>(pods: readonly T[], shards: number): T[][] {
  if (!Number.isInteger(shards) || shards < 1)
    throw new Error(`stripeShards: shards must be >= 1, got ${shards}`);
  const out: T[][] = Array.from({ length: shards }, () => []);
  pods.forEach((p, j) => {
    out[j % shards]?.push(p);
  });
  return out;
}

/** `n` pod ids evenly spread over the plan (all of them when the plan is shorter). Deterministic. */
export function pickSample(pods: readonly PodPlan[], n: number): string[] {
  if (pods.length <= n) return pods.map((p) => p.id);
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push((pods[Math.floor((i * pods.length) / n)] as PodPlan).id);
  return out;
}

/** Pods per deck so a round robin of `decks` decks plays at most `pods` pods. */
const roundRobinPerDeck = (pods: number, decks: number): number => Math.floor((4 * pods) / decks);

/** The night's seed, from its date (2026-12-05 → 20261205). */
export const nightSeed = (night: string): number => Number(night.replace(/-/g, ""));

export interface NightPlanInput {
  /** ISO date of the night (YYYY-MM-DD). */
  night: string;
  /** Archetype decks (`archetypes.json`), or null when `data` does not have them yet. */
  archetypes: Gauntlet | null;
  request?: ForgeRequest | null;
  /**
   * Games budget for the night (default 2,400), in regular games; request and calibration games come out of it
   * (a calibration game is weighted, see `minutesPerGame`).
   */
  games?: number;
  gamesPerPod?: number;
  clockSec: number;
  /**
   * Add calibration pods: every archetype deck against three do-nothing decks (T-075). Off in the nightly
   * workflow since T-084 (forge-calibrate.yml plans calibration on its own); kept for manual use.
   */
  calibrate?: boolean;
  /** Calibration pods per archetype deck. */
  calibrationPods?: number;
  maxShards: number;
  /** Regular games one shard finishes in its time budget (`nightCapacity` with shards = 1). */
  shardCapacity: number;
  /**
   * Wall minutes per regular game per process (the `shardCapacity` assumption, default 1.15); a calibration
   * game counts as CALIBRATION_MIN_PER_GAME / this many regular games in the budget and the capacity.
   */
  minutesPerGame?: number;
  sampleSize?: number;
  /** Seed override (default: from the night's date). */
  seed?: number;
}

export interface NightPlanOutput {
  plan: NightPlan;
  /** Every deck a pod can name: archetypes, request decks and (when calibrating) the do-nothing decks. */
  decks: Gauntlet;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function mergeDecks(lists: readonly (readonly GauntletDeck[])[]): GauntletDeck[] {
  const seen = new Map<string, GauntletDeck>();
  for (const list of lists) {
    for (const d of list) {
      const prev = seen.get(d.id);
      if (prev && prev !== d) throw new Error(`deck id ${d.id} is both a request deck and an archetype deck`);
      seen.set(d.id, d);
    }
  }
  return [...seen.values()];
}

/** Builds the night's plan. Pure: same input, same plan. */
export function buildNightPlan(input: NightPlanInput): NightPlanOutput {
  const { night, clockSec } = input;
  if (!DATE.test(night)) throw new Error(`night must be YYYY-MM-DD, got ${night}`);
  const asked = input.games ?? DEFAULT_GAMES;
  const gpp = input.gamesPerPod ?? DEFAULT_GAMES_PER_POD;
  if (!Number.isInteger(asked) || asked < 0) throw new Error(`games must be a whole number >= 0: ${asked}`);
  if (!Number.isInteger(gpp) || gpp < 1) throw new Error(`gamesPerPod must be a whole number >= 1: ${gpp}`);
  const minPerGame = input.minutesPerGame ?? DEFAULT_MIN_PER_GAME;
  if (!(minPerGame > 0)) throw new Error(`minutesPerGame must be > 0: ${minPerGame}`);
  const seed = input.seed ?? nightSeed(night);
  const warnings: string[] = [];
  // Never plan more than the shards can play: pods past a shard's time budget are skipped, and which shards run
  // slow is not known when planning (T-087), so the cap is what the slow-runner estimate says they all finish.
  const budget = Math.min(asked, input.maxShards * input.shardCapacity);
  if (budget < asked) {
    warnings.push(
      `${asked} games asked, ${budget} fit ${input.maxShards} shards of ${input.shardCapacity} games (${minPerGame} min per game)`,
    );
  }
  const archetypes = input.archetypes?.decks ?? [];
  if (!input.archetypes) warnings.push("no archetypes.json: only request pods are played");
  const archIds = archetypes.map((d) => d.id);
  // One seed stream per pod kind, derived (not seed + stream) so night N's stream 2 is not night N+1's stream 1.
  const plan = (p: Omit<PlanInput, "seed">, stream: number): PodPlan[] =>
    planPods({ ...p, seed: deriveSeed(seed, stream) });

  let left = budget;
  const pods: PodPlan[] = [];
  const request = input.request ?? null;
  const requestDecks = request?.gauntlet.decks ?? [];

  if (request) {
    const subject = requestDecks.map((d) => d.id);
    let opponents = request.opponents;
    if (opponents === "pod" && subject.length < 4) {
      warnings.push(`opponents "pod" needs at least 4 request decks (got ${subject.length}): using "both"`);
      opponents = "both";
    }
    const pool =
      opponents === "pod" ? subject : opponents === "archetypes" ? archIds : [...subject, ...archIds];
    if (subject.some((s) => pool.filter((o) => o !== s).length < 3)) {
      warnings.push("request: fewer than 3 opponents available, request pods skipped");
    } else {
      const games = Math.min(request.games, left);
      const want = Math.floor(games / gpp);
      const roundRobin = opponents === "pod";
      const perDeck = roundRobin
        ? Math.max(1, roundRobinPerDeck(want, subject.length))
        : Math.max(1, Math.floor(want / subject.length));
      const made = plan({ subject, pool, podsPerSubject: perDeck, idPrefix: `${night}-r` }, 1);
      pods.push(...made);
      left = Math.max(0, left - made.length * gpp);
      if (games < request.games)
        warnings.push(`request: ${request.games} games asked, ${games} fit the budget`);
    }
  }

  // Budget and capacity count regular games; a calibration game costs `calWeight` of them.
  const calWeight = CALIBRATION_MIN_PER_GAME / minPerGame;
  const capacity = Math.min(budget, input.maxShards * input.shardCapacity);
  const calibration: string[] = [];
  if (input.calibrate && archIds.length > 0) {
    const per = input.calibrationPods ?? DEFAULT_CALIBRATION_PODS;
    // At most CALIBRATION_MAX_SHARE of the night (and of what is left) goes to calibration.
    const calGames = Math.floor(Math.min(CALIBRATION_MAX_SHARE * capacity, left) / calWeight);
    const perDeck = Math.min(per, Math.floor(calGames / CALIBRATION_GAMES_PER_POD / archIds.length));
    if (perDeck < 1) warnings.push("calibrate: no budget left for calibration pods");
    else {
      if (perDeck < per) {
        warnings.push(
          `calibrate: ${per} pods per deck asked, ${perDeck} fit ${Math.round(CALIBRATION_MAX_SHARE * 100)}% of the night (a calibration pod is ${CALIBRATION_GAMES_PER_POD} games of ~${CALIBRATION_MIN_PER_GAME} min)`,
        );
      }
      const made = plan(
        { subject: archIds, pool: [...DO_NOTHING_IDS], podsPerSubject: perDeck, idPrefix: `${night}-c` },
        2,
      );
      pods.push(...made);
      calibration.push(...made.map((p) => p.id));
      left = Math.max(0, left - Math.ceil(made.length * CALIBRATION_GAMES_PER_POD * calWeight));
    }
  } else if (input.calibrate) warnings.push("calibrate: no archetype decks to calibrate");

  if (archIds.length >= 4) {
    const perDeck = roundRobinPerDeck(Math.floor(left / gpp), archIds.length);
    if (perDeck > 0) {
      pods.push(
        ...plan({ subject: archIds, pool: archIds, podsPerSubject: perDeck, idPrefix: `${night}-a` }, 3),
      );
    }
  } else if (input.archetypes) warnings.push(`only ${archIds.length} archetype decks: no round robin`);

  const regular = pods.filter((p) => !calibration.includes(p.id));
  const calGames = calibration.length * CALIBRATION_GAMES_PER_POD;
  const games = regular.length * gpp + calGames;
  /** The plan's cost in regular games (calibration games weighted), what shard capacity is counted in. */
  const load = Math.ceil(regular.length * gpp + calGames * calWeight);
  const shards = shardCount(load, input.shardCapacity, input.maxShards);
  if (load > shards * input.shardCapacity) {
    warnings.push(
      `the plan costs about ${load} games but ${shards} shards finish about ${shards * input.shardCapacity}: the rest are skipped`,
    );
  }
  const decks = mergeDecks([requestDecks, archetypes, calibration.length > 0 ? doNothingDecks() : []]);
  return {
    plan: {
      schema: PLAN_SCHEMA,
      night,
      gamesPerPod: gpp,
      clockSec,
      shards,
      games,
      pods,
      sample: pickSample(regular, input.sampleSize ?? DEFAULT_SAMPLE_PODS),
      calibration,
      calibrationGamesPerPod: CALIBRATION_GAMES_PER_POD,
      calibrationClockSec: CALIBRATION_CLOCK_SEC,
      warnings,
    },
    decks: {
      app: "edh-lab",
      kind: "gauntlet",
      schema: input.archetypes?.schema ?? request?.gauntlet.schema ?? 1,
      exportedAt: `${night}T00:00:00.000Z`,
      decks,
    },
  };
}

/** Games one shard finishes: concurrency x minutes / minutes per game (core's `nightCapacity`, one shard). */
export const shardCapacity = (concurrency: number, minutes: number, minutesPerGame: number): number =>
  nightCapacity({ shards: 1, concurrency, minutes, minutesPerGame });
