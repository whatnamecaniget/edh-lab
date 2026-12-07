import type { CompactCard, CompactPrint } from "@edh-lab/core";
import { describe, expect, it, vi } from "vitest";
import type { OwnedCard } from "../collection/store";
import { applyView, joinRows, noFilters, setsOf, totalsOf, type View } from "./pipeline";
import { gridLayout, windowRange } from "./virtual";

const TYPES = [
  "Creature — Elf",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Land",
  "Legendary Creature — Dragon",
];
const CIS = ["", "G", "U", "WU", "BR", "WUBRG", "R", "B"];

function gen(n: number): { owned: OwnedCard[]; cards: CompactCard[]; prints: CompactPrint[] } {
  const cards: CompactCard[] = [];
  const prints: CompactPrint[] = [];
  const owned: OwnedCard[] = [];
  for (let i = 0; i < n; i++) {
    const oid = `oid-${i}`;
    const ci = CIS[i % CIS.length] as string;
    cards.push({
      oid,
      name: `Card number ${i}`,
      layout: "normal",
      mc: "{2}",
      mv: i % 9,
      type: TYPES[i % TYPES.length] as string,
      text: i % 3 === 0 ? "Draw a card." : "Gain 2 life.",
      ci,
      colors: ci,
      kw: [],
      leg: { commander: "legal" },
      rank: i + 1,
      eur: (i % 50) / 2,
      img: "",
      set: `s${i % 40}`,
    });
    prints.push({
      id: `p-${i}`,
      oid,
      set: `s${i % 40}`,
      cn: String(i),
      lang: "en",
      eur: (i % 50) / 2,
      eurFoil: null,
    });
    owned.push({
      key: `${oid}|p-${i}|0|en`,
      oid,
      printId: `p-${i}`,
      foil: false,
      lang: "en",
      qty: 1 + (i % 4),
      name: "",
    });
  }
  return { owned, cards, prints };
}

describe("collection view pipeline", () => {
  const { owned, cards, prints } = gen(10_000);
  const { rows } = joinRows(owned, cards, prints);
  const view = (over: Partial<View> = {}): View => ({
    filters: noFilters(),
    query: "",
    sort: "name",
    dir: "asc",
    ...over,
  });

  it("joins every line and reports unknown cards", () => {
    expect(rows).toHaveLength(10_000);
    const j = joinRows([{ ...(owned[0] as OwnedCard), oid: "nope" }], cards, prints);
    expect(j.rows).toHaveLength(0);
    expect(j.unknown).toBe(1);
  });

  it("filter + search + sort over 10k cards runs in under 100 ms", () => {
    const v = view({
      filters: {
        ...noFilters(),
        colours: ["G"],
        types: ["Creature", "Instant"],
        mv: [1, 2, 3],
        minEur: 0.5,
        maxEur: 20,
      },
      query: "t:creature o:draw",
      sort: "price",
      dir: "desc",
    });
    applyView(rows, view({ query: "t:creature" })); // warm the per-card search index
    const t0 = performance.now();
    const out = applyView(rows, v);
    const ms = performance.now() - t0;
    expect(out.rows.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(100);
  });

  it("a cold search over 10k cards, index build included, runs in under 250 ms (CI shares cores)", () => {
    const fresh = joinRows(owned, gen(10_000).cards, prints).rows;
    const t0 = performance.now();
    applyView(fresh, view({ query: "t:creature c:g" }));
    expect(performance.now() - t0).toBeLessThan(250);
  });

  it("search narrows with Scryfall syntax", () => {
    const all = applyView(rows, view()).rows.length;
    const some = applyView(rows, view({ query: "t:creature c:g" })).rows;
    expect(some.length).toBeLessThan(all);
    expect(some.every((r) => r.card.type.toLowerCase().includes("creature") && r.card.ci.includes("G"))).toBe(
      true,
    );
  });

  it("colourless chip matches only empty identity, colour chips need every colour", () => {
    expect(
      applyView(rows, view({ filters: { ...noFilters(), colours: ["C"] } })).rows.every(
        (r) => r.card.ci === "",
      ),
    ).toBe(true);
    const wu = applyView(rows, view({ filters: { ...noFilters(), colours: ["W", "U"] } })).rows;
    expect(wu.every((r) => r.card.ci.includes("W") && r.card.ci.includes("U"))).toBe(true);
    expect(wu.length).toBeGreaterThan(0);
  });

  it("price range excludes unpriced cards and MV 7 means 7 or more", () => {
    const sample = rows.slice(0, 9).map((r, i) => ({ ...r, price: i === 0 ? null : r.price }));
    expect(applyView(sample, view({ filters: { ...noFilters(), minEur: 0 } })).rows).toHaveLength(8);
    const hi = applyView(rows, view({ filters: { ...noFilters(), mv: [7] } })).rows;
    expect(hi.every((r) => r.card.mv >= 7)).toBe(true);
  });

  it("totals follow the filtered rows (price x qty)", () => {
    const one = rows.slice(0, 3);
    const t = totalsOf(one);
    expect(t.cards).toBe(one.reduce((n, r) => n + r.qty, 0));
    expect(t.eur).toBeCloseTo(one.reduce((n, r) => n + (r.price ?? 0) * r.qty, 0));
    expect(totalsOf(applyView(rows, view({ query: "t:land" })).rows).eur).toBeLessThan(totalsOf(rows).eur);
  });

  it("uses the owned printing's foil price, falling back to the card price", () => {
    const o: OwnedCard = { ...(owned[2] as OwnedCard), foil: true };
    const p = prints.map((x) => (x.id === o.printId ? { ...x, eurFoil: 9.99 } : x));
    expect(joinRows([o], cards, p).rows[0]?.price).toBe(9.99);
    expect(joinRows([{ ...o, printId: "" }], cards, p).rows[0]?.price).toBe(cards[2]?.eur);
  });

  it("filters and lists sets by the owned printing, not the card default", () => {
    const o: OwnedCard = { ...(owned[0] as OwnedCard) };
    const p = prints.map((x) => (x.id === o.printId ? { ...x, set: "zzz" } : x));
    const j = joinRows([o], cards, p).rows;
    expect(j[0]?.set).toBe("zzz");
    expect(setsOf(j)).toEqual(["zzz"]);
    expect(applyView(j, view({ filters: { ...noFilters(), set: "zzz" } })).rows).toHaveLength(1);
    expect(applyView(j, view({ filters: { ...noFilters(), set: cards[0]?.set ?? "" } })).rows).toHaveLength(
      0,
    );
    expect(joinRows([{ ...o, printId: "" }], cards, p).rows[0]?.set).toBe(cards[0]?.set);
  });

  it("sorts missing prices and ranks last in both directions", () => {
    const sample = rows.slice(0, 5).map((r, i) => ({ ...r, price: i === 2 ? null : (r.price ?? 1) + i }));
    for (const dir of ["asc", "desc"] as const) {
      const s = applyView(sample, view({ sort: "price", dir })).rows;
      expect(s[s.length - 1]?.price).toBeNull();
    }
  });

  it("returns parser warnings for unsupported keys", () => {
    expect(applyView(rows.slice(0, 5), view({ query: "bogus:1" })).warnings.length).toBeGreaterThan(0);
  });
});

describe("joinRows indexes only what is owned", () => {
  const big = gen(10_000);
  const line = (i: number, over: Partial<OwnedCard> = {}): OwnedCard => ({
    ...(big.owned[i] as OwnedCard),
    ...over,
  });

  it("an empty collection reads neither the cards nor the printings", () => {
    const untouchable = new Proxy([] as CompactCard[], {
      get() {
        throw new Error("read");
      },
    });
    const j = joinRows([], untouchable, untouchable as unknown as CompactPrint[]);
    expect(j).toEqual({ rows: [], unknown: 0 });
  });

  it("indexes only the owned cards and printings, not the whole catalogue", () => {
    const owned = [line(3), line(7, { printId: undefined })];
    const sets = vi.spyOn(Map.prototype, "set");
    try {
      const j = joinRows(owned, big.cards, big.prints);
      expect(j.rows).toHaveLength(2);
      // at most one entry per owned card and per owned printing
      expect(sets.mock.calls.length).toBeLessThanOrEqual(4);
    } finally {
      sets.mockRestore();
    }
  });

  it("gives the same rows as before: printing price and set when owned, card price otherwise", () => {
    const p = big.prints[3] as CompactPrint;
    const dup = { ...p, eur: 99, set: "dup" }; // a repeated printing id: the later one wins, as before
    const j = joinRows(
      [line(3), line(3, { key: "k-foil", foil: true }), line(5, { printId: "missing" })],
      big.cards,
      [...big.prints, dup],
    );
    expect(j.rows.map((r) => [r.price, r.set])).toEqual([
      [99, "dup"],
      [dup.eurFoil ?? 99, "dup"],
      [(big.cards[5] as CompactCard).eur, (big.cards[5] as CompactCard).set],
    ]);
  });
});

describe("windowing", () => {
  it("lays out columns that fill the width", () => {
    const g = gridLayout(1000, 150, 16);
    expect(g.cols).toBe(6);
    expect(g.cols * g.cardWidth + (g.cols - 1) * 16).toBeCloseTo(1000);
    expect(gridLayout(100, 150, 16).cols).toBe(1);
  });

  it("renders only the rows near the viewport", () => {
    const w = windowRange({
      count: 10_000,
      perRow: 5,
      rowHeight: 100,
      top: 5000,
      viewport: 800,
      overscan: 1,
    });
    expect(w.height).toBe(200_000);
    expect(w.start).toBe(49 * 5);
    expect(w.end).toBe(59 * 5);
    expect(w.end - w.start).toBeLessThan(80);
  });

  it("clamps before the list and past the end", () => {
    expect(windowRange({ count: 100, perRow: 4, rowHeight: 50, top: -3000, viewport: 600 })).toMatchObject({
      start: 0,
      end: 0,
    });
    expect(windowRange({ count: 10, perRow: 4, rowHeight: 50, top: 9000, viewport: 600 }).end).toBe(10);
    expect(windowRange({ count: 0, perRow: 4, rowHeight: 50, top: 0, viewport: 600 })).toEqual({
      start: 0,
      end: 0,
      height: 0,
    });
  });
});
