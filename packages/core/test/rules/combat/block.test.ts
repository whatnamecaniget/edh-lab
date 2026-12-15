import { describe, expect, it } from "vitest";
import {
  type AttackDeclaration,
  blockableAttackers,
  type CombatBoard,
  type CombatCreature,
  canBlock,
  validateBlockers,
} from "../../../src/rules/combat/index.ts";
import { attack, block, creature, POD, player } from "./helpers.ts";

/** A attacks B with `attacker`; B has the given blockers. */
function duel(attacker: CombatCreature, ...blockers: CombatCreature[]) {
  const b: CombatBoard = { activePlayer: "A", players: POD, creatures: [attacker, ...blockers] };
  const attacks: AttackDeclaration[] = [attack(attacker.id, "B")];
  return { b, attacks };
}
const codes = (r: { errors: readonly { code: string }[] }) => r.errors.map((e) => e.code);

function check(attacker: CombatCreature, blocker: CombatCreature) {
  const { b, attacks } = duel(attacker, blocker);
  return codes(validateBlockers(b, attacks, [block(blocker.id, attacker.id)]));
}

describe("validateBlockers: who can block", () => {
  it("CR 509.1a: an untapped creature of the defending player can block", () => {
    expect(check(creature("a", "A"), creature("b", "B"))).toEqual([]);
  });

  it("CR 509.1a: a tapped creature can't block", () => {
    expect(check(creature("a", "A"), creature("b", "B", { tapped: true }))).toEqual(["tapped"]);
  });

  it("CR 509.1b: a creature that can't block can't be declared as a blocker", () => {
    expect(check(creature("a", "A"), creature("b", "B", { cantBlock: true }))).toEqual(["cant-block"]);
  });

  it("CR 509.1a: a summoning-sick creature can block", () => {
    expect(check(creature("a", "A"), creature("b", "B", { summoningSick: true }))).toEqual([]);
  });

  it("CR 509.1a: in multiplayer a creature can't block an attacker attacking another player", () => {
    expect(check(creature("a", "A"), creature("c", "C"))).toEqual(["wrong-defender"]);
  });

  it("CR 509.1a: a creature can block an attacker attacking a planeswalker its controller controls", () => {
    const b: CombatBoard = {
      activePlayer: "A",
      players: POD,
      creatures: [creature("a", "A"), creature("b", "B"), creature("c", "C")],
      planeswalkers: [{ id: "pw", name: "Jace", controller: "B", loyalty: 3 }],
    };
    const attacks = [attack("a", { kind: "planeswalker", id: "pw" })];
    expect(validateBlockers(b, attacks, [block("b", "a")]).ok).toBe(true);
    expect(codes(validateBlockers(b, attacks, [block("c", "a")]))).toEqual(["wrong-defender"]);
  });

  it("CR 509.1a: the protector of a battle blocks for it, not its controller", () => {
    const b: CombatBoard = {
      activePlayer: "A",
      players: POD,
      creatures: [creature("a", "A"), creature("c", "C"), creature("d", "D")],
      battles: [{ id: "bt", name: "Invasion of Fiora", controller: "D", protector: "C", defense: 4 }],
    };
    const attacks = [attack("a", { kind: "battle", id: "bt" })];
    expect(validateBlockers(b, attacks, [block("c", "a")]).ok).toBe(true);
    expect(codes(validateBlockers(b, attacks, [block("d", "a")]))).toEqual(["wrong-defender"]);
  });
});

describe("validateBlockers: evasion", () => {
  const flier = creature("drake", "A", { keywords: ["flying"] });
  it("CR 702.9b: a creature with flying can't be blocked except by creatures with flying or reach", () => {
    expect(check(flier, creature("bear", "B"))).toEqual(["flying"]);
    expect(check(flier, creature("spider", "B", { keywords: ["reach"] }))).toEqual([]);
    expect(check(flier, creature("bird", "B", { keywords: ["flying"] }))).toEqual([]);
  });

  it("CR 702.9b: a creature with flying can block a creature without flying", () => {
    expect(check(creature("bear", "A"), creature("bird", "B", { keywords: ["flying"] }))).toEqual([]);
  });

  it("CR 702.28b: shadow can block or be blocked only by shadow", () => {
    const shade = (id: string, c: string) => creature(id, c, { keywords: ["shadow"] });
    expect(check(shade("s", "A"), creature("bear", "B"))).toEqual(["shadow"]);
    expect(check(creature("bear", "A"), shade("s", "B"))).toEqual(["shadow"]);
    expect(check(shade("s", "A"), shade("t", "B"))).toEqual([]);
  });

  it("CR 702.31b: horsemanship can't be blocked except by horsemanship (flying doesn't help)", () => {
    const lubu = creature("lubu", "A", { keywords: ["horsemanship"] });
    expect(check(lubu, creature("bird", "B", { keywords: ["flying", "reach"] }))).toEqual(["horsemanship"]);
    expect(check(lubu, creature("rider", "B", { keywords: ["horsemanship"] }))).toEqual([]);
  });

  it("CR 702.13b: intimidate: only artifact creatures or creatures sharing a colour can block", () => {
    const boar = creature("boar", "A", { colours: "R", keywords: ["intimidate"] });
    expect(check(boar, creature("bear", "B", { colours: "G" }))).toEqual(["intimidate"]);
    expect(check(boar, creature("gob", "B", { colours: "BR" }))).toEqual([]);
    expect(
      check(boar, creature("myr", "B", { colours: "", types: ["Artifact", "Creature", "Myr"] })),
    ).toEqual([]);
  });

  it("CR 702.36b: fear: only black or artifact creatures can block", () => {
    const fear = creature("legion", "A", { colours: "B", keywords: ["fear"] });
    expect(check(fear, creature("bear", "B"))).toEqual(["fear"]);
    expect(check(fear, creature("zombie", "B", { colours: "B" }))).toEqual([]);
    expect(check(fear, creature("myr", "B", { colours: "", types: ["Artifact", "Creature"] }))).toEqual([]);
  });

  it("CR 702.118b: skulk can't be blocked by creatures with greater power", () => {
    const sk = creature("homunculus", "A", { power: 1, keywords: ["skulk"] });
    expect(check(sk, creature("bear", "B", { power: 2 }))).toEqual(["skulk"]);
    expect(check(sk, creature("elf", "B", { power: 1 }))).toEqual([]);
  });

  it("CR 702.16f: protection from a colour can't be blocked by creatures of that colour", () => {
    const pro = creature("knight", "A", { protection: [{ kind: "colour", colour: "G" }] });
    expect(check(pro, creature("bear", "B", { colours: "G" }))).toEqual(["protection"]);
    expect(check(pro, creature("soldier", "B", { colours: "W" }))).toEqual([]);
  });

  it("CR 702.16f: protection from creatures (a type) can't be blocked by creatures at all", () => {
    const pro = creature("x", "A", { protection: [{ kind: "type", type: "Creature" }] });
    expect(check(pro, creature("bear", "B"))).toEqual(["protection"]);
  });

  it("CR 702.14c: landwalk can't be blocked while the defending player controls such a land", () => {
    const fish = creature("leviathan", "A", { landwalk: ["Island"] });
    const b: CombatBoard = {
      activePlayer: "A",
      players: [player("A"), player("B", { landTypes: ["Island", "Forest"] }), player("C")],
      creatures: [fish, creature("bear", "B"), creature("cat", "C")],
    };
    expect(codes(validateBlockers(b, [attack("leviathan", "B")], [block("bear", "leviathan")]))).toEqual([
      "landwalk",
    ]);
    expect(validateBlockers(b, [attack("leviathan", "C")], [block("cat", "leviathan")]).ok).toBe(true);
  });

  it("CR 509.1b: 'can't be blocked' and 'can't be blocked by creatures with power 2 or less'", () => {
    expect(check(creature("rogue", "A", { cantBeBlocked: true }), creature("bear", "B"))).toEqual([
      "unblockable",
    ]);
    const beast = creature("beast", "A", { power: 4, cantBeBlockedByPowerAtMost: 2 });
    expect(check(beast, creature("bear", "B", { power: 2 }))).toEqual(["power-restriction"]);
    expect(check(beast, creature("ogre", "B", { power: 3 }))).toEqual([]);
  });

  it("CR 509.1b: 'can't be blocked by Walls' checks the blocker's subtypes", () => {
    const jug = creature("jug", "A", { cantBeBlockedByTypes: ["Wall"] });
    expect(check(jug, creature("wall", "B", { types: ["Creature", "Wall"] }))).toEqual(["type-restriction"]);
  });
});

describe("validateBlockers: group restrictions", () => {
  const brute = creature("brute", "A", { power: 3, keywords: ["menace"] });
  it("CR 702.111b: menace can't be blocked except by two or more creatures", () => {
    const { b, attacks } = duel(brute, creature("x", "B"), creature("y", "B"));
    expect(codes(validateBlockers(b, attacks, [block("x", "brute")]))).toEqual(["menace"]);
    expect(validateBlockers(b, attacks, [block("x", "brute"), block("y", "brute")]).ok).toBe(true);
  });

  it("CR 509.1b: 'can't be blocked except by three or more creatures'", () => {
    const big = creature("big", "A", { minBlockers: 3 });
    const { b, attacks } = duel(big, creature("x", "B"), creature("y", "B"));
    expect(codes(validateBlockers(b, attacks, [block("x", "big"), block("y", "big")]))).toEqual([
      "min-blockers",
    ]);
  });

  it("CR 509.1b: 'can't be blocked by more than one creature'", () => {
    const a = creature("a", "A", { maxBlockers: 1 });
    const { b, attacks } = duel(a, creature("x", "B"), creature("y", "B"));
    expect(codes(validateBlockers(b, attacks, [block("x", "a"), block("y", "a")]))).toEqual(["max-blockers"]);
  });

  it("CR 509.1a: a creature blocks one attacker unless it can block additional creatures", () => {
    const b: CombatBoard = {
      activePlayer: "A",
      players: POD,
      creatures: [
        creature("a1", "A"),
        creature("a2", "A"),
        creature("a3", "A"),
        creature("g", "B"),
        creature("h", "B", { blockAdditional: 1 }),
        creature("any", "B", { blockAdditional: "any" }),
      ],
    };
    const attacks = [attack("a1", "B"), attack("a2", "B"), attack("a3", "B")];
    expect(codes(validateBlockers(b, attacks, [block("g", "a1", "a2")]))).toEqual(["too-many-blocked"]);
    expect(validateBlockers(b, attacks, [block("h", "a1", "a2")]).ok).toBe(true);
    expect(codes(validateBlockers(b, attacks, [block("h", "a1", "a2", "a3")]))).toEqual(["too-many-blocked"]);
    expect(validateBlockers(b, attacks, [block("any", "a1", "a2", "a3")]).ok).toBe(true);
  });

  it("CR 509.1b: 'no more than one creature can block each combat' (Silent Arbiter)", () => {
    const { b, attacks } = duel(creature("a", "A"), creature("x", "B"), creature("y", "B"));
    const r = validateBlockers({ ...b, maxBlockers: 1 }, attacks, [block("x", "a"), block("y", "a")]);
    expect(codes(r)).toEqual(["too-many-blockers"]);
  });

  it("CR 509.1a: a creature can't be declared as a blocker twice", () => {
    const { b, attacks } = duel(creature("a", "A"), creature("x", "B"));
    expect(codes(validateBlockers(b, attacks, [block("x", "a"), block("x", "a")]))).toEqual(["duplicate"]);
  });
});

describe("validateBlockers: requirements", () => {
  it("CR 509.1c: all creatures able to block a Lure creature must block it", () => {
    const lure = creature("lure", "A", { lure: true });
    const { b, attacks } = duel(
      lure,
      creature("x", "B"),
      creature("y", "B"),
      creature("t", "B", { tapped: true }),
    );
    expect(codes(validateBlockers(b, attacks, [block("x", "lure")]))).toEqual(["must-block-lure"]);
    expect(validateBlockers(b, attacks, [block("x", "lure"), block("y", "lure")]).ok).toBe(true);
  });

  it("CR 509.1c: a creature that can't legally block the Lure creature (flying) isn't required to", () => {
    const lure = creature("lure", "A", { lure: true, keywords: ["flying"] });
    const { b, attacks } = duel(lure, creature("x", "B"), creature("bird", "B", { keywords: ["flying"] }));
    expect(validateBlockers(b, attacks, [block("bird", "lure")]).ok).toBe(true);
  });

  it("CR 509.1c: Lure with menace: every able creature blocking together satisfies menace", () => {
    const lure = creature("lure", "A", { lure: true, keywords: ["menace"] });
    const { b, attacks } = duel(lure, creature("x", "B"), creature("y", "B"));
    expect(codes(validateBlockers(b, attacks, []))).toEqual(["must-block-lure", "must-block-lure"]);
    expect(validateBlockers(b, attacks, [block("x", "lure"), block("y", "lure")]).ok).toBe(true);
  });

  it("CR 509.1c: a creature that blocks each combat if able must block when it can", () => {
    const { b, attacks } = duel(creature("a", "A"), creature("x", "B", { mustBlock: true }));
    expect(codes(validateBlockers(b, attacks, []))).toEqual(["must-block"]);
    expect(validateBlockers(b, attacks, [block("x", "a")]).ok).toBe(true);
  });

  it("CR 509.1c: a must-block creature isn't required when no attacker is attacking its controller", () => {
    const b: CombatBoard = {
      activePlayer: "A",
      players: POD,
      creatures: [creature("a", "A"), creature("x", "C", { mustBlock: true })],
    };
    expect(validateBlockers(b, [attack("a", "B")], []).ok).toBe(true);
  });
});

describe("canBlock / blockableAttackers (UI hints)", () => {
  it("CR 509.1a: lists only attackers this creature could legally block", () => {
    const b: CombatBoard = {
      activePlayer: "A",
      players: POD,
      creatures: [
        creature("flier", "A", { keywords: ["flying"] }),
        creature("bear", "A"),
        creature("x", "B"),
      ],
    };
    const attacks = [attack("flier", "B"), attack("bear", "B")];
    expect(blockableAttackers(b, attacks, "x")).toEqual(["bear"]);
    expect(canBlock(b, attacks, "x", "flier").errors[0]?.cr).toBe("702.9b");
  });
});
