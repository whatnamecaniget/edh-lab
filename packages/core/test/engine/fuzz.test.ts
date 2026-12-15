/**
 * RANDOM-LEGAL-PLAY FUZZ: a bot picks uniformly among the legal intents of whoever must act, in seeded
 * 4-player games of real 99-card Commander decks, to the end or a turn cap. After every step: invariants.
 * ENGINE_FUZZ=<games> runs more games, ENGINE_FUZZ_TURNS=<turns> sets the cap (docs: 100 games, 80 turns).
 */
import { afterAll, describe, expect, it } from "vitest";
import { type GameStats, playGame } from "./play.ts";

const GAMES = Number(process.env.ENGINE_FUZZ ?? 6);
const seeds = Array.from({ length: GAMES }, (_, i) => i + 1);
const stats: GameStats[] = [];

describe("engine fuzz: random legal play", () => {
  it.each(seeds)(
    "game %i: every invariant holds after every step, no deadlock, no engine error",
    async (seed) => {
      const g = await playGame(seed);
      stats.push(g);
      expect(g.steps).toBeGreaterThan(0);
    },
    300_000,
  );

  afterAll(() => {
    if (stats.length === 0) return;
    const avg = (f: (g: GameStats) => number) =>
      (stats.reduce((a, g) => a + f(g), 0) / stats.length).toFixed(1);
    const won = stats.filter((g) => g.end === "won");
    const ends: Record<string, number> = {};
    const left: Record<string, number> = {};
    for (const g of stats) {
      ends[g.end] = (ends[g.end] ?? 0) + 1;
      for (const r of g.eliminations) left[r] = (left[r] ?? 0) + 1;
    }
    console.log(
      `games ${stats.length}: avg turns ${avg((g) => g.turns)}, avg steps ${avg((g) => g.steps)}, avg refusals ${avg((g) => g.refusals)}, avg manual windows ${avg((g) => g.manualWindows)}, avg turns of finished games ${(won.reduce((a, g) => a + g.turns, 0) / Math.max(1, won.length)).toFixed(1)}\nends ${JSON.stringify(ends)}\neliminations ${JSON.stringify(left)}`,
    );
  });
});
