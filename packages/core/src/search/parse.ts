/**
 * Scryfall-syntax subset: lexer and recursive-descent parser. Never throws; problems become warnings
 * and the offending term is ignored (matches every card).
 *
 *   query   := or*            (stray ")" is skipped with a warning)
 *   or      := and ("or" and)*
 *   and     := unary+         (implicit AND)
 *   unary   := "-" unary | primary
 *   primary := "(" or ")" | term
 */
import type { CompareOp, ParsedQuery, SearchKey, SearchNode } from "./ast.ts";
import {
  formatOf,
  isFlagOf,
  lookup,
  normaliseText,
  parseColourValue,
  parseManaQuery,
  parseNumber,
  regexRisk,
  statKeyOf,
} from "./values.ts";

type Token =
  | { t: "(" }
  | { t: ")" }
  | { t: "-" }
  | { t: "or" }
  | { t: "word"; value: string; exact: boolean; text: string }
  | { t: "kv"; key: string; op: CompareOp; value: string; regex: boolean; text: string };

const KV = /^([a-zA-Z]+)(!=|<=|>=|:|=|<|>)/;
const REGEX_KEYS = new Set(["name", "oracle", "type"]);

function lex(q: string, warnings: string[]): Token[] {
  const out: Token[] = [];
  let i = 0;
  const isSpace = (ch: string | undefined): boolean => ch !== undefined && /\s/.test(ch);

  /** Reads `"…"` starting at the opening quote; returns [content, next index]. */
  const quoted = (start: number): [string, number] => {
    const end = q.indexOf('"', start + 1);
    if (end < 0) {
      warnings.push("Missing closing quote.");
      return [q.slice(start + 1), q.length];
    }
    return [q.slice(start + 1, end), end + 1];
  };
  /** Reads `/…/` starting at the opening slash; `\/` escapes a slash. */
  const regex = (start: number): [string, number] => {
    let j = start + 1;
    while (j < q.length && q[j] !== "/") j += q[j] === "\\" ? 2 : 1;
    if (j >= q.length) {
      warnings.push("Missing closing / in regular expression.");
      return [q.slice(start + 1), q.length];
    }
    return [q.slice(start + 1, j), j + 1];
  };
  const word = (start: number, stopAtOpen: boolean): [string, number] => {
    let j = start;
    while (j < q.length && !isSpace(q[j]) && q[j] !== ")" && !(stopAtOpen && q[j] === "(")) j++;
    return [q.slice(start, j), j];
  };

  while (i < q.length) {
    const ch = q[i] as string;
    if (isSpace(ch)) {
      i++;
    } else if (ch === "(" || ch === ")") {
      out.push({ t: ch });
      i++;
    } else if (ch === "-") {
      const next = q[i + 1];
      if (next !== undefined && !isSpace(next) && next !== ")") out.push({ t: "-" });
      i++;
    } else if (ch === "!") {
      const [value, next] = q[i + 1] === '"' ? quoted(i + 1) : word(i + 1, true);
      out.push({ t: "word", value, exact: true, text: q.slice(i, next) });
      i = next;
    } else if (ch === '"') {
      const [value, next] = quoted(i);
      out.push({ t: "word", value, exact: false, text: q.slice(i, next) });
      i = next;
    } else {
      const kv = KV.exec(q.slice(i));
      if (kv) {
        const key = (kv[1] as string).toLowerCase();
        const op = kv[2] as CompareOp;
        const at = i + kv[0].length;
        const canonical = lookup(KEY_ALIASES, key);
        const isRegex = q[at] === "/" && canonical !== undefined && REGEX_KEYS.has(canonical);
        const [value, next] = q[at] === '"' ? quoted(at) : isRegex ? regex(at) : word(at, false);
        out.push({ t: "kv", key, op, value, regex: isRegex, text: q.slice(i, next) });
        i = next;
      } else {
        const [value, next] = word(i, true);
        const lower = value.toLowerCase();
        if (lower === "or") out.push({ t: "or" });
        else if (lower !== "and") out.push({ t: "word", value, exact: false, text: value });
        i = next;
      }
    }
  }
  return out;
}

const KEY_ALIASES: Readonly<Record<string, SearchKey>> = {
  name: "name",
  n: "name",
  o: "oracle",
  oracle: "oracle",
  fo: "oracle",
  fulloracle: "oracle",
  t: "type",
  type: "type",
  c: "color",
  color: "color",
  colour: "color",
  id: "identity",
  identity: "identity",
  ci: "identity",
  commander: "identity",
  m: "mana",
  mana: "mana",
  mv: "mv",
  cmc: "mv",
  manavalue: "mv",
  pow: "pow",
  power: "pow",
  tou: "tou",
  toughness: "tou",
  loy: "loy",
  loyalty: "loy",
  f: "format",
  format: "format",
  legal: "format",
  banned: "banned",
  restricted: "restricted",
  is: "is",
  not: "is",
  kw: "keyword",
  keyword: "keyword",
  eur: "eur",
  set: "set",
  s: "set",
  e: "set",
  edition: "set",
};

const EQUALITY_ONLY: ReadonlySet<SearchKey> = new Set([
  "name",
  "oracle",
  "type",
  "format",
  "banned",
  "restricted",
  "is",
  "keyword",
  "set",
]);

/** Validates a `key op value` token; returns the node or a reason it cannot be used. */
function termNode(tok: Extract<Token, { t: "kv" }>): SearchNode | string {
  const key = lookup(KEY_ALIASES, tok.key);
  if (key === undefined) return `Unsupported key "${tok.key}:" in ${tok.text}; ignored.`;
  const { op, value } = tok;
  if (value === "") return `Missing value in ${tok.text}; ignored.`;
  if (EQUALITY_ONLY.has(key) && op !== ":" && op !== "=")
    return `"${tok.key}" only supports ":" or "=" (${tok.text}); ignored.`;
  const bad = `Invalid value in ${tok.text}; ignored.`;

  switch (key) {
    case "oracle":
    case "name":
    case "type":
      if (tok.regex) {
        try {
          new RegExp(value, "i");
        } catch {
          return `Invalid regular expression in ${tok.text}; ignored.`;
        }
        const risk = regexRisk(value);
        if (risk) return `Regular expression too slow to run (${risk}) in ${tok.text}; ignored.`;
      }
      break;
    case "color":
    case "identity": {
      const c = parseColourValue(value);
      if (!c) return bad;
      if (c.kind === "multi" && op !== ":" && op !== "=" && op !== "!=")
        return `"${tok.key}:m" only supports ":", "=" or "!=" (${tok.text}); ignored.`;
      break;
    }
    case "mana":
      if (!parseManaQuery(value)) return bad;
      break;
    case "mv": {
      const v = value.toLowerCase();
      if (v === "even" || v === "odd") {
        if (op !== ":" && op !== "=" && op !== "!=") return bad;
      } else if (parseNumber(value) === undefined && statKeyOf(value) === undefined) return bad;
      break;
    }
    case "pow":
    case "tou":
    case "loy":
      if (parseNumber(value) === undefined && statKeyOf(value) === undefined) {
        if (!value.includes("*") || (op !== ":" && op !== "=" && op !== "!=")) return bad;
      }
      break;
    case "eur":
      if (parseNumber(value) === undefined) return bad;
      break;
    case "format":
    case "banned":
    case "restricted":
      if (!formatOf(value)) return `Unknown format in ${tok.text}; ignored.`;
      break;
    case "is":
      if (!isFlagOf(value)) return `Unsupported ${tok.text}; ignored.`;
      break;
    case "keyword":
    case "set":
      break;
  }
  const node: SearchNode = tok.regex
    ? { type: "term", key, op, value, regex: true }
    : { type: "term", key, op, value };
  return tok.key === "not" ? { type: "not", child: node } : node;
}

const and = (children: SearchNode[]): SearchNode =>
  children.length === 1 ? (children[0] as SearchNode) : { type: "and", children };

class Parser {
  private pos = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly warnings: string[],
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  parseQuery(): SearchNode {
    const parts: SearchNode[] = [];
    while (this.pos < this.tokens.length) {
      const node = this.parseOr();
      if (node) parts.push(node);
      if (this.peek()?.t === ")") {
        this.warnings.push('Unmatched ")"; ignored.');
        this.pos++;
      }
    }
    return parts.length === 0 ? { type: "all" } : and(parts);
  }

  private parseOr(): SearchNode | null {
    const children: SearchNode[] = [];
    const first = this.parseAnd();
    if (first) children.push(first);
    let dangling = !first;
    let sawOr = false;
    while (this.peek()?.t === "or") {
      this.pos++;
      sawOr = true;
      const next = this.parseAnd();
      if (next) children.push(next);
      else dangling = true;
    }
    if (sawOr && dangling) this.warnings.push('"or" needs a term on both sides; ignored.');
    if (children.length === 0) return null;
    return children.length === 1 ? (children[0] as SearchNode) : { type: "or", children };
  }

  private parseAnd(): SearchNode | null {
    const items: SearchNode[] = [];
    for (let tok = this.peek(); tok && tok.t !== "or" && tok.t !== ")"; tok = this.peek()) {
      const node = this.parseUnary();
      if (node) items.push(node);
    }
    return items.length === 0 ? null : and(items);
  }

  private parseUnary(): SearchNode | null {
    if (this.peek()?.t !== "-") return this.parsePrimary();
    this.pos++;
    const child = this.parseUnary();
    if (!child || child.type === "ignored") return child;
    if (child.type === "not") return child.child;
    return { type: "not", child };
  }

  private parsePrimary(): SearchNode | null {
    const tok = this.peek();
    if (!tok || tok.t === "or" || tok.t === ")" || tok.t === "-") return null;
    this.pos++;
    if (tok.t === "(") {
      const inner = this.parseOr();
      if (this.peek()?.t === ")") this.pos++;
      else this.warnings.push('Missing ")"; closed at the end of the query.');
      return inner;
    }
    if (tok.t === "word") {
      const value = normaliseText(tok.value);
      return value === "" ? null : { type: "name", value, exact: tok.exact };
    }
    const node = termNode(tok);
    if (typeof node !== "string") return node;
    this.warnings.push(node);
    return { type: "ignored", text: tok.text };
  }
}

/** Parses a Scryfall-style query into an AST. Never throws. */
export function parseQuery(q: string): ParsedQuery {
  const warnings: string[] = [];
  const ast = new Parser(lex(q, warnings), warnings).parseQuery();
  return { ast, warnings };
}
