import { describe, expect, it } from "vitest";
import { parseEdhrecExpensive } from "../../src/index.ts";

describe("parseEdhrecExpensive", () => {
  it("passes a published file through", () => {
    const file = { schemaVersion: 1, commanders: { a: { deckCount: 3, cards: [["b", 90, 0.5]] } } };
    expect(parseEdhrecExpensive(file).commanders.a?.cards).toEqual([["b", 90, 0.5]]);
  });

  it("gives no commanders for a missing or unreadable file", () => {
    for (const v of [undefined, null, 3, "x", {}, { commanders: null }, { commanders: [] }])
      expect(parseEdhrecExpensive(v)).toEqual({ commanders: {} });
  });
});
