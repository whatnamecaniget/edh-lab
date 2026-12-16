/**
 * T-196a: rules mistakes the audit found and that are fixed, each with the real card that showed it.
 */
import { describe, expect, it } from "vitest";
import { auditCard } from "../../src/audit/audit.ts";
import { scanCard } from "../../src/audit/scan.ts";
import { buildTapes, playOut, probes } from "../../src/audit/tapes.ts";
import * as fx from "../../src/rules/effects/index.ts";
import { CARDS, card } from "./helpers.ts";

const P = probes(CARDS);
const TAPES = buildTapes(P);
const classes = (name: string): string[] => auditCard(card(name), TAPES).findings.map((f) => f.cls);
const triggers = (name: string): fx.Ability[] =>
  fx.parseCard(card(name)).faces.flatMap((f) => f.abilities.filter((a) => a.kind === "Triggered"));

describe("flavor words before triggered abilities (CR 207.2d)", () => {
  it('CR 207.2d + 603.6a: Royal Warden\'s "Phalanx Commander — When this creature enters" is a triggered ability and triggers', () => {
    // Scryfall lists the flavor word as a keyword; the parser kept the whole line as an unreadable static.
    expect(triggers("Royal Warden")).toHaveLength(1);
    expect(classes("Royal Warden")).toEqual([]);
    expect(scanCard(card("Royal Warden")).abilities.find((a) => a.kind === "Triggered")?.route).toBe("event");
  });

  it('CR 207.2d + 601.2i: Displacer Kitten\'s "Avoidance" and Red XIII\'s "Cosmo Memory" trigger for their controller only', () => {
    expect(triggers("Displacer Kitten")).toHaveLength(1);
    expect(classes("Displacer Kitten")).toEqual([]);
    expect(triggers("Red XIII, Proud Warrior")).toHaveLength(1);
    expect(classes("Red XIII, Proud Warrior")).toEqual([]);
    const cast = playOut(P, card("Displacer Kitten"), { tape: "fog", source: 0, actor: 0, active: 0 }, 2);
    expect(cast?.triggers).toBe(1);
    const other = playOut(P, card("Displacer Kitten"), { tape: "fog", source: 2, actor: 0, active: 0 }, 2);
    expect(other?.triggers).toBe(0);
  });

  it('CR 702.179: "Max speed —" is not a flavor word: the ability stays unread until the engine knows speed', () => {
    expect(triggers("Rising Chicane")).toEqual([]);
  });
});

describe("combat damage recipients (CR 510.2)", () => {
  it("CR 510.2 + 120.2a: Psychic Frog's \"deals combat damage to a player or planeswalker\" doesn't trigger on damage to a creature", () => {
    // It was read as "deals combat damage" to anything: the Frog drew a card whenever it blocked.
    const frog = triggers("Psychic Frog")[0];
    expect(frog?.kind === "Triggered" && frog.trigger).toMatchObject({
      kind: "DealsDamage",
      combatOnly: true,
      to: "player",
    });
    expect(classes("Psychic Frog")).toEqual([]);
  });
});
