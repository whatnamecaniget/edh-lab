/** Compiles a search AST into a predicate over CompactCard. Values are parsed once, here, not per card. */
import type { CompactCard } from "../card.ts";
import type { CompareOp, SearchKey, SearchNode } from "./ast.ts";
import { type CardIndex, frontTypesOf, indexOf, isCommanderCached, manaOf } from "./card-index.ts";
import {
  type ColourValue,
  compare,
  compareMana,
  formatOf,
  type IsFlag,
  isFlagOf,
  normaliseText,
  parseColourValue,
  parseManaQuery,
  parseNumber,
  popcount,
  type StatKey,
  statKeyOf,
  userRegExp,
} from "./values.ts";

type Pred = (card: CompactCard, ix: CardIndex) => boolean;

const always: Pred = () => true;
const never: Pred = () => false;

function textPred(value: string, regex: boolean | undefined, field: "name" | "type"): Pred {
  if (regex) {
    const re = userRegExp(value);
    if (!re) return always; // the parser warned; never run an unsafe pattern
    return field === "name" ? (c) => re.test(c.name) : (c) => re.test(c.type);
  }
  const v = field === "name" ? normaliseText(value) : value.toLowerCase();
  return field === "name" ? (_, ix) => ix.name.includes(v) : (_, ix) => ix.type.includes(v);
}

function oraclePred(value: string, regex: boolean | undefined): Pred {
  if (regex) {
    const re = userRegExp(value);
    if (!re) return always; // the parser warned; never run an unsafe pattern
    return (c) => re.test(c.text);
  }
  const v = normaliseText(value);
  if (!v.includes("~")) return (_, ix) => ix.text.includes(v);
  const parts = v.split("~");
  return (_, ix) => ix.names.some((n) => ix.text.includes(parts.join(n)));
}

function colourMaskPred(field: "colors" | "ci", op: CompareOp, q: number): Pred {
  switch (op) {
    case ":":
    case "=":
      return (_, ix) => ix[field] === q;
    case "!=":
      return (_, ix) => ix[field] !== q;
    case ">=":
      return (_, ix) => (ix[field] & q) === q;
    case ">":
      return (_, ix) => (ix[field] & q) === q && ix[field] !== q;
    case "<=":
      return (_, ix) => (ix[field] & ~q) === 0;
    case "<":
      return (_, ix) => (ix[field] & ~q) === 0 && ix[field] !== q;
  }
}

/** Scryfall semantics: `c:` means "at least these colours", `id:` means "fits in this identity". */
function colourPred(key: "color" | "identity", op: CompareOp, value: ColourValue): Pred {
  const field = key === "color" ? "colors" : "ci";
  switch (value.kind) {
    case "colourless":
      return colourMaskPred(field, op, 0);
    case "multi":
      return op === "!=" ? (_, ix) => popcount(ix[field]) < 2 : (_, ix) => popcount(ix[field]) >= 2;
    case "count":
      return (_, ix) => compare(popcount(ix[field]), op, value.n);
    case "mask": {
      const effective: CompareOp = op === ":" ? (key === "color" ? ">=" : "<=") : op;
      return colourMaskPred(field, effective, value.mask);
    }
  }
}

const statOf = (c: CompactCard, ix: CardIndex, k: StatKey): number | undefined => (k === "mv" ? c.mv : ix[k]);

function statPred(key: StatKey, op: CompareOp, value: string): Pred {
  if (key === "mv") {
    const v = value.toLowerCase();
    if (v === "even" || v === "odd") {
      const want = v === "even" ? 0 : 1;
      const isIt = (c: CompactCard): boolean => Number.isInteger(c.mv) && Math.abs(c.mv % 2) === want;
      return op === "!=" ? (c) => !isIt(c) : (c) => isIt(c);
    }
  }
  const n = parseNumber(value);
  if (n !== undefined) {
    return (c, ix) => {
      const a = statOf(c, ix, key);
      return a !== undefined && compare(a, op, n);
    };
  }
  const other = statKeyOf(value);
  if (other !== undefined) {
    return (c, ix) => {
      const a = statOf(c, ix, key);
      const b = statOf(c, ix, other);
      return a !== undefined && b !== undefined && compare(a, op, b);
    };
  }
  // Non-numeric printed value such as "*" or "1+*": compare the printed string.
  if (key === "mv") return never;
  const raw = value.toLowerCase();
  return op === "!="
    ? (c) => c[key] !== undefined && c[key]?.toLowerCase() !== raw
    : (c) => c[key]?.toLowerCase() === raw;
}

const PERMANENT_TYPES = new Set(["Artifact", "Creature", "Enchantment", "Land", "Planeswalker", "Battle"]);
const DFC_LAYOUTS = new Set(["transform", "modal_dfc", "meld", "reversible_card", "double_faced_token"]);

function isPred(flag: IsFlag): Pred {
  switch (flag) {
    case "commander":
      return isCommanderCached;
    case "gamechanger":
    case "gc":
      return (c) => c.gc === true;
    case "dfc":
      return (c) => DFC_LAYOUTS.has(c.layout);
    case "mdfc":
      return (c) => c.layout === "modal_dfc";
    case "transform":
      return (c) => c.layout === "transform";
    case "split":
      return (c) => c.layout === "split";
    case "adventure":
      return (c) => c.layout === "adventure";
    case "permanent":
      return (c, ix) => frontTypesOf(c, ix).some((t) => PERMANENT_TYPES.has(t));
    case "spell":
      return (c, ix) => !frontTypesOf(c, ix).includes("Land");
    case "vanilla":
      return (c, ix) => frontTypesOf(c, ix).includes("Creature") && c.text.trim() === "";
    case "hybrid":
      return (c, ix) =>
        manaOf(c, ix).some((m) =>
          [...m.keys()].some((s) => s.split("/").filter((p) => p !== "P").length > 1),
        );
    case "phyrexian":
      return (c, ix) => manaOf(c, ix).some((m) => [...m.keys()].some((s) => s.split("/").includes("P")));
  }
}

function termPred(key: SearchKey, op: CompareOp, value: string, regex: boolean | undefined): Pred {
  switch (key) {
    case "name":
      return textPred(value, regex, "name");
    case "type":
      return textPred(value, regex, "type");
    case "oracle":
      return oraclePred(value, regex);
    case "color":
    case "identity": {
      const cv = parseColourValue(value);
      return cv ? colourPred(key, op, cv) : always;
    }
    case "mana": {
      const q = parseManaQuery(value);
      if (!q) return always;
      // Multi-face costs match if any face does; "!=" means no face has exactly that cost.
      if (op === "!=") return (c, ix) => !manaOf(c, ix).some((m) => compareMana(m, "=", q));
      return (c, ix) => manaOf(c, ix).some((m) => compareMana(m, op, q));
    }
    case "mv":
    case "pow":
    case "tou":
    case "loy":
      return statPred(key, op, value);
    case "format":
    case "banned":
    case "restricted": {
      const f = formatOf(value);
      if (!f) return always;
      if (key === "format") return (c) => c.leg[f] === "legal" || c.leg[f] === "restricted";
      return (c) => c.leg[f] === key;
    }
    case "is": {
      const flag = isFlagOf(value);
      return flag ? isPred(flag) : always;
    }
    case "keyword": {
      const v = normaliseText(value);
      return (_, ix) => ix.kw.includes(v);
    }
    case "eur": {
      const n = parseNumber(value);
      if (n === undefined) return always;
      return (c) => c.eur !== null && compare(c.eur, op, n);
    }
    case "set": {
      const v = value.toLowerCase();
      return (_, ix) => ix.set === v;
    }
  }
}

export function compileNode(node: SearchNode): Pred {
  switch (node.type) {
    case "all":
    case "ignored":
      return always;
    case "name": {
      const v = node.value;
      return node.exact ? (_, ix) => ix.names.includes(v) : (_, ix) => ix.name.includes(v);
    }
    case "term":
      return termPred(node.key, node.op, node.value, node.regex);
    case "not": {
      if (node.child.type === "ignored") return always;
      const f = compileNode(node.child);
      return (c, ix) => !f(c, ix);
    }
    case "and": {
      const fs = node.children.map(compileNode);
      if (fs.length === 2) {
        const [a, b] = fs as [Pred, Pred];
        return (c, ix) => a(c, ix) && b(c, ix);
      }
      return (c, ix) => {
        for (const f of fs) if (!f(c, ix)) return false;
        return true;
      };
    }
    case "or": {
      const fs = node.children.map(compileNode);
      return (c, ix) => {
        for (const f of fs) if (f(c, ix)) return true;
        return false;
      };
    }
  }
}

/** Compiles an AST (from `parseQuery`) into a card predicate. */
export function compileAst(ast: SearchNode): (card: CompactCard) => boolean {
  const f = compileNode(ast);
  return (card) => f(card, indexOf(card));
}
