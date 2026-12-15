/**
 * Copy effects (CR 707): the "except …" clauses of token copies and clones, as data. Any other exception (a new
 * name, P/T, colour, other abilities) is not read, so the clause stays Manual.
 */
import { subtypeOf } from "./filter.ts";
import { parseKeywordList } from "./text.ts";
import type { CardType, CopyExcept } from "./types.ts";

const TYPES: Readonly<Record<string, CardType>> = {
  artifact: "Artifact",
  creature: "Creature",
  enchantment: "Enchantment",
  land: "Land",
};

/** One exception: "it isn't legendary", "it has haste", "it's an artifact in addition to its other types". */
function one(text: string, out: { -readonly [K in keyof CopyExcept]: CopyExcept[K] }): boolean {
  const t = text.replace(/^(?:it|the token)(?=\b)/, "it");
  if (t === "it isn't legendary" || t === "it's not legendary") {
    out.nonLegendary = true;
    return true;
  }
  let m = /^it has (.+)$/.exec(t);
  if (m) {
    const kws = parseKeywordList(m[1] as string);
    if (kws === null) return false;
    out.keywords = [...(out.keywords ?? []), ...kws];
    return true;
  }
  m = /^it's an? (.+?) in addition to its other types$/.exec(t);
  if (m) {
    for (const w of (m[1] as string).split(" ")) {
      const type = TYPES[w];
      const sub = subtypeOf(w);
      if (type !== undefined) out.addTypes = [...(out.addTypes ?? []), type];
      else if (sub !== undefined) out.addSubtypes = [...(out.addSubtypes ?? []), sub];
      else return false;
    }
    return true;
  }
  return false;
}

/** The text after "except": several exceptions joined by "and". Null when any part is not understood. */
export function parseCopyExcept(text: string): CopyExcept | null {
  const out: { -readonly [K in keyof CopyExcept]: CopyExcept[K] } = {};
  for (const part of text.split(/,? and (?=it|the token)|, (?=it|the token)/))
    if (!one(part.trim(), out)) return null;
  return out;
}
