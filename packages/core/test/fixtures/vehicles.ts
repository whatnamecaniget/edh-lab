/**
 * Vehicle and Spacecraft fixtures for CR 903.3. Except `syntheticCommanderCopter`, every card here is
 * a real card copied from the compact card data (`data` branch, cards.json.gz); `oid` is a stable
 * fixture id, not the real Scryfall oracle_id.
 */
import type { CompactCard } from "../../src/card.ts";
import { card, type Format, leg } from "./cards.ts";

const ETERNAL: readonly Format[] = ["commander", "oathbreaker", "duel", "vintage", "legacy"];
const MODERN: readonly Format[] = [...ETERNAL, "modern", "pioneer"];

export const weatherlight: CompactCard = card({
  name: "Weatherlight",
  mc: "{4}",
  mv: 4,
  type: "Legendary Artifact — Vehicle",
  text: "Flying\nWhenever Weatherlight deals combat damage to a player, look at the top five cards of your library. You may reveal a historic card from among them and put it into your hand. Put the rest on the bottom of your library in a random order. (Artifacts, legendaries, and Sagas are historic.)\nCrew 3",
  ci: "",
  kw: ["Flying", "Crew"],
  pow: "4",
  tou: "5",
  leg: leg([...MODERN, "brawl"]),
});

export const shuttlecraftGalileo: CompactCard = card({
  name: "Shuttlecraft Galileo",
  mc: "{3}{W}",
  mv: 4,
  type: "Legendary Artifact — Spacecraft",
  text: "Landfall — Whenever a land you control enters, create a 1/1 red Officer creature token.\nStation (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery. It's an artifact creature at 6+.)\n6+ | Flying\nWhenever Shuttlecraft Galileo attacks, up to seven target attacking creatures gain flying until end of turn.",
  ci: "W",
  kw: ["Station", "Landfall"],
  pow: "3",
  tou: "3",
  leg: leg(ETERNAL),
});

/** Legendary Spacecraft with no power/toughness box (it is only a creature at its top Station level). */
export const deepSpaceNine: CompactCard = card({
  name: "Deep Space 9",
  mc: "{9}",
  mv: 9,
  type: "Legendary Artifact — Spacecraft",
  text: "When Deep Space 9 enters and at the beginning of your upkeep, exile the top four cards of your library. Put all permanent cards exiled this way onto the battlefield.\nStation (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery.)\n9+ | Creatures you control get +3/+3.",
  ci: "",
  kw: ["Station"],
  leg: leg([...MODERN, "brawl", "standardbrawl", "standard"]),
});

/** Non-legendary Spacecraft with a power/toughness box. */
export const rescueSkiff: CompactCard = card({
  name: "Rescue Skiff",
  mc: "{5}{W}",
  mv: 6,
  type: "Artifact — Spacecraft",
  text: "When this Spacecraft enters, return target creature or enchantment card from your graveyard to the battlefield.\nStation (Tap another creature you control: Put charge counters equal to its power on this Spacecraft. Station only as a sorcery. It's an artifact creature at 10+.)\n10+ | Flying",
  ci: "W",
  kw: ["Station"],
  pow: "5",
  tou: "6",
  leg: leg([...MODERN, "brawl", "standardbrawl", "standard"]),
});

export const smugglersCopter: CompactCard = card({
  name: "Smuggler's Copter",
  mc: "{2}",
  mv: 2,
  type: "Artifact — Vehicle",
  text: "Flying\nWhenever this Vehicle attacks or blocks, you may draw a card. If you do, discard a card.\nCrew 1 (Tap any number of creatures you control with total power 1 or more: This Vehicle becomes an artifact creature until end of turn.)",
  ci: "",
  kw: ["Flying", "Crew"],
  pow: "3",
  tou: "3",
  leg: leg([...MODERN, "brawl"]),
});

/**
 * SYNTHETIC, not a real card: no non-legendary Vehicle in the real data says it can be your commander
 * (the only non-legendary "can be your commander" cards are Un/playtest cards such as The Mystery Raceway).
 * This is Smuggler's Copter plus the CR 903.3a sentence.
 */
export const syntheticCommanderCopter: CompactCard = card({
  name: "Synthetic Commander Copter",
  mc: "{2}",
  mv: 2,
  type: "Artifact — Vehicle",
  text: "Flying\nCrew 1\nSynthetic Commander Copter can be your commander.",
  ci: "",
  kw: ["Flying", "Crew"],
  pow: "3",
  tou: "3",
  leg: leg(ETERNAL),
});

/** Non-legendary land on the front, legendary Vehicle on the back. */
export const balambGarden: CompactCard = card({
  name: "Balamb Garden, SeeD Academy // Balamb Garden, Airborne",
  layout: "transform",
  mv: 0,
  type: "Land — Town // Legendary Artifact — Vehicle",
  text: "This land enters tapped.\n{T}: Add {G} or {U}.\n{5}{G}{U}, {T}: Transform this land. This ability costs {1} less to activate for each other Town you control.\n//\nFlying\nWhenever Balamb Garden attacks, draw a card.\nCrew 1 (Tap any number of creatures you control with total power 1 or more: This Vehicle becomes an artifact creature until end of turn.)",
  ci: "UG",
  colors: "",
  kw: ["Flying", "Transform", "Crew"],
  faces: [
    {
      name: "Balamb Garden, SeeD Academy",
      mc: "",
      type: "Land — Town",
      text: "This land enters tapped.\n{T}: Add {G} or {U}.\n{5}{G}{U}, {T}: Transform this land. This ability costs {1} less to activate for each other Town you control.",
      colors: "",
    },
    {
      name: "Balamb Garden, Airborne",
      mc: "",
      type: "Legendary Artifact — Vehicle",
      text: "Flying\nWhenever Balamb Garden attacks, draw a card.\nCrew 1 (Tap any number of creatures you control with total power 1 or more: This Vehicle becomes an artifact creature until end of turn.)",
      colors: "",
    },
  ],
  leg: leg([...MODERN, "brawl", "standardbrawl", "standard"]),
});

/** Legendary creature on the front, legendary Vehicle on the back: a commander via its front face. */
export const optimusPrime: CompactCard = card({
  name: "Optimus Prime, Hero // Optimus Prime, Autobot Leader",
  layout: "transform",
  mc: "{3}{U}{R}{W}",
  mv: 6,
  type: "Legendary Artifact Creature — Robot // Legendary Artifact — Vehicle",
  text: "More Than Meets the Eye {2}{U}{R}{W} (You may cast this card converted for {2}{U}{R}{W}.)\nAt the beginning of each end step, bolster 1. (Choose a creature with the least toughness among creatures you control and put a +1/+1 counter on it.)\nWhen Optimus Prime dies, return it to the battlefield converted under its owner's control.\n//\nLiving metal (During your turn, this Vehicle is also a creature.)\nTrample\nWhenever you attack, bolster 2. The chosen creature gains trample until end of turn. When that creature deals combat damage to a player this turn, convert Optimus Prime.",
  ci: "WUR",
  colors: "WUR",
  kw: ["Living metal", "Trample", "Convert", "More Than Meets the Eye", "Bolster"],
  pow: "4",
  tou: "8",
  faces: [
    {
      name: "Optimus Prime, Hero",
      mc: "{3}{U}{R}{W}",
      type: "Legendary Artifact Creature — Robot",
      text: "More Than Meets the Eye {2}{U}{R}{W} (You may cast this card converted for {2}{U}{R}{W}.)\nAt the beginning of each end step, bolster 1. (Choose a creature with the least toughness among creatures you control and put a +1/+1 counter on it.)\nWhen Optimus Prime dies, return it to the battlefield converted under its owner's control.",
      colors: "WUR",
    },
    {
      name: "Optimus Prime, Autobot Leader",
      mc: "",
      type: "Legendary Artifact — Vehicle",
      text: "Living metal (During your turn, this Vehicle is also a creature.)\nTrample\nWhenever you attack, bolster 2. The chosen creature gains trample until end of turn. When that creature deals combat damage to a player this turn, convert Optimus Prime.",
      colors: "WUR",
      ind: "WUR",
    },
  ],
  leg: leg(ETERNAL),
});
