/**
 * Hostile input: everything the relay can hand us. No input may create mana, write NaN into the state, reach
 * Object.prototype, or throw anything but TurnRuleError.
 */
import { describe, expect, it } from "vitest";
import type { TurnState } from "../../../src/rules/turn/index.ts";
import * as Turn from "../../../src/rules/turn/index.ts";
import {
  addMana,
  createTurnState,
  EngineCallbackError,
  eliminatePlayer,
  grantExtraLandDrop,
  manaPool,
  markAttacking,
  queueTriggers,
  resolveTop,
  setMaxHandSize,
  spendMana,
  TurnRuleError,
} from "../../../src/rules/turn/index.ts";
import { createRng } from "../../../src/sim/rng.ts";
import * as F from "../../fixtures/cards.ts";
import { castAs, game, passRound, passUntil } from "./helpers.ts";

const BAD_COUNTS = [-5, -1, Number.NaN, Number.POSITIVE_INFINITY, 1.5, "2", null, {}, [], 1e12];

describe("hostile numbers", () => {
  it("CR 106.4: spending negative, fractional or non-numeric mana is refused, so it can't create mana", () => {
    const s = addMana(game().state, "A", { W: 1 });
    for (const bad of BAD_COUNTS) {
      expect(() => spendMana(s, "A", { W: bad as number })).toThrow(TurnRuleError);
      expect(() => addMana(s, "A", { W: bad as number })).toThrow(TurnRuleError);
    }
    expect(() => addMana(s, "A", { X: 1 } as never)).toThrow(TurnRuleError);
    expect(() => addMana(s, "A", null as never)).toThrow(TurnRuleError);
    expect(manaPool(s, "A").W).toBe(1);
  });

  it("CR 305.2, 402.2: land-drop grants and hand sizes accept only whole non-negative numbers", () => {
    const s = game().state;
    for (const bad of [0, ...BAD_COUNTS])
      expect(() => grantExtraLandDrop(s, "A", bad as number)).toThrow(TurnRuleError);
    for (const bad of BAD_COUNTS.filter((b) => b !== null))
      expect(() => setMaxHandSize(s, "A", bad as number)).toThrow(TurnRuleError);
    expect(setMaxHandSize(s, "A", 0).maxHandSize.A).toBe(0);
  });

  it("CR 800.4a: effects can't be given to a player who left, or to an unknown seat", () => {
    const s = eliminatePlayer(game().state, "C").state;
    expect(() => grantExtraLandDrop(s, "C")).toThrow(/800.4a/);
    expect(() => setMaxHandSize(s, "C", null)).toThrow(/800.4a/);
    expect(() => addMana(s, "Z", { G: 1 })).toThrow(/not seated/);
  });

  it("CR 506.2: markAttacking refuses the active player and departed players as defenders", () => {
    let s = passUntil(game().state, "declareAttackers", "A").state;
    s = Turn.declareAttackers(s, "A", { defenders: [] }).state;
    expect(() => markAttacking(s, ["A"])).toThrow(/506.2/);
    const gone = eliminatePlayer(s, "D").state;
    expect(() => markAttacking(gone, ["D"])).toThrow(/800.4a/);
  });

  it("CR 102.1: seat ids that would reach Object.prototype are refused", () => {
    for (const id of ["__proto__", "constructor", "prototype"]) {
      expect(() => createTurnState({ seats: ["A", id], startingPlayer: "A" })).toThrow(TurnRuleError);
    }
    // Reading a record with a prototype key never finds a prototype member.
    expect(manaPool(game().state, "toString")).toEqual({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
  });
});

describe("fuzz: every public function throws only TurnRuleError", () => {
  const API = [
    "activateAbility",
    "addExtraPhases",
    "addExtraTurn",
    "addMana",
    "addSkip",
    "advanceStep",
    "apnapOrder",
    "canActivate",
    "canCastNow",
    "canPlayLand",
    "castCard",
    "castSpeedsOf",
    "castSpell",
    "counterObject",
    "createTurnState",
    "currentPhase",
    "currentStep",
    "declareAttackers",
    "declareBlockers",
    "defendingPlayers",
    "eliminatePlayer",
    "faceHasFlash",
    "finishCleanup",
    "finishResolution",
    "grantExtraLandDrop",
    "isInGame",
    "isMainPhase",
    "isPrecombatMain",
    "livingPlayers",
    "manaPool",
    "manaTotal",
    "markAttacking",
    "nextPlayerAfter",
    "passPriority",
    "playLand",
    "pushToStack",
    "putOnStack",
    "queueTriggers",
    "removeSkip",
    "resolveTop",
    "setCombatFirstStrike",
    "setManaRetention",
    "setMaxHandSize",
    "spendMana",
    "stackPendingTriggers",
    "startGame",
    "submitTriggerOrder",
    "topOfStack",
    "triggerOrderNeeded",
    "whoActs",
  ];
  const NOT_STATE_FIRST = ["createTurnState", "castSpeedsOf", "faceHasFlash", "manaTotal"];

  const garbage: unknown[] = [
    undefined,
    null,
    0,
    -1,
    2,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    1.5,
    "",
    "A",
    "B",
    "C",
    "Z",
    "s1",
    "t1",
    "constructor",
    "__proto__",
    true,
    {},
    [],
    [1, 2],
    ["A", "B"],
    ["t1", "t2"],
    [{}],
    () => 1,
    Symbol("s"),
    { kind: "spell", controller: "A", source: "x", name: "X", targets: [] },
    { kind: "ability", controller: "B", source: "y", name: "Y", targets: [{ kind: "player", id: "C" }] },
    { kind: "spell", controller: "A", source: "x", targets: "nope", payload: { n: Number.NaN } },
    { source: "x" },
    { source: "x", face: 0 },
    { source: "x", face: "Fire" },
    { source: 5 },
    { kind: "mana" },
    { kind: "mana", loyalty: true },
    { kind: "loyalty", name: "+1" },
    { kind: "activated", speed: "instant", name: "X", maxPerTurn: 1 },
    { kind: "activated", speed: "fast" },
    { speed: "instant", name: "Bolt" },
    { speed: "sorcery", name: "Wrath", owner: "C" },
    { speed: "instant" },
    { card: F.lightningBolt },
    { card: F.fireIce, asThoughFlash: true },
    { card: {} },
    { landsPerTurn: 2 },
    { landsPerTurn: 1e6 },
    { firstStrike: true },
    { firstStrike: "yes" },
    { defaultOrder: true },
    { stateBasedActions: true },
    { defenders: ["B"] },
    { defenders: "B" },
    { W: -1 },
    { G: 2 },
    { W: "1e3" },
    { player: "A", what: "draw", uses: 1 },
    { player: "A", what: "turn", uses: "always" },
    { handSizes: { A: Number.NaN } },
    { handSizes: { A: 9 } },
    { isTargetLegal: 5 },
    { isTargetLegal: () => false },
    F.cultivate,
    { seats: ["A", "B"] },
    { seats: ["A", "A"] },
    { v: 1 },
  ];

  const richStates = (): TurnState[] => {
    const fresh = createTurnState({ seats: ["A", "B", "C", "D"], startingPlayer: "A" });
    const start = game().state;
    const main = passUntil(start, "main", "A").state;
    const withStack = castAs(
      main,
      "A",
      { speed: "instant" },
      {
        kind: "spell",
        controller: "A",
        source: "bolt",
        name: "Bolt",
        targets: [{ kind: "player", id: "B" }],
      },
    ).state;
    const resolving = resolveTop(withStack).state;
    const pending = queueTriggers(main, [
      { controller: "A", source: "a", name: "a" },
      { controller: "A", source: "b", name: "b" },
    ]).state;
    const gone = eliminatePlayer(withStack, "C").state;
    const attack = passUntil(start, "declareAttackers", "A").state;
    const blockers = passRound(Turn.declareAttackers(attack, "A", { defenders: ["B", "D"] }).state).state;
    const cleanup = passRound(passUntil(start, "end", "A").state, { handSizes: { A: 9 } }).state;
    const over = eliminatePlayer(eliminatePlayer(eliminatePlayer(start, "B").state, "C").state, "D").state;
    return [fresh, start, main, withStack, resolving, pending, gone, attack, blockers, cleanup, over];
  };

  /** Shaped like a state, wrong inside: each must be refused by every function that takes a state. */
  const malformedStates = (): unknown[] => {
    const m = passUntil(game().state, "main", "A").state;
    const obj = castAs(
      m,
      "A",
      { speed: "instant" },
      { kind: "spell", controller: "A", source: "x", name: "X", targets: [] },
    ).state.stack[0];
    return [
      { ...m, manaPools: { A: { W: "1e3", U: 0, B: 0, R: 0, G: 0, C: 0 } } },
      { ...m, manaPools: { A: { W: 1 } } },
      { ...m, nextId: -1 },
      { ...m, nextId: 1.5 },
      { ...m, seats: ["A", "A", "C", "D"] },
      { ...m, seats: ["A", "constructor"] },
      { ...m, stack: [{ ...obj, name: 5 }] },
      { ...m, stack: [{ ...obj, owner: "Z" }] },
      { ...m, awaiting: { kind: "bogus" } },
      { ...m, turn: { ...m.turn, phaseIndex: 99 } },
      { ...m, turn: { ...m.turn, step: "draw" } },
      { ...m, turnsTaken: { A: Number.NaN } },
      { ...m, priority: "Z" },
      { ...m, passed: ["A", "A"] },
      { ...m, maxHandSize: { A: -1 } },
      { ...m, skips: [{ id: "k1", player: "A", what: "nap", uses: 1 }] },
      { ...m, turn: { ...m.turn, landsPlayed: { A: Number.POSITIVE_INFINITY } } },
      { ...m, options: { ...m.options, firstDraw: "sometimes" } },
    ];
  };

  const exported = Object.entries(Turn as Record<string, unknown>).filter(
    (e): e is [string, (...a: unknown[]) => unknown] =>
      typeof e[1] === "function" && !["TurnRuleError", "EngineCallbackError"].includes(e[0]),
  );

  it("CR 117.1: the fuzzed list is exactly the public API", () => {
    expect(exported.map(([n]) => n).sort()).toEqual([...API].sort());
  });

  it.each(exported.map(([name, fn]) => [name, fn] as const))(
    "CR 117.1: %s with garbage arguments throws only TurnRuleError and never writes NaN",
    (name, fn) => {
      const rng = createRng(name.length * 7919 + (name.codePointAt(0) ?? 0));
      const states = richStates();
      const pick = (): unknown => garbage[rng.int(garbage.length)];
      for (let i = 0; i < 400; i++) {
        const first = rng.next() < 0.8 ? states[rng.int(states.length)] : pick();
        const args = [first, ...Array.from({ length: rng.int(5) }, pick)];
        try {
          const out = fn(...args);
          if (out && typeof out === "object" && "state" in out) {
            const st = (out as { state: unknown }).state;
            expect(JSON.parse(JSON.stringify(st))).toEqual(st);
          }
        } catch (e) {
          if (!(e instanceof TurnRuleError)) throw new Error(`${name} threw ${String(e)}`);
        }
      }
      if (NOT_STATE_FIRST.includes(name)) return;
      for (const bad of malformedStates()) {
        expect(() => fn(bad, "A", { source: "x" }, { kind: "mana" }), name).toThrow(TurnRuleError);
      }
    },
  );
});

describe("engine callbacks", () => {
  it("CR 608.2b: an exception inside isTargetLegal surfaces as EngineCallbackError, not as a rule error", () => {
    const s = castAs(
      passUntil(game().state, "main", "A").state,
      "A",
      { speed: "instant" },
      {
        kind: "spell",
        controller: "A",
        source: "x",
        name: "X",
        targets: [{ kind: "player", id: "B" }],
      },
    ).state;
    const boom = () => {
      throw new Error("engine bug");
    };
    expect(() => Turn.resolveTop(s, { isTargetLegal: boom })).toThrow(EngineCallbackError);
    expect(() => Turn.resolveTop(s, { isTargetLegal: boom })).toThrow(/engine bug/);
  });
});
