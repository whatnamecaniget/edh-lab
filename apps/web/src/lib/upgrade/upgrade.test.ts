import { describe, expect, it } from "vitest";
import {
  BUDGET_STOPS,
  budgetAt,
  DEFAULT_PREFS,
  MAX_BUDGET,
  normaliseBudget,
  normaliseCap,
  parsePrefs,
  serialisePrefs,
  slug,
  stopIndex,
} from "./model";

describe("normaliseBudget", () => {
  it("clamps to 0..5000 and rounds to cents", () => {
    expect(MAX_BUDGET).toBe(5000);
    expect(normaliseBudget(-5)).toBe(0);
    expect(normaliseBudget(5000)).toBe(5000);
    expect(normaliseBudget("2000")).toBe(2000);
    expect(normaliseBudget(99999)).toBe(5000);
    expect(normaliseBudget("12.345")).toBe(12.35);
  });
  it("uses the fallback for junk", () => {
    expect(normaliseBudget("")).toBe(25);
    expect(normaliseBudget("abc", 5)).toBe(5);
    expect(normaliseBudget(Number.NaN)).toBe(25);
  });
});

describe("normaliseCap", () => {
  it("is null for empty, zero or junk", () => {
    expect(normaliseCap("")).toBeNull();
    expect(normaliseCap(0)).toBeNull();
    expect(normaliseCap("x")).toBeNull();
    expect(normaliseCap(-1)).toBeNull();
  });
  it("keeps a positive amount, up to 5000", () => {
    expect(normaliseCap("3.5")).toBe(3.5);
    expect(normaliseCap(5000)).toBe(5000);
    expect(normaliseCap("750")).toBe(750);
    expect(normaliseCap(99999)).toBe(5000);
  });
});

describe("budget slider stops", () => {
  it("run from 0 to 5000, rising, in 1 euro steps up to 30", () => {
    expect(budgetAt(0)).toBe(0);
    expect(budgetAt(BUDGET_STOPS.length - 1)).toBe(5000);
    for (let i = 1; i < BUDGET_STOPS.length; i++) {
      expect(BUDGET_STOPS[i] as number).toBeGreaterThan(BUDGET_STOPS[i - 1] as number);
    }
    for (let b = 0; b <= 30; b++) expect(BUDGET_STOPS).toContain(b);
    expect(BUDGET_STOPS.length).toBeLessThan(200);
  });
  it("maps a budget to the nearest stop at or below it", () => {
    for (let i = 0; i < BUDGET_STOPS.length; i++) expect(stopIndex(budgetAt(i))).toBe(i);
    expect(budgetAt(stopIndex(12.5))).toBe(12);
    expect(budgetAt(stopIndex(37))).toBe(35);
    expect(stopIndex(-3)).toBe(0);
    expect(stopIndex(99999)).toBe(BUDGET_STOPS.length - 1);
    expect(budgetAt(-1)).toBe(0);
    expect(budgetAt(9999)).toBe(5000);
  });
});

describe("prefs", () => {
  it("round-trips", () => {
    const p = { deckId: "d1", budgetEur: 40, capEur: 8 };
    expect(parsePrefs(serialisePrefs(p))).toEqual(p);
  });
  it("falls back on broken storage", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{nope")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("null")).toEqual(DEFAULT_PREFS);
  });
});

describe("slug", () => {
  it("makes a file-safe name", () => {
    expect(slug("Krenko, Goblin Boss!")).toBe("krenko-goblin-boss");
    expect(slug("***")).toBe("deck");
  });
});
