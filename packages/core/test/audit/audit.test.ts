/**
 * T-196a: the tapes (real four-player games through engine.submit) and the comparison of the oracle with the
 * effects runtime. Faulty runtimes show that each class of mistake is caught; the real runtime is held to the
 * oracle on staples that work today.
 */
import { describe, expect, it } from "vitest";
import { auditable, auditCard } from "../../src/audit/audit.ts";
import { buildTapes, findCard, probes, sagaTapes } from "../../src/audit/tapes.ts";
import type { GameState, TriggerEvent, TriggerInstance } from "../../src/engine/index.ts";
import { CARDS, card } from "./helpers.ts";

const TAPES = buildTapes(probes(CARDS));

/** A runtime that answers every event with one trigger instance of the card (a reminder or a real trigger). */
function always(name: string, text: string) {
  const c = card(name);
  const inst: TriggerInstance = { controller: 0, source: 1, name, text, oracleId: c.oid };
  return { triggersFor: () => [inst] };
}

describe("audit tapes", () => {
  it("CR 603.2: every tape plays through the engine without a refusal, and every engine event is described", () => {
    expect(TAPES.length).toBeGreaterThan(100);
    for (const t of TAPES) {
      expect(t.problems, `${t.id} ${t.actor}/${t.active}`).toEqual([]);
      expect(t.unlabelled, `${t.id} ${t.actor}/${t.active}`).toEqual([]);
    }
  });

  it("CR 505.1: the engine raises an event for everything the drivers do, the main phases beginning included (T-197)", () => {
    const missing = new Set<string>();
    for (const t of TAPES)
      for (const e of t.events)
        if (e.calls.length === 0)
          missing.add(e.event.kind === "step" ? `step ${e.event.step}` : e.event.kind);
    expect([...missing].sort()).toEqual([]);
  });

  it("CR 305.1 + 701.23a: the fetch tape is the owner's line: Arid Mesa played, cracked, a Mountain enters", () => {
    const fetch = TAPES.find((t) => t.id === "fetch" && t.active === 0);
    expect(fetch?.events.map((e) => e.event.kind)).toEqual([
      "enters",
      "tapped",
      "loseLife",
      "leaves",
      "search",
      "enters",
    ]);
    expect(fetch?.events.every((e) => e.calls.length === 1)).toBe(true);
  });
});

describe("audit classes (faulty runtimes)", () => {
  it("CR 603.2: a reminder for a trigger whose condition is false is a window-wrong finding (Suki, another player's land)", () => {
    const text =
      "Check whether this triggers: Whenever another permanent you control leaves the battlefield during your turn, create a 1/1 white Ally creature token. This ability triggers only once each turn.";
    const r = auditCard(card("Suki, Courageous Rescuer"), TAPES, always("Suki, Courageous Rescuer", text));
    const wrong = r.findings.find((f) => f.cls === "window-wrong");
    expect(wrong?.count).toBeGreaterThan(100);
    // Where it does trigger, the reminder is only "not automated".
    expect(r.findings.find((f) => f.cls === "not-automated")?.example.oracle).toBe("fires");
    expect(r.findings.some((f) => f.cls === "fires-wrong")).toBe(false);
  });

  it("CR 603.2: an automatic trigger for the wrong player is a fires-wrong finding (Impact Tremors, an opponent's creature)", () => {
    const text = "Whenever a creature you control enters, this enchantment deals 1 damage to each opponent.";
    const r = auditCard(card("Impact Tremors"), TAPES, always("Impact Tremors", text));
    const wrong = r.findings.find((f) => f.cls === "fires-wrong");
    expect(wrong?.count).toBeGreaterThan(100);
    expect(wrong?.example.oracle).toBe("silent");
  });

  it("CR 603.2: a trigger that never happens is a silent-wrong finding (Soul Warden, Coalition Relic's main phase)", () => {
    const never = { triggersFor: () => [] };
    const warden = auditCard(card("Soul Warden"), TAPES, never);
    expect(warden.findings.map((f) => f.cls)).toEqual(["silent-wrong"]);
    expect(warden.findings[0]?.example.event).toMatch(/^enters creature/);
    // T-197: the engine raises the main phases' beginning, so a main phase trigger left out is silent-wrong now.
    const relic = auditCard(card("Coalition Relic"), TAPES, never);
    expect(relic.findings.map((f) => f.cls)).toEqual(["silent-wrong"]);
  });
});

describe("audit of the effects runtime", () => {
  it.each([
    "Lotus Cobra",
    "Rhystic Study",
    "Smothering Tithe",
    "Mulldrifter",
    "Blood Artist",
    "Soul Warden",
    "Impact Tremors",
    "Aura Shards",
    "Young Pyromancer",
    "Karlov of the Ghost Council",
    "Felidar Retreat",
  ])("CR 603.2: %s triggers for the right player, the right event and nothing else", (name) => {
    const r = auditCard(card(name), TAPES);
    expect(r.read).toBe(r.abilities);
    expect(r.compared).toBeGreaterThan(1000);
    expect(r.unmatched).toBe(0);
    expect(r.findings).toEqual([]);
  });

  it("CR 603.2: Suki and Katara never trigger automatically for the wrong player (reminders are counted apart)", () => {
    for (const name of ["Suki, Courageous Rescuer", "Katara, Waterbending Master"]) {
      const classes = auditCard(card(name), TAPES).findings.map((f) => f.cls);
      expect(classes).not.toContain("fires-wrong");
      expect(classes).not.toContain("silent-wrong");
    }
  });

  it("CR 704.5s, 701.21a: the saga tape: a Saga the state-based check sacrifices triggers Mayhem Devil for every seat (T-197 review)", () => {
    const sagas = sagaTapes(probes(CARDS));
    expect(sagas).toHaveLength(16);
    for (const t of sagas) {
      expect(t.problems, `${t.actor}/${t.active}`).toEqual([]);
      expect(t.unlabelled, `${t.actor}/${t.active}`).toEqual([]);
    }
    const r = auditCard(card("Mayhem Devil"), sagas);
    expect(r.compared).toBeGreaterThan(0);
    expect(r.unmatched).toBe(0);
    expect(r.findings).toEqual([]);
  });

  it("CR 603.1: only permanents with a triggered paragraph are audited", () => {
    expect(auditable(card("Soul Warden"))).toBe(true);
    expect(auditable(card("Panharmonicon"))).toBe(false);
    expect(auditable(card("Fog"))).toBe(false);
  });
});

describe("audit: which engine trigger belongs to which ability (review fix)", () => {
  it('CR 603.6a: the parser\'s "enters" for "enters the battlefield" is the same ability (Noble Ox triggers, no finding)', () => {
    const r = auditCard(card("Noble Ox"), TAPES);
    expect(r.unmatched).toBe(0);
    expect(r.findings).toEqual([]);
  });

  it('CR 603.2: an engine trigger the audit can\'t place gives no verdict for that event, never "nothing happened"', () => {
    const warden = card("Soul Warden");
    const strange = {
      triggersFor: () => [
        { controller: 0, source: 1, name: warden.name, oracleId: warden.oid, text: "Lifelink" },
      ],
    };
    const r = auditCard(warden, TAPES, strange);
    expect(r.unmatched).toBeGreaterThan(100);
    expect(r.findings).toEqual([]);
  });

  it("CR 611.3a: the engine's \"control effect ends\" notice is not a trigger and doesn't hide a missing one (Krovikan Whispers)", () => {
    const warden = card("Soul Warden");
    const notice = {
      triggersFor: () => [
        {
          controller: 0,
          source: 1,
          name: warden.name,
          oracleId: warden.oid,
          text: `${warden.name} left the battlefield: its control effect ends. Give the permanent it controlled back by hand (CR 611.3a, 613.1b).`,
        },
      ],
    };
    const r = auditCard(warden, TAPES, notice);
    expect(r.unmatched).toBeGreaterThan(100);
    expect(r.findings.map((f) => f.cls)).toContain("silent-wrong");
  });

  it("CR 603.2d: two triggers for one event are a finding, except on a card whose own static doubles triggers", () => {
    const warden = card("Soul Warden");
    const inst = { controller: 0, source: 1, name: warden.name, oracleId: warden.oid, text: warden.text };
    // Twice whenever a probe creature (Ashcoat Bear) enters: once too often.
    const twice = {
      triggersFor: (g: GameState, e: TriggerEvent) =>
        e.kind === "enters" && findCard(g, e.card)?.face.name === "Ashcoat Bear" ? [inst, inst] : [],
    };
    const plain = auditCard(warden, TAPES, twice).findings;
    expect(plain.map((f) => [f.cls, f.example.oracle, f.example.engine])).toEqual([
      ["fires-wrong", "fires", "triggers x2"],
    ]);
    const doubler = {
      ...warden,
      text: `${warden.text}\nIf a triggered ability of a permanent you control triggers, that ability triggers an additional time.`,
    };
    expect(auditCard(doubler, TAPES, twice).findings).toEqual([]);
  });
});
