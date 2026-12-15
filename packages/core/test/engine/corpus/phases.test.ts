/**
 * T-182b corpus: additional combat phases (CR 500.8, 505.1a, 506.1): Relentless Assault, Aggravated Assault,
 * Aurelia; the turn's combat log ("attacked this turn", "for the first time each turn"). Real cards, the effects
 * runtime.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import {
  activate,
  answer,
  attack,
  board,
  cast,
  life,
  noManual,
  passUntil,
  perm,
  priority,
  resolveAll,
  settleTriggers,
  stackNames,
  tableCard,
} from "./helpers.ts";

type Spec = Partial<Parameters<typeof board>[0][number]>;
const R = (extra: Spec = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });
const G = (extra: Spec = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });

const phases = (s: GameState): readonly string[] => s.turn?.turn.phases ?? [];
const isTapped = (s: GameState, seat: number, name: string): boolean =>
  tableCard(s, perm(s, seat, name))?.tapped === true;

/** Passes (accepting damage divisions) until seat 0 has priority in a main phase after `after`. */
function toMain(state: GameState, after: number): GameState {
  let s = state;
  for (let i = 0; i < 10; i++) {
    s = passUntil(
      s,
      (x) =>
        x.turn?.turn.step === "main" &&
        x.turn.turn.phaseIndex > after &&
        priority(x) === 0 &&
        x.turn.stack.length === 0,
    );
    const d = s.decisions.find((x) => x.kind === "combatDamage");
    if (!d) break;
    s = answer(s, d, { auto: true });
  }
  return s;
}

describe("corpus: additional combat phases", () => {
  it("CR 500.8, 505.1a: Relentless Assault untaps the creatures that attacked and adds a combat and a main phase", () => {
    let s = board([
      R({
        hand: ["Relentless Assault"],
        battlefield: ["Mountain", "Mountain", "Mountain", "Mountain", "Raging Goblin", "Grizzly Bears"],
        autoPass: false,
      }),
      G(),
    ]);
    s = attack(s, 0, [["Raging Goblin", 1]]);
    s = toMain(s, 2);
    expect(life(s, 1)).toBe(39);
    expect(isTapped(s, 0, "Raging Goblin")).toBe(true);
    s = cast(s, 0, "Relentless Assault");
    s = resolveAll(s);
    noManual(s);
    expect(isTapped(s, 0, "Raging Goblin")).toBe(false);
    expect(phases(s)).toEqual(["beginning", "main", "combat", "main", "combat", "main", "ending"]);
    s = attack(s, 0, [
      ["Raging Goblin", 1],
      ["Grizzly Bears", 1],
    ]);
    s = toMain(s, 4);
    expect(life(s, 1)).toBe(36);
    expect(s.turn?.turn.phaseIndex).toBe(5);
    expect(s.combats?.attacked.map((a) => a.length)).toEqual([1, 2]);
  });

  it("CR 500.8: Aggravated Assault's ability untaps your creatures and adds a combat and a main phase", () => {
    let s = board([
      R({
        battlefield: [
          "Aggravated Assault",
          "Mountain",
          "Mountain",
          "Mountain",
          "Mountain",
          "Mountain",
          "Raging Goblin",
        ],
        autoPass: false,
      }),
      G(),
    ]);
    s = attack(s, 0, [["Raging Goblin", 1]]);
    s = toMain(s, 2);
    s = activate(s, 0, "Aggravated Assault", 0);
    s = resolveAll(s);
    noManual(s);
    expect(isTapped(s, 0, "Raging Goblin")).toBe(false);
    s = attack(s, 0, [["Raging Goblin", 1]]);
    s = toMain(s, 4);
    expect(life(s, 1)).toBe(38);
  });

  it("CR 506.1, 603.2: Aurelia triggers only the first time it attacks each turn and adds one combat phase", () => {
    let s = board([R({ battlefield: ["Aurelia, the Warleader", "Grizzly Bears"], autoPass: false }), G()]);
    s = attack(s, 0, [
      ["Aurelia, the Warleader", 1],
      ["Grizzly Bears", 1],
    ]);
    expect(stackNames(s)).toContain("Aurelia, the Warleader");
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(isTapped(s, 0, "Grizzly Bears")).toBe(false);
    expect(phases(s)).toEqual(["beginning", "main", "combat", "combat", "main", "ending"]);
    s = passUntil(
      s,
      (x) =>
        x.turn?.turn.phaseIndex === 3 &&
        (x.turn.awaiting as { kind?: string } | null)?.kind === "declareAttackers",
    );
    s = attack(s, 0, [
      ["Aurelia, the Warleader", 1],
      ["Grizzly Bears", 1],
    ]);
    // The second attack is not its first this turn: nothing triggers.
    expect(stackNames(s)).toEqual([]);
    s = toMain(s, 3);
    expect(life(s, 1)).toBe(40 - 5 - 5);
    expect(phases(s)).toEqual(["beginning", "main", "combat", "combat", "main", "ending"]);
  });
});

void cast;
