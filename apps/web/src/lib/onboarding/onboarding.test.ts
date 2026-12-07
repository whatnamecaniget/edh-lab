import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { CollectionStore } from "../collection/store";
import { clearDemo, keysToClear, loadDemo, parseMarker } from "./demo";
import { onboardingState } from "./steps";
import { readStored, removeStored, writeStored } from "./storage";

const none = { collectionLines: 0, commandersVisited: false, decks: 0 };
const ticks = (f: Parameters<typeof onboardingState>[0]) => onboardingState(f).steps.map((s) => s.done);

describe("onboarding steps", () => {
  it("empty profile: nothing ticked, import is next", () => {
    const s = onboardingState(none);
    expect(ticks(none)).toEqual([false, false, false]);
    expect(s.allDone).toBe(false);
    expect(s.nextId).toBe("import");
  });

  it("partial: collection imported ticks step 1 only", () => {
    const f = { ...none, collectionLines: 5 };
    expect(ticks(f)).toEqual([true, false, false]);
    expect(onboardingState(f).nextId).toBe("commander");
  });

  it("partial: visiting commanders ticks step 2", () => {
    expect(ticks({ ...none, collectionLines: 1, commandersVisited: true })).toEqual([true, true, false]);
  });

  it("a saved deck ticks the commander and deck steps", () => {
    expect(ticks({ ...none, decks: 1 })).toEqual([false, true, true]);
  });

  it("done: all three ticked, nothing next", () => {
    const s = onboardingState({ collectionLines: 3, commandersVisited: true, decks: 2 });
    expect(s.allDone).toBe(true);
    expect(s.doneCount).toBe(3);
    expect(s.nextId).toBeNull();
  });

  it("steps link to the right pages", () => {
    expect(onboardingState(none).steps.map((s) => s.href)).toEqual([
      "/collection/import/",
      "/commanders/",
      "/decks/",
    ]);
  });
});

let n = 0;
const stores: CollectionStore[] = [];
const fresh = () => {
  const s = new CollectionStore(`onb-${n++}`);
  stores.push(s);
  return s;
};
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
});
const demo = [
  { oid: "a", foil: false, qty: 1, name: "A" },
  { oid: "b", foil: false, qty: 4, name: "B" },
];

describe("demo collection", () => {
  it("loads into an empty collection and clears again", async () => {
    const s = fresh();
    const marker = await loadDemo(s, demo);
    expect(marker?.rows).toHaveLength(2);
    expect((await s.totals()).cards).toBe(5);
    expect(await clearDemo(s, marker as NonNullable<typeof marker>)).toBe(2);
    expect((await s.totals()).lines).toBe(0);
  });

  it("never loads over a real collection", async () => {
    const s = fresh();
    await s.add({ oid: "real", foil: false, qty: 2, name: "Real" });
    expect(await loadDemo(s, demo)).toBeNull();
    expect((await s.totals()).cards).toBe(2);
  });

  it("clearing keeps real cards added or changed since the demo loaded", async () => {
    const s = fresh();
    const marker = await loadDemo(s, demo);
    await s.add({ oid: "real", foil: false, qty: 3, name: "Real" });
    await s.add({ oid: "b", foil: false, qty: 1, name: "B" }); // b now 5, no longer the demo quantity
    await clearDemo(s, marker as NonNullable<typeof marker>);
    const left = (await s.all()).map((r) => [r.oid, r.qty]).sort();
    expect(left).toEqual([
      ["b", 5],
      ["real", 3],
    ]);
  });

  it("keysToClear ignores lines that are gone", () => {
    expect(keysToClear([], { rows: [{ key: "x", qty: 1 }] })).toEqual([]);
  });

  it("parseMarker rejects junk", () => {
    expect(parseMarker(null)).toBeNull();
    expect(parseMarker("{")).toBeNull();
    expect(parseMarker('{"rows":3}')).toBeNull();
    expect(parseMarker('{"rows":[{"key":"k","qty":2},5]}')).toEqual({ rows: [{ key: "k", qty: 2 }] });
  });
});

describe("onboarding storage", () => {
  const refuse = (): never => {
    throw new Error("blocked");
  };
  const blocked = { getItem: refuse, setItem: refuse, removeItem: refuse };

  it("reads, writes and removes values", () => {
    const m = new Map<string, string>();
    const s = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
    writeStored("k", "1", s);
    expect(readStored("k", s)).toBe("1");
    removeStored("k", s);
    expect(readStored("k", s)).toBeNull();
  });

  it("never throws when storage is blocked or missing", () => {
    for (const s of [blocked, undefined]) {
      expect(readStored("k", s)).toBeNull();
      expect(() => writeStored("k", "1", s)).not.toThrow();
      expect(() => removeStored("k", s)).not.toThrow();
    }
  });
});
