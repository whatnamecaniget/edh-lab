/**
 * Goldfish pre-filter for optimiser variants (T-121a). The optimiser can propose more variants than Forge can
 * test in a night, so the variants are first played in the goldfish engine and only the most promising go to
 * Forge. Forge stays the only judge: the goldfish score only chooses which variants get tested, it never
 * says a variant is better. Goldfish has no opponents, so it cannot see what removal, interaction or
 * protection are worth (docs/optimiser-notes.md).
 *
 * Score: the T-113 objective per game (`gameScore`: the turn the plan is online minus `manaWeight` per mana
 * spent; lower is better). Every deck plays games 0 … games − 1 of a run seeded `seed`, game i with its own
 * generator `createRng(deriveSeed(seed, i))` (`playPolicy`, tune.ts), so the baseline and every variant meet
 * the same opening shuffle seeds (common random numbers) and the difference is paired per game:
 * `pairedInterval(baseline, variant)` gives the mean of variant − baseline with a 95% interval. Negative =
 * the variant reaches its plan sooner or spends more mana. Per-game seeds rather than `runBatch`'s one
 * generator per batch: with one generator per batch the two decks' games drift apart after the first game
 * that consumes a different number of random draws, and the pairing is lost.
 *
 * Pure and deterministic: the same decks, options and seed give the same numbers, whatever the chunking of
 * `step` calls. Variants that fail validation (more errors than the baseline, or a new kind of error) or
 * that cannot be compiled or played are dropped with a reason; nothing here throws on a bad variant.
 */
import type { BuiltDeck } from "../build/types.ts";
import type { CompactCard } from "../card.ts";
import { type DeckEntry, type DeckValidation, validateCommanderDeck } from "../deck.ts";
import { compileDeck, type SimData } from "../sim/compile.ts";
import { DEFAULT_POLICY, type Policy } from "../sim/policy.ts";
import { resolveOptions } from "../sim/run.ts";
import { DEFAULT_OBJECTIVE, type Interval, type Objective, pairedInterval, playPolicy } from "../sim/tune.ts";
import type { CompiledDeck, GoldfishOptions } from "../sim/types.ts";

/** Goldfish games per deck by default (the baseline and each variant play the same seeds). */
export const PREFILTER_GAMES = 1000;
/** Candidates the optimiser asks the upgrader for before the filter keeps the best (page and gate script). */
export const PREFILTER_CANDIDATES = 12;
/**
 * Default seed of the optimiser's filter: fixed, so the same deck, budget and collection keep the same
 * variants (their keys name the Forge results).
 */
export const PREFILTER_SEED = 121;
/** Games played per chunk inside `step`; a step never plays more than its budget. */
const CHUNK = 250;

/** A deck list: the baseline when it is not a `BuiltDeck`. */
export interface PrefilterDeck {
  commanders: readonly CompactCard[];
  cards: readonly DeckEntry[];
}

/** What the filter reads from a variant: `Variant` fits, and so does any list with an id. */
export interface PrefilterCandidate extends PrefilterDeck {
  id: string;
}

export interface PrefilterOptions {
  /** Games per deck (default `PREFILTER_GAMES`); at least 2 so the interval has a spread. */
  games?: number;
  /** Base seed of every game. */
  seed: number;
  /** Default `DEFAULT_OBJECTIVE` (T-113). */
  objective?: Readonly<Objective>;
  /** Play policy (T-113); default `DEFAULT_POLICY`, the engine's own behaviour. */
  policy?: Readonly<Policy>;
  /** Roles, combos and hand models for `compileDeck`. */
  data?: SimData;
  /** Turns, opponents and so on (`games`, `seed` and `mulligan` are not read). */
  options?: Partial<GoldfishOptions>;
}

export interface ScoredVariant<V extends PrefilterCandidate = PrefilterCandidate> {
  variant: V;
  id: string;
  /** 1 = best goldfish score; null when dropped. */
  rank: number | null;
  /**
   * Mean paired difference of the objective per game, variant − baseline (turns; negative = better). null
   * when dropped.
   */
  delta: number | null;
  /** 95% interval of `delta` (`pairedInterval`); null when dropped. */
  interval: Interval | null;
  /** Games each of the two decks played; 0 when dropped. */
  games: number;
  /** Why the variant was not scored; null when it was. */
  dropped: string | null;
}

/** A pre-filter run in steps, so a page can play a few games at a time and stay responsive. */
export interface Prefilter<V extends PrefilterCandidate = PrefilterCandidate> {
  /** Games to play in all (baseline and every variant still in). */
  readonly total: number;
  /** Games played so far. */
  readonly done: number;
  /** Plays up to `maxGames` more games; true once every deck has played. */
  step(maxGames: number): boolean;
  /** The scores, best first, dropped variants last (in input order). Plays what is left first. */
  result(): ScoredVariant<V>[];
}

const isBuilt = (d: BuiltDeck | PrefilterDeck): d is BuiltDeck => "picks" in d;

function listOf(d: BuiltDeck | PrefilterDeck): PrefilterDeck {
  return isBuilt(d)
    ? { commanders: d.commanders, cards: d.picks.map((p) => ({ card: p.card, qty: p.qty })) }
    : d;
}

function validate(d: PrefilterDeck): DeckValidation {
  return validateCommanderDeck({ commanders: [...d.commanders], cards: [...d.cards] });
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

interface Job {
  /** -1 for the baseline, else the variant's index. */
  index: number;
  deck: PrefilterDeck;
  compiled: CompiledDeck | null;
  scores: Float64Array;
  played: number;
}

/** Starts a pre-filter; nothing is played until `step` or `result`. */
export function createPrefilter<V extends PrefilterCandidate>(
  baseline: BuiltDeck | PrefilterDeck,
  variants: readonly V[],
  opts: PrefilterOptions,
): Prefilter<V> {
  const games = Math.max(
    2,
    Math.floor(Number.isFinite(opts.games) ? (opts.games as number) : PREFILTER_GAMES),
  );
  const seed = Math.trunc(opts.seed) >>> 0;
  const objective = opts.objective ?? DEFAULT_OBJECTIVE;
  const policy = opts.policy ?? DEFAULT_POLICY;
  const goldfish = resolveOptions({ ...opts.options, games, seed });
  let failed: string | null = null;
  let base: PrefilterDeck = { commanders: [], cards: [] };
  let baseErrors: DeckValidation["errors"] = [];
  try {
    base = listOf(baseline);
    baseErrors = isBuilt(baseline) ? baseline.validation.errors : validate(base).errors;
  } catch (e) {
    failed = `the baseline cannot be checked: ${message(e)}`;
  }
  const baseCodes = new Set(baseErrors.map((e) => e.code));

  const dropped = new Map<number, string>();
  const jobs: Job[] = [{ index: -1, deck: base, compiled: null, scores: new Float64Array(games), played: 0 }];
  variants.forEach((v, index) => {
    let errors: DeckValidation["errors"];
    try {
      errors = validate(v).errors;
    } catch (e) {
      dropped.set(index, `cannot be checked: ${message(e)}`);
      return;
    }
    const fresh = errors.filter((e) => !baseCodes.has(e.code));
    if (errors.length > baseErrors.length || fresh.length > 0) {
      const first = fresh[0] ?? errors[0];
      dropped.set(index, `fails deck validation${first ? `: ${first.message}` : ""}`);
      return;
    }
    jobs.push({ index, deck: v, compiled: null, scores: new Float64Array(games), played: 0 });
  });

  let done = 0;
  let total = jobs.length * games;
  // `failed` (above) is set when the baseline cannot be checked or played: every variant is then dropped.

  // A dropped deck leaves the count: its games come off both `done` and `total`.
  const drop = (job: Job, reason: string): void => {
    total -= games;
    done -= job.played;
    job.played = games;
    if (job.index < 0) failed ??= `the baseline cannot be played in the goldfish: ${reason}`;
    else dropped.set(job.index, reason);
  };

  const step = (maxGames: number): boolean => {
    let budget = Math.max(0, Math.floor(maxGames));
    for (const job of jobs) {
      if (budget === 0) break;
      if (job.played >= games) continue;
      if (failed !== null) {
        drop(job, failed);
        continue;
      }
      try {
        job.compiled ??= compileDeck(
          { commanders: [...job.deck.commanders], cards: [...job.deck.cards] },
          opts.data,
        );
        while (budget > 0 && job.played < games) {
          const n = Math.min(budget, CHUNK, games - job.played);
          const played = playPolicy(job.compiled, policy, goldfish, seed, job.played, n, objective);
          job.scores.set(played.scores, job.played);
          job.played += n;
          done += n;
          budget -= n;
        }
      } catch (e) {
        drop(job, job.index < 0 ? message(e) : `cannot be played in the goldfish: ${message(e)}`);
      }
    }
    return jobs.every((j) => j.played >= games);
  };

  const result = (): ScoredVariant<V>[] => {
    step(Number.MAX_SAFE_INTEGER);
    const baseScores = (jobs[0] as Job).scores;
    const scored: ScoredVariant<V>[] = [];
    const out: ScoredVariant<V>[] = [];
    for (const job of jobs.slice(1)) {
      if (dropped.has(job.index)) continue;
      const v = variants[job.index] as V;
      const interval = pairedInterval(baseScores, job.scores);
      scored.push({ variant: v, id: v.id, rank: null, delta: interval.mean, interval, games, dropped: null });
    }
    // Lower is better; ties keep the input order (Array.prototype.sort is stable).
    scored.sort((a, b) => (a.delta as number) - (b.delta as number));
    scored.forEach((s, i) => {
      s.rank = i + 1;
    });
    out.push(...scored);
    variants.forEach((v, index) => {
      const reason = dropped.get(index);
      if (reason !== undefined) {
        out.push({
          variant: v,
          id: v.id,
          rank: null,
          delta: null,
          interval: null,
          games: 0,
          dropped: reason,
        });
      }
    });
    return out;
  };

  return {
    get total() {
      return total;
    },
    get done() {
      return done;
    },
    step,
    result,
  };
}

/**
 * Scores every variant against the baseline in the goldfish engine on identical seeds (see the module
 * comment) and ranks them, best first; dropped variants come last with a reason. Pure and deterministic.
 */
export function prefilterVariants<V extends PrefilterCandidate>(
  baseline: BuiltDeck | PrefilterDeck,
  variants: readonly V[],
  opts: PrefilterOptions,
): ScoredVariant<V>[] {
  return createPrefilter(baseline, variants, opts).result();
}
