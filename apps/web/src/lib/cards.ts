export type Pip = "w" | "u" | "b" | "r" | "g";

export interface ShowcaseCard {
  name: string;
  type: string;
  colors: Pip[];
  /** Direct cards.scryfall.io image (no API redirect), 488x680. */
  image: string;
}

export function scryfallImage(name: string): string {
  return `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=normal`;
}

/** Five well-known commanders, one per colour plus a multicolour centrepiece. */
export const showcase: ShowcaseCard[] = [
  {
    name: "Edgar Markov",
    image: "https://cards.scryfall.io/normal/front/a/5/a577ba08-0aa8-45be-aa83-d5078770127c.jpg?1783908078",
    type: "Legendary Creature, Vampire Knight",
    colors: ["w", "b", "r"],
  },
  {
    name: "Muldrotha, the Gravetide",
    image: "https://cards.scryfall.io/normal/front/7/0/705b4d97-2f50-47f7-9053-d748f4337553.jpg?1783904538",
    type: "Legendary Creature, Elemental Avatar",
    colors: ["u", "b", "g"],
  },
  {
    name: "Atraxa, Praetors' Voice",
    image: "https://cards.scryfall.io/normal/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.jpg?1783930136",
    type: "Legendary Creature, Phyrexian Angel Horror",
    colors: ["w", "u", "b", "g"],
  },
  {
    name: "Korvold, Fae-Cursed King",
    image: "https://cards.scryfall.io/normal/front/6/0/607c1793-8e5a-4ebf-87c6-7f9c99bbd29a.jpg?1783906027",
    type: "Legendary Creature, Dragon Noble",
    colors: ["b", "r", "g"],
  },
  {
    name: "Krenko, Mob Boss",
    image: "https://cards.scryfall.io/normal/front/8/2/824b2d73-2151-4e5e-9f05-8f63e2bdcaa9.jpg?1783909065",
    type: "Legendary Creature, Goblin Warrior",
    colors: ["r"],
  },
];
