import { describe, expect, it } from "vitest";
import {
  type CombatCreature,
  type CombatDamageInput,
  combatDamageSteps,
  defaultDamageAssignment,
  resolveCombatDamage,
  resolveCombatDamageStep,
  validateDamageAssignment,
} from "../../../src/rules/combat/index.ts";
import { attack, block, creature, player } from "./helpers.ts";

const players = [player("A"), player("B")];

/** Attacker(s) of A attacking B, with the given blocks. */
function fight(
  attackers: CombatCreature[],
  blockers: CombatCreature[],
  blocks: ReturnType<typeof block>[],
  extra: Partial<CombatDamageInput> = {},
): CombatDamageInput {
  return {
    players,
    creatures: [...attackers, ...blockers],
    attacks: attackers.map((a) => attack(a.id, "B")),
    blocks,
    ...extra,
  };
}
const dead = (r: { destroyed: readonly { id: string; reason: string }[] }) =>
  r.destroyed.map((d) => `${d.id}:${d.reason}`).sort();

describe("unblocked and blocked damage", () => {
  it("CR 510.1b: an unblocked creature deals damage equal to its power to the player it attacks", () => {
    const r = resolveCombatDamage(fight([creature("bear", "A", { power: 3 })], [], []));
    expect(r.lifeChanges).toEqual({ B: -3 });
    expect(r.players.find((p) => p.id === "B")?.life).toBe(37);
    expect(r.log).toContain("bear deals 3 damage to B.");
  });

  it("CR 510.1a: a creature with 0 or less power assigns no combat damage", () => {
    const r = resolveCombatDamage(
      fight([creature("wall", "A", { power: 0 }), creature("neg", "A", { power: -2 })], [], []),
    );
    expect(r.events).toEqual([]);
    expect(r.lifeChanges).toEqual({});
  });

  it("CR 510.2: attacker and blocker deal damage simultaneously; both with lethal damage are destroyed (CR 704.5g)", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("a", "A", { power: 3, toughness: 3 })],
        [creature("b", "B", { power: 3, toughness: 3 })],
        [block("b", "a")],
      ),
    );
    expect(dead(r)).toEqual(["a:lethal-damage", "b:lethal-damage"]);
    expect(r.markedDamage).toEqual({ a: 3, b: 3 });
    expect(r.lifeChanges).toEqual({});
  });

  it("CR 704.5g: damage already marked counts toward lethal damage", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("a", "A", { power: 1 })],
        [creature("b", "B", { power: 0, toughness: 3, damage: 2 })],
        [block("b", "a")],
      ),
    );
    expect(dead(r)).toEqual(["b:lethal-damage"]);
    expect(r.markedDamage).toEqual({ b: 3 });
  });

  it("CR 510.1c: a blocked creature whose blocker left combat assigns no damage", () => {
    // The blocker was declared but is no longer on the battlefield.
    const r = resolveCombatDamage(fight([creature("a", "A", { power: 5 })], [], [block("gone", "a")]));
    expect(r.events).toEqual([]);
    expect(r.lifeChanges).toEqual({});
  });

  it("CR 510.1c: an attacker blocked by two creatures divides its damage among them as its controller chooses", () => {
    const input = fight(
      [creature("a", "A", { power: 5, toughness: 5 })],
      [creature("x", "B", { power: 1, toughness: 2 }), creature("y", "B", { power: 1, toughness: 4 })],
      [block("x", "a"), block("y", "a")],
    );
    const auto = resolveCombatDamage(input);
    expect(dead(auto)).toEqual(["x:lethal-damage"]); // auto: 2 to x, 3 to y
    expect(auto.markedDamage).toEqual({ a: 2, x: 2, y: 3 });
    const chosen = resolveCombatDamage(input, {
      regular: {
        a: [
          { target: { kind: "creature", id: "y" }, amount: 4 },
          { target: { kind: "creature", id: "x" }, amount: 1 },
        ],
      },
    });
    expect(dead(chosen)).toEqual(["y:lethal-damage"]);
  });

  it("CR 510.1c: the attacker's preferred order drives the automatic division", () => {
    const input = fight(
      [creature("a", "A", { power: 3 })],
      [creature("x", "B", { toughness: 2 }), creature("y", "B", { toughness: 3 })],
      [block("x", "a"), block("y", "a")],
    );
    const ordered = { ...input, attacks: [attack("a", "B", ["y", "x"])] };
    expect(dead(resolveCombatDamage(ordered))).toEqual(["a:lethal-damage", "y:lethal-damage"]);
  });

  it("CR 510.1a: an explicit division must assign exactly the creature's power", () => {
    const input = fight([creature("a", "A", { power: 3 })], [creature("x", "B")], [block("x", "a")]);
    const errs = validateDamageAssignment(input, "regular", {
      a: [{ target: { kind: "creature", id: "x" }, amount: 2 }],
    });
    expect(errs.map((e) => e.code)).toEqual(["wrong-total"]);
  });

  it("CR 510.1c: a blocked creature without trample can't assign damage to the player", () => {
    const input = fight([creature("a", "A", { power: 3 })], [creature("x", "B")], [block("x", "a")]);
    const errs = validateDamageAssignment(input, "regular", {
      a: [
        { target: { kind: "creature", id: "x" }, amount: 2 },
        { target: { kind: "player", id: "B" }, amount: 1 },
      ],
    });
    expect(errs.map((e) => e.code)).toEqual(["bad-target"]);
    const r = resolveCombatDamage(input, {
      regular: { a: [{ target: { kind: "player", id: "B" }, amount: 3 }] },
    });
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.events).toEqual([]);
  });

  it("CR 510.1d: a creature blocking two attackers divides its damage among them", () => {
    const input: CombatDamageInput = {
      players,
      creatures: [
        creature("a1", "A", { power: 1, toughness: 2 }),
        creature("a2", "A", { power: 1, toughness: 2 }),
        creature("g", "B", { power: 4, toughness: 5, blockAdditional: 1 }),
      ],
      attacks: [attack("a1", "B"), attack("a2", "B")],
      blocks: [block("g", "a1", "a2")],
    };
    const r = resolveCombatDamage(input);
    expect(dead(r)).toEqual(["a1:lethal-damage", "a2:lethal-damage"]);
    expect(r.markedDamage.g).toBe(2);
  });
});

describe("first strike and double strike", () => {
  it("CR 510.4: with no first or double strike in combat there is a single combat damage step", () => {
    expect(combatDamageSteps(fight([creature("a", "A")], [], []))).toEqual(["regular"]);
  });

  it("CR 702.7b: a first striker kills its blocker before the blocker deals damage", () => {
    const input = fight(
      [creature("knight", "A", { power: 2, toughness: 2, keywords: ["first strike"] })],
      [creature("bear", "B", { power: 2, toughness: 2 })],
      [block("bear", "knight")],
    );
    expect(combatDamageSteps(input)).toEqual(["first-strike", "regular"]);
    const r = resolveCombatDamage(input);
    expect(dead(r)).toEqual(["bear:lethal-damage"]);
    expect(r.steps.map((s) => s.events.length)).toEqual([1, 0]);
    expect(r.markedDamage).toEqual({ bear: 2 });
  });

  it("CR 702.4b: double strike deals damage in both steps (8 to an unblocked player with power 4)", () => {
    const r = resolveCombatDamage(
      fight([creature("ds", "A", { power: 4, keywords: ["double strike"] })], [], []),
    );
    expect(r.lifeChanges).toEqual({ B: -8 });
    expect(r.steps.map((s) => s.step)).toEqual(["first-strike", "regular"]);
  });

  it("CR 510.4: a creature that dealt first-strike damage doesn't deal damage again unless it has double strike", () => {
    const fs = creature("fs", "A", { power: 1, keywords: ["first strike"] });
    const r = resolveCombatDamage(fight([fs], [], []));
    expect(r.lifeChanges).toEqual({ B: -1 });
  });

  it("CR 702.4b + 702.19b: double strike with trample: blocker dies in the first step, all damage tramples over in the second", () => {
    const input = fight(
      [creature("ds", "A", { power: 4, keywords: ["double strike", "trample"] })],
      [creature("bear", "B", { power: 2, toughness: 2 })],
      [block("bear", "ds")],
    );
    const r = resolveCombatDamage(input);
    expect(dead(r)).toEqual(["bear:lethal-damage"]);
    expect(r.lifeChanges).toEqual({ B: -6 }); // 2 excess in the first step, then 4
  });

  it("CR 510.1c: a double striker without trample whose blocker died in the first step deals no second-step damage", () => {
    const input = fight(
      [creature("ds", "A", { power: 4, keywords: ["double strike"] })],
      [creature("bear", "B", { power: 2, toughness: 2 })],
      [block("bear", "ds")],
    );
    const r = resolveCombatDamage(input);
    expect(r.lifeChanges).toEqual({});
    expect(r.steps[1]?.events).toEqual([]);
  });

  it("CR 510.4: a blocker with first strike strikes first even though it is not attacking", () => {
    const input = fight(
      [creature("a", "A", { power: 3, toughness: 2 })],
      [creature("fs", "B", { power: 2, toughness: 1, keywords: ["first strike"] })],
      [block("fs", "a")],
    );
    const r = resolveCombatDamage(input);
    expect(dead(r)).toEqual(["a:lethal-damage"]);
  });

  it("CR 510.4: resolveCombatDamageStep returns the state for the next step with first-strike dealers recorded", () => {
    const input = fight(
      [creature("ds", "A", { power: 1, keywords: ["double strike"] }), creature("bear", "A")],
      [],
      [],
    );
    const first = resolveCombatDamageStep(input, "first-strike");
    expect(first.next.firstStrikeDealers).toEqual(["ds"]);
    expect(first.next.players.find((p) => p.id === "B")?.life).toBe(39);
    const second = resolveCombatDamageStep(first.next, "regular");
    expect(second.result.events.map((e) => e.sourceId).sort()).toEqual(["bear", "ds"]);
  });
});

describe("deathtouch and trample", () => {
  it("CR 702.2b: any damage from a deathtouch source destroys the creature (CR 704.5h)", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("snake", "A", { power: 1, toughness: 1, keywords: ["deathtouch"] })],
        [creature("giant", "B", { power: 0, toughness: 7 })],
        [block("giant", "snake")],
      ),
    );
    expect(dead(r)).toEqual(["giant:deathtouch"]);
  });

  it("CR 702.19b: trample assigns lethal damage to the blocker and the rest to the player", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("t", "A", { power: 6, keywords: ["trample"] })],
        [creature("b", "B", { power: 0, toughness: 4 })],
        [block("b", "t")],
      ),
    );
    expect(r.lifeChanges).toEqual({ B: -2 });
    expect(dead(r)).toEqual(["b:lethal-damage"]);
  });

  it("CR 702.19b: lethal damage accounts for damage already marked", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("t", "A", { power: 6, keywords: ["trample"] })],
        [creature("b", "B", { power: 0, toughness: 4, damage: 3 })],
        [block("b", "t")],
      ),
    );
    expect(r.lifeChanges).toEqual({ B: -5 });
  });

  it("CR 702.2c + 702.19b: deathtouch and trample: 1 damage is lethal, the rest tramples over", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("t", "A", { power: 6, keywords: ["trample", "deathtouch"] })],
        [creature("b", "B", { power: 0, toughness: 10 })],
        [block("b", "t")],
      ),
    );
    expect(r.lifeChanges).toEqual({ B: -5 });
    expect(dead(r)).toEqual(["b:deathtouch"]);
  });

  it("CR 702.19b: an explicit trample division that sends damage over before lethal is illegal", () => {
    const input = fight(
      [creature("t", "A", { power: 6, keywords: ["trample"] })],
      [creature("b", "B", { power: 0, toughness: 4 })],
      [block("b", "t")],
    );
    const bad = validateDamageAssignment(input, "regular", {
      t: [
        { target: { kind: "creature", id: "b" }, amount: 3 },
        { target: { kind: "player", id: "B" }, amount: 3 },
      ],
    });
    expect(bad.map((e) => e.code)).toEqual(["trample-lethal"]);
    const ok = validateDamageAssignment(input, "regular", {
      t: [
        { target: { kind: "creature", id: "b" }, amount: 5 },
        { target: { kind: "player", id: "B" }, amount: 1 },
      ],
    });
    expect(ok).toEqual([]);
  });

  it("CR 702.19b: lethal damage counts other creatures' damage assigned in the same step", () => {
    // Two tramplers blocked by the same 4-toughness wall: together they need to assign only 4 to it.
    const input: CombatDamageInput = {
      players,
      creatures: [
        creature("t1", "A", { power: 3, keywords: ["trample"] }),
        creature("t2", "A", { power: 3, keywords: ["trample"] }),
        creature("w", "B", { power: 0, toughness: 4, blockAdditional: 1 }),
      ],
      attacks: [attack("t1", "B"), attack("t2", "B")],
      blocks: [block("w", "t1", "t2")],
    };
    const r = resolveCombatDamage(input);
    expect(r.lifeChanges).toEqual({ B: -2 });
    expect(r.markedDamage.w).toBe(4);
  });

  it("CR 702.2c + 702.19b: deathtouch damage from another source counts as lethal for a trampler's assignment", () => {
    // A 1/1 deathtouch and a 4/4 trampler both blocked by one 0/5 creature that blocks two attackers.
    const input: CombatDamageInput = {
      players,
      creatures: [
        creature("t", "A", { power: 4, keywords: ["trample"] }),
        creature("dt", "A", { power: 1, keywords: ["deathtouch"] }),
        creature("w", "B", { power: 0, toughness: 5, blockAdditional: 1 }),
      ],
      attacks: [attack("t", "B"), attack("dt", "B")],
      blocks: [block("w", "t", "dt")],
    };
    // Automatic division: the trampler's whole 4 goes to the player, even though it is listed first.
    const r = resolveCombatDamage(input);
    expect(r.lifeChanges).toEqual({ B: -4 });
    expect(r.destroyed.map((d) => d.id)).toEqual(["w"]);
    // An explicit division doing the same is legal...
    const ok = validateDamageAssignment(input, "regular", {
      t: [{ target: { kind: "player", id: "B" }, amount: 4 }],
      dt: [{ target: { kind: "creature", id: "w" }, amount: 1 }],
    });
    expect(ok).toEqual([]);
  });

  it("CR 702.19b: without the deathtouch damage, the trampler must assign lethal damage itself", () => {
    const input: CombatDamageInput = {
      players,
      creatures: [
        creature("t", "A", { power: 6, keywords: ["trample"] }),
        creature("w", "B", { power: 0, toughness: 5 }),
      ],
      attacks: [attack("t", "B")],
      blocks: [block("w", "t")],
    };
    const bad = validateDamageAssignment(input, "regular", {
      t: [{ target: { kind: "player", id: "B" }, amount: 6 }],
    });
    expect(bad.map((e) => e.code)).toEqual(["trample-lethal"]);
  });

  it("CR 702.19b: lethal damage ignores protection: a trampler must still assign lethal damage to a protected blocker", () => {
    const input = fight(
      [creature("t", "A", { power: 5, colours: "R", keywords: ["trample"] })],
      [creature("p", "B", { power: 0, toughness: 3, protection: [{ kind: "colour", colour: "R" }] })],
      [block("p", "t")],
    );
    const r = resolveCombatDamage(input);
    expect(r.lifeChanges).toEqual({ B: -2 });
    expect(dead(r)).toEqual([]);
    expect(r.events.find((e) => e.target.id === "p")).toMatchObject({ assigned: 3, dealt: 0 });
  });

  it("CR 702.19d: a trampler whose blockers are all gone assigns all its damage to the player", () => {
    const r = resolveCombatDamage(
      fight([creature("t", "A", { power: 5, keywords: ["trample"] })], [], [block("gone", "t")]),
    );
    expect(r.lifeChanges).toEqual({ B: -5 });
  });

  it("CR 702.19f: a trampler attacking a planeswalker tramples over onto the planeswalker, not the player", () => {
    const input: CombatDamageInput = {
      players,
      planeswalkers: [{ id: "pw", name: "Jace", controller: "B", loyalty: 3 }],
      creatures: [
        creature("t", "A", { power: 5, keywords: ["trample"] }),
        creature("b", "B", { power: 0, toughness: 2 }),
      ],
      attacks: [attack("t", { kind: "planeswalker", id: "pw" })],
      blocks: [block("b", "t")],
    };
    const r = resolveCombatDamage(input);
    expect(r.loyaltyLost).toEqual({ pw: 3 });
    expect(r.planeswalkersDied).toEqual(["pw"]);
    expect(r.lifeChanges).toEqual({});
  });
});

describe("lifelink, infect, wither, indestructible, protection", () => {
  it("CR 702.15b: lifelink gains its controller life equal to the damage dealt", () => {
    const r = resolveCombatDamage(fight([creature("v", "A", { power: 3, keywords: ["lifelink"] })], [], []));
    expect(r.lifelinkGains).toEqual({ A: 3 });
    expect(r.lifeChanges).toEqual({ A: 3, B: -3 });
  });

  it("CR 702.15e: each lifelink source is a separate life-gain event", () => {
    const r = resolveCombatDamage(
      fight(
        [
          creature("v1", "A", { power: 3, keywords: ["lifelink"] }),
          creature("v2", "A", { power: 2, keywords: ["lifelink"] }),
        ],
        [],
        [],
      ),
    );
    expect(r.lifelinkEvents).toEqual([
      { step: "regular", sourceId: "v1", player: "A", amount: 3 },
      { step: "regular", sourceId: "v2", player: "A", amount: 2 },
    ]);
    expect(r.lifelinkGains).toEqual({ A: 5 });
    expect(r.log).toContain("A gains 3 life from v1 (lifelink).");
  });

  it("CR 702.15b: lifelink on a blocker gains life for the defending player", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("a", "A", { toughness: 5 })],
        [creature("v", "B", { power: 2, keywords: ["lifelink"] })],
        [block("v", "a")],
      ),
    );
    expect(r.lifelinkGains).toEqual({ B: 2 });
  });

  it("CR 702.15b: prevented damage gains no life through lifelink", () => {
    const r = resolveCombatDamage(
      fight([creature("v", "A", { power: 3, keywords: ["lifelink"] })], [], [], {
        preventAllCombatDamage: true,
      }),
    );
    expect(r.lifelinkGains).toEqual({});
    expect(r.lifeChanges).toEqual({});
    expect(r.log.some((l) => l.includes("prevented"))).toBe(true);
  });

  it("CR 702.90b: infect damage to a player gives poison counters instead of life loss", () => {
    const r = resolveCombatDamage(fight([creature("i", "A", { power: 4, keywords: ["infect"] })], [], []));
    expect(r.poisonAdded).toEqual({ B: 4 });
    expect(r.lifeChanges).toEqual({});
  });

  it("CR 704.5c: a player with ten or more poison counters loses", () => {
    const input = fight([creature("i", "A", { power: 4, keywords: ["infect"] })], [], []);
    const r = resolveCombatDamage({ ...input, players: [player("A"), player("B", { poison: 7 })] });
    expect(r.losses).toEqual([{ player: "B", reason: "poison", cr: "704.5c" }]);
  });

  it("CR 120.3d: infect and wither damage to a creature becomes -1/-1 counters (CR 704.5f at 0 toughness)", () => {
    const input = fight(
      [
        creature("i", "A", { power: 2, toughness: 5, keywords: ["infect"] }),
        creature("w", "A", { power: 1, toughness: 5, keywords: ["wither"] }),
      ],
      [
        creature("x", "B", { power: 0, toughness: 2 }),
        creature("y", "B", { power: 0, toughness: 3, keywords: ["indestructible"] }),
      ],
      [block("x", "i"), block("y", "w")],
    );
    const r = resolveCombatDamage(input);
    expect(r.minusCounters).toEqual({ x: 2, y: 1 });
    expect(r.markedDamage).toEqual({});
    expect(dead(r)).toEqual(["x:zero-toughness"]);
  });

  it("CR 704.5f: indestructible doesn't save a creature with 0 toughness from -1/-1 counters", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("i", "A", { power: 3, toughness: 5, keywords: ["infect"] })],
        [creature("d", "B", { power: 0, toughness: 3, keywords: ["indestructible"] })],
        [block("d", "i")],
      ),
    );
    expect(dead(r)).toEqual(["d:zero-toughness"]);
  });

  it("CR 702.12b: indestructible creatures aren't destroyed by lethal damage or deathtouch", () => {
    const input = fight(
      [creature("big", "A", { power: 9 }), creature("dt", "A", { power: 1, keywords: ["deathtouch"] })],
      [
        creature("g1", "B", { power: 0, toughness: 2, keywords: ["indestructible"] }),
        creature("g2", "B", { power: 0, toughness: 2, keywords: ["indestructible"] }),
      ],
      [block("g1", "big"), block("g2", "dt")],
    );
    const r = resolveCombatDamage(input);
    expect(dead(r)).toEqual([]);
    expect(r.markedDamage).toEqual({ g1: 9, g2: 1 });
  });

  it("CR 702.16e: damage from a source with the protected quality is prevented", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("red", "A", { power: 4, colours: "R" })],
        [creature("pro", "B", { power: 1, toughness: 2, protection: [{ kind: "colour", colour: "R" }] })],
        [block("pro", "red")],
      ),
    );
    expect(dead(r)).toEqual([]);
    expect(r.markedDamage).toEqual({ red: 1 });
  });

  it("CR 702.16e: a player with protection from everything takes no combat damage (Teferi's Protection)", () => {
    const input = fight([creature("a", "A", { power: 5, isCommander: true })], [], []);
    const r = resolveCombatDamage({
      ...input,
      players: [player("A"), player("B", { protection: [{ kind: "everything" }] })],
    });
    expect(r.lifeChanges).toEqual({});
    expect(r.commanderDamage).toEqual([]);
  });

  it("CR 702.2b: a deathtouch source whose damage is prevented doesn't destroy", () => {
    const r = resolveCombatDamage(
      fight(
        [creature("dt", "A", { power: 1, colours: "B", keywords: ["deathtouch"] })],
        [creature("p", "B", { power: 0, toughness: 3, protection: [{ kind: "colour", colour: "B" }] })],
        [block("p", "dt")],
      ),
    );
    expect(dead(r)).toEqual([]);
  });
});

describe("players, planeswalkers and battles", () => {
  it("CR 704.5a: a player at 0 or less life loses", () => {
    const input = fight([creature("a", "A", { power: 5 })], [], []);
    const r = resolveCombatDamage({ ...input, players: [player("A"), player("B", { life: 5 })] });
    expect(r.losses).toEqual([{ player: "B", reason: "life", cr: "704.5a" }]);
  });

  it("CR 120.3c: damage to a planeswalker removes loyalty; at 0 it goes to the graveyard (CR 704.5i)", () => {
    const input: CombatDamageInput = {
      players,
      planeswalkers: [{ id: "pw", name: "Jace", controller: "B", loyalty: 4 }],
      creatures: [creature("a", "A", { power: 4 })],
      attacks: [attack("a", { kind: "planeswalker", id: "pw" })],
      blocks: [],
    };
    const r = resolveCombatDamage(input);
    expect(r.loyaltyLost).toEqual({ pw: 4 });
    expect(r.planeswalkersDied).toEqual(["pw"]);
    expect(r.lifeChanges).toEqual({});
  });

  it("CR 120.3c: infect damage to a planeswalker removes loyalty, not poison", () => {
    const input: CombatDamageInput = {
      players,
      planeswalkers: [{ id: "pw", name: "Jace", controller: "B", loyalty: 4 }],
      creatures: [creature("a", "A", { power: 2, keywords: ["infect"] })],
      attacks: [attack("a", { kind: "planeswalker", id: "pw" })],
      blocks: [],
    };
    const r = resolveCombatDamage(input);
    expect(r.loyaltyLost).toEqual({ pw: 2 });
    expect(r.poisonAdded).toEqual({});
  });

  it("CR 120.3h + 704.5w: damage to a battle removes defense counters; a non-Siege battle at 0 is defeated", () => {
    const input: CombatDamageInput = {
      players,
      battles: [{ id: "bt", name: "Invasion of Zendikar", controller: "B", protector: "B", defense: 3 }],
      creatures: [creature("a", "A", { power: 3 })],
      attacks: [attack("a", { kind: "battle", id: "bt" })],
      blocks: [],
    };
    const r = resolveCombatDamage(input);
    expect(r.defenseLost).toEqual({ bt: 3 });
    expect(r.battlesDefeated).toEqual(["bt"]);
    expect(r.log.some((l) => l.includes("CR 704.5w"))).toBe(true);
  });

  it("CR 704.5v: a Siege at 0 defense is reported under the Siege rule", () => {
    const input: CombatDamageInput = {
      players,
      battles: [
        { id: "bt", name: "Invasion of Gobakhan", controller: "A", protector: "B", defense: 3, siege: true },
      ],
      creatures: [creature("a", "A", { power: 3 })],
      attacks: [attack("a", { kind: "battle", id: "bt" })],
      blocks: [],
    };
    const r = resolveCombatDamage(input);
    expect(r.battlesDefeated).toEqual(["bt"]);
    expect(r.log.some((l) => l.includes("CR 704.5v"))).toBe(true);
  });

  it("CR 506.4c + 510.1b: an unblocked attacker whose planeswalker left the battlefield deals no damage", () => {
    const input: CombatDamageInput = {
      players,
      planeswalkers: [],
      creatures: [creature("a", "A", { power: 3 })],
      attacks: [attack("a", { kind: "planeswalker", id: "pw" })],
      blocks: [],
    };
    expect(resolveCombatDamage(input).events).toEqual([]);
  });
});

describe("automatic division helper", () => {
  it("CR 510.1c: defaultDamageAssignment fills in sources the player didn't choose for", () => {
    const input = fight(
      [creature("a", "A", { power: 3 }), creature("b2", "A", { power: 2 })],
      [creature("x", "B")],
      [block("x", "a")],
    );
    const map = defaultDamageAssignment(input, "regular");
    expect(map.a).toEqual([{ target: { kind: "creature", id: "x" }, amount: 3 }]);
    expect(map.b2).toEqual([{ target: { kind: "player", id: "B" }, amount: 2 }]);
    expect(map.x).toEqual([{ target: { kind: "creature", id: "a" }, amount: 2 }]);
  });
});
