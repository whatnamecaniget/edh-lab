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

// qty? name (SET)? cn? *F*?
const LINE = /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+\(([A-Za-z0-9]{2,6})\)(?:\s+(\S+?))?)?(?:\s+\*([FEfe])\*)?$/;

export function parseText(text: string): { rows: CollectionRow[]; warnings: string[] } {
  const rows: CollectionRow[] = [];
  const warnings: string[] = [];
  const lines = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;
    if (SECTION.has(line.replace(/[:\s]+$/, "").toLowerCase())) return;
    const m = LINE.exec(line);
    if (!m?.[2]) {
      warnings.push(`line ${idx + 1}: cannot parse "${line}"`);
      return;
    }
    const row: CollectionRow = {
      name: m[2].trim(),
      qty: m[1] ? Number.parseInt(m[1], 10) : 1,
      foil: m[5] !== undefined,
      source: "text",
    };
    if (m[3]) row.set = m[3].toLowerCase();
    if (m[4]) row.cn = m[4];
    if (row.qty < 1) {
      warnings.push(`line ${idx + 1}: quantity < 1`);
      return;
    }
    rows.push(row);
  });
  return { rows, warnings };
}
