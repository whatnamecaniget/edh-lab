/**
 * Reads a card's own combat abilities from its oracle text: combat keywords, protection, landwalk and the
 * common "can't block" / "can't be blocked" / "attacks each combat if able" lines. Conditional or
 * unusual combat text is returned in `manual` so the table can offer "resolve manually" for it.
 * Abilities a card grants to other creatures ("Creatures you control have flying") are not its own.
 */
import type { CompactCard } from "../../card.ts";
import { cardFaces, stripReminderText } from "../../card-helpers.ts";
import { normaliseColours } from "../../colour.ts";
import {
  COMBAT_KEYWORDS,
  type CombatCreature,
  type CombatKeyword,
  type CombatObjectId,
  type CombatPlayerId,
  type ProtectionQuality,
} from "./types.ts";

export interface CombatProfile {
  readonly keywords: readonly CombatKeyword[];
  readonly protection: readonly ProtectionQuality[];
  readonly landwalk: readonly string[];
  readonly cantAttack: boolean;
  readonly cantBlock: boolean;
  readonly mustAttack: boolean;
  readonly mustBlock: boolean;
  readonly attacksAlone: boolean;
  readonly cantBeBlocked: boolean;
  readonly lure: boolean;
  readonly minBlockers?: number;
  readonly maxBlockers?: number;
  readonly cantBeBlockedByPowerAtMost?: number;
  readonly cantBeBlockedByTypes: readonly string[];
  readonly blockAdditional?: number | "any";
  /** Combat rules text this parser did not understand: resolve these by hand. */
  readonly manual: readonly string[];
}

const COLOUR_WORDS: Record<string, "W" | "U" | "B" | "R" | "G"> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
};
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
const LANDWALK = /^(plains|island|swamp|mountain|forest|desert)walk$/;
const IRREGULAR_PLURALS: Record<string, string> = {
  elves: "Elf",
  dwarves: "Dwarf",
  wolves: "Wolf",
  werewolves: "Werewolf",
};

function singular(word: string): string {
  const w = word.toLowerCase();
  const irregular = IRREGULAR_PLURALS[w];
  if (irregular) return irregular;
  const base = w.endsWith("s") ? w.slice(0, -1) : w;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

function parseProtection(rest: string): ProtectionQuality[] | null {
  const out: ProtectionQuality[] = [];
  for (const raw of rest.split(/,? and from |, from /)) {
    const q = raw.trim().toLowerCase();
    const colour = COLOUR_WORDS[q];
    if (colour) out.push({ kind: "colour", colour });
    else if (q === "everything") out.push({ kind: "everything" });
    else if (q === "multicolored") out.push({ kind: "multicolored" });
    else if (q === "monocolored") out.push({ kind: "monocolored" });
    else if (q === "all colors" || q === "each color")
      for (const c of Object.values(COLOUR_WORDS)) out.push({ kind: "colour", colour: c });
    else if (/^[a-z]+s$/.test(q) && !q.includes(" ")) out.push({ kind: "type", type: singular(q) });
    else return null;
  }
  return out;
}

/**
 * Parses a keyword line ("Flying, first strike, protection from red"). Null if the line doesn't start with a
 * keyword. Parts it can't read (exotic protection, "trample over planeswalkers") come back in `unknown`.
 */
function parseKeywordLine(line: string): {
  keywords: CombatKeyword[];
  protection: ProtectionQuality[];
  landwalk: string[];
  unknown: string[];
} | null {
  // "protection from black, from blue" keeps its "from" parts together.
  const parts: string[] = [];
  for (const raw of line.replace(/\.$/, "").split(/[,;] /)) {
    const p = raw.trim().toLowerCase();
    const last = parts.length - 1;
    if (p.startsWith("from ") && last >= 0) parts[last] = `${parts[last]}, ${p}`;
    else if (p.startsWith("and from ") && last >= 0) parts[last] = `${parts[last]} ${p}`;
    else parts.push(p);
  }
  const keywords: CombatKeyword[] = [];
  const protection: ProtectionQuality[] = [];
  const landwalk: string[] = [];
  const unknown: string[] = [];
  for (const [i, p] of parts.entries()) {
    let known = true;
    if ((COMBAT_KEYWORDS as readonly string[]).includes(p)) keywords.push(p as CombatKeyword);
    else if (p.startsWith("protection from ")) {
      const q = parseProtection(p.slice("protection from ".length));
      if (q) protection.push(...q);
      else unknown.push(p);
    } else if (LANDWALK.test(p)) {
      const m = LANDWALK.exec(p);
      if (m?.[1]) landwalk.push(m[1].charAt(0).toUpperCase() + m[1].slice(1));
    } else if (COMBAT_KEYWORDS.some((k) => p.startsWith(`${k} `)) || p.endsWith("landwalk")) unknown.push(p);
    else if (/^(hexproof|shroud|ward) from /.test(p)) {
      // not combat
    } else if (!(/^[a-z]+( [a-z]+)?( ?\{[^}]+\}|\s\d+)*$/.test(p) && p.split(" ").length <= 3)) known = false;
    if (!known) {
      if (i === 0) return null;
      unknown.push(p);
    }
  }
  return { keywords, protection, landwalk, unknown };
}

interface SelfFlags {
  cantAttack: boolean;
  cantBlock: boolean;
  mustAttack: boolean;
  mustBlock: boolean;
  attacksAlone: boolean;
  cantBeBlocked: boolean;
  lure: boolean;
  minBlockers?: number;
  maxBlockers?: number;
  cantBeBlockedByPowerAtMost?: number;
  blockAdditional?: number | "any";
}

type SelfRule = readonly [RegExp, (m: RegExpExecArray, out: SelfFlags, types: string[]) => void];

/** Lines about the card itself, after its name: "can't block.", "attacks each combat if able." ... */
const SELF_RULES: readonly SelfRule[] = [
  [/^can't block\.$/, (_, o) => (o.cantBlock = true)],
  [/^can't attack\.$/, (_, o) => (o.cantAttack = true)],
  [
    /^can't attack or block\.$/,
    (_, o) => {
      o.cantAttack = true;
      o.cantBlock = true;
    },
  ],
  [/^can't be blocked\.$/, (_, o) => (o.cantBeBlocked = true)],
  [/^attacks each combat if able\.$/, (_, o) => (o.mustAttack = true)],
  [/^blocks each combat if able\.$/, (_, o) => (o.mustBlock = true)],
  [
    /^attacks or blocks each combat if able\.$/,
    (_, o) => {
      o.mustAttack = true;
      o.mustBlock = true;
    },
  ],
  [/^can only attack alone\.$/, (_, o) => (o.attacksAlone = true)],
  [
    /^can't be blocked except by (two|three|four|\d+) or more creatures\.$/,
    (m, o) => (o.minBlockers = NUMBER_WORDS[m[1] ?? ""] ?? Number(m[1])),
  ],
  [/^can't be blocked by more than one creature\.$/, (_, o) => (o.maxBlockers = 1)],
  [
    /^can't be blocked by creatures with power (\d+) or less\.$/,
    (m, o) => (o.cantBeBlockedByPowerAtMost = Number(m[1])),
  ],
  [/^can't be blocked by ([a-z]+)\.$/, (m, _, t) => t.push(singular(m[1] ?? ""))],
  [
    /^can't be blocked by ([a-z]+) or ([a-z]+)\.$/,
    (m, _, t) => t.push(singular(m[1] ?? ""), singular(m[2] ?? "")),
  ],
  [/^can block an additional creature each combat\.$/, (_, o) => (o.blockAdditional = 1)],
  [
    /^can block an additional (two|three|four|five|six|seven) creatures each combat\.$/,
    (m, o) => (o.blockAdditional = NUMBER_WORDS[m[1] ?? ""] ?? 1),
  ],
  [/^can block any number of creatures( each combat)?\.$/, (_, o) => (o.blockAdditional = "any")],
];

function applySelfRule(rest: string, out: SelfFlags, types: string[]): boolean {
  for (const [re, apply] of SELF_RULES) {
    const m = re.exec(rest);
    if (m) {
      apply(m, out, types);
      return true;
    }
  }
  return false;
}

const COMBAT_WORDS = /\b(attack|attacks|block|blocks|blocked|blocking)\b/i;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Combat profile from rules text. `name` is the card's name (self-references). */
export function combatProfileFromText(text: string, name: string): CombatProfile {
  const keywords = new Set<CombatKeyword>();
  const protection: ProtectionQuality[] = [];
  const landwalk: string[] = [];
  const manual: string[] = [];
  const out: SelfFlags = {
    cantAttack: false,
    cantBlock: false,
    mustAttack: false,
    mustBlock: false,
    attacksAlone: false,
    cantBeBlocked: false,
    lure: false,
  };
  const types: string[] = [];
  const short = name.split(",")[0]?.trim() ?? name;
  const selfNames = [...new Set([name, short, short.split(" ")[0] ?? short])].map(escapeRe).join("|");
  const self = new RegExp(`^(?:this creature|this vehicle|~|${selfNames}) `, "i");

  for (const rawLine of stripReminderText(text).split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const kw = parseKeywordLine(line);
    if (kw) {
      for (const k of kw.keywords) keywords.add(k);
      protection.push(...kw.protection);
      landwalk.push(...kw.landwalk);
      if (kw.unknown.length > 0) manual.push(line);
      continue;
    }
    if (!self.test(line)) {
      const lure = /^all creatures able to block (.+) do so\.$/i.exec(line);
      if (lure?.[1] && self.test(`${lure[1]} `)) {
        out.lure = true;
        continue;
      }
      const trigger = /^(whenever|when|at) /i.test(line);
      const restriction = COMBAT_WORDS.test(line) && /\b(can't|can|must|able|each combat)\b/i.test(line);
      // Static combat-damage rules ("combat damage ... can't be prevented", "assigns combat damage equal to its toughness").
      const damageRule = /combat damage/i.test(line) && !/\bdeals combat damage\b/i.test(line);
      if (!trigger && (restriction || damageRule)) manual.push(line);
      continue;
    }
    const rest = line.replace(self, "").trim().toLowerCase();
    if (!applySelfRule(rest, out, types)) {
      const grantsKeyword = /^(has|gains?|gets) /.test(rest) && COMBAT_KEYWORDS.some((k) => rest.includes(k));
      const restriction = COMBAT_WORDS.test(rest) && /\b(can't|can|must|able)\b/.test(rest);
      if (grantsKeyword || (restriction && !/^(attacks|blocks|deals combat damage)\b/.test(rest)))
        manual.push(line);
    }
  }
  return {
    keywords: COMBAT_KEYWORDS.filter((k) => keywords.has(k)),
    protection,
    landwalk,
    ...out,
    cantBeBlockedByTypes: types,
    manual,
  };
}

/** Combat profile of a card's front face (or the given face). */
export function combatProfileFromCard(card: CompactCard, faceIndex = 0): CombatProfile {
  const face = cardFaces(card)[faceIndex] ?? cardFaces(card)[0];
  return combatProfileFromText(face?.text ?? card.text, face?.name ?? card.name);
}

function toNumber(s: string | undefined): number {
  const n = Number.parseInt(s ?? "0", 10);
  return Number.isFinite(n) ? n : 0;
}

/**
 * A CombatCreature for a card on the battlefield, from its printed characteristics and own abilities.
 * Pass `overrides` for the current game state (tapped, damage, counters, pumped power...).
 * Printed "*" power or toughness reads as 0: supply the real value in overrides.
 */
export function combatCreatureFromCard(
  card: CompactCard,
  id: CombatObjectId,
  controller: CombatPlayerId,
  overrides: Partial<CombatCreature> = {},
): CombatCreature {
  const face = cardFaces(card)[0];
  const typeLine = face?.type ?? card.type;
  const [left, right] = typeLine.split(" — ");
  const types = [
    ...(left ?? "").split(" ").filter((t) => t && t !== "Legendary" && t !== "Basic" && t !== "Snow"),
    ...(right ?? "").split(" ").filter(Boolean),
  ];
  const p = combatProfileFromCard(card);
  const base: CombatCreature = {
    id,
    name: face?.name ?? card.name,
    controller,
    power: toNumber(card.pow),
    toughness: toNumber(card.tou),
    colours: normaliseColours(face?.colors ?? card.colors),
    types,
    keywords: p.keywords,
    ...(p.protection.length > 0 ? { protection: p.protection } : {}),
    ...(p.landwalk.length > 0 ? { landwalk: p.landwalk } : {}),
    ...(p.cantAttack ? { cantAttack: true } : {}),
    ...(p.cantBlock ? { cantBlock: true } : {}),
    ...(p.mustAttack ? { mustAttack: true } : {}),
    ...(p.mustBlock ? { mustBlock: true } : {}),
    ...(p.attacksAlone ? { attacksAlone: true } : {}),
    ...(p.cantBeBlocked ? { cantBeBlocked: true } : {}),
    ...(p.lure ? { lure: true } : {}),
    ...(p.minBlockers !== undefined ? { minBlockers: p.minBlockers } : {}),
    ...(p.maxBlockers !== undefined ? { maxBlockers: p.maxBlockers } : {}),
    ...(p.cantBeBlockedByPowerAtMost !== undefined
      ? { cantBeBlockedByPowerAtMost: p.cantBeBlockedByPowerAtMost }
      : {}),
    ...(p.cantBeBlockedByTypes.length > 0 ? { cantBeBlockedByTypes: p.cantBeBlockedByTypes } : {}),
    ...(p.blockAdditional !== undefined ? { blockAdditional: p.blockAdditional } : {}),
  };
  return { ...base, ...overrides };
}
