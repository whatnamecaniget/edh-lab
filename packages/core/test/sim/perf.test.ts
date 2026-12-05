import { describe, expect, it } from "vitest";
import { syntheticBenchCombos, syntheticBenchDeck } from "../../src/sim/bench.ts";
import { compileDeck } from "../../src/sim/compile.ts";
import { toReport } from "../../src/sim/report.ts";
import { resolveOptions, runBatch } from "../../src/sim/run.ts";

describe("syntheticBenchDeck", () => {
  const input = syntheticBenchDeck();
  const deck = compileDeck(input, { combos: syntheticBenchCombos() });

  it("is a 100-card deck: 36 lands, one 2-card win combo, profiled from its text", () => {
    expect(input.commanders.length).toBe(1);
    expect(input.cards.reduce((s, e) => s + e.qty, 0)).toBe(99);
    expect(deck.warnings).toEqual([]);
    const lands = [...deck.library].filter((i) => deck.profiles[i]?.kind === "land").length;
    expect(lands).toBe(36);
    expect(deck.combos).toHaveLength(1);
    expect(deck.combos[0]?.pieces).toHaveLength(2);
    expect(deck.combos[0]?.win).toBe("table");
    const tapped = deck.profiles.filter((p) => p.land?.tapped === "always" && p.land.fetch === undefined);
    expect(tapped.length).toBeGreaterThanOrEqual(3);
    expect(deck.profiles.filter((p) => p.land?.fetch !== undefined)).toHaveLength(2);
    expect(deck.profiles.filter((p) => p.mana !== undefined).length).toBeGreaterThanOrEqual(10);
    expect(deck.profiles.filter((p) => p.rampLands !== undefined)).toHaveLength(6);
    expect(deck.profiles.filter((p) => p.draw !== undefined).length).toBeGreaterThanOrEqual(8);
  });

  it("plays sensible games: commander, combo and kills happen", () => {
    const report = toReport(runBatch(deck, resolveOptions({ seed: 5 }), 0, 2000));
    expect(report.lands.meanInPlay[9]).toBeGreaterThan(7);
    expect(report.commander.byTurn[0]?.[9]?.p).toBeGreaterThan(0.7);
    // Two specific cards among ~17 seen by turn 10: about 3%.
    expect(report.combo?.byTurn[9]?.p).toBeGreaterThan(0.01);
    expect(report.kill.byTurn[9]?.p).toBeGreaterThan(0.3);
    expect(report.decked.p).toBe(0);
  });

  it("runs at least 1,000 games per second single-threaded (10 turns)", () => {
    const opts = resolveOptions({ seed: 11, maxTurns: 10 });
    runBatch(deck, opts, 0, 2000); // warm-up
    const games = 10_000;
    const t0 = performance.now();
    const acc = runBatch(deck, opts, 1, games);
    const seconds = (performance.now() - t0) / 1000;
    const rate = games / seconds;
    console.log(`goldfish bench: ${Math.round(rate)} games/s single thread (${games} games, 10 turns)`);
    expect(acc.games).toBe(games);
    expect(rate).toBeGreaterThanOrEqual(1000);
  });
});
