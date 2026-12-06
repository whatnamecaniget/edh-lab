import { REPLAY_SCHEMA_VERSION } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { parseGameLog } from "../../src/parse/log.ts";
import { buildReplay } from "../../src/replay/build.ts";

/** A two-player synthetic log in Forge 2.0.16's format (see fixtures/real for the real thing). */
const A = "Ai(1)-Alpha";
const B = "Ai(2)-Beta";
const HEADER = `${A} vs ${B} - one game of Commander seed 1`;
const SEATS = ["Alpha", "Beta"];
const COMMANDERS = [["Krenko, Mob Boss"], ["Tifa Lockhart"]];

function replayOf(lines: string[], result?: Parameters<typeof buildReplay>[1]["result"]) {
  const events = parseGameLog([HEADER, ...lines].join("\n"), { commanders: COMMANDERS });
  return buildReplay(events, { seats: SEATS, commanders: COMMANDERS, ...(result ? { result } : {}) });
}

const TURN1 = [`Turn: Turn 1 (${A})`, `Phase: ${A}'s Main phase, precombat`];
const TURN2 = [`Turn: Turn 2 (${B})`, `Phase: ${B}'s Main phase, precombat`];

describe("buildReplay: frames", () => {
  it("one frame per log entry, phase lines folded into the frames' phase; i and turn never decrease", () => {
    const r = replayOf([
      `Mulligan: ${A} has kept a hand of 7 cards`,
      ...TURN1,
      `Land: ${A} played Mountain (10)`,
      ...TURN2,
      `Land: ${B} played Forest (20)`,
    ]);
    expect(r.schemaVersion).toBe(REPLAY_SCHEMA_VERSION);
    expect(r.frames.map((f) => [f.i, f.turn, f.seat, f.phase ?? null, f.text])).toEqual([
      [0, 0, 0, null, `Mulligan: ${A} has kept a hand of 7 cards`],
      [1, 1, 0, null, `Turn: Turn 1 (${A})`],
      [2, 1, 0, "Main phase, precombat", `Land: ${A} played Mountain (10)`],
      [3, 2, 1, null, `Turn: Turn 2 (${B})`],
      [4, 2, 1, "Main phase, precombat", `Land: ${B} played Forest (20)`],
      [5, 2, 1, "Main phase, precombat", "Game over: no result logged (unknown)"],
    ]);
    expect(r.turns).toBe(2);
    expect(r.firstSeat).toBe(0);
  });

  it("an unparsed line becomes a text-only frame with the board unchanged", () => {
    const r = replayOf([...TURN1, `Land: ${A} played Mountain (10)`, "Information: a line nobody parses"]);
    const [land, odd] = r.frames.slice(-3);
    expect(odd?.text).toBe("Information: a line nobody parses");
    expect(odd?.battlefield).toEqual(land?.battlefield);
    expect(odd?.life).toEqual(land?.life);
    expect(odd?.boardConfidence).toBe("log");
  });

  it("the last frame carries the winner and the end reason", () => {
    const r = replayOf([...TURN1], { winner: 1, endReason: "commander" });
    const last = r.frames.at(-1);
    expect(last).toMatchObject({
      winner: 1,
      endReason: "commander",
      text: "Game over: Beta won (commander)",
    });
    expect([r.winner, r.endReason]).toEqual([1, "commander"]);
    expect(r.frames.slice(0, -1).every((f) => f.winner === undefined && f.endReason === undefined)).toBe(
      true,
    );
    const timeout = replayOf([...TURN1], { winner: null, endReason: "timeout" });
    expect(timeout.frames.at(-1)).toMatchObject({ winner: null, endReason: "timeout" });
    expect(timeout.frames.at(-1)?.text).toBe("Game over: no winner (timeout)");
  });
});

describe("buildReplay: life", () => {
  it("CR 903.7: each player starts at 40 life; life follows the logged `a > b` totals", () => {
    const r = replayOf([...TURN1, `Life: Life: ${B} 40 > 37`, `Life: Life: ${A} 40 > 42`]);
    expect(r.frames[0]?.life).toEqual([40, 40]);
    expect(r.frames.at(-2)?.life).toEqual([42, 37]);
  });

  it("CR 800.4a: a player at 0 life leaves the game and their permanents leave with them (estimated)", () => {
    const r = replayOf([...TURN1, `Land: ${A} played Mountain (10)`, `Life: Life: ${A} 3 > 0`]);
    const f = r.frames.at(-2);
    expect(f?.life).toEqual([0, 40]);
    expect(f?.battlefield).toEqual([[], []]);
    expect(f?.boardConfidence).toBe("estimated");
  });
});

describe("buildReplay: battlefield, graveyard, exile", () => {
  it("CR 305.1: a land play puts the land onto its player's battlefield (from the log)", () => {
    const r = replayOf([...TURN1, `Land: ${A} played Mountain (10)`]);
    expect(r.frames.at(-2)?.battlefield).toEqual([["Mountain"], []]);
    expect(r.frames.at(-2)?.boardConfidence).toBe("log");
  });

  it("CR 608.3: a resolving permanent spell enters under its caster's control, even on another player's turn", () => {
    const r = replayOf([
      ...TURN1,
      `Add To Stack: ${B} cast Llanowar Elves`,
      "Resolve Stack: Llanowar Elves - Creature 1 / 1",
      `Add To Stack: ${A} cast Sol Ring`,
      "Resolve Stack: Sol Ring",
    ]);
    const elves = r.frames.find((f) => f.text.startsWith("Resolve Stack: Llanowar"));
    expect(elves?.battlefield).toEqual([[], ["Llanowar Elves"]]);
    expect(elves?.boardConfidence).toBe("estimated");
    expect(r.frames.at(-2)?.battlefield).toEqual([["Sol Ring"], ["Llanowar Elves"]]);
  });

  it("CR 608.2n / CR 701.6a: a resolved instant or sorcery goes to its caster's graveyard; a countered spell too", () => {
    const r = replayOf([
      ...TURN1,
      `Add To Stack: ${A} cast Shock`,
      `Add To Stack: ${B} cast Counterspell`,
      "Resolve Stack: Counterspell (31) - Counter Shock (30).",
      "Zone Change: Send countered spell to Graveyard",
    ]);
    expect(r.frames.at(-2)?.graveyard).toEqual([1, 1]);
    expect(r.frames.at(-2)?.battlefield).toEqual([[], []]);
  });

  it("CR 700.4: a permanent put into a graveyard from the battlefield leaves it, by object id", () => {
    const r = replayOf([
      ...TURN1,
      `Land: ${A} played Mountain (10)`,
      `Land: ${A} played Mountain (11)`,
      "Zone Change: Mountain (11) was put into Graveyard from Battlefield.",
      "Zone Change: Mountain (10) was put into Exile from Battlefield.",
    ]);
    const dies = r.frames.at(-3);
    expect(dies?.battlefield).toEqual([["Mountain"], []]);
    expect(dies?.graveyard).toEqual([1, 0]);
    expect(dies?.boardConfidence).toBe("log");
    expect(r.frames.at(-2)?.battlefield).toEqual([[], []]);
    expect(r.frames.at(-2)?.exile).toEqual([1, 0]);
  });

  it("a permanent that entered without an id is matched by name when it dies, then removed", () => {
    const r = replayOf([
      ...TURN1,
      `Add To Stack: ${B} cast Llanowar Elves`,
      "Resolve Stack: Llanowar Elves - Creature 1 / 1",
      "Zone Change: Llanowar Elves (40) was put into Graveyard from Battlefield.",
    ]);
    expect(r.frames.at(-2)?.battlefield).toEqual([[], []]);
    expect(r.frames.at(-2)?.graveyard).toEqual([0, 1]);
  });

  it("an unambiguous damage source teaches the permanent's id, so its later removal is exact", () => {
    const r = replayOf([
      ...TURN1,
      `Add To Stack: ${B} cast Llanowar Elves`,
      "Resolve Stack: Llanowar Elves - Creature 1 / 1",
      `Damage: Llanowar Elves (40) deals 1 combat damage to ${A}.`,
      "Zone Change: Llanowar Elves (40) was put into Exile from Battlefield.",
    ]);
    expect(r.frames.at(-2)?.exile).toEqual([0, 1]);
    expect(r.frames.at(-2)?.boardConfidence).toBe("log");
  });

  it("CR 903.9a: a commander leaving the battlefield goes to the command zone, not the graveyard or exile", () => {
    const r = replayOf([
      ...TURN1,
      `Add To Stack: ${A} cast Krenko, Mob Boss`,
      "Resolve Stack: Krenko, Mob Boss - Creature 3 / 3",
      "Zone Change: Krenko, Mob Boss (5) was put into Graveyard from Battlefield.",
      `Add To Stack: ${A} cast Krenko, Mob Boss`,
      "Resolve Stack: Krenko, Mob Boss - Creature 3 / 3",
      "Zone Change: Krenko, Mob Boss (5) was put into Exile from Battlefield.",
    ]);
    const end = r.frames.at(-2);
    expect(end?.battlefield).toEqual([[], []]);
    expect([end?.graveyard, end?.exile, end?.commanderCasts]).toEqual([
      [0, 0],
      [0, 0],
      [2, 0],
    ]);
  });

  it("CR 111.7: a token that dies leaves the battlefield and is not counted in the graveyard", () => {
    const r = replayOf([
      ...TURN1,
      `Combat: ${A} assigned Goblin Token (50), Goblin Token (51) and Krenko, Mob Boss (5) to attack ${B}.`,
      "Zone Change: Goblin Token (50) was put into Graveyard from Battlefield.",
    ]);
    const attack = r.frames.find((f) => f.text.startsWith("Combat:"));
    expect(attack?.battlefield).toEqual([["Goblin Token", "Goblin Token", "Krenko, Mob Boss"], []]);
    expect(attack?.boardConfidence).toBe("estimated");
    expect(r.frames.at(-2)?.battlefield).toEqual([["Goblin Token", "Krenko, Mob Boss"], []]);
    expect(r.frames.at(-2)?.graveyard).toEqual([0, 0]);
  });

  it("blockers first seen by id join the blocking player's battlefield", () => {
    const r = replayOf([
      ...TURN1,
      `Combat: ${A} assigned Goblin Token (50) to attack ${B}.`,
      `${B} assigned Hero Token (60) and Y'shtola, Night's Blessed (61) to block Goblin Token (50).`,
    ]);
    expect(r.frames.at(-2)?.battlefield).toEqual([
      ["Goblin Token"],
      ["Hero Token", "Y'shtola, Night's Blessed"],
    ]);
  });

  it("a mana source first seen by id belongs to whoever casts or activates next", () => {
    const r = replayOf([
      ...TURN1,
      "Mana: Forest (70) - {T}: Add {G}.",
      `Add To Stack: ${B} cast Giant Growth`,
      `Land: ${B} played Forest (71)`,
      "Mana: Forest (71) - {T}: Add {G}.",
    ]);
    const cast = r.frames.find((f) => f.text.startsWith("Add To Stack"));
    expect(cast?.battlefield).toEqual([[], ["Forest"]]);
    expect(cast?.boardConfidence).toBe("estimated");
    expect(r.frames.at(-2)?.battlefield).toEqual([[], ["Forest", "Forest"]]);
    expect(r.frames.at(-2)?.boardConfidence).toBe("log");
  });

  it("CR 701.9a: discarded cards count in the graveyard; so do cards Forge logs as surveiled to it", () => {
    const r = replayOf([
      ...TURN1,
      `Discard: ${A} discards Mountain (12).`,
      `Resolve Stack: ${B} surveiled 2 card(s) to the graveyard`,
    ]);
    expect(r.frames.at(-2)?.graveyard).toEqual([1, 2]);
  });

  it("frames do not share arrays (a viewer can keep any frame)", () => {
    const r = replayOf([...TURN1, `Land: ${A} played Mountain (10)`, `Land: ${A} played Mountain (11)`]);
    const [a, b] = r.frames.slice(-3, -1);
    expect(a?.battlefield).toEqual([["Mountain"], []]);
    expect(b?.battlefield).toEqual([["Mountain", "Mountain"], []]);
  });

  const KRENKO_ON_BOARD = [
    `Add To Stack: ${A} cast Krenko, Mob Boss`,
    "Resolve Stack: Krenko, Mob Boss - Creature 3 / 3",
    `Combat: ${A} assigned Krenko, Mob Boss (201) to attack ${B}.`,
  ];

  it("CR 601.2a: recasting a commander removes a stale copy left by an unlogged move (one id per card in Forge)", () => {
    const r = replayOf([
      ...TURN1,
      ...KRENKO_ON_BOARD,
      // Forge prints no line when a commander is bounced or shuffled away; the same card is recast with the same id.
      `Add To Stack: ${A} cast Krenko, Mob Boss`,
      "Resolve Stack: Krenko, Mob Boss - Creature 3 / 3",
      `Combat: ${A} assigned Krenko, Mob Boss (201) to attack ${B}.`,
    ]);
    const recast = r.frames.find((f, i) => i > 1 && f.text.startsWith("Add To Stack"));
    expect(recast?.battlefield).toEqual([[], []]);
    expect(recast?.boardConfidence).toBe("estimated");
    expect(r.frames.at(-2)?.battlefield).toEqual([["Krenko, Mob Boss"], []]);
    expect(r.frames.at(-2)?.commanderCasts).toEqual([2, 0]);
  });

  it("a permanent returned to its owner's hand (Sublime Epiphany, verbose fixture) leaves the battlefield", () => {
    const r = replayOf([
      ...TURN1,
      ...KRENKO_ON_BOARD,
      `Add To Stack: ${B} cast Sublime Epiphany`,
      "Resolve Stack: Sublime Epiphany (20) -  Return target nonland permanent to its owner's hand. (Targeting: Krenko, Mob Boss (201)) Create a token that's a copy of target creature you control. (Targeting: Archmage Emeritus (86)) Target player draws a card.",
    ]);
    expect(r.frames.at(-2)?.battlefield).toEqual([[], []]);
    expect(r.frames.at(-2)?.graveyard).toEqual([0, 1]);
  });

  it("several permanents returned by one spell (`(Targeting: A (id), B (id))`, names with commas) all leave the battlefield", () => {
    const r = replayOf([
      ...TURN1,
      ...KRENKO_ON_BOARD,
      `Combat: ${A} assigned Goblin Guide (202) to attack ${B}.`,
      `Add To Stack: ${B} cast Cyclonic Rift`,
      "Resolve Stack: Cyclonic Rift (30) - Return target nonland permanent you don't control to its owner's hand. (Targeting: Krenko, Mob Boss (201), Goblin Guide (202))",
    ]);
    expect(r.frames.at(-2)?.battlefield).toEqual([[], []]);
  });

  it("several permanents returned to their owners' hands (plural form) all leave the battlefield", () => {
    const r = replayOf([
      ...TURN1,
      ...KRENKO_ON_BOARD,
      `Combat: ${A} assigned Goblin Guide (202) to attack ${B}.`,
      `Add To Stack: ${B} cast Evacuation`,
      "Resolve Stack: Evacuation (31) - Return all creatures to their owners' hands. (Targeting: Krenko, Mob Boss (201), Goblin Guide (202))",
    ]);
    expect(r.frames.at(-2)?.battlefield).toEqual([[], []]);
  });

  it("a permanent shuffled into its owner's library (Chaos Warp, verbose fixture) leaves the battlefield", () => {
    const r = replayOf([
      ...TURN1,
      `Combat: ${A} assigned Alphinaud Leveilleur (77) to attack ${B}.`,
      `Add To Stack: ${B} cast Chaos Warp targeting [Alphinaud Leveilleur (77)]`,
      `Resolve Stack: Chaos Warp (157) - Shuffle Alphinaud Leveilleur (77) into its owner's library. ${B} reveals the top card of ${A}'s library.`,
    ]);
    expect(r.frames.at(-2)?.battlefield).toEqual([[], []]);
    expect(r.frames.at(-2)?.graveyard).toEqual([0, 1]);
  });

  it("CR 608.3b / CR 303.4a: a resolving Aura spell enters the battlefield attached (not the graveyard), with its id", () => {
    const r = replayOf([
      ...TURN1,
      `Add To Stack: ${A} cast Curiosity`,
      "Resolve Stack: Curiosity (9) -  Attach to Thancred Waters (97)",
      "Zone Change: Curiosity (9) was put into Graveyard from Battlefield.",
    ]);
    const resolved = r.frames.find((f) => f.text.startsWith("Resolve Stack"));
    expect(resolved?.battlefield).toEqual([["Curiosity"], []]);
    expect(resolved?.graveyard).toEqual([0, 0]);
    expect(r.frames.at(-2)?.boardConfidence).toBe("log");
    expect(r.frames.at(-2)?.graveyard).toEqual([1, 0]);
  });

  it("a token named by an enters trigger joins the battlefield", () => {
    const r = replayOf([
      ...TURN1,
      "Resolve Stack: Whenever another red creature you control enters, Foundry Street Denizen gets +1/+0 until end of turn. [Zone Changer: Goblin Token (456)]",
    ]);
    expect(r.frames.at(-2)?.battlefield).toEqual([["Goblin Token"], []]);
  });

  it("CR 903.10a: 21 combat damage from one commander removes that player's permanents; non-combat does not count", () => {
    const hit = (n: number, kind: string) => `Damage: Tifa Lockhart (302) deals ${n} ${kind} damage to ${A}.`;
    const r = replayOf([
      ...TURN1,
      `Land: ${A} played Mountain (10)`,
      hit(14, "non-combat"),
      hit(3, "combat"),
      hit(5, "combat"),
      `Damage: Goblin Token (50) deals 20 combat damage to ${A}.`,
      hit(12, "combat"),
      hit(1, "combat"),
    ]);
    const damage = r.frames.filter((f) => f.text.startsWith("Damage"));
    expect(damage.map((f) => f.battlefield[0]?.length)).toEqual([1, 1, 1, 1, 1, 0]);
    expect(damage[5]?.boardConfidence).toBe("estimated");
  });

  it("CR 903.10a: the commander damage tally is per object id: two objects of one name do not add up", () => {
    const hit = (id: number, n: number) => `Damage: Tifa Lockhart (${id}) deals ${n} combat damage to ${A}.`;
    const r = replayOf([...TURN1, `Land: ${A} played Mountain (10)`, hit(302, 12), hit(777, 12)]);
    const damage = r.frames.filter((f) => f.text.startsWith("Damage"));
    expect(damage.map((f) => f.battlefield[0]?.length)).toEqual([1, 1]);
    const same = replayOf([...TURN1, `Land: ${A} played Mountain (10)`, hit(302, 12), hit(302, 12)]);
    expect(
      same.frames.filter((f) => f.text.startsWith("Damage")).map((f) => f.battlefield[0]?.length),
    ).toEqual([1, 0]);
  });

  it("CR 800.4a: in the final frame every player but the winner has left the game with their permanents", () => {
    const lines = [...TURN1, `Land: ${A} played Mountain (10)`, `Land: ${B} played Forest (20)`];
    const won = replayOf(lines, { winner: 1, endReason: "poison" }).frames.at(-1);
    expect(won?.battlefield).toEqual([[], ["Forest"]]);
    expect(won?.boardConfidence).toBe("estimated");
    const timeout = replayOf(lines, { winner: null, endReason: "timeout" }).frames.at(-1);
    expect(timeout?.battlefield).toEqual([["Mountain"], ["Forest"]]);
    expect(timeout?.boardConfidence).toBe("log");
  });
});
