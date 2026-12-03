/** Search query AST: the output of `parseQuery`, the input of `compileAst`. Plain data, serialisable. */

export type CompareOp = ":" | "=" | "!=" | "<" | "<=" | ">" | ">=";

/** Canonical keys; aliases (n, o, t, c, id, ci, m, cmc, f, legal, kw, s, e…) map onto these. */
export type SearchKey =
  | "name"
  | "oracle"
  | "type"
  | "color"
  | "identity"
  | "mana"
  | "mv"
  | "pow"
  | "tou"
  | "loy"
  | "format"
  | "banned"
  | "restricted"
  | "is"
  | "keyword"
  | "eur"
  | "set";

export type SearchNode =
  /** Matches every card (empty query). */
  | { type: "all" }
  | { type: "and"; children: SearchNode[] }
  | { type: "or"; children: SearchNode[] }
  | { type: "not"; child: SearchNode }
  /** Bare word or quoted phrase (name contains), or `!name` (exact name or face name). Value is normalised. */
  | { type: "name"; value: string; exact: boolean }
  /** `key op value`, already validated. `regex` is set for `/…/` values. */
  | { type: "term"; key: SearchKey; op: CompareOp; value: string; regex?: boolean }
  /** An unsupported or invalid term: it matches every card, negated or not (a warning explains why). */
  | { type: "ignored"; text: string };

export interface ParsedQuery {
  ast: SearchNode;
  /** Human-readable problems: unsupported keys, invalid values, unbalanced parentheses or quotes. */
  warnings: string[];
}
