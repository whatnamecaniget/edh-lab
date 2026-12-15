/**
 * Mana type masks and small helpers. The bits are the simulator's (sim/types.ts MANA), so costs parsed by
 * sim/cost.ts are reused as they are.
 */
import type { ColourString } from "../../card.ts";
import { MANA } from "../../sim/types.ts";
import type { ManaMask, ManaRequirement, ManaType } from "./types.ts";

export const MANA_TYPES: readonly ManaType[] = ["W", "U", "B", "R", "G", "C"];
/** W|U|B|R|G. */
export const COLOURS_MASK: ManaMask = 31;
/** All six mana types. */
export const ANY_TYPE: ManaMask = 63;
/** Supply that pays generic mana only (convoke as {1}, improvise, delve). */
export const GENERIC_ONLY: ManaMask = 64;
/** What a generic symbol accepts: any type, or a generic-only helper. */
export const PAYS_GENERIC: ManaMask = 127;

export const typeMask = (t: ManaType): ManaMask => MANA[t];

/** The mana types in a mask, WUBRGC order. */
export function maskTypes(mask: ManaMask): ManaType[] {
  return MANA_TYPES.filter((t) => (mask & MANA[t]) !== 0);
}

/** The first type in a mask (WUBRGC order), or undefined. */
export function firstType(mask: ManaMask): ManaType | undefined {
  for (const t of MANA_TYPES) if (mask & MANA[t]) return t;
  return undefined;
}

/** Mask of a colour string ("UB" → U|B); other letters are ignored. */
export function coloursMask(colours: ColourString): ManaMask {
  let m = 0;
  for (const ch of colours.toUpperCase()) if (ch in MANA && ch !== "C") m |= MANA[ch as ManaType];
  return m;
}

export function popcount(mask: ManaMask): number {
  let n = 0;
  for (let v = mask; v; v &= v - 1) n++;
  return n;
}

const SYMBOL_OF: Readonly<Record<number, string>> = { 1: "W", 2: "U", 4: "B", 8: "R", 16: "G", 32: "C" };

/** One symbol for a mask: {W}, {W/U}, {C/W}; masks of three or more types are written {W/U/B}. */
export function maskSymbol(mask: ManaMask): string {
  const parts: string[] = maskTypes(mask).filter((t) => t !== "C");
  if (mask & MANA.C) parts.unshift("C");
  return `{${parts.join("/") || SYMBOL_OF[mask] || "?"}}`;
}

/** A requirement written as mana symbols, X first, then generic, {C}, two-brid, coloured, Phyrexian, snow. */
export function formatRequirement(req: ManaRequirement): string {
  let out = "{X}".repeat(req.x);
  if (req.generic > 0 || (req.x === 0 && isEmptyRequirement(req))) out += `{${req.generic}}`;
  out += "{C}".repeat(req.colourless);
  for (const m of req.twoBrid) out += `{2/${maskTypes(m).join("/")}}`;
  for (const m of req.pips) out += maskSymbol(m);
  for (const m of req.phyrexian) out += `{${maskTypes(m).join("/")}/P}`;
  out += "{S}".repeat(req.snow);
  return out;
}

export function isEmptyRequirement(req: ManaRequirement): boolean {
  return (
    req.generic === 0 &&
    req.colourless === 0 &&
    req.pips.length === 0 &&
    req.twoBrid.length === 0 &&
    req.phyrexian.length === 0 &&
    req.snow === 0 &&
    req.x === 0
  );
}

const COLOUR_WORD: Readonly<Record<ManaType, string>> = {
  W: "white",
  U: "blue",
  B: "black",
  R: "red",
  G: "green",
  C: "colourless",
};

/** "white", "white or blue" … for messages. */
export function maskWords(mask: ManaMask): string {
  return maskTypes(mask)
    .map((t) => COLOUR_WORD[t])
    .join(" or ");
}
