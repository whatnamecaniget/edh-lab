/**
 * Test helpers for the rules engine: real Commander decks from the data branch (fixtures/decks.json), quick
 * game set-up, and test-only rigging of zones (scripted scenarios need known hands and boards).
 */
import { expect } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import type { GameSeatInput, GameState, Intent, SubmitResult } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import type { TableCard, TablePlayer, Zones } from "../../src/table/types.ts";
import raw from "./fixtures/decks.json" with { type: "json" };

export const CARDS = raw.cards as unknown as CompactCard[];
const BY_NAME = new Map(CARDS.map((c) => [c.name, c]));

export function card(name: string): CompactCard {
  const c = BY_NAME.get(name);
  if (!c) throw new Error(`not in fixtures: ${name}`);
  return c;
}

export const DECKS = raw.decks;

/** One of the four real decks (0 Sigarda, 1 Niv-Mizzet, 2 Meren, 3 Edgar Markov). */
export function seat(deck: number, name = `P${deck}`): GameSeatInput {
  const d = DECKS[deck];
  if (!d) throw new Error("no deck");
  return { name, commanders: [{ card: card(d.commander) }], cards: d.cards.map((n) => ({ card: card(n) })) };
}

/** A custom deck: commander + named cards + basics up to 99 (validation skipped by the caller). */
export function customSeat(commander: string, cards: string[], basic: string, name: string): GameSeatInput {
  const list = [...cards];
  while (list.length < 99) list.push(basic);
  return { name, commanders: [{ card: card(commander) }], cards: list.map((n) => ({ card: card(n) })) };
}

export function must(r: SubmitResult): GameState {
  if (!r.ok) throw new Error(`refused: ${r.error.code}: ${r.error.message}`);
  return r.state;
}

export function act(state: GameState, seat: number, intent: Intent | Record<string, unknown>): GameState {
  return must(engine.submit(state, intent, seat));
}

export function create(seats: GameSeatInput[], opts: Partial<engine.CreateGameOptions> = {}): GameState {
  const r = engine.createGame(seats, { seed: 7, startingSeat: 0, ...opts });
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r.state;
}

/** Everyone keeps their seven (or the bottom count asked for after mulligans). */
export function keepAll(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 40 && s.phase === "setup"; i++) {
    const actor = s.setup ? engine.pendingActors(s)[0] : undefined;
    if (actor === undefined) break;
    const legal = engine.legalIntents(s, actor);
    if (legal.setup?.pregame.length) {
      s = act(s, actor, { type: "pregameAction", play: [] });
      continue;
    }
    const hand = s.table.players[actor]?.zones.hand ?? [];
    s = act(s, actor, { type: "keepHand", bottom: hand.slice(0, legal.setup?.bottom ?? 0).map((c) => c.id) });
  }
  return s;
}

type ZoneName = keyof Zones;

/**
 * Test-only: moves the named cards of `seat` (from any of their zones) into `zone`; battlefield cards are
 * not summoning sick. Not a legal game action: it edits the state directly to set up a scenario.
 */
export function rig(state: GameState, seatNo: number, zone: ZoneName, names: string[]): GameState {
  const players = state.table.players.map((p) => ({
    ...p,
    zones: Object.fromEntries(Object.entries(p.zones).map(([k, v]) => [k, [...v]])) as unknown as Record<
      ZoneName,
      TableCard[]
    >,
  }));
  const p = players[seatNo] as TablePlayer & { zones: Record<ZoneName, TableCard[]> };
  let permanents = { ...state.permanents };
  for (const name of names) {
    let found: TableCard | undefined;
    for (const z of ["library", "hand", "graveyard", "exile", "command", "battlefield"] as ZoneName[]) {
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
  return { ...state, table: { ...state.table, players }, permanents };
}

export function ids(state: GameState, seatNo: number, zone: ZoneName, name: string): number[] {
  return (state.table.players[seatNo]?.zones[zone] ?? [])
    .filter((c) => c.face.name === name)
    .map((c) => c.id);
}

export function id(state: GameState, seatNo: number, zone: ZoneName, name: string): number {
  const x = ids(state, seatNo, zone, name)[0];
  if (x === undefined) throw new Error(`${name} not in seat ${seatNo} ${zone}`);
  return x;
}

/** Passes priority until `until` holds (or the cap); fails on a refusal. */
export function passUntil(state: GameState, until: (s: GameState) => boolean, cap = 200): GameState {
  let s = state;
  for (let i = 0; i < cap && !until(s); i++) {
    const t = s.turn;
    if (!t || t.priority === null) break;
    s = act(s, Number(t.priority.slice(1)), { type: "passPriority" });
  }
  return s;
}

export const step = (s: GameState): string =>
  `${s.turn?.turn.number}:${s.turn?.turn.step}:${s.turn?.priority}`;

export function expectJson(state: GameState): void {
  expect(JSON.parse(JSON.stringify(state))).toEqual(state);
}
