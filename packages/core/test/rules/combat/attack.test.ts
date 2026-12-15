import { describe, expect, it } from "vitest";
import { type CombatBoard, legalAttackTargets, validateAttackers } from "../../../src/rules/combat/index.ts";
import { attack, creature, POD, player } from "./helpers.ts";

const board = (o: Partial<CombatBoard> = {}): CombatBoard => ({
  activePlayer: "A",
  players: POD,
  creatures: [],
  ...o,
});
const codes = (r: { errors: readonly { code: string }[] }) => r.errors.map((e) => e.code);

describe("validateAttackers: who can attack", () => {
  it("CR 508.1a: an untapped creature the active player has controlled since the turn began can attack", () => {
    const r = validateAttackers(board({ creatures: [creature("bear", "A")] }), [attack("bear", "B")]);
    expect(r.ok).toBe(true);
    expect(r.defendingPlayers).toEqual(["B"]);
    expect(r.tapped).toEqual(["bear"]);
  });

  it("CR 508.1a: a tapped creature can't attack", () => {
    const r = validateAttackers(board({ creatures: [creature("bear", "A", { tapped: true })] }), [
      attack("bear", "B"),
    ]);
    expect(codes(r)).toEqual(["tapped"]);
  });

  it("CR 508.1a: only the active player's creatures can attack", () => {
    const r = validateAttackers(board({ creatures: [creature("bear", "B")] }), [attack("bear", "C")]);
    expect(codes(r)).toContain("not-active-player");
  });

  it("CR 302.6: a summoning-sick creature can't attack", () => {
    const r = validateAttackers(board({ creatures: [creature("bear", "A", { summoningSick: true })] }), [
      attack("bear", "B"),
    ]);
    expect(codes(r)).toEqual(["summoning-sick"]);
  });

  it("CR 702.10b: haste lets a summoning-sick creature attack", () => {
    const c = creature("goblin", "A", { summoningSick: true, keywords: ["haste"] });
    expect(validateAttackers(board({ creatures: [c] }), [attack("goblin", "B")]).ok).toBe(true);
  });

  it("CR 702.3b: a creature with defender can't attack", () => {
    const c = creature("wall", "A", { keywords: ["defender"] });
    expect(codes(validateAttackers(board({ creatures: [c] }), [attack("wall", "B")]))).toEqual(["defender"]);
  });

  it("CR 508.1c: a creature that can't attack is a restriction", () => {
    const c = creature("pacifist", "A", { cantAttack: true });
    expect(codes(validateAttackers(board({ creatures: [c] }), [attack("pacifist", "B")]))).toEqual([
      "cant-attack",
    ]);
  });

  it("CR 702.20b: an attacking creature with vigilance doesn't tap", () => {
    const c = creature("angel", "A", { keywords: ["vigilance"] });
    expect(validateAttackers(board({ creatures: [c] }), [attack("angel", "B")]).tapped).toEqual([]);
  });

  it("CR 508.1a: a creature can't be declared as an attacker twice", () => {
    const r = validateAttackers(board({ creatures: [creature("bear", "A")] }), [
      attack("bear", "B"),
      attack("bear", "C"),
    ]);
    expect(codes(r)).toEqual(["duplicate"]);
  });
});

describe("validateAttackers: what it attacks (multiplayer)", () => {
  it("CR 802.2: in a 4-player game each attacker picks any opponent; all attacked opponents are defending players", () => {
    const b = board({ creatures: [creature("x", "A"), creature("y", "A"), creature("z", "A")] });
    const r = validateAttackers(b, [attack("x", "B"), attack("y", "C"), attack("z", "D")]);
    expect(r.ok).toBe(true);
    expect(r.defendingPlayers).toEqual(["B", "C", "D"]);
  });

  it("CR 508.1b: a creature can't attack its own controller", () => {
    const r = validateAttackers(board({ creatures: [creature("x", "A")] }), [attack("x", "A")]);
    expect(codes(r)).toEqual(["bad-target"]);
  });

  it("CR 508.1b: a creature can attack a planeswalker an opponent controls, not one its controller controls", () => {
    const b = board({
      creatures: [creature("x", "A"), creature("y", "A")],
      planeswalkers: [
        { id: "pwB", name: "Jace", controller: "B", loyalty: 3 },
        { id: "pwA", name: "Ajani", controller: "A", loyalty: 4 },
      ],
    });
    const r = validateAttackers(b, [
      attack("x", { kind: "planeswalker", id: "pwB" }),
      attack("y", { kind: "planeswalker", id: "pwA" }),
    ]);
    expect(r.errors.map((e) => [e.code, e.objectId])).toEqual([["bad-target", "y"]]);
    expect(r.defendingPlayers).toEqual(["B"]);
  });

  it("CR 508.1b: a battle can be attacked unless the attacker protects it; its protector is the defending player", () => {
    const b = board({
      creatures: [creature("x", "A"), creature("y", "A")],
      battles: [
        { id: "siegeA", name: "Invasion of Tarkir", controller: "A", protector: "C", defense: 5 },
        { id: "siegeB", name: "Invasion of Ikoria", controller: "B", protector: "A", defense: 6 },
      ],
    });
    const r = validateAttackers(b, [
      attack("x", { kind: "battle", id: "siegeA" }),
      attack("y", { kind: "battle", id: "siegeB" }),
    ]);
    expect(r.errors.map((e) => [e.code, e.objectId])).toEqual([["bad-target", "y"]]);
    expect(r.defendingPlayers).toEqual(["C"]);
  });

  it("CR 508.1b: legalAttackTargets lists every opponent, their planeswalkers and attackable battles", () => {
    const b = board({
      creatures: [creature("x", "A")],
      planeswalkers: [{ id: "pwD", name: "Teferi", controller: "D", loyalty: 4 }],
    });
    expect(legalAttackTargets(b, "x")).toEqual([
      { kind: "player", player: "B" },
      { kind: "player", player: "C" },
      { kind: "player", player: "D" },
      { kind: "planeswalker", id: "pwD" },
    ]);
  });

  it("CR 508.1c: a player whom creatures can't attack can't be chosen", () => {
    const b = board({
      creatures: [creature("x", "A")],
      players: [POD[0], player("B", { cantBeAttacked: true }), POD[2], POD[3]].filter((p) => p !== undefined),
    });
    expect(codes(validateAttackers(b, [attack("x", "B")]))).toEqual(["bad-target"]);
  });

  it("CR 508.1h: attack taxes (Ghostly Prison) are totalled per attacked player", () => {
    const players = [player("A"), player("B", { attackTax: 2 }), player("C", { attackTax: 1 }), player("D")];
    const b = board({ players, creatures: ["x", "y", "z", "w"].map((id) => creature(id, "A")) });
    const r = validateAttackers(b, [attack("x", "B"), attack("y", "B"), attack("z", "C"), attack("w", "D")]);
    expect(r.ok).toBe(true);
    expect(r.attackTax).toEqual({ B: 4, C: 1 });
    expect(r.totalAttackTax).toBe(5);
  });
});

describe("validateAttackers: attack taxes", () => {
  it("CR 508.1h: Ghostly Prison taxes attacks on its controller, not on battles they protect or their planeswalkers", () => {
    const players = [player("A"), player("B", { attackTax: 2 }), player("C"), player("D")];
    const b = board({
      players,
      creatures: ["x", "y", "z"].map((id) => creature(id, "A")),
      planeswalkers: [{ id: "pw", name: "Jace", controller: "B", loyalty: 3 }],
      battles: [
        { id: "bt", name: "Invasion of Ravnica", controller: "C", protector: "B", defense: 5, siege: true },
      ],
    });
    const r = validateAttackers(b, [
      attack("x", "B"),
      attack("y", { kind: "planeswalker", id: "pw" }),
      attack("z", { kind: "battle", id: "bt" }),
    ]);
    expect(r.ok).toBe(true);
    expect(r.attackTax).toEqual({ B: 2 });
    expect(r.defendingPlayers).toEqual(["B"]);
  });

  it("CR 508.1h: Sphere of Safety wording also taxes attacks on that player's planeswalkers", () => {
    const players = [player("A"), player("B", { attackTax: 1, attackTaxIncludesPlaneswalkers: true })];
    const b = board({
      players,
      creatures: ["x", "y"].map((id) => creature(id, "A")),
      planeswalkers: [{ id: "pw", name: "Jace", controller: "B", loyalty: 3 }],
    });
    const r = validateAttackers(b, [attack("x", "B"), attack("y", { kind: "planeswalker", id: "pw" })]);
    expect(r.attackTax).toEqual({ B: 2 });
  });

  it("CR 508.1d: a must-attack creature facing a taxed player can still be required to attack a taxed player's battle", () => {
    const players = [player("A"), player("B", { attackTax: 2 })];
    const b = board({
      players,
      creatures: [creature("brigand", "A", { mustAttack: true })],
      battles: [{ id: "bt", name: "Invasion of Ravnica", controller: "A", protector: "B", defense: 5 }],
    });
    expect(codes(validateAttackers(b, []))).toEqual(["must-attack"]);
  });
});

describe("validateAttackers: requirements and global restrictions", () => {
  it("CR 508.1d: a creature that attacks each combat if able must be declared", () => {
    const b = board({ creatures: [creature("brigand", "A", { mustAttack: true }), creature("bear", "A")] });
    expect(codes(validateAttackers(b, [attack("bear", "B")]))).toEqual(["must-attack"]);
    expect(validateAttackers(b, [attack("bear", "B"), attack("brigand", "C")]).ok).toBe(true);
  });

  it("CR 508.1d: a must-attack creature that is unable to attack (tapped) isn't required", () => {
    const b = board({ creatures: [creature("brigand", "A", { mustAttack: true, tapped: true })] });
    expect(validateAttackers(b, []).ok).toBe(true);
  });

  it("CR 508.1d: requirements don't force paying an attack cost (every opponent has Ghostly Prison)", () => {
    const players = [
      player("A"),
      player("B", { attackTax: 2 }),
      player("C", { attackTax: 2 }),
      player("D", { attackTax: 2 }),
    ];
    const b = board({ players, creatures: [creature("brigand", "A", { mustAttack: true })] });
    expect(validateAttackers(b, []).ok).toBe(true);
  });

  it("CR 701.15b: a goaded creature must attack, and must attack a player other than its goader if able", () => {
    const goaded = creature("g", "A", { goadedBy: ["B"] });
    const b = board({ creatures: [goaded] });
    expect(codes(validateAttackers(b, []))).toEqual(["goaded-must-attack"]);
    expect(codes(validateAttackers(b, [attack("g", "B")]))).toEqual(["goaded-wrong-target"]);
    expect(validateAttackers(b, [attack("g", "C")]).ok).toBe(true);
  });

  it("CR 701.15c: a creature goaded by two players must attack the third player if able", () => {
    const b = board({ creatures: [creature("g", "A", { goadedBy: ["B", "C"] })] });
    expect(codes(validateAttackers(b, [attack("g", "B")]))).toEqual(["goaded-wrong-target"]);
    expect(codes(validateAttackers(b, [attack("g", "C")]))).toEqual(["goaded-wrong-target"]);
    expect(validateAttackers(b, [attack("g", "D")]).ok).toBe(true);
    expect(validateAttackers(b, []).errors[0]?.cr).toBe("701.15b");
  });

  it("CR 701.15b: a goaded creature may attack its goader when no other player can be attacked", () => {
    const players = [player("A"), player("B")];
    const b = board({ players, creatures: [creature("g", "A", { goadedBy: ["B"] })] });
    expect(validateAttackers(b, [attack("g", "B")]).ok).toBe(true);
  });

  it("CR 508.1c: 'no more than one creature can attack each combat' (Silent Arbiter)", () => {
    const b = board({ maxAttackers: 1, creatures: [creature("x", "A"), creature("y", "A")] });
    expect(codes(validateAttackers(b, [attack("x", "B"), attack("y", "C")]))).toEqual(["too-many-attackers"]);
    expect(validateAttackers(b, [attack("x", "B")]).ok).toBe(true);
  });

  it("CR 508.1d: with Silent Arbiter, attacking with the must-attack creature satisfies the requirement", () => {
    const b = board({
      maxAttackers: 1,
      creatures: [creature("brigand", "A", { mustAttack: true }), creature("y", "A")],
    });
    expect(codes(validateAttackers(b, [attack("y", "B")]))).toEqual(["must-attack"]);
    expect(validateAttackers(b, [attack("brigand", "B")]).ok).toBe(true);
  });

  it("CR 506.5: a creature that can only attack alone can't attack with others", () => {
    const b = board({ creatures: [creature("master", "A", { attacksAlone: true }), creature("y", "A")] });
    expect(codes(validateAttackers(b, [attack("master", "B"), attack("y", "C")]))).toEqual(["attacks-alone"]);
    expect(validateAttackers(b, [attack("master", "B")]).ok).toBe(true);
  });
});
