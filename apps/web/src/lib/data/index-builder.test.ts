import { buildIndex, type CompactCard, type CompactPrint } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import {
  buildNameIndex,
  NameIndexBuilder,
  nameKeys,
  namesOnly,
  printMaps,
  withPrints,
} from "./index-builder";

const card = (oid: string, name: string): CompactCard =>
  ({
    oid,
    name,
    layout: "normal",
    mc: "",
    mv: 0,
    type: "",
    text: "",
    ci: "",
    colors: "",
    kw: [],
    leg: {},
    eur: null,
    img: "",
    set: "tst",
  }) as CompactCard;
const print = (id: string, oid: string, set: string, cn: string, lang = "en"): CompactPrint => ({
  id,
  oid,
  set,
  cn,
  lang,
  eur: null,
  eurFoil: null,
});

// Enough cards to span several slices, plus the tricky cases buildIndex resolves by order.
const cards: CompactCard[] = [
  card("dfc", "Delver of Secrets // Insectile Aberration"),
  card("adv", "Bonecrusher Giant // Stomp"),
  ...Array.from({ length: 4500 }, (_, i) => card(`c${i}`, `Card ${i}`)),
  // A real card named like another card's front face must win over the alias.
  card("full", "Bonecrusher Giant"),
  card("dup1", "Æther Vial"),
  card("dup2", "Aether Vial"),
  card("late-dfc", "Card 7 // Back"),
];
const prints: CompactPrint[] = [
  print("A1", "c1", "ONE", "1", "ja"),
  print("a2", "c1", "one", " 1 ", "en"),
  print("a3", "c2", "one", "1", "de"),
  ...Array.from({ length: 4500 }, (_, i) => print(`p${i}`, `c${i % 50}`, "big", String(i))),
];

const pauses = () => {
  let n = 0;
  return { pause: async () => void n++, count: () => n };
};

describe("index builder", () => {
  it("builds the same name map as core buildIndex, in slices", async () => {
    const want = buildIndex(cards, []).byName;
    const p = pauses();
    const got = await buildNameIndex(cards, p.pause);
    expect([...got.entries()]).toEqual([...want.entries()]);
    for (const [k, v] of want) expect(got.get(k)).toBe(v);
    expect(got.get("bonecrusher giant")?.oid).toBe("full");
    expect(got.get("delver of secrets")?.oid).toBe("dfc");
    expect(p.count()).toBeGreaterThan(1);
  });

  it("gives the same name map when the keys are computed elsewhere, slice by slice (the worker path)", () => {
    const want = buildIndex(cards, []).byName;
    const b = new NameIndexBuilder();
    for (let i = 0; i < cards.length; i += 700) {
      const slice = cards.slice(i, i + 700);
      b.add(slice, structuredClone(nameKeys(slice)));
    }
    const got = b.finish();
    expect([...got.entries()]).toEqual([...want.entries()]);
  });

  it("builds the same printing maps as core buildIndex", () => {
    const want = buildIndex([], prints);
    const got = printMaps(prints);
    expect([...got.byPrintId.entries()]).toEqual([...want.byPrintId.entries()]);
    expect([...got.bySetCn.entries()]).toEqual([...want.bySetCn.entries()]);
    expect([...got.printsByOid.entries()]).toEqual([...want.printsByOid.entries()]);
    expect(got.bySetCn.get("one|1")?.id).toBe("a2");
  });

  it("withPrints builds the printing maps once, on first use, equal to core buildIndex", async () => {
    let reads = 0;
    const counted = new Proxy(prints, {
      get(target, key, recv) {
        if (key === Symbol.iterator) reads++;
        return Reflect.get(target, key, recv);
      },
    });
    const byName = await buildNameIndex(cards);
    const idx = withPrints(byName, counted);
    expect(reads).toBe(0);
    const want = buildIndex(cards, prints);
    expect([...idx.bySetCn.entries()]).toEqual([...want.bySetCn.entries()]);
    expect([...idx.byPrintId.entries()]).toEqual([...want.byPrintId.entries()]);
    expect([...idx.printsByOid.entries()]).toEqual([...want.printsByOid.entries()]);
    expect([...idx.byName.entries()]).toEqual([...want.byName.entries()]);
    expect(reads).toBe(1);
  });

  it("a names-only index has empty printing maps", async () => {
    const idx = namesOnly(await buildNameIndex(cards));
    expect(idx.byName.size).toBeGreaterThan(0);
    expect(idx.byPrintId.size).toBe(0);
    expect(idx.bySetCn.size).toBe(0);
    expect(idx.printsByOid.size).toBe(0);
  });
});
