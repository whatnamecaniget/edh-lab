/**
 * T-180 corpus: triggered abilities (CR 603). Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import {
  answer,
  answerEffect,
  attack,
  bf,
  board,
  cast,
  counters,
  decision,
  gy,
  hand,
  life,
  manuals,
  perm,
  resolveAll,
  settleTriggers,
  stackNames,
  submit,
  toPriority,
  toStep,
} from "./helpers.ts";

const B = (extra: object = {}) => ({ commander: "Meren of Clan Nel Toth", basic: "Swamp", ...extra });
const W = (extra: object = {}) => ({ commander: "Sigarda, Host of Herons", basic: "Plains", ...extra });
const R = (extra: object = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });

/** Resolves everything, answering trigger order/targets with the first choices and "may"/"unless" with no. */
function drain(state: GameState, targets?: (seat: number) => Record<string, unknown>): GameState {
  let s = state;
  for (let i = 0; i < 40; i++) {
    s = resolveAll(s);
    const d = s.decisions[0];
    if (!d) break;
    if (d.kind === "orderTriggers" || d.kind === "triggerTargets") {
      s =
        d.kind === "triggerTargets" && targets
          ? answer(s, d, { targets: targets(d.seat) })
          : settleTriggers(s);
    } else if (d.kind === "effect") s = answerEffect(s, d, { yes: false });
    else break;
  }
  return s;
}

describe("corpus: triggers", () => {
  it("CR 603.3b, 101.4: APNAP: the active player's triggers go on the stack first, so the other player's resolve first", () => {
    let s = board([
      W({
        hand: ["Wrath of God"],
        battlefield: ["Plains", "Plains", "Plains", "Plains", "Zulaport Cutthroat"],
        autoPass: false,
      }),
      B({ battlefield: ["Zulaport Cutthroat"], autoPass: false }),
    ]);
    s = cast(s, 0, "Wrath of God");
    for (let i = 0; i < 6 && !s.turn?.stack.some((o) => o.name === "Zulaport Cutthroat"); i++) {
      if (s.decisions.length) s = settleTriggers(s);
      else s = submit(s, Number(s.turn?.priority?.slice(1)), { type: "passPriority" });
    }
    const zs = s.turn?.stack.filter((o) => o.name === "Zulaport Cutthroat") ?? [];
    expect(zs.map((o) => o.controller)).toEqual(["p0", "p1"]);
    s = drain(s);
    // Each Cutthroat: each opponent loses 1, its controller gains 1.
    expect([life(s, 0), life(s, 1)]).toEqual([40, 40]);
  });

  it("CR 603.10a: a dies trigger looks back: Zulaport Cutthroat triggers on its own death", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      B({ battlefield: ["Zulaport Cutthroat"] }),
      R(),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Zulaport Cutthroat") }] } });
    s = drain(s);
    expect([life(s, 0), life(s, 1), life(s, 2)]).toEqual([39, 41, 39]);
  });

  it("CR 603.4: intervening if: Ophiomancer makes a Snake only while its controller has none", () => {
    let s = board([B({ battlefield: ["Ophiomancer"] }), R()]);
    s = toStep(s, "draw", 1);
    s = drain(s);
    expect(bf(s, 0).filter((n) => n === "Snake")).toHaveLength(1);
    s = toStep(s, "draw", 0);
    s = drain(s);
    expect(bf(s, 0).filter((n) => n === "Snake")).toHaveLength(1);
  });

  it("CR 603.4: intervening if: Thopter Spy Network makes a Thopter only if its controller has an artifact", () => {
    let s = board([
      { commander: "Thrasios, Triton Hero", basic: "Island", battlefield: ["Thopter Spy Network"] },
      R(),
    ]);
    s = toStep(s, "draw", 0);
    s = drain(s);
    expect(bf(s, 0)).not.toContain("Thopter");
  });

  it("CR 603.10a, 700.4: Blood Artist triggers for each creature dying at once, itself included (Earthquake)", () => {
    let s = board([
      R({ hand: ["Earthquake"], battlefield: ["Mountain", "Mountain", "Grizzly Bears"] }),
      B({ battlefield: ["Blood Artist", "Savannah Lions"] }),
    ]);
    s = cast(s, 0, "Earthquake", { x: 1 });
    s = drain(s);
    // Earthquake X=1: Blood Artist (0/1) and Savannah Lions (2/1) die; the Bears (2/2) don't. Each player takes 1.
    expect(gy(s, 1).sort()).toEqual(["Blood Artist", "Savannah Lions"]);
    expect(life(s, 0)).toBe(39 - 2);
    expect(life(s, 1)).toBe(39 + 2);
  });

  it("CR 603.3d: an ETB trigger with a target must take one if it can: Flametongue Kavu alone targets itself", () => {
    let s = board([
      R({ hand: ["Flametongue Kavu"], battlefield: ["Mountain", "Mountain", "Mountain", "Mountain"] }),
      W(),
    ]);
    s = cast(s, 0, "Flametongue Kavu");
    s = drain(s);
    expect(gy(s, 0)).toContain("Flametongue Kavu");
  });

  it("CR 603.3d: a trigger with no legal target is removed (Ravenous Chupacabra with no opposing creature)", () => {
    let s = board([
      B({
        hand: ["Ravenous Chupacabra"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Swamp", "Grizzly Bears"],
      }),
      W(),
    ]);
    s = cast(s, 0, "Ravenous Chupacabra");
    s = drain(s);
    expect(bf(s, 0)).toContain("Grizzly Bears");
    expect(stackNames(s)).toEqual([]);
  });

  it("CR 603.3d: Ravenous Chupacabra destroys the opposing creature it targets", () => {
    let s = board([
      B({ hand: ["Ravenous Chupacabra"], battlefield: ["Swamp", "Swamp", "Swamp", "Swamp"] }),
      W({ battlefield: ["Serra Angel"] }),
    ]);
    s = cast(s, 0, "Ravenous Chupacabra");
    s = drain(s);
    expect(gy(s, 1)).toContain("Serra Angel");
  });

  it("CR 118.12: Rhystic Study: a caster with no untapped mana can't pay; the Study's controller may draw", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"], autoPass: false }),
      { commander: "Thrasios, Triton Hero", basic: "Island", battlefield: ["Rhystic Study"] },
    ]);
    const before = hand(s, 1).length;
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    const d = decision(s, "effect");
    expect(d.seat).toBe(0);
    expect(d.kind === "effect" && d.prompt.payable).toBe(false);
    s = answerEffect(s, d, { yes: false });
    s = answerEffect(s, decision(s, "effect"), { yes: true });
    expect(hand(s, 1).length).toBe(before + 1);
  });

  it("CR 603.2d: Panharmonicon: an ETB trigger isn't silently resolved once (two triggers or a reminder)", () => {
    let s = board([
      B({
        hand: ["Ravenous Chupacabra"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Swamp", "Panharmonicon"],
      }),
      W({ battlefield: ["Serra Angel", "White Knight"] }),
    ]);
    s = cast(s, 0, "Ravenous Chupacabra");
    s = resolveAll(s);
    s = settleTriggers(s);
    const trig = s.turn?.stack.filter((o) => o.name === "Ravenous Chupacabra") ?? [];
    const reminder = Object.values(s.stack).some((o) => /Panharmonicon|check/i.test(o.text));
    expect(trig.length === 2 || reminder || manuals(s).length > 0).toBe(true);
  });

  it("CR 603.2: Torpor Orb: a creature entering doesn't trigger its ETB (Ravenous Chupacabra)", () => {
    let s = board([
      B({ hand: ["Ravenous Chupacabra"], battlefield: ["Swamp", "Swamp", "Swamp", "Swamp"] }),
      W({ battlefield: ["Serra Angel", "Torpor Orb"] }),
    ]);
    s = cast(s, 0, "Ravenous Chupacabra");
    s = drain(s);
    for (let i = 0; i < 3 && manuals(s).length; i++) s = answer(s, decision(s, "manual"), { done: true });
    expect(bf(s, 1)).toContain("Serra Angel");
  });

  it("CR 603.2, 111.1: Soul Warden gains 1 life for each creature token entering (Raise the Alarm)", () => {
    let s = board([W({ hand: ["Raise the Alarm"], battlefield: ["Plains", "Plains", "Soul Warden"] }), R()]);
    s = cast(s, 0, "Raise the Alarm");
    s = drain(s);
    expect(life(s, 0)).toBe(42);
  });

  it("CR 603.2: Esper Sentinel: an opponent's first noncreature spell; they don't pay {X}, its controller draws", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"], autoPass: false }),
      W({ battlefield: ["Esper Sentinel"] }),
    ]);
    const before = hand(s, 1).length;
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = drain(s);
    expect(hand(s, 1).length).toBe(before + 1);
    expect(life(s, 1)).toBe(37);
  });

  it("CR 508.1m, 603.2: Hellrider triggers once per attacking creature; its damage is resolved by hand", () => {
    let s = board([R({ battlefield: ["Hellrider", "Raging Goblin"] }), W()]);
    s = attack(s, 0, [
      ["Hellrider", 1],
      ["Raging Goblin", 1],
    ]);
    s = settleTriggers(s);
    expect(s.log.filter((e) => e.text === "Hellrider triggers.")).toHaveLength(2);
    s = resolveAll(s);
    const w = decision(s, "manual");
    expect(w.kind === "manual" && w.text).toContain(
      "deals 1 damage to the player or planeswalker it's attacking",
    );
  });

  it("CR 603.2: Phyrexian Arena: at upkeep its controller draws a card and loses 1 life", () => {
    let s = board([B({ battlefield: ["Phyrexian Arena"], autoPass: false }), R()]);
    const before = hand(s, 0).length;
    s = toStep(s, "upkeep", 0);
    s = drain(s);
    s = toStep(s, "main", 0);
    expect(life(s, 0)).toBe(39);
    // Arena draw + the draw step.
    expect(hand(s, 0).length).toBe(before + 2);
  });

  it("CR 603.2, 119.9: Ajani's Pridemate gets a +1/+1 counter when its controller gains life (Soul Warden)", () => {
    let s = board([
      W({ hand: ["Grizzly Bears"], battlefield: ["Plains", "Forest", "Soul Warden", "Ajani's Pridemate"] }),
      R(),
    ]);
    s = cast(s, 0, "Grizzly Bears");
    s = drain(s);
    const pm = perm(s, 0, "Ajani's Pridemate");
    expect(life(s, 0)).toBe(41);
    expect(counters(s, pm)["+1/+1"]).toBe(1);
  });

  it("CR 614.1a: Doubling Season doubles the tokens Raise the Alarm makes", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Plains",
        hand: ["Raise the Alarm"],
        battlefield: ["Plains", "Plains", "Doubling Season"],
      },
      R(),
    ]);
    s = cast(s, 0, "Raise the Alarm");
    s = drain(s);
    expect(bf(s, 0).filter((n) => n === "Soldier")).toHaveLength(4);
  });

  it("CR 603.2, 704.5g: Blood Artist's trigger can kill a player at 1 life", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      B({ battlefield: ["Blood Artist", "Grizzly Bears"] }),
      R({ life: 1 }),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = drain(s, () => ({ t0: [{ player: 2 }] }));
    expect(s.left[2]).toMatchObject({ reason: "life" });
  });

  it("CR 603.2: a trigger the engine has no event for (Archivist of Oghma: searches) is flagged when it enters", () => {
    let s = board([W({ hand: ["Archivist of Oghma"], battlefield: ["Plains", "Plains"] }), R()]);
    s = cast(s, 0, "Archivist of Oghma");
    s = resolveAll(s);
    const w = decision(s, "manual");
    expect(w.kind === "manual" && w.text).toMatch(/doesn't watch for this trigger/);
  });
});
void toPriority;
