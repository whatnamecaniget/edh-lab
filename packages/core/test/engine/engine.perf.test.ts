/**
 * Speed of submit and legalIntents on developed 4-player boards of real 99-card decks (random legal play).
 * Budgets: submit ~5 ms typical, legalIntents ~30 ms (loose asserts: shared CI machines vary).
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import { concreteIntents, createRng } from "./bot.ts";
import { seat } from "./helpers.ts";

const pct = (xs: number[], p: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] ?? 0;
};

describe("engine performance", () => {
  it("submit and legalIntents stay fast on 4-player boards", () => {
    const submitMs: number[] = [];
    const legalMs: number[] = [];
    const legalPriorityMs: number[] = [];
    const viewMs: number[] = [];
    for (let seed = 1; seed <= 3; seed++) {
      const r = engine.createGame(
        [0, 1, 2, 3].map((d) => seat(d)),
        { seed },
      );
      if (!r.ok) throw new Error();
      let s: GameState = r.state;
      const rng = createRng(seed);
      for (let i = 0; i < 1500 && s.phase !== "ended" && (s.turn?.turn.number ?? 0) < 40; i++) {
        const actor = engine.pendingActors(s)[0] as number;
        let t = performance.now();
        const legal = engine.legalIntents(s, actor);
        const took = performance.now() - t;
        legalMs.push(took);
        if (legal.pass) legalPriorityMs.push(took);
        t = performance.now();
        engine.viewForSeat(s, (actor + 1) % 4);
        viewMs.push(performance.now() - t);
        const options = concreteIntents(rng, s, actor);
        const intent = options[rng.int(options.length)];
        t = performance.now();
        const res = engine.submit(s, intent, actor);
        submitMs.push(performance.now() - t);
        if (res.ok) s = res.state;
      }
    }
    const line = (name: string, xs: number[]) =>
      `${name}: median ${pct(xs, 50).toFixed(2)} ms, p95 ${pct(xs, 95).toFixed(2)} ms, max ${Math.max(...xs).toFixed(1)} ms (n=${xs.length})`;
    console.log(
      [
        line("submit", submitMs),
        line("legalIntents", legalMs),
        line("legalIntents with priority", legalPriorityMs),
        line("viewForSeat", viewMs),
      ].join("\n"),
    );
    expect(pct(submitMs, 50)).toBeLessThan(20);
    expect(pct(legalMs, 50)).toBeLessThan(60);
    expect(pct(legalPriorityMs, 50)).toBeLessThan(60);
  }, 300_000);
});
