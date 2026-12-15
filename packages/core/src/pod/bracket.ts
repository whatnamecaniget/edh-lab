/**
 * Bracket and power estimate for a Commander deck. A heuristic, not a ruling: the official Commander
 * Brackets are guidelines that players agree on at the table, and bracket 1 versus 2 is about intent.
 *
 * Source: Wizards of the Coast, "Commander Brackets Beta Update" (2026-12-14),
 * https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026
 * Mass land denial definition and examples: "Introducing Commander Brackets Beta" (2025-02-11),
 * https://magic.wizards.com/en/news/announcements/introducing-commander-brackets-beta
 * Checked 2026-12-15. See docs/bracket-model.md.
 *
 * Game Changers come from the `gc` flag on each card (Scryfall `game_changer`, set by the data pipeline).
 * Scryfall has no fast-mana category, so the Permanent Fast Mana Game Changers are a name list here.
 * Combos need Commander Spellbook data; callers pass `comboCount` (two-card combos) when they have it.
 */
import type { CompactCard } from "../card.ts";
import { isLand } from "../card-helpers.ts";
import type { DeckEntry } from "../deck.ts";

export type Bracket = 1 | 2 | 3 | 4 | 5;

/** Official bracket names (Wizards, 2026-12-14). cEDH is part of bracket 5, not all of it. */
export const BRACKET_NAMES: Record<Bracket, string> = {
  1: "Exhibition",
  2: "Battlecruiser",
  3: "Clash",
  4: "High-Power",
  5: "Unlimited",
};

/** What a bracket allows. `Infinity` means no limit. */
export interface BracketLimits {
  /** Game Changers in the deck. */
  gameChangers: number;
  /** Of those, Permanent Fast Mana Game Changers. */
  fastMana: number;
  /** Extra-turn cards. Brackets 1-3 say "no intent to take multiple extra turns"; Wizards' rule of thumb is one card. */
  extraTurnCards: number;
  /** Two-card combos. */
  twoCardCombos: boolean;
  massLandDenial: boolean;
}

/** Per-bracket limits (Wizards, 2026-12-14). Tutors have no limit of their own: the strong ones are Game Changers. */
export const BRACKET_LIMITS: Record<Bracket, BracketLimits> = {
  1: { gameChangers: 0, fastMana: 0, extraTurnCards: 1, twoCardCombos: false, massLandDenial: false },
  2: { gameChangers: 0, fastMana: 0, extraTurnCards: 1, twoCardCombos: false, massLandDenial: false },
  3: { gameChangers: 3, fastMana: 0, extraTurnCards: 1, twoCardCombos: false, massLandDenial: false },
  4: {
    gameChangers: 6,
    fastMana: 3,
    extraTurnCards: Number.POSITIVE_INFINITY,
    twoCardCombos: true,
    massLandDenial: false,
  },
  5: {
    gameChangers: Number.POSITIVE_INFINITY,
    fastMana: Number.POSITIVE_INFINITY,
    extraTurnCards: Number.POSITIVE_INFINITY,
    twoCardCombos: true,
    massLandDenial: true,
  },
};

/**
 * The 12 Permanent Fast Mana Game Changers (Wizards, 2026-12-14). Not in Scryfall's data, so listed by name.
 * A listed card counts as a Game Changer even when the card data has not caught up with the list yet.
 */
export const GAME_CHANGER_FAST_MANA: readonly string[] = [
  "Ancient Tomb",
  "Chrome Mox",
  "Gaea's Cradle",
  "Gemstone Caverns",
  "Grim Monolith",
  "Lion's Eye Diamond",
  "Mana Vault",
  "Mishra's Workshop",
  "Mox Amber",
  "Mox Diamond",
  "Mox Opal",
  "Serra's Sanctum",
];

/** Highest bucket of the mana curve; costs at or above it are counted together. */
export const CURVE_MAX = 7;

/**
 * Mass land denial cards by name (barred in brackets 1-4). Wizards' definition (2025-02-11): cards that
 * "regularly destroy, exile, and bounce other lands, keep lands tapped, or change what mana is produced by
 * four or more lands per player without replacing them"; its examples are Armageddon, Ruination, Sunder,
 * Winter Orb and Blood Moon. The rest of this list is ours, by that definition.
 */
export const MASS_LAND_DENIAL: readonly string[] = [
  "Armageddon",
  "Ravages of War",
  "Catastrophe",
  "Jokulhaups",
  "Obliterate",
  "Decree of Annihilation",
  "Devastation",
  "Ruination",
  "Apocalypse",
  "Impending Disaster",
  "Sunder",
  "Wake of Destruction",
  "Boil",
  "Boom // Bust",
  "Global Ruin",
  "Hokori, Dust Drinker",
  "Winter Orb",
  "Stasis",
  "Blood Moon",
  "Magus of the Moon",
];

export interface BracketInput {
  /** Every card in the deck, commanders included, with quantities. */
  entries: readonly DeckEntry[];
  /** Known two-card combos in the list (Commander Spellbook), when available. */
  comboCount?: number;
  /** The owner calls the deck theme-first (bracket 1 is about intent, so it cannot be read off the list). */
  themeFirst?: boolean;
}

export interface BracketEstimate {
  bracket: Bracket;
  name: string;
  /** 1 to 10, rough table strength. */
  power: number;
  gameChangers: number;
  gameChangerNames: string[];
  /** Permanent Fast Mana Game Changers (part of gameChangers). */
  fastMana: number;
  fastManaNames: string[];
  tutors: number;
  extraTurns: number;
  massLandDenial: number;
  /** Undefined when combo data was not available. */
  combos: number | undefined;
  /** Mean mana value of non-land cards. */
  avgMv: number;
  /** Non-land cards by mana value, 0 to CURVE_MAX (the last bucket is CURVE_MAX or more). */
  curve: number[];
  nonLands: number;
  /** Short plain reasons the bracket is not lower. */
  reasons: string[];
}

const LAND_WORDS =
  /\b(?:basic land|lands?|plains|islands?|swamps?|mountains?|forests?|wastes|snow-covered)\b/;
const SEARCH = /search your library for (?:a|an|one|two|up to \w+|x)\s+([^.;:]*?)\bcards?\b/g;

/** True for cards that fetch a non-land card from the library (CR 701.23, search). */
export function isTutor(card: CompactCard): boolean {
  if (isLand(card)) return false;
  const text = card.text.toLowerCase();
  for (const m of text.matchAll(SEARCH)) {
    if (!LAND_WORDS.test(m[1] ?? "")) return true;
  }
  return false;
}

/** True for cards that grant an extra turn (CR 500.7). */
export function isExtraTurn(card: CompactCard): boolean {
  return /\bextra turns?\b/i.test(card.text) && !/\bdoesn't\b|\bcan't\b/i.test(card.text);
}

const mldNames = new Set(MASS_LAND_DENIAL.map((n) => n.toLowerCase()));
const MLD_TEXT = /\b(?:destroy|exile|sacrifices?) all lands\b|\breturn all lands to their owners'? hands\b/i;

/** True for mass land denial: a listed card, or text that destroys, exiles, sacrifices or bounces all lands. */
export function isMassLandDenial(card: CompactCard): boolean {
  return mldNames.has(card.name.toLowerCase()) || MLD_TEXT.test(card.text);
}

const fastManaNames = new Set(GAME_CHANGER_FAST_MANA.map((n) => n.toLowerCase()));

/** True for a Permanent Fast Mana Game Changer. */
export function isGameChangerFastMana(card: CompactCard): boolean {
  return fastManaNames.has(card.name.toLowerCase());
}

const BRACKETS: readonly Bracket[] = [1, 2, 3, 4, 5];

/** Lowest bracket from `floor` up whose limit `ok` accepts. */
const lowestAllowed = (floor: Bracket, ok: (l: BracketLimits) => boolean): Bracket =>
  BRACKETS.find((b) => b >= floor && ok(BRACKET_LIMITS[b])) ?? 5;

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export function estimateBracket(input: BracketInput): BracketEstimate {
  const curve = new Array<number>(CURVE_MAX + 1).fill(0);
  let gc = 0;
  let fast = 0;
  let tutors = 0;
  let extra = 0;
  let mld = 0;
  let nonLands = 0;
  let mvSum = 0;
  const gcNames = new Set<string>();
  const fastNames = new Set<string>();

  for (const { card, qty } of input.entries) {
    const isFast = isGameChangerFastMana(card);
    if (card.gc || isFast) {
      gc += qty;
      gcNames.add(card.name);
    }
    if (isFast) {
      fast += qty;
      fastNames.add(card.name);
    }
    if (isTutor(card)) tutors += qty;
    if (isExtraTurn(card)) extra += qty;
    if (isMassLandDenial(card)) mld += qty;
    if (isLand(card)) continue;
    nonLands += qty;
    mvSum += card.mv * qty;
    const slot = clamp(Math.floor(card.mv), 0, CURVE_MAX);
    curve[slot] = (curve[slot] ?? 0) + qty;
  }
  const avgMv = nonLands === 0 ? 0 : mvSum / nonLands;
  const combos = input.comboCount;

  const floor: Bracket = input.themeFirst ? 1 : 2;
  const reasons: string[] = [];
  let bracket: Bracket = floor;
  const check = (ok: (l: BracketLimits) => boolean, why: string): void => {
    const b = lowestAllowed(floor, ok);
    if (b <= floor) return;
    reasons.push(why);
    if (b > bracket) bracket = b;
  };
  check((l) => gc <= l.gameChangers, plural(gc, "Game Changer", "Game Changers"));
  check((l) => fast <= l.fastMana, plural(fast, "fast mana Game Changer", "fast mana Game Changers"));
  check((l) => mld === 0 || l.massLandDenial, "Mass land denial");
  check((l) => extra <= l.extraTurnCards, plural(extra, "extra-turn card", "extra-turn cards"));
  const twoCard = combos ?? 0;
  check((l) => twoCard === 0 || l.twoCardCombos, plural(twoCard, "two-card combo", "two-card combos"));

  const raw =
    2 + gc * 0.9 + tutors * 0.35 + extra * 0.5 + mld * 1.5 + (combos ?? 0) - Math.max(0, avgMv - 3) * 0.8;
  const power = clamp(Math.round(raw), 1, 10);

  return {
    bracket,
    name: BRACKET_NAMES[bracket],
    power,
    gameChangers: gc,
    gameChangerNames: [...gcNames].sort(),
    fastMana: fast,
    fastManaNames: [...fastNames].sort(),
    tutors,
    extraTurns: extra,
    massLandDenial: mld,
    combos,
    avgMv: Math.round(avgMv * 100) / 100,
    curve,
    nonLands,
    reasons,
  };
}
