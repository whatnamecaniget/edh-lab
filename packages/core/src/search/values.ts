/**
 * Value parsers shared by the parser (validation) and the compiler: text normalisation, colours,
 * mana symbols, numbers, formats and `is:` flags.
 */
import type { CompareOp } from "./ast.ts";

const NON_ASCII = /[\u0080-￿]/;

/** Oracle text without reminder text (parenthesised), as Scryfall's `o:` searches it. */
export function stripReminder(s: string): string {
  let prev = s;
  for (;;) {
    const next = prev.replace(/\([^()]*\)/g, "");
    if (next === prev) return next.replace(/[ \t]+\n/g, "\n").replace(/ {2,}/g, " ");
    prev = next;
  }
}

/** Lower-case, diacritic-insensitive text ("Nazgûl" → "nazgul", "Æther" → "aether", curly → straight quotes). */
export function normaliseText(s: string): string {
  const lower = s.toLowerCase();
  if (!NON_ASCII.test(lower)) return lower;
  return lower.replace(/æ/g, "ae").replace(/[’‘]/g, "'").normalize("NFD").replace(/\p{M}/gu, "");
}

/** Own-property lookup, so keys such as "constructor" or "__proto__" never reach Object.prototype. */
export function lookup<T>(table: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

export function compare(a: number, op: CompareOp, b: number): boolean {
  switch (op) {
    case ":":
    case "=":
      return a === b;
    case "!=":
      return a !== b;
    case "<":
      return a < b;
    case "<=":
      return a <= b;
    case ">":
      return a > b;
    case ">=":
      return a >= b;
  }
}

export function parseNumber(value: string): number | undefined {
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(value) ? Number(value) : undefined;
}

// ---------------------------------------------------------------- colours

const BIT: Readonly<Record<string, number>> = { w: 1, u: 2, b: 4, r: 8, g: 16 };

export function colourMask(colours: string): number {
  let m = 0;
  for (const ch of colours.toLowerCase()) m |= BIT[ch] ?? 0;
  return m;
}

export function popcount(mask: number): number {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}

const COLOUR_WORDS: Readonly<Record<string, string>> = {
  white: "w",
  blue: "u",
  black: "b",
  red: "r",
  green: "g",
  // guilds
  azorius: "wu",
  dimir: "ub",
  rakdos: "br",
  gruul: "rg",
  selesnya: "gw",
  orzhov: "wb",
  izzet: "ur",
  golgari: "bg",
  boros: "rw",
  simic: "gu",
  // Strixhaven colleges
  silverquill: "wb",
  prismari: "ur",
  witherbloom: "bg",
  lorehold: "rw",
  quandrix: "gu",
  // shards
  bant: "gwu",
  esper: "wub",
  grixis: "ubr",
  jund: "brg",
  naya: "rgw",
  // wedges
  abzan: "wbg",
  jeskai: "urw",
  sultai: "bgu",
  mardu: "rwb",
  temur: "gur",
  // four colours
  chaos: "ubrg",
  aggression: "wbrg",
  altruism: "wurg",
  growth: "wubg",
  artifice: "wubr",
  rainbow: "wubrg",
};

export type ColourValue =
  | { kind: "mask"; mask: number }
  | { kind: "colourless" }
  | { kind: "multi" }
  | { kind: "count"; n: number };

export function parseColourValue(value: string): ColourValue | undefined {
  const v = value.toLowerCase();
  if (v === "c" || v === "colorless" || v === "colourless") return { kind: "colourless" };
  if (v === "m" || v === "multi" || v === "multicolor" || v === "multicolour") return { kind: "multi" };
  if (/^[0-5]$/.test(v)) return { kind: "count", n: Number(v) };
  const letters = lookup(COLOUR_WORDS, v) ?? v;
  if (/^[wubrg]+$/.test(letters)) return { kind: "mask", mask: colourMask(letters) };
  return undefined;
}

// ---------------------------------------------------------------- mana symbols

const SYMBOL_RANK: Readonly<Record<string, number>> = {
  X: 1,
  Y: 1,
  Z: 1,
  W: 2,
  U: 3,
  B: 4,
  R: 5,
  G: 6,
  C: 7,
  S: 8,
  P: 9,
};
const rank = (part: string): number => (/^\d+$/.test(part) ? 0 : (SYMBOL_RANK[part] ?? 10));

/** Canonical form of one symbol's inside: "u/g" and "G/U" both become "U/G"; "2/w" → "2/W". */
export function canonicalSymbol(inner: string): string {
  return inner
    .toUpperCase()
    .split("/")
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .join("/");
}

const SYMBOL_PART = /^(\d+|[WUBRGCSXYZP]|H[WUBRG]|½|∞)$/;

/**
 * Adds one symbol to a symbol multiset. Generic mana is a quantity, not a symbol: {3} counts as three
 * units under the key "1", so a {3}{U} cost contains the query {2}{U} (as on Scryfall). {0} stays a symbol.
 */
function addSymbol(out: Map<string, number>, s: string): void {
  const generic = /^\d+$/.test(s) ? Number(s) : 0;
  const key = generic > 0 ? "1" : s;
  out.set(key, (out.get(key) ?? 0) + (generic > 0 ? generic : 1));
}

/** Mana symbols of a printed cost ("{1}{U/R}{U/R}"), canonical, with counts (generic as a quantity). */
export function costSymbols(cost: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of cost.matchAll(/\{([^}]+)\}/g)) addSymbol(out, canonicalSymbol(m[1] ?? ""));
  return out;
}

/**
 * Query mana: braced symbols ("{2}{u}", "{g/u}") and Scryfall shorthand for plain symbols ("2WW").
 * Undefined if anything is not a mana symbol.
 */
export function parseManaQuery(value: string): Map<string, number> | undefined {
  const out = new Map<string, number>();
  const add = (s: string): void => addSymbol(out, s);
  const v = value.toUpperCase();
  let i = 0;
  while (i < v.length) {
    const ch = v[i] as string;
    if (ch === "{") {
      const end = v.indexOf("}", i);
      if (end < 0) return undefined;
      const inner = v.slice(i + 1, end);
      if (!inner.split("/").every((p) => SYMBOL_PART.test(p))) return undefined;
      add(canonicalSymbol(inner));
      i = end + 1;
    } else if (/\d/.test(ch)) {
      let j = i;
      while (j < v.length && /\d/.test(v[j] as string)) j++;
      add(v.slice(i, j));
      i = j;
    } else if (/[WUBRGCSXYZ]/.test(ch)) {
      add(ch);
      i++;
    } else {
      return undefined;
    }
  }
  return out.size > 0 ? out : undefined;
}

/** Compares a card's cost symbols with the query's as multisets (`:` = the cost contains the query). */
export function compareMana(card: Map<string, number>, op: CompareOp, query: Map<string, number>): boolean {
  const contains = (outer: Map<string, number>, inner: Map<string, number>): boolean => {
    for (const [s, n] of inner) if ((outer.get(s) ?? 0) < n) return false;
    return true;
  };
  const sup = contains(card, query);
  const sub = contains(query, card);
  switch (op) {
    case ":":
    case ">=":
      return sup;
    case "=":
      return sup && sub;
    case "!=":
      return !(sup && sub);
    case ">":
      return sup && !sub;
    case "<=":
      return sub;
    case "<":
      return sub && !sup;
  }
}

// ---------------------------------------------------------------- power / toughness / loyalty

/** Numeric value of a printed stat: "3" → 3, "*" → 0, "1+*" → 1, "-1" → -1; undefined if absent or "?". */
export function statNumber(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const m = /^[+-]?\d+(\.\d+)?/.exec(raw);
  if (m) return Number(m[0]);
  return raw.includes("*") ? 0 : undefined;
}

export type StatKey = "pow" | "tou" | "loy" | "mv";

const STAT_NAMES: Readonly<Record<string, StatKey>> = {
  pow: "pow",
  power: "pow",
  tou: "tou",
  toughness: "tou",
  loy: "loy",
  loyalty: "loy",
  mv: "mv",
  cmc: "mv",
  manavalue: "mv",
};

export function statKeyOf(value: string): StatKey | undefined {
  return lookup(STAT_NAMES, value.toLowerCase());
}

// ---------------------------------------------------------------- formats and is:

/** The formats in `CompactCard.leg`. */
export const FORMAT_NAMES = [
  "commander",
  "brawl",
  "standardbrawl",
  "oathbreaker",
  "duel",
  "paupercommander",
  "predh",
  "vintage",
  "legacy",
  "modern",
  "pioneer",
  "standard",
  "pauper",
] as const;

const FORMAT_ALIASES: Readonly<Record<string, string>> = {
  edh: "commander",
  pdh: "paupercommander",
  duelcommander: "duel",
};

export function formatOf(value: string): string | undefined {
  const v = value.toLowerCase();
  const f = lookup(FORMAT_ALIASES, v) ?? v;
  return (FORMAT_NAMES as readonly string[]).includes(f) ? f : undefined;
}

export const IS_FLAGS = [
  "commander",
  "gamechanger",
  "gc",
  "dfc",
  "mdfc",
  "transform",
  "split",
  "adventure",
  "permanent",
  "spell",
  "vanilla",
  "hybrid",
  "phyrexian",
] as const;
export type IsFlag = (typeof IS_FLAGS)[number];

export function isFlagOf(value: string): IsFlag | undefined {
  const v = value.toLowerCase();
  return (IS_FLAGS as readonly string[]).includes(v) ? (v as IsFlag) : undefined;
}

// ---------------------------------------------------------------- user regular expressions

export const MAX_REGEX_LENGTH = 200;

/** Length of the quantifier at `i` (`*`, `+`, `?`, `{n}`, `{n,}`, `{n,m}`, plus a lazy `?`), 0 if none. */
function quantifierAt(src: string, i: number): { len: number; unbounded: boolean } {
  const ch = src[i];
  let len = 0;
  let unbounded = false;
  if (ch === "*" || ch === "+") {
    len = 1;
    unbounded = true;
  } else if (ch === "?") {
    len = 1;
  } else if (ch === "{") {
    const m = /^\{\d+(,(\d*))?\}/.exec(src.slice(i));
    if (m) {
      len = m[0].length;
      unbounded = m[1] !== undefined && (m[2] === "" || Number(m[2]) > 16);
    }
  }
  if (len > 0 && src[i + len] === "?") len++;
  return { len, unbounded };
}

interface GroupScan {
  quant: boolean;
  alt: boolean;
}

/**
 * Why a user regex could backtrack catastrophically, or undefined if it looks safe. Conservative
 * heuristic for a backtracking engine: rejects backreferences, quantified groups that contain a
 * quantifier or an alternation (`(a+)+`, `(a|aa)*`), and two unbounded quantifiers with nothing
 * required between them (`.*.*`, `\w+\s*\w+`), which are polynomial with a high degree.
 */
export function regexRisk(src: string): string | undefined {
  if (src.length > MAX_REGEX_LENGTH) return `longer than ${MAX_REGEX_LENGTH} characters`;
  // Per open group: does it contain a quantifier / an alternation?
  const groups: GroupScan[] = [{ quant: false, alt: false }];
  let pendingUnbounded = false;
  let i = 0;
  const top = (): GroupScan => groups[groups.length - 1] as GroupScan;
  /** After an atom (or a closed group) ending at `i`: applies its quantifier, if any. */
  const quantify = (inner: GroupScan | undefined): string | undefined => {
    const q = quantifierAt(src, i);
    if (q.len === 0) {
      if (!inner) pendingUnbounded = false; // a required atom separates quantifiers
      return undefined;
    }
    i += q.len;
    if (inner && q.unbounded && (inner.quant || inner.alt))
      return "a repeated group contains a quantifier or alternation";
    if (q.unbounded) {
      if (pendingUnbounded) return "two unbounded quantifiers in a row";
      pendingUnbounded = true;
    }
    top().quant = true;
    return undefined;
  };

  while (i < src.length) {
    const ch = src[i] as string;
    let risk: string | undefined;
    if (ch === "\\") {
      if (/[1-9k]/.test(src[i + 1] ?? "")) return "backreferences are not supported";
      i += 2;
      risk = quantify(undefined);
    } else if (ch === "[") {
      i++;
      if (src[i] === "^") i++;
      if (src[i] === "]") i++;
      while (i < src.length && src[i] !== "]") i += src[i] === "\\" ? 2 : 1;
      i++;
      risk = quantify(undefined);
    } else if (ch === "(") {
      i++;
      const ext = /^\?(<=|<!|[:=!]|<[A-Za-z_]\w*>)/.exec(src.slice(i));
      if (ext) i += ext[0].length;
      groups.push({ quant: false, alt: false });
    } else if (ch === ")") {
      i++;
      const inner = groups.length > 1 ? groups.pop() : undefined;
      if (inner) {
        top().quant ||= inner.quant;
        top().alt ||= inner.alt;
      }
      risk = quantify(inner ?? { quant: false, alt: false });
    } else if (ch === "|") {
      i++;
      top().alt = true;
      pendingUnbounded = false;
    } else if (ch === "^" || ch === "$") {
      i++;
    } else {
      i++;
      risk = quantify(undefined);
    }
    if (risk) return risk;
  }
  return undefined;
}

/** Compiles a user regex (case-insensitive), or undefined if it is invalid or looks unsafe. */
export function userRegExp(src: string): RegExp | undefined {
  if (regexRisk(src) !== undefined) return undefined;
  try {
    return new RegExp(src, "im");
  } catch {
    return undefined;
  }
}
