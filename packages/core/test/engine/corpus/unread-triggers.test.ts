/**
 * T-197 corpus: triggers that no engine event reached (they never fired, not even as a reminder) and "cast … from
 * your hand" read from the zone the spell was cast from. Real cards, the effects runtime, four seats; each scenario
 * names its Comprehensive Rules number.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import {
  answerEffect,
  board,
  done,
  hand,
  manuals,
  resolveAll,
  settleTriggers,
  stackNames,
  toStep,
} from "./helpers.ts";

// Auto-pass off: every step stops, so the scenarios can stop in a given main phase.
const G = (extra: object = {}) => ({
  commander: "Sigarda, Host of Herons",
  basic: "Forest",
  autoPass: false,
  ...extra,
});
const R = (extra: object = {}) => ({
  commander: "Krenko, Mob Boss",
  basic: "Mountain",
  autoPass: false,
  ...extra,
});

const reminders = (s: GameState): string[] =>
  [...manuals(s).map((d) => (d.kind === "manual" ? d.text : "")), ...stackNames(s)].filter((t) =>
    /Check whether this triggers/.test(t),
  );

/** Every "check whether this triggers" window closed by drain() since the last reset. */
const closed: string[] = [];

const triggered = (s: GameState, name: string): number =>
  s.log.filter((e) => e.text === `${name} triggers.`).length;

/** Resolves everything, answering trigger order/targets with the first choices and "may" with no. */
function drain(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 40; i++) {
    s = resolveAll(s);
    const d = s.decisions[0];
    if (!d) break;
    if (d.kind === "orderTriggers" || d.kind === "triggerTargets") s = settleTriggers(s);
    else if (d.kind === "effect") s = answerEffect(s, d, { yes: false });
    else if (d.kind === "manual") {
      if (/Check whether this triggers/.test(d.text)) closed.push(d.text);
      s = done(s);
    } else break;
  }
  return s;
}

/** Plays on (draining the stack at every stop) until the step of the given seat's turn. */
function playTo(state: GameState, step: string, active: number): GameState {
  let s = state;
  for (let i = 0; i < 60; i++) {
    s = drain(s);
    if (s.turn?.turn.step === step && s.turn.turn.active === `p${active}`) return s;
    const next = toStep(s, step, active);
    if (next === s) break;
    s = next;
  }
  return drain(s);
}

describe("T-197 main phase triggers (CR 505.1, 505.4)", () => {
  it("CR 505.4: Four Knocks draws at the beginning of its controller's first main phase only", () => {
    let s = board([G({ battlefield: ["Four Knocks"] }), R(), R(), R()]);
    const before = triggered(s, "Four Knocks");
    s = playTo(s, "main", 1);
    expect(triggered(s, "Four Knocks")).toBe(before);
    const cards = hand(s, 0).length;
    s = playTo(s, "main", 0);
    expect(triggered(s, "Four Knocks")).toBe(before + 1);
    // the draw step's card and Four Knocks's
    expect(hand(s, 0).length).toBe(cards + 2);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 505.1a, 505.4: Ninja Pizza makes a Food at the beginning of its controller's second main phase, not the first", () => {
    let s = board([G(), R(), R(), R({ battlefield: ["Ninja Pizza"] })]);
    s = playTo(s, "main", 3);
    const food = (x: GameState) =>
      x.table.players[3]?.zones.battlefield.filter((c) => c.face.name === "Food").length;
    expect(food(s)).toBe(0);
    expect(triggered(s, "Ninja Pizza")).toBe(0);
    s = playTo(s, "end", 3);
    expect(triggered(s, "Ninja Pizza")).toBe(1);
    expect(food(s)).toBe(1);
  });

  it("CR 505.4: Magus of the Vineyard triggers in each player's first main phase; Belbe in each postcombat main phase", () => {
    let s = board([
      G({ battlefield: ["Magus of the Vineyard", "Belbe, Corrupted Observer"] }),
      R(),
      R(),
      R(),
    ]);
    const magus = triggered(s, "Magus of the Vineyard");
    const belbe = triggered(s, "Belbe, Corrupted Observer");
    s = playTo(s, "main", 1);
    expect(triggered(s, "Magus of the Vineyard")).toBe(magus + 1);
    s = playTo(s, "main", 2);
    // seat 1's postcombat main phase (Belbe: "each"), then seat 2's first main phase
    expect(triggered(s, "Belbe, Corrupted Observer")).toBeGreaterThanOrEqual(belbe + 1);
    expect(triggered(s, "Magus of the Vineyard")).toBe(magus + 2);
    expect(reminders(s)).toEqual([]);
  });
});
