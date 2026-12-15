/**
 * Costs (CR 118, 601.2f): mana costs parsed with the simulator's parser (sim/cost.ts) plus snow, X values,
 * additional costs, keyword payment (convoke, delve, improvise), and cost increases and reductions as data,
 * commander tax among them (CR 903.8).
 */
import type { CompactCard } from "../../card.ts";
import { cardFaces, rulesLines } from "../../card-helpers.ts";
import { parseManaCost } from "../../sim/cost.ts";
import { MANA } from "../../sim/types.ts";
import type {
  AdditionalCost,
  Cost,
  CostModifier,
  KeywordPayment,
  ManaMask,
  ManaRequirement,
} from "./types.ts";

export const EMPTY_REQUIREMENT: ManaRequirement = {
  generic: 0,
  colourless: 0,
  pips: [],
  twoBrid: [],
  phyrexian: [],
  snow: 0,
  x: 0,
};

/**
 * Parses mana symbols ("{2}{G}{G}", "{X}{R}", "{2/W}{B/P}{S}") into a requirement (CR 107.4). Only the front
 * half of a split cost ("{3}{B} // {B}") is read. Unknown symbols (half mana, Un-set symbols) are ignored.
 */
export function parseManaRequirement(symbols: string): ManaRequirement {
  const c = parseManaCost(symbols);
  // sim/cost.ts counts {S} as generic; the rules keep it apart (CR 107.4h).
  const snow = ((symbols.split("//")[0] ?? "").match(/\{S\}/gi) ?? []).length;
  return {
    generic: c.generic - snow,
    colourless: c.colourless,
    pips: c.pips,
    twoBrid: c.twoBrid,
    phyrexian: c.phyrexian,
    snow,
    x: c.x,
  };
}

/** Total mana symbols a requirement asks for, with X at `xValue` (two-brid counted as one, Phyrexian as one). */
export function requirementSize(req: ManaRequirement, xValue = 0): number {
  return (
    req.generic +
    req.x * xValue +
    req.colourless +
    req.pips.length +
    req.twoBrid.length +
    req.phyrexian.length +
    req.snow
  );
}

/** Sum of two requirements. */
export function addRequirements(a: ManaRequirement, b: ManaRequirement): ManaRequirement {
  return {
    generic: a.generic + b.generic,
    colourless: a.colourless + b.colourless,
    pips: [...a.pips, ...b.pips],
    twoBrid: [...a.twoBrid, ...b.twoBrid],
    phyrexian: [...a.phyrexian, ...b.phyrexian],
    snow: a.snow + b.snow,
    x: a.x + b.x,
  };
}

/**
 * A cost from a mana cost string. An empty string is no mana cost at all, which can't be paid (CR 118.6);
 * "{0}" is a cost of zero (CR 107.4d, 118.5).
 */
export function manaCost(
  symbols: string,
  options: { x?: number; additional?: readonly AdditionalCost[] } = {},
): Cost {
  const cost: Cost = {
    mana: parseManaRequirement(symbols),
    xValue: Math.max(0, Math.floor(options.x ?? 0)),
    additional: options.additional ?? [],
  };
  return symbols.trim() === "" ? { ...cost, unpayable: true } : cost;
}

/** The cost with X announced (CR 107.3a). */
export function withX(cost: Cost, x: number): Cost {
  return { ...cost, xValue: Math.max(0, Math.floor(x)) };
}

/**
 * The mana to pay with X folded into generic (CR 107.4b: X is generic mana in costs), less any generic
 * reduction left over for X (CR 601.2f, never below 0).
 */
export function resolveX(cost: Cost): ManaRequirement {
  if (cost.mana.x === 0) return cost.mana;
  const xMana = cost.mana.x * cost.xValue;
  return { ...cost.mana, generic: cost.mana.generic + Math.max(0, xMana - (cost.xReduction ?? 0)), x: 0 };
}

/** Commander tax (CR 903.8): {2} more for each previous cast from the command zone this game. */
export function commanderTax(previousCasts: number): CostModifier {
  return {
    kind: "increase",
    mana: `{${2 * Math.max(0, Math.floor(previousCasts))}}`,
    source: "Commander tax",
  };
}

const SYMBOL = /\{([^}]+)\}/g;
const SINGLE: Readonly<Record<string, ManaMask>> = MANA;

interface Mutable {
  generic: number;
  colourless: number;
  pips: ManaMask[];
  twoBrid: ManaMask[];
  phyrexian: ManaMask[];
  snow: number;
  x: number;
  /** Generic reduction left over once `generic` is 0; it reduces X when X is announced (CR 601.2f). */
  spare: number;
}

/** Removes the first symbol in `list` that matches `test`; true if there was one. */
function dropFirst(list: ManaMask[], test: (m: ManaMask) => boolean): boolean {
  const i = list.findIndex(test);
  if (i < 0) return false;
  list.splice(i, 1);
  return true;
}

function reduceGeneric(m: Mutable, n: number): void {
  const used = Math.min(m.generic, n);
  m.generic -= used;
  m.spare += n - used;
}

/**
 * Reduces by one mana of type `t` (CR 118.7b–d). A colour reduces a symbol of that colour: plain first, then
 * hybrid, Phyrexian and two-brid symbols, which are coloured symbols of each of their colours (CR 107.4e–f);
 * failing that, one generic.
 */
function reduceOne(m: Mutable, t: string): void {
  if (t === "C") {
    if (m.colourless > 0) m.colourless--;
    else if (!dropFirst(m.pips, (p) => (p & MANA.C) !== 0)) reduceGeneric(m, 1);
    return;
  }
  const bit = SINGLE[t] ?? 0;
  if (dropFirst(m.pips, (p) => p === bit)) return;
  if (dropFirst(m.pips, (p) => (p & bit) !== 0)) return;
  if (dropFirst(m.phyrexian, (p) => (p & bit) !== 0)) return;
  if (dropFirst(m.twoBrid, (p) => (p & bit) !== 0)) return;
  reduceGeneric(m, 1);
}

/** Has a symbol this type would reduce (any coloured symbol of that colour, or {C}). */
function hasType(m: Mutable, t: string): boolean {
  if (t === "C") return m.colourless > 0 || m.pips.some((p) => (p & MANA.C) !== 0);
  const bit = SINGLE[t] ?? 0;
  return [...m.pips, ...m.phyrexian, ...m.twoBrid].some((p) => (p & bit) !== 0);
}

/** Applies one reduction symbol (CR 118.7a–g). Hybrid halves are chosen to save the most (CR 118.7e). */
function reduceSymbol(m: Mutable, raw: string): void {
  const s = raw.toUpperCase();
  if (/^\d+$/.test(s)) {
    reduceGeneric(m, Number(s)); // CR 118.7a
    return;
  }
  if (s === "S") {
    reduceGeneric(m, 1); // CR 118.7g
    return;
  }
  if (s in SINGLE) {
    reduceOne(m, s); // CR 118.7b–d
    return;
  }
  const parts = s.split("/");
  if (parts[parts.length - 1] === "P") {
    // CR 118.7f: one mana of the symbol's colour (for hybrid Phyrexian, a colour the cost has).
    const colours = parts.slice(0, -1);
    reduceOne(m, colours.find((p) => hasType(m, p)) ?? colours[0] ?? "");
    return;
  }
  // Hybrid (CR 118.7e): a coloured or colourless half the cost has, else the generic half (or one generic).
  const half = parts.find((p) => p in SINGLE && hasType(m, p));
  if (half) reduceOne(m, half);
  else {
    const n = parts.find((p) => /^\d+$/.test(p));
    reduceGeneric(m, n ? Number(n) : 1);
  }
}

/**
 * The total cost after cost changes (CR 601.2f): all increases are added, then reductions apply in order;
 * the generic part never goes below 0 and reductions of generic mana never touch {S} (CR 107.4h). A generic
 * reduction larger than the generic part also reduces X, once X is announced (`xReduction`, applied by
 * `resolveX`). An unpayable cost stays unpayable (CR 118.6a).
 */
export function applyCostModifiers(cost: Cost, modifiers: readonly CostModifier[]): Cost {
  let mana = cost.mana;
  for (const mod of modifiers)
    if (mod.kind === "increase") mana = addRequirements(mana, parseManaRequirement(mod.mana));
  const m: Mutable = {
    ...mana,
    pips: [...mana.pips],
    twoBrid: [...mana.twoBrid],
    phyrexian: [...mana.phyrexian],
    spare: cost.xReduction ?? 0,
  };
  for (const mod of modifiers) {
    if (mod.kind !== "reduce") continue;
    for (const sym of mod.mana.matchAll(SYMBOL)) reduceSymbol(m, sym[1] ?? "");
  }
  const { spare, ...req } = m;
  return { ...cost, mana: req, ...(req.x > 0 && spare > 0 ? { xReduction: spare } : {}) };
}

/** Adds another cost's mana and actions (an additional cost such as kicker, CR 118.8). */
export function addCost(
  cost: Cost,
  extra: ManaRequirement,
  additional: readonly AdditionalCost[] = [],
): Cost {
  return {
    ...cost,
    mana: addRequirements(cost.mana, extra),
    additional: [...cost.additional, ...additional],
  };
}

// ---------------------------------------------------------------------------------------------------------
// Costs read from a card's text.

const NUMBER: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  another: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/** "a", "two", "3" → a number; undefined for "X" and other words. */
export function countWord(word: string): number | undefined {
  const w = word.toLowerCase();
  return /^\d+$/.test(w) ? Number(w) : NUMBER[w];
}

/**
 * One cost clause, as on cards: "{T}", "Pay 2 life", "Sacrifice this artifact", "Sacrifice a creature",
 * "Discard a card", "Discard your hand", "Exile this card from your hand", "Remove a mining counter from this
 * land". The object itself is written "~" (see `selfName`). Mana symbols are not handled here.
 */
export function parseCostClause(clause: string): AdditionalCost {
  const c = clause.trim().replace(/\.$/, "");
  if (/^\{T\}$/i.test(c)) return { kind: "tap" };
  if (/^\{Q\}$/i.test(c)) return { kind: "untap" };
  let m = /^pay (\w+) life$/i.exec(c);
  if (m && countWord(m[1] ?? "") !== undefined)
    return { kind: "payLife", amount: countWord(m[1] ?? "") ?? 0 };
  if (/^sacrifice ~$/i.test(c)) return { kind: "sacrifice", what: "self", count: 1 };
  m = /^sacrifice (a|an|another|one|two|three|four|five) (.+)$/i.exec(c);
  if (m) return { kind: "sacrifice", what: `${m[1]} ${m[2]}`, count: countWord(m[1] ?? "") ?? 1 };
  if (/^discard your hand$/i.test(c)) return { kind: "discard", what: "hand", count: 0 };
  m = /^discard (a|an|one|two|three) (.+)$/i.exec(c);
  if (m) {
    const what = /^cards?$/i.test(m[2] ?? "") ? "card" : `${m[1]} ${m[2]}`;
    return { kind: "discard", what, count: countWord(m[1] ?? "") ?? 1 };
  }
  if (/^exile ~(?: from your (?:hand|graveyard))?$/i.test(c))
    return { kind: "exile", what: "self", count: 1 };
  m = /^exile (a|an|one|two|three) (.+)$/i.exec(c);
  if (m) return { kind: "exile", what: `${m[1]} ${m[2]}`, count: countWord(m[1] ?? "") ?? 1 };
  m = /^remove (a|an|one|two|three) (.+?) counters? from ~$/i.exec(c);
  if (m) return { kind: "removeCounters", counter: m[2] ?? "", count: countWord(m[1] ?? "") ?? 1 };
  return { kind: "manual", text: c };
}

/**
 * Rules lines of a face with its own name, its short name ("Gemstone Caverns", "Birgi") and "this land / this
 * artifact / this creature …" written "~".
 */
export function selfLines(name: string, text: string): string[] {
  const comma = name.indexOf(", ");
  const names = comma > 2 ? [name, name.slice(0, comma)] : [name];
  return rulesLines(text).map((line) => {
    let l = line;
    for (const n of names) l = l.split(n).join("~");
    return l.replace(
      /\bthis (?:land|artifact|creature|enchantment|permanent|token|card|spell|Equipment|Vehicle|Aura)\b/gi,
      "~",
    );
  });
}

/** Additional costs written "As an additional cost to cast this spell, …" (CR 118.8). */
function additionalCosts(lines: readonly string[]): AdditionalCost[] {
  const out: AdditionalCost[] = [];
  for (const line of lines) {
    const m = /^As an additional cost to cast ~, (.+?)\.?$/i.exec(line);
    if (!m) continue;
    const body = m[1] ?? "";
    // "sacrifice a creature or pay 3 life", "… or discard a card": a choice the player makes by hand.
    if (/\bor\b|\byou may\b/i.test(body)) {
      out.push({ kind: "manual", text: body });
      continue;
    }
    for (const part of body.split(/,? and |, /)) {
      const p = parseCostClause(part);
      out.push(p.kind === "manual" ? { kind: "manual", text: part.trim() } : p);
    }
  }
  return out;
}

/** What a card's text says about paying for it, beyond its mana cost. */
export interface CardCosts {
  /** Mana cost plus mandatory additional costs, with keyword payment (convoke, delve, improvise). */
  readonly cost: Cost;
  /** Kicker cost (CR 702.33), paid at most once; multikicker any number of times. */
  readonly kicker?: { readonly mana: ManaRequirement; readonly multi: boolean };
  /** Alternative costs (CR 118.9) as text: the player pays them by hand. */
  readonly alternatives: readonly string[];
}

/**
 * Reads the costs of casting a face (default the front face, CR 712.8): its mana cost, "As an additional cost
 * …" (CR 118.8), kicker and multikicker (CR 702.33), convoke (CR 702.51), delve (CR 702.66), improvise
 * (CR 702.126) and alternative costs ("rather than pay this spell's mana cost", CR 118.9) as text.
 */
export function cardCosts(card: CompactCard, options: { face?: number; x?: number } = {}): CardCosts {
  const face = cardFaces(card)[options.face ?? 0] ?? cardFaces(card)[0];
  const name = face?.name ?? card.name;
  const lines = selfLines(name, face?.text ?? card.text);
  const payWith: KeywordPayment[] = [];
  const kw = new Set(card.kw.map((k) => k.toLowerCase()));
  for (const k of ["convoke", "delve", "improvise"] as const) {
    if (kw.has(k) || lines.some((l) => new RegExp(`^${k}\\b`, "i").test(l))) payWith.push(k);
  }
  const base = manaCost(face?.mc ?? card.mc, { x: options.x ?? 0, additional: additionalCosts(lines) });
  const cost: Cost = payWith.length > 0 ? { ...base, payWith } : base;
  let kicker: CardCosts["kicker"];
  for (const l of lines) {
    const m = /^(Multikicker|Kicker) ((?:\{[^}]+\})+)\s*$/i.exec(l);
    if (m) kicker = { mana: parseManaRequirement(m[2] ?? ""), multi: /^multi/i.test(m[1] ?? "") };
  }
  const alternatives = lines.filter((l) =>
    /rather than pay (?:~'s|this spell's) mana cost|without paying (?:~'s|its) mana cost/i.test(l),
  );
  return kicker ? { cost, kicker, alternatives } : { cost, alternatives };
}

/** The cost with the kicker paid `times` times (CR 702.33a; multikicker any number, kicker at most once). */
export function withKicker(costs: CardCosts, times = 1): Cost {
  const k = costs.kicker;
  if (!k || times <= 0) return costs.cost;
  const n = k.multi ? Math.floor(times) : 1;
  let mana = costs.cost.mana;
  for (let i = 0; i < n; i++) mana = addRequirements(mana, k.mana);
  return { ...costs.cost, mana };
}
