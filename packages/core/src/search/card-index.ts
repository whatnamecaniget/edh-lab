/**
 * Per-card search index, built once per card object and cached in a WeakMap, so repeated queries over
 * the same collection pay normalisation and parsing only once. Expensive fields are filled lazily.
 */
import type { CompactCard } from "../card.ts";
import { frontType, parseTypeLine } from "../card-helpers.ts";
import { canBeCommander } from "../commander.ts";
import { colourMask, costSymbols, normaliseText, statNumber, stripReminder } from "./values.ts";

export interface CardIndex {
  /** Normalised full name. */
  name: string;
  /** Normalised full name and face names (for `!exact` and `~`). */
  names: string[];
  /** Normalised oracle text. */
  text: string;
  /** Oracle text without reminder text, original case (for regex). */
  plain: string;
  /** Colour masks of each face (empty for single-faced cards). */
  faceColors: number[];
  /** Lower-case type line (all faces). */
  type: string;
  colors: number;
  ci: number;
  pow: number | undefined;
  tou: number | undefined;
  loy: number | undefined;
  kw: string[];
  set: string;
  /** Lazy: canonical mana symbols of each face's cost ("{1}{R} // {1}{U}" has two). */
  mana?: Map<string, number>[];
  /** Lazy: card types of the front face. */
  frontTypes?: string[];
  /** Lazy: canBeCommander. */
  commander?: boolean;
}

const cache = new WeakMap<CompactCard, CardIndex>();

/** Layouts whose faces are separate sides; Scryfall colour queries match any side (not split/adventure). */
const FACE_COLOUR_LAYOUTS = new Set(["transform", "modal_dfc", "meld", "reversible_card"]);

function build(card: CompactCard): CardIndex {
  const name = normaliseText(card.name);
  const plain = stripReminder(card.text);
  const names = [name];
  if (card.faces) for (const f of card.faces) names.push(normaliseText(f.name));
  return {
    name,
    names,
    text: normaliseText(plain),
    plain,
    faceColors:
      card.faces && FACE_COLOUR_LAYOUTS.has(card.layout)
        ? card.faces.map((f) => colourMask(`${f.colors ?? ""}${f.ind ?? ""}`))
        : [],
    type: card.type.toLowerCase(),
    colors: colourMask(card.colors),
    ci: colourMask(card.ci),
    pow: statNumber(card.pow),
    tou: statNumber(card.tou),
    loy: statNumber(card.loy),
    kw: card.kw.map(normaliseText),
    set: card.set.toLowerCase(),
  };
}

export function indexOf(card: CompactCard): CardIndex {
  let ix = cache.get(card);
  if (!ix) {
    ix = build(card);
    cache.set(card, ix);
  }
  return ix;
}

export function manaOf(card: CompactCard, ix: CardIndex): Map<string, number>[] {
  ix.mana ??= (card.faces ? card.faces.map((f) => f.mc) : card.mc.split(" // ")).map(costSymbols);
  return ix.mana;
}

export function frontTypesOf(card: CompactCard, ix: CardIndex): string[] {
  ix.frontTypes ??= parseTypeLine(frontType(card)).types;
  return ix.frontTypes;
}

export function isCommanderCached(card: CompactCard, ix: CardIndex): boolean {
  ix.commander ??= canBeCommander(card);
  return ix.commander;
}
