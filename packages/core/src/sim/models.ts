/**
 * Hand models for cards whose Oracle-text profile (profile.ts) is wrong or empty in a goldfish game, usually
 * because the effect depends on opponents. A model's fields replace the text profile's fields; `note` states
 * the goldfish assumption in one plain sentence. Keys are oracle ids. T-051 seeds three entries; T-057 fills
 * the top ~300 cards.
 */
import { type CardProfile, MANA } from "./types.ts";

/** Any colour (a Treasure's mana). The payment solver only ever asks for identity colours. */
const ANY = MANA.W | MANA.U | MANA.B | MANA.R | MANA.G;

/** A hand model: any `CardProfile` behaviour fields, plus the goldfish assumption it makes. */
export type CardModel = Partial<Omit<CardProfile, "oid" | "name" | "cost" | "source">> & { note: string };

export const HAND_MODELS: Readonly<Record<string, CardModel>> = {
  // Rhystic Study
  "53236dd7-845a-444c-96d5-f41ed7325d8f": {
    draw: { onCast: 0, perTurn: 1 },
    note: "One card per turn: assumes one opponent declines to pay per turn.",
  },
  // Smothering Tithe
  "153376c9-dffd-458c-8ce3-a4c8269bc4e9": {
    mana: { amount: 1, colours: ANY, sick: true, once: false },
    note: "One Treasure per turn from the next turn on: assumes one opponent declines to pay for one draw per turn.",
  },
  // Exploration
  "0c2841bb-038c-4fbf-8360-bc0a1522b58d": {
    extraLandDrops: 1,
    note: "One extra land drop per turn.",
  },
};
