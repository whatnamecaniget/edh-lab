/**
 * Performance: an explicit default policy against the engine without one. Both arms run the same engine code,
 * so the true ratio is 1 and any distance from it is timing noise. This file is named `*perf.test.ts` so the
 * package's test script runs it after the other tests, one timing file at a time: other test files running
 * beside it move the ratio by several percent.
 */
import { describe, expect, it } from "vitest";
import { syntheticBenchCombos, syntheticBenchDeck } from "../../src/sim/bench.ts";
import { compileDeck } from "../../src/sim/compile.ts";
import { createGameState, playGame } from "../../src/sim/engine.ts";
import { DEFAULT_POLICY, type Policy, withPolicy } from "../../src/sim/policy.ts";
import { createRng, deriveSeed } from "../../src/sim/rng.ts";
import { resolveOptions } from "../../src/sim/run.ts";
import { createGameRecord, type GoldfishOptions, resetGameRecord } from "../../src/sim/types.ts";

describe("default policy performance", () => {
  const deck = compileDeck(syntheticBenchDeck(), { combos: syntheticBenchCombos() });

  it("perf: an explicit default policy keeps at least 95% of the engine's throughput", () => {
    const opts = resolveOptions({ seed: 11, maxTurns: 10 });
    const o = withPolicy(opts, DEFAULT_POLICY);
    const games = 100; // a few ms: short enough that most runs are not preempted on a loaded machine
    // One timing loop for both arms; only the policy argument differs. Two loops (this file's own against
    // runBatch's) are optimised separately by V8 and differed by up to 13% either way on CI with the same
    // engine code underneath.
    const run = (runOpts: GoldfishOptions, p?: Readonly<Policy>): number => {
      const state = createGameState(deck, runOpts, p);
      const rec = createGameRecord(runOpts.maxTurns, deck.commanders.length);
      const rng = createRng(deriveSeed(11, 1));
      const t0 = performance.now();
      for (let g = 0; g < games; g++) {
        resetGameRecord(rec);
        playGame(deck, runOpts, rng, state, rec);
      }
      return games / (performance.now() - t0);
    };
    const plainRun = (): number => run(opts);
    const withPolicyRun = (): number => run(o, { ...DEFAULT_POLICY });
    for (let i = 0; i < 25; i++) {
      plainRun();
      withPolicyRun(); // warm-up
    }
    // Each round times both arms back to back (alternating who goes first), so load hits both alike, and the
    // median of the per-round ratios ignores the rounds where only one arm was interrupted. Comparing the best
    // round of each arm instead still fell below 0.95 on a loaded machine.
    const ratios: number[] = [];
    for (let i = 0; i < 201; i++) {
      const first = i % 2 === 0 ? plainRun() : withPolicyRun();
      const second = i % 2 === 0 ? withPolicyRun() : plainRun();
      ratios.push(i % 2 === 0 ? second / first : first / second);
    }
    const ratio = ratios.sort((a, b) => a - b)[100] as number;
    console.log(`goldfish default policy: ${ratio.toFixed(3)} of the engine's throughput`);
    expect(ratio).toBeGreaterThanOrEqual(0.95);
  }, 60_000); // 450 timed runs can pass the default 5 s on a loaded machine
});
