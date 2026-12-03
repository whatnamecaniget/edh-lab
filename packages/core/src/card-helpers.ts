/**
 * Small pure helpers over CompactCard: faces, rules text without reminder text, type line parts,
 * and the copy limit a card has in a singleton deck.
 */
import type { CardFace, CompactCard } from "./card.ts";

/** The faces of a card; a single-faced card is returned as one face built from its top-level fields. */
export function cardFaces(card: CompactCard): CardFace[] {
  if (card.faces && card.faces.length > 0) return card.faces;
  const face: CardFace = {
    name: card.name,
    mc: card.mc,
    type: card.type,
    text: card.text,
  };
  if (card.ind !== undefined) face.ind = card.ind;
  return [face];
}

/** The front face's type line (the type line a card has in the library or command zone, CR 712.6a). */
export function frontType(card: CompactCard): string {
  return cardFaces(card)[0]?.type ?? card.type.split(" // ")[0] ?? card.type;
}

/** Removes reminder text (parenthesised text, CR 207.2a) from rules text. Handles nesting. */
export function stripReminderText(text: string): string {
  let out = text;
  let prev = "";
  while (out !== prev) {
    prev = out;
    out = out.replace(/\([^()]*\)/g, "");
  }
  return out;
}

/** Non-empty rules-text lines of a face, without reminder text, trimmed. */
export function rulesLines(text: string): string[] {
  return stripReminderText(text)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l !== "//");
}

/** Rules-text lines of every face of a card. */
export function cardRulesLines(card: CompactCard): string[] {
  return cardFaces(card).flatMap((f) => rulesLines(f.text));
}

export interface TypeLine {
  supertypes: string[];
  types: string[];
  subtypes: string[];
}

const SUPERTYPES = new Set(["Basic", "Legendary", "Snow", "World", "Ongoing", "Elite", "Host"]);

/** Splits one face's type line ("Legendary Creature — Elf Druid") into its parts (CR 205). */
export function parseTypeLine(typeLine: string): TypeLine {
  const [left = "", right = ""] = typeLine.split(/\s+[—–]\s+|\s+-\s+/, 2);
  const words = left.split(/\s+/).filter(Boolean);
  return {
    supertypes: words.filter((w) => SUPERTYPES.has(w)),
    types: words.filter((w) => !SUPERTYPES.has(w)),
    subtypes: right.split(/\s+/).filter(Boolean),
  };
}

/** Whether the front face has the given card type (e.g. "Land", "Creature"). */
export function hasType(card: CompactCard, type: string): boolean {
  return parseTypeLine(frontType(card)).types.includes(type);
}

export function isLegendary(card: CompactCard): boolean {
  return parseTypeLine(frontType(card)).supertypes.includes("Legendary");
}

export function isLand(card: CompactCard): boolean {
  return hasType(card, "Land");
}

/** A basic land card (CR 205.4c): Plains, Snow-Covered Forest, Wastes… */
export function isBasicLand(card: CompactCard): boolean {
  const t = parseTypeLine(frontType(card));
  return t.supertypes.includes("Basic") && t.types.includes("Land");
}

const BASIC_LAND_TYPE_COLOUR: Readonly<Record<string, string>> = {
  Plains: "W",
  Island: "U",
  Swamp: "B",
  Mountain: "R",
  Forest: "G",
};

/**
 * Colours of mana a card can produce because of its basic land types (CR 305.6: a land with a basic land
 * type has the intrinsic mana ability). Unordered; normalise before comparing.
 */
export function basicLandTypeColours(card: CompactCard): string {
  let out = "";
  for (const face of cardFaces(card)) {
    const t = parseTypeLine(face.type);
    if (!t.types.includes("Land")) continue;
    for (const sub of t.subtypes) out += BASIC_LAND_TYPE_COLOUR[sub] ?? "";
  }
  return out;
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
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  twenty: 20,
};

function parseCount(word: string): number | undefined {
  const lower = word.toLowerCase();
  if (/^\d+$/.test(lower)) return Number(lower);
  return NUMBER_WORDS[lower];
}

/**
 * How many copies of this card a Commander deck may contain (CR 903.5b plus the card's own text):
 * Infinity for basic lands and "A deck can have any number of cards named …",
 * N for "A deck can have up to N cards named …", otherwise 1.
 */
export function copyLimit(card: CompactCard): number {
  if (isBasicLand(card)) return Number.POSITIVE_INFINITY;
  for (const line of cardRulesLines(card)) {
    if (/^A deck can have any number of cards named /i.test(line)) return Number.POSITIVE_INFINITY;
    const m = /^A deck can have up to (\w+) cards named /i.exec(line);
    const n = m?.[1] === undefined ? undefined : parseCount(m[1]);
    if (n !== undefined) return n;
  }
  return 1;
}
