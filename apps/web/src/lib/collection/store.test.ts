import "fake-indexeddb/auto";
import { buildIndex, type CompactCard, type CompactPrint } from "@edh-lab/core";
import { afterEach, describe, expect, it } from "vitest";
import { planImport } from "./plan";
import { BackupError, CollectionStore, ownedKey, parseBackup } from "./store";

let n = 0;
const stores: CollectionStore[] = [];
const fresh = (): CollectionStore => {
  const s = new CollectionStore(`test-${n++}`);
  stores.push(s);
  return s;
};
afterEach(() => {
  for (const s of stores.splice(0)) s.close();
});

describe("collection store", () => {
  it("merge sums quantities on the same key and keeps distinct keys apart", async () => {
    const s = fresh();
    await s.merge([{ oid: "a", printId: "p1", foil: false, qty: 2, name: "A" }]);
    await s.merge([
      { oid: "a", printId: "p1", foil: false, qty: 3 },
      { oid: "a", printId: "p1", foil: true, qty: 1 },
    ]);
    const rows = await s.all();
    expect(rows).toHaveLength(2);
    const plain = rows.find((r) => !r.foil);
    expect(plain?.qty).toBe(5);
    expect(plain?.name).toBe("A");
    expect(await s.totals()).toEqual({ lines: 2, unique: 1, cards: 6 });
  });

  it("add sums one line onto the stored collection", async () => {
    const s = fresh();
    await s.add({ oid: "a", foil: false, qty: 1 });
    await s.add({ oid: "a", foil: false, qty: 1 });
    expect((await s.all())[0]?.qty).toBe(2);
  });

  it("replace clears first", async () => {
    const s = fresh();
    await s.merge([{ oid: "old", foil: false, qty: 9 }]);
    await s.replace([{ oid: "new", foil: false, qty: 1 }]);
    const rows = await s.all();
    expect(rows.map((r) => r.oid)).toEqual(["new"]);
  });

  it("remove and clear", async () => {
    const s = fresh();
    await s.merge([
      { oid: "a", foil: false, qty: 1 },
      { oid: "b", foil: false, qty: 1 },
    ]);
    await s.remove(ownedKey({ oid: "a", foil: false }));
    expect((await s.all()).map((r) => r.oid)).toEqual(["b"]);
    await s.clear();
    expect(await s.totals()).toEqual({ lines: 0, unique: 0, cards: 0 });
  });

  it("backup then restore round trips, replacing what was there", async () => {
    const a = fresh();
    await a.merge([
      { oid: "a", printId: "p", foil: true, lang: "de", qty: 4, name: "Alpha" },
      { oid: "b", foil: false, qty: 1, name: "Beta" },
    ]);
    const text = JSON.stringify(await a.backup(new Date("2026-01-02T03:04:05Z")));
    const b = fresh();
    await b.merge([{ oid: "junk", foil: false, qty: 7 }]);
    expect(await b.restore(text)).toBe(2);
    const sort = (x: { key: string }[]) => [...x].sort((p, q) => p.key.localeCompare(q.key));
    expect(sort(await b.all())).toEqual(sort(await a.all()));
    expect(JSON.parse(text).schema).toBe(1);
  });

  it("an invalid backup throws and leaves the collection untouched", async () => {
    const s = fresh();
    await s.merge([{ oid: "keep", foil: false, qty: 1 }]);
    await expect(s.restore("not json")).rejects.toBeInstanceOf(BackupError);
    await expect(
      s.restore(JSON.stringify({ app: "edh-lab", kind: "collection", schema: 99, rows: [] })),
    ).rejects.toThrow(/newer/);
    const bad = { app: "edh-lab", kind: "collection", schema: 1, rows: [{ oid: "x", qty: -1 }] };
    await expect(s.restore(JSON.stringify(bad))).rejects.toThrow(/malformed/);
    expect((await s.all()).map((r) => r.oid)).toEqual(["keep"]);
    expect(() => parseBackup("{}")).toThrow(/not an EDH Lab/);
  });
});

describe("import plan", () => {
  const cards: CompactCard[] = Array.from({ length: 2000 }, (_, i) => ({
    oid: `oid-${i}`,
    name: `Card ${i}`,
    layout: "normal",
    mc: "",
    mv: 0,
    type: "Artifact",
    text: "",
    ci: "",
    colors: "",
    kw: [],
    leg: {},
  })) as unknown as CompactCard[];
  const prints: CompactPrint[] = cards.map((c, i) => ({
    id: `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`,
    oid: c.oid,
    set: "tst",
    cn: String(i),
    lang: "en",
    eur: 1,
    eurFoil: null,
  }));
  const index = buildIndex(cards, prints);

  it("5,000-row import plans and commits in < 3 s, unmatched kept with reason", async () => {
    const lines: string[] = [];
    for (let i = 0; i < 4900; i++) lines.push(`${(i % 3) + 1} Card ${i % 2000}`);
    for (let i = 0; i < 100; i++) lines.push(`1 Missing Card ${i}`);
    const t0 = performance.now();
    const plan = planImport(lines.join("\n"), index);
    const s = fresh();
    await s.merge(plan.inputs);
    const ms = performance.now() - t0;
    expect(plan.rowCount).toBe(5000);
    expect(plan.match.unmatched).toHaveLength(100);
    expect(plan.match.unmatched[0]?.reason).toContain("Missing Card 0");
    expect((await s.totals()).unique).toBe(2000);
    expect(ms).toBeLessThan(3000);
  });

  it("carries name and language from the index into stored lines", () => {
    const plan = planImport("2 Card 5", index);
    expect(plan.inputs).toEqual([{ oid: "oid-5", foil: false, qty: 2, name: "Card 5" }]);
  });
});
