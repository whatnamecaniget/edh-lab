/**
 * Timing read from real oracle text: the hand-written fixtures always run; the whole card pool runs when
 * EDH_DATA_DIR holds cards.json (gunzipped from the `data` branch), as in test/gate.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import {
  canCastNow,
  castCard,
  castSpeedsOf,
  faceHasFlash,
  passPriority,
} from "../../../src/rules/turn/index.ts";
import * as F from "../../fixtures/cards.ts";
import { card, leg } from "../../fixtures/cards.ts";
import { game, passUntil } from "./helpers.ts";

const speeds = (c: CompactCard) => castSpeedsOf(c).map((f) => `${f.face}:${f.speed}`);

describe("timing of real cards", () => {
  it("CR 304.1, 117.1a: instants (Lightning Bolt, Counterspell, Swords to Plowshares) are cast at instant speed", () => {
    for (const c of [F.lightningBolt, F.counterspell, F.swordsToPlowshares, F.cyclonicRift]) {
      expect(castSpeedsOf(c)).toEqual([{ face: c.name, speed: "instant", conditionalFlash: false }]);
    }
  });

  it("CR 307.1: sorceries, artifacts, enchantments and creatures without flash are sorcery speed", () => {
    for (const c of [F.cultivate, F.solRing, F.rhysticStudy, F.atraxa, F.jaceTheMindSculptor]) {
      expect(castSpeedsOf(c)[0]?.speed).toBe("sorcery");
    }
  });

  it("CR 702.8a: Brazen Borrower has flash; its adventure Petty Theft is an instant", () => {
    expect(speeds(F.brazenBorrower)).toEqual(["Brazen Borrower:instant", "Petty Theft:instant"]);
  });

  it("CR 709.3: both halves of Fire // Ice are castable instants", () => {
    expect(speeds(F.fireIce)).toEqual(["Fire:instant", "Ice:instant"]);
  });

  it("CR 305.1: lands are played, not cast (Dryad Arbor is a land even though it is a creature)", () => {
    expect(speeds(F.dryadArbor)).toEqual(["Dryad Arbor:land"]);
    expect(speeds(F.commandTower)).toEqual(["Command Tower:land"]);
  });

  it("CR 712.8: only the front face of a transforming card is cast (Delver of Secrets)", () => {
    expect(speeds(F.delver)).toEqual(["Delver of Secrets:sorcery"]);
  });

  it("CR 702.8a: 'Flashback' is not flash, and conditional flash is flagged rather than assumed", () => {
    expect(faceHasFlash("Flashback {2}{R}")).toBe(false);
    expect(faceHasFlash("Flash\nFlying")).toBe(true);
    expect(faceHasFlash("Flying, flash")).toBe(true);
    expect(faceHasFlash("Flash (You may cast this spell any time you could cast an instant.)")).toBe(true);
    const conditional = card({
      name: "Raff Capashen, Ship's Mage",
      mc: "{2}{W}{U}",
      mv: 4,
      type: "Legendary Creature — Human Wizard",
      text: "Flash\nFlying\nYou may cast historic spells as though they had flash.",
      ci: "WU",
      leg: leg(["commander"]),
    });
    expect(castSpeedsOf(conditional)[0]).toMatchObject({ speed: "instant", conditionalFlash: false });
    const self = card({
      name: "Spectral Sailor Test",
      mc: "{U}",
      mv: 1,
      type: "Creature — Spirit Pirate",
      text: "You may cast this spell as though it had flash if you control a Wizard.",
      ci: "U",
      leg: leg(["commander"]),
    });
    expect(castSpeedsOf(self)[0]).toMatchObject({ speed: "sorcery", conditionalFlash: true });
  });

  it("CR 117.1a: the timing a card reports plugs straight into canCastNow on an opponent's turn", () => {
    const s = passUntil(game().state, "upkeep", "B").state;
    const bolt = castSpeedsOf(F.lightningBolt)[0];
    const cultivate = castSpeedsOf(F.cultivate)[0];
    if (bolt?.speed === "land" || cultivate?.speed === "land" || !bolt || !cultivate)
      throw new Error("bad fixture");
    expect(canCastNow(s, "B", { speed: bolt.speed }).ok).toBe(true);
    expect(canCastNow(s, "B", { speed: cultivate.speed }).ok).toBe(false);
  });
});

describe("castCard reads timing from the card, not from the player", () => {
  const onBsTurn = () => passPriority(passUntil(game().state, "upkeep", "B").state, "B").state; // C has priority
  const input = (name: string) => ({
    kind: "spell" as const,
    controller: "C",
    source: "c-card",
    name,
    targets: [],
  });

  it("CR 307.1: a sorcery can't be cast on another turn, whatever the message claims", () => {
    expect(() => castCard(onBsTurn(), "C", F.cultivate, 0, input("Cultivate"))).toThrow(/307.1/);
  });

  it("CR 117.1a, 702.8a: instants and flash faces can; an engine-granted flash effect lets the sorcery through", () => {
    expect(castCard(onBsTurn(), "C", F.lightningBolt, 0, input("Lightning Bolt")).state.stack).toHaveLength(
      1,
    );
    expect(
      castCard(onBsTurn(), "C", F.brazenBorrower, "Petty Theft", input("Petty Theft")).state.stack,
    ).toHaveLength(1);
    const flashed = castCard(onBsTurn(), "C", F.cultivate, 0, input("Cultivate"), { asThoughFlash: true });
    expect(flashed.state.stack).toHaveLength(1);
  });

  it("CR 305.1: a land face is played, never cast", () => {
    expect(() => castCard(onBsTurn(), "C", F.commandTower, 0, input("Command Tower"))).toThrow(/305.1/);
    expect(() => castCard(onBsTurn(), "C", F.lightningBolt, 3, input("x"))).toThrow(/709.3/);
  });
});

const dir = process.env.EDH_DATA_DIR;

describe.skipIf(!dir)("timing over the whole card pool (EDH_DATA_DIR)", () => {
  const cards = dir ? (JSON.parse(readFileSync(join(dir, "cards.json"), "utf8")) as CompactCard[]) : [];
  const byName = new Map(cards.map((c) => [c.name, c]));
  const get = (n: string) => {
    const c = byName.get(n);
    if (!c) throw new Error(`missing ${n}`);
    return c;
  };

  it("CR 304.1, 305.1: every instant front face is instant speed and every land front face is a land", () => {
    let instants = 0;
    let lands = 0;
    for (const c of cards) {
      const front = castSpeedsOf(c)[0];
      const type = (c.faces?.[0]?.type ?? c.type).split(" // ")[0] ?? "";
      if (/\bLand\b/.test(type)) {
        lands++;
        expect(front?.speed, c.name).toBe("land");
      } else if (/\bInstant\b/.test(type)) {
        instants++;
        expect(front?.speed, c.name).toBe("instant");
      }
    }
    expect(instants).toBeGreaterThan(2000);
    expect(lands).toBeGreaterThan(500);
  });

  it("CR 702.8a: single-faced cards with the Flash keyword read as instant speed (≥ 99 %)", () => {
    const flash = cards.filter((c) => !c.faces && c.kw.includes("Flash") && !/\bInstant\b/.test(c.type));
    const misses = flash.filter((c) => castSpeedsOf(c)[0]?.speed !== "instant").map((c) => c.name);
    expect(flash.length).toBeGreaterThan(300);
    expect(misses.length / flash.length, misses.slice(0, 20).join(", ")).toBeLessThan(0.01);
  });

  it("CR 712.8b, 712.9, 716.3: real multi-face cards (MDFC, adventure, split) list each castable face", () => {
    expect(speeds(get("Valakut Awakening // Valakut Stoneforge"))).toEqual([
      "Valakut Awakening:instant",
      "Valakut Stoneforge:land",
    ]);
    expect(speeds(get("Bonecrusher Giant // Stomp"))).toEqual(["Bonecrusher Giant:sorcery", "Stomp:instant"]);
    expect(speeds(get("Vendilion Clique"))).toEqual(["Vendilion Clique:instant"]);
    expect(speeds(get("Delver of Secrets // Insectile Aberration"))).toEqual(["Delver of Secrets:sorcery"]);
  });
});
