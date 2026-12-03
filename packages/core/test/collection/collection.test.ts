import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { CompactCard, CompactPrint } from "../../src/card.ts";
import {
  buildIndex,
  type CollectionRow,
  detectFormat,
  type ImportFormat,
  matchRows,
  parseCollection,
  parseCsv,
} from "../../src/collection/index.ts";
import { fakeId, generate, POOL } from "./fixtures/generate.ts";

const dir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const load = (f: string): string => readFileSync(join(dir, f), "utf8");
const expected = generate(200, 14);

describe("csv parser", () => {
  it("handles quotes, escaped quotes, CRLF, BOM and embedded newlines", () => {
    const t = '﻿a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n\r\n1,,3';
    expect(parseCsv(t)).toEqual([
      ["a", "b", "c"],
      ["x, y", 'say "hi"', "line1\nline2"],
      ["1", "", "3"],
    ]);
  });
  it("handles a missing final newline and empty trailing field", () => {
    expect(parseCsv("a,b\n1,")).toEqual([
      ["a", "b"],
      ["1", ""],
    ]);
  });
});

describe("fixtures", () => {
  const formats: [ImportFormat, string][] = [
    ["manabox", "manabox.csv"],
    ["dragonshield", "dragonshield.csv"],
    ["moxfield", "moxfield.csv"],
    ["delver", "delver.csv"],
    ["archidekt", "archidekt.csv"],
  ];
  for (const [format, file] of formats) {
    it(`${format}: detects, parses 100% of 200 rows with correct foil/qty/lang`, () => {
      const text = load(file);
      expect(detectFormat(text)).toBe(format);
      const { rows, warnings } = parseCollection(text);
      expect(warnings).toEqual([]);
      expect(rows).toHaveLength(200);
      rows.forEach((r, i) => {
        const e = expected[i];
        expect(r.source).toBe(format);
        expect(r.name).toBe(e?.name);
        expect(r.qty).toBe(e?.qty);
        expect(r.foil).toBe(e?.foil);
        expect(r.lang).toBe(e?.lang);
        expect(r.set).toBe(e?.set);
        expect(r.cn).toBe(e?.cn);
      });
    });
  }
  it("manabox and archidekt carry scryfall ids", () => {
    const r = parseCollection(load("manabox.csv")).rows[0];
    expect(r?.scryfallId).toBe(fakeId("c21", "263"));
    expect(parseCollection(load("archidekt.csv")).rows[0]?.scryfallId).toBe(fakeId("c21", "263"));
  });
  it("tolerates case-insensitive headers, extra and missing optional columns", () => {
    const t = "NAME,SET CODE,FOIL,QUANTITY,Scryfall ID,Whatever\nSol Ring,C21,foil,2,,x\n";
    const { rows } = parseCollection(t, "manabox");
    expect(rows).toEqual([{ name: "Sol Ring", set: "c21", foil: true, qty: 2, source: "manabox" }]);
  });
  it("dragonshield: sep= line and LF endings", () => {
    const t =
      "sep=,\nFolder Name,Quantity,Card Name,Set Code,Card Number,Printing,Language\nB,3,Sol Ring,C21,263,Foil,German\n";
    expect(parseCollection(t).rows[0]).toMatchObject({
      qty: 3,
      foil: true,
      lang: "de",
      set: "c21",
      cn: "263",
    });
  });
});

describe("plain text", () => {
  it("parses common line shapes and skips noise", () => {
    const t = [
      "# my list",
      "// comment",
      "Commander",
      "1 Atraxa, Praetors' Voice",
      "",
      "Deck",
      "4 Sol Ring",
      "1x Sol Ring (C21) 263",
      "Sol Ring *F*",
      "2x Fire // Ice (APC) 128 *F*",
      "Sideboard",
    ].join("\r\n");
    expect(detectFormat(t)).toBe("text");
    const { rows, warnings } = parseCollection(t);
    expect(warnings).toEqual([]);
    expect(rows).toEqual([
      { name: "Atraxa, Praetors' Voice", qty: 1, foil: false, source: "text" },
      { name: "Sol Ring", qty: 4, foil: false, source: "text" },
      { name: "Sol Ring", qty: 1, foil: false, set: "c21", cn: "263", source: "text" },
      { name: "Sol Ring", qty: 1, foil: true, source: "text" },
      { name: "Fire // Ice", qty: 2, foil: true, set: "apc", cn: "128", source: "text" },
    ]);
  });
});

const card = (oid: string, name: string): CompactCard => ({
  oid,
  name,
  layout: name.includes("//") ? "transform" : "normal",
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
  set: "",
});
const print = (oid: string, set: string, cn: string): CompactPrint => ({
  id: fakeId(set, cn),
  oid,
  set,
  cn,
  lang: "en",
  eur: null,
  eurFoil: null,
});
const row = (o: Partial<CollectionRow> & { name: string }): CollectionRow => ({
  qty: 1,
  foil: false,
  source: "text",
  ...o,
});

describe("matching", () => {
  const cards = [
    card("o-sol", "Sol Ring"),
    card("o-delver", "Delver of Secrets // Insectile Aberration"),
    card("o-fire", "Fire // Ice"),
    card("o-jötun", "Jötun Grunt"),
  ];
  const prints = [
    print("o-sol", "c21", "263"),
    print("o-sol", "cmd", "259"),
    print("o-delver", "isd", "51"),
    print("o-fire", "apc", "128"),
  ];
  const idx = buildIndex(cards, prints);

  it("prefers scryfallId, then set+cn, then name", () => {
    const r = matchRows(
      [
        row({ name: "Wrong", scryfallId: fakeId("cmd", "259"), set: "c21", cn: "263" }),
        row({ name: "Wrong", set: "C21", cn: "263" }),
        row({ name: "sol ring" }),
        row({ name: "Fire // Ice", set: "c21", cn: "263" }),
      ],
      idx,
    );
    expect(r.unmatched).toEqual([]);
    expect(r.matched).toEqual([
      { oid: "o-sol", printId: fakeId("cmd", "259"), qty: 1, foil: false },
      { oid: "o-sol", printId: fakeId("c21", "263"), qty: 1, foil: false },
      { oid: "o-sol", qty: 1, foil: false },
      { oid: "o-fire", qty: 1, foil: false }, // set+cn points at Sol Ring but the name says Fire // Ice
    ]);
  });
  it("matches front faces, split names and diacritics case-insensitively", () => {
    const r = matchRows(
      [
        row({ name: "DELVER OF SECRETS" }),
        row({ name: "Fire // Ice" }),
        row({ name: "Fire" }),
        row({ name: "Jotun Grunt" }),
      ],
      idx,
    );
    expect(r.matched.map((m) => m.oid)).toEqual(["o-delver", "o-fire", "o-jötun"]);
    expect(r.matched.find((m) => m.oid === "o-fire")?.qty).toBe(2);
  });
  it("merges duplicates by (oid, printId, foil) and reports unmatched with a reason", () => {
    const r = matchRows(
      [
        row({ name: "Sol Ring", qty: 2 }),
        row({ name: "Sol Ring", qty: 3 }),
        row({ name: "Sol Ring", qty: 1, foil: true }),
        row({ name: "Nonexistent Card" }),
      ],
      idx,
    );
    expect(r.matched).toEqual([
      { oid: "o-sol", qty: 5, foil: false },
      { oid: "o-sol", qty: 1, foil: true },
    ]);
    expect(r.unmatched).toHaveLength(1);
    expect(r.unmatched[0]?.reason).toMatch(/Nonexistent Card/);
  });
  it("matches fixture rows against the pool", () => {
    const poolCards = POOL.map((p, i) => card(`o${i}`, p.name));
    const poolPrints = POOL.map((p, i) => print(`o${i}`, p.set, p.cn));
    const pidx = buildIndex(poolCards, poolPrints);
    for (const f of ["manabox.csv", "dragonshield.csv", "moxfield.csv", "delver.csv", "archidekt.csv"]) {
      const { rows } = parseCollection(load(f));
      const r = matchRows(rows, pidx);
      expect(r.unmatched).toEqual([]);
      expect(r.matched.reduce((n, m) => n + m.qty, 0)).toBe(rows.reduce((n, x) => n + x.qty, 0));
    }
  });
});

describe("performance", () => {
  it("parses + matches 5,000 rows in < 3 s (generous margin; typically ~50 ms)", () => {
    const lines = ["Name,Set code,Set name,Collector number,Foil,Rarity,Quantity,Scryfall ID,Language"];
    const cards: CompactCard[] = [];
    const prints: CompactPrint[] = [];
    for (let i = 0; i < 4000; i++) {
      cards.push(card(`oid${i}`, `Card Number ${i}`));
      prints.push(print(`oid${i}`, `s${i % 90}`, String(i)));
    }
    for (let i = 0; i < 5000; i++) {
      const k = (i * 7) % 4000;
      lines.push(
        `"Card Number ${k}",s${k % 90},X,${k},${i % 9 === 0 ? "foil" : "normal"},rare,${1 + (i % 3)},,en`,
      );
    }
    const text = lines.join("\r\n");
    const t0 = performance.now();
    const { rows } = parseCollection(text);
    const res = matchRows(rows, buildIndex(cards, prints));
    const ms = performance.now() - t0;
    expect(rows).toHaveLength(5000);
    expect(res.unmatched).toHaveLength(0);
    expect(ms).toBeLessThan(3000);
  });
});
