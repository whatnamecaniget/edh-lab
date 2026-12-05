import { describe, expect, it } from "vitest";
import type { Estimate, GoldfishReport } from "../sim/report.ts";
import { deckFeatures, MATCHUP_ROLE_TAGS, matchupRoleIndex } from "./features.ts";
import { FEATURE_NAMES } from "./types.ts";

const est = (p: number): Estimate => ({ p, lo: p, hi: p });

/** A goldfish report with only the fields the matchup model reads set to chosen values. */
function report(o: {
  kill: number | null;
  combo?: number | null;
  commander: (number | null)[];
  onCurve4: number;
  colours4: number;
  games?: number;
}): GoldfishReport {
  const maxTurns = 10;
  const flat = (p: number): Estimate[] => Array.from({ length: maxTurns }, () => est(p));
  return {
    games: o.games ?? 1000,
    maxTurns,
    mulligan: { keep7: est(0.8), mean: 0.2, shares: [] },
    lands: { onCurve: flat(o.onCurve4), meanInPlay: [], openingShares: [] },
    mana: { meanAvailable: [], meanSpent: [], allColours: flat(o.colours4) },
    curveOut: est(0.3),
    flood: est(0.1),
    commander: { byTurn: [], median: o.commander, never: [] },
    combo: o.combo === undefined ? null : { byTurn: flat(0.1), median: o.combo, top: [], considered: 1 },
    kill: { byTurn: flat(0.5), median: o.kill, causes: { damage: 0, commander: 0, combo: 0 } },
    decked: est(0),
  };
}

const roles = {
  removal: ["swords", "path", "wrath", "beast-within"],
  boardwipe: ["wrath"],
  sweeper: ["toxic"],
  counterspell: ["counterspell", "swan"],
  tutor: ["demonic", "cultivate", "wilds"],
  ramp: ["cultivate"],
  "protects-creature": ["boots", "swan"],
};

const cards = [
  { oid: "swords", qty: 1 },
  { oid: "path", qty: 1 },
  { oid: "beast-within", qty: 1 },
  { oid: "wrath", qty: 1 },
  { oid: "toxic", qty: 1 },
  { oid: "counterspell", qty: 1 },
  { oid: "swan", qty: 1 },
  { oid: "demonic", qty: 1 },
  { oid: "cultivate", qty: 1 },
  { oid: "wilds", qty: 1, land: true },
  { oid: "boots", qty: 1 },
  { oid: "island", qty: 30, land: true },
];

describe("deckFeatures", () => {
  it("counts each interaction card once, sweeper before counterspell before removal", () => {
    const f = deckFeatures({ deck: "d", cards, roles, bracket: 3, goldfish: null });
    expect(f.counts).toEqual({ removal: 3, counterspell: 2, sweeper: 2, tutor: 1, protection: 2 });
    expect(f.interactionLoad).toBeCloseTo(0.7);
  });

  it("does not count land searchers (lands or ramp-tagged cards) as tutors", () => {
    const f = deckFeatures({ deck: "d", cards, roles, bracket: 3 });
    expect(f.counts.tutor).toBe(1);
  });

  it("accepts a prebuilt role index and gives the same result", () => {
    const a = deckFeatures({ deck: "d", cards, roles, bracket: 3 });
    const b = deckFeatures({ deck: "d", cards, roles: matchupRoleIndex(roles), bracket: 3 });
    expect(b).toEqual(a);
  });

  it("covers the Tagger tags used by the data pipeline", () => {
    expect(Object.values(MATCHUP_ROLE_TAGS).flat()).toEqual(
      expect.arrayContaining([
        "removal",
        "boardwipe",
        "sweeper",
        "counterspell",
        "tutor",
        "protects-creature",
      ]),
    );
  });

  it("a missing goldfish report falls back to role-only features and sets a flag", () => {
    const f = deckFeatures({ deck: "d", cards, roles, bracket: 4 });
    expect(f.roleOnly).toBe(true);
    expect(f.missing).toEqual(["speed", "commanderSpeed", "consistency"]);
    expect(f.values.speed).toBe(0);
    expect(f.values.commanderSpeed).toBe(0);
    expect(f.values.consistency).toBe(0);
    expect(f.values.bracket).toBe(1);
    expect(f.values.removal).not.toBe(0);
    expect(f.goldfish).toEqual({ killTurn: null, commanderTurn: null, consistency: null });
  });

  it("a goldfish report with no games counts as missing", () => {
    const g = report({ kill: 7, commander: [3], onCurve4: 0.8, colours4: 0.8, games: 0 });
    expect(deckFeatures({ deck: "d", cards, roles, bracket: 3, goldfish: g }).roleOnly).toBe(true);
  });

  it("reads speed from the earlier of the kill and combo medians", () => {
    const g = report({ kill: 9, combo: 5, commander: [3], onCurve4: 0.6, colours4: 0.6 });
    const f = deckFeatures({ deck: "d", cards, roles, bracket: 3, goldfish: g });
    expect(f.roleOnly).toBe(false);
    expect(f.missing).toEqual([]);
    expect(f.goldfish.killTurn).toBe(5);
    expect(f.values.speed).toBeCloseTo(2);
    expect(f.pace).toBeCloseTo(1);
  });

  it("a deck that never kills by the last simulated turn is slow, not missing", () => {
    const g = report({ kill: null, commander: [null], onCurve4: 0.6, colours4: 0.6 });
    const f = deckFeatures({ deck: "d", cards, roles, bracket: 3, goldfish: g });
    expect(f.roleOnly).toBe(false);
    expect(f.goldfish.killTurn).toBeNull();
    expect(f.values.speed).toBeLessThan(0);
    expect(f.values.commanderSpeed).toBeLessThan(0);
    expect(f.pace).toBeLessThan(0.5);
  });

  it("a faster deck scores higher speed and pace; a more consistent one higher consistency", () => {
    const fast = report({ kill: 6, commander: [2], onCurve4: 0.9, colours4: 0.9 });
    const slow = report({ kill: 11, commander: [5], onCurve4: 0.5, colours4: 0.4 });
    const a = deckFeatures({ deck: "a", cards, roles, bracket: 3, goldfish: fast });
    const b = deckFeatures({ deck: "b", cards, roles, bracket: 3, goldfish: slow });
    expect(a.values.speed).toBeGreaterThan(b.values.speed);
    expect(a.values.commanderSpeed).toBeGreaterThan(b.values.commanderSpeed);
    expect(a.values.consistency).toBeGreaterThan(b.values.consistency);
    expect(a.pace).toBeGreaterThan(b.pace);
  });

  it("uses the earliest commander median of a partner pair", () => {
    const g = report({ kill: 9, commander: [null, 3], onCurve4: 0.6, colours4: 0.6 });
    expect(deckFeatures({ deck: "d", cards, roles, bracket: 3, goldfish: g }).goldfish.commanderTurn).toBe(3);
  });

  it("all feature values are finite and named", () => {
    const g = report({ kill: 1, commander: [1], onCurve4: 1, colours4: 1 });
    const f = deckFeatures({ deck: "d", cards, roles, bracket: 5, goldfish: g });
    expect(Object.keys(f.values).sort()).toEqual([...FEATURE_NAMES].sort());
    for (const v of Object.values(f.values)) expect(Number.isFinite(v)).toBe(true);
  });

  it("rejects a bracket outside 1-5", () => {
    expect(() => deckFeatures({ deck: "d", cards, roles, bracket: 0 })).toThrow(/bracket/);
    expect(() => deckFeatures({ deck: "d", cards, roles, bracket: Number.NaN })).toThrow(/bracket/);
  });
});
