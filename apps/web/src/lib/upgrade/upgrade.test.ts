import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, normaliseBudget, normaliseCap, parsePrefs, serialisePrefs, slug } from "./model";

describe("normaliseBudget", () => {
  it("clamps to 0..200 and rounds to cents", () => {
    expect(normaliseBudget(-5)).toBe(0);
    expect(normaliseBudget(9999)).toBe(200);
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
  it("keeps a positive amount", () => {
    expect(normaliseCap("3.5")).toBe(3.5);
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
