/**
 * Helpers for the effect-runtime tests (T-172): real cards copied from the data branch
 * (fixtures/cards.json), 2-4 player games with the runtime, scripted boards.
 */
import { expect } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import type { Decision, GameSeatInput, GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import raw from "./fixtures/cards.json" with { type: "json" };

export const runtime = engine.effectsRuntime;
export const CARDS = (raw as unknown as { cards: CompactCard[] }).cards;
const BY_NAME = new Map(CARDS.map((c) => [c.name, c]));

export function card(name: string): CompactCard {
  const c = BY_NAME.get(name);
  if (!c) throw new Error(`not in fixtures: ${name}`);
  return c;
}

/** A seat: commander + the named cards + a basic land type up to 99 (deck validation is skipped). */
export function seat(name: string, commander: string, cards: string[], basic = "Forest"): GameSeatInput {
  const list = [...cards];
  while (list.length < 99) list.push(basic);
  return { name, commanders: [{ card: card(commander) }], cards: list.map((n) => ({ card: card(n) })) };
}

export function submit(state: GameState, seatNo: number, intent: unknown): GameState {
  const r = engine.submit(state, intent, seatNo, { runtime });
  if (!r.ok) throw new Error(`refused: ${r.error.code}: ${r.error.message}`);
  return r.state;
}

export function refused(state: GameState, seatNo: number, intent: unknown): string {
  const r = engine.submit(state, intent, seatNo, { runtime });
  if (r.ok) throw new Error("expected a refusal");
  return r.error.code;
}

/** Creates a game and keeps every opening hand. */
export function game(seats: GameSeatInput[], seed = 11, startingSeat = 0): GameState {
  const r = engine.createGame(seats, { seed, startingSeat, skipDeckValidation: true });
  if (!r.ok) throw new Error(r.errors.join("; "));
  let s = r.state;
  for (let i = 0; i < 40 && s.phase === "setup"; i++) {
    const actor = engine.pendingActors(s)[0];
    if (actor === undefined) break;
    const legal = engine.legalIntents(s, actor, runtime);
    if (legal.setup?.pregame.length) {
      s = submit(s, actor, { type: "pregameAction", play: [] });
      continue;
    }
    const hand = s.table.players[actor]?.zones.hand ?? [];
    s = submit(s, actor, {
      type: "keepHand",
      bottom: hand.slice(0, legal.setup?.bottom ?? 0).map((c) => c.id),
    });
  }
  return s;
}

type Zone = "library" | "hand" | "battlefield" | "graveyard" | "exile" | "command";

/** Test-only: moves named cards of a seat into a zone (battlefield: not summoning sick), as in the engine tests. */
export function rig(state: GameState, seatNo: number, zone: Zone, names: string[]): GameState {
  const players = state.table.players.map((p) => ({
    ...p,
    zones: Object.fromEntries(Object.entries(p.zones).map(([k, v]) => [k, [...v]])),
  })) as unknown as { zones: Record<Zone, { id: number; face: { name: string } }[]> }[];
  const p = players[seatNo] as { zones: Record<Zone, { id: number; face: { name: string } }[]> };
  let permanents = { ...state.permanents };
  for (const name of names) {
    let found: { id: number; face: { name: string } } | undefined;
    for (const z of ["library", "hand", "graveyard", "exile", "command", "battlefield"] as Zone[]) {
      if (z === zone) continue;
      const i = p.zones[z].findIndex((c) => c.face.name === name);
      if (i >= 0) {
        found = p.zones[z].splice(i, 1)[0];
        break;
      }
    }
    if (!found) throw new Error(`${name} not found for seat ${seatNo}`);
    p.zones[zone].push(found);
    if (zone === "battlefield")
      permanents = {
        ...permanents,
        [String(found.id)]: { controller: seatNo, since: -1, face: 0, damage: 0, deathtouched: false },
      };
  }
  return { ...state, table: { ...state.table, players: players as never }, permanents };
}

export function ids(state: GameState, seatNo: number, zone: Zone, name: string): number[] {
  return (state.table.players[seatNo]?.zones[zone] ?? [])
    .filter((c) => c.face.name === name)
    .map((c) => c.id);
}

export function id(state: GameState, seatNo: number, zone: Zone, name: string): number {
  const x = ids(state, seatNo, zone, name)[0];
  if (x === undefined) throw new Error(`${name} not in seat ${seatNo} ${zone}`);
  return x;
}

export const life = (s: GameState, seatNo: number): number => s.table.players[seatNo]?.life ?? 0;

/** Passes priority (and answers nothing else) until `until` holds. */
export function passUntil(state: GameState, until: (s: GameState) => boolean, cap = 200): GameState {
  let s = state;
  for (let i = 0; i < cap && !until(s); i++) {
    const t = s.turn;
    if (!t || t.priority === null || s.decisions.length > 0) break;
    s = submit(s, Number(t.priority.slice(1)), { type: "passPriority" });
  }
  return s;
}

/** To seat 0's first main phase with priority. */
export function toMain(state: GameState): GameState {
  // A no-op intent first: every submit recomputes continuous effects for the rigged board.
  return passUntil(
    submit(state, 0, { type: "setAutoPass", on: true }),
    (s) => s.turn?.turn.step === "main" && s.turn.priority === "p0" && s.turn.stack.length === 0,
  );
}

/** To `seatNo`'s next main phase with priority and an empty stack (T-195: games where seat 0 isn't the one acting). */
export function toMainOf(state: GameState, seatNo: number): GameState {
  const p = `p${seatNo}`;
  return passUntil(
    submit(state, seatNo, { type: "setAutoPass", on: true }),
    (s) =>
      s.turn?.turn.active === p &&
      s.turn.turn.step === "main" &&
      s.turn.priority === p &&
      s.turn.stack.length === 0,
  );
}

/** Everyone passes until the stack is empty or a decision is open. */
export function resolveStack(state: GameState): GameState {
  return passUntil(state, (s) => (s.turn?.stack.length ?? 0) === 0 && s.turn?.awaiting === null);
}

export function decision(state: GameState, kind?: Decision["kind"]): Decision {
  const d = state.decisions.find((x) => kind === undefined || x.kind === kind);
  if (!d)
    throw new Error(`no ${kind ?? ""} decision; open: ${JSON.stringify(state.decisions.map((x) => x.kind))}`);
  return d;
}

export function answer(state: GameState, d: Decision, effect: Record<string, unknown>): GameState {
  return submit(state, d.seat, { type: "answerDecision", decision: d.id, answer: { effect } });
}

export function noManual(state: GameState): void {
  expect(state.decisions.filter((d) => d.kind === "manual")).toEqual([]);
}

export function expectJson(state: GameState): void {
  expect(JSON.parse(JSON.stringify(state))).toEqual(state);
}
