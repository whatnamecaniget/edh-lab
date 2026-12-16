/**
 * Decks for the deck sweep (T-196b): plain-text exports (Moxfield, MTGA, "1 Card Name" lines), the engine's
 * fixture file ({ cards, decks: [{ commander, cards }] }), and decks made from the EDHREC lists of the data branch
 * for the most popular commanders. The owner's decks are read from a local folder and never committed.
 */

import { fitsIdentity } from "../build/power.ts";
import type { CompactCard } from "../card.ts";
import type { SweepDeck } from "./sweep.ts";

/** Card lookup by name: full name, front face ("Fire // Ice" by "Fire"), case-insensitive. */
export function nameIndex(cards: Iterable<CompactCard>): Map<string, CompactCard> {
  const out = new Map<string, CompactCard>();
  const add = (name: string, c: CompactCard): void => {
    const k = name.toLowerCase();
    // Prefer a Commander-legal card of that name (Alchemy and Un- cards share names now and then).
    const had = out.get(k);
    if (!had || (had.leg.commander !== "legal" && c.leg.commander === "legal")) out.set(k, c);
  };
  for (const c of cards) {
    add(c.name, c);
    const front = c.name.split(" // ")[0];
    if (front && front !== c.name && !out.has(front.toLowerCase())) add(front, c);
  }
  return out;
}

export interface DeckText {
  /** Names under a "Commander" heading (MTGA, Moxfield "Commander" section). */
  readonly commanders: readonly string[];
  /** Every other card, repeated by its count. */
  readonly cards: readonly string[];
}

const HEADING =
  /^(?:\/\/\s*)?(commanders?|deck|main(?:board)?|sideboard|maybeboard|considering|companion|tokens?|about)\s*:?\s*(?:\(\d+\))?$/i;
const SKIPPED = new Set(["sideboard", "maybeboard", "considering", "companion", "token", "tokens", "about"]);

/**
 * Reads a deck export: "1 Card Name", "1x Card Name", "1 Card Name (SET) 123 *F*", Moxfield tags ("#Ramp",
 * "^Have^"), MTGA sections ("Commander", "Deck", "Sideboard"). Lines without a count are skipped.
 */
export function parseDeckText(text: string): DeckText {
  const commanders: string[] = [];
  const cards: string[] = [];
  let section = "deck";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.length === 0) continue;
    const head = HEADING.exec(line);
    if (head) {
      section = (head[1] as string).toLowerCase();
      continue;
    }
    if (/^(?:name|about)\b/i.test(line)) continue;
    const m = /^(\d+)\s*x?\s+(.+)$/i.exec(line);
    if (!m) continue;
    const count = Number(m[1]);
    const name = (m[2] as string)
      .replace(/\s+[#^].*$/, "")
      .replace(/\s+\*[A-Z]+\*\s*$/i, "")
      .replace(/\s+\([A-Z0-9]{2,6}\)(?:\s+\S+)?\s*$/i, "")
      .replace(/\s+\*[A-Z]+\*\s*$/i, "")
      .replace(/\s+\/\s+/, " // ")
      .trim();
    if (SKIPPED.has(section)) continue;
    const into = section.startsWith("commander") ? commanders : cards;
    for (let i = 0; i < count; i++) into.push(name);
  }
  return { commanders, cards };
}

const slug = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const canLead = (c: CompactCard): boolean =>
  /\bLegendary\b/.test(c.type) && /\bCreature\b/.test(c.type) ? true : /can be your commander/i.test(c.text);

/**
 * A deck from an export. The commander is the "Commander" section; else the card the file is named after
 * ("katara-the-fearless.txt"); else the first legendary creature in the list. Unknown names are returned, not
 * guessed.
 */
export function deckFromText(
  name: string,
  text: string,
  byName: ReadonlyMap<string, CompactCard>,
): { deck: SweepDeck; unknown: string[] } {
  const parsed = parseDeckText(text);
  const unknown: string[] = [];
  const look = (n: string): CompactCard[] => {
    const c = byName.get(n.toLowerCase());
    if (!c) unknown.push(n);
    return c ? [c] : [];
  };
  let commanders = parsed.commanders.flatMap(look);
  let rest = parsed.cards.flatMap(look);
  if (commanders.length === 0) {
    const named = rest.findIndex((c) => slug(c.name) === slug(name) || slug(name).startsWith(slug(c.name)));
    const at = named >= 0 ? named : rest.findIndex(canLead);
    if (at >= 0) {
      commanders = [rest[at] as CompactCard];
      rest = rest.filter((_, i) => i !== at);
    }
  }
  return { deck: { name, commanders, cards: rest }, unknown };
}

/** The engine's fixture file: real card records and decks by name. */
export interface DeckFixture {
  readonly cards: readonly CompactCard[];
  readonly decks: readonly { readonly commander: string; readonly cards: readonly string[] }[];
}

export function decksFromFixture(f: DeckFixture): SweepDeck[] {
  const byName = new Map(f.cards.map((c) => [c.name, c]));
  const get = (n: string): CompactCard[] => {
    const c = byName.get(n);
    return c ? [c] : [];
  };
  return f.decks.map((d) => ({
    name: d.commander,
    commanders: get(d.commander),
    cards: d.cards.flatMap(get),
  }));
}

/** The EDHREC cache of the data branch (edhrec.json.gz): per commander, card oracle ids with inclusion %. */
export interface EdhrecCache {
  readonly commanders: Readonly<
    Record<
      string,
      {
        readonly n?: number;
        readonly deckCount?: number;
        readonly cards?: readonly (readonly [string, number, number?])[];
      }
    >
  >;
}

const BASICS: Readonly<Record<string, string>> = {
  W: "Plains",
  U: "Island",
  B: "Swamp",
  R: "Mountain",
  G: "Forest",
};

/**
 * An average-style deck for a commander from its EDHREC list: the most included cards that are Commander-legal
 * and in its colour identity (CR 903.4, 903.5c), up to 64 nonlands and 36 lands, filled up to 99 with basic lands
 * of its colours (Wastes when it has none).
 */
export function deckFromEdhrec(
  commander: CompactCard,
  list: readonly (readonly [string, number, number?])[],
  byOid: ReadonlyMap<string, CompactCard>,
  byName: ReadonlyMap<string, CompactCard>,
): SweepDeck {
  const chosen: CompactCard[] = [];
  let lands = 0;
  let spells = 0;
  const seen = new Set<string>([commander.oid]);
  for (const [oid] of [...list].sort((a, b) => b[1] - a[1])) {
    const c = byOid.get(oid);
    if (!c || seen.has(oid) || c.leg.commander !== "legal" || !fitsIdentity(c, commander.ci)) continue;
    if (/\bBasic\b/.test(c.type)) continue;
    const land = /\bLand\b/.test(c.type.split(" // ")[0] ?? "");
    if (land ? lands >= 36 : spells >= 64) continue;
    seen.add(oid);
    chosen.push(c);
    if (land) lands++;
    else spells++;
    if (chosen.length >= 99) break;
  }
  const colours = [...commander.ci].filter((ch) => ch in BASICS);
  const basics = (colours.length > 0 ? colours.map((ch) => BASICS[ch] as string) : ["Wastes"]).flatMap(
    (n) => byName.get(n.toLowerCase()) ?? [],
  );
  for (let i = 0; chosen.length < 99 && basics.length > 0; i++)
    chosen.push(basics[i % basics.length] as CompactCard);
  return { name: commander.name, commanders: [commander], cards: chosen };
}

/** The top commanders of the EDHREC cache (by deck count), as decks. Partner pairs are skipped. */
export function decksFromEdhrec(cache: EdhrecCache, cards: readonly CompactCard[], top: number): SweepDeck[] {
  const byOid = new Map(cards.map((c) => [c.oid, c]));
  const byName = nameIndex(cards);
  const ranked = Object.entries(cache.commanders)
    .filter(([oid, v]) => byOid.has(oid) && (v.cards?.length ?? 0) > 0)
    .sort((a, b) => (b[1].deckCount ?? 0) - (a[1].deckCount ?? 0));
  return ranked
    .slice(0, top)
    .map(([oid, v]) => deckFromEdhrec(byOid.get(oid) as CompactCard, v.cards ?? [], byOid, byName));
}

/**
 * Which deck sits where in game i: with four or more decks each game takes the next four (every deck plays as
 * often as the others), with fewer the decks rotate through the seats.
 */
export function tableFor<T>(decks: readonly T[], game: number, seats = 4): T[] {
  const n = decks.length;
  if (n === 0) return [];
  const start = n >= seats ? (game * seats) % n : game % n;
  return Array.from({ length: seats }, (_, k) => decks[(start + k) % n] as T);
}

/** The table of the game played with this seed: seated by the seed itself, so `--seed S --games 1` replays game S of any run. */
export function tableForSeed<T>(decks: readonly T[], seed: number, seats = 4): T[] {
  return tableFor(decks, seed - 1, seats);
}

/** The owner's decks: local only, never committed. */
export const OWNER_DECKS = "D:/Claude/edh-lab-private/decks";
/** Where the ledger goes when --out is not given: outside the repo for the owner's decks, else audit-out/decks (gitignored). */
export const OWNER_LEDGER = "D:/Claude/edh-lab-private/ledger";

export function defaultOut(source: { readonly edhrec?: string; readonly decks?: string }): string {
  if (source.edhrec) return "audit-out/decks";
  const spec = source.decks ?? OWNER_DECKS;
  return spec.replace(/\\/g, "/").startsWith(OWNER_DECKS) ? OWNER_LEDGER : "audit-out/decks";
}
