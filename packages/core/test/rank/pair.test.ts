import { describe, expect, it } from "vitest";
import { edhrecPagesFor, pairKey, splitPairKey } from "../../src/rank/index.ts";
import type { EdhrecInput } from "../../src/rank/types.ts";

const page = (n: number) => ({ n, deckCount: 10, themes: [], cards: [] as [string, number, number][] });

describe("pair keys", () => {
  it("CR 702.124h: the key is the two oracle ids sorted and joined by +, in either order", () => {
    expect(pairKey("bbb", "aaa")).toBe("aaa+bbb");
    expect(pairKey("aaa", "bbb")).toBe("aaa+bbb");
  });

  it("splits pair keys and rejects single keys", () => {
    expect(splitPairKey("aaa+bbb")).toEqual(["aaa", "bbb"]);
    expect(splitPairKey("aaa")).toBeNull();
    expect(splitPairKey("a+b+c")).toBeNull();
    expect(splitPairKey("a+")).toBeNull();
  });
});

describe("edhrecPagesFor", () => {
  const edhrec: EdhrecInput = { commanders: { a: page(1), b: page(2), "a+b": page(3) } };
  it("CR 903.3c: two commanders use the pair page when cached", () => {
    expect(edhrecPagesFor([{ oid: "b" }, { oid: "a" }], edhrec).map((p) => p.n)).toEqual([3]);
  });
  it("falls back to both single pages without a pair page", () => {
    const e: EdhrecInput = { commanders: { a: page(1), b: page(2) } };
    expect(edhrecPagesFor([{ oid: "a" }, { oid: "b" }], e).map((p) => p.n)).toEqual([1, 2]);
  });
  it("one commander uses its own page; an unknown one gives nothing", () => {
    expect(edhrecPagesFor([{ oid: "a" }], edhrec).map((p) => p.n)).toEqual([1]);
    expect(edhrecPagesFor([{ oid: "zz" }], edhrec)).toEqual([]);
  });
});
