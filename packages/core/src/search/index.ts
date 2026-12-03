/**
 * Scryfall-syntax search over CompactCard[] (a useful subset), for the collection browser.
 *
 * Supported: bare words and "quoted phrases" (name contains), !exact names, -negation, or/OR, parentheses,
 * implicit AND; keys name/n, o/oracle (~ = card name, /regex/), t/type, c/color, id/identity/ci,
 * m/mana, mv/cmc (even/odd), pow, tou, loy, f/format/legal, banned, restricted, is/not, kw/keyword, eur,
 * set/s/e. Unsupported keys produce a warning and are ignored. Matching is case- and diacritic-insensitive.
 */
import type { CompactCard } from "../card.ts";
import { compileAst } from "./compile.ts";
import { parseQuery } from "./parse.ts";

export type { CompareOp, ParsedQuery, SearchKey, SearchNode } from "./ast.ts";
export { compileAst } from "./compile.ts";
export { parseQuery } from "./parse.ts";

/** Parses and compiles a query once; call the returned predicate per card. */
export function compileQuery(q: string): (card: CompactCard) => boolean {
  return compileAst(parseQuery(q).ast);
}

export interface SearchOptions {
  /** Stop after this many matches. */
  limit?: number;
}

/** Cards matching the query, in input order. */
export function search(cards: readonly CompactCard[], q: string, options: SearchOptions = {}): CompactCard[] {
  const limit = options.limit ?? Number.POSITIVE_INFINITY;
  const out: CompactCard[] = [];
  if (limit <= 0) return out;
  const pred = compileQuery(q);
  for (const card of cards) {
    if (pred(card)) {
      out.push(card);
      if (out.length >= limit) break;
    }
  }
  return out;
}
