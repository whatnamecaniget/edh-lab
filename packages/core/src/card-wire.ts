/**
 * The compact form of `leg` in `cards.v2.json.gz`: one letter per format instead of an object of 13 keys
 * (about 9 MB of JSON less). In memory a card is always a `CompactCard`; only the file differs.
 */
import type { CompactCard, Legality } from "./card.ts";

/** File on the `data` branch with compact legality. `meta.json` names it in `cardsFile`. */
export const COMPACT_CARDS_FILE = "cards.v2.json.gz";

/**
 * Formats stored in `CompactCard.leg`. The order gives each letter of the compact form its meaning:
 * changing this list (order included) needs a new COMPACT_CARDS_FILE name.
 */
export const LEGALITY_FORMATS = [
  "commander",
  "brawl",
  "standardbrawl",
  "oathbreaker",
  "duel",
  "paupercommander",
  "predh",
  "vintage",
  "legacy",
  "modern",
  "pioneer",
  "standard",
  "pauper",
] as const;

const LETTER: Record<Legality, string> = { legal: "l", not_legal: "n", banned: "b", restricted: "r" };
const VALUE = new Map(Object.entries(LETTER).map(([value, letter]) => [letter, value as Legality]));

/** Throws rather than drop or invent a value: the record must have exactly the known formats. */
export function encodeLegality(leg: Record<string, Legality>): string {
  const letters = LEGALITY_FORMATS.map((f) => {
    const value = leg[f];
    return value && LETTER[value];
  }).join("");
  const n = LEGALITY_FORMATS.length;
  if (letters.length !== n || Object.keys(leg).length !== n) {
    throw new Error(`cannot encode legality ${JSON.stringify(leg)}`);
  }
  return letters;
}

export function decodeLegality(code: string): Record<string, Legality> {
  const bad = () => new Error(`unreadable legality "${code}"`);
  if (code.length !== LEGALITY_FORMATS.length) throw bad();
  const out: Record<string, Legality> = {};
  LEGALITY_FORMATS.forEach((f, i) => {
    const value = VALUE.get(code.charAt(i));
    if (!value) throw bad();
    out[f] = value;
  });
  return out;
}

/**
 * Turns parsed records of either card file into cards, in place. Records from `cards.json.gz` already are.
 * Cards with equal legality share one object (a few hundred for the whole catalogue): treat it as read-only.
 */
export function decodeCards(records: unknown[]): CompactCard[] {
  const seen = new Map<string, Record<string, Legality>>();
  for (const record of records as { leg?: unknown }[]) {
    const code = record.leg;
    if (typeof code !== "string") continue;
    let leg = seen.get(code);
    if (!leg) {
      leg = decodeLegality(code);
      seen.set(code, leg);
    }
    record.leg = leg;
  }
  return records as CompactCard[];
}
