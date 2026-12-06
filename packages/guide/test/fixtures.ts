/** Small card, deck and guide fixtures for the guide writer tests. */
import type { CompactCard, GauntletDeck, Guide } from "@edh-lab/core";
import type { ForgeRequest } from "@edh-lab/forge-runner/run";

let n = 0;
export function card(name: string, over: Partial<CompactCard> = {}): CompactCard {
  n += 1;
  return {
    oid: `oid-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    name,
    layout: "normal",
    mc: "{1}",
    mv: 1,
    type: "Artifact",
    text: "",
    ci: "",
    colors: "",
    kw: [],
    leg: { commander: "legal" },
    eur: 0.1 + n / 1000,
    img: "",
    set: "tst",
    ...over,
  };
}

export const COMMANDER = card("Atraxa, Praetors' Voice", {
  type: "Legendary Creature — Phyrexian Angel Horror",
  mc: "{G}{W}{U}{B}",
  mv: 4,
  ci: "WUBG",
  colors: "WUBG",
  pow: "4",
  tou: "4",
});
export const SOL_RING = card("Sol Ring", { text: "{T}: Add {C}{C}." });
export const RHYSTIC = card("Rhystic Study", { ci: "U", colors: "U", type: "Enchantment", mc: "{2}{U}" });
export const FOREST = card("Forest", { type: "Basic Land — Forest", mc: "", mv: 0, text: "({T}: Add {G}.)" });
export const COUNTERSPELL = card("Counterspell", { ci: "U", colors: "U", type: "Instant", mc: "{U}{U}" });

/** Every card in cards.json.gz for the tests (Counterspell is real but not in the deck). */
export const CARDS: CompactCard[] = [COMMANDER, SOL_RING, RHYSTIC, FOREST, COUNTERSPELL];

const ref = (c: CompactCard) => ({ oid: c.oid, name: c.name });

export const DECK: GauntletDeck = {
  id: "deck-1",
  name: "Atraxa counters",
  legal: false,
  bracket: 3,
  power: 6,
  commanders: [ref(COMMANDER)],
  cards: [
    { ...ref(SOL_RING), qty: 1 },
    { ...ref(RHYSTIC), qty: 1 },
    { ...ref(FOREST), qty: 30 },
  ],
  unmatched: [],
};

/** commanders + cards: 1 + 1 + 1 + 30 */
export const CARD_COUNT = 33;

export function request(decks: GauntletDeck[] = [DECK]): ForgeRequest {
  return {
    schema: 1,
    games: 8,
    opponents: "archetypes",
    gauntlet: { app: "edh-lab", kind: "gauntlet", schema: 1, exportedAt: "2026-12-06T00:00:00Z", decks },
  };
}

const para = (text: string) => [{ text }];

export function guide(over: Partial<Guide> = {}): Guide {
  return {
    schema: 1,
    commanders: [COMMANDER.name],
    colourIdentity: "WUBG",
    cardCount: CARD_COUNT,
    planSummary: para("Ramp with [[Sol Ring]], then draw with [[Rhystic Study]]."),
    openingHands: para("Keep hands with three lands and [[Sol Ring]]."),
    mulligan: para("Mulligan hands with fewer than two lands."),
    turnByTurn: [{ turn: 1, text: "Play a land and [[Sol Ring]]." }],
    combos: [],
    matchups: [{ opponent: "Control", text: "Expect [[Counterspell]]; bait it with [[Rhystic Study]]." }],
    mistakes: para("Do not cast Atraxa into open mana."),
    ...over,
  };
}

/** A guide that names an invented card. */
export const BAD_GUIDE = guide({ planSummary: para("Win with [[Sol Rign]] and [[Llanowar Elfs]].") });
