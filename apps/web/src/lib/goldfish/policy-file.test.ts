import { DEFAULT_POLICY } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { parsePolicyFile } from "./policy-file";

const dist = (median: number | null, mean: number, mana: number) => ({
  objective: 0,
  keyTurn: { median, mean, byTurn: [] },
  manaSpent: mana,
});
const iv = (mean: number) => ({ mean, se: 0.1, lo: mean - 0.2, hi: mean + 0.2 });
const file = (over: Record<string, unknown> = {}) => ({
  improved: true,
  verdict: "Tuned policy published.",
  policy: { ...DEFAULT_POLICY, rampFirst: 2 },
  objective: { maxTurns: 10 },
  heldOut: {
    games: 10000,
    before: dist(5, 5.4, 31),
    after: dist(null, 4.9, 30),
    keyTurnDifference: iv(-0.5),
    manaDifference: iv(-1),
    tradeOff: "Earlier for less mana.",
  },
  ...over,
});

describe("parsePolicyFile", () => {
  it("reads the held-out numbers and the changed settings", () => {
    const p = parsePolicyFile(file());
    expect(p.improved).toBe(true);
    expect(p.changes).toEqual([{ key: "rampFirst", label: "ramp first", from: 0, to: 2 }]);
    expect(p.after.keyTurnMedian).toBeNull();
    expect(p.games).toBe(10000);
    expect(p.rules.length).toBeGreaterThan(3);
  });
  it("is not an improvement when the tuner kept the default", () => {
    const p = parsePolicyFile(file({ improved: false, policy: {} }));
    expect(p.improved).toBe(false);
    expect(p.changes).toEqual([]);
  });
  it("rejects a bad policy or missing numbers instead of guessing", () => {
    expect(() => parsePolicyFile(file({ policy: { rampFirst: 9 } }))).toThrow();
    expect(() => parsePolicyFile(file({ heldOut: {} }))).toThrow();
    expect(() => parsePolicyFile("x")).toThrow();
  });
});
