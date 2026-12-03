import { describe, expect, it } from "vitest";
import type { CompactCard } from "../src/card.ts";
import { canBeCommander } from "../src/commander.ts";
import { type DeckEntry, validateCommanderDeck } from "../src/deck.ts";
import * as F from "./fixtures/cards.ts";
import * as V from "./fixtures/vehicles.ts";

/** Commander plus `basic` padded to 100 cards. */
function deck(
  commanders: CompactCard[],
  basic: CompactCard,
): { commanders: CompactCard[]; cards: DeckEntry[] } {
  return { commanders, cards: [{ card: basic, qty: 100 - commanders.length }] };
}

describe("canBeCommander: Vehicles and Spacecraft (real cards)", () => {
  it("CR 903.3: a legendary Vehicle can be a commander (Weatherlight, 4/5)", () => {
    expect(canBeCommander(V.weatherlight)).toBe(true);
  });

  it("CR 903.3: a non-legendary Vehicle cannot be a commander (Smuggler's Copter)", () => {
    expect(canBeCommander(V.smugglersCopter)).toBe(false);
  });

  it("CR 903.3a: a non-legendary Vehicle that says it can be your commander can be (synthetic card)", () => {
    expect(canBeCommander(V.syntheticCommanderCopter)).toBe(true);
  });

  it("CR 903.3: a legendary Spacecraft with a power/toughness box can be a commander (Shuttlecraft Galileo, 3/3)", () => {
    expect(canBeCommander(V.shuttlecraftGalileo)).toBe(true);
  });

  it("CR 903.3: a legendary Spacecraft without a power/toughness box cannot be a commander (Deep Space 9)", () => {
    expect(canBeCommander(V.deepSpaceNine)).toBe(false);
  });

  it("CR 903.3: a non-legendary Spacecraft with power/toughness cannot be a commander (Rescue Skiff)", () => {
    expect(canBeCommander(V.rescueSkiff)).toBe(false);
  });

  it("CR 712.6a / 903.3: a double-faced card is judged by its front face (land front, Vehicle back: not a commander)", () => {
    expect(canBeCommander(V.balambGarden)).toBe(false);
  });

  it("CR 903.3: a legendary creature front with a Vehicle back can be a commander (Optimus Prime)", () => {
    expect(canBeCommander(V.optimusPrime)).toBe(true);
  });
});

describe("validateCommanderDeck: Vehicle and Spacecraft commanders (real cards)", () => {
  it("CR 903.3: a legendary Vehicle leads a legal deck (Weatherlight, colourless)", () => {
    const r = validateCommanderDeck(deck([V.weatherlight], F.wastes));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("CR 903.4: a Spacecraft commander's colour identity applies (Shuttlecraft Galileo is W)", () => {
    const r = validateCommanderDeck(deck([V.shuttlecraftGalileo], F.plains));
    expect(r.ok).toBe(true);
    expect(r.stats.colourIdentity).toBe("W");
  });

  it("CR 903.3: a legendary Spacecraft without power/toughness is an invalid commander (Deep Space 9)", () => {
    const r = validateCommanderDeck(deck([V.deepSpaceNine], F.wastes));
    const issue = r.errors.find((i) => i.code === "INVALID_COMMANDER");
    expect(issue?.rule).toBe("903.3");
  });
});
