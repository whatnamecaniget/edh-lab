/**
 * T-180 corpus: the stack and priority (CR 117, 405, 608, 701.6, 702.61). Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import {
  answerEffect,
  bf,
  board,
  cast,
  castIntent,
  decision,
  gy,
  hand,
  life,
  manuals,
  noManual,
  pass,
  perm,
  priority,
  refusal,
  resolveAll,
  settleTriggers,
  stackNames,
  submit,
  toPriority,
  toStep,
} from "./helpers.ts";

const U = (extra: Partial<Parameters<typeof board>[0][number]> = {}) => ({
  commander: "Thrasios, Triton Hero",
  basic: "Island",
  ...extra,
});
const R = (extra: Partial<Parameters<typeof board>[0][number]> = {}) => ({
  commander: "Krenko, Mob Boss",
  basic: "Mountain",
  ...extra,
});
const stackId = (s: Parameters<typeof stackNames>[0], name: string): string => {
  const o = s.turn?.stack.find((x) => x.name === name);
  if (!o) throw new Error(`${name} not on the stack: ${stackNames(s).join(", ")}`);
  return o.id;
};
const bolt = (seat: number) => ({ targets: { t0: [{ player: seat }] } });

describe("corpus: stack and priority", () => {
  it("CR 117.3c, 405.5: a counterspell war resolves last in, first out (Bolt, Negate, Dovin's Veto, Counterspell)", () => {
    let s = board([
      R({
        hand: ["Lightning Bolt", "Dovin's Veto"],
        battlefield: ["Mountain", "Island", "Plains"],
        autoPass: false,
      }),
      U({
        hand: ["Negate", "Counterspell"],
        battlefield: ["Island", "Island", "Island", "Island"],
        autoPass: false,
      }),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    s = toPriority(s, 1);
    s = cast(s, 1, "Negate", { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
    s = toPriority(s, 0);
    s = cast(s, 0, "Dovin's Veto", { targets: { t0: [{ stack: stackId(s, "Negate") }] } });
    s = toPriority(s, 1);
    // Dovin's Veto can't be countered: Counterspell may target it but does nothing (CR 101.2).
    s = cast(s, 1, "Counterspell", { targets: { t0: [{ stack: stackId(s, "Dovin's Veto") }] } });
    expect(stackNames(s)).toEqual(["Lightning Bolt", "Negate", "Dovin's Veto", "Counterspell"]);
    s = resolveAll(s);
    expect(gy(s, 1).sort()).toEqual(["Counterspell", "Negate"]);
    expect(gy(s, 0).sort()).toEqual(["Dovin's Veto", "Lightning Bolt"]);
    expect(life(s, 1)).toBe(37);
    noManual(s);
  });

  it("CR 117.3c, 405.2: the caster keeps priority and can respond to their own spell (Bolt, then Shock on top)", () => {
    let s = board([
      R({ hand: ["Lightning Bolt", "Shock"], battlefield: ["Mountain", "Mountain"], autoPass: false }),
      U(),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    expect(priority(s)).toBe(0);
    s = cast(s, 0, "Shock", bolt(1));
    expect(stackNames(s)).toEqual(["Lightning Bolt", "Shock"]);
    s = pass(s);
    expect(stackNames(s)).toEqual(["Lightning Bolt"]);
    expect(life(s, 1)).toBe(38);
    s = resolveAll(s);
    expect(life(s, 1)).toBe(35);
  });

  it("CR 117.3b: after a spell resolves the active player receives priority", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"], autoPass: false }),
      U({ hand: ["Opt"], battlefield: ["Island"], autoPass: false }),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    s = pass(s);
    s = toPriority(s, 1);
    s = cast(s, 1, "Opt");
    s = submit(s, 1, { type: "passPriority" });
    s = pass(s); // Ann passes: Opt resolves
    // Opt resolved: scry decision first
    for (let i = 0; i < 3 && s.decisions.length; i++) {
      const d = decision(s);
      s = answerEffect(s, d, { top: d.kind === "effect" ? (d.prompt.cards ?? []) : [] });
    }
    expect(stackNames(s)).toEqual(["Lightning Bolt"]);
    expect(priority(s)).toBe(0);
  });

  it("CR 307.1: a sorcery can't be cast while the stack isn't empty", () => {
    let s = board([
      R({
        hand: ["Lightning Bolt", "Strike It Rich"],
        battlefield: ["Mountain", "Mountain"],
        autoPass: false,
      }),
      U(),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    const e = refusal(s, 0, castIntent(s, 0, "Strike It Rich"));
    expect(e.code).toBe("timing");
  });

  it("CR 702.61a, 702.61b: split second (Krosan Grip) stops Counterspell but not mana abilities", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        hand: ["Krosan Grip"],
        battlefield: ["Forest", "Forest", "Forest"],
        autoPass: false,
      },
      U({ hand: ["Counterspell"], battlefield: ["Island", "Island", "Sol Ring"], autoPass: false }),
    ]);
    s = cast(s, 0, "Krosan Grip", { targets: { t0: [{ card: perm(s, 1, "Sol Ring") }] } });
    s = submit(s, 0, { type: "passPriority" });
    expect(priority(s)).toBe(1);
    const e = refusal(
      s,
      1,
      castIntent(s, 1, "Counterspell", { targets: { t0: [{ stack: stackId(s, "Krosan Grip") }] } }),
    );
    expect(e.code).toBe("timing");
    // Mana abilities are still allowed (CR 702.61b).
    s = submit(s, 1, { type: "activateAbility", card: perm(s, 1, "Sol Ring"), ability: 0 });
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Sol Ring");
    expect(hand(s, 1)).toContain("Counterspell");
  });

  it("CR 608.2b: a spell whose only target became illegal doesn't resolve (Unsummon in response to Bolt)", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      U({ hand: ["Unsummon"], battlefield: ["Island", "Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = toPriority(s, 1);
    s = cast(s, 1, "Unsummon", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = resolveAll(s);
    expect(hand(s, 1)).toContain("Grizzly Bears");
    expect(gy(s, 0)).toEqual(["Lightning Bolt"]);
    expect(life(s, 1)).toBe(40);
    noManual(s);
  });

  it("CR 118.12: Mana Leak: the controller pays {3} and the spell resolves", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain", "Mountain", "Mountain", "Mountain"] }),
      U({ hand: ["Mana Leak"], battlefield: ["Island", "Island"] }),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    s = toPriority(s, 1);
    s = cast(s, 1, "Mana Leak", { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
    s = resolveAll(s);
    const d = decision(s, "effect");
    expect(d.seat).toBe(0);
    s = answerEffect(s, d, { yes: true });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(37);
    expect(bf(s, 0).length).toBe(4);
  });

  it("CR 118.12: Mana Leak: the controller can't pay and the spell is countered", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      U({ hand: ["Mana Leak"], battlefield: ["Island", "Island"] }),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    s = toPriority(s, 1);
    s = cast(s, 1, "Mana Leak", { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
    s = resolveAll(s);
    if (s.decisions.length) {
      const d = decision(s, "effect");
      expect(d.kind === "effect" && d.prompt.payable).toBe(false);
      s = answerEffect(s, d, { yes: false });
    }
    s = resolveAll(s);
    expect(life(s, 1)).toBe(40);
    expect(gy(s, 0)).toEqual(["Lightning Bolt"]);
  });

  it("CR 701.6a, 111.2: Swan Song counters Bolt and the Bolt's controller gets the Bird", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      U({ hand: ["Swan Song"], battlefield: ["Island"] }),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    s = toPriority(s, 1);
    s = cast(s, 1, "Swan Song", { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(40);
    expect(bf(s, 0)).toContain("Bird");
    expect(bf(s, 1)).not.toContain("Bird");
  });

  it("CR 608.2h, 701.8a: Beast Within: the destroyed permanent's controller gets the 3/3 Beast", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        hand: ["Beast Within"],
        battlefield: ["Forest", "Forest", "Forest"],
      },
      U({ battlefield: ["Sol Ring"] }),
    ]);
    s = cast(s, 0, "Beast Within", { targets: { t0: [{ card: perm(s, 1, "Sol Ring") }] } });
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Sol Ring");
    expect(bf(s, 1)).toContain("Beast");
    expect(bf(s, 0)).not.toContain("Beast");
  });

  it("CR 608.2h: Rapid Hybridization: the destroyed creature's controller gets the 3/3 Lizard", () => {
    let s = board([
      U({ hand: ["Rapid Hybridization"], battlefield: ["Island"] }),
      R({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Rapid Hybridization", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Grizzly Bears");
    expect(bf(s, 1)).toContain("Frog Lizard");
  });

  it("CR 701.6a: Counterspell can't target a triggered ability; Stifle can and the trigger does nothing", () => {
    let s = board([
      {
        commander: "Meren of Clan Nel Toth",
        basic: "Swamp",
        hand: ["Ravenous Chupacabra"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Swamp"],
      },
      U({ hand: ["Counterspell", "Stifle"], battlefield: ["Island", "Island", "Island", "Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Ravenous Chupacabra");
    s = resolveAll(s);
    s = settleTriggers(s);
    expect(stackNames(s)).toEqual(["Ravenous Chupacabra"]);
    const trig = s.turn?.stack[0]?.id as string;
    s = toPriority(s, 1);
    expect(refusal(s, 1, castIntent(s, 1, "Counterspell", { targets: { t0: [{ stack: trig }] } })).code).toBe(
      "target",
    );
    s = cast(s, 1, "Stifle", { targets: { t0: [{ stack: trig }] } });
    s = resolveAll(s);
    expect(bf(s, 1)).toContain("Grizzly Bears");
    expect(gy(s, 1)).toEqual(["Stifle"]);
    noManual(s);
  });

  it("CR 702.8a, 509.1: a flash creature cast in the declare attackers step can block (Ambush Viper)", () => {
    let s = board([
      { commander: "Kodama of the East Tree", basic: "Forest", battlefield: ["Grizzly Bears"] },
      {
        commander: "Meren of Clan Nel Toth",
        basic: "Forest",
        hand: ["Ambush Viper"],
        battlefield: ["Forest", "Forest"],
      },
    ]);
    s = toAwaiting(s, "declareAttackers");
    s = submit(s, 0, {
      type: "declareAttackers",
      attackers: [{ card: perm(s, 0, "Grizzly Bears"), target: { player: 1 } }],
    });
    s = toPriority(s, 1);
    expect(s.turn?.turn.step).toBe("declareAttackers");
    s = cast(s, 1, "Ambush Viper");
    s = resolveAll(s);
    s = toAwaiting(s, "declareBlockers");
    s = submit(s, 1, {
      type: "declareBlockers",
      blockers: [{ card: perm(s, 1, "Ambush Viper"), attackers: [perm(s, 0, "Grizzly Bears")] }],
    });
    s = toStep(s, "end");
    expect(gy(s, 0)).toContain("Grizzly Bears");
    expect(gy(s, 1)).toContain("Ambush Viper");
    expect(life(s, 1)).toBe(40);
  });

  it("CR 603.3, 117.3: players can respond to a triggered ability (Unsummon the Chupacabra's target)", () => {
    let s = board([
      {
        commander: "Meren of Clan Nel Toth",
        basic: "Swamp",
        hand: ["Ravenous Chupacabra"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Swamp"],
      },
      U({ hand: ["Unsummon"], battlefield: ["Island", "Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Ravenous Chupacabra");
    s = resolveAll(s);
    s = settleTriggers(s);
    s = toPriority(s, 1);
    s = cast(s, 1, "Unsummon", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = resolveAll(s);
    expect(hand(s, 1)).toContain("Grizzly Bears");
    expect(gy(s, 1)).toEqual(["Unsummon"]);
  });

  it("CR 701.6a: Tale's End counters an activated ability (Prodigal Sorcerer's ping)", () => {
    let s = board([
      U({ battlefield: ["Prodigal Sorcerer"] }),
      U({ hand: ["Tale's End"], battlefield: ["Island", "Island"] }),
    ]);
    s = submit(s, 0, {
      type: "activateAbility",
      card: perm(s, 0, "Prodigal Sorcerer"),
      ability: 0,
      targets: { t0: [{ player: 1 }] },
    });
    const ab = s.turn?.stack[0]?.id as string;
    s = toPriority(s, 1);
    s = cast(s, 1, "Tale's End", { targets: { t0: [{ stack: ab }] } });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(40);
    expect(stackNames(s)).toEqual([]);
  });

  it("CR 615.1, 510.2: Fog prevents all combat damage this turn (no silent damage)", () => {
    let s = board([
      { commander: "Kodama of the East Tree", basic: "Forest", battlefield: ["Colossal Dreadmaw"] },
      { commander: "Meren of Clan Nel Toth", basic: "Forest", hand: ["Fog"], battlefield: ["Forest"] },
    ]);
    s = toAwaiting(s, "declareAttackers");
    s = submit(s, 0, {
      type: "declareAttackers",
      attackers: [{ card: perm(s, 0, "Colossal Dreadmaw"), target: { player: 1 } }],
    });
    s = toPriority(s, 1);
    s = cast(s, 1, "Fog");
    s = resolveAll(s);
    // Either the engine applies the prevention, or a manual window lets the players do it.
    if (manuals(s).length)
      s = submit(s, decision(s, "manual").seat, {
        type: "answerDecision",
        decision: decision(s, "manual").id,
        answer: { done: true },
      });
    s = toStep(s, "end");
    expect(life(s, 1)).toBe(40);
  });

  it("CR 702.11a, 701.8a: Heroic Intervention saves creatures from Wrath of God", () => {
    let s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        hand: ["Wrath of God"],
        battlefield: ["Plains", "Plains", "Plains", "Plains", "Grizzly Bears"],
      },
      {
        commander: "Meren of Clan Nel Toth",
        basic: "Forest",
        hand: ["Heroic Intervention"],
        battlefield: ["Forest", "Forest", "Llanowar Elves"],
      },
    ]);
    s = cast(s, 0, "Wrath of God");
    s = toPriority(s, 1);
    s = cast(s, 1, "Heroic Intervention");
    s = resolveAll(s);
    while (manuals(s).length)
      s = submit(s, decision(s, "manual").seat, {
        type: "answerDecision",
        decision: decision(s, "manual").id,
        answer: { done: true },
      });
    s = resolveAll(s);
    while (manuals(s).length)
      s = submit(s, decision(s, "manual").seat, {
        type: "answerDecision",
        decision: decision(s, "manual").id,
        answer: { done: true },
      });
    expect(bf(s, 1)).toContain("Llanowar Elves");
    expect(gy(s, 0)).toContain("Grizzly Bears");
  });

  it("CR 118.9, 601.2f: Force of Will's alternative cost (exile a blue card, 1 life) is never skipped silently", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      U({ hand: ["Force of Will", "Brainstorm"], autoPass: false }),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    s = toPriority(s, 1);
    const r = castIntent(s, 1, "Force of Will", {
      alternativeCost: true,
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    const res = tryOk(s, 1, r);
    if (res) {
      // Accepted: a cost window must be open (or the cost paid: Brainstorm exiled and 1 life).
      const paid = life(res, 1) === 39 && !hand(res, 1).includes("Brainstorm");
      expect(paid || manuals(res).some((d) => d.kind === "manual" && d.reason === "cost")).toBe(true);
    }
  });

  it("CR 118.9, 903.3: Fierce Guardianship's free cast is left to a manual action (refused with a pointer, never silent)", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      U({ hand: ["Fierce Guardianship"], commanderOnBattlefield: true, autoPass: false }),
    ]);
    s = cast(s, 0, "Lightning Bolt", bolt(1));
    s = toPriority(s, 1);
    const intent = castIntent(s, 1, "Fierce Guardianship", {
      alternativeCost: true,
      targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] },
    });
    expect(refusal(s, 1, intent).code).toBe("not-automated");
    expect(engine.legalIntents(s, 1, runtime).requestManual).toBe(true);
    s = submit(s, 1, { type: "requestManual", reason: "Fierce Guardianship for free" });
    expect(decision(s, "manual")).toMatchObject({ seat: 1, reason: "request" });
  });
});

import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import { runtime, toAwaiting } from "./helpers.ts";

function tryOk(s: GameState, seat: number, intent: unknown): GameState | null {
  const r = engine.submit(s, intent, seat, { runtime });
  return r.ok ? r.state : null;
}
