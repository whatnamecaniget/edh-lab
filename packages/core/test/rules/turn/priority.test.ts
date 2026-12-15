import { describe, expect, it } from "vitest";
import type { NewStackObject, PlayerId, TurnState } from "../../../src/rules/turn/index.ts";
import {
  activateAbility,
  castSpell,
  counterObject,
  eliminatePlayer,
  finishResolution,
  passPriority,
  playLand,
  pushToStack,
  putOnStack,
  queueTriggers,
  resolveTop,
  stackPendingTriggers,
  submitTriggerOrder,
  topOfStack,
  triggerOrderNeeded,
  whoActs,
} from "../../../src/rules/turn/index.ts";
import { castAs, game, passRound, passUntil } from "./helpers.ts";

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
    const r = castAs(mainA(), "A", { speed: "sorcery" }, spell("A", "Cultivate"));
    expect(r.state.priority).toBe("A");
    expect(r.state.stack.map((o) => o.name)).toEqual(["Cultivate"]);
    expect(r.events[0]).toMatchObject({ type: "pushed" });
  });

  it("CR 405.5, 117.4, 608.1: responding with an instant; the stack resolves last in, first out", () => {
    let s = castAs(mainA(), "A", { speed: "sorcery" }, spell("A", "Rampant Growth")).state;
    s = passPriority(s, "A").state;
    expect(s.priority).toBe("B");
    const target = s.stack[0]?.id as string;
    s = castAs(
      s,
      "B",
      { speed: "instant" },
      spell("B", "Counterspell", { targets: [{ kind: "stack", id: target }] }),
    ).state;
    expect(s.priority).toBe("B");
    expect(s.passed).toEqual([]);
    for (const p of ["B", "C", "D"]) s = passPriority(s, p).state;
    // The fourth pass in succession: the top object (Counterspell) starts resolving and nobody has priority.
    const r = passPriority(s, "A");
    expect(r.events).toEqual([
      { type: "resolve", object: expect.objectContaining({ name: "Counterspell" }), illegalTargets: [] },
    ]);
    expect(r.state.priority).toBeNull();
    expect(whoActs(r.state)).toMatchObject({ kind: "resolving", object: { name: "Counterspell" } });
    expect(() => passPriority(r.state, "A")).toThrow(/resolving/);
    // The engine applies Counterspell's effect, then finishes the resolution.
    const countered = counterObject(r.state, target);
    expect(countered.events).toEqual([
      { type: "countered", object: expect.objectContaining({ name: "Rampant Growth" }) },
    ]);
    const done = finishResolution(countered.state);
    // CR 117.3b: the active player gets priority, after the effect was applied.
    expect(done.events).toEqual([{ type: "priority", player: "A" }]);
    expect(done.state.stack).toEqual([]);
    expect(done.state.turn.step).toBe("main");
  });

  it("CR 707.10: during a resolution the engine can put copies on the stack for a non-active player", () => {
    let s = mainA();
    s = queueTriggers(s, [{ controller: "B", source: "storm", name: "Storm (Grapeshot)" }]).state;
    s = stackPendingTriggers(s).state;
    for (const p of ["A", "B", "C"]) s = passPriority(s, p).state;
    s = passPriority(s, "D").state;
    expect(s.awaiting?.kind).toBe("resolving");
    // A player can't sneak a spell in while it resolves; the engine can add the storm copies.
    expect(() => pushToStack(s, spell("B", "Bolt"))).toThrow();
    for (let i = 0; i < 2; i++)
      s = putOnStack(s, {
        ...spell("B", "Grapeshot"),
        copy: true,
        targets: [{ kind: "player", id: "C" }],
      }).state;
    expect(s.stack.map((o) => [o.controller, o.owner, o.copy])).toEqual([
      ["B", "B", true],
      ["B", "B", true],
    ]);
    const done = finishResolution(s);
    expect(done.state.priority).toBe("A");
    expect(done.state.stack).toHaveLength(2);
    const gone = eliminatePlayer(done.state, "D").state;
    expect(() => putOnStack(gone, spell("D", "x"))).toThrow(/800.4b/);
    expect(() => putOnStack(gone, { ...spell("B", "x"), owner: "D" })).toThrow(/800.4a/);
  });

  it("CR 608.2b: a fizzled object also waits for finishResolution before anyone gets priority", () => {
    const s = castAs(
      mainA(),
      "A",
      { speed: "instant" },
      spell("A", "Bolt", { targets: [{ kind: "object", id: "x" }] }),
    ).state;
    const r = resolveTop(s, { isTargetLegal: () => false });
    expect(r.events).toEqual([{ type: "fizzle", object: expect.objectContaining({ name: "Bolt" }) }]);
    expect(r.state.awaiting).toMatchObject({ kind: "resolving", fizzled: true });
    expect(finishResolution(r.state).state.priority).toBe("A");
  });

  it("CR 112.2: the owner comes from the engine's facts, never from the player's action", () => {
    const action = { source: "bolt-card", owner: "C" } as never;
    const own = castSpell(mainA(), "A", action, { speed: "instant", name: "Bolt" });
    expect(own.state.stack[0]?.owner).toBe("A");
    const stolen = castSpell(
      mainA(),
      "A",
      { source: "bolt-card" },
      { speed: "instant", name: "Bolt", owner: "C" },
    );
    expect(stolen.state.stack[0]?.owner).toBe("C");
    const gone = eliminatePlayer(mainA(), "C").state;
    expect(() =>
      castSpell(gone, "A", { source: "x" }, { speed: "instant", name: "Bolt", owner: "C" }),
    ).toThrow(/800.4a/);
  });

  it("CR 117.4: activating a mana ability is an action, so it restarts the passes", () => {
    let s = passPriority(mainA(), "A").state;
    expect(s.passed).toEqual(["A"]);
    s = activateAbility(s, "B", { source: "sol-ring" }, { kind: "mana" }).state;
    expect(s.passed).toEqual([]);
    expect(s.priority).toBe("B");
  });

  it("CR 117.4: an action between passes resets the succession, so the step does not end early", () => {
    let s = mainA();
    s = passPriority(s, "A").state;
    s = passPriority(s, "B").state;
    s = castAs(s, "C", { speed: "instant" }, spell("C", "Lightning Bolt")).state;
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
    let s = castAs(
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
    const s = castAs(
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
    expect(() => castAs(s, "A", { speed: "instant" }, spell("A", "Bolt"))).toThrow(/trigger/);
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
      { controller: "B", source: "b1", name: "B first" },
      { controller: "B", source: "b2", name: "B second" },
    ]).state;
    expect(triggerOrderNeeded(s)).toEqual(["A", "B"]);
    expect(whoActs(s)).toEqual({ kind: "orderTriggers", players: ["A", "B"] });
    expect(() => stackPendingTriggers(s)).toThrow(/order/);
    const idsOf = (p: string) => s.pendingTriggers.filter((t) => t.controller === p).map((t) => t.id);
    const [a1, a2] = idsOf("A") as [string, string];
    expect(() => submitTriggerOrder(s, "A", [a1])).toThrow(/order/);
    expect(() => submitTriggerOrder(s, "D", [a1])).toThrow(/no waiting triggers/);
    // Each player orders their own, separately: B first here, then A.
    s = submitTriggerOrder(s, "B", idsOf("B")).state;
    expect(whoActs(s)).toEqual({ kind: "orderTriggers", players: ["A"] });
    s = submitTriggerOrder(s, "A", [a2, a1]).state;
    expect(whoActs(s)).toEqual({ kind: "stackTriggers" });
    const r = stackPendingTriggers(s);
    expect(r.state.stack.map((o) => o.name)).toEqual([
      "A second",
      "A first",
      "B first",
      "B second",
      "C trigger",
    ]);
    expect(topOfStack(r.state)?.name).toBe("C trigger");
    expect(r.state.triggerOrders).toEqual({});
  });

  it("CR 603.3b: a new trigger for a player who already ordered asks them to order again", () => {
    let s = queueTriggers(mainA(), [
      { controller: "A", source: "a1", name: "one" },
      { controller: "A", source: "a2", name: "two" },
    ]).state;
    s = submitTriggerOrder(
      s,
      "A",
      s.pendingTriggers.map((t) => t.id),
    ).state;
    expect(triggerOrderNeeded(s)).toEqual([]);
    s = queueTriggers(s, [{ controller: "A", source: "a3", name: "three" }]).state;
    expect(triggerOrderNeeded(s)).toEqual(["A"]);
    expect(stackPendingTriggers(s, { defaultOrder: true }).state.stack.map((o) => o.name)).toEqual([
      "one",
      "two",
      "three",
    ]);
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
    const r = activateAbility(s, "A", { source: "sol-ring" }, { kind: "mana" });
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

  it("CR 702.61a: no player can cast over a split-second spell (the engine-only raw push is not a player path)", () => {
    let s = castAs(
      mainA(),
      "A",
      { speed: "instant" },
      { ...spell("A", "Krosan Grip"), splitSecond: true },
    ).state;
    s = passPriority(s, "A").state;
    expect(() => castSpell(s, "B", { source: "b-bolt" }, { speed: "instant", name: "Bolt" })).toThrow(
      /702.61a/,
    );
    expect(() =>
      activateAbility(s, "B", { source: "b-x" }, { kind: "activated", speed: "instant", name: "X" }),
    ).toThrow(/702.61a/);
  });

  it("CR 405.1: pushToStack refuses a player without priority", () => {
    expect(() => pushToStack(mainA(), spell("B", "Bolt"))).toThrow(/priority/);
  });
});
