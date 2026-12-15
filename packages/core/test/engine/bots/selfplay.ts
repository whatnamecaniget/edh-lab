/** Seeded bot-vs-bot games of real decks (fixtures/decks.json), with the engine invariants after every turn. */
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import { seat } from "../helpers.ts";
import { ownedCounts, problems } from "../invariants.ts";

const { createRng, runBotTurn } = engine.bots;
type BotLevel = engine.bots.BotLevel;

export interface BotGame {
  readonly seed: number;
  /** Seat → level. */
  readonly levels: readonly BotLevel[];
  /** Seat → deck index. */
  readonly decks: readonly number[];
  readonly winner: number | null;
  readonly end: "won" | "draw" | "turn cap" | "step cap";
  readonly turns: number;
  /** Rounds: turns / players. */
  readonly rounds: number;
  readonly steps: number;
  readonly refusals: number;
  /** Time per bot decision (ms), for the speed budget. */
  readonly decisionMs: readonly number[];
  readonly notes: number;
}

export interface PlayOptions {
  readonly turnCap?: number;
  readonly stepCap?: number;
  /** Check the engine invariants every n bot runs (0: never). */
  readonly checkEvery?: number;
  readonly time?: boolean;
}

/** Async only to yield to the test runner now and then. */
export async function playBots(
  seed: number,
  levels: readonly BotLevel[],
  decks: readonly number[],
  opts: PlayOptions = {},
): Promise<BotGame> {
  const turnCap = opts.turnCap ?? 200;
  const stepCap = opts.stepCap ?? 20000;
  const r = engine.createGame(
    decks.map((d, i) => seat(d, `Bot${i}`)),
    { seed },
  );
  if (!r.ok) throw new Error(r.errors.join("; "));
  let s: GameState = r.state;
  const initial = ownedCounts(s);
  const rngs = levels.map((_, i) => createRng(seed * 1009 + i * 7 + 1));
  const decisionMs: number[] = [];
  let steps = 0;
  let refusals = 0;
  let notes = 0;
  let runs = 0;
  while (s.phase !== "ended" && steps < stepCap && (s.turn?.turn.number ?? 0) <= turnCap) {
    if (runs % 50 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    const actors = engine.pendingActors(s);
    const actor = actors[0];
    if (actor === undefined) throw new Error(`deadlock: nobody must act (seed ${seed}, step ${steps})`);
    const level = levels[actor] ?? "random";
    const rng = rngs[actor] ?? createRng(seed);
    if (opts.time && runs % 3 === 0) {
      const t0 = performance.now();
      engine.bots.botChoose(s, actor, level, createRng(runs));
      decisionMs.push(performance.now() - t0);
    }
    const out = runBotTurn(s, actor, undefined, level, rng, 100);
    if (out.stop === "stuck")
      throw new Error(
        `bot stuck (seed ${seed}, seat ${actor}, ${level}): ${JSON.stringify(engine.legalIntents(s, actor)).slice(0, 400)}`,
      );
    if (out.sent.length === 0 && out.stop !== "ended") throw new Error(`bot sent nothing (seed ${seed})`);
    s = out.state;
    steps += out.sent.length;
    refusals += out.refusals;
    notes += out.notes.length;
    runs++;
    if (opts.checkEvery && runs % opts.checkEvery === 0) {
      const bad = problems(s, initial, { json: false });
      if (bad.length > 0)
        throw new Error(`invariant broken (seed ${seed}, step ${steps}): ${bad.join("; ")}`);
    }
  }
  const turns = s.turn?.turn.number ?? 0;
  return {
    seed,
    levels,
    decks,
    winner: s.result?.winner ?? null,
    end:
      s.phase === "ended"
        ? s.result?.winner === null
          ? "draw"
          : "won"
        : steps >= stepCap
          ? "step cap"
          : "turn cap",
    turns,
    rounds: turns / levels.length,
    steps,
    refusals,
    decisionMs,
    notes,
  };
}
