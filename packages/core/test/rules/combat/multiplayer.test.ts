import { describe, expect, it } from "vitest";
import {
  type CombatBoard,
  type CombatDamageInput,
  resolveCombatDamage,
  resolveCombatDamageStep,
  validateAttackers,
  validateBlockers,
} from "../../../src/rules/combat/index.ts";
import { attack, block, creature, player } from "./helpers.ts";

describe("4-player combat", () => {
  // A attacks everyone. B double-blocks a menace creature, C blocks two attackers with one creature,
  // D chump-blocks the trampler and takes the rest; A's commander hits D unblocked.
  const players = [
    player("A", { name: "Ann" }),
    player("B", { name: "Ben" }),
    player("C", { name: "Cat" }),
    player("D", { name: "Dan" }),
  ];
  const creatures = [
    creature("brute", "A", {
      name: "Boggart Brute",
      power: 3,
      toughness: 2,
      colours: "R",
      keywords: ["menace"],
    }),
    creature("elf1", "A", { name: "Elf One", power: 1, toughness: 1 }),
    creature("elf2", "A", { name: "Elf Two", power: 1, toughness: 1 }),
    creature("wurm", "A", { name: "Craw Wurm", power: 6, toughness: 4, keywords: ["trample"] }),
    creature("cmdr", "A", {
      name: "Isshin",
      power: 2,
      toughness: 4,
      colours: "WBR",
      isCommander: true,
      commanderId: "isshin",
    }),
    creature("b1", "B", { name: "Bear", power: 2, toughness: 2 }),
    creature("b2", "B", { name: "Cub", power: 1, toughness: 1 }),
    creature("guard", "C", { name: "Palace Guard", power: 2, toughness: 4, blockAdditional: "any" }),
    creature("chump", "D", { name: "Squire", power: 1, toughness: 2 }),
    creature("d2", "D", { name: "Idle Knight", power: 2, toughness: 2 }),
  ];
  const attacks = [
    attack("brute", "B"),
    attack("elf1", "C"),
    attack("elf2", "C"),
    attack("wurm", "D"),
    attack("cmdr", "D"),
  ];
  const blocks = [
    block("b1", "brute"),
    block("b2", "brute"),
    block("guard", "elf1", "elf2"),
    block("chump", "wurm"),
  ];
  const board: CombatBoard = { activePlayer: "A", players, creatures };

  it("CR 802.2 + 508.1b: attacking three different opponents in one combat is legal", () => {
    const r = validateAttackers(board, attacks);
    expect(r.ok).toBe(true);
    expect(r.defendingPlayers).toEqual(["B", "C", "D"]);
  });

  it("CR 509.1a: each defending player blocks only creatures attacking them", () => {
    expect(validateBlockers(board, attacks, blocks).ok).toBe(true);
    // B's Bear can't help D against the Wurm.
    const r = validateBlockers(board, attacks, [...blocks.slice(1), block("b1", "wurm")]);
    expect(r.errors.map((e) => e.code)).toEqual(expect.arrayContaining(["wrong-defender", "menace"]));
  });

  it("CR 510.2: results are plain JSON (relay/IndexedDB safe) and deterministic", () => {
    const input: CombatDamageInput = { players, creatures, attacks, blocks };
    const r = resolveCombatDamage(input);
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
    expect(resolveCombatDamage(JSON.parse(JSON.stringify(input)) as CombatDamageInput)).toEqual(r);
  });

  it("CR 510.2 + 704.5g: all damage across the table is dealt at once and every result is reported", () => {
    const input: CombatDamageInput = { players, creatures, attacks, blocks };
    const r = resolveCombatDamage(input);
    expect(r.errors).toEqual([]);
    // Brute (3) kills Bear (2) and Cub (1); both blockers deal 3 to Brute.
    // Palace Guard splits 2 damage, 1 to each elf; elves deal 1 each to it. Wurm: 2 to Squire, 4 tramples to Dan.
    expect(r.destroyed.map((d) => d.id).sort()).toEqual(["b1", "b2", "brute", "chump", "elf1", "elf2"]);
    expect(r.markedDamage.guard).toBe(2);
    expect(r.markedDamage.wurm).toBe(1);
    expect(r.lifeChanges).toEqual({ D: -6 });
    expect(r.commanderDamage).toEqual([
      { commanderId: "isshin", sourceId: "cmdr", player: "D", amount: 2, total: 2 },
    ]);
    expect(r.log).toContain("Isshin deals 2 damage to Dan (commander damage 2).");
    expect(r.log).toContain("Craw Wurm deals 4 damage to Dan.");
  });
});

describe("commander damage", () => {
  const base = (o: Partial<CombatDamageInput> = {}): CombatDamageInput => ({
    players: [player("A"), player("B"), player("C")],
    creatures: [creature("cmdr", "A", { name: "Uril", power: 7, isCommander: true, commanderId: "uril" })],
    attacks: [attack("cmdr", "B")],
    blocks: [],
    ...o,
  });

  it("CR 903.10a: combat damage dealt by a commander is tracked per commander per player", () => {
    const r = resolveCombatDamage(base());
    expect(r.commanderDamage).toEqual([
      { commanderId: "uril", sourceId: "cmdr", player: "B", amount: 7, total: 7 },
    ]);
    expect(r.players.find((p) => p.id === "B")?.commanderDamage).toEqual({ uril: 7 });
  });

  it("CR 704.6c: a player dealt 21 or more combat damage by the same commander loses, even with life left", () => {
    const r = resolveCombatDamage(
      base({ players: [player("A"), player("B", { commanderDamage: { uril: 14 } }), player("C")] }),
    );
    expect(r.players.find((p) => p.id === "B")?.life).toBe(33);
    expect(r.losses).toEqual([
      { player: "B", reason: "commander-damage", cr: "704.6c", commanderId: "uril" },
    ]);
  });

  it("CR 903.10a: damage from two different commanders is counted separately (partners)", () => {
    const input = base({
      creatures: [
        creature("p1", "A", { name: "Tymna", power: 11, isCommander: true, commanderId: "tymna" }),
        creature("p2", "A", { name: "Thrasios", power: 11, isCommander: true, commanderId: "thrasios" }),
      ],
      attacks: [attack("p1", "B"), attack("p2", "B")],
      players: [player("A"), player("B", { commanderDamage: { tymna: 10, thrasios: 9 } })],
    });
    const r = resolveCombatDamage(input);
    expect(r.players.find((p) => p.id === "B")?.commanderDamage).toEqual({ tymna: 21, thrasios: 20 });
    expect(r.players.find((p) => p.id === "B")?.life).toBe(18);
    expect(r.losses).toEqual([
      { player: "B", reason: "commander-damage", cr: "704.6c", commanderId: "tymna" },
    ]);
  });

  it("CR 903.10a: commander damage keys on the commander, so it survives the creature getting a new id", () => {
    const players = [player("A"), player("B", { commanderDamage: { uril: 12 } })];
    const r = resolveCombatDamage(
      base({
        players,
        creatures: [creature("new-id", "A", { power: 9, isCommander: true, commanderId: "uril" })],
        attacks: [attack("new-id", "B")],
      }),
    );
    expect(r.losses.map((l) => l.reason)).toEqual(["commander-damage"]);
  });

  it("CR 903.10a: infect damage from a commander counts as commander damage (and gives poison, not life loss)", () => {
    const r = resolveCombatDamage(
      base({
        creatures: [
          creature("sk", "A", {
            power: 5,
            isCommander: true,
            commanderId: "skithiryx",
            keywords: ["infect"],
          }),
        ],
        attacks: [attack("sk", "B")],
      }),
    );
    expect(r.poisonAdded).toEqual({ B: 5 });
    expect(r.lifeChanges).toEqual({});
    expect(r.commanderDamage.map((c) => c.amount)).toEqual([5]);
  });

  it("CR 903.10a: a double-striking commander adds commander damage in both steps", () => {
    const r = resolveCombatDamage(
      base({
        creatures: [
          creature("c", "A", { power: 6, isCommander: true, commanderId: "c", keywords: ["double strike"] }),
        ],
        attacks: [attack("c", "B")],
      }),
    );
    expect(r.commanderDamage).toEqual([
      { commanderId: "c", sourceId: "c", player: "B", amount: 12, total: 12 },
    ]);
  });

  it("CR 903.10a: commander damage to a planeswalker or a creature is not commander damage", () => {
    const input = base({
      planeswalkers: [{ id: "pw", name: "Ajani", controller: "B", loyalty: 9 }],
      attacks: [attack("cmdr", { kind: "planeswalker", id: "pw" })],
    });
    expect(resolveCombatDamage(input).commanderDamage).toEqual([]);
  });

  it("CR 903.10a: a non-commander creature's damage is never commander damage", () => {
    const r = resolveCombatDamage(base({ creatures: [creature("cmdr", "A", { power: 7 })] }));
    expect(r.commanderDamage).toEqual([]);
  });

  it("CR 800.4a + 506.4: when a player leaves, creatures they stole return to their owners and leave combat; creatures they own leave", () => {
    const input: CombatDamageInput = {
      players: [player("A"), player("B", { life: 2 }), player("C")],
      creatures: [
        creature("fs", "A", { power: 2, keywords: ["first strike"] }),
        // B controls C's creature (stolen) and owns one that A borrowed.
        creature("stolen", "B", { owner: "C", power: 4, toughness: 4 }),
        creature("borrowed", "A", { owner: "B", power: 3, toughness: 3 }),
        creature("x", "A", { power: 2, toughness: 2 }),
      ],
      attacks: [attack("fs", "B"), attack("borrowed", "B"), attack("x", "B")],
      blocks: [block("stolen", "x")],
    };
    const first = resolveCombatDamageStep(input, "first-strike");
    expect(first.losses.map((l) => l.player)).toEqual(["B"]);
    const ids = first.next.creatures.map((c) => c.id);
    expect(ids).not.toContain("borrowed"); // owned by B: leaves the game
    expect(first.next.creatures.find((c) => c.id === "stolen")?.controller).toBe("C");
    expect(first.next.removedFromCombat).toEqual(["stolen"]);
    // In the regular step the stolen creature deals and takes no damage; x stays blocked (509.1h).
    const second = resolveCombatDamageStep(first.next, "regular");
    expect(second.result.events).toEqual([]);
  });

  it("CR 800.4a: a player who loses in the first-strike step leaves; their blockers deal no regular damage", () => {
    const input: CombatDamageInput = {
      players: [player("A"), player("B", { life: 3 }), player("C")],
      creatures: [
        creature("fs", "A", { power: 3, keywords: ["first strike"] }),
        creature("x", "A", { power: 1, toughness: 1 }),
        creature("bb", "B", { power: 5, toughness: 5 }),
      ],
      attacks: [attack("fs", "B"), attack("x", "B")],
      blocks: [block("bb", "x")],
    };
    const r = resolveCombatDamage(input);
    expect(r.losses).toEqual([{ player: "B", reason: "life", cr: "704.5a" }]);
    expect(r.destroyed).toEqual([]); // bb left with B before dealing damage
    expect(r.players.find((p) => p.id === "B")?.life).toBe(0);
  });
});
