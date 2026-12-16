/**
 * Text helpers for the oracle parser: normalising a face's text (reminder text out, the card's own name and
 * "this creature" style self-references to "~", typographic marks to ASCII) and splitting it into ability
 * paragraphs and sentences.
 */
import { stripReminderText } from "../../card-helpers.ts";
import { CREATURE_TYPES } from "./subtypes.ts";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&");
}

const SELF_NOUNS =
  "creature|artifact|enchantment|land|permanent|spell|card|Equipment|Aura|Vehicle|planeswalker|token|Saga|battle|Class|Case|Room|Spacecraft|Background|Siege|Fortification|Curse|Shrine|Planet";

/** The end of a self-reference: no word character follows, and an apostrophe only as the possessive "'s" before a lower-case word ("Krenko's power", not "Koma's Coil"). */
const SELF_END = "(?!\\w)(?!'(?!s [a-z]))";

/** Title words that never stand for a card on their own ("Captain", "Commander"). */
const TITLES =
  /^(?:The|A|An|Captain|Commander|Lieutenant|General|Admiral|Doctor|Dr\.|Sir|Lady|Lord|King|Queen|Prince|Princess|Mister|Mr\.|Mrs\.|Professor|Agent|Saint|Uncle|Aunt|Old|Young|Great|Little|Big)$/;

/**
 * The short names a legendary card uses for itself (CR 201.5): "Krenko" for "Krenko, Mob Boss", "Sharuum" for
 * "Sharuum the Hegemon", and T-183b: "Rosie Cotton" for "Rosie Cotton of South Lane", the first name of a two-word
 * name ("Edgar" for "Edgar Markov"; never a title or a creature type: "Sliver Overlord" keeps "Sliver").
 */
export function shortNames(name: string, legendary: boolean): string[] {
  if (!legendary) return [];
  const short = name.split(/,| of the | the /)[0]?.trim();
  if (short && short !== name) return short.length >= 3 ? [short] : [];
  const of = /^(.{3,}?) (?:of|from|in) /.exec(name)?.[1];
  if (of) return TITLES.test(of) ? [] : [of];
  const words = name.split(" ");
  const first = words[0] as string;
  return words.length === 2 &&
    first.length >= 3 &&
    /^\p{Lu}/u.test(first) &&
    !TITLES.test(first) &&
    !CREATURE_TYPES.has(first)
    ? [first]
    : [];
}

/**
 * Normalises one face's oracle text. "name" is the face's name; "legendary" enables the short name
 * ("Krenko" for "Krenko, Mob Boss"), which legendary cards use to refer to themselves.
 */
export function normaliseText(text: string, name: string, legendary: boolean): string {
  let out = stripReminderText(text)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/−/g, "-")
    .replace(/enters the battlefield/g, "enters")
    .replace(/[ \t]+/g, " ");
  if (name.length > 0) {
    out = out.replace(new RegExp(`\\b${escapeRegExp(name)}${SELF_END}`, "g"), "~");
    for (const short of shortNames(name, legendary))
      out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(short)}${SELF_END}`, "gu"), "~");
  }
  // "this creature" inside quotes is the object that gets the quoted ability, not this card: keep it
  const self = new RegExp(`\\b[Tt]his (?:${SELF_NOUNS})\\b`, "g");
  out = out
    .split('"')
    .map((part, i) => (i % 2 === 0 ? part.replace(self, "~") : part))
    .join('"');
  return out
    .split("\n")
    .map((l) => l.trim())
    .join("\n");
}

/** Splits normalised text into ability paragraphs; bullet lines ("• …") stay with the line above (CR 700.2). */
export function splitParagraphs(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.length === 0 || line === "//") continue;
    if (line.startsWith("•") && out.length > 0) out[out.length - 1] += `\n${line}`;
    else out.push(line);
  }
  return out;
}

/** Splits text into sentences at ". " outside double quotes. Drops the final period. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (ch === '"') quoted = !quoted;
    if (ch === "." && !quoted && (i + 1 >= text.length || text[i + 1] === " " || text[i + 1] === "\n")) {
      if (cur.trim().length > 0) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim().length > 0) out.push(cur.trim());
  return out;
}

/** Splits at a separator that is outside double quotes. */
export function splitOutsideQuotes(text: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (ch === '"') quoted = !quoted;
    if (!quoted && text.startsWith(sep, i)) {
      out.push(cur);
      cur = "";
      i += sep.length - 1;
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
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
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  twenty: 20,
};

/** "a", "two", "13" → number; anything else → undefined. */
export function parseNumber(word: string): number | undefined {
  const w = word.toLowerCase();
  if (/^\d+$/.test(w)) return Number(w);
  return NUMBER_WORDS[w];
}

/** Regex source for a count word (digits, a/an, one…twenty). */
export const NUM =
  "(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|twenty)";

export const COLOUR_WORDS: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
};

/** Keywords a pump, anthem or token may grant that the parser accepts as plain data (CR 702). Lower case. */
export const GRANTABLE_KEYWORDS: ReadonlySet<string> = new Set([
  "flying",
  "first strike",
  "double strike",
  "deathtouch",
  "haste",
  "hexproof",
  "indestructible",
  "lifelink",
  "menace",
  "reach",
  "trample",
  "vigilance",
  "defender",
  "shroud",
  "infect",
  "wither",
  "prowess",
  "flash",
  "changeling",
  "fear",
  "intimidate",
  "shadow",
  "horsemanship",
  "skulk",
  "persist",
  "undying",
  "exalted",
  "decayed",
  "protection from white",
  "protection from blue",
  "protection from black",
  "protection from red",
  "protection from green",
  "protection from everything",
  "protection from each color",
  "hexproof from white",
  "hexproof from blue",
  "hexproof from black",
  "hexproof from red",
  "hexproof from green",
  "islandwalk",
  "swampwalk",
  "forestwalk",
  "mountainwalk",
  "plainswalk",
  "ward {1}",
  "ward {2}",
  "ward {3}",
  "ward {4}",
  "toxic 1",
  "toxic 2",
  "annihilator 1",
  "annihilator 2",
]);

/**
 * Parses a keyword list ("flying", "flying and haste", "flying, first strike, and lifelink").
 * Returns the lower-case keywords, or null if any element is not a grantable keyword.
 */
export function parseKeywordList(text: string): string[] | null {
  const parts = text
    .toLowerCase()
    // "protection from red and from blue" grants two protections (CR 702.16)
    .replace(/protection from (\w+) and from (\w+)/g, "protection from $1 and protection from $2")
    .split(/, and |, or | and | or |, /)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (parts.length === 0) return null;
  for (const p of parts) if (!GRANTABLE_KEYWORDS.has(p)) return null;
  return parts;
}
