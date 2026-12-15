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
  eliminatePlayer,
  grantExtraLandDrop,
  manaPool,
  markAttacking,
  setMaxHandSize,
  spendMana,
  TurnRuleError,
} from "../../../src/rules/turn/index.ts";
import { createRng } from "../../../src/sim/rng.ts";
import { game, passUntil } from "./helpers.ts";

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
  const garbage: unknown[] = [
    undefined,
    null,
    0,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    1.5,
    "",
    "A",
    "B",
    "Z",
    "constructor",
    "__proto__",
    true,
    {},
    [],
    [1, 2],
    ["A", "B"],
    [{}],
    () => 1,
    Symbol("s"),
    { kind: "spell", controller: "A", source: "x", name: "X", targets: [] },
    { kind: "ability", controller: "B", source: "y", name: "Y", targets: [{ kind: "player", id: "C" }] },
    { kind: "spell", controller: "A", source: "x", targets: "nope", payload: { n: Number.NaN } },
    { speed: "instant", source: "s" },
    { speed: "sorcery", source: "s", loyalty: true, maxPerTurn: 0 },
    { defenders: ["B"] },
    { defenders: "B" },
    { W: -1 },
    { G: 2 },
    { player: "A", what: "draw", uses: 1 },
    { player: "A", what: "turn", uses: "always" },
    { handSizes: { A: Number.NaN } },
    { isTargetLegal: 5 },
    { name: "x", layout: "normal", mc: "", type: "Instant", text: "x" },
    { seats: ["A", "B"] },
    { seats: ["A", "A"] },
    { v: 1 },
  ];

  const validStates = (): TurnState[] => {
    const start = game();
    const main = passUntil(start.state, "main", "A").state;
    const attack = passUntil(start.state, "declareAttackers", "A").state;
    return [createTurnState({ seats: ["A", "B", "C", "D"], startingPlayer: "A" }), start.state, main, attack];
  };

  const fns = Object.entries(Turn as Record<string, unknown>).filter(
    (e): e is [string, (...a: unknown[]) => unknown] =>
      typeof e[1] === "function" && e[0] !== "TurnRuleError",
  );

  it("CR 117.1: covers the whole public API", () => {
    expect(fns.length).toBeGreaterThan(45);
  });

  it.each(fns.map(([name, fn]) => [name, fn] as const))(
    "CR 117.1: %s with garbage arguments throws only TurnRuleError and never writes NaN",
    (_name, fn) => {
      const rng = createRng(_name.length * 7919);
      const states = validStates();
      const pick = (): unknown => garbage[rng.int(garbage.length)];
      for (let i = 0; i < 400; i++) {
        const first = rng.next() < 0.75 ? states[rng.int(states.length)] : pick();
        const args = [first, ...Array.from({ length: rng.int(5) }, pick)];
        try {
          const out = fn(...args);
          if (out && typeof out === "object" && "state" in out) {
            const st = (out as { state: unknown }).state;
            expect(JSON.parse(JSON.stringify(st))).toEqual(st);
          }
        } catch (e) {
          if (!(e instanceof TurnRuleError)) throw new Error(`${_name} threw ${String(e)}`);
        }
      }
    },
  );
});
