/**
 * T-172: spells resolved by the oracle-text runtime, real cards from the data branch.
 */
import { describe, expect, it } from "vitest";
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
  resolveStack,
  rig,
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
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Lightning Bolt"), targets: { t0: [{ player: 1 }] } });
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
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Lightning Bolt"), targets: { t0: [{ card: bears }] } });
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
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Lightning Bolt"), targets: { t0: [{ player: 1 }] } });
    s = passUntil(s, (x) => x.turn?.priority === "p1");
    const bolt = s.turn?.stack[0]?.id as string;
    s = submit(s, 1, { type: "castSpell", card: id(s, 1, "hand", "Counterspell"), targets: { t0: [{ stack: bolt }] } });
    s = resolveStack(s);
    expect(life(s, 1)).toBe(40);
    expect(ids(s, 0, "graveyard", "Lightning Bolt")).toHaveLength(1);
    expect(ids(s, 1, "graveyard", "Counterspell")).toHaveLength(1);
    expect(s.turn?.stack).toEqual([]);
    noManual(s);
  });
});
