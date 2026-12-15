/**
 * Power cards (T-149): cards worth money in almost any deck that can play them, whatever their popularity
 * on one commander's EDHREC page (an expensive card is played less because it is expensive, not because it
 * is weak). With a budget, the builder and the upgrader treat them as strong cards: they are offered even
 * when the page does not list them, an owned one is never cut for a more popular card, and their quality is
 * at least POWER_QUALITY. The Game Changers (`CompactCard.gc`) count too, but only when the commander's page
 * plays them (at least GC_MIN_INCLUSION %): many are narrow (Food Chain, Glacial Chasm, Coalition Victory).
 *
 * The list is short on purpose; every card on it is legal in Commander today, and a card that gets banned
 * drops out through the legality check, not by editing this list.
 */
import type { ColourString, CompactCard } from "../card.ts";
import { basicLandTypeColours, isLand, parseTypeLine } from "../card-helpers.ts";
import { BANNED_AS_COMPANION } from "../deck.ts";
import { type BracketEstimate, estimateBracket } from "../pod/bracket.ts";
import type { ComboInput } from "../rank/types.ts";
import { colourMask } from "../search/values.ts";
import { bracketCombos } from "./combos.ts";
import type { BuiltDeck } from "./types.ts";

export type PowerGroup = "fastMana" | "tutors" | "interaction" | "engines" | "protection";

export const POWER_CARDS: Readonly<Record<PowerGroup, readonly string[]>> = {
  // Fast mana that lasts and costs nothing but its mana: in almost every deck at any budget. The rest of the
  // fast mana (FAST_MANA) is no power card: in Forge it lost games (T-157), so it competes on its page alone.
  fastMana: ["Sol Ring", "Arcane Signet"],
  // Tutors: find the best card (a combo piece, a wipe, the protection) for little mana.
  // The narrow ones count only when the deck has enough to find (TUTOR_TARGETS); Gamble's random discard
  // keeps it off the list.
  tutors: [
    "Demonic Tutor",
    "Vampiric Tutor",
    "Imperial Seal",
    "Mystical Tutor",
    "Enlightened Tutor",
    "Worldly Tutor",
  ],
  // Interaction that costs no mana (or very little) and so never slows the deck down.
  interaction: [
    "Force of Will",
    "Force of Negation",
    "Fierce Guardianship",
    "Deflecting Swat",
    "Deadly Rollick",
    "Flawless Maneuver",
    "Mana Drain",
    "Cyclonic Rift",
  ],
  // Card and mana engines that pay for themselves many times over a game.
  engines: [
    "Rhystic Study",
    "Mystic Remora",
    "Smothering Tithe",
    "Esper Sentinel",
    "Sylvan Library",
    "Necropotence",
    "The One Ring",
  ],
  // Protection: saves the board from a wipe or a combo turn.
  protection: ["Teferi's Protection"],
};

/** A few words on what a card of each group does, for the reasons the UI shows. */
export const POWER_TEXT: Readonly<Record<PowerGroup, string>> = {
  fastMana: "Fast mana",
  tutors: "Tutor",
  interaction: "Cheap interaction",
  engines: "Card engine",
  protection: "Protects your board",
};

/**
 * Tutors that find only some card types are worth it only with enough of those in the deck (nonland
 * cards, the commander not counted): types as in the type line, and the fewest the deck must have.
 */
export const TUTOR_TARGETS: Readonly<Record<string, { types: readonly string[]; min: number }>> = {
  "Enlightened Tutor": { types: ["Artifact", "Enchantment"], min: 12 },
  "Mystical Tutor": { types: ["Instant", "Sorcery"], min: 15 },
  "Worldly Tutor": { types: ["Creature"], min: 20 },
};

/** The group of a card on the power list; undefined for any other card. */
export function powerGroup(card: CompactCard): PowerGroup | undefined {
  for (const [g, names] of Object.entries(POWER_CARDS) as [PowerGroup, readonly string[]][]) {
    if (names.includes(card.name)) return g;
  }
  return undefined;
}

/**
 * Fast mana that pays for its speed with a card (the moxen, Lotus Petal, the Spirit Guides), with life (Mana
 * Vault, Ancient Tomb) or with later turns (rocks that do not untap). T-157: in Forge, the 500 EUR decks of Edgar
 * Markov and Atraxa with eight of these cards in place of their weakest ramp won about 8 points less (both 95 %
 * intervals below zero), and the goldfish cannot play the moxen. So these cards are never power cards (not even as
 * Game Changers): no quality floor, no "Fast mana" reason, no protection from leaving. They compete like any other
 * card, on the commander's page and on what its expensive decks play (Krenko's play Ancient Tomb in 67 %), and in
 * power mode they never replace a mana source the goldfish plays (upgrade/swaps.ts). Mana Crypt and Jeweled Lotus
 * are banned; the legality check drops them.
 */
export const FAST_MANA: readonly string[] = [
  "Mana Vault",
  "Grim Monolith",
  "Basalt Monolith",
  "Ancient Tomb",
  "Chrome Mox",
  "Mox Diamond",
  "Mox Opal",
  "Mox Amber",
  "Lotus Petal",
  "Gemstone Caverns",
  "Lion's Eye Diamond",
  "Simian Spirit Guide",
  "Elvish Spirit Guide",
  "Mana Crypt",
  "Jeweled Lotus",
];

const FAST_MANA_NAMES: ReadonlySet<string> = new Set(FAST_MANA);

/** Fast mana that is bought only on its page (FAST_MANA): Mana Vault, Chrome Mox, Ancient Tomb, ... */
export const isFastMana = (card: CompactCard): boolean => FAST_MANA_NAMES.has(card.name);

/** The front face's type line (a double-faced card joins its faces with " // "). */
const frontTypeLine = (card: CompactCard): string => card.type.split(" // ")[0] ?? card.type;

/** A narrow tutor (TUTOR_TARGETS) has enough to find among `deckCards`; any other card: true. */
export function tutorHasTargets(card: CompactCard, deckCards: Iterable<CompactCard>): boolean {
  const t = TUTOR_TARGETS[card.name];
  if (!t) return true;
  let n = 0;
  for (const c of deckCards) {
    if (isLand(c)) continue;
    const types = parseTypeLine(frontTypeLine(c)).types;
    if (t.types.some((x) => types.includes(x))) n += 1;
  }
  return n >= t.min;
}

/**
 * Quality (as in inclusion / 100 + 0.3 · synergy) a power card is given at least: a staple in 60 % of decks,
 * above the median card of a typical built deck (about 0.3 to 0.5), so with the money it replaces the weaker
 * half, not the commander's best synergy cards.
 */
export const POWER_QUALITY = 0.5;
/** A Game Changer counts as a power card when the commander's page plays it in at least this many % of decks. */
export const GC_MIN_INCLUSION = 5;

const POWER_NAMES: ReadonlySet<string> = new Set(Object.values(POWER_CARDS).flat());

/**
 * On the power list, or a Game Changer the commander's page plays (`inclusion` in %, undefined: not listed).
 * Fast mana (FAST_MANA) never is, Game Changer or not (T-157, T-152).
 */
export function isPowerCard(card: CompactCard, inclusion: number | undefined): boolean {
  if (isFastMana(card)) return false;
  return POWER_NAMES.has(card.name) || (card.gc === true && (inclusion ?? 0) >= GC_MIN_INCLUSION);
}

/** Legal in a Commander deck; Lutri-style "banned as a companion" cards are legal in the deck. */
export const isDeckLegal = (card: CompactCard): boolean =>
  card.leg.commander === "legal" || (card.leg.commander === "banned" && BANNED_AS_COMPANION.has(card.name));

/** CR 903.5c and 903.5d: colour identity and basic land types inside the commanders' identity. */
export function fitsIdentity(card: CompactCard, identity: ColourString): boolean {
  const mask = colourMask(identity);
  return (colourMask(card.ci) & ~mask) === 0 && (colourMask(basicLandTypeColours(card)) & ~mask) === 0;
}

/** The power-list cards in `pool` a deck of this colour identity can play (CR 903.4, 903.5c), by name. */
export function powerCardsFor(pool: Iterable<CompactCard>, identity: ColourString): CompactCard[] {
  const out: CompactCard[] = [];
  for (const c of pool)
    if (POWER_NAMES.has(c.name) && isDeckLegal(c) && fitsIdentity(c, identity)) out.push(c);
  return out.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/**
 * Bracket and power estimate of a built deck (commanders included), counting the two-card combos (bracketCombos) that are
 * complete in it when `combos` is given.
 */
export function deckBracket(deck: BuiltDeck, combos?: readonly ComboInput[]): BracketEstimate {
  const entries = [
    ...deck.commanders.map((card) => ({ card, qty: 1 })),
    ...deck.picks.map((p) => ({ card: p.card, qty: p.qty })),
  ];
  const oids = new Set(entries.map((e) => e.card.oid));
  return estimateBracket(
    combos
      ? {
          entries,
          comboCount: bracketCombos(
            oids,
            deck.colourIdentity,
            combos,
            new Set(deck.commanders.map((c) => c.oid)),
          ).length,
        }
      : { entries },
  );
}
