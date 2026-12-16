/**
 * T-196a: static abilities with a controller (anthems, abilities about triggering) and the play-outs: whole games
 * through engine.submit with bots, the human in seat 0 or seat 2.
 */
import { describe, expect, it } from "vitest";
import { auditCard, confirm } from "../../src/audit/audit.ts";
import {
  auditStatics,
  readAnthems,
  readTriggerStatics,
  staticsBoard,
  staticsCandidate,
} from "../../src/audit/statics.ts";
import { buildTapes, playOut, probes } from "../../src/audit/tapes.ts";
import * as engine from "../../src/engine/index.ts";
import { CARDS, card } from "./helpers.ts";

const P = probes(CARDS);
const BOARD = staticsBoard(P);

describe("statics oracle", () => {
  it("CR 613.4c + 109.5: anthems say whose creatures they change (Glorious Anthem, Elesh Norn)", () => {
    expect(readAnthems(card("Glorious Anthem"))).toMatchObject([
      { scope: "you", power: 1, toughness: 1, narrowed: false },
    ]);
    expect(readAnthems(card("Elesh Norn, Grand Cenobite"))).toMatchObject([
      { scope: "you", power: 2, toughness: 2 },
      { scope: "opponent", power: -2, toughness: -2 },
    ]);
    // Suki's "Other creatures you control get +1/+0" is an anthem; a trigger's own pump is not.
    expect(readAnthems(card("Suki, Courageous Rescuer"))).toHaveLength(1);
    expect(readAnthems(card("Soul Warden"))).toEqual([]);
  });

  it("CR 603.2d: abilities about triggering say whose triggers they can touch (Panharmonicon, Katara, Torpor Orb)", () => {
    expect(readTriggerStatics(card("Panharmonicon")).map((s) => s.scope)).toEqual(["you"]);
    expect(readTriggerStatics(card("Katara, the Fearless")).map((s) => s.scope)).toEqual(["you"]);
    expect(readTriggerStatics(card("Torpor Orb")).map((s) => s.scope)).toEqual(["any"]);
    // "This ability triggers only once each turn" inside a triggered ability is not an ability about triggering.
    expect(readTriggerStatics(card("Suki, Courageous Rescuer"))).toEqual([]);
    expect(staticsCandidate(card("Panharmonicon"))).toBe(true);
    expect(staticsCandidate(card("Lotus Cobra"))).toBe(false);
  });
});

describe("statics audit", () => {
  it("CR 613.4c: the runtime applies Glorious Anthem and Elesh Norn to the right players' creatures", () => {
    expect(auditStatics(card("Glorious Anthem"), BOARD)).toEqual([]);
    expect(auditStatics(card("Elesh Norn, Grand Cenobite"), BOARD)).toEqual([]);
  });

  it("CR 613.4c: an anthem that reaches another player's creatures, or none, is a finding (faulty runtimes)", () => {
    const everyone = {
      triggersFor: () => [],
      continuous: () => ({
        pt: Object.fromEntries(BOARD.bears.map((id) => [String(id), { power: 1, toughness: 1 }])),
        keywords: {},
        costs: [],
        flash: [],
      }),
    };
    expect(auditStatics(card("Glorious Anthem"), BOARD, everyone).map((f) => f.cls)).toEqual([
      "anthem-wrong-player",
    ]);
    const nobody = {
      triggersFor: () => [],
      continuous: () => ({ pt: {}, keywords: {}, costs: [], flash: [] }),
    };
    expect(auditStatics(card("Glorious Anthem"), BOARD, nobody).map((f) => f.cls)).toEqual([
      "anthem-not-applied",
    ]);
  });

  it("CR 603.2d: Panharmonicon under another player's control may not turn my trigger into a reminder (faulty runtime)", () => {
    const warden = card("Soul Warden");
    const claims = {
      continuous: () => undefined,
      triggersFor: () => [
        {
          controller: 0,
          source: 1,
          name: warden.name,
          oracleId: warden.oid,
          text: 'Panharmonicon: "..." — check this trigger: Whenever another creature enters, you gain 1 life.',
        },
      ],
    };
    const classes = auditStatics(card("Panharmonicon"), BOARD, claims).map((f) => f.cls);
    expect(classes).toEqual(["claims-triggers", "claims-triggers-wrong"]);
    // Torpor Orb stops everyone's triggers: a reminder for my Warden is in its scope.
    expect(auditStatics(card("Torpor Orb"), BOARD, claims).map((f) => f.cls)).toEqual(["claims-triggers"]);
    // Today's runtime: whatever it does with Panharmonicon, a plain card claims nothing.
    expect(auditStatics(card("Glorious Anthem"), BOARD, engine.effectsRuntime)).toEqual([]);
  });
});

describe("play-outs with bots", () => {
  it("CR 603.3b: Soul Warden's trigger goes on the stack in a whole game, for the human in seat 0 and in seat 2", () => {
    for (const human of [0, 2]) {
      const play = playOut(
        P,
        card("Soul Warden"),
        { tape: "creature", source: 2, actor: 1, active: 1 },
        human,
      );
      expect(play?.problems).toEqual([]);
      expect(play?.triggers).toBe(1);
      expect(play?.reminders).toBe(0);
      expect(play?.windows).toEqual([]);
    }
  });

  it("CR 603.2: the owner's line in a whole game: Lotus Cobra triggers for Arid Mesa and for the fetched Mountain", () => {
    const play = playOut(P, card("Lotus Cobra"), { tape: "fetch", source: 0, actor: 0, active: 0 }, 0);
    expect(play?.problems).toEqual([]);
    expect(play?.triggers).toBe(2);
    // Another player's Cobra sees nothing.
    const other = playOut(P, card("Lotus Cobra"), { tape: "fetch", source: 2, actor: 0, active: 0 }, 0);
    expect(other?.triggers).toBe(0);
    expect(other?.reminders).toBe(0);
  });

  it("CR 603.2: a finding that doesn't show in the whole game is not confirmed (a made-up silent-wrong for Soul Warden)", () => {
    const tapes = buildTapes(P);
    const never = { triggersFor: () => [] };
    const made = auditCard(card("Soul Warden"), tapes, never).findings[0];
    expect(made?.cls).toBe("silent-wrong");
    if (!made) return;
    const played = confirm(P, card("Soul Warden"), made).played;
    expect(played?.of).toBe(2);
    expect(played?.confirmed).toBe(0);
  });
});
