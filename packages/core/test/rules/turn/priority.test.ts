import { describe, expect, it } from "vitest";
import type { NewStackObject, PlayerId, TurnState } from "../../../src/rules/turn/index.ts";
import {
  activateAbility,
  castSpell,
  counterObject,
  passPriority,
  playLand,
  pushToStack,
  queueTriggers,
  resolveTop,
  stackPendingTriggers,
  topOfStack,
  triggerOrderNeeded,
} from "../../../src/rules/turn/index.ts";
import { game, passRound, passUntil } from "./helpers.ts";

const spell = (controller: PlayerId, name: string, extra: Partial<NewStackObject> = {}): NewStackObject => ({
  kind: "spell",
  controller,
  source: `${controller}-${name}`,
  name,
  targets: [],
  ...extra,
});

const mainA = (): TurnState => passUntil(game().state, "main", "A").state;

describe("priority and the stack", () => {
  it("CR 117.3c: a player who casts a spell receives priority again", () => {
    const r = castSpell(mainA(), "A", { speed: "sorcery" }, spell("A", "Cultivate"));
    expect(r.state.priority).toBe("A");
    expect(r.state.stack.map((o) => o.name)).toEqual(["Cultivate"]);
    expect(r.events[0]).toMatchObject({ type: "pushed" });
  });

  it("CR 405.5, 117.4: responding with an instant; the stack resolves last in, first out", () => {
    let s = castSpell(mainA(), "A", { speed: "sorcery" }, spell("A", "Rampant Growth")).state;
    s = passPriority(s, "A").state;
    expect(s.priority).toBe("B");
    // B responds: Counterspell targeting Rampant Growth.
    const target = s.stack[0]?.id as string;
    s = castSpell(
      s,
      "B",
      { speed: "instant" },
      spell("B", "Counterspell", { targets: [{ kind: "stack", id: target }] }),
    ).state;
    expect(s.priority).toBe("B");
    expect(s.passed).toEqual([]);
    // B, C, D, A pass in succession: the top object (Counterspell) resolves first.
    const r = passRound(s);
    const resolved = r.events.find((e) => e.type === "resolve");
    expect(resolved).toMatchObject({ type: "resolve", object: { name: "Counterspell" } });
    expect(
      r.events.filter((e) => e.type === "priority").map((e) => e.type === "priority" && e.player),
    ).toEqual(["C", "D", "A", "A"]);
    // CR 117.3b: the active player gets priority after a resolution.
    expect(r.state.priority).toBe("A");
    // The engine applies Counterspell's effect.
    const countered = counterObject(r.state, target);
    expect(countered.events).toEqual([
      { type: "countered", object: expect.objectContaining({ name: "Rampant Growth" }) },
    ]);
    expect(countered.state.stack).toEqual([]);
    expect(countered.state.turn.step).toBe("main");
  });

  it("CR 117.4: an action between passes resets the succession, so the step does not end early", () => {
    let s = mainA();
    s = passPriority(s, "A").state;
    s = passPriority(s, "B").state;
    s = castSpell(s, "C", { speed: "instant" }, spell("C", "Lightning Bolt")).state;
    expect(s.passed).toEqual([]);
    s = passPriority(s, "C").state;
    s = passPriority(s, "D").state;
    s = passPriority(s, "A").state;
    expect(s.stack).toHaveLength(1);
    const r = passPriority(s, "B");
    expect(r.events.some((e) => e.type === "resolve")).toBe(true);
    expect(r.state.turn.step).toBe("main");
  });

  it("CR 608.2b: a spell whose every target is illegal doesn't resolve", () => {
    let s = castSpell(
      mainA(),
      "A",
      { speed: "sorcery" },
      spell("A", "Swords", { targets: [{ kind: "object", id: "bear" }] }),
    ).state;
    const r = passRound(s, { isTargetLegal: () => false });
    expect(r.events.find((e) => e.type === "fizzle")).toMatchObject({ object: { name: "Swords" } });
    expect(r.events.some((e) => e.type === "resolve")).toBe(false);
    s = r.state;
    expect(s.stack).toEqual([]);
  });

  it("CR 608.2b: with some targets still legal the spell resolves and reports the illegal ones", () => {
    const s = castSpell(
      mainA(),
      "A",
      { speed: "sorcery" },
      spell("A", "Decimate", {
        targets: [
          { kind: "object", id: "x" },
          { kind: "object", id: "y" },
        ],
      }),
    ).state;
    const r = resolveTop(s, { isTargetLegal: (t) => t.kind === "object" && t.id === "x" });
    expect(r.events[0]).toMatchObject({ type: "resolve", illegalTargets: [{ kind: "object", id: "y" }] });
  });

  it("CR 117.5, 603.3: nobody can act while triggered abilities wait to be put on the stack", () => {
    const s = queueTriggers(mainA(), [{ controller: "B", source: "rhystic", name: "Rhystic Study" }]).state;
    expect(() => passPriority(s, "A")).toThrow(/trigger/);
    expect(() => castSpell(s, "A", { speed: "instant" }, spell("A", "Bolt"))).toThrow(/trigger/);
    const r = stackPendingTriggers(s);
    expect(r.state.stack[0]).toMatchObject({ kind: "ability", abilityKind: "triggered", controller: "B" });
    expect(r.state.priority).toBe("A");
  });

  it("CR 603.3b: simultaneous triggers go on in APNAP order, so the last non-active player's resolve first", () => {
    let s = mainA();
    s = queueTriggers(s, [
      { controller: "C", source: "c1", name: "C trigger" },
      { controller: "A", source: "a1", name: "A first" },
      { controller: "A", source: "a2", name: "A second" },
      { controller: "B", source: "b1", name: "B trigger" },
    ]).state;
    expect(triggerOrderNeeded(s)).toEqual(["A"]);
    const ids = s.pendingTriggers.filter((t) => t.controller === "A").map((t) => t.id);
    // A chooses to put "A second" on the stack first (bottom).
    const r = stackPendingTriggers(s, { A: [ids[1] as string, ids[0] as string] });
    expect(r.state.stack.map((o) => o.name)).toEqual(["A second", "A first", "B trigger", "C trigger"]);
    expect(topOfStack(r.state)?.name).toBe("C trigger");
    expect(() => stackPendingTriggers(s, { A: [ids[0] as string] })).toThrow(/order/);
  });

  it("CR 603.3b: APNAP order starts from the active player even when it is not the first seat", () => {
    let s = passUntil(mainA(), "main", "C").state;
    s = queueTriggers(s, [
      { controller: "A", source: "a", name: "A" },
      { controller: "B", source: "b", name: "B" },
      { controller: "C", source: "c", name: "C" },
      { controller: "D", source: "d", name: "D" },
    ]).state;
    const r = stackPendingTriggers(s);
    expect(r.state.stack.map((o) => o.name)).toEqual(["C", "D", "A", "B"]);
  });

  it("CR 605.3b: a mana ability doesn't use the stack and keeps priority where it was", () => {
    const s = mainA();
    const r = activateAbility(s, "A", { speed: "instant", mana: true, source: "sol-ring" }, null);
    expect(r.state.stack).toEqual([]);
    expect(r.state.priority).toBe("A");
  });

  it("CR 116.3: playing a land is a special action; the player keeps priority and it doesn't use the stack", () => {
    const r = playLand(mainA(), "A");
    expect(r.events).toEqual([{ type: "landPlayed", player: "A" }]);
    expect(r.state.stack).toEqual([]);
    expect(r.state.priority).toBe("A");
    expect(r.state.turn.landsPlayed.A).toBe(1);
  });

  it("CR 405.1: pushToStack refuses a player without priority", () => {
    expect(() => pushToStack(mainA(), spell("B", "Bolt"))).toThrow(/priority/);
  });
});
