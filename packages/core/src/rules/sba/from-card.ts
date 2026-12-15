/**
 * Reads the SBA-relevant characteristics printed on a card (CompactCard) so the engine can seed an
 * SbaPermanent: type line, printed toughness/loyalty, enchant abilities, umbra armor, counter limits,
 * Saga chapters, start your engines! and legend-rule exemptions. Text the parser doesn't understand is
 * reported as unparsed so the table can fall back to a manual button.
 */
import type { CompactCard } from "../../card.ts";
import { cardFaces, parseTypeLine, rulesLines } from "../../card-helpers.ts";
import type { EnchantSpec, LegendRuleExemption, PermanentFilter } from "./types.ts";

export interface SbaCardTraits {
  readonly name: string;
  readonly types: readonly string[];
  readonly subtypes: readonly string[];
  readonly supertypes: readonly string[];
  readonly colors: string;
  /** Printed toughness; undefined when not a number (e.g. "*"). */
  readonly toughness?: number;
  /** Printed starting loyalty (CR 306.5b). */
  readonly loyalty?: number;
  readonly enchant?: readonly EnchantSpec[];
  /** Enchant lines the parser couldn't read (left to the players). */
  readonly enchantUnparsed?: readonly string[];
  readonly umbraArmor?: boolean;
  readonly counterLimits?: Readonly<Record<string, number>>;
  readonly finalChapter?: number;
  readonly startYourEngines?: boolean;
  readonly indestructible?: boolean;
  readonly legendRuleExemption?: LegendRuleExemption;
  /** The card mentions the legend rule in a way the parser can't model (Brothers Yamazaki). */
  readonly legendRuleExemptionUnparsed?: boolean;
}

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1,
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

const ROMAN: Readonly<Record<string, number>> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
  IX: 9,
  X: 10,
};

const COLOUR_WORDS: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
};

const CARD_TYPES = new Set([
  "artifact",
  "battle",
  "creature",
  "enchantment",
  "land",
  "planeswalker",
  "kindred",
]);
const SUPERTYPES = new Set(["basic", "legendary", "snow", "world"]);

function titleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** One noun phrase ("non-Wall creature", "red or green creature", "artifact creature") to a filter. */
function parseAlternative(phrase: string): PermanentFilter | undefined {
  const words = phrase.trim().split(/\s+/).filter(Boolean);
  const is: string[] = [];
  const not: string[] = [];
  let colorsNoneOf = "";
  let tapped = false;
  for (const raw of words) {
    const word = raw.replace(/[.,]$/, "");
    const lower = word.toLowerCase();
    if (lower === "permanent") continue;
    if (lower === "tapped") {
      tapped = true;
      continue;
    }
    const neg = /^non-?(.+)$/i.exec(word);
    if (neg?.[1]) {
      const base = neg[1];
      const colour = COLOUR_WORDS[base.toLowerCase()];
      if (colour) colorsNoneOf += colour;
      else
        not.push(
          CARD_TYPES.has(base.toLowerCase()) || SUPERTYPES.has(base.toLowerCase()) ? titleCase(base) : base,
        );
      continue;
    }
    if (CARD_TYPES.has(lower) || SUPERTYPES.has(lower)) {
      is.push(titleCase(lower));
      continue;
    }
    if (/^[A-Z][a-z'-]+$/.test(word)) {
      is.push(word); // a subtype: Forest, Vehicle, Wall, Equipment, Food…
      continue;
    }
    return undefined;
  }
  return {
    is,
    ...(not.length > 0 ? { not } : {}),
    ...(colorsNoneOf ? { colorsNoneOf } : {}),
    ...(tapped ? { tapped: true } : {}),
  };
}

/**
 * Parses one "Enchant …" line (CR 702.5a). Returns undefined for restrictions the SBA module can't check
 * (cards in graveyards, spells, "with power 3 or less", "two creatures"…).
 */
export function parseEnchant(line: string): EnchantSpec | undefined {
  const m = /^Enchant\s+(.+?)\.?$/.exec(line.trim());
  if (!m?.[1]) return undefined;
  let rest = m[1];
  if (rest === "player") return { target: "player" };
  if (rest === "opponent") return { target: "player", controller: "opponent" };
  let controller: "you" | "opponent" | "not-you" | undefined;
  const suffixes: readonly [RegExp, "you" | "opponent" | "not-you"][] = [
    [/\s+you don't control$/, "not-you"],
    [/\s+an opponent controls$/, "opponent"],
    [/\s+you control$/, "you"],
  ];
  for (const [re, who] of suffixes) {
    if (re.test(rest)) {
      controller = who;
      rest = rest.replace(re, "");
      break;
    }
  }
  if (/\b(card|spell|with|without|graveyard|library|hand|zone|two|modified|noncommander)\b/i.test(rest)) {
    return undefined;
  }
  // "red or green creature": colour words then one noun.
  const colourList =
    /^((?:white|blue|black|red|green)(?:,? (?:or )?(?:white|blue|black|red|green))*) (\w+)$/i.exec(rest);
  if (colourList?.[1] && colourList[2]) {
    const colours = colourList[1]
      .split(/,?\s+(?:or\s+)?/)
      .map((w) => COLOUR_WORDS[w.toLowerCase()] ?? "")
      .join("");
    const base = parseAlternative(colourList[2]);
    if (!base) return undefined;
    return {
      target: "permanent",
      alternatives: [{ ...base, colorsAnyOf: colours }],
      ...(controller ? { controller } : {}),
    };
  }
  const alternatives: PermanentFilter[] = [];
  for (const part of rest.split(/,\s*or\s+|,\s*|\s+or\s+/)) {
    const alt = parseAlternative(part);
    if (!alt) return undefined;
    alternatives.push(alt);
  }
  return { target: "permanent", alternatives, ...(controller ? { controller } : {}) };
}

function parseLegendExemption(lines: readonly string[]): {
  exemption?: LegendRuleExemption;
  unparsed?: boolean;
} {
  const line = lines.find((l) => /"legend rule" doesn't apply/i.test(l));
  if (!line) return {};
  if (/^The "legend rule" doesn't apply\.?$/i.test(line)) return { exemption: { scope: "everyone" } };
  const m = /^The "legend rule" doesn't apply to (.+?) you control\.?$/i.exec(line);
  if (!m?.[1]) return { unparsed: true };
  const words = m[1].split(/\s+/);
  let tokensOnly = false;
  let commandersOnly = false;
  const is: string[] = [];
  for (const w of words) {
    const lower = w.toLowerCase();
    if (lower === "tokens" || lower === "token") tokensOnly = true;
    else if (lower === "commanders") commandersOnly = true;
    else if (lower === "permanents") continue;
    else if (lower === "creatures" || lower === "creature") is.push("Creature");
    else if (/^[A-Z][a-z]+s$/.test(w)) is.push(w.slice(0, -1));
    else return { unparsed: true };
  }
  return {
    exemption: {
      scope: "controller",
      ...(tokensOnly ? { tokensOnly: true } : {}),
      ...(commandersOnly ? { commandersOnly: true } : {}),
      ...(is.length > 0 ? { filter: { is } } : {}),
    },
  };
}

function toNumber(value: string | undefined): number | undefined {
  if (value === undefined || !/^-?\d+$/.test(value)) return undefined;
  return Number(value);
}

/** SBA traits of a card's face (default: the front face, the one that enters the battlefield). */
export function sbaTraitsFromCard(card: CompactCard, faceIndex = 0): SbaCardTraits {
  const face = cardFaces(card)[faceIndex] ?? cardFaces(card)[0];
  const typeLine = parseTypeLine(face?.type ?? card.type);
  const lines = rulesLines(face?.text ?? card.text);
  const single = !card.faces || card.faces.length === 0;

  const enchant: EnchantSpec[] = [];
  const enchantUnparsed: string[] = [];
  if (typeLine.subtypes.includes("Aura")) {
    for (const l of lines.filter((x) => /^Enchant /.test(x))) {
      const spec = parseEnchant(l);
      if (spec) enchant.push(spec);
      else enchantUnparsed.push(l);
    }
  }
  const counterLimits: Record<string, number> = {};
  for (const l of lines) {
    const m = /can't have more than (\w+) (\w+) counters on it/i.exec(l);
    const n = m?.[1] ? (NUMBER_WORDS[m[1].toLowerCase()] ?? toNumber(m[1])) : undefined;
    if (m?.[2] && n !== undefined) counterLimits[m[2].toLowerCase()] = n;
  }
  const chapters = lines
    .map((l) => /^([IVX]+(?:, [IVX]+)*)(?: [^—]+)? —/.exec(l)?.[1])
    .flatMap((s) => (s ? s.split(", ").map((r) => ROMAN[r] ?? 0) : []));
  const legend = parseLegendExemption(lines);
  const keywords = new Set(card.kw.map((k) => k.toLowerCase()));
  const toughness = toNumber(single ? card.tou : undefined);
  const loyalty = toNumber(single ? card.loy : undefined);

  return {
    name: face?.name ?? card.name,
    types: typeLine.types,
    subtypes: typeLine.subtypes,
    supertypes: typeLine.supertypes,
    colors: face?.colors ?? card.colors,
    ...(toughness !== undefined ? { toughness } : {}),
    ...(loyalty !== undefined ? { loyalty } : {}),
    ...(enchant.length > 0 && enchantUnparsed.length === 0 ? { enchant } : {}),
    ...(enchantUnparsed.length > 0 ? { enchantUnparsed } : {}),
    ...(lines.some((l) => /^Umbra armor\b/i.test(l)) ? { umbraArmor: true } : {}),
    ...(Object.keys(counterLimits).length > 0 ? { counterLimits } : {}),
    ...(typeLine.subtypes.includes("Saga") ? { finalChapter: Math.max(0, ...chapters) } : {}),
    ...(lines.some((l) => /^Start your engines!/i.test(l)) ? { startYourEngines: true } : {}),
    ...(keywords.has("indestructible") && lines.includes("Indestructible") ? { indestructible: true } : {}),
    ...(legend.exemption ? { legendRuleExemption: legend.exemption } : {}),
    ...(legend.unparsed ? { legendRuleExemptionUnparsed: true } : {}),
  };
}
