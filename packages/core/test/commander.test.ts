import { describe, expect, it } from "vitest";
import {
  canBeCommander,
  combinedColourIdentity,
  isBackground,
  isTimeLordDoctor,
  partnerAbilities,
  validateCommanderPair,
} from "../src/commander.ts";
import * as F from "./fixtures/cards.ts";

describe("canBeCommander", () => {
  it("CR 903.3: a legendary creature card can be a commander (Atraxa)", () => {
    expect(canBeCommander(F.atraxa)).toBe(true);
  });

  it("CR 903.3: a legendary creature with mana cost {0} can be a commander (Rograkh)", () => {
    expect(canBeCommander(F.rograkh)).toBe(true);
  });

  it("CR 903.3: a non-legendary creature cannot be a commander (Birds of Paradise)", () => {
    expect(canBeCommander(F.birdsOfParadise)).toBe(false);
  });

  it("CR 903.3: a non-legendary double-faced creature cannot be a commander (Delver of Secrets)", () => {
    expect(canBeCommander(F.delver)).toBe(false);
  });

  it("CR 903.3: a legendary planeswalker without 'can be your commander' cannot be a commander (Jace)", () => {
    expect(canBeCommander(F.jaceTheMindSculptor)).toBe(false);
  });

  it("CR 903.3a: a planeswalker that says it can be your commander can be (Teferi, Temporal Archmage)", () => {
    expect(canBeCommander(F.teferiTemporalArchmage)).toBe(true);
  });

  it("CR 903.3a: Tevesh Szat, Doom of Fools can be your commander", () => {
    expect(canBeCommander(F.teveshSzat)).toBe(true);
  });

  it("CR 903.3: Grist is a legendary creature card outside the battlefield, so it can be a commander", () => {
    expect(canBeCommander(F.grist)).toBe(true);
  });

  it("CR 903.3: a Background on its own cannot be a commander (Raised by Giants)", () => {
    expect(canBeCommander(F.raisedByGiants)).toBe(false);
  });

  it("CR 903.3: a legendary Vehicle card can be a commander", () => {
    const vehicle = {
      ...F.solRing,
      name: "Test Legendary Vehicle",
      type: "Legendary Artifact — Vehicle",
      pow: "4",
      tou: "4",
    };
    expect(canBeCommander(vehicle)).toBe(true);
    expect(canBeCommander({ ...vehicle, type: "Artifact — Vehicle" })).toBe(false);
  });

  it("CR 903.3: a legendary Spacecraft can be a commander only with a power/toughness box", () => {
    const spacecraft = {
      ...F.solRing,
      name: "Test Spacecraft",
      type: "Legendary Artifact — Spacecraft",
      pow: "5",
      tou: "5",
    };
    const { pow: _p, tou: _t, ...noBox } = spacecraft;
    expect(canBeCommander(spacecraft)).toBe(true);
    expect(canBeCommander(noBox)).toBe(false);
  });

  it("CR 903.3: a non-creature land cannot be a commander (Command Tower)", () => {
    expect(canBeCommander(F.commandTower)).toBe(false);
  });
});

describe("partner abilities", () => {
  it("CR 702.124h: plain Partner is read from rules text, not reminder text", () => {
    expect(partnerAbilities(F.thrasios)).toEqual([{ kind: "partner" }]);
    expect(partnerAbilities(F.atraxa)).toEqual([]);
  });

  it("CR 702.124j: 'Partner with [name]' records the named partner", () => {
    expect(partnerAbilities(F.pir)).toEqual([{ kind: "partnerWith", name: "Toothy, Imaginary Friend" }]);
  });

  it("CR 702.124k / 702.124m: Backgrounds and Time Lord Doctors are recognised from the type line", () => {
    expect(isBackground(F.raisedByGiants)).toBe(true);
    expect(isBackground(F.wilson)).toBe(false);
    expect(isTimeLordDoctor(F.tenthDoctor)).toBe(true);
    expect(isTimeLordDoctor(F.roseTyler)).toBe(false);
  });
});

describe("validateCommanderPair", () => {
  it("CR 702.124h: any two cards with plain Partner can be paired (Thrasios + Tymna)", () => {
    const r = validateCommanderPair(F.thrasios, F.tymna);
    expect(r.ok).toBe(true);
    expect(r.rule).toBe("702.124h");
  });

  it("CR 702.124h: Partner pairs a colour-indicator commander (Rograkh + Thrasios)", () => {
    expect(validateCommanderPair(F.rograkh, F.thrasios).ok).toBe(true);
  });

  it("CR 702.124h: Partner pairs a planeswalker that can be your commander (Tevesh Szat + Tymna)", () => {
    expect(validateCommanderPair(F.teveshSzat, F.tymna).ok).toBe(true);
  });

  it("CR 702.124h: a partner cannot pair with a card without a partner ability (Thrasios + Atraxa)", () => {
    const r = validateCommanderPair(F.thrasios, F.atraxa);
    expect(r.ok).toBe(false);
  });

  it("CR 702.124j: 'Partner with' pairs the two named cards in either order (Pir + Toothy)", () => {
    expect(validateCommanderPair(F.pir, F.toothy).ok).toBe(true);
    const r = validateCommanderPair(F.toothy, F.pir);
    expect(r.ok).toBe(true);
    expect(r.rule).toBe("702.124j");
  });

  it("CR 702.124f: 'Partner with' does not combine with plain Partner (Pir + Thrasios)", () => {
    const r = validateCommanderPair(F.pir, F.thrasios);
    expect(r.ok).toBe(false);
    expect(r.rule).toBe("702.124f");
  });

  it("CR 702.124j: 'Partner with' only allows the named card", () => {
    const fakeToothy = { ...F.toothy, name: "Toothy's Cousin" };
    const r = validateCommanderPair(F.pir, fakeToothy);
    expect(r.ok).toBe(false);
    expect(r.rule).toBe("702.124j");
  });

  it("CR 702.124i: two 'Partner—Friends forever' cards can be paired (Wernog + Hargilde)", () => {
    const r = validateCommanderPair(F.wernog, F.hargilde);
    expect(r.ok).toBe(true);
    expect(r.rule).toBe("702.124i");
  });

  it("CR 702.124i: the older printed 'Friends forever' wording is the same ability", () => {
    const oldWording = {
      ...F.hargilde,
      text: F.hargilde.text.replace(
        /^Partner—Friends forever.*$/m,
        "Friends forever (You can have two commanders if both have friends forever.)",
      ),
    };
    expect(oldWording.text).toMatch(/^Friends forever/m);
    expect(validateCommanderPair(F.wernog, oldWording).ok).toBe(true);
  });

  it("CR 702.124f: Friends forever does not combine with Partner (Wernog + Tymna)", () => {
    const r = validateCommanderPair(F.wernog, F.tymna);
    expect(r.ok).toBe(false);
    expect(r.rule).toBe("702.124f");
  });

  it("CR 702.124i: 'Partner—[text]' pairs only with the same text", () => {
    const survivorA = {
      ...F.thrasios,
      name: "Survivor A",
      text: "Partner—Survivors (You can have two commanders if both have this ability.)",
    };
    const survivorB = {
      ...F.tymna,
      name: "Survivor B",
      text: "Partner—Survivors (You can have two commanders if both have this ability.)",
    };
    const fatherSon = {
      ...F.tymna,
      name: "Father C",
      text: "Partner—Father & son (You can have two commanders if both have this ability.)",
    };
    expect(validateCommanderPair(survivorA, survivorB).ok).toBe(true);
    expect(validateCommanderPair(survivorA, fatherSon).ok).toBe(false);
  });

  it("CR 702.124k: Choose a Background pairs with a Background (Wilson + Raised by Giants)", () => {
    const r = validateCommanderPair(F.wilson, F.raisedByGiants);
    expect(r.ok).toBe(true);
    expect(r.rule).toBe("702.124k");
    expect(validateCommanderPair(F.raisedByGiants, F.wilson).ok).toBe(true);
  });

  it("CR 702.124k: a Background needs a commander with Choose a Background (Thrasios + Raised by Giants)", () => {
    expect(validateCommanderPair(F.thrasios, F.raisedByGiants).ok).toBe(false);
  });

  it("CR 702.124k: Choose a Background does not pair with a non-Background (Wilson + Atraxa)", () => {
    expect(validateCommanderPair(F.wilson, F.atraxa).ok).toBe(false);
  });

  it("CR 702.124m: Doctor's companion pairs with a Time Lord Doctor (Rose Tyler + The Tenth Doctor)", () => {
    const r = validateCommanderPair(F.roseTyler, F.tenthDoctor);
    expect(r.ok).toBe(true);
    expect(r.rule).toBe("702.124m");
    expect(validateCommanderPair(F.tenthDoctor, F.roseTyler).ok).toBe(true);
  });

  it("CR 702.124m: Doctor's companion does not pair with a non-Doctor (Rose Tyler + Atraxa)", () => {
    expect(validateCommanderPair(F.roseTyler, F.atraxa).ok).toBe(false);
  });

  it("CR 702.124m: a Doctor without a companion cannot pair with another legend (The Tenth Doctor + Atraxa)", () => {
    expect(validateCommanderPair(F.tenthDoctor, F.atraxa).ok).toBe(false);
  });

  it("CR 702.124m: the Doctor must have no creature types other than Time Lord Doctor", () => {
    const humanDoctor = {
      ...F.tenthDoctor,
      type: "Legendary Creature — Human Time Lord Doctor",
    };
    expect(isTimeLordDoctor(humanDoctor)).toBe(false);
    expect(validateCommanderPair(F.roseTyler, humanDoctor).ok).toBe(false);
  });

  it("CR 903.5b: the same card cannot be both commanders (Thrasios + Thrasios)", () => {
    const r = validateCommanderPair(F.thrasios, F.thrasios);
    expect(r.ok).toBe(false);
    expect(r.rule).toBe("903.5b");
  });

  it("CR 903.3: both partners must be able to be commanders", () => {
    const partnerNonLegend = { ...F.birdsOfParadise, text: "Flying\nPartner" };
    expect(validateCommanderPair(F.thrasios, partnerNonLegend).ok).toBe(false);
  });
});

describe("combinedColourIdentity", () => {
  it("CR 702.124c: two partners use their combined colour identity (Thrasios + Tymna = WUBG)", () => {
    expect(combinedColourIdentity([F.thrasios, F.tymna])).toBe("WUBG");
  });

  it("CR 702.124c: Rose Tyler + The Tenth Doctor = WUR", () => {
    expect(combinedColourIdentity([F.roseTyler, F.tenthDoctor])).toBe("WUR");
  });

  it("CR 903.4: a single commander's identity is its own (Wilson + Raised by Giants = G)", () => {
    expect(combinedColourIdentity([F.wilson])).toBe("G");
    expect(combinedColourIdentity([F.wilson, F.raisedByGiants])).toBe("G");
  });
});
