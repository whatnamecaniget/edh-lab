import { describe, expect, it } from "vitest";
import { BoardCtx } from "./board.svelte";
import type { TableClient } from "./client";
import type { GameView } from "./model";

/** The button on the manual window calls these three methods. */
describe("the Should be automatic button (T-196c)", () => {
  const ctx = () => {
    const c = new BoardCtx({} as unknown as TableClient, new Map());
    c.view = { turn: { number: 6 }, ruleMode: "assist" } as unknown as GameView;
    c.seed = 12;
    return c;
  };

  it("records the card, reason, turn, rules mode and seed, then shows Noted", () => {
    const c = ctx();
    const e = c.reportEntry("Skullclamp", "resolve: Resolve by hand", "Draw two cards.");
    expect(c.reportNoted(e)).toBe(false);
    c.report(e);
    expect(c.reportNoted(e)).toBe(true);
    expect(c.reportCount).toBe(1);
    expect(c.reports.all()[0]).toMatchObject({ card: "Skullclamp", turn: 6, ruleMode: "assist", seed: 12 });
  });

  it("a second press for the same window adds nothing", () => {
    const c = ctx();
    const e = c.reportEntry("Skullclamp", "resolve: Resolve by hand", "");
    c.report(e);
    c.report(e);
    expect(c.reportCount).toBe(1);
  });
});
