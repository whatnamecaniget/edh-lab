/**
 * Combos the builder and the upgrader can complete (T-149). A Spellbook combo fits a deck when its colour
 * identity is inside the deck's (CR 903.4) and every piece has an oracle id. A card completes a combo when
 * every other piece is in the deck already (the commanders count): a combo is never forced in by buying
 * two or more of its pieces at once.
 */
import type { ColourString } from "../card.ts";
import type { ComboInput } from "../rank/types.ts";
import { colourMask } from "../search/values.ts";

/** Colour mask of a combo's identity, worked out once per combo (there are 10,000). */
const masks = new WeakMap<ComboInput, number>();
const maskOf = (k: ComboInput): number => {
  let m = masks.get(k);
  if (m === undefined) {
    m = colourMask(k.identity);
    masks.set(k, m);
  }
  return m;
};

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
  const mask = colourMask(identity);
  for (const k of combos) {
    if ((maskOf(k) & ~mask) !== 0 || k.cards.length < 2) continue;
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
      (maskOf(k) & ~colourMask(identity)) === 0 &&
      k.cards.every((p) => typeof p.oracleId === "string" && oids.has(p.oracleId)),
  );
}

/**
 * A two-card line the Commander Brackets limit (T-173): one other piece, producing an infinite loop, a win or a
 * lock (as bracketCombos counts them). Brackets 1 to 3 allow none.
 */
export const isBracketLink = (l: ComboLink): boolean =>
  l.others.length === 1 && l.produces.some((p) => BRACKET_RESULT.test(p));

/** Per piece, the pieces it makes a two-card bracket combo with (isBracketLink). */
export function bracketPartners(links: ReadonlyMap<string, readonly ComboLink[]>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [oid, ls] of links) {
    const others = ls.filter(isBracketLink).map((l) => l.others[0] as string);
    if (others.length > 0) out.set(oid, others);
  }
  return out;
}

/** One short phrase for what a combo does: its first result. */
export const comboText = (produces: readonly string[]): string => produces[0] ?? "a combo";

/** What a combo must produce to count for the bracket: an infinite loop, a win or a lock. */
const BRACKET_RESULT = /\binfinite\b|\bwin the game\b|\block\b|\bloses the game\b/i;

/**
 * Combo lines the bracket counts, as the official Commander Brackets limit them (two-card infinite combos):
 * complete in the deck, inside its identity, exactly two cards (a commander counts as one), producing an
 * infinite loop, a win or a lock. Spellbook lists a line once per variant: combos that share a card other
 * than a commander are one line (Cathars' Crusade with Ashnod's Altar or with Viscera Seer). One combo is
 * returned per line.
 */
export function bracketCombos(
  oids: ReadonlySet<string>,
  identity: ColourString,
  combos: readonly ComboInput[],
  commanders: ReadonlySet<string> = new Set(),
): ComboInput[] {
  const two = combosInDeck(oids, identity, combos).filter(
    (k) => k.cards.length === 2 && k.produces.some((p) => BRACKET_RESULT.test(p)),
  );
  // Union-find over the combos, joined by the non-commander cards they share.
  const parent = two.map((_, i) => i);
  const root = (i: number): number => {
    let r = i;
    while (parent[r] !== r) r = parent[r] as number;
    parent[i] = r;
    return r;
  };
  const owner = new Map<string, number>();
  two.forEach((k, i) => {
    for (const p of k.cards) {
      const oid = p.oracleId ?? "";
      if (commanders.has(oid)) continue;
      const j = owner.get(oid);
      if (j === undefined) owner.set(oid, i);
      else parent[root(i)] = root(j);
    }
  });
  return two.filter((_, i) => root(i) === i);
}
