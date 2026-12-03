export type Pip = "w" | "u" | "b" | "r" | "g";

export interface ShowcaseCard {
  name: string;
  type: string;
  colors: Pip[];
}

export function scryfallImage(name: string): string {
  return `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=normal`;
}

/** Five well-known commanders, one per colour plus a multicolour centrepiece. */
export const showcase: ShowcaseCard[] = [
  {
    name: "Edgar Markov",
    type: "Legendary Creature, Vampire Knight",
    colors: ["w", "b", "r"],
  },
  {
    name: "Muldrotha, the Gravetide",
    type: "Legendary Creature, Elemental Avatar",
    colors: ["u", "b", "g"],
  },
  {
    name: "Atraxa, Praetors' Voice",
    type: "Legendary Creature, Phyrexian Angel Horror",
    colors: ["w", "u", "b", "g"],
  },
  {
    name: "Korvold, Fae-Cursed King",
    type: "Legendary Creature, Dragon Noble",
    colors: ["b", "r", "g"],
  },
  {
    name: "Krenko, Mob Boss",
    type: "Legendary Creature, Goblin Warrior",
    colors: ["r"],
  },
];
