/**
 * RANDOM-LEGAL-PLAY FUZZ: a bot picks uniformly among the legal intents of whoever must act, in seeded
 * 4-player games of real 99-card Commander decks, to the end or a turn cap. After every step: invariants.
 * ENGINE_FUZZ=<games> runs more games (the docs' numbers come from ENGINE_FUZZ=100).
 */
import { describe, expect, it } from "vitest";
import { type GameStats, playGame } from "./play.ts";

const GAMES = Number(process.env.ENGINE_FUZZ ?? 6);

describe("engine fuzz: random legal play", () => {
  it(`plays ${GAMES} seeded 4-player games of real decks with every invariant after every step`, () => {
    const stats: GameStats[] = [];
    for (let seed = 1; seed <= GAMES; seed++) stats.push(playGame(seed));
    const avg = (f: (g: GameStats) => number) =>
      (stats.reduce((a, g) => a + f(g), 0) / stats.length).toFixed(1);
    const ends: Record<string, number> = {};
    for (const g of stats) ends[g.end] = (ends[g.end] ?? 0) + 1;
    console.log(
      `games ${stats.length}: avg turns ${avg((g) => g.turns)}, avg steps ${avg((g) => g.steps)}, avg refusals ${avg((g) => g.refusals)}, avg manual windows ${avg((g) => g.manualWindows)}\nends ${JSON.stringify(ends)}`,
    );
    expect(stats.length).toBe(GAMES);
  }, 600_000);
});
