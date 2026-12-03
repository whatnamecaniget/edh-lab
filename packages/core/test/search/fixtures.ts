/**
 * Search fixtures: every rules fixture (values unchanged) plus prices and set codes, and three extra cards
 * that the search tests need (a `*` power, a vanilla creature, a modal DFC).
 */
import type { CompactCard } from "../../src/card.ts";
import { ALL_FIXTURES, card, FORMATS, leg } from "../fixtures/cards.ts";

const ETERNAL = ["commander", "oathbreaker", "duel", "vintage", "legacy", "predh"] as const;

export const tarmogoyf = card({
  name: "Tarmogoyf",
  mc: "{1}{G}",
  mv: 2,
  type: "Creature — Lhurgoyf",
  text: "Tarmogoyf's power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1.",
  ci: "G",
  pow: "*",
  tou: "1+*",
  leg: leg([...ETERNAL, "modern"]),
});

export const grizzlyBears = card({
  name: "Grizzly Bears",
  mc: "{1}{G}",
  mv: 2,
  type: "Creature — Bear",
  text: "",
  ci: "G",
  pow: "2",
  tou: "2",
  leg: leg(FORMATS),
});

export const shatterskull = card({
  name: "Shatterskull Smashing // Shatterskull, the Hammer Pass",
  layout: "modal_dfc",
  mc: "{X}{R}{R}",
  mv: 2,
  type: "Sorcery // Land",
  text: "Shatterskull Smashing deals X damage divided as you choose among up to two target creatures and/or planeswalkers. If X is 6 or more, Shatterskull Smashing deals twice X damage divided as you choose among them instead.\n//\nAs Shatterskull, the Hammer Pass enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {R}.",
  ci: "R",
  faces: [
    {
      name: "Shatterskull Smashing",
      mc: "{X}{R}{R}",
      type: "Sorcery",
      text: "Shatterskull Smashing deals X damage divided as you choose among up to two target creatures and/or planeswalkers. If X is 6 or more, Shatterskull Smashing deals twice X damage divided as you choose among them instead.",
      colors: "R",
    },
    {
      name: "Shatterskull, the Hammer Pass",
      mc: "",
      type: "Land",
      text: "As Shatterskull, the Hammer Pass enters, you may pay 3 life. If you don't, it enters tapped.\n{T}: Add {R}.",
      colors: "",
    },
  ],
  leg: leg([...ETERNAL, "modern", "pioneer"]),
});

/** Cheapest EUR price and default set per card name; cards not listed keep `eur: null, set: ""`. */
const PRINTS: Readonly<Record<string, { eur: number; set: string }>> = {
  "Sol Ring": { eur: 1.5, set: "cmm" },
  "Arcane Signet": { eur: 0.5, set: "cmm" },
  "Command Tower": { eur: 0.3, set: "cmm" },
  "Mana Crypt": { eur: 180, set: "cmm" },
  Cultivate: { eur: 0.4, set: "cmm" },
  "Rhystic Study": { eur: 35, set: "pcy" },
  "Cyclonic Rift": { eur: 25, set: "rtr" },
  "Smothering Tithe": { eur: 20, set: "rna" },
  "Lightning Bolt": { eur: 1.2, set: "2xm" },
  "Atraxa, Praetors' Voice": { eur: 8, set: "2xm" },
  "Birds of Paradise": { eur: 9, set: "2xm" },
  "Jace, the Mind Sculptor": { eur: 30, set: "2xm" },
  Counterspell: { eur: 1, set: "mh2" },
  "Swords to Plowshares": { eur: 2, set: "sta" },
  "Dockside Extortionist": { eur: 60, set: "c19" },
};

function withPrint(c: CompactCard): CompactCard {
  const p = PRINTS[c.name];
  return p ? { ...c, eur: p.eur, set: p.set } : c;
}

export const SEARCH_FIXTURES: readonly CompactCard[] = [
  ...ALL_FIXTURES,
  tarmogoyf,
  grizzlyBears,
  shatterskull,
].map(withPrint);
