/**
 * Deterministic fixture generator. Run: node --experimental-strip-types test/collection/fixtures/generate.ts
 * First rows use real (name, set, collector number); the rest cycle the pool with a seeded PRNG for
 * quantity/foil/language/condition. Output: <format>.csv with 200 rows each.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface Pick {
  name: string;
  set: string;
  cn: string;
}

/** Real cards (name, set code, collector number). */
export const POOL: Pick[] = [
  ["Sol Ring", "c21", "263"],
  ["Arcane Signet", "eld", "331"],
  ["Command Tower", "cmd", "281"],
  ["Lightning Bolt", "2xm", "117"],
  ["Counterspell", "mh2", "267"],
  ["Cultivate", "c21", "193"],
  ["Rhystic Study", "pcy", "45"],
  ["Swords to Plowshares", "sta", "4"],
  ["Path to Exile", "e02", "3"],
  ["Demonic Tutor", "ima", "93"],
  ["Cyclonic Rift", "mm3", "46"],
  ["Smothering Tithe", "rna", "22"],
  ["Birds of Paradise", "m12", "165"],
  ["Llanowar Elves", "m19", "314"],
  ["Mana Crypt", "ema", "225"],
  ["Mystic Remora", "ice", "80"],
  ["Heroic Intervention", "aer", "112"],
  ["Beast Within", "c21", "92"],
  ["Farseek", "c21", "194"],
  ["Kodama's Reach", "c21", "196"],
  ["Doubling Season", "ima", "162"],
  ["Esper Sentinel", "mh1", "12"],
  ["Delver of Secrets // Insectile Aberration", "isd", "51"],
  ["Fire // Ice", "apc", "128"],
  ["Jace, the Mind Sculptor", "a25", "65"],
  ["Thassa's Oracle", "thb", "73"],
  ["Lotus Petal", "tpr", "263"],
  ["Evolving Wilds", "c21", "281"],
  ["Reliquary Tower", "cmd", "290"],
  ["Black Lotus", "lea", "232"],
  ["Dockside Extortionist", "twc", "13"],
  ["Ponder", "m12", "68"],
  ["Brainstorm", "ema", "37"],
  ["Gilded Goose", "eld", "160"],
  ["Ragavan, Nimble Pilferer", "mh2", "138"],
].map(([name, set, cn]) => ({ name: name as string, set: set as string, cn: cn as string }));

export const fakeId = (set: string, cn: string): string => {
  let h = 2166136261;
  const out: string[] = [];
  for (let i = 0; i < 32; i++) {
    for (const c of `${set}|${cn}|${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    out.push((h & 15).toString(16));
  }
  const s = out.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
};

export interface Gen {
  name: string;
  set: string;
  cn: string;
  qty: number;
  foil: boolean;
  lang: string;
  cond: string;
}

const LANGS: [string, string][] = [
  ["en", "English"],
  ["de", "German"],
  ["fr", "French"],
  ["ja", "Japanese"],
];
const CONDS = ["NM", "LP", "MP"];

export function generate(count: number, seed: number): Gen[] {
  let s = seed;
  const rnd = (n: number): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s % n;
  };
  const rows: Gen[] = [];
  for (let i = 0; i < count; i++) {
    const p = POOL[i % POOL.length] as Pick;
    const first = i < POOL.length;
    rows.push({
      ...p,
      qty: first ? 1 + (i % 3) : 1 + rnd(4),
      foil: first ? i % 5 === 4 : rnd(5) === 0,
      lang: (LANGS[first ? (i % 7 === 6 ? 1 : 0) : rnd(4)] as [string, string])[0],
      cond: CONDS[first ? 0 : rnd(3)] as string,
    });
  }
  return rows;
}

const langName = (c: string): string => (LANGS.find((l) => l[0] === c) as [string, string])[1];
const q = (v: string | number): string => `"${String(v).replace(/"/g, '""')}"`;
const csv = (header: string[], lines: (string | number)[][]): string =>
  `${[header.join(","), ...lines.map((l) => l.map(q).join(","))].join("\n")}\n`;
const condLong = (c: string): string =>
  ({ NM: "Near Mint", LP: "Lightly Played", MP: "Moderately Played" })[c] as string;

export function render(): Record<string, string> {
  const g = generate(200, 14);
  const rarity = ["common", "uncommon", "rare", "mythic"];
  return {
    "manabox.csv": csv(
      [
        "Name",
        "Set code",
        "Set name",
        "Collector number",
        "Foil",
        "Rarity",
        "Quantity",
        "ManaBox ID",
        "Scryfall ID",
        "Purchase price",
        "Misprint",
        "Altered",
        "Condition",
        "Language",
        "Purchase price currency",
      ],
      g.map((r, i) => [
        r.name,
        r.set,
        r.set.toUpperCase(),
        r.cn,
        r.foil ? "foil" : "normal",
        rarity[i % 4] as string,
        r.qty,
        1000 + i,
        fakeId(r.set, r.cn),
        "0.50",
        "false",
        "false",
        ({ NM: "near_mint", LP: "lightly_played", MP: "moderately_played" } as Record<string, string>)[
          r.cond
        ] as string,
        r.lang,
        "EUR",
      ]),
    ),
    "dragonshield.csv": `sep=,\n${csv(
      [
        "Folder Name",
        "Quantity",
        "Trade Quantity",
        "Card Name",
        "Set Code",
        "Set Name",
        "Card Number",
        "Condition",
        "Printing",
        "Finish",
        "Language",
        "Price Bought",
        "Date Bought",
        "LOW",
        "MID",
        "MARKET",
      ],
      g.map((r) => [
        "Binder",
        r.qty,
        0,
        r.name,
        r.set.toUpperCase(),
        r.set.toUpperCase(),
        r.cn,
        condLong(r.cond),
        r.foil ? "Foil" : "Normal",
        r.foil ? "Foil" : "Normal",
        langName(r.lang),
        "0.00",
        "2025-01-01",
        "0.10",
        "0.30",
        "0.25",
      ]),
    ).replace(/\n/g, "\r\n")}`,
    "moxfield.csv": csv(
      [
        "Count",
        "Tradelist Count",
        "Name",
        "Edition",
        "Condition",
        "Language",
        "Foil",
        "Tags",
        "Last Modified",
        "Collector Number",
        "Alter",
        "Proxy",
        "Purchase Price",
      ],
      g.map((r) => [
        r.qty,
        0,
        r.name,
        r.set,
        condLong(r.cond),
        langName(r.lang),
        r.foil ? "foil" : "",
        "",
        "2025-01-01 00:00:00.000000",
        r.cn,
        "False",
        "False",
        "",
      ]),
    ),
    "delver.csv": csv(
      [
        "Quantity",
        "Card Name",
        "Edition",
        "Edition code",
        "Collector's number",
        "Foil",
        "Condition",
        "Language",
        "Price",
      ],
      g.map((r) => [
        r.qty,
        r.name,
        r.set.toUpperCase(),
        r.set,
        r.cn,
        r.foil ? "foil" : "",
        r.cond,
        langName(r.lang),
        "0.30",
      ]),
    ),
    "archidekt.csv": csv(
      [
        "Quantity",
        "Name",
        "Finish",
        "Condition",
        "Date Added",
        "Language",
        "Tags",
        "Edition Name",
        "Edition Code",
        "Multiverse Id",
        "Scryfall ID",
        "Collector Number",
      ],
      g.map((r) => [
        r.qty,
        r.name,
        r.foil ? "Foil" : "Normal",
        condLong(r.cond),
        "2025-01-01",
        langName(r.lang),
        "",
        r.set.toUpperCase(),
        r.set,
        "",
        fakeId(r.set, r.cn),
        r.cn,
      ]),
    ),
  };
}

const here = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  for (const [file, content] of Object.entries(render())) writeFileSync(join(here, file), content);
}
