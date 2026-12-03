import type { CompactCard, CompactPrint } from "../card.ts";
import type { CollectionRow } from "./types.ts";

export interface CardIndex {
  byPrintId: Map<string, CompactPrint>;
  bySetCn: Map<string, CompactPrint>;
  byName: Map<string, CompactCard>;
  /** oid -> prints, for set-only fallback */
  printsByOid: Map<string, CompactPrint[]>;
}

export interface MatchedEntry {
  oid: string;
  printId?: string;
  qty: number;
  foil: boolean;
}

/** Why a row could not be matched. */
export type UnmatchedCode = "id-not-found" | "name-not-found";

export const UNMATCHED_LABELS: Record<UnmatchedCode, string> = {
  "id-not-found": "Scryfall id not found",
  "name-not-found": "Card name not found",
};

export interface UnmatchedRow {
  row: CollectionRow;
  /** Human-readable reason (kept for existing consumers). */
  reason: string;
  code: UnmatchedCode;
}

export interface MatchResult {
  matched: MatchedEntry[];
  unmatched: UnmatchedRow[];
}

/** Lower-case, strip diacritics, unify quotes/dashes, collapse whitespace. */
export function normaliseName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[‐-―]/g, "-")
    .replace(/\s*\/\/?\s*/g, " // ")
    .replace(/\s+/g, " ")
    .trim();
}

const normCn = (cn: string): string => cn.trim().toLowerCase();

export function buildIndex(cards: readonly CompactCard[], prints: readonly CompactPrint[]): CardIndex {
  const byName = new Map<string, CompactCard>();
  // Full names first so they always beat a front-face alias of another card.
  for (const c of cards) byName.set(normaliseName(c.name), c);
  for (const c of cards) {
    if (!c.name.includes("//")) continue;
    const front = normaliseName(c.name.split("//")[0] as string);
    if (!byName.has(front)) byName.set(front, c);
  }
  const byPrintId = new Map<string, CompactPrint>();
  const bySetCn = new Map<string, CompactPrint>();
  const printsByOid = new Map<string, CompactPrint[]>();
  for (const p of prints) {
    byPrintId.set(p.id.toLowerCase(), p);
    const k = `${p.set.toLowerCase()}|${normCn(p.cn)}`;
    const prev = bySetCn.get(k);
    // prefer English printing when set+cn collides across languages
    if (!prev || (prev.lang !== "en" && p.lang === "en")) bySetCn.set(k, p);
    const list = printsByOid.get(p.oid);
    if (list) list.push(p);
    else printsByOid.set(p.oid, [p]);
  }
  return { byPrintId, bySetCn, byName, printsByOid };
}

export function matchRows(rows: readonly CollectionRow[], index: CardIndex): MatchResult {
  const merged = new Map<string, MatchedEntry>();
  const unmatched: UnmatchedRow[] = [];

  const add = (oid: string, printId: string | undefined, row: CollectionRow): void => {
    const key = `${oid}|${printId ?? ""}|${row.foil ? 1 : 0}`;
    const e = merged.get(key);
    if (e) e.qty += row.qty;
    else {
      const entry: MatchedEntry = { oid, qty: row.qty, foil: row.foil };
      if (printId) entry.printId = printId;
      merged.set(key, entry);
    }
  };

  for (const row of rows) {
    let print: CompactPrint | undefined;
    if (row.scryfallId) print = index.byPrintId.get(row.scryfallId.toLowerCase());
    if (!print && row.set && row.cn) {
      const bySet = index.bySetCn.get(`${row.set.toLowerCase()}|${normCn(row.cn)}`);
      // Exports sometimes use set codes that differ from Scryfall's. If the name clearly
      // identifies a different card, distrust set+cn and fall through to the name match.
      const named = row.name ? index.byName.get(normaliseName(row.name)) : undefined;
      if (bySet && !(named && named.oid !== bySet.oid)) print = bySet;
    }
    if (print) {
      add(print.oid, print.id, row);
      continue;
    }
    const card = row.name ? index.byName.get(normaliseName(row.name)) : undefined;
    if (!card) {
      // A Scryfall id was given but is not in the index, and the name did not rescue it.
      if (row.scryfallId) {
        unmatched.push({
          row,
          code: "id-not-found",
          reason: `${UNMATCHED_LABELS["id-not-found"]}: ${row.scryfallId}`,
        });
      } else {
        unmatched.push({ row, code: "name-not-found", reason: `no card named "${row.name}"` });
      }
      continue;
    }
    // Name matched; pin the printing if the row's set has exactly one printing of this card.
    const inSet = row.set
      ? (index.printsByOid.get(card.oid) ?? []).filter((p) => p.set.toLowerCase() === row.set)
      : [];
    add(card.oid, inSet.length === 1 ? inSet[0]?.id : undefined, row);
  }
  return { matched: [...merged.values()], unmatched };
}
