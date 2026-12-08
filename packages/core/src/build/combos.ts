/**
 * Combos the builder and the upgrader can complete (T-149). A Spellbook combo fits a deck when its colour
 * identity is inside the deck's (CR 903.4) and every piece has an oracle id. A card completes a combo when
 * every other piece is in the deck already (the commanders count): a combo is never forced in by buying
 * two or more of its pieces at once.
 */
import type { ColourString } from "../card.ts";
import { isSubsetIdentity } from "../colour.ts";
import type { ComboInput } from "../rank/types.ts";

/** Quality a card gains for completing a combo with what is in the deck. */
export const COMBO_BONUS = 0.3;
/** A combo piece must be in at least this many % of the commander's decks: the page shows the combo fits. */
export const COMBO_MIN_INCLUSION = 10;

/** One combo a card is in: the other pieces, and what the combo does. */
export interface ComboLink {
  id: string;
  others: readonly string[];
  produces: readonly string[];
}

/**
 * Combos within the identity, by piece: each piece maps to the combos it is in. A combo with a piece that
 * must be the commander (Spellbook's `commander` flag) counts only when that piece is one of `commanders`.
 */
export function comboLinks(
  combos: readonly ComboInput[],
  identity: ColourString,
  commanders: ReadonlySet<string>,
): Map<string, ComboLink[]> {
  const out = new Map<string, ComboLink[]>();
  for (const k of combos) {
    if (!isSubsetIdentity(k.identity, identity) || k.cards.length < 2) continue;
    if (k.cards.some((p) => p.commander === true && !commanders.has(p.oracleId ?? ""))) continue;
    const oids = k.cards.map((p) => p.oracleId ?? "");
    if (oids.some((o) => o === "") || new Set(oids).size !== oids.length) continue;
    for (const oid of oids) {
      const link: ComboLink = { id: k.id, others: oids.filter((o) => o !== oid), produces: k.produces };
      const list = out.get(oid);
      if (list) list.push(link);
      else out.set(oid, [link]);
    }
  }
  return out;
}

/** The first combo `oid` completes, every other piece being `present`; undefined for none. */
export function completedCombo(
  links: ReadonlyMap<string, readonly ComboLink[]>,
  oid: string,
  present: (oid: string) => boolean,
): ComboLink | undefined {
  return links.get(oid)?.find((l) => l.others.every(present));
}

/** Combos in `combos` whose every piece is in `oids` and which fit the identity. */
export function combosInDeck(
  oids: ReadonlySet<string>,
  identity: ColourString,
  combos: readonly ComboInput[],
): ComboInput[] {
  return combos.filter(
    (k) =>
      k.cards.length >= 1 &&
      isSubsetIdentity(k.identity, identity) &&
      k.cards.every((p) => typeof p.oracleId === "string" && oids.has(p.oracleId)),
  );
}

/** One short phrase for what a combo does: its first result. */
export const comboText = (produces: readonly string[]): string => produces[0] ?? "a combo";
