import {
  type CardIndex,
  detectFormat,
  type ImportFormat,
  type MatchResult,
  matchRows,
  parseCollection,
} from "@edh-lab/core";
import { fromMatched, type OwnedInput } from "./store";

export interface ImportPlan {
  format: ImportFormat;
  rowCount: number;
  warnings: string[];
  match: MatchResult;
  /** Total copies across matched / unmatched rows. */
  matchedCopies: number;
  unmatchedCopies: number;
  inputs: OwnedInput[];
}

/** Parse, detect and match pasted/dropped text. Pure; commit is a separate step. */
export function planImport(text: string, index: CardIndex, format?: ImportFormat): ImportPlan {
  const fmt = format ?? detectFormat(text);
  const parsed = parseCollection(text, fmt);
  const match = matchRows(parsed.rows, index);
  const nameOf = new Map<string, string>();
  for (const c of index.byName.values()) nameOf.set(c.oid, c.name);
  const inputs = fromMatched(match.matched, {
    lang: (id) => index.byPrintId.get(id.toLowerCase())?.lang,
    name: (oid) => nameOf.get(oid),
  });
  return {
    format: fmt,
    rowCount: parsed.rows.length,
    warnings: parsed.warnings,
    match,
    matchedCopies: match.matched.reduce((n, m) => n + m.qty, 0),
    unmatchedCopies: match.unmatched.reduce((n, u) => n + u.row.qty, 0),
    inputs,
  };
}
