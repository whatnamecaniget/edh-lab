import { describe, expect, it } from "vitest";
import {
  type ManaAbility,
  parseManaAbilityLine,
  parseManaSource,
  parseProduction,
  tokenManaSource,
} from "../../../src/rules/mana/index.ts";
import { MANA } from "../../../src/sim/types.ts";
import { real } from "./fixtures.ts";

const { W, U, B, R, G, C } = MANA;
const ANY = W | U | B | R | G;
const abilities = (name: string): readonly ManaAbility[] => parseManaSource(real(name)).abilities;

describe("mana abilities of real lands and rocks", () => {
  it("CR 305.6: basic land types give their intrinsic mana ability (Forest, Watery Grave, Bayou, Raffine's Tower)", () => {
    expect(abilities("Forest").map((a) => a.produces)).toEqual([{ kind: "fixed", units: [G] }]);
    expect(abilities("Watery Grave").map((a) => a.produces)).toEqual([
      { kind: "fixed", units: [U] },
      { kind: "fixed", units: [B] },
    ]);
    expect(abilities("Bayou")).toHaveLength(2);
    expect(abilities("Raffine's Tower")).toHaveLength(3);
  });

  it("CR 305.6: a shock land may enter tapped; the parser flags it", () => {
    expect(parseManaSource(real("Overgrown Tomb")).entersTapped).toBe("maybe");
    expect(parseManaSource(real("Arcane Sanctum")).entersTapped).toBe("always");
  });

  it("CR 106.1b: Wastes and Sol Ring make colourless mana", () => {
    expect(abilities("Wastes")[0]?.produces).toEqual({ kind: "fixed", units: [C] });
    expect(abilities("Sol Ring")[0]?.produces).toEqual({ kind: "fixed", units: [C, C] });
  });

  it("CR 903.4: Command Tower and Arcane Signet make mana of the commander's colour identity", () => {
    for (const n of ["Command Tower", "Arcane Signet", "Commander's Sphere", "Path of Ancestry"])
      expect(abilities(n)[0]?.produces, n).toEqual({ kind: "identity", amount: 1 });
  });

  it("CR 107.4e: filter lands take a hybrid cost and make two mana, each of either colour", () => {
    const gate = abilities("Mystic Gate");
    expect(gate[0]?.produces).toEqual({ kind: "fixed", units: [C] });
    expect(gate[1]?.manaCost?.pips).toEqual([W | U]);
    expect(gate[1]?.produces).toEqual({ kind: "fixed", units: [W | U, W | U] });
    expect(abilities("Graven Cairns")[1]?.produces).toEqual({ kind: "fixed", units: [B | R, B | R] });
  });

  it("CR 602.1: Signets and Darkwater Catacombs cost {1} and make two coloured mana", () => {
    for (const n of ["Dimir Signet", "Darkwater Catacombs"]) {
      const a = abilities(n)[0];
      expect(a?.manaCost?.generic, n).toBe(1);
      expect(a?.produces, n).toEqual({ kind: "fixed", units: [U, B] });
    }
  });

  it("CR 602.1a: Talismans and pain lands: {C} free; colours deal 1 damage, after the colon, so an effect not a cost", () => {
    for (const n of ["Talisman of Dominance", "Underground River"]) {
      const [free, pain] = abilities(n);
      expect(free?.produces).toEqual({ kind: "fixed", units: [C] });
      expect(free?.damage).toBeUndefined();
      expect(pain?.produces).toEqual({ kind: "fixed", units: [U | B] });
      expect(pain?.damage).toBe(1);
    }
    expect(abilities("Ancient Tomb")[0]?.damage).toBe(2);
    expect(parseManaSource(real("City of Brass")).damageWhenTapped).toBe(1);
  });

  it("CR 119.4: Mana Confluence pays 1 life as a cost", () => {
    expect(abilities("Mana Confluence")[0]).toMatchObject({ tap: true, life: 1, produces: { units: [ANY] } });
  });

  it("CR 111.10a: Treasure taps and sacrifices itself for any colour; Lotus Petal and Mox Diamond", () => {
    expect(tokenManaSource("Treasure").abilities[0]).toMatchObject({
      tap: true,
      sacrificeSelf: true,
      produces: { kind: "fixed", units: [ANY] },
    });
    expect(abilities("Lotus Petal")[0]).toMatchObject({ sacrificeSelf: true, produces: { units: [ANY] } });
    expect(abilities("Mox Diamond")[0]).toMatchObject({ tap: true, produces: { units: [ANY] } });
  });

  it("CR 111.10c: a Gold token sacrifices without tapping", () => {
    expect(tokenManaSource("Gold").abilities[0]).toMatchObject({ tap: false, sacrificeSelf: true });
  });

  it("CR 111.10b: a Food token makes no mana", () => {
    expect(tokenManaSource("Food").abilities).toEqual([]);
  });

  it("CR 111.10h: Powerstone mana can't be spent on nonartifact spells", () => {
    expect(tokenManaSource("Powerstone").abilities[0]?.restriction?.code).toBe("artifact");
  });

  it("CR 106.6: spending restrictions are read (Jeweled Lotus, Pillar of the Paruns, Plaza of Heroes)", () => {
    expect(abilities("Jeweled Lotus")[0]).toMatchObject({
      sacrificeSelf: true,
      produces: { kind: "oneType", amount: 3, mask: ANY },
      restriction: { code: "commander" },
    });
    expect(abilities("Pillar of the Paruns")[0]?.restriction?.code).toBe("multicoloured");
    expect(abilities("Plaza of Heroes")[1]?.restriction?.code).toBe("legendary");
  });

  it("CR 106.7: lands that make what other lands could produce (Exotic Orchard, Reflecting Pool, Fellwar Stone)", () => {
    expect(abilities("Exotic Orchard")[0]?.produces).toEqual({
      kind: "landTypes",
      whose: "opponents",
      coloursOnly: true,
    });
    expect(abilities("Reflecting Pool")[0]?.produces).toEqual({
      kind: "landTypes",
      whose: "you",
      coloursOnly: false,
    });
    expect(abilities("Fellwar Stone")[0]?.produces.kind).toBe("landTypes");
  });

  it("CR 106.1a: 'three mana of any one color' is one type for all three (Gilded Lotus)", () => {
    expect(abilities("Gilded Lotus")[0]?.produces).toEqual({ kind: "oneType", amount: 3, mask: ANY });
    expect(parseProduction("five mana in any combination of colors")).toEqual({
      kind: "fixed",
      units: [ANY, ANY, ANY, ANY, ANY],
    });
  });

  it("CR 107.5: Crystal Vein has a plain {T} ability and a sacrifice ability for {C}{C}", () => {
    const [a, b] = abilities("Crystal Vein");
    expect(a).toMatchObject({ tap: true, produces: { units: [C] } });
    expect(b).toMatchObject({ tap: true, sacrificeSelf: true, produces: { units: [C, C] } });
  });

  it("CR 302.6: creatures with {T} mana abilities (Llanowar Elves, Birds of Paradise, Dryad Arbor)", () => {
    expect(abilities("Llanowar Elves")[0]).toMatchObject({ tap: true, produces: { units: [G] } });
    expect(abilities("Birds of Paradise")[0]).toMatchObject({ tap: true, produces: { units: [ANY] } });
    expect(abilities("Dryad Arbor")[0]).toMatchObject({ tap: true, produces: { units: [G] } });
  });

  it("CR 107.4h: snow permanents are marked (Snow-Covered Swamp, Coldsteel Heart)", () => {
    expect(parseManaSource(real("Snow-Covered Swamp")).snow).toBe(true);
    expect(parseManaSource(real("Coldsteel Heart"))).toMatchObject({
      snow: true,
      entersTapped: "always",
      abilities: [{ produces: { kind: "chosenColour", amount: 1 } }],
    });
  });

  it("CR 605.1a: fetch lands search the library: no mana ability (Polluted Delta, Prismatic Vista)", () => {
    for (const n of ["Polluted Delta", "Prismatic Vista"]) {
      expect(parseManaSource(real(n)).abilities, n).toEqual([]);
      expect(parseManaSource(real(n)).manual, n).toEqual([]);
    }
  });

  it("CR 605.1a: Cabal Coffers and Nykthos make an amount the parser can't read: manual", () => {
    expect(parseManaSource(real("Cabal Coffers"))).toMatchObject({ abilities: [], manual: [{}] });
    const nykthos = parseManaSource(real("Nykthos, Shrine to Nyx"));
    expect(nykthos.abilities).toHaveLength(1);
    expect(nykthos.manual).toHaveLength(1);
  });

  it("CR 605.5a: an ability with a target is not a mana ability (Deathrite Shaman)", () => {
    expect(parseManaSource(real("Deathrite Shaman")).abilities).toEqual([]);
  });

  it("CR 605.5b: a spell that adds mana is not a mana ability (Dark Ritual)", () => {
    const p = parseManaSource(real("Dark Ritual"));
    expect(p.abilities).toEqual([]);
    expect(p.manual[0]?.reason).toMatch(/605\.5b/);
  });

  it("CR 605.1a: loyalty abilities are not mana abilities", () => {
    expect(parseManaAbilityLine("+1: Add {R}{R}.")).toBeUndefined();
  });

  it("CR 605.1a: other costs are kept and not paid automatically (Phyrexian Altar, Simian Spirit Guide, Lion's Eye Diamond)", () => {
    expect(abilities("Phyrexian Altar")[0]?.otherCosts).toEqual([
      { kind: "sacrifice", what: "a creature", count: 1 },
    ]);
    expect(abilities("Simian Spirit Guide")[0]?.zone).toBe("hand");
    expect(abilities("Lion's Eye Diamond")[0]?.otherCosts).toEqual([
      { kind: "discard", what: "hand", count: 0 },
    ]);
  });

  it("CR 602.1b: activation instructions ('Activate only if') are kept (Tainted Field); unread 'instead' text is noted (Urza's Tower)", () => {
    expect(abilities("Tainted Field")[1]?.condition).toBe("Activate only if you control a Swamp.");
    expect(abilities("Urza's Tower")[0]?.unmodelled).toMatch(/instead/);
  });

  it("CR 602.1a: removing counters is part of the activation cost (Gemstone Mine)", () => {
    expect(abilities("Gemstone Mine")[0]?.removeCounters).toEqual({ counter: "mining", count: 1 });
  });

  it("CR 106.1a: Thriving lands make their colour or the chosen one; Relic of Sauron any mix of {U}, {B}, {R}", () => {
    const thriving = parseManaSource(real("Thriving Grove"));
    expect(thriving.entersTapped).toBe("always");
    expect(thriving.abilities[0]?.produces).toEqual({ kind: "chosenColour", amount: 1, plus: G });
    expect(abilities("Relic of Sauron")[0]?.produces).toEqual({
      kind: "fixed",
      units: [U | B | R, U | B | R],
    });
  });

  it("CR 605.1a: mana 'for each' creature is left manual (Gaea's Cradle)", () => {
    expect(parseManaSource(real("Gaea's Cradle"))).toMatchObject({ abilities: [], manual: [{}] });
  });

  it("CR 106.1: alternatives that are not every combination stay options", () => {
    expect(parseProduction("{R}{G} or {G}{G}")).toEqual({
      kind: "options",
      options: [
        [R, G],
        [G, G],
      ],
    });
  });
});
