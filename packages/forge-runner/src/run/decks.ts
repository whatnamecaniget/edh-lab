/**
 * Gauntlet decks → Forge `.dck` files for a shard, and the do-nothing decks of calibration pods.
 * Card names go through `forgeName`, which needs the Scryfall layout; the gauntlet stores only names, so the
 * caller passes `layouts` (oracle id → layout, from cards.json) for every card whose layout is not "normal".
 */
import type { Gauntlet, GauntletDeck } from "@edh-lab/core";
import { type DckDeck, forgeName, writeDck } from "../dck.ts";

/** Oracle id → Scryfall layout. Cards missing from it are treated as "normal". */
export type Layouts = Readonly<Record<string, string>>;

/** Ids of the three do-nothing decks of calibration pods. */
export const DO_NOTHING_IDS = ["calibration-idle-1", "calibration-idle-2", "calibration-idle-3"] as const;

/**
 * A deck that never casts a spell: 99 Wastes under a commander it can never pay for (Progenitus needs coloured
 * mana; Wastes only make colourless). Forge does not check Commander legality in sim, so it plays lands and
 * passes, and the deck under test is effectively goldfishing (T-075).
 */
export function doNothingDeck(id: string, n: number): GauntletDeck {
  return {
    id,
    name: `Idle ${n}`,
    legal: false,
    bracket: 1,
    power: 1,
    commanders: [{ oid: "", name: "Progenitus" }],
    cards: [{ oid: "", name: "Wastes", qty: 99 }],
    unmatched: [],
  };
}

export const doNothingDecks = (): GauntletDeck[] => DO_NOTHING_IDS.map((id, i) => doNothingDeck(id, i + 1));

export const isCalibrationDeck = (id: string): boolean => (DO_NOTHING_IDS as readonly string[]).includes(id);

const nameOf = (c: { oid: string; name: string }, layouts: Layouts): string =>
  forgeName({ name: c.name, layout: layouts[c.oid] ?? "normal" });

/** One gauntlet deck as Forge's `DckDeck`, with Forge's card names. `title` overrides `Name=`. */
export function toDckDeck(deck: GauntletDeck, layouts: Layouts = {}, title = deck.name): DckDeck {
  return {
    name: title,
    commanders: deck.commanders.map((c) => nameOf(c, layouts)),
    ...(deck.companion ? { companion: nameOf(deck.companion, layouts) } : {}),
    cards: deck.cards.map((c) => ({ name: nameOf(c, layouts), qty: c.qty })),
  };
}

export interface DeckFile {
  id: string;
  /** File name inside the shard's deck dir (`-D`). */
  file: string;
  text: string;
  /** Forge card names in the deck (commanders, companion, main), for unknown-card attribution. */
  cardNames: string[];
}

/**
 * One `.dck` per gauntlet deck. Files are named `d<index>.dck` (deck ids may hold any character); `Name=` is
 * the deck name, made unique with ` (2)`, ` (3)` … so seat labels in Forge's output never repeat. Throws on a
 * repeated deck id.
 */
export function deckFiles(gauntlet: Gauntlet, layouts: Layouts = {}): DeckFile[] {
  const ids = new Set<string>();
  const titles = new Map<string, number>();
  return gauntlet.decks.map((deck, i) => {
    if (ids.has(deck.id)) throw new Error(`deck id ${deck.id} appears twice in the gauntlet`);
    ids.add(deck.id);
    const base = deck.name.replace(/[\r\n]+/g, " ").trim() || deck.id;
    const seen = (titles.get(base) ?? 0) + 1;
    titles.set(base, seen);
    const dck = toDckDeck(deck, layouts, seen === 1 ? base : `${base} (${seen})`);
    return {
      id: deck.id,
      file: `d${String(i + 1).padStart(3, "0")}.dck`,
      text: writeDck(dck),
      cardNames: [
        ...dck.commanders,
        ...(dck.companion ? [dck.companion] : []),
        ...dck.cards.map((c) => c.name),
      ],
    };
  });
}

/** Oracle id → layout for the cards of `gauntlet` whose layout is not "normal" (a small `layouts.json`). */
export function layoutsFor(
  gauntlet: Gauntlet,
  cards: Iterable<{ oid: string; layout: string }>,
): Record<string, string> {
  const wanted = new Set<string>();
  for (const d of gauntlet.decks) {
    for (const c of [...d.commanders, ...(d.companion ? [d.companion] : []), ...d.cards]) wanted.add(c.oid);
  }
  const out: Record<string, string> = {};
  for (const c of cards) if (wanted.has(c.oid) && c.layout !== "normal") out[c.oid] = c.layout;
  return out;
}
