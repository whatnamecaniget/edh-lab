/**
 * What a card does for your mana (T-149), read from the goldfish's own card profile (sim/profile.ts), so the
 * builder and the goldfish agree. Tagger's `ramp` tag also covers cards that make no lasting mana for you:
 * sacrifice outlets (Phyrexian Altar), Treasure makers (Smothering Tithe), counterspells that give mana
 * (Mana Drain), rituals and removal that gives the opponent a land (Path to Exile).
 * - lasting: a rock or a dork that taps for mana every turn, land ramp, extra land drops;
 * - burst: mana once (rituals, Lotus Petal, Mana Vault and Grim Monolith, which do not untap for free);
 * - none: anything else.
 */
import type { CompactCard } from "../card.ts";
import { cardRulesLines, isLand } from "../card-helpers.ts";
import { profileCard } from "../sim/profile.ts";

export type ManaKind = "lasting" | "burst" | "none";

const TREASURE = /\btreasure\b/i;
const kinds = new WeakMap<CompactCard, ManaKind>();

export function manaKind(card: CompactCard): ManaKind {
  const known = kinds.get(card);
  if (known !== undefined) return known;
  let kind: ManaKind = "none";
  if (!isLand(card)) {
    const p = profileCard(card, 31, []);
    if ((p.rampLands?.battlefield ?? 0) > 0 || (p.extraLandDrops ?? 0) > 0) kind = "lasting";
    else if (p.mana) {
      // Treasure is spent once, and needs something to make more: not a lasting source.
      kind = p.mana.once || cardRulesLines(card).some((l) => TREASURE.test(l)) ? "burst" : "lasting";
    }
  }
  kinds.set(card, kind);
  return kind;
}

/** A lasting mana source: it keeps making mana (or lands) every turn. */
export const lastingMana = (card: CompactCard): boolean => manaKind(card) === "lasting";
