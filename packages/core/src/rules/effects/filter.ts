/**
 * Object descriptions → Filter. "nonland permanent an opponent controls", "creature card from your
 * graveyard", "artifact or enchantment", "Elves you control". Any word the parser does not know makes the whole
 * description fail (null), so a caller falls back to Manual instead of guessing.
 */

import {
  ARTIFACT_TYPES,
  CREATURE_TYPES,
  ENCHANTMENT_TYPES,
  LAND_TYPES,
  PLANESWALKER_TYPES,
  SPELL_TYPES,
} from "./subtypes.ts";
import { COLOUR_WORDS, GRANTABLE_KEYWORDS } from "./text.ts";
import type { CardType, Compare, Filter, Zone } from "./types.ts";

const TYPE_WORDS: Readonly<Record<string, CardType>> = {
  artifact: "Artifact",
  artifacts: "Artifact",
  creature: "Creature",
  creatures: "Creature",
  enchantment: "Enchantment",
  enchantments: "Enchantment",
  land: "Land",
  lands: "Land",
  planeswalker: "Planeswalker",
  planeswalkers: "Planeswalker",
  instant: "Instant",
  instants: "Instant",
  sorcery: "Sorcery",
  sorceries: "Sorcery",
  battle: "Battle",
  battles: "Battle",
  kindred: "Kindred",
  tribal: "Kindred",
};

const SUPERTYPE_WORDS: Readonly<Record<string, string>> = {
  legendary: "Legendary",
  basic: "Basic",
  snow: "Snow",
  world: "World",
};

const ALL_SUBTYPES: ReadonlySet<string> = new Set([
  ...ARTIFACT_TYPES,
  ...CREATURE_TYPES,
  ...ENCHANTMENT_TYPES,
  ...LAND_TYPES,
  ...PLANESWALKER_TYPES,
  ...SPELL_TYPES,
]);

const IRREGULAR_PLURALS: Readonly<Record<string, string>> = {
  Elves: "Elf",
  Dwarves: "Dwarf",
  Wolves: "Wolf",
  Werewolves: "Werewolf",
  Mice: "Mouse",
  Oxen: "Ox",
  Fungi: "Fungus",
  Homunculi: "Homunculus",
  Allies: "Ally",
  Harpies: "Harpy",
  Sorceries: "Sorcery",
  Fractals: "Fractal",
};

/** A capitalised subtype word, singular or plural, to its canonical subtype; undefined if not a subtype. */
export function subtypeOf(word: string): string | undefined {
  if (!/^[A-Z]/.test(word)) return undefined;
  if (ALL_SUBTYPES.has(word)) return word;
  const irregular = IRREGULAR_PLURALS[word];
  if (irregular !== undefined && ALL_SUBTYPES.has(irregular)) return irregular;
  for (const cut of [1, 2]) {
    const stem = word.slice(0, -cut);
    if ((cut === 1 && word.endsWith("s")) || (cut === 2 && word.endsWith("es"))) {
      if (ALL_SUBTYPES.has(stem)) return stem;
    }
  }
  if (word.endsWith("ies") && ALL_SUBTYPES.has(`${word.slice(0, -3)}y`)) return `${word.slice(0, -3)}y`;
  return undefined;
}

interface Draft {
  zone?: Zone;
  types: CardType[];
  anyTypes: CardType[];
  notTypes: CardType[];
  subtypes: string[];
  notSubtypes: string[];
  supertypes: string[];
  notSupertypes: string[];
  colours: string;
  notColours: string;
  colourless?: boolean;
  multicoloured?: boolean;
  controller?: "you" | "opponent" | "notYou";
  owner?: "you" | "opponent" | "any";
  other?: boolean;
  token?: boolean;
  tapped?: boolean;
  combat?: "attacking" | "blocking" | "attackingOrBlocking";
  commander?: boolean;
  mv?: Compare;
  power?: Compare;
  toughness?: Compare;
  withKeyword?: string;
  withoutKeyword?: string;
  withCounter?: string;
  chosenType?: boolean;
  chosenColour?: boolean;
  historic?: boolean;
  hasNoun: boolean;
}

function compare(n: string, dir: string | undefined): Compare {
  const value = n === "X" ? "X" : Number(n);
  if (dir === "less") return { op: "<=", value };
  if (dir === "greater" || dir === "more") return { op: ">=", value };
  return { op: "==", value };
}

/** Strips one trailing qualifier from the description into the draft; returns the shorter text or null. */
function stripSuffix(text: string, d: Draft): string | null {
  let m: RegExpExecArray | null;
  m = /^(.+?) (?:that )?you control$/.exec(text);
  if (m) {
    d.controller = "you";
    return m[1] as string;
  }
  m = /^(.+?) you own$/.exec(text);
  if (m) {
    d.owner = "you";
    return m[1] as string;
  }
  m = /^(.+?) (?:that )?you don't control$/.exec(text);
  if (m) {
    d.controller = "notYou";
    return m[1] as string;
  }
  m = /^(.+?) (?:an opponent controls|your opponents control|opponents control)$/.exec(text);
  if (m) {
    d.controller = "opponent";
    return m[1] as string;
  }
  m = /^(.+?) with (mana value|power|toughness) (\d+|X)(?: or (less|greater|more))?$/.exec(text);
  if (m) {
    const c = compare(m[3] as string, m[4]);
    if (m[2] === "mana value") d.mv = c;
    else if (m[2] === "power") d.power = c;
    else d.toughness = c;
    return m[1] as string;
  }
  m = /^(.+?) with (?:an?|one or more) ([+-]1\/[+-]1|[a-z]+) counters? on (?:it|them)$/.exec(text);
  if (m) {
    d.withCounter = m[2] as string;
    return m[1] as string;
  }
  m = /^(.+?) without ([a-z ]+)$/.exec(text);
  if (m && GRANTABLE_KEYWORDS.has(m[2] as string)) {
    d.withoutKeyword = m[2] as string;
    return m[1] as string;
  }
  m = /^(.+?) with ([a-z ]+)$/.exec(text);
  if (m && GRANTABLE_KEYWORDS.has(m[2] as string)) {
    d.withKeyword = m[2] as string;
    return m[1] as string;
  }
  m =
    /^(.+?) (?:from|in) (your|a|an opponent's|target player's|that player's|their owner's|its owner's|their owners'|each opponent's|all) (graveyard|graveyards|hand|library)$/.exec(
      text,
    );
  if (m) {
    const zone = m[3] === "graveyards" ? "graveyard" : (m[3] as Zone);
    d.zone = zone;
    const who = m[2] as string;
    if (who === "your") d.owner = "you";
    else if (who === "an opponent's" || who === "each opponent's") d.owner = "opponent";
    else if (
      who === "a" ||
      who === "all" ||
      who === "their owner's" ||
      who === "its owner's" ||
      who === "their owners'"
    )
      d.owner = "any";
    else return null;
    return m[1] as string;
  }
  m = /^(.+?) of the chosen (type|creature type|color)$/.exec(text);
  if (m) {
    if (m[2] === "color") d.chosenColour = true;
    else d.chosenType = true;
    return m[1] as string;
  }
  m = /^(.+?) on the battlefield$/.exec(text);
  if (m) {
    d.zone = "battlefield";
    return m[1] as string;
  }
  m = /^(.+?) other than ~$/.exec(text);
  if (m) {
    d.other = true;
    return m[1] as string;
  }
  return null;
}

type WordClass = "type" | "subtype" | "colour" | "combat" | "other";

function classOf(word: string): WordClass {
  if (TYPE_WORDS[word] !== undefined) return "type";
  if (subtypeOf(word) !== undefined) return "subtype";
  if (COLOUR_WORDS[word] !== undefined) return "colour";
  if (word === "attacking" || word === "blocking") return "combat";
  return "other";
}

/** Applies one descriptor word to the draft. Returns false for an unknown word. */
function applyWord(word: string, d: Draft, isLast: boolean): boolean {
  const type = TYPE_WORDS[word];
  if (type !== undefined) {
    d.types.push(type);
    if (isLast) d.hasNoun = true;
    return true;
  }
  const nonType = /^non-?(\w+)$/.exec(word);
  if (nonType) {
    const inner = nonType[1] as string;
    const t = TYPE_WORDS[inner];
    const c = COLOUR_WORDS[inner];
    const s = SUPERTYPE_WORDS[inner];
    const sub = subtypeOf(inner.charAt(0).toUpperCase() + inner.slice(1));
    if (t !== undefined) d.notTypes.push(t);
    else if (c !== undefined) d.notColours += c;
    else if (s !== undefined) d.notSupertypes.push(s);
    else if (inner === "token") d.token = false;
    else if (sub !== undefined && /^non-?[A-Z]/.test(word)) d.notSubtypes.push(sub);
    else return false;
    return true;
  }
  const sup = SUPERTYPE_WORDS[word];
  if (sup !== undefined) {
    d.supertypes.push(sup);
    return true;
  }
  const col = COLOUR_WORDS[word];
  if (col !== undefined) {
    d.colours += col;
    return true;
  }
  const sub = subtypeOf(word);
  if (sub !== undefined) {
    d.subtypes.push(sub);
    if (isLast) d.hasNoun = true;
    return true;
  }
  switch (word) {
    case "another":
    case "other":
      d.other = true;
      return true;
    case "tapped":
      d.tapped = true;
      return true;
    case "untapped":
      d.tapped = false;
      return true;
    case "attacking":
      d.combat = "attacking";
      return true;
    case "blocking":
      d.combat = "blocking";
      return true;
    case "colorless":
      d.colourless = true;
      return true;
    case "historic":
      d.historic = true;
      return true;
    case "multicolored":
      d.multicoloured = true;
      return true;
    case "token":
    case "tokens":
      d.token = true;
      if (isLast) d.hasNoun = true;
      return true;
    case "nontoken":
      d.token = false;
      return true;
    case "permanent":
    case "permanents":
      if (isLast) {
        d.zone = d.zone ?? "battlefield";
        d.hasNoun = true;
        return true;
      }
      // "permanent card": a card with a permanent type (CR 110.4)
      d.anyTypes.push("Artifact", "Battle", "Creature", "Enchantment", "Land", "Planeswalker");
      return true;
    case "spell":
    case "spells":
      d.zone = "stack";
      if (isLast) d.hasNoun = true;
      return isLast;
    case "card":
    case "cards":
      if (isLast) d.hasNoun = true;
      return isLast;
    case "commander":
      // "your commander", or "commander creatures" (creatures that are commanders)
      d.commander = true;
      if (isLast) d.hasNoun = true;
      return true;
    default:
      return false;
  }
}

/**
 * Parses an object description. "defaultZone" applies when the text names no zone: battlefield for
 * "target creature", library for "search your library for a … card". Returns null on any unknown word.
 */
export function parseFilter(desc: string, defaultZone: Zone = "battlefield"): Filter | null {
  const text = desc.trim();
  if (text.length === 0) return null;
  const d: Draft = {
    types: [],
    anyTypes: [],
    notTypes: [],
    subtypes: [],
    notSubtypes: [],
    supertypes: [],
    notSupertypes: [],
    colours: "",
    notColours: "",
    hasNoun: false,
  };
  let head = text;
  for (let i = 0; i < 6; i++) {
    const next = stripSuffix(head, d);
    if (next === null) break;
    head = next;
  }
  head = head.replace(/ and\/or /g, " or ");
  // "artifacts and enchantments" (plural nouns) means objects of either kind
  if (!/ or /.test(head) && /^[\w-]+s(?:, [\w-]+s)*,? and [\w-]+s$/.test(head))
    head = head.replace(/,? and /, ", or ");
  // "instant and sorcery cards": cards of either type
  const pair = /^(\w+) and (\w+) (cards|spells|permanents)$/.exec(head);
  if (!/ or /.test(head) && pair && TYPE_WORDS[pair[1] as string] && TYPE_WORDS[pair[2] as string])
    head = head.replace(" and ", " or ");
  if (/ or /.test(head)) {
    const parts = head.split(/, or |, | or /).map((p) => p.trim());
    const last = (parts.pop() as string).split(" ");
    const firstWords = (parts[0] ?? "").split(" ");
    const pre = firstWords.slice(0, -1);
    if (parts.length > 0) parts[0] = firstWords[firstWords.length - 1] as string;
    if (parts.some((p) => p.includes(" "))) return null;
    for (const w of pre) if (!applyWord(w, d, false)) return null;
    const alts = [...parts, last[0] as string];
    const rest = last.slice(1);
    const cls = classOf(alts[0] as string);
    if (cls === "other" || alts.some((a) => classOf(a) !== cls)) return null;
    if (cls === "type") {
      for (const a of alts) d.anyTypes.push(TYPE_WORDS[a] as CardType);
      if (rest.length === 0) d.hasNoun = true;
    } else if (cls === "subtype") {
      for (const a of alts) d.subtypes.push(subtypeOf(a) as string);
      if (rest.length === 0) d.hasNoun = true;
    } else if (cls === "colour") {
      for (const a of alts) d.colours += COLOUR_WORDS[a] as string;
    } else {
      if (alts.length !== 2 || !alts.includes("attacking") || !alts.includes("blocking")) return null;
      d.combat = "attackingOrBlocking";
    }
    for (let i = 0; i < rest.length; i++)
      if (!applyWord(rest[i] as string, d, i === rest.length - 1)) return null;
  } else {
    const words = head.replace(/,/g, "").split(" ");
    for (let i = 0; i < words.length; i++)
      if (!applyWord(words[i] as string, d, i === words.length - 1)) return null;
  }
  if (!d.hasNoun) return null;
  return toFilter(d, text, defaultZone);
}

function toFilter(d: Draft, text: string, defaultZone: Zone): Filter {
  const out: { -readonly [K in keyof Filter]: Filter[K] } = { zone: d.zone ?? defaultZone, text };
  if (d.types.length > 0) out.types = d.types;
  if (d.anyTypes.length > 0) out.anyTypes = d.anyTypes;
  if (d.notTypes.length > 0) out.notTypes = d.notTypes;
  if (d.subtypes.length > 0) out.subtypes = d.subtypes;
  if (d.notSubtypes.length > 0) out.notSubtypes = d.notSubtypes;
  if (d.supertypes.length > 0) out.supertypes = d.supertypes;
  if (d.notSupertypes.length > 0) out.notSupertypes = d.notSupertypes;
  if (d.colours.length > 0) out.colours = d.colours;
  if (d.notColours.length > 0) out.notColours = d.notColours;
  if (d.colourless !== undefined) out.colourless = d.colourless;
  if (d.multicoloured !== undefined) out.multicoloured = d.multicoloured;
  if (d.controller !== undefined) out.controller = d.controller;
  if (d.owner !== undefined) out.owner = d.owner;
  if (d.other !== undefined) out.other = d.other;
  if (d.token !== undefined) out.token = d.token;
  if (d.tapped !== undefined) out.tapped = d.tapped;
  if (d.combat !== undefined) out.combat = d.combat;
  if (d.commander !== undefined) out.commander = d.commander;
  if (d.mv !== undefined) out.mv = d.mv;
  if (d.power !== undefined) out.power = d.power;
  if (d.toughness !== undefined) out.toughness = d.toughness;
  if (d.withKeyword !== undefined) out.withKeyword = d.withKeyword;
  if (d.withoutKeyword !== undefined) out.withoutKeyword = d.withoutKeyword;
  if (d.withCounter !== undefined) out.withCounter = d.withCounter;
  if (d.chosenType !== undefined) out.chosenType = d.chosenType;
  if (d.chosenColour !== undefined) out.chosenColour = d.chosenColour;
  if (d.historic !== undefined) out.historic = d.historic;
  return out;
}
