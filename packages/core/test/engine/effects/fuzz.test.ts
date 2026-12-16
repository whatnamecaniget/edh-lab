/**
 * RANDOM-LEGAL-PLAY FUZZ WITH THE EFFECT RUNTIME (T-172): the engine fuzz harness (seeded 4-player games of
 * real 99-card decks, a bot picking uniformly among legal intents, every invariant after every step) with the
 * oracle-text runtime plugged in. Reports the share of resolutions that were automated vs needed a manual window.
 * EFFECTS_FUZZ=<games> (default 4; the T-172 run used 30), ENGINE_FUZZ_TURNS=<turn cap>.
 */
import { afterAll, describe, expect, it } from "vitest";
import * as engine from "../../../src/engine/index.ts";
import { type GameStats, playGame } from "../play.ts";

const GAMES = Number(process.env.EFFECTS_FUZZ ?? 4);
const seeds = Array.from({ length: GAMES }, (_, i) => i + 1);
const stats: GameStats[] = [];

describe("engine fuzz with the effect runtime", () => {
  it.each(seeds)(
    "game %i: invariants hold, no deadlock, no engine error, effects resolve",
    async (seed) => {
      const g = await playGame(seed, "strict", engine.effectsRuntime);
      stats.push(g);
      expect(g.steps).toBeGreaterThan(0);
    },
    600_000,
  );

  afterAll(() => {
    if (stats.length === 0) return;
    const sum = (f: (g: GameStats) => number) => stats.reduce((a, g) => a + f(g), 0);
    const res = sum((g) => g.resolutions);
    const manual = sum((g) => g.manualResolutions);
    const ends: Record<string, number> = {};
    for (const g of stats) ends[g.end] = (ends[g.end] ?? 0) + 1;
    // T-183b: what is left by hand, most frequent first (the work list for the automation drive).
    const by: Record<string, number> = {};
    for (const g of stats) for (const [k, n] of Object.entries(g.manualBy)) by[k] = (by[k] ?? 0) + n;
    const top = Object.entries(by)
      .sort((a, b) => b[1] - a[1])
      .slice(0, Number(process.env.EFFECTS_FUZZ_TOP ?? 15))
      .map(([k, n]) => `  ${n} (${((100 * n) / Math.max(1, res)).toFixed(1)}%) ${k}`)
      .join("\n");
    console.log(
      `effects fuzz: games ${stats.length}, steps ${sum((g) => g.steps)}, turns avg ${(sum((g) => g.turns) / stats.length).toFixed(1)}, refusals ${sum((g) => g.refusals)}\nresolutions ${res}: automated ${res - manual} (${((100 * (res - manual)) / Math.max(1, res)).toFixed(1)}%), manual ${manual} (${((100 * manual) / Math.max(1, res)).toFixed(1)}%)\nentering: manual windows ${sum((g) => g.enterWindows)}, prompts ${sum((g) => g.enterPrompts)} (T-183a)\nends ${JSON.stringify(ends)}\nmanual resolutions by card:\n${top}`,
    );
  });
});
