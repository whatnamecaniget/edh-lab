/**
 * The T-059 goldfish fixture deck (apps/web/e2e/goldfish.spec.ts: Atraxa, Sol Ring, Rhystic Study,
 * Counterspell, Llanowar Elves and 38 basics; 43 cards) run through the real goldfish engine, so the comparison
 * tests read a real `GoldfishReport`, not a hand-made one.
 */
import {
  type CommanderDeckInput,
  type CompactCard,
  compileDeck,
  type GoldfishReport,
  resolveOptions,
  runGoldfish,
  toReport,
} from "@edh-lab/core";

const card = (name: string, over: Partial<CompactCard> = {}): CompactCard => ({
  oid: `oid-${name}`,
  name,
  layout: "normal",
  mc: "",
  mv: 0,
  type: "Artifact",
  text: "",
  ci: "",
  colors: "",
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
  ...over,
});

const basic = (name: string, ci: string): CompactCard => card(name, { type: `Basic Land — ${name}`, ci });

export const ATRAXA = "Atraxa, Praetors' Voice";

export function t059Deck(): CommanderDeckInput {
  return {
    commanders: [
      card(ATRAXA, {
        mc: "{G}{W}{U}{B}",
        mv: 4,
        type: "Legendary Creature — Phyrexian Angel Horror",
        ci: "WUBG",
        colors: "WUBG",
        pow: "4",
        tou: "4",
      }),
    ],
    cards: [
      { card: card("Sol Ring", { mc: "{1}", mv: 1, text: "{T}: Add {C}{C}." }), qty: 1 },
      {
        card: card("Rhystic Study", { mc: "{2}{U}", mv: 3, type: "Enchantment", ci: "U", colors: "U" }),
        qty: 1,
      },
      { card: card("Counterspell", { mc: "{U}{U}", mv: 2, type: "Instant", ci: "U", colors: "U" }), qty: 1 },
      {
        card: card("Llanowar Elves", {
          mc: "{G}",
          mv: 1,
          type: "Creature — Elf Druid",
          ci: "G",
          colors: "G",
          text: "{T}: Add {G}.",
        }),
        qty: 1,
      },
      { card: basic("Forest", "G"), qty: 20 },
      { card: basic("Plains", "W"), qty: 6 },
      { card: basic("Island", "U"), qty: 6 },
      { card: basic("Swamp", "B"), qty: 6 },
    ],
  };
}

let cached: GoldfishReport | undefined;

/** 5,000 games, 10 turns, seed 1, three opponents (as Forge's calibration pod has). */
export function t059Report(): GoldfishReport {
  cached ??= toReport(
    runGoldfish(
      compileDeck(t059Deck()),
      resolveOptions({ games: 5000, seed: 1, maxTurns: 10, opponents: 3 }),
    ),
  );
  return cached;
}
