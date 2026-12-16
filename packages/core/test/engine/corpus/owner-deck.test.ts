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
  life,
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

  it("CR 500.8, 508.1c: Bumi, Unleashed: after his combat damage, lands untap and only land creatures attack in the extra combat", () => {
    let s = board([
      G({ battlefield: ["Bumi, Unleashed", "Grizzly Bears", "Dryad Arbor", ...FORESTS(2)] }),
      W(),
    ]);
    s = attack(s, 0, [["Bumi, Unleashed", 1]]);
    s = resolveAll(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(s.log.some((e) => /Only land creatures can attack/.test(e.text))).toBe(true);
    s = toStep(s, "declareAttackers", 0);
    const second =
      engine.legalIntents(s, 0, engine.effectsRuntime).attack?.candidates.map((c) => c.card) ?? [];
    expect(second).toContain(perm(s, 0, "Dryad Arbor"));
    expect(second).not.toContain(perm(s, 0, "Grizzly Bears"));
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

describe("corpus: the bot deck's Airbend and Waterbend cards (T-193)", () => {
  const U = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Island", ...extra });

  it("CR 701.65a: Aang, the Last Airbender exiles a permanent; its owner casts it from exile for {2}", () => {
    let s = board([
      U({ hand: ["Aang, the Last Airbender"], battlefield: ["Plains", "Plains", "Island", "Island"] }),
      W({ battlefield: ["Grizzly Bears", "Forest", "Forest"], autoPass: false }),
    ]);
    const bears = perm(s, 1, "Grizzly Bears");
    s = cast(s, 0, "Aang, the Last Airbender");
    s = resolveAll(s);
    const d = decision(s, "triggerTargets");
    s = answer(s, d, {
      targets: { [d.kind === "triggerTargets" ? (d.specs[0]?.id ?? "t0") : "t0"]: [{ card: bears }] },
    });
    s = resolveAll(s);
    noManual(s);
    expect(bf(s, 1)).not.toContain("Grizzly Bears");
    const exiled = s.table.players[1]?.zones.exile.find((c) => c.face.name === "Grizzly Bears");
    expect(exiled).toBeDefined();
    // On its owner's turn: cast for {2} from exile.
    s = toStep(s, "main", 1);
    const hint = engine.legalIntents(s, 1, engine.effectsRuntime).casts.find((h) => h.card === exiled?.id);
    expect(hint).toMatchObject({ from: "exile", cost: "{2}", castable: true });
    s = submit(s, 1, { type: "castSpell", card: exiled?.id, from: "exile" });
    s = resolveAll(s);
    expect(bf(s, 1)).toContain("Grizzly Bears");
    expect(
      s.table.players[1]?.zones.battlefield.filter((c) => c.face.name === "Forest" && c.tapped),
    ).toHaveLength(2);
  });

  it("CR 701.65a, 601.2: Appa airbends your own permanents; casting one from exile makes an Ally token", () => {
    let s = board([
      U({
        hand: ["Appa, Steadfast Guardian"],
        battlefield: ["Grizzly Bears", "Plains", "Plains", ...Array(5).fill("Island")],
        autoPass: false,
      }),
      W(),
    ]);
    s = cast(s, 0, "Appa, Steadfast Guardian");
    s = resolveAll(s);
    const bears = perm(s, 0, "Grizzly Bears");
    const d = decision(s, "triggerTargets");
    s = answer(s, d, {
      targets: { [d.kind === "triggerTargets" ? (d.specs[0]?.id ?? "t0") : "t0"]: [{ card: bears }] },
    });
    s = resolveAll(s);
    noManual(s);
    const exiled = s.table.players[0]?.zones.exile.find((c) => c.face.name === "Grizzly Bears");
    s = submit(s, 0, { type: "castSpell", card: exiled?.id, from: "exile" });
    s = resolveAll(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(bf(s, 0)).toContain("Grizzly Bears");
    expect(bf(s, 0).some((n) => /Ally/.test(n))).toBe(true);
  });

  it("CR 701.67a, 701.27a: Aang, Swift Savior's Waterbend {8} is paid by tapping, and he transforms", () => {
    let s = board([
      U({
        battlefield: [
          "Aang, Swift Savior // Aang and La, Ocean's Fury",
          ...Array(6).fill("Island"),
          "Grizzly Bears",
          "Sol Ring",
        ],
        autoPass: false,
      }),
      W(),
    ]);
    const aang = perm(s, 0, "Aang, Swift Savior // Aang and La, Ocean's Fury");
    const hint = engine
      .legalIntents(s, 0, engine.effectsRuntime)
      .abilities.find((a) => a.card === aang && a.kind === "activated");
    expect(hint?.activatable).toBe(true);
    s = submit(s, 0, { type: "activateAbility", card: aang, ability: hint?.ability ?? 0 });
    s = resolveAll(s);
    noManual(s);
    expect(s.permanents[String(aang)]?.face).toBe(1);
    expect(s.log.some((e) => e.cr === "701.27a")).toBe(true);
  });

  it("CR 701.65a: Aang, Swift Savior airbends a spell on the stack; its owner may cast it again for {2}", () => {
    let s = board([
      U({
        hand: ["Aang, Swift Savior // Aang and La, Ocean's Fury"],
        battlefield: ["Plains", "Plains", "Island", "Island", "Island"],
        autoPass: false,
      }),
      {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        hand: ["Lightning Bolt"],
        battlefield: ["Mountain", "Mountain", "Mountain"],
        autoPass: false,
      },
    ]);
    // Ben bolts Ann; Ann flashes Aang in and airbends the Bolt (CR 701.65a: spells too).
    s = submit(s, 0, { type: "passPriority" });
    s = cast(s, 1, "Lightning Bolt", { targets: { t0: [{ player: 0 }] } });
    const bolt = s.turn?.stack.at(-1)?.id as string;
    s = submit(s, 1, { type: "passPriority" });
    s = cast(s, 0, "Aang, Swift Savior // Aang and La, Ocean's Fury");
    s = submit(s, 0, { type: "passPriority" });
    s = submit(s, 1, { type: "passPriority" });
    const d = decision(s, "triggerTargets");
    expect(d.kind === "triggerTargets" && d.specs[0]?.candidates).toContainEqual({ stack: bolt });
    s = answer(s, d, {
      targets: { [d.kind === "triggerTargets" ? (d.specs[0]?.id ?? "t0") : "t0"]: [{ stack: bolt }] },
    });
    s = resolveAll(s);
    noManual(s);
    expect(life(s, 0)).toBe(40);
    const exiled = s.table.players[1]?.zones.exile.find((c) => c.face.name === "Lightning Bolt");
    expect(exiled).toBeDefined();
    const hint = engine
      .legalIntents(toStep(s, "main", 1), 1, engine.effectsRuntime)
      .casts.find((h) => h.card === exiled?.id);
    expect(hint).toMatchObject({ from: "exile", cost: "{2}" });
  });

  it("CR 603.7, 701.27a: Aang, at the Crossroads transforms at the beginning of the next upkeep after a creature leaves", () => {
    let s = board([
      U({
        battlefield: ["Aang, at the Crossroads // Aang, Destined Savior", "Grizzly Bears"],
        autoPass: false,
      }),
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Murder"],
        battlefield: ["Swamp", "Swamp", "Swamp"],
        autoPass: false,
      },
    ]);
    const aang = perm(s, 0, "Aang, at the Crossroads // Aang, Destined Savior");
    s = toStep(s, "main", 0);
    s = submit(s, 0, { type: "passPriority" });
    s = cast(s, 1, "Murder", { targets: { t0: [{ card: perm(s, 0, "Grizzly Bears") }] } });
    s = resolveAll(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(s.delayed?.length).toBe(1);
    s = toStep(s, "upkeep", 1);
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(s.permanents[String(aang)]?.face).toBe(1);
  });
});
