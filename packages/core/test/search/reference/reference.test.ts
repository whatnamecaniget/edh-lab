/**
 * F2 gate: our Scryfall-syntax subset must return the same cards as Scryfall for the queries in
 * queries.json. Expected result sets (scryfall.json) come from the live Scryfall API via
 * `node scripts/gate/fetch-reference.mjs`. The card data is NOT committed: point EDH_CARDS_JSON at an
 * uncompressed cards.json from the `data` branch (see scripts/gate/run-reference.mjs). Skipped otherwise,
 * so `pnpm test` stays hermetic.
 *
 * Optional: EDH_REPORT=<path> writes a per-query JSON report (status, extra/missing names).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import { search } from "../../../src/search/index.ts";

interface RefResult {
  q: string;
  total: number;
  ids: string[];
  error: string | null;
}
interface RefFile {
  fetchedAt: string;
  idLength: number;
  results: RefResult[];
}

/**
 * Queries whose Scryfall meaning depends on data CompactCard does not carry (per-printing set, rarity,
 * price, reprint status). They are checked and reported, but a mismatch does not fail the suite.
 */
const DATA_LIMITED: ReadonlyMap<string, string> = new Map([
  [
    "f:commander pow>=6 tou<=2",
    "back-face power/toughness is not in the card data (CardFace has no pow/tou/loy)",
  ],
  ["f:commander t:creature pow>tou c:w mv<=2", "back-face power/toughness is not in the card data"],
  ["f:commander loy>=6", "back-face loyalty is not in the card data"],
  ["f:commander t:artifact name:ring", "Scryfall also matches flavor names (Universes Beyond); we have none"],
  ['f:commander "of the" t:legendary t:land', "probably a flavor/printed name match; 1 card"],
  ["f:commander eur>=80 t:land", "Scryfall matches any printing's price; we keep the cheapest"],
  ["f:commander eur<0.1 t:artifact mv=0", "Scryfall matches any printing's price; we keep the cheapest"],
  [
    "f:commander s:cmm t:legendary t:creature c:g mv<=2",
    "Scryfall matches any printing; we keep the default",
  ],
  ["f:commander r:mythic c:w t:creature mv<=2", "rarity (r:) is not supported"],
  ["f:commander is:reprint c:g t:legendary t:creature mv<=2", "is:reprint is not supported"],
]);

const here = dirname(fileURLToPath(import.meta.url));
const cardsPath = process.env.EDH_CARDS_JSON;
const ref = JSON.parse(readFileSync(join(here, "scryfall.json"), "utf8")) as RefFile;

interface Row {
  q: string;
  status: "identical" | "diff" | "skipped";
  scryfall: number;
  ours: number;
  extra: string[];
  missing: string[];
  note?: string;
}
const rows: Row[] = [];

describe.skipIf(!cardsPath)("F2 reference queries vs Scryfall", () => {
  const cards = cardsPath ? (JSON.parse(readFileSync(cardsPath, "utf8")) as CompactCard[]) : [];
  const key = (oid: string): string => oid.slice(0, ref.idLength);

  it("10-char oracle id prefixes are unambiguous in the cards data", () => {
    expect(new Set(cards.map((c) => key(c.oid))).size).toBe(cards.length);
  });

  for (const r of ref.results) {
    it(`reference query: ${r.q}`, () => {
      expect(r.error, "fixture holds an API error; refetch").toBeNull();
      const ours = search(cards, r.q);
      const oursKeys = new Set(ours.map((c) => key(c.oid)));
      const theirs = new Set(r.ids);
      const byKey = new Map(cards.map((c) => [key(c.oid), c.name]));
      const extra = ours.filter((c) => !theirs.has(key(c.oid))).map((c) => c.name);
      const missing = r.ids.filter((i) => !oursKeys.has(i)).map((i) => byKey.get(i) ?? `(unknown ${i})`);
      const note = DATA_LIMITED.get(r.q);
      rows.push({
        q: r.q,
        status: extra.length + missing.length === 0 ? "identical" : "diff",
        scryfall: r.ids.length,
        ours: ours.length,
        extra,
        missing,
        note,
      });
      if (note) return;
      expect({ extra, missing }).toEqual({ extra: [], missing: [] });
    });
  }

  it("writes the report when EDH_REPORT is set", () => {
    if (process.env.EDH_REPORT) {
      writeFileSync(process.env.EDH_REPORT, JSON.stringify({ fetchedAt: ref.fetchedAt, rows }, null, 1));
    }
  });
});
