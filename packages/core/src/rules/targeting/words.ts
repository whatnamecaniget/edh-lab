/** Word lists and small text helpers shared by the targeting parser. */

export const CARD_TYPES: Readonly<Record<string, string>> = {
  artifact: "Artifact",
  artifacts: "Artifact",
  battle: "Battle",
  battles: "Battle",
  creature: "Creature",
  creatures: "Creature",
  enchantment: "Enchantment",
  enchantments: "Enchantment",
  instant: "Instant",
  instants: "Instant",
  land: "Land",
  lands: "Land",
  planeswalker: "Planeswalker",
  planeswalkers: "Planeswalker",
  sorcery: "Sorcery",
  sorceries: "Sorcery",
  kindred: "Kindred",
  tribal: "Kindred",
};

export const SUPERTYPE_WORDS: Readonly<Record<string, string>> = {
  legendary: "Legendary",
  basic: "Basic",
  snow: "Snow",
  world: "World",
};

export const COLOUR_WORDS: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
};

export const NUMBER_WORDS: Readonly<Record<string, number>> = {
  zero: 0,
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

/** Keyword abilities a "with ..." / "without ..." filter may name (lower case). */
export const FILTER_KEYWORDS: ReadonlySet<string> = new Set([
  "flying",
  "reach",
  "trample",
  "deathtouch",
  "lifelink",
  "vigilance",
  "haste",
  "defender",
  "first strike",
  "double strike",
  "menace",
  "hexproof",
  "indestructible",
  "shroud",
  "flash",
  "infect",
  "horsemanship",
  "shadow",
  "fear",
  "intimidate",
  "flanking",
  "bushido",
  "ward",
  "changeling",
  "prowess",
  "toxic",
  "wither",
  "persist",
  "undying",
  "islandwalk",
  "swampwalk",
  "forestwalk",
  "mountainwalk",
  "plainswalk",
]);

/** Parses "two", "3" or "X"; undefined otherwise. */
export function numberWord(word: string): number | "X" | undefined {
  if (word === "x" || word === "X") return "X";
  if (/^\d+$/.test(word)) return Number(word);
  return NUMBER_WORDS[word.toLowerCase()];
}

/** Subtypes that end in "s" in the singular. */
const SINGULAR_ENDING_IN_S: ReadonlySet<string> = new Set([
  "Plains",
  "Cyclops",
  "Fungus",
  "Homunculus",
  "Octopus",
  "Pegasus",
  "Nautilus",
  "Locus",
  "Sphinx",
  "Lotus",
]);

/** "Elves" -> "Elf", "Goblins" -> "Goblin" (subtypes in plural noun phrases). */
export function singularSubtype(word: string): string {
  const irregular: Readonly<Record<string, string>> = {
    Elves: "Elf",
    Dwarves: "Dwarf",
    Wolves: "Wolf",
    Werewolves: "Werewolf",
    Mice: "Mouse",
    Sorceries: "Sorcery",
    Allies: "Ally",
    Fungi: "Fungus",
    Faeries: "Faerie",
    Zombies: "Zombie",
    Homunculi: "Homunculus",
  };
  if (irregular[word]) return irregular[word] as string;
  if (SINGULAR_ENDING_IN_S.has(word)) return word;
  if (/[^suip]s$/.test(word) && word.length > 3) return word.slice(0, -1);
  return word;
}

/** Tokenises rules text: words (with apostrophes and hyphens), mana symbols, P/T modifiers, punctuation. */
export function tokenize(text: string): string[] {
  return (
    text.match(/~|\{[^}]+\}|[+\-−]?[\dX]+\/[+\-−]?[\dX]+|[A-Za-z0-9][A-Za-z0-9'’\-/]*|[.,;:—•"()+]/g) ?? []
  );
}

/** Joins tokens back into readable text. */
export function joinTokens(tokens: readonly string[]): string {
  return tokens.join(" ").replace(/ ([.,;:])/g, "$1");
}

/** Escapes a string for use in a RegExp. */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
