/** Archidekt deck URL and API JSON → plain decklist text. Pure; the fetch lives in the web app. */

/** The numeric deck id from an archidekt.com deck URL, or undefined for anything else. */
export function archidektDeckId(url: string): string | undefined {
  const m = /^(?:https?:\/\/)?(?:www\.)?archidekt\.com\/decks\/(\d+)(?:[/?#]|$)/i.exec(url.trim());
  return m?.[1];
}

export const archidektApiUrl = (id: string): string => `https://archidekt.com/api/decks/${id}/`;

export interface ArchidektDeck {
  name: string;
  text: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Reads the JSON that `archidektApiUrl` returns. Commander categories go under a Commander header;
 * sideboard, maybeboard and considering cards are dropped. Returns undefined for any other shape.
 */
export function parseArchidektJson(json: unknown): ArchidektDeck | undefined {
  if (!isObj(json) || !Array.isArray(json.cards)) return undefined;
  const commanders: string[] = [];
  const main: string[] = [];
  const skip = /^(sideboard|maybeboard|considering)$/i;
  for (const row of json.cards) {
    if (!isObj(row)) continue;
    const card = row.card;
    const oracle = isObj(card) ? card.oracleCard : undefined;
    const name = isObj(oracle) && typeof oracle.name === "string" ? oracle.name : undefined;
    if (!name) continue;
    const qty = typeof row.quantity === "number" && row.quantity >= 1 ? Math.floor(row.quantity) : 1;
    const cats = Array.isArray(row.categories)
      ? row.categories.filter((c): c is string => typeof c === "string")
      : [];
    if (cats.some((c) => skip.test(c))) continue;
    if (cats.some((c) => /^commander$/i.test(c))) commanders.push(`1 ${name}`);
    else main.push(`${qty} ${name}`);
  }
  if (commanders.length === 0 && main.length === 0) return undefined;
  const name = typeof json.name === "string" && json.name.trim() !== "" ? json.name.trim() : "Archidekt deck";
  const text = [...(commanders.length ? ["Commander", ...commanders, ""] : []), "Deck", ...main].join("\n");
  return { name, text };
}
