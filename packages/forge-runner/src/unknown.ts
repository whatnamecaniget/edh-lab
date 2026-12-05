/**
 * Cards Forge did not recognise. Forge 2.0.16 prints one line per unknown deck entry to stderr while loading the
 * decks (twice per entry in practice), then plays on without the card:
 *
 *   An unsupported card was requested: "Not A Real Card" from "null".
 *
 * (`from` is the set code after `|`, or "null" when the line had none.)
 */
const UNSUPPORTED = /^An unsupported card was requested: "(.*)" from "[^"]*"\.\s*$/;

/** Unique unknown card names in first-seen order, from Forge's stderr (or stdout + stderr). */
export function unknownToForge(text: string): string[] {
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const m = UNSUPPORTED.exec(raw);
    if (m?.[1] !== undefined) seen.add(m[1]);
  }
  return [...seen];
}
