/**
 * T-193 corpus: the owner's Earthbend deck (commander Toph, the First Metalbender) and the bot deck's bending cards,
 * end to end through submit() with the effects runtime: every bend card works without a manual window.
 */
import { describe, expect, it } from "vitest";
import { liveCharacteristics, modsOf } from "../../../src/engine/cards.ts";
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  answer,
  attack,
  bf,
  board,
  cast,
  counters,
  decision,
  noManual,
  perm,
  resolveAll,
  settleTriggers,
  submit,
  tableCard,
  toStep,
} from "./helpers.ts";

const G = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });
const W = (extra: object = {}) => ({ commander: "Akroma, Angel of Wrath", basic: "Plains", ...extra });
const FORESTS = (n: number): string[] => Array.from({ length: n }, () => "Forest");

function chars(s: GameState, id: number) {
  const c = tableCard(s, id);
  if (!c) throw new Error(`no card ${id}`);
  return liveCharacteristics(s, c);
}
const isCreature = (s: GameState, id: number): boolean => chars(s, id).types.includes("Creature");

/** Answers the open trigger-target decision with this land. */
function targetLand(s: GameState, land: number): GameState {
  const d = decision(s, "triggerTargets");
  const spec = d.kind === "triggerTargets" ? d.specs[0]?.id : "t0";
  return answer(s, d, { targets: { [spec ?? "t0"]: [{ card: land }] } });
}

describe("corpus: the owner's Earthbend cards (T-193)", () => {
  it("CR 601.2h, 701.66a: Toph, Greatest Earthbender earthbends X = the mana spent to cast her; land creatures get double strike", () => {
    let s = board([
      G({ hand: ["Toph, Greatest Earthbender"], battlefield: ["Mountain", ...FORESTS(4)] }),
      W(),
    ]);
    s = cast(s, 0, "Toph, Greatest Earthbender");
    s = resolveAll(s);
    const land = perm(s, 0, "Forest", 3);
    s = targetLand(s, land);
    s = resolveAll(s);
    noManual(s);
    expect(isCreature(s, land)).toBe(true);
    expect(counters(s, land)["+1/+1"]).toBe(4);
    expect(modsOf(s, land).keywords).toContain("double strike");
  });

  it("CR 122.1, 701.66a: Toph, Earthbending Master gets experience on landfall and earthbends X = experience when you attack", () => {
    let s = board([G({ hand: ["Forest"], battlefield: ["Toph, Earthbending Master", ...FORESTS(2)] }), W()]);
    s = submit(s, 0, { type: "playLand", card: s.table.players[0]?.zones.hand[0]?.id });
    s = resolveAll(s);
    noManual(s);
    expect(s.table.players[0]?.counters.experience).toBe(1);
    s = attack(s, 0, [["Toph, Earthbending Master", 1]]);
    s = resolveAll(s);
    const land = perm(s, 0, "Forest");
    s = targetLand(s, land);
    s = resolveAll(s);
    noManual(s);
    expect(counters(s, land)["+1/+1"]).toBe(1);
    expect(isCreature(s, land)).toBe(true);
  });

  it("CR 605.1b: Badgermole Cub adds an additional {G} when an earthbended land (a creature) is tapped for mana", () => {
    let s = board([G({ hand: ["Badgermole Cub"], battlefield: FORESTS(3), autoPass: false }), W()]);
    const pay = (s.table.players[0]?.zones.battlefield ?? []).slice(0, 2).map((c) => c.id);
    s = submit(s, 0, {
      type: "castSpell",
      card: s.table.players[0]?.zones.hand[0]?.id,
      payment: { sources: pay },
    });
    s = resolveAll(s);
    const land = perm(s, 0, "Forest", 2);
    s = targetLand(s, land);
    s = resolveAll(s);
    expect(isCreature(s, land)).toBe(true);
    const hint = engine.legalIntents(s, 0, engine.effectsRuntime).abilities.find((a) => a.card === land);
    s = submit(s, 0, { type: "activateAbility", card: land, ability: hint?.ability ?? 0 });
    noManual(s);
    expect(s.pools[0]?.units.map((u) => u.type)).toEqual(["G", "G"]);
  });

  it("CR 613.1d: under Toph, the First Metalbender a nontoken artifact is a land: Sol Ring can be earthbended", () => {
    let s = board([
      {
        commander: "Toph, the First Metalbender",
        basic: "Forest",
        commanderOnBattlefield: true,
        hand: ["Earthbending Lesson"],
        battlefield: ["Sol Ring", ...FORESTS(4)],
      },
      W(),
    ]);
    const ring = perm(s, 0, "Sol Ring");
    expect(chars(s, ring).types).toEqual(expect.arrayContaining(["Artifact", "Land"]));
    const forests = (s.table.players[0]?.zones.battlefield ?? []).filter((c) => c.face.name === "Forest");
    s = submit(s, 0, {
      type: "castSpell",
      card: s.table.players[0]?.zones.hand[0]?.id,
      targets: { t0: [{ card: ring }] },
      payment: { sources: forests.map((c) => c.id) },
    });
    s = resolveAll(s);
    noManual(s);
    expect(isCreature(s, ring)).toBe(true);
    expect(counters(s, ring)["+1/+1"]).toBe(4);
  });

  it("CR 702.11a: Avatar Kyoshi, Earthbender has hexproof during her controller's turn only", () => {
    // No land: her beginning-of-combat earthbend has no target and is removed (CR 603.3d).
    let s = board([G({ battlefield: ["Avatar Kyoshi, Earthbender"], basic: "Wastes" }), W()]);
    const kyoshi = perm(s, 0, "Avatar Kyoshi, Earthbender");
    expect(modsOf(s, kyoshi).keywords).toContain("hexproof");
    s = toStep(s, "upkeep", 1);
    expect(s.turn?.turn.active).toBe("p1");
    expect(modsOf(s, kyoshi).keywords).not.toContain("hexproof");
  });

  it("CR 604.3: Toph, the Blind Bandit's power is the number of +1/+1 counters on lands you control", () => {
    let s = board([G({ hand: ["Toph, the Blind Bandit"], battlefield: FORESTS(4) }), W()]);
    s = cast(s, 0, "Toph, the Blind Bandit");
    s = resolveAll(s);
    const land = perm(s, 0, "Forest", 3);
    s = targetLand(s, land);
    s = resolveAll(s);
    noManual(s);
    const toph = perm(s, 0, "Toph, the Blind Bandit");
    expect(modsOf(s, toph).power + (chars(s, toph).power ?? 0)).toBe(2);
    void bf;
    void settleTriggers;
  });

  it("CR 603.12, 603.4: Earthbender Ascension: landfall adds a quest counter; at four, the reflexive trigger targets a creature", () => {
    let s = board([
      G({
        hand: ["Forest", "Forest"],
        battlefield: ["Earthbender Ascension", "Grizzly Bears"],
        autoPass: false,
      }),
      W(),
    ]);
    const asc = perm(s, 0, "Earthbender Ascension");
    // Three quest counters already (test setup on the table).
    s = {
      ...s,
      table: {
        ...s.table,
        players: s.table.players.map((p) =>
          p.seat !== 0
            ? p
            : {
                ...p,
                zones: {
                  ...p.zones,
                  battlefield: p.zones.battlefield.map((c) =>
                    c.id === asc ? { ...c, counters: { quest: 3 } } : c,
                  ),
                },
              },
        ),
      },
    };
    s = submit(s, 0, { type: "playLand", card: s.table.players[0]?.zones.hand[0]?.id });
    s = resolveAll(s);
    // The landfall trigger itself has no target; its reflexive trigger does (CR 603.12).
    const bears = perm(s, 0, "Grizzly Bears");
    const d = decision(s, "triggerTargets");
    expect(d.kind === "triggerTargets" && d.specs[0]?.candidates).toContainEqual({ card: bears });
    s = answer(s, d, {
      targets: { [d.kind === "triggerTargets" ? (d.specs[0]?.id ?? "t0") : "t0"]: [{ card: bears }] },
    });
    s = resolveAll(s);
    noManual(s);
    expect(counters(s, asc).quest).toBe(4);
    expect(counters(s, bears)["+1/+1"]).toBe(1);
    expect(modsOf(s, bears).keywords).toContain("trample");
  });

  it("CR 603.3d: with no creature to target, Earthbender Ascension's landfall still adds its quest counter", () => {
    let s = board([G({ hand: ["Forest"], battlefield: ["Earthbender Ascension"], basic: "Wastes" }), W()]);
    const asc = perm(s, 0, "Earthbender Ascension");
    s = submit(s, 0, { type: "playLand", card: s.table.players[0]?.zones.hand[0]?.id });
    s = resolveAll(s);
    noManual(s);
    expect(counters(s, asc).quest).toBe(1);
  });
});
