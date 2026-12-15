/**
 * T-172 review: wrong automation is worse than manual. Every spell paragraph runs; replacement and static
 * effects the runtime doesn't apply send the event to a manual window; the clear ones are applied.
 */
import { describe, expect, it } from "vitest";
import * as engine from "../../../src/engine/index.ts";
import {
  answer,
  decision,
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

const red = (cards: string[], name = "Ann") => seat(name, "Krenko, Mob Boss", cards, "Mountain");
const white = (cards: string[], name = "Ben") => seat(name, "Thalia, Guardian of Thraben", cards, "Plains");
const manualWindow = (s: engine.GameState) =>
  s.decisions.find((d) => d.kind === "manual" && d.reason === "resolve");

describe("every spell ability resolves", () => {
  it("CR 608.2c: Opt scries 1, then draws a card", () => {
    let s = game([seat("Ann", "Thalia, Guardian of Thraben", ["Opt"], "Island"), white([])]);
    s = rig(s, 0, "hand", ["Opt"]);
    s = rig(s, 0, "battlefield", ["Island"]);
    s = toMain(s);
    const hand = s.table.players[0]?.zones.hand.length ?? 0;
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Opt") });
    s = resolveStack(s);
    const scry = decision(s, "effect");
    expect(scry.kind === "effect" && scry.prompt.type).toBe("scry");
    s = answer(s, scry, { top: [] });
    expect(s.table.players[0]?.zones.hand.length).toBe(hand - 1 + 1);
    noManual(s);
  });

  it("CR 709.3: Ice (Fire // Ice) taps a permanent and draws a card", () => {
    let s = game([seat("Ann", "Krenko, Mob Boss", ["Fire // Ice"], "Island"), white(["Grizzly Bears"])]);
    s = rig(s, 0, "hand", ["Fire // Ice"]);
    s = rig(s, 0, "battlefield", ["Island", "Island"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = toMain(s);
    const hand = s.table.players[0]?.zones.hand.length ?? 0;
    const bears = id(s, 1, "battlefield", "Grizzly Bears");
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Fire // Ice"),
      face: 1,
      targets: { t0: [{ card: bears }] },
    });
    s = resolveStack(s);
    expect(s.table.players[1]?.zones.battlefield.find((c) => c.id === bears)?.tapped).toBe(true);
    expect(s.table.players[0]?.zones.hand.length).toBe(hand - 1 + 1);
    noManual(s);
  });

  it("CR 601.2d: Electrolyze with two targets is divided by hand; with one target it deals 2 and draws", () => {
    const make = () => {
      let s = game([
        seat("Ann", "Krenko, Mob Boss", ["Electrolyze", "Mountain"], "Island"),
        white(["Grizzly Bears"]),
      ]);
      s = rig(s, 0, "hand", ["Electrolyze"]);
      s = rig(s, 0, "battlefield", ["Island", "Island", "Mountain"]);
      s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
      return toMain(s);
    };
    let s = make();
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Electrolyze"),
      targets: { t0: [{ player: 1 }] },
    });
    s = resolveStack(s);
    expect(life(s, 1)).toBe(38);
    noManual(s);
    s = make();
    const bears = id(s, 1, "battlefield", "Grizzly Bears");
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Electrolyze"),
      targets: { t0: [{ player: 1 }, { card: bears }] },
    });
    s = resolveStack(s);
    expect(manualWindow(s)).toBeDefined();
    expect(life(s, 1)).toBe(40);
  });
});

describe("safety net: unapplied replacement and static effects", () => {
  it("CR 614.1a, 616.1: Rest in Peace makes Wrath of God resolve by hand (nothing goes to a graveyard on its own)", () => {
    let s = game([
      white(["Wrath of God", "Grizzly Bears", "Rest in Peace"], "Ann"),
      red(["Grizzly Bears"], "Ben"),
    ]);
    s = rig(s, 0, "hand", ["Wrath of God"]);
    s = rig(s, 0, "battlefield", ["Plains", "Plains", "Plains", "Plains", "Grizzly Bears", "Rest in Peace"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = toMain(s);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Wrath of God") });
    s = resolveStack(s);
    const w = manualWindow(s);
    expect(w?.kind === "manual" && w.text).toContain("Rest in Peace");
    expect(ids(s, 0, "battlefield", "Grizzly Bears")).toHaveLength(1);
    expect(ids(s, 1, "battlefield", "Grizzly Bears")).toHaveLength(1);
  });

  it("CR 603.2, 616.1: with Torpor Orb out, Gray Merchant's ETB is left to the players", () => {
    let s = game([
      seat("Ann", "Krenko, Mob Boss", ["Gray Merchant of Asphodel"], "Swamp"),
      white(["Torpor Orb"]),
    ]);
    s = rig(s, 0, "hand", ["Gray Merchant of Asphodel"]);
    s = rig(s, 0, "battlefield", ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp"]);
    s = rig(s, 1, "battlefield", ["Torpor Orb"]);
    s = toMain(s);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Gray Merchant of Asphodel") });
    s = passUntil(s, (x) => x.decisions.length > 0);
    const w = manualWindow(s);
    expect(w?.kind === "manual" && w.text).toContain("Torpor Orb");
    expect([life(s, 0), life(s, 1)]).toEqual([40, 40]);
  });

  it("CR 614.1a, 616.1: Primal Vigor (not read by the parser) makes Krenko's tokens a manual step", () => {
    let s = game([red(["Primal Vigor"]), white([])]);
    s = rig(s, 0, "battlefield", ["Krenko, Mob Boss", "Primal Vigor"]);
    s = toMain(s);
    s = submit(s, 0, {
      type: "activateAbility",
      card: id(s, 0, "battlefield", "Krenko, Mob Boss"),
      ability: 0,
    });
    s = resolveStack(s);
    const w = manualWindow(s);
    expect(w?.kind === "manual" && w.text).toContain("Primal Vigor");
    expect(ids(s, 0, "battlefield", "Goblin")).toEqual([]);
  });

  it("CR 614.1a: Boon Reflection doubles the life Gray Merchant's controller gains", () => {
    let s = game([
      seat("Ann", "Krenko, Mob Boss", ["Gray Merchant of Asphodel", "Boon Reflection"], "Swamp"),
      white([]),
    ]);
    s = rig(s, 0, "hand", ["Gray Merchant of Asphodel"]);
    s = rig(s, 0, "battlefield", ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Boon Reflection"]);
    s = toMain(s);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Gray Merchant of Asphodel") });
    s = resolveStack(s);
    s = resolveStack(s);
    expect([life(s, 0), life(s, 1)]).toEqual([44, 38]);
    noManual(s);
  });

  it("CR 101.2: under Erebos, an opponent gains no life from Swords to Plowshares", () => {
    let s = game([
      seat(
        "Ann",
        "Thalia, Guardian of Thraben",
        ["Swords to Plowshares", "Erebos, God of the Dead"],
        "Plains",
      ),
      red(["Grizzly Bears"], "Ben"),
    ]);
    s = rig(s, 0, "hand", ["Swords to Plowshares"]);
    s = rig(s, 0, "battlefield", ["Plains", "Erebos, God of the Dead"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = toMain(s);
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Swords to Plowshares"),
      targets: { t0: [{ card: id(s, 1, "battlefield", "Grizzly Bears") }] },
    });
    s = resolveStack(s);
    expect(ids(s, 1, "exile", "Grizzly Bears")).toHaveLength(1);
    expect(life(s, 1)).toBe(40);
  });

  it("CR 614.1a: Fiery Emancipation triples Lightning Bolt's damage", () => {
    let s = game([red(["Lightning Bolt", "Fiery Emancipation"]), white([])]);
    s = rig(s, 0, "hand", ["Lightning Bolt"]);
    s = rig(s, 0, "battlefield", ["Mountain", "Fiery Emancipation"]);
    s = toMain(s);
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Lightning Bolt"),
      targets: { t0: [{ player: 1 }] },
    });
    s = resolveStack(s);
    expect(life(s, 1)).toBe(31);
    noManual(s);
  });

  it("CR 614.1c, 122.6: Walking Ballista X=1 enters with 2 counters under Hardened Scales, 2 under Doubling Season", () => {
    for (const [doubler, want] of [
      ["Hardened Scales", 2],
      ["Doubling Season", 2],
    ] as const) {
      let s = game([seat("Ann", "Krenko, Mob Boss", ["Walking Ballista", doubler], "Forest"), white([])]);
      s = rig(s, 0, "hand", ["Walking Ballista"]);
      s = rig(s, 0, "battlefield", ["Forest", "Forest", doubler]);
      s = toMain(s);
      s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Walking Ballista"), x: 1 });
      s = resolveStack(s);
      const ballista = s.table.players[0]?.zones.battlefield.find((c) => c.face.name === "Walking Ballista");
      expect(ballista?.counters["+1/+1"]).toBe(want);
      noManual(s);
    }
  });
});

describe("triggers and prompts", () => {
  it("CR 603.2: Esper Sentinel triggers on an opponent's first noncreature spell, not on a creature spell before it", () => {
    let s = game([
      seat("Ann", "Krenko, Mob Boss", ["Grizzly Bears", "Lightning Bolt", "Forest"], "Mountain"),
      white(["Esper Sentinel"]),
    ]);
    s = rig(s, 0, "hand", ["Grizzly Bears", "Lightning Bolt"]);
    s = rig(s, 0, "battlefield", ["Forest", "Mountain", "Mountain"]);
    s = rig(s, 1, "battlefield", ["Esper Sentinel"]);
    s = toMain(s);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Grizzly Bears") });
    expect(s.turn?.pendingTriggers ?? []).toEqual([]);
    expect(s.turn?.stack).toHaveLength(1);
    s = resolveStack(s);
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Lightning Bolt"),
      targets: { t0: [{ player: 1 }] },
    });
    s = passUntil(s, (x) => x.decisions.length > 0);
    const unless = decision(s, "effect");
    expect(unless.seat).toBe(0);
    expect(unless.kind === "effect" && unless.cr).toBe("118.12a");
  });

  it("CR 701.20a: Dark Confidant takes exactly the revealed card, and the reveal is public", () => {
    let s = game([seat("Ann", "Krenko, Mob Boss", ["Dark Confidant"], "Swamp"), white([])]);
    s = rig(s, 0, "battlefield", ["Dark Confidant"]);
    s = toMain(s);
    for (let i = 0; i < 400 && !s.decisions.some((d) => d.kind === "effect"); i++) {
      const dd = s.decisions[0];
      if (dd?.kind === "discard") {
        const hand = s.table.players[dd.seat]?.zones.hand ?? [];
        s = submit(s, dd.seat, {
          type: "answerDecision",
          decision: dd.id,
          answer: { cards: hand.slice(0, dd.count).map((c) => c.id) },
        });
        continue;
      }
      if (dd) throw new Error(`unexpected ${dd.kind}`);
      const a = s.turn?.awaiting;
      if (a?.kind === "declareAttackers")
        s = submit(s, Number(a.player.slice(1)), { type: "declareAttackers", attackers: [] });
      else if (a?.kind === "declareBlockers")
        s = submit(s, Number(a.players[0]?.slice(1)), { type: "declareBlockers", blockers: [] });
      else s = passUntil(s, (x) => x.decisions.length > 0 || x.turn?.priority === null, 50);
    }
    const dig = decision(s, "effect");
    expect(dig.kind === "effect" && [dig.prompt.min, dig.prompt.max]).toEqual([1, 1]);
    expect(dig.title).toBe("Look at the top card of your library");
    expect(
      refused(s, dig.seat, { type: "answerDecision", decision: dig.id, answer: { effect: { chosen: [] } } }),
    ).toBe("decision");
    const card = dig.kind === "effect" ? (dig.prompt.candidates ?? []) : [];
    s = answer(s, dig, { chosen: card });
    expect(s.log.some((e) => e.kind === "reveal" && /reveals Swamp/.test(e.text))).toBe(true);
  });

  it("CR 601.2f: Blasphemous Act costs {1} less for each creature on the battlefield", () => {
    let s = game([red(["Blasphemous Act", "Grizzly Bears"]), white(["Grizzly Bears", "Esper Sentinel"])]);
    s = rig(s, 0, "hand", ["Blasphemous Act"]);
    s = rig(s, 0, "battlefield", [
      "Mountain",
      "Mountain",
      "Mountain",
      "Mountain",
      "Mountain",
      "Mountain",
      "Grizzly Bears",
    ]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears", "Esper Sentinel"]);
    s = toMain(s);
    const act = id(s, 0, "hand", "Blasphemous Act");
    // {8}{R} minus 3 creatures = {5}{R}: six Mountains are enough.
    expect(engine.legalIntents(s, 0, runtime).casts.find((c) => c.card === act)?.castable).toBe(true);
  });
});
