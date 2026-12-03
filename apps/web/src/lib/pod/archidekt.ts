import { type ArchidektDeck, archidektApiUrl, archidektDeckId, parseArchidektJson } from "@edh-lab/core";

export class ArchidektError extends Error {}

const PASTE_HINT = "Open the deck on Archidekt, copy its list and paste it below instead.";

/**
 * Fetches a public Archidekt deck straight from the browser. Archidekt may refuse cross-origin requests,
 * so every failure ends in a message that points to pasting. Nothing but the deck id is sent.
 */
export async function fetchArchidekt(
  url: string,
  doFetch: typeof fetch = (i, init) => fetch(i, init),
): Promise<ArchidektDeck> {
  const id = archidektDeckId(url);
  if (!id)
    throw new ArchidektError("That is not an Archidekt deck link. It looks like archidekt.com/decks/123456.");
  let res: Response;
  try {
    res = await doFetch(archidektApiUrl(id), {
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
  } catch {
    throw new ArchidektError(`Archidekt did not allow the browser to fetch this deck. ${PASTE_HINT}`);
  }
  if (res.status === 404 || res.status === 403)
    throw new ArchidektError(`Archidekt says this deck is private or does not exist. ${PASTE_HINT}`);
  if (!res.ok) throw new ArchidektError(`Archidekt answered with an error (${res.status}). ${PASTE_HINT}`);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ArchidektError(`Archidekt sent something this app cannot read. ${PASTE_HINT}`);
  }
  const deck = parseArchidektJson(json);
  if (!deck) throw new ArchidektError(`That Archidekt deck has no cards this app can read. ${PASTE_HINT}`);
  return deck;
}
