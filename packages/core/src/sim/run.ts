/**
 * Running goldfish games (T-055). A run of `games` games is split into fixed batches of `BATCH_SIZE`
 * (the last one shorter); batch i is seeded with `deriveSeed(opts.seed, i)` and folds its games into its own
 * `Accumulator`. Merging is exact (integer counts), so the result depends only on the deck, the options and
 * the seed: never on how batches are spread over workers or the order they finish in.
 */
import { createGameState, playGame } from "./engine.ts";
import { DEFAULT_MULLIGAN } from "./mulligan.ts";
import { type Policy, withPolicy } from "./policy.ts";
import { type Accumulator, addGame, createAccumulator, mergeAccumulators } from "./report.ts";
import { createRng, deriveSeed } from "./rng.ts";
import { type CompiledDeck, createGameRecord, type GoldfishOptions, resetGameRecord } from "./types.ts";

/** Games per batch: the unit of work a worker runs and of seeding. */
export const BATCH_SIZE = 2000;

const DEFAULT_GAMES = 10_000;
const DEFAULT_TURNS = 10;
const MAX_TURNS = 20;

function int(v: number | undefined, fallback: number): number {
  return v !== undefined && Number.isFinite(v) ? Math.trunc(v) : fallback;
}

/**
 * Complete options with defaults: 10,000 games, seed 1, 10 turns (clamped to 1..20), the default mulligan
 * rule (fields given override it), first draw on (CR 103.8c), one opponent, no commander removal. `games` is
 * at least 1; removal turns outside 1..maxTurns are dropped.
 */
export function resolveOptions(partial: Partial<GoldfishOptions> = {}): GoldfishOptions {
  const maxTurns = Math.min(MAX_TURNS, Math.max(1, int(partial.maxTurns, DEFAULT_TURNS)));
  const removed = (partial.commanderRemovedOnTurns ?? [])
    .map((t) => int(t, 0))
    .filter((t, i, all) => t >= 1 && t <= maxTurns && all.indexOf(t) === i)
    .sort((a, b) => a - b);
  return {
    games: Math.max(1, int(partial.games, DEFAULT_GAMES)),
    seed: int(partial.seed, 1) >>> 0,
    maxTurns,
    mulligan: { ...DEFAULT_MULLIGAN, ...partial.mulligan },
    firstDraw: partial.firstDraw ?? true,
    opponents: partial.opponents === 3 ? 3 : 1,
    commanderRemovedOnTurns: removed,
  };
}

/**
 * Plays batch `batchIndex` (`games` games, seed `deriveSeed(opts.seed, batchIndex)`) in this thread. With a
 * `policy` (T-113, T-117) the games are played with its decisions and its mulligan rule replaces `opts.mulligan`;
 * without one the engine's default behaviour is unchanged.
 */
export function runBatch(
  deck: CompiledDeck,
  opts: GoldfishOptions,
  batchIndex: number,
  games: number,
  policy?: Readonly<Policy>,
): Accumulator {
  const rng = createRng(deriveSeed(opts.seed, batchIndex));
  if (policy) opts = withPolicy(opts, policy);
  const state = createGameState(deck, opts, policy);
  const rec = createGameRecord(opts.maxTurns, deck.commanders.length);
  const acc = createAccumulator(deck, opts.maxTurns);
  for (let g = 0; g < games; g++) {
    resetGameRecord(rec);
    playGame(deck, opts, rng, state, rec);
    addGame(acc, rec);
  }
  return acc;
}

/** Plays `opts.games` games in this thread, batch by batch, and merges the batches. */
export function runGoldfish(
  deck: CompiledDeck,
  opts: GoldfishOptions,
  policy?: Readonly<Policy>,
): Accumulator {
  let acc = createAccumulator(deck, opts.maxTurns);
  const batches = Math.ceil(opts.games / BATCH_SIZE);
  for (let i = 0; i < batches; i++) {
    acc = mergeAccumulators(
      acc,
      runBatch(deck, opts, i, Math.min(BATCH_SIZE, opts.games - i * BATCH_SIZE), policy),
    );
  }
  return acc;
}
