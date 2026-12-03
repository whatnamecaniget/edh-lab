/**
 * Bracket and power estimate for a Commander deck. A heuristic, not a ruling: the official Commander
 * Brackets (Game Changers list, no mass land denial, no chained extra turns, limits on early combos)
 * are guidelines that players agree on at the table.
 *
 * Game Changers come from the `gc` flag on each card (set by the data pipeline), so there is no list to
 * maintain here. Combos need Commander Spellbook data, which the web app does not load yet; callers pass
 * `comboCount` when they have it.
 */
import type { CompactCard } from "../card.ts";
import { isLand } from "../card-helpers.ts";
import type { DeckEntry } from "../deck.ts";

export type Bracket = 1 | 2 | 3 | 4 | 5;

export const BRACKET_NAMES: Record<Bracket, string> = {
  1: "Exhibition",
  2: "Core",
  3: "Upgraded",
  4: "Optimized",
  5: "cEDH",
};

/** Highest bucket of the mana curve; costs at or above it are counted together. */
export const CURVE_MAX = 7;

/** Mass land denial cards by name (the official brackets forbid them below bracket 4). */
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
];

export interface BracketInput {
  /** Every card in the deck, commanders included, with quantities. */
  entries: readonly DeckEntry[];
  /** Known combos in the list (Commander Spellbook), when available. */
  comboCount?: number;
}

export interface BracketEstimate {
  bracket: Bracket;
  name: string;
  /** 1 to 10, rough table strength. */
  power: number;
  gameChangers: number;
  gameChangerNames: string[];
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

/** True for mass land denial: a listed card, or text that destroys all lands. */
export function isMassLandDenial(card: CompactCard): boolean {
  return mldNames.has(card.name.toLowerCase()) || /\b(?:destroy|exile) all lands\b/i.test(card.text);
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export function estimateBracket(input: BracketInput): BracketEstimate {
  const curve = new Array<number>(CURVE_MAX + 1).fill(0);
  let gc = 0;
  let tutors = 0;
  let extra = 0;
  let mld = 0;
  let nonLands = 0;
  let mvSum = 0;
  const gcNames = new Set<string>();

  for (const { card, qty } of input.entries) {
    if (card.gc) {
      gc += qty;
      gcNames.add(card.name);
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

  const reasons: string[] = [];
  let bracket: Bracket = 2;
  const atLeast = (b: Bracket, why: string): void => {
    reasons.push(why);
    if (b > bracket) bracket = b;
  };
  if (gc > 3) atLeast(4, `${gc} Game Changers`);
  else if (gc >= 1) atLeast(3, `${gc} Game ${gc === 1 ? "Changer" : "Changers"}`);
  if (mld > 0) atLeast(4, "Mass land denial");
  if (extra >= 3) atLeast(4, `${extra} extra-turn cards`);
  else if (extra > 0) atLeast(3, `${extra} extra-turn ${extra === 1 ? "card" : "cards"}`);
  if (tutors >= 6) atLeast(4, `${tutors} tutors`);
  else if (tutors >= 3) atLeast(3, `${tutors} tutors`);
  if (combos !== undefined && combos >= 3) atLeast(4, `${combos} known combos`);
  else if (combos !== undefined && combos > 0)
    atLeast(3, `${combos} known ${combos === 1 ? "combo" : "combos"}`);

  const raw =
    2 + gc * 0.9 + tutors * 0.35 + extra * 0.5 + mld * 1.5 + (combos ?? 0) - Math.max(0, avgMv - 3) * 0.8;
  const power = clamp(Math.round(raw), 1, 10);

  return {
    bracket,
    name: BRACKET_NAMES[bracket],
    power,
    gameChangers: gc,
    gameChangerNames: [...gcNames].sort(),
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
