/**
 * Gauntlet decks → Forge `.dck` files for a shard, and the do-nothing decks of calibration pods.
 * Card names go through `forgeName`, which needs the Scryfall layout; the gauntlet stores only names, so the
 * caller passes `layouts` (oracle id → layout, from cards.json) for every card whose layout is not "normal".
 */
import type { Gauntlet, GauntletDeck } from "@edh-lab/core";
import { DO_NOTHING_PREFIX } from "../calibrate/collect.ts";
import { type DckDeck, forgeName, writeDck } from "../dck.ts";

/** Oracle id → Scryfall layout. Cards missing from it are treated as "normal". */
export type Layouts = Readonly<Record<string, string>>;

/** Ids of the three do-nothing decks of calibration pods. */
export const DO_NOTHING_IDS = ["calibration-idle-1", "calibration-idle-2", "calibration-idle-3"] as const;

/**
 * A deck that never casts a spell: 99 Wastes under a commander it can never pay for (Progenitus needs coloured
 * mana; Wastes only make colourless). Forge does not check Commander legality in sim, so it plays lands and
 * passes, and the deck under test is effectively goldfishing (T-075). Its `Name=` is `Do nothing <n>`
 * (`DO_NOTHING_PREFIX`), which T-075's `collectCalibration` requires of the three other seats.
 */
export function doNothingDeck(id: string, n: number): GauntletDeck {
  return {
    id,
    name: `${DO_NOTHING_PREFIX} ${n}`,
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
  /** `Name=` in the .dck: the seat label in Forge's output. */
  title: string;
  /** Forge card names of the commanders. */
  commanders: string[];
  /** File name inside the shard's deck dir (`-D`). */
  file: string;
  text: string;
  /** Forge card names in the deck (commanders, companion, main), for unknown-card attribution. */
  cardNames: string[];
}

/**
 * One `.dck` per gauntlet deck. Files are named `d<index>.dck` (deck ids may hold any character). `Name=` is
 * the deck name, or the deck id when that name is taken, so seat labels in Forge's output never repeat and a
 * `Name=` is always a deck's name or id (what T-075's `collectCalibration` matches seats by). Throws on a
 * repeated deck id.
 */
export function deckFiles(gauntlet: Gauntlet, layouts: Layouts = {}): DeckFile[] {
  const ids = new Set<string>();
  const titles = new Set<string>();
  return gauntlet.decks.map((deck, i) => {
    if (ids.has(deck.id)) throw new Error(`deck id ${deck.id} appears twice in the gauntlet`);
    ids.add(deck.id);
    const name = deck.name.replace(/[\r\n]+/g, " ").trim();
    // Last resort only when a deck's id is also another deck's name.
    const title = [name, deck.id, `${deck.id} (${i + 1})`].find((t) => t !== "" && !titles.has(t)) as string;
    titles.add(title);
    const dck = toDckDeck(deck, layouts, title);
    return {
      id: deck.id,
      title,
      commanders: dck.commanders,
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
