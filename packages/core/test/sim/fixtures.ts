/**
 * Small hand-made decks for the goldfish simulator tests (T-050 onwards). Built on the ranker's `mk`, so
 * every card is a full CompactCard. `compileForTest` is a minimal stand-in for `compileDeck` (T-055): it
 * reads only the type line, mana cost and power, which is all the mulligan code looks at.
 */
import type { CompactCard } from "../../src/card.ts";
import { hasType, isLand } from "../../src/card-helpers.ts";
import type { CommanderDeckInput } from "../../src/deck.ts";
import { colourMask } from "../../src/search/values.ts";
import { parseManaCost } from "../../src/sim/cost.ts";
import type { CardKind, CardProfile, CompiledDeck } from "../../src/sim/types.ts";
import { type CardSpec, mk } from "../rank/fixtures/world.ts";

export interface SimCardSpec extends CardSpec {
  /** Printed mana cost, e.g. "{2}{G}". Defaults to `{mv}` generic (or "" for lands). */
  mc?: string;
  kw?: string[];
}

/** A CompactCard with a real mana cost string (mk leaves `mc` empty). */
export function simCard(spec: SimCardSpec): CompactCard {
  const card = mk(spec);
  const land = /\bLand\b/.test(card.type);
  if (spec.mv === undefined && spec.mc !== undefined) card.mv = parseManaCost(spec.mc).mv;
  card.mc = spec.mc ?? (land ? "" : `{${card.mv}}`);
  if (spec.kw) card.kw = spec.kw;
  return card;
}

const BASICS: Readonly<Record<string, string>> = {
  W: "Plains",
  U: "Island",
  B: "Swamp",
  R: "Mountain",
  G: "Forest",
};

/** The basic land of a colour (CR 305.6), or Wastes for colourless. */
export function basic(colour: string): CompactCard {
  const name = BASICS[colour] ?? "Wastes";
  return simCard({ oid: `basic-${colour || "C"}`, name, ci: colour, mv: 0, type: `Basic Land — ${name}` });
}

export interface LandsAndFillersSpec {
  /** Basic lands in the library, split as evenly as possible over `colours`. */
  lands: number;
  /** Mana value of every nonland filler (generic cost). */
  fillerMv: number;
  /** Deck colour identity, WUBRG order; "" = colourless (Wastes). */
  colours: string;
  /** Library size: 99 with one commander (default), 98 with two partners. */
  commanders?: 1 | 2;
  /** Override the library size (unfinished decks); defaults to 100 − commanders. */
  librarySize?: number;
  /** Printed mana cost of the commander(s) (default "{3}"); its mana value follows from it. */
  commanderCost?: string;
}

/**
 * A Commander deck of basics plus identical-cost filler artifacts, with one commander (or two partners).
 * Fillers are distinct cards ("Filler 1", …) so the deck is singleton apart from basics.
 */
export function landsAndFillers(spec: LandsAndFillersSpec): CommanderDeckInput {
  const count = spec.commanders ?? 1;
  const size = spec.librarySize ?? 100 - count;
  const commanders = Array.from({ length: count }, (_, i) =>
    simCard({
      oid: `cmdr-${i + 1}`,
      name: `Test Commander ${i + 1}`,
      type: "Legendary Creature — Human",
      ci: spec.colours,
      mc: spec.commanderCost ?? "{3}",
      pow: "3",
    }),
  );
  const colours = spec.colours === "" ? [""] : [...spec.colours];
  const cards: CommanderDeckInput["cards"] = colours.map((c, i) => ({
    card: basic(c),
    qty: Math.floor(spec.lands / colours.length) + (i < spec.lands % colours.length ? 1 : 0),
  }));
  for (let i = 0; i < size - spec.lands; i++) {
    cards.push({
      card: simCard({ oid: `filler-${i + 1}`, name: `Filler ${i + 1}`, mv: spec.fillerMv }),
      qty: 1,
    });
  }
  return { commanders, cards: cards.filter((e) => e.qty > 0) };
}

function kindOf(card: CompactCard): CardKind {
  if (isLand(card)) return "land";
  if (hasType(card, "Creature")) return "creature";
  if (hasType(card, "Instant") || hasType(card, "Sorcery")) return "spell";
  return "permanent";
}

function testProfile(card: CompactCard): CardProfile {
  const pow = Number.parseInt(card.pow ?? "", 10);
  return {
    oid: card.oid,
    name: card.name,
    kind: kindOf(card),
    cost: parseManaCost(card.mc),
    power: Number.isFinite(pow) ? pow : 0,
    haste: card.kw.includes("Haste"),
    source: "none",
    unmodelled: [],
  };
}

/**
 * Minimal compile for tests: one profile per distinct card (commanders first), library = profile indices
 * repeated by quantity, in deck order. No Oracle-text effects, combos or coverage.
 */
export function compileForTest(input: CommanderDeckInput): CompiledDeck {
  const profiles: CardProfile[] = input.commanders.map(testProfile);
  const library: number[] = [];
  for (const { card, qty } of input.cards) {
    const index = profiles.length;
    profiles.push(testProfile(card));
    for (let q = 0; q < qty; q++) library.push(index);
  }
  return {
    profiles,
    library: Uint16Array.from(library),
    commanders: input.commanders.map((_, i) => i),
    identity: colourMask(input.commanders.map((c) => c.ci).join("")),
    combos: [],
    coverage: { modelled: 0, textOnly: 0, unmodelled: [] },
    warnings: [],
  };
}

/** A compiled deck whose library is exactly the given cards (for tiny, fully known libraries). */
export function compileLibrary(cards: readonly CompactCard[]): CompiledDeck {
  return compileForTest({
    commanders: [simCard({ oid: "cmdr-1", name: "Test Commander 1", type: "Legendary Creature — Human" })],
    cards: cards.map((card) => ({ card, qty: 1 })),
  });
}
