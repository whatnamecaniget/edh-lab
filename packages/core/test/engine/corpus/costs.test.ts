/**
 * T-182b corpus: alternative costs (CR 118.9: evoke 702.74a, overload 702.96a, "rather than pay this spell's mana
 * cost", free spells), convoke (702.51a), delve (702.66a) and auto-pay preferring lands. Real cards, the effects
 * runtime.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  bf,
  board,
  cast,
  castIntent,
  exile,
  gy,
  hand,
  id,
  life,
  manuals,
  noManual,
  perm,
  refusal,
  resolveAll,
  runtime,
  settleTriggers,
  stackNames,
  submit,
  toPriority,
} from "./helpers.ts";

type Spec = Partial<Parameters<typeof board>[0][number]>;
const U = (extra: Spec = {}) => ({ commander: "Thrasios, Triton Hero", basic: "Island", ...extra });
const R = (extra: Spec = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });
const B = (extra: Spec = {}) => ({ commander: "Meren of Clan Nel Toth", basic: "Swamp", ...extra });
const G = (extra: Spec = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });

const stackId = (s: GameState, name: string): string => {
  const o = s.turn?.stack.find((x) => x.name === name);
  if (!o) throw new Error(`${name} not on the stack: ${stackNames(s).join(", ")}`);
  return o.id;
};
const tapped = (s: GameState, seat: number): string[] =>
  (s.table.players[seat]?.zones.battlefield ?? []).filter((c) => c.tapped).map((c) => c.face.name);
const hint = (s: GameState, seat: number, name: string) =>
  engine.legalIntents(s, seat, runtime).casts.find((h) => h.name === name);

/** Seat 0 bolts seat 1; seat 1 gets priority with the Bolt on the stack. */
function boltAt(seat1: Spec): GameState {
  let s = board([
    R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
    U({ autoPass: false, ...seat1 }),
  ]);
  s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
  return toPriority(s, 1);
}

describe("corpus: alternative costs", () => {
  it("CR 118.9, 601.2b: Force of Will for its alternative cost: 1 life and a blue card exiled from the hand", () => {
    let s = boltAt({ hand: ["Force of Will", "Brainstorm"] });
    const h = hint(s, 1, "Force of Will");
    expect(h?.castable).toBe(false);
    expect(h?.alternatives?.[0]).toMatchObject({ kind: "alternative", castable: true, life: 1 });
    expect(h?.alternatives?.[0]?.exile?.candidates).toEqual([id(s, 1, "hand", "Brainstorm")]);
    s = cast(s, 1, "Force of Will", {
      alternativeCost: true,
      exile: [id(s, 1, "hand", "Brainstorm")],
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    expect(life(s, 1)).toBe(39);
    expect(exile(s, 1)).toContain("Brainstorm");
    noManual(s);
    s = resolveAll(s);
    expect(gy(s, 0)).toContain("Lightning Bolt");
    expect(life(s, 1)).toBe(39);
  });

  it("CR 601.2h: Force of Will's alternative cost can't be paid without a blue card to exile", () => {
    const s = boltAt({ hand: ["Force of Will", "Shock"] });
    const h = hint(s, 1, "Force of Will");
    expect(h?.alternatives?.[0]?.castable).toBe(false);
    const intent = castIntent(s, 1, "Force of Will", {
      alternativeCost: true,
      exile: [id(s, 1, "hand", "Shock")],
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    expect(refusal(s, 1, intent).code).toBe("cost");
    // Force of Will can't pay for itself (CR 601.2a: it is on the stack by then).
    const self = castIntent(s, 1, "Force of Will", {
      alternativeCost: true,
      exile: [id(s, 1, "hand", "Force of Will")],
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    expect(refusal(s, 1, self).code).toBe("cost");
  });

  it("CR 903.3d, 118.9: Fierce Guardianship is free while you control a commander", () => {
    let s = boltAt({ hand: ["Fierce Guardianship"], commanderOnBattlefield: true });
    expect(hint(s, 1, "Fierce Guardianship")?.alternatives?.[0]).toMatchObject({
      kind: "free",
      castable: true,
    });
    s = cast(s, 1, "Fierce Guardianship", {
      alternativeCost: true,
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    noManual(s);
    s = resolveAll(s);
    expect(life(s, 1)).toBe(40);
    expect(gy(s, 1)).toContain("Fierce Guardianship");
  });

  it("CR 903.3d: Fierce Guardianship's free cast is refused without a commander on the battlefield", () => {
    const s = boltAt({ hand: ["Fierce Guardianship"] });
    expect(hint(s, 1, "Fierce Guardianship")?.alternatives?.[0]?.castable).toBe(false);
    const intent = castIntent(s, 1, "Fierce Guardianship", {
      alternativeCost: true,
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    expect(refusal(s, 1, intent)).toMatchObject({ code: "cost", cr: "903.3d" });
  });

  it("CR 118.9, 903.3d: Deadly Rollick exiles a creature for free while you control a commander", () => {
    let s = board([
      B({ hand: ["Deadly Rollick"], commanderOnBattlefield: true }),
      G({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Deadly Rollick", {
      alternativeCost: true,
      targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] },
    });
    s = resolveAll(s);
    expect(exile(s, 1)).toContain("Grizzly Bears");
  });

  it("CR 118.9, 903.3d: in assist, overriding Fierce Guardianship's condition opens a window to pay by hand", () => {
    let s = boltAt({ hand: ["Fierce Guardianship"], battlefield: ["Island", "Island", "Island"] });
    s = { ...s, ruleMode: "assist" };
    const intent = castIntent(s, 1, "Fierce Guardianship", {
      alternativeCost: true,
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    const warned = engine.submit(s, intent, 1, { runtime });
    expect(warned.ok === false && warned.error).toMatchObject({
      code: "cost",
      confirmable: true,
      cr: "903.3d",
    });
    s = submit(s, 1, { ...intent, confirm: true });
    expect(tapped(s, 1)).toEqual([]);
    expect(s.decisions.some((d) => d.kind === "manual" && d.reason === "cost")).toBe(true);
  });

  it("CR 118.9: Snuff Out costs 4 life while you control a Swamp, and can't be cast that way without one", () => {
    let s = board([
      B({ hand: ["Snuff Out"], battlefield: ["Swamp"] }),
      G({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Snuff Out", {
      alternativeCost: true,
      targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] },
    });
    expect(life(s, 0)).toBe(36);
    expect(tapped(s, 0)).toEqual([]);
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Grizzly Bears");
    const t = board([B({ hand: ["Snuff Out"], basic: "Island" }), G({ battlefield: ["Grizzly Bears"] })]);
    const intent = castIntent(t, 0, "Snuff Out", {
      alternativeCost: true,
      targets: { t0: [{ card: perm(t, 1, "Grizzly Bears") }] },
    });
    expect(refusal(t, 0, intent).code).toBe("cost");
  });

  it("CR 702.74a: Mulldrifter evoked draws two and is sacrificed when it enters", () => {
    let s = board([U({ hand: ["Mulldrifter"], battlefield: ["Island", "Island", "Island"] }), R()]);
    expect(hint(s, 0, "Mulldrifter")?.alternatives?.[0]).toMatchObject({ kind: "evoke", cost: "{2}{U}" });
    s = cast(s, 0, "Mulldrifter", { alternativeCost: true });
    expect(tapped(s, 0)).toHaveLength(3);
    s = resolveAll(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    expect(hand(s, 0)).toHaveLength(2);
    expect(gy(s, 0)).toContain("Mulldrifter");
    expect(bf(s, 0)).not.toContain("Mulldrifter");
    expect(s.log.some((e) => e.cr === "702.74a" && /sacrifices Mulldrifter/.test(e.text))).toBe(true);
  });

  it("CR 702.74a, 603.2: with Torpor Orb or Hushbringer out, evoke's sacrifice is a trigger to check by hand", () => {
    for (const stopper of ["Torpor Orb", "Hushbringer"]) {
      let s = board([
        U({ hand: ["Mulldrifter"], battlefield: ["Island", "Island", "Island", stopper], autoPass: false }),
        R(),
      ]);
      s = cast(s, 0, "Mulldrifter", { alternativeCost: true });
      s = resolveAll(s);
      s = settleTriggers(s);
      const evoke = s.stack[stackId(s, "Mulldrifter (evoke)")];
      expect(evoke?.text).toMatch(new RegExp(`^${stopper}: .*check this trigger`));
      expect(evoke?.data).toBeUndefined();
      s = resolveAll(s);
      expect(manuals(s).length).toBeGreaterThan(0);
      expect(bf(s, 0)).toContain("Mulldrifter");
    }
  });

  it("CR 702.74a: Mulldrifter cast for its mana cost stays", () => {
    let s = board([
      U({ hand: ["Mulldrifter"], battlefield: ["Island", "Island", "Island", "Island", "Island"] }),
      R(),
    ]);
    s = cast(s, 0, "Mulldrifter");
    s = resolveAll(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    expect(bf(s, 0)).toContain("Mulldrifter");
    expect(hand(s, 0)).toHaveLength(2);
  });

  it("CR 702.74a, 603.3b: evoked Shriekmaw destroys a creature; its controller orders the two triggers", () => {
    let s = board([
      B({ hand: ["Shriekmaw"], battlefield: ["Swamp", "Swamp"] }),
      G({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Shriekmaw", { alternativeCost: true });
    s = resolveAll(s);
    const order = s.decisions.find((d) => d.kind === "orderTriggers");
    expect(order?.kind === "orderTriggers" && order.triggers.map((t) => t.name).sort()).toEqual(
      expect.arrayContaining(["Shriekmaw (evoke)"]),
    );
    s = settleTriggers(s, () => ({ t0: [{ card: perm(s, 1, "Grizzly Bears") }] }));
    s = resolveAll(s);
    s = settleTriggers(s, () => ({ t0: [{ card: perm(s, 1, "Grizzly Bears") }] }));
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Grizzly Bears");
    expect(gy(s, 0)).toContain("Shriekmaw");
  });

  it("CR 702.96a: Cyclonic Rift overloaded returns each nonland permanent you don't control", () => {
    let s = board([
      U({
        hand: ["Cyclonic Rift"],
        battlefield: ["Island", "Island", "Island", "Island", "Island", "Island", "Island", "Sol Ring"],
        autoPass: false,
      }),
      R({ battlefield: ["Sol Ring", "Grizzly Bears", "Mountain"] }),
    ]);
    expect(hint(s, 0, "Cyclonic Rift")?.alternatives?.[0]).toMatchObject({
      kind: "overload",
      cost: "{6}{U}",
      untargeted: true,
      castable: true,
    });
    s = cast(s, 0, "Cyclonic Rift", { alternativeCost: true });
    expect(s.stack[s.turn?.stack[0]?.id ?? ""]?.text).toMatch(/Return each nonland permanent/);
    s = resolveAll(s);
    noManual(s);
    expect(hand(s, 1)).toEqual(expect.arrayContaining(["Sol Ring", "Grizzly Bears"]));
    expect(bf(s, 1)).toEqual(["Mountain"]);
    expect(bf(s, 0)).toContain("Sol Ring");
  });

  it("CR 702.96b: an overloaded spell has no targets", () => {
    const s = board([
      U({
        hand: ["Cyclonic Rift"],
        battlefield: ["Island", "Island", "Island", "Island", "Island", "Island", "Island"],
      }),
      R({ battlefield: ["Sol Ring"] }),
    ]);
    const intent = castIntent(s, 0, "Cyclonic Rift", {
      alternativeCost: true,
      targets: { t0: [{ card: perm(s, 1, "Sol Ring") }] },
    });
    expect(refusal(s, 0, intent)).toMatchObject({ code: "target", cr: "702.96b" });
  });

  it("CR 702.96a: Vandalblast overloaded destroys each artifact you don't control", () => {
    let s = board([
      R({
        hand: ["Vandalblast"],
        battlefield: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain", "Sol Ring"],
      }),
      U({ battlefield: ["Sol Ring", "Mind Stone"] }),
    ]);
    s = cast(s, 0, "Vandalblast", { alternativeCost: true });
    s = resolveAll(s);
    expect(gy(s, 1)).toEqual(expect.arrayContaining(["Sol Ring", "Mind Stone"]));
    expect(bf(s, 0)).toContain("Sol Ring");
  });

  it("CR 118.9: an alternative cost the engine can't pay (Daze) is refused; in assist it opens a manual cost window", () => {
    let s = boltAt({ hand: ["Daze"], battlefield: ["Island", "Island"] });
    const intent = castIntent(s, 1, "Daze", {
      alternativeCost: true,
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    expect(hint(s, 1, "Daze")?.alternatives).toBeUndefined();
    expect(refusal(s, 1, intent).code).toBe("not-automated");
    s = { ...s, ruleMode: "assist" };
    const warned = engine.submit(s, intent, 1, { runtime });
    expect(warned.ok === false && warned.error.confirmable).toBe(true);
    s = submit(s, 1, { ...intent, confirm: true });
    // Nothing was paid by the engine: the player returns the Island by hand.
    expect(tapped(s, 1)).toEqual([]);
    expect(s.decisions.some((d) => d.kind === "manual" && d.reason === "cost")).toBe(true);
  });

  it("CR 118.9, 601.2f: an alternative cost isn't paid by hand when the engine pays it (assist confirms nothing)", () => {
    const s = board([U({ hand: ["Mulldrifter"], battlefield: ["Island", "Island", "Island"] }), R()], {
      ruleMode: "assist",
    });
    const r = engine.submit(s, castIntent(s, 0, "Mulldrifter", { alternativeCost: true }), 0, { runtime });
    expect(r.ok).toBe(true);
  });
});

describe("corpus: convoke, delve and auto-pay", () => {
  it("CR 702.51a: Stoke the Flames convoked by four red creatures", () => {
    let s = board([
      R({
        hand: ["Stoke the Flames"],
        battlefield: ["Raging Goblin", "Goblin Guide", "Monastery Swiftspear", "Boggart Brute"],
      }),
      U(),
    ]);
    expect(hint(s, 0, "Stoke the Flames")?.castable).toBe(true);
    s = cast(s, 0, "Stoke the Flames", { targets: { t0: [{ player: 1 }] } });
    expect(tapped(s, 0)).toHaveLength(4);
    s = resolveAll(s);
    expect(life(s, 1)).toBe(36);
  });

  it("CR 702.51a: convoke pays a coloured symbol only with a creature of that colour", () => {
    const s = board([
      R({
        hand: ["Stoke the Flames"],
        battlefield: ["Grizzly Bears", "Llanowar Elves", "Raging Goblin", "Mountain"],
      }),
      U(),
    ]);
    // {2}{R}{R}: Mountain and Raging Goblin pay {R}{R}, the two green creatures the generic.
    expect(hint(s, 0, "Stoke the Flames")?.castable).toBe(true);
    const t = board([
      R({
        hand: ["Stoke the Flames"],
        battlefield: ["Grizzly Bears", "Llanowar Elves", "Kalonian Tusker", "Mountain"],
      }),
      U(),
    ]);
    expect(hint(t, 0, "Stoke the Flames")?.castable).toBe(false);
  });

  it("CR 702.51a: Chord of Calling convoked: the creatures tap and pay with the land", () => {
    let s = board([
      G({
        hand: ["Chord of Calling"],
        battlefield: ["Forest", "Llanowar Elves", "Grizzly Bears", "Elvish Mystic"],
      }),
      R(),
    ]);
    s = cast(s, 0, "Chord of Calling", { x: 1 });
    expect(tapped(s, 0)).toHaveLength(4);
    noManual(s);
  });

  it("CR 702.66a: Treasure Cruise delves the graveyard for the generic mana the lands can't pay", () => {
    let s = board([
      U({
        hand: ["Treasure Cruise"],
        battlefield: ["Island", "Island", "Island"],
        graveyard: ["Opt", "Ponder", "Brainstorm", "Divination", "Negate"],
      }),
      R(),
    ]);
    expect(hint(s, 0, "Treasure Cruise")?.castable).toBe(true);
    s = cast(s, 0, "Treasure Cruise");
    expect(exile(s, 0)).toHaveLength(5);
    expect(tapped(s, 0)).toHaveLength(3);
    noManual(s);
    s = resolveAll(s);
    expect(hand(s, 0)).toHaveLength(3);
  });

  it("CR 702.66a: delve exiles the graveyard cards the player names", () => {
    let s = board([
      B({
        hand: ["Murderous Cut"],
        battlefield: ["Swamp"],
        graveyard: ["Opt", "Ponder", "Brainstorm", "Divination", "Negate"],
      }),
      G({ battlefield: ["Grizzly Bears"] }),
    ]);
    const named = ["Opt", "Ponder", "Divination", "Negate"].map((n) => id(s, 0, "graveyard", n));
    s = cast(s, 0, "Murderous Cut", {
      delve: named,
      targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] },
    });
    expect(exile(s, 0).sort()).toEqual(["Divination", "Negate", "Opt", "Ponder"]);
    expect(gy(s, 0).filter((n) => n !== "Murderous Cut")).toEqual(["Brainstorm"]);
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Grizzly Bears");
  });

  it("CR 702.66a: delve pays only generic mana", () => {
    const s = board([
      B({ hand: ["Murderous Cut"], graveyard: ["Opt", "Ponder", "Brainstorm", "Divination", "Negate"] }),
      G({ battlefield: ["Grizzly Bears"] }),
    ]);
    const all = ["Opt", "Ponder", "Brainstorm", "Divination", "Negate"].map((n) => id(s, 0, "graveyard", n));
    const intent = castIntent(s, 0, "Murderous Cut", {
      delve: all,
      targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] },
    });
    expect(refusal(s, 0, intent)).toMatchObject({ code: "cost", cr: "702.66a" });
  });

  it("CR 601.2g: auto-pay taps lands before a mana creature when it has the choice", () => {
    let s = board([G({ hand: ["Grizzly Bears"], battlefield: ["Forest", "Forest", "Llanowar Elves"] }), R()]);
    const h = hint(s, 0, "Grizzly Bears");
    expect([...(h?.preview ?? [])].sort((a, b) => a - b)).toEqual(
      [perm(s, 0, "Forest"), perm(s, 0, "Forest", 1)].sort((a, b) => a - b),
    );
    s = cast(s, 0, "Grizzly Bears");
    expect(tapped(s, 0)).toEqual(["Forest", "Forest"]);
  });

  it("CR 601.2g: auto-pay still taps the mana creature when the lands aren't enough", () => {
    let s = board([G({ hand: ["Kalonian Tusker"], battlefield: ["Forest", "Llanowar Elves"] }), R()]);
    s = cast(s, 0, "Kalonian Tusker");
    expect(tapped(s, 0).sort()).toEqual(["Forest", "Llanowar Elves"]);
  });
});
