import { describe, expect, it } from "vitest";
import {
  checkStateBasedActions,
  parseEnchant,
  type SbaPermanent,
  sbaTraitsFromCard,
} from "../../../src/rules/sba/index.ts";
import { pod } from "./helpers.ts";
import { REAL_CARDS, realCard } from "./real-cards.ts";

describe("parseEnchant (CR 702.5)", () => {
  it.each([
    ["Enchant creature", { target: "permanent", alternatives: [{ is: ["Creature"] }] }],
    [
      "Enchant land you control",
      { target: "permanent", alternatives: [{ is: ["Land"] }], controller: "you" },
    ],
    ["Enchant player", { target: "player" }],
    ["Enchant opponent", { target: "player", controller: "opponent" }],
    ["Enchant permanent", { target: "permanent", alternatives: [{ is: [] }] }],
    ["Enchant nonland permanent", { target: "permanent", alternatives: [{ is: [], not: ["Land"] }] }],
    [
      "Enchant artifact, creature, or planeswalker",
      {
        target: "permanent",
        alternatives: [{ is: ["Artifact"] }, { is: ["Creature"] }, { is: ["Planeswalker"] }],
      },
    ],
    [
      "Enchant creature an opponent controls",
      { target: "permanent", alternatives: [{ is: ["Creature"] }], controller: "opponent" },
    ],
    [
      "Enchant creature you don't control",
      { target: "permanent", alternatives: [{ is: ["Creature"] }], controller: "not-you" },
    ],
    [
      "Enchant red or green creature",
      { target: "permanent", alternatives: [{ is: ["Creature"], colorsAnyOf: "RG" }] },
    ],
    [
      "Enchant nonblack creature",
      { target: "permanent", alternatives: [{ is: ["Creature"], colorsNoneOf: "B" }] },
    ],
    [
      "Enchant non-Wall creature you control",
      { target: "permanent", alternatives: [{ is: ["Creature"], not: ["Wall"] }], controller: "you" },
    ],
    [
      "Enchant Forest or Plains",
      { target: "permanent", alternatives: [{ is: ["Forest"] }, { is: ["Plains"] }] },
    ],
    ["Enchant artifact creature", { target: "permanent", alternatives: [{ is: ["Artifact", "Creature"] }] }],
    [
      "Enchant basic land you control",
      { target: "permanent", alternatives: [{ is: ["Basic", "Land"] }], controller: "you" },
    ],
    ["Enchant tapped creature", { target: "permanent", alternatives: [{ is: ["Creature"], tapped: true }] }],
    [
      "Enchant artifact or non-Aura enchantment",
      { target: "permanent", alternatives: [{ is: ["Artifact"] }, { is: ["Enchantment"], not: ["Aura"] }] },
    ],
  ])("CR 702.5a: %s", (line, spec) => {
    expect(parseEnchant(line)).toEqual(spec);
  });

  it.each([
    "Enchant creature card in a graveyard",
    "Enchant instant or sorcery spell on the stack",
    "Enchant creature with power 3 or less",
    "Enchant two creatures",
    "Enchant zone",
  ])("CR 702.5a: '%s' is not parsed (left to the players)", (line) => {
    expect(parseEnchant(line)).toBeUndefined();
  });
});

describe("sbaTraitsFromCard on real cards", () => {
  it("CR 205.2 / 205.4: Atraxa's type line gives a legendary creature with printed toughness", () => {
    expect(sbaTraitsFromCard(realCard("Atraxa, Praetors' Voice"))).toMatchObject({
      name: "Atraxa, Praetors' Voice",
      types: ["Creature"],
      supertypes: ["Legendary"],
      toughness: 4,
      colors: "WUBG",
    });
  });

  it("CR 702.89a: Spider Umbra has umbra armor and enchant creature", () => {
    expect(sbaTraitsFromCard(realCard("Spider Umbra"))).toMatchObject({
      umbraArmor: true,
      enchant: [{ target: "permanent", alternatives: [{ is: ["Creature"] }] }],
    });
  });

  it("CR 702.5d: Curse of Opulence enchants a player; Overencumbered enchants an opponent", () => {
    expect(sbaTraitsFromCard(realCard("Curse of Opulence")).enchant).toEqual([{ target: "player" }]);
    expect(sbaTraitsFromCard(realCard("Overencumbered")).enchant).toEqual([
      { target: "player", controller: "opponent" },
    ]);
  });

  it("CR 702.5a: Animate Dead's enchant is reported as unparsed (manual)", () => {
    const t = sbaTraitsFromCard(realCard("Animate Dead"));
    expect(t.enchant).toBeUndefined();
    expect(t.enchantUnparsed).toEqual(["Enchant creature card in a graveyard"]);
  });

  it("CR 704.5r: Rasputin Dreamweaver can't have more than seven dream counters", () => {
    expect(sbaTraitsFromCard(realCard("Rasputin Dreamweaver")).counterLimits).toEqual({ dream: 7 });
  });

  it("CR 715.2d / 704.5s: Urza's Saga's final chapter is III; The Eldest Reborn's is III", () => {
    expect(sbaTraitsFromCard(realCard("Urza's Saga")).finalChapter).toBe(3);
    expect(sbaTraitsFromCard(realCard("The Eldest Reborn")).finalChapter).toBe(3);
  });

  it("CR 310.12: Invasion of Ikoria's front face is a Siege battle", () => {
    expect(sbaTraitsFromCard(realCard("Invasion of Ikoria // Zilortha, Apex of Ikoria"))).toMatchObject({
      name: "Invasion of Ikoria",
      types: ["Battle"],
      subtypes: ["Siege"],
    });
  });

  it("CR 306.5b: Elspeth's printed loyalty", () => {
    expect(sbaTraitsFromCard(realCard("Elspeth, Sun's Champion")).loyalty).toBe(4);
  });

  it("CR 704.5j: legend-rule exemptions on real cards", () => {
    expect(sbaTraitsFromCard(realCard("Sakashima of a Thousand Faces")).legendRuleExemption).toEqual({
      scope: "controller",
    });
    expect(sbaTraitsFromCard(realCard("Mirror Box")).legendRuleExemption).toEqual({ scope: "controller" });
    expect(sbaTraitsFromCard(realCard("Mirror Gallery")).legendRuleExemption).toEqual({ scope: "everyone" });
    expect(sbaTraitsFromCard(realCard("The Master, Multiplied")).legendRuleExemption).toEqual({
      scope: "controller",
      tokensOnly: true,
      filter: { is: ["Creature"] },
    });
    expect(sbaTraitsFromCard(realCard("Sliver Gravemother")).legendRuleExemption).toEqual({
      scope: "controller",
      filter: { is: ["Sliver"] },
    });
    expect(sbaTraitsFromCard(realCard("Cadric, Soul Kindler")).legendRuleExemption).toEqual({
      scope: "controller",
      tokensOnly: true,
    });
  });

  it("CR 704.5j: conditional exemptions (Brothers Yamazaki) are flagged for manual handling", () => {
    const t = sbaTraitsFromCard(realCard("Brothers Yamazaki"));
    expect(t.legendRuleExemption).toBeUndefined();
    expect(t.legendRuleExemptionUnparsed).toBe(true);
  });

  it("CR 702.179a: Momentum Breaker has start your engines!", () => {
    expect(sbaTraitsFromCard(realCard("Momentum Breaker")).startYourEngines).toBe(true);
  });

  it("CR 704.5k: Concordant Crossroads is a world enchantment", () => {
    expect(sbaTraitsFromCard(realCard("Concordant Crossroads")).supertypes).toEqual(["World"]);
  });

  it("CR 301.6: Darksteel Garrison is a Fortification; Sword of Fire and Ice is Equipment", () => {
    expect(sbaTraitsFromCard(realCard("Darksteel Garrison")).subtypes).toContain("Fortification");
    expect(sbaTraitsFromCard(realCard("Sword of Fire and Ice")).subtypes).toContain("Equipment");
  });

  it("CR 702.12b: printed indestructible is read from keywords (Darksteel Garrison has none itself)", () => {
    expect(sbaTraitsFromCard(realCard("Darksteel Mutation")).indestructible).toBeFalsy();
  });

  it("CR 702.5a: every Aura in the fixture set gets either a parsed spec or an unparsed line", () => {
    for (const c of REAL_CARDS) {
      const t = sbaTraitsFromCard(c);
      if (!t.subtypes.includes("Aura")) continue;
      expect((t.enchant?.length ?? 0) + (t.enchantUnparsed?.length ?? 0), c.name).toBeGreaterThan(0);
    }
  });

  it("CR 704.5m / 702.16c: a real Pacifism on True-Name Nemesis (protection from its controller's opponent) falls off", () => {
    const tnn = sbaTraitsFromCard(realCard("True-Name Nemesis"));
    const pacifism = sbaTraitsFromCard(realCard("Pacifism"));
    const creature: SbaPermanent = {
      id: "tnn",
      ...tnn,
      owner: "A",
      controller: "A",
      timestamp: 1,
      protectionFrom: ["player:B"],
    };
    const aura: SbaPermanent = {
      id: "pacifism",
      ...pacifism,
      owner: "B",
      controller: "B",
      timestamp: 2,
      attachedTo: { kind: "permanent", id: "tnn" },
    };
    expect(checkStateBasedActions(pod([creature, aura]))).toMatchObject([
      { kind: "put-into-graveyard", rule: "704.5m", permanent: "pacifism" },
    ]);
  });

  it("CR 704.5j: two real Atraxas under one controller trigger the legend rule", () => {
    const t = sbaTraitsFromCard(realCard("Atraxa, Praetors' Voice"));
    const a = (id: string, ts: number): SbaPermanent => ({
      id,
      ...t,
      owner: "A",
      controller: "A",
      timestamp: ts,
    });
    expect(checkStateBasedActions(pod([a("a1", 1), a("a2", 2)]))).toMatchObject([{ kind: "choose-legend" }]);
  });
});
