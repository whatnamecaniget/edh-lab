import { type CompactCard, type CompactPrint, compileQuery, parseQuery } from "@edh-lab/core";
import type { OwnedCard } from "$lib/collection/store";

/** One owned line joined with its card data and unit price. */
export interface Row {
  key: string;
  card: CompactCard;
  qty: number;
  foil: boolean;
  printId: string;
  /** Set code of the owned printing (falls back to the card default). */
  set: string;
  /** EUR per copy: the owned printing's price (foil-aware), else the card's cheapest price. */
  price: number | null;
}

export type SortKey = "name" | "mv" | "price" | "rank";
export type SortDir = "asc" | "desc";

export const TYPES = [
  "Creature",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Planeswalker",
  "Land",
] as const;
export const COLOURS = ["W", "U", "B", "R", "G", "C"] as const;
/** MV buckets; 7 means "7 or more". */
export const MV_BUCKETS = [0, 1, 2, 3, 4, 5, 6, 7] as const;

export interface Filters {
  /** Colour letters from WUBRG plus "C" (colourless). A card must have every selected colour. */
  colours: string[];
  /** A card matches if it has any selected type. */
  types: string[];
  /** MV buckets, 7 = 7+. A card matches any selected bucket. */
  mv: number[];
  /** Set code, "" for any. */
  set: string;
  minEur: number | null;
  maxEur: number | null;
}

export const noFilters = (): Filters => ({
  colours: [],
  types: [],
  mv: [],
  set: "",
  minEur: null,
  maxEur: null,
});

export interface View {
  filters: Filters;
  query: string;
  sort: SortKey;
  dir: SortDir;
}

export interface Totals {
  /** Sum of quantities. */
  cards: number;
  /** Rows (distinct printings/foil lines). */
  lines: number;
  /** Distinct cards by oracle id. */
  unique: number;
  eur: number;
}

export interface Joined {
  rows: Row[];
  /** Owned lines whose card is not in the loaded card data. */
  unknown: number;
}

/**
 * Join owned lines with card data. Pure. Only owned cards and printings go into the lookup maps: the
 * catalogue is ~35k cards and ~110k printings, and indexing all of it held up the page (T-133).
 */
export function joinRows(
  owned: readonly OwnedCard[],
  cards: readonly CompactCard[],
  prints: readonly CompactPrint[],
): Joined {
  if (owned.length === 0) return { rows: [], unknown: 0 };
  const oids = new Set<string>();
  const printIds = new Set<string>();
  for (const o of owned) {
    oids.add(o.oid);
    if (o.printId) printIds.add(o.printId);
  }
  const byOid = new Map<string, CompactCard>();
  for (const c of cards) if (oids.has(c.oid)) byOid.set(c.oid, c);
  const byPrint = new Map<string, CompactPrint>();
  if (printIds.size > 0) for (const p of prints) if (printIds.has(p.id)) byPrint.set(p.id, p);
  const rows: Row[] = [];
  let unknown = 0;
  for (const o of owned) {
    const card = byOid.get(o.oid);
    if (!card) {
      unknown++;
      continue;
    }
    const p = o.printId ? byPrint.get(o.printId) : undefined;
    const printed = p ? (o.foil ? (p.eurFoil ?? p.eur) : p.eur) : null;
    rows.push({
      key: o.key,
      card,
      qty: o.qty,
      foil: o.foil,
      printId: o.printId,
      set: p?.set ?? card.set,
      price: printed ?? card.eur,
    });
  }
  return { rows, unknown };
}

const hasColour = (ci: string, c: string): boolean => (c === "C" ? ci === "" : ci.includes(c));

/** Build a row predicate from the structured filters, or null when nothing is selected. */
export function filterPredicate(f: Filters): ((r: Row) => boolean) | null {
  const colours = f.colours;
  const types = f.types.map((t) => t.toLowerCase());
  const mv = new Set(f.mv);
  const { set, minEur, maxEur } = f;
  if (!colours.length && !types.length && !mv.size && !set && minEur === null && maxEur === null) return null;
  return (r) => {
    const c = r.card;
    for (const col of colours) if (!hasColour(c.ci, col)) return false;
    if (types.length) {
      const t = c.type.toLowerCase();
      if (!types.some((x) => t.includes(x))) return false;
    }
    if (mv.size && !mv.has(Math.min(7, Math.floor(c.mv)))) return false;
    if (set && r.set !== set) return false;
    if (minEur !== null && (r.price === null || r.price < minEur)) return false;
    if (maxEur !== null && (r.price === null || r.price > maxEur)) return false;
    return true;
  };
}

const collator = new Intl.Collator("en", { sensitivity: "base" });

/** Stable sort; missing prices and ranks always sort last. */
export function sortRows(rows: Row[], key: SortKey, dir: SortDir): Row[] {
  const sign = dir === "asc" ? 1 : -1;
  const byName = (a: Row, b: Row) => collator.compare(a.card.name, b.card.name);
  const num = (get: (r: Row) => number | null | undefined) => (a: Row, b: Row) => {
    const x = get(a);
    const y = get(b);
    if (x == null && y == null) return byName(a, b);
    if (x == null) return 1;
    if (y == null) return -1;
    return x === y ? byName(a, b) : (x - y) * sign;
  };
  const cmp =
    key === "name"
      ? (a: Row, b: Row) => byName(a, b) * sign
      : key === "mv"
        ? num((r) => r.card.mv)
        : key === "price"
          ? num((r) => r.price)
          : num((r) => r.card.rank);
  return rows.slice().sort(cmp);
}

/** Filters, then search, then sort. The search query uses core's Scryfall-syntax compiler. */
export function applyView(rows: readonly Row[], view: View): { rows: Row[]; warnings: string[] } {
  const pf = filterPredicate(view.filters);
  const q = view.query.trim();
  const warnings = q ? parseQuery(q).warnings : [];
  const sp = q ? compileQuery(q) : null;
  let out: Row[] = pf ? rows.filter(pf) : rows.slice();
  if (sp) out = out.filter((r) => sp(r.card));
  return { rows: sortRows(out, view.sort, view.dir), warnings };
}

export function totalsOf(rows: readonly Row[]): Totals {
  let cards = 0;
  let eur = 0;
  const oids = new Set<string>();
  for (const r of rows) {
    cards += r.qty;
    eur += (r.price ?? 0) * r.qty;
    oids.add(r.card.oid);
  }
  return { cards, lines: rows.length, unique: oids.size, eur };
}

/** Distinct set codes in the collection, sorted. */
export function setsOf(rows: readonly Row[]): string[] {
  return [...new Set(rows.map((r) => r.set))].sort();
}

export const formatEur = (n: number): string =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(n);

type Pip = "w" | "u" | "b" | "r" | "g";

/** WUBRG pips for the design-system Card, lower case. */
export const pipsOf = (ci: string): Pip[] =>
  [...ci.toLowerCase()].filter((c): c is Pip => "wubrg".includes(c));
