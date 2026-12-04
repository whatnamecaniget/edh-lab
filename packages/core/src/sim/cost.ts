/**
 * Mana cost parser for the simulator: Scryfall mana cost strings ("{2}{G}{G}") to a `ManaCost`.
 * Only the front face is read ("{3}{B} // {B}" → "{3}{B}"): split, adventure and prepare halves are cast
 * as the front half. Unknown symbols (half mana {HW}, Un-set symbols) are ignored.
 */
import { type ColourMask, MANA, type ManaCost } from "./types.ts";

const SYMBOL = /\{([^}]+)\}/g;
const VARIABLE = /^[XYZ]$/;

/** Mask of a single mana letter (W U B R G C), 0 if it is not one. */
function letterMask(letter: string): ColourMask {
  return MANA[letter as keyof typeof MANA] ?? 0;
}

/** Mask of the letters in a hybrid symbol's parts, 0 if any part is not a mana letter. */
function partsMask(parts: readonly string[]): ColourMask {
  let mask = 0;
  for (const p of parts) {
    const m = letterMask(p);
    if (m === 0) return 0;
    mask |= m;
  }
  return mask;
}

export function parseManaCost(mc: string): ManaCost {
  const cost: ManaCost = { mv: 0, generic: 0, x: 0, colourless: 0, pips: [], twoBrid: [], phyrexian: [] };
  const front = mc.split("//")[0] ?? "";
  for (const m of front.matchAll(SYMBOL)) addSymbol(cost, (m[1] ?? "").toUpperCase());
  cost.mv =
    cost.generic + cost.colourless + cost.pips.length + 2 * cost.twoBrid.length + cost.phyrexian.length;
  return cost;
}

function addSymbol(cost: ManaCost, s: string): void {
  if (/^\d+$/.test(s))
    cost.generic += Number(s); // CR 107.4b
  else if (VARIABLE.test(s))
    cost.x++; // CR 107.3, counts 0 for mana value (CR 202.3e)
  else if (s === "S")
    cost.generic++; // CR 107.4h, simplification: any mana pays it
  else if (s === "C")
    cost.colourless++; // CR 107.4c
  else {
    const parts = s.split("/");
    if (parts.length > 1 && parts[parts.length - 1] === "P") {
      const mask = partsMask(parts.slice(0, -1)); // CR 107.4f, {G/P} and {G/U/P}
      if (mask) cost.phyrexian.push(mask);
    } else if (parts.length === 2 && parts[0] === "2") {
      const mask = partsMask(parts.slice(1)); // CR 107.4e, {2/W}
      if (mask) cost.twoBrid.push(mask);
    } else {
      const mask = partsMask(parts); // CR 107.4a coloured, CR 107.4e hybrid ({W/U}, {C/W})
      if (mask) cost.pips.push(mask);
    }
  }
}
