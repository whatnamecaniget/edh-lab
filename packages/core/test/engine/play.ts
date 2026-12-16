/** One seeded random-legal-play game with invariants after every step (the fuzz harness). */

import type { GameSeatInput, GameState } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import { concreteIntents, createRng } from "./bot.ts";
import { seat } from "./helpers.ts";
import { ownedCounts, problems } from "./invariants.ts";

const TURN_CAP = Number(process.env.ENGINE_FUZZ_TURNS ?? 40);
const STEP_CAP = 6000;

export interface GameStats {
  seed: number;
  turns: number;
  steps: number;
  end: string;
  /** Why each player who left the game left. */
  eliminations: string[];
  refusals: number;
  manualWindows: number;
  /** Spells and abilities that resolved (CR 608), and how many of them needed a manual window (T-172). */
  resolutions: number;
  manualResolutions: number;
  /** T-193: how many log events of each kind the game produced ("earthbend", "resolve" …). */
  eventKinds: Record<string, number>;
  /** T-183a: manual "enter" windows (a permanent's entering text by hand) and entering prompts (CR 614.12a). */
  enterWindows: number;
  enterPrompts: number;
  /** T-183b: manual resolutions by card name and the first words of the text left by hand. */
  manualBy: Record<string, number>;
}

/** Async only to yield to the test runner now and then (a long game would starve its RPC). */
export async function playGame(
  seed: number,
  mode: engine.RuleMode = "strict",
  runtime?: engine.AbilityRuntime,
  /** Custom seats instead of the four fixture decks (deck validation skipped; T-182a events fuzz). */
  seats?: readonly GameSeatInput[],
): Promise<GameStats> {
  const rng = createRng(seed * 7919 + 1);
  const order = [0, 1, 2, 3].sort(() => 0).map((_, i) => (i + seed) % 4);
  const r = engine.createGame(seats ? [...seats] : order.map((d) => seat(d, `Bot${d}`)), {
    seed,
    ruleMode: mode,
    ...(seats ? { skipDeckValidation: true } : {}),
  });
  if (!r.ok) throw new Error(r.errors.join("; "));
  let s: GameState = r.state;
  const initial = ownedCounts(s);
  let steps = 0;
  let refusals = 0;
  let manualWindows = 0;
  let resolutions = 0;
  const eventKinds: Record<string, number> = {};
  const manualStacks = new Set<string>();
  const manualBy: Record<string, number> = {};
  const enterWindows = new Set<string>();
  const enterPrompts = new Set<string>();
  const opts = runtime ? { runtime } : {};
  for (; steps < STEP_CAP; steps++) {
    if (steps % 200 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    if (s.phase === "ended") break;
    if ((s.turn?.turn.number ?? 0) > TURN_CAP) break;
    const actors = engine.pendingActors(s);
    if (actors.length === 0) throw new Error(`deadlock at step ${steps}: nobody must act (seed ${seed})`);
    const actor = actors[rng.int(actors.length)] as number;
    const options = concreteIntents(rng, s, actor, runtime);
    if (options.length === 0)
      throw new Error(
        `deadlock at step ${steps}: seat ${actor} has no legal intent (seed ${seed}) ${JSON.stringify(engine.legalIntents(s, actor)).slice(0, 600)}`,
      );
    // Rarely concede (some games end that way too) or ask for a manual window (the "resolve manually" button).
    const roll = rng.int(4000);
    const intent =
      roll === 0
        ? { type: "concede" as const }
        : roll < 25 && engine.legalIntents(s, actor, runtime).requestManual
          ? { type: "requestManual" as const }
          : roll < 35 && engine.legalIntents(s, actor, runtime).undo.request
            ? { type: "requestUndo" as const }
            : roll < 60 && engine.legalIntents(s, actor, runtime).hold
              ? { type: "holdPriority" as const }
              : options[rng.int(options.length)];
    const res = engine.submit(s, intent, actor, opts);
    if (!res.ok) {
      // Every intent the bot sends came from the hints (or is always legal): a refusal is a hint bug.
      refusals++;
      throw new Error(
        `refused (seed ${seed}, step ${steps}): ${res.error.code}: ${res.error.message} for ${JSON.stringify(intent)}`,
      );
    }
    if (res.state.decisions.some((d) => d.kind === "manual") && !s.decisions.some((d) => d.kind === "manual"))
      manualWindows++;
    resolutions += res.events.filter((e) => e.kind === "resolve").length;
    for (const e of res.events) eventKinds[e.kind] = (eventKinds[e.kind] ?? 0) + 1;
    for (const d of res.state.decisions) {
      if (d.kind === "manual" && d.reason === "resolve" && d.stack) {
        const key = `${d.stack}@${d.card?.id ?? 0}`;
        if (!manualStacks.has(key)) {
          const why = `${d.card?.name ?? "?"}: ${d.text.replace(/\s+/g, " ").slice(0, 90)}`;
          manualBy[why] = (manualBy[why] ?? 0) + 1;
        }
        manualStacks.add(key);
      }
      if (d.kind === "manual" && d.reason === "enter") enterWindows.add(d.id);
      if (d.kind === "effect" && (d as { entering?: unknown }).entering) enterPrompts.add(d.id);
    }
    s = res.state;
    const bad = problems(s, initial, { json: steps % 10 === 0 || seed < 3 });
    if (bad.length > 0)
      throw new Error(
        `invariant broken (seed ${seed}, step ${steps}, after ${JSON.stringify(intent)}): ${bad.join("; ")}`,
      );
  }
  const end =
    s.phase === "ended"
      ? s.result?.winner === null
        ? "draw"
        : "won"
      : steps >= STEP_CAP
        ? "step cap"
        : "turn cap";
  const eliminations = s.left.filter((l) => l !== null).map((l) => l?.reason ?? "");
  return {
    seed,
    turns: s.turn?.turn.number ?? 0,
    steps,
    end,
    eliminations,
    refusals,
    manualWindows,
    resolutions,
    manualResolutions: manualStacks.size,
    eventKinds,
    enterWindows: enterWindows.size,
    enterPrompts: enterPrompts.size,
    manualBy,
  };
}
