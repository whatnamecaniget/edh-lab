import { describe, expect, it } from "vitest";
import {
  type CombatBoard,
  combatCreatureFromCard,
  combatProfileFromCard,
  combatProfileFromText,
  resolveCombatDamage,
  validateAttackers,
  validateBlockers,
} from "../../../src/rules/combat/index.ts";
import { attack, block, POD, player } from "./helpers.ts";
import { real } from "./real-cards.fixture.ts";

const profile = (name: string) => combatProfileFromCard(real(name));

describe("combat profile from real oracle text", () => {
  it("CR 702.9a + 702.20a: Serra Angel has flying and vigilance", () => {
    expect(profile("Serra Angel").keywords).toEqual(["flying", "vigilance"]);
  });

  it("CR 702.16a: Akroma, Angel of Wrath: five keywords and protection from black and from red", () => {
    const p = profile("Akroma, Angel of Wrath");
    expect(p.keywords).toEqual(["flying", "first strike", "trample", "haste", "vigilance"]);
    expect(p.protection).toEqual([
      { kind: "colour", colour: "B" },
      { kind: "colour", colour: "R" },
    ]);
  });

  it("CR 702.16a: Baneslayer Angel has protection from Demons and from Dragons (creature types)", () => {
    expect(profile("Baneslayer Angel").protection).toEqual([
      { kind: "type", type: "Demon" },
      { kind: "type", type: "Dragon" },
    ]);
  });

  it("CR 509.1b: Questing Beast can't be blocked by creatures with power 2 or less; its prevention rule is manual", () => {
    const p = profile("Questing Beast");
    expect(p.cantBeBlockedByPowerAtMost).toBe(2);
    expect(p.keywords).toEqual(["deathtouch", "haste", "vigilance"]);
    expect(p.manual).toEqual([
      "Combat damage that would be dealt by creatures you control can't be prevented.",
    ]);
  });

  it("CR 508.1d: Goblin Brigand and Juggernaut attack each combat if able; Juggernaut can't be blocked by Walls", () => {
    expect(profile("Goblin Brigand").mustAttack).toBe(true);
    const j = profile("Juggernaut");
    expect(j.mustAttack).toBe(true);
    expect(j.cantBeBlockedByTypes).toEqual(["Wall"]);
    expect(profile("Stromkirk Noble").cantBeBlockedByTypes).toEqual(["Human"]);
  });

  it("CR 509.1b: Bloodghast can't block; its conditional haste is left for manual resolution", () => {
    const p = profile("Bloodghast");
    expect(p.cantBlock).toBe(true);
    expect(p.keywords).toEqual([]);
    expect(p.manual).toEqual(["This creature has haste as long as an opponent has 10 or less life."]);
  });

  it("CR 509.1c: Prized Unicorn is a Lure; Palace Guard can block any number of creatures", () => {
    expect(profile("Prized Unicorn").lure).toBe(true);
    expect(profile("Palace Guard").blockAdditional).toBe("any");
  });

  it("CR 506.5: Master of Cruelties can only attack alone", () => {
    expect(profile("Master of Cruelties").attacksAlone).toBe(true);
  });

  it("CR 702.14a: Segovian Leviathan has islandwalk", () => {
    expect(profile("Segovian Leviathan").landwalk).toEqual(["Island"]);
  });

  it("CR 702.28a + 702.31a + 702.13a + 702.36a + 702.118a: shadow, horsemanship, intimidate, fear, skulk", () => {
    expect(profile("Dauthi Slayer").keywords).toEqual(["shadow"]);
    expect(profile("Lu Bu, Master-at-Arms").keywords).toEqual(["horsemanship", "haste"]);
    expect(profile("Bladetusk Boar").keywords).toEqual(["intimidate"]);
    expect(profile("Severed Legion").keywords).toEqual(["fear"]);
    expect(profile("Furtive Homunculus").keywords).toEqual(["skulk"]);
  });

  it("CR 509.1b: unusual restrictions go to manual (Tromokratis, monstrous Hundred-Handed One)", () => {
    expect(profile("Tromokratis").manual).toHaveLength(1);
    expect(profile("Hundred-Handed One").manual).toHaveLength(1);
  });

  it("CR 702.9a: keywords granted to other creatures aren't the card's own", () => {
    const p = combatProfileFromText(
      "Creatures you control have flying.\nOther Elves you control get +1/+1.",
      "Some Lord",
    );
    expect(p.keywords).toEqual([]);
  });

  it("CR 702.16a: a keyword line with an exotic protection keeps its other keywords and is flagged manual", () => {
    const p = combatProfileFromText("Lifelink, protection from mana value 3 or greater", "Mistmeadow Skulk");
    expect(p.keywords).toEqual(["lifelink"]);
    expect(p.protection).toEqual([]);
    expect(p.manual).toEqual(["Lifelink, protection from mana value 3 or greater"]);
  });

  it("CR 702.16a: 'protection from black, from blue' lists every colour", () => {
    const p = combatProfileFromText("Flying, protection from black, from blue and from green", "X");
    expect(p.protection.map((q) => (q.kind === "colour" ? q.colour : q.kind))).toEqual(["B", "U", "G"]);
  });

  it("CR 509.1b: 'can't be blocked except by three or more creatures' and 'by more than one creature'", () => {
    expect(
      combatProfileFromText("This creature can't be blocked except by three or more creatures.", "X")
        .minBlockers,
    ).toBe(3);
    expect(combatProfileFromText("X can't be blocked by more than one creature.", "X").maxBlockers).toBe(1);
  });
});

describe("real cards in combat", () => {
  const A = (name: string, id: string, o = {}) => combatCreatureFromCard(real(name), id, "A", o);
  const B = (name: string, id: string, o = {}) => combatCreatureFromCard(real(name), id, "B", o);

  it("CR 509.1b: Grizzly Bears (power 2) can't block Questing Beast; Craterhoof Behemoth (power 5) can", () => {
    const board: CombatBoard = {
      activePlayer: "A",
      players: POD,
      creatures: [A("Questing Beast", "qb"), B("Grizzly Bears", "bears"), B("Craterhoof Behemoth", "hoof")],
    };
    const attacks = [attack("qb", "B")];
    expect(validateBlockers(board, attacks, [block("bears", "qb")]).errors.map((e) => e.code)).toEqual([
      "power-restriction",
    ]);
    expect(validateBlockers(board, attacks, [block("hoof", "qb")]).ok).toBe(true);
  });

  it("CR 702.16f: Baneslayer Angel can't be blocked by Two-Headed Dragon (a Dragon) but can by Serra Angel", () => {
    const board: CombatBoard = {
      activePlayer: "A",
      players: POD,
      creatures: [A("Baneslayer Angel", "bane"), B("Two-Headed Dragon", "thd"), B("Serra Angel", "serra")],
    };
    const attacks = [attack("bane", "B")];
    expect(validateBlockers(board, attacks, [block("thd", "bane")]).errors.map((e) => e.cr)).toEqual([
      "702.16f",
    ]);
    expect(validateBlockers(board, attacks, [block("serra", "bane")]).ok).toBe(true);
  });

  it("CR 702.7b + 702.15b: Baneslayer Angel blocked by Serra Angel: first strike kills it, lifelink gains 5", () => {
    const r = resolveCombatDamage({
      players: [player("A"), player("B")],
      creatures: [A("Baneslayer Angel", "bane"), B("Serra Angel", "serra")],
      attacks: [attack("bane", "B")],
      blocks: [block("serra", "bane")],
    });
    expect(r.destroyed.map((d) => d.id)).toEqual(["serra"]);
    expect(r.lifelinkGains).toEqual({ A: 5 });
    expect(r.markedDamage).toEqual({ serra: 5 });
  });

  it("CR 508.1a: Wall of Frost (defender) can't attack; Craterhoof (haste) can the turn it arrives", () => {
    const board: CombatBoard = {
      activePlayer: "A",
      players: POD,
      creatures: [A("Wall of Frost", "wall"), A("Craterhoof Behemoth", "hoof", { summoningSick: true })],
    };
    expect(validateAttackers(board, [attack("wall", "B")]).errors.map((e) => e.cr)).toEqual(["702.3b"]);
    expect(validateAttackers(board, [attack("hoof", "B")]).ok).toBe(true);
  });

  it("CR 903.10a + 702.90b: Skithiryx as a commander poisons and adds commander damage", () => {
    const r = resolveCombatDamage({
      players: [player("A"), player("B", { poison: 6, commanderDamage: { sk: 4 } })],
      creatures: [A("Skithiryx, the Blight Dragon", "sk", { isCommander: true, commanderId: "sk" })],
      attacks: [attack("sk", "B")],
      blocks: [],
    });
    expect(r.poisonAdded).toEqual({ B: 4 });
    expect(r.commanderDamage[0]?.total).toBe(8);
    expect(r.losses).toEqual([{ player: "B", reason: "poison", cr: "704.5c" }]);
  });

  it("CR 702.16e: Phyrexian Crusader blocked by Serra Angel (white) takes no damage and gives -1/-1 counters", () => {
    const r = resolveCombatDamage({
      players: [player("A"), player("B")],
      creatures: [A("Phyrexian Crusader", "pc"), B("Serra Angel", "serra")],
      attacks: [attack("pc", "B")],
      blocks: [block("serra", "pc")],
    });
    expect(r.minusCounters).toEqual({ serra: 2 });
    expect(r.destroyed).toEqual([]);
    expect(r.events.find((e) => e.sourceId === "serra")?.dealt).toBe(0);
  });
});
