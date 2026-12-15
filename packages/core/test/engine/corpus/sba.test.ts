/**
 * T-180 corpus: state-based actions (CR 704). Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import {
  answer,
  bf,
  board,
  cast,
  counters,
  decision,
  exile,
  gy,
  perm,
  resolveAll,
  submit,
  tableCard,
  toPriority,
  toStep,
} from "./helpers.ts";

const B = (extra: object = {}) => ({ commander: "Meren of Clan Nel Toth", basic: "Swamp", ...extra });
const R = (extra: object = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });
const W = (extra: object = {}) => ({ commander: "Sigarda, Host of Herons", basic: "Plains", ...extra });

/** Test-only: sets counters on a permanent (then any intent runs the SBA check). */
function setCounters(s: GameState, cardId: number, c: Record<string, number>): GameState {
  const players = s.table.players.map((p) => ({
    ...p,
    zones: {
      ...p.zones,
      battlefield: p.zones.battlefield.map((x) => (x.id === cardId ? { ...x, counters: c } : x)),
    },
  }));
  return { ...s, table: { ...s.table, players } };
}

describe("corpus: state-based actions", () => {
  it("CR 704.5j: the legend rule lets the controller choose which copy to keep (second Isamaru cast)", () => {
    let s = board([
      W({ hand: ["Isamaru, Hound of Konda"], battlefield: ["Isamaru, Hound of Konda", "Plains"] }),
      R(),
    ]);
    const old = perm(s, 0, "Isamaru, Hound of Konda");
    s = cast(s, 0, "Isamaru, Hound of Konda");
    s = resolveAll(s);
    const d = decision(s, "legend");
    expect(d.seat).toBe(0);
    const fresh = d.kind === "legend" ? (d.options.find((o) => o !== old) as number) : 0;
    s = answer(s, d, { keep: fresh });
    expect(bf(s, 0).filter((n) => n.startsWith("Isamaru"))).toHaveLength(1);
    expect(perm(s, 0, "Isamaru, Hound of Konda")).toBe(fresh);
    expect(gy(s, 0)).toContain("Isamaru, Hound of Konda");
  });

  it("CR 704.5f: a creature with toughness 0 dies even if indestructible (Disfigure on Darksteel Myr)", () => {
    let s = board([
      B({ hand: ["Disfigure"], battlefield: ["Swamp"] }),
      R({ battlefield: ["Darksteel Myr"] }),
    ]);
    s = cast(s, 0, "Disfigure", { targets: { t0: [{ card: perm(s, 1, "Darksteel Myr") }] } });
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Darksteel Myr");
  });

  it("CR 702.12b, 704.5g: lethal damage doesn't destroy an indestructible creature (Bolt on Darksteel Myr)", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      R({ battlefield: ["Darksteel Myr"] }),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Darksteel Myr") }] } });
    s = resolveAll(s);
    expect(bf(s, 1)).toContain("Darksteel Myr");
  });

  it("CR 704.5g, 613.4c: damage plus a toughness reduction is lethal (Shock then Disfigure on a 3/3)", () => {
    let s = board([
      {
        commander: "Kraum, Ludevic's Opus",
        basic: "Mountain",
        hand: ["Shock", "Disfigure"],
        battlefield: ["Mountain", "Swamp"],
      },
      R({ battlefield: ["Kalonian Tusker"] }),
    ]);
    const tusker = perm(s, 1, "Kalonian Tusker");
    s = cast(s, 0, "Shock", { targets: { t0: [{ card: tusker }] } });
    s = resolveAll(s);
    expect(bf(s, 1)).toContain("Kalonian Tusker");
    s = cast(s, 0, "Disfigure", { targets: { t0: [{ card: tusker }] } });
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Kalonian Tusker");
  });

  it("CR 514.2, 704.5g: Giant Growth in response to Bolt saves the creature; damage and the pump end together", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        hand: ["Giant Growth"],
        battlefield: ["Forest", "Grizzly Bears"],
      },
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = toPriority(s, 1);
    s = cast(s, 1, "Giant Growth", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = resolveAll(s);
    expect(bf(s, 1)).toContain("Grizzly Bears");
    s = toStep(s, "upkeep", 1);
    expect(bf(s, 1)).toContain("Grizzly Bears");
  });

  it("CR 613.4c: a pump counts once, however many other effects resolve that turn (Giant Growth, then two Shocks)", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        hand: ["Giant Growth", "Shock", "Shock"],
        battlefield: ["Forest", "Mountain", "Mountain", "Grizzly Bears"],
        autoPass: false,
      },
      R(),
    ]);
    const bears = perm(s, 0, "Grizzly Bears");
    s = cast(s, 0, "Giant Growth", { targets: { t0: [{ card: bears }] } });
    s = resolveAll(s);
    expect(s.mods?.pt[String(bears)]).toEqual({ power: 3, toughness: 3 });
    s = cast(s, 0, "Shock", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    s = cast(s, 0, "Shock", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    expect(s.mods?.pt[String(bears)]).toEqual({ power: 3, toughness: 3 });
  });

  it("CR 704.5i, 306.8: a planeswalker with 0 loyalty goes to the graveyard (Bolt on Liliana of the Veil)", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      B({ battlefield: ["Liliana of the Veil"] }),
    ]);
    const lili = perm(s, 1, "Liliana of the Veil");
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: lili }] } });
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Liliana of the Veil");
  });

  it("CR 606.6: a loyalty ability can't cost more loyalty than the planeswalker has", () => {
    let s = board([
      {
        commander: "Thrasios, Triton Hero",
        basic: "Island",
        hand: ["Jace Beleren"],
        battlefield: ["Island", "Island", "Island", "Island"],
      },
      R(),
    ]);
    s = cast(s, 0, "Jace Beleren");
    s = resolveAll(s);
    const jace = perm(s, 0, "Jace Beleren");
    expect(counters(s, jace).loyalty).toBe(3);
    // -10: Target player mills twenty cards.
    const e = (() => {
      try {
        submit(s, 0, { type: "activateAbility", card: jace, ability: 2, targets: { t0: [{ player: 1 }] } });
        return "accepted";
      } catch (x) {
        return String(x);
      }
    })();
    expect(e).toMatch(/refused/);
  });

  it("CR 606.4, 704.5i: a planeswalker that pays its last loyalty for an ability dies; the ability still resolves", () => {
    let s = board([
      { commander: "Thrasios, Triton Hero", basic: "Island", battlefield: ["Jace Beleren"] },
      R(),
    ]);
    const jace = perm(s, 0, "Jace Beleren");
    s = setCounters(s, jace, { loyalty: 1 });
    s = submit(s, 0, { type: "setAutoPass", on: true });
    const before = s.table.players[0]?.zones.hand.length ?? 0;
    // -1: Target player draws a card.
    s = submit(s, 0, { type: "activateAbility", card: jace, ability: 1, targets: { t0: [{ player: 0 }] } });
    expect(gy(s, 0)).toContain("Jace Beleren");
    s = resolveAll(s);
    expect(s.table.players[0]?.zones.hand.length).toBe(before + 1);
  });

  it("CR 704.5q: +1/+1 and -1/-1 counters on the same permanent cancel out", () => {
    let s = board([R({ battlefield: ["Kalonian Tusker"] }), R()]);
    const t = perm(s, 0, "Kalonian Tusker");
    s = setCounters(s, t, { "+1/+1": 2, "-1/-1": 1 });
    s = submit(s, 0, { type: "setAutoPass", on: true });
    expect(counters(s, t)).toEqual({ "+1/+1": 1 });
  });

  it("CR 704.5m: an Aura attached to nothing goes to the graveyard (Pacifism's creature dies)", () => {
    let s = board([
      W({ hand: ["Pacifism"], battlefield: ["Plains", "Plains"] }),
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain", "Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Pacifism", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = resolveAll(s);
    expect(tableCard(s, perm(s, 0, "Pacifism"))?.attachedTo).toBe(perm(s, 1, "Grizzly Bears"));
    s = submit(s, 1, { type: "holdPriority" });
    s = toPriority(s, 1);
    s = cast(s, 1, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Grizzly Bears");
    expect(gy(s, 0)).toContain("Pacifism");
  });

  it("CR 704.5n: Equipment stays on the battlefield unattached when its creature dies", () => {
    let s = board([
      R({
        hand: ["Lightning Bolt"],
        battlefield: ["Mountain", "Mountain", "Grizzly Bears", "Lightning Greaves"],
      }),
      R(),
    ]);
    s = submit(s, 0, {
      type: "activateAbility",
      card: perm(s, 0, "Lightning Greaves"),
      ability: 0,
      targets: { t0: [{ card: perm(s, 0, "Grizzly Bears") }] },
    });
    s = resolveAll(s);
    expect(tableCard(s, perm(s, 0, "Lightning Greaves"))?.attachedTo).toBe(perm(s, 0, "Grizzly Bears"));
    // Shroud: Bolt can't target the Bears now; the test marks lethal damage on them directly.
    const bears = String(perm(s, 0, "Grizzly Bears"));
    const rec = s.permanents[bears];
    if (!rec) throw new Error("no record");
    s = { ...s, permanents: { ...s.permanents, [bears]: { ...rec, damage: 5 } } };
    s = submit(s, 0, { type: "setAutoPass", on: true });
    expect(gy(s, 0)).toContain("Grizzly Bears");
    expect(bf(s, 0)).toContain("Lightning Greaves");
    expect(tableCard(s, perm(s, 0, "Lightning Greaves"))?.attachedTo ?? null).toBeNull();
  });

  it("CR 704.5a: a player with 0 or less life loses (Bolt to a player at 3)", () => {
    let s = board([R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }), R({ life: 3 }), R()]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    expect(s.left[1]).toMatchObject({ reason: "life", cr: "704.5a" });
    expect(s.phase).toBe("playing");
  });

  it("CR 704.5b: a player who drew from an empty library loses at the next check", () => {
    let s = board([R(), R()]);
    const players = s.table.players.map((p) =>
      p.seat === 1 ? { ...p, zones: { ...p.zones, library: [] } } : p,
    );
    s = { ...s, table: { ...s.table, players } };
    s = toStep(s, "main", 1);
    expect(s.left[1]).toMatchObject({ reason: "empty-library" });
    expect(s.result).toMatchObject({ winner: 0 });
  });

  it("CR 104.4a: players who all lose at the same time make the game a draw (Earthquake for 40)", () => {
    let s = board([
      R({ hand: ["Earthquake"], battlefield: ["Mountain", "Mountain"], life: 1 }),
      R({ life: 1 }),
    ]);
    s = cast(s, 0, "Earthquake", { x: 1 });
    s = resolveAll(s);
    expect(s.phase).toBe("ended");
    expect(s.result?.winner).toBeNull();
  });

  it("CR 704.5d, 111.7: a token that left the battlefield ceases to exist (Raise the Alarm soldier dies)", () => {
    let s = board([
      W({ hand: ["Raise the Alarm"], battlefield: ["Plains", "Plains"] }),
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
    ]);
    s = cast(s, 0, "Raise the Alarm");
    s = resolveAll(s);
    expect(bf(s, 0).filter((n) => n === "Soldier")).toHaveLength(2);
    s = submit(s, 1, { type: "holdPriority" });
    s = toPriority(s, 1);
    s = cast(s, 1, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 0, "Soldier") }] } });
    s = resolveAll(s);
    expect(bf(s, 0).filter((n) => n === "Soldier")).toHaveLength(1);
    expect(gy(s, 0)).not.toContain("Soldier");
    expect(exile(s, 0)).not.toContain("Soldier");
  });

  it("CR 704.5c: ten or more poison counters lose the game", () => {
    let s = board([R(), R(), R()]);
    const players = s.table.players.map((p) => (p.seat === 2 ? { ...p, counters: { poison: 10 } } : p));
    s = { ...s, table: { ...s.table, players } };
    s = submit(s, 0, { type: "setAutoPass", on: true });
    expect(s.left[2]).toMatchObject({ reason: "poison", cr: "704.5c" });
  });

  it("CR 101.2, 104.3b: under Platinum Angel the game goes on at 0 life: triggers go on the stack, priority passes, turns end", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      B({ battlefield: ["Platinum Angel", "Phyrexian Arena"], life: 2, autoPass: false }),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    expect(s.table.players[1]?.life).toBe(-1);
    expect(s.left[1]).toBeNull();
    // On to Ben's turn: Phyrexian Arena's upkeep trigger goes on the stack and resolves; Ben reaches his main.
    s = toStep(s, "main", 1);
    expect(s.turn?.turn.active).toBe("p1");
    expect(s.turn?.turn.step).toBe("main");
    expect(s.turn?.stack).toEqual([]);
    expect(s.table.players[1]?.life).toBe(-2);
    expect(s.log.some((e) => e.text === "Phyrexian Arena resolves.")).toBe(true);
    s = submit(s, 1, { type: "passPriority" });
    expect(s.left[1]).toBeNull();
  });
});
