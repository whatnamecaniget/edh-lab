import type { CollectionRow } from "./types.ts";

const SECTION = new Set([
  "commander",
  "commanders",
  "deck",
  "mainboard",
  "main",
  "sideboard",
  "maybeboard",
  "companion",
  "considering",
  "tokens",
  "about",
  "name",
]);

// name (SET)? cn? *F*?  -> groups: name, set, cn, foil
const TAIL = String.raw`(.+?)(?:\s+\(([A-Za-z0-9]{2,6})\)(?:\s+(\S+?))?)?(?:\s+\*([FEfe])\*)?$`;
// digits, optional "x" marker (must be followed by whitespace), then TAIL
const WITH_QTY = new RegExp(String.raw`^(\d+)(\s*[xX])?\s+${TAIL}`);
const NAME_ONLY = new RegExp(`^${TAIL}`);

/**
 * Is a leading number a quantity? Heuristics (no card data is available here):
 *  - With an "x" marker ("3x", "3 x"), it is a quantity up to 999.
 *  - A bare number ("3 Sol Ring") is a quantity only below 100, so names like
 *    "1996 World Champion" parse as a name with quantity 1.
 *  - Above 999 is never a quantity.
 *  - "+2 Mace" never matches: the line must start with a digit.
 * Known limit: a name such as "30 Years of ..." with a bare number below 100 still
 * reads as quantity 30. Write "1x 30 Years of ..." to disambiguate.
 */
function looksLikeQty(n: number, hasX: boolean): boolean {
  if (n > 999) return false;
  return hasX || n < 100;
}

interface Parsed {
  qty: number;
  name: string;
  set?: string;
  cn?: string;
  foil: boolean;
}

function parseLine(line: string): Parsed | undefined {
  const q = WITH_QTY.exec(line);
  if (q && looksLikeQty(Number.parseInt(q[1] as string, 10), q[2] !== undefined) && q[3]) {
    const p: Parsed = {
      qty: Number.parseInt(q[1] as string, 10),
      name: q[3].trim(),
      foil: q[6] !== undefined,
    };
    if (q[4]) p.set = q[4];
    if (q[5]) p.cn = q[5];
    return p;
  }
  const m = NAME_ONLY.exec(line);
  if (!m?.[1]) return undefined;
  const p: Parsed = { qty: 1, name: m[1].trim(), foil: m[4] !== undefined };
  if (m[2]) p.set = m[2];
  if (m[3]) p.cn = m[3];
  return p;
}

export function parseText(text: string): { rows: CollectionRow[]; warnings: string[] } {
  const rows: CollectionRow[] = [];
  const warnings: string[] = [];
  const lines = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;
    if (SECTION.has(line.replace(/[:\s]+$/, "").toLowerCase())) return;
    const p = parseLine(line);
    if (!p) {
      warnings.push(`line ${idx + 1}: cannot parse "${line}"`);
      return;
    }
    const row: CollectionRow = { name: p.name, qty: p.qty, foil: p.foil, source: "text" };
    if (p.set) row.set = p.set.toLowerCase();
    if (p.cn) row.cn = p.cn;
    if (row.qty < 1) {
      warnings.push(`line ${idx + 1}: quantity < 1`);
      return;
    }
    rows.push(row);
  });
  return { rows, warnings };
}
