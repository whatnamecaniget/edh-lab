/**
 * T-172: spells resolved by the oracle-text runtime, real cards from the data branch.
 */
import { describe, expect, it } from "vitest";
import * as engine from "../../../src/engine/index.ts";
import {
  answer,
  decision,
  expectJson,
  game,
  id,
  ids,
  life,
  noManual,
  passUntil,
  refused,
  resolveStack,
  rig,
  runtime,
  seat,
  submit,
  toMain,
} from "./helpers.ts";

const red = (cards: string[]) => seat("Ann", "Krenko, Mob Boss", cards, "Mountain");
const blue = (cards: string[]) => seat("Ben", "Thalia, Guardian of Thraben", cards, "Island");

describe("effect runtime: spells", () => {
  it("CR 120.3, 608.2: Lightning Bolt deals 3 damage to a player, automated", () => {
    let s = game([red(["Lightning Bolt"]), blue([])]);
    s = rig(s, 0, "hand", ["Lightning Bolt"]);
    s = rig(s, 0, "battlefield", ["Mountain"]);
    s = toMain(s);
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Lightning Bolt"),
      targets: { t0: [{ player: 1 }] },
    });
    s = resolveStack(s);
    expect(life(s, 1)).toBe(37);
    expect(ids(s, 0, "graveyard", "Lightning Bolt")).toHaveLength(1);
    noManual(s);
    expectJson(s);
  });

  it("CR 120.3e, 704.5g: Lightning Bolt marks lethal damage on a creature, which dies", () => {
    let s = game([red(["Lightning Bolt"]), blue(["Grizzly Bears"])]);
    s = rig(s, 0, "hand", ["Lightning Bolt"]);
    s = rig(s, 0, "battlefield", ["Mountain"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = toMain(s);
    const bears = id(s, 1, "battlefield", "Grizzly Bears");
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Lightning Bolt"),
      targets: { t0: [{ card: bears }] },
    });
    s = resolveStack(s);
    expect(ids(s, 1, "battlefield", "Grizzly Bears")).toEqual([]);
    expect(ids(s, 1, "graveyard", "Grizzly Bears")).toHaveLength(1);
  });

  it("CR 701.6a: Counterspell counters a spell on the stack", () => {
    let s = game([red(["Lightning Bolt"]), blue(["Counterspell"])]);
    s = rig(s, 0, "hand", ["Lightning Bolt"]);
    s = rig(s, 0, "battlefield", ["Mountain"]);
    s = rig(s, 1, "hand", ["Counterspell"]);
    s = rig(s, 1, "battlefield", ["Island", "Island"]);
    s = toMain(s);
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Lightning Bolt"),
      targets: { t0: [{ player: 1 }] },
    });
    s = passUntil(s, (x) => x.turn?.priority === "p1");
    const bolt = s.turn?.stack[0]?.id as string;
    s = submit(s, 1, {
      type: "castSpell",
      card: id(s, 1, "hand", "Counterspell"),
      targets: { t0: [{ stack: bolt }] },
    });
    s = resolveStack(s);
    expect(life(s, 1)).toBe(40);
    expect(ids(s, 0, "graveyard", "Lightning Bolt")).toHaveLength(1);
    expect(ids(s, 1, "graveyard", "Counterspell")).toHaveLength(1);
    expect(s.turn?.stack).toEqual([]);
    noManual(s);
  });

  it("CR 608.2h: Swords to Plowshares exiles a creature; its controller gains life equal to its last known power", () => {
    let s = game([
      seat("Ann", "Thalia, Guardian of Thraben", ["Swords to Plowshares"], "Plains"),
      blue(["Grizzly Bears"]),
    ]);
    s = rig(s, 0, "hand", ["Swords to Plowshares"]);
    s = rig(s, 0, "battlefield", ["Plains"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = toMain(s);
    const bears = id(s, 1, "battlefield", "Grizzly Bears");
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Swords to Plowshares"),
      targets: { t0: [{ card: bears }] },
    });
    s = resolveStack(s);
    expect(ids(s, 1, "exile", "Grizzly Bears")).toHaveLength(1);
    expect(life(s, 1)).toBe(42);
    noManual(s);
  });

  it("CR 701.8a: Wrath of God destroys every creature", () => {
    let s = game([
      seat("Ann", "Thalia, Guardian of Thraben", ["Wrath of God", "Grizzly Bears"], "Plains"),
      blue(["Grizzly Bears", "Llanowar Elves"]),
    ]);
    s = rig(s, 0, "hand", ["Wrath of God"]);
    s = rig(s, 0, "battlefield", ["Plains", "Plains", "Plains", "Plains", "Grizzly Bears"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears", "Llanowar Elves"]);
    s = toMain(s);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Wrath of God") });
    s = resolveStack(s);
    const creatures = s.table.players
      .flatMap((p) => p.zones.battlefield)
      .filter((c) => /Bears|Elves/.test(c.face.name));
    expect(creatures).toEqual([]);
    expect(ids(s, 0, "graveyard", "Grizzly Bears")).toHaveLength(1);
    expect(ids(s, 1, "graveyard", "Llanowar Elves")).toHaveLength(1);
    expect(ids(s, 0, "battlefield", "Plains")).toHaveLength(4);
    noManual(s);
  });

  it("CR 700.2: a modal spell (Abrade) resolves the mode chosen on casting", () => {
    let s = game([red(["Abrade"]), blue(["Sol Ring", "Grizzly Bears"])]);
    s = rig(s, 0, "hand", ["Abrade"]);
    s = rig(s, 0, "battlefield", ["Mountain", "Mountain"]);
    s = rig(s, 1, "battlefield", ["Sol Ring", "Grizzly Bears"]);
    s = toMain(s);
    const ring = id(s, 1, "battlefield", "Sol Ring");
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Abrade"),
      modes: [1],
      targets: { t1: [{ card: ring }] },
    });
    s = resolveStack(s);
    expect(ids(s, 1, "graveyard", "Sol Ring")).toHaveLength(1);
    expect(ids(s, 1, "battlefield", "Grizzly Bears")).toHaveLength(1);
    noManual(s);
  });

  it("CR 701.23a: Rampant Growth asks its caster to search; the land enters tapped and the library is shuffled", () => {
    let s = game([seat("Ann", "Krenko, Mob Boss", ["Rampant Growth"], "Forest"), blue([])]);
    s = rig(s, 0, "hand", ["Rampant Growth"]);
    s = rig(s, 0, "battlefield", ["Forest", "Forest"]);
    s = toMain(s);
    const libBefore = s.table.players[0]?.zones.library.length ?? 0;
    const paid = ids(s, 0, "battlefield", "Forest");
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Rampant Growth") });
    s = resolveStack(s);
    const d = decision(s, "effect");
    expect(d.seat).toBe(0);
    expect(d.kind === "effect" && d.prompt.type).toBe("search");
    const cands = d.kind === "effect" ? (d.prompt.candidates ?? []) : [];
    expect(cands.length).toBe(libBefore);
    // CR 401.2: the searcher may look at the library; nobody else.
    expect(s.table.looks.some((l) => l.viewer === 0 && l.library === 0)).toBe(true);
    s = answer(s, d, { chosen: [cands[0]] });
    expect(ids(s, 0, "battlefield", "Forest")).toHaveLength(3);
    const fetched = s.table.players[0]?.zones.battlefield.filter((c) => !paid.includes(c.id));
    expect(fetched?.map((c) => [c.face.name, c.tapped])).toEqual([["Forest", true]]);
    expect(s.table.players[0]?.zones.library.length).toBe(libBefore - 1);
    expect(s.table.looks.some((l) => l.viewer === 0 && l.library === 0)).toBe(false);
    expect(s.decisions).toEqual([]);
    expectJson(s);
  });

  it("CR 701.23a: Cultivate puts one basic onto the battlefield tapped and the other into the hand", () => {
    let s = game([seat("Ann", "Krenko, Mob Boss", ["Cultivate"], "Forest"), blue([])]);
    s = rig(s, 0, "hand", ["Cultivate"]);
    s = rig(s, 0, "battlefield", ["Forest", "Forest", "Forest"]);
    s = toMain(s);
    const hand = s.table.players[0]?.zones.hand.length ?? 0;
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Cultivate") });
    s = resolveStack(s);
    const d = decision(s, "effect");
    const cands = d.kind === "effect" ? (d.prompt.candidates ?? []) : [];
    s = answer(s, d, { chosen: cands.slice(0, 2) });
    expect(ids(s, 0, "battlefield", "Forest")).toHaveLength(4);
    expect(s.table.players[0]?.zones.hand.length).toBe(hand - 1 + 1);
    expect(s.decisions).toEqual([]);
  });

  it("CR 601.2f: Thalia, Guardian of Thraben makes noncreature spells cost {1} more", () => {
    let s = game([red(["Lightning Bolt"]), blue([])]);
    s = rig(s, 0, "hand", ["Lightning Bolt"]);
    s = rig(s, 0, "battlefield", ["Mountain"]);
    s = rig(s, 1, "battlefield", ["Thalia, Guardian of Thraben"]);
    s = toMain(s);
    const bolt = id(s, 0, "hand", "Lightning Bolt");
    // One Mountain: Bolt now costs {1}{R} and can't be cast.
    expect(engine.legalIntents(s, 0, runtime).casts.find((c) => c.card === bolt)?.castable).toBe(false);
    expect(refused(s, 0, { type: "castSpell", card: bolt, targets: { t0: [{ player: 1 }] } })).toBe("cost");
    s = rig(s, 0, "battlefield", ["Mountain"]);
    s = submit(s, 0, { type: "castSpell", card: bolt, targets: { t0: [{ player: 1 }] } });
    expect(s.table.players[0]?.zones.battlefield.filter((c) => c.tapped)).toHaveLength(2);
  });
});
