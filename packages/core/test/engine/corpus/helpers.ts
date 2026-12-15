/**
 * T-180 scenario corpus helpers: boards set up from card names with real card data (fixtures/cards.json, copied
 * from the data branch), intents by card name, short assertions on zones, life, the stack and decisions.
 * Every game runs with the oracle-text effects runtime, as the pod table does.
 */
import { expect } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import type {
  Decision,
  GameSeatInput,
  GameState,
  Intent,
  SubmitResult,
  TargetChoices,
} from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import type { TableCard } from "../../../src/table/types.ts";
import raw from "./fixtures/cards.json" with { type: "json" };

export const runtime = engine.effectsRuntime;
const CARDS = (raw as unknown as { cards: CompactCard[] }).cards;
const BY_NAME = new Map(CARDS.map((c) => [c.name, c]));

export function card(name: string): CompactCard {
  const c = BY_NAME.get(name);
  if (!c) throw new Error(`not in corpus fixtures: ${name}`);
  return c;
}

export type Zone = "library" | "hand" | "battlefield" | "graveyard" | "exile" | "command";

export interface SeatSpec {
  /** One commander, or two partners. */
  readonly commander: string | readonly string[];
  readonly basic?: string;
  readonly hand?: readonly string[];
  readonly battlefield?: readonly string[];
  readonly graveyard?: readonly string[];
  readonly exile?: readonly string[];
  /** Commanders to put onto the battlefield (from the command zone). */
  readonly commanderOnBattlefield?: boolean;
  readonly life?: number;
  /** Auras / Equipment on this seat's battlefield attached to another of its permanents: [attachment, host]. */
  readonly attach?: readonly (readonly [string, string])[];
  /** Auto-pass off: the seat stops at every priority (to watch or answer the stack step by step). */
  readonly autoPass?: boolean;
}

export interface BoardOptions {
  readonly seed?: number;
  readonly ruleMode?: "strict" | "assist" | "off";
}

const NAMES = ["Ann", "Ben", "Cat", "Dan", "Eve", "Fay"];

function deck(spec: SeatSpec, name: string): GameSeatInput {
  const named = [
    ...(spec.hand ?? []),
    ...(spec.battlefield ?? []),
    ...(spec.graveyard ?? []),
    ...(spec.exile ?? []),
  ];
  const list = [...named];
  const basic = spec.basic ?? "Wastes";
  while (list.length < 99) list.push(basic);
  const commanders = typeof spec.commander === "string" ? [spec.commander] : [...spec.commander];
  return {
    name,
    commanders: commanders.map((n) => ({ card: card(n) })),
    cards: list.map((n) => ({ card: card(n) })),
  };
}

type Zones = Record<Zone, TableCard[]>;

/** Test-only: rebuilds one seat's zones (hand exactly the named cards; the rest of the deck in the library). */
function arrange(state: GameState, seatNo: number, spec: SeatSpec): GameState {
  const players = state.table.players.map((p) => ({
    ...p,
    zones: Object.fromEntries(Object.entries(p.zones).map(([k, v]) => [k, [...v]])) as unknown as Zones,
  }));
  const p = players[seatNo];
  if (!p) throw new Error("no seat");
  const z = p.zones;
  // Hand back into the library first: the hand is exactly what the spec names.
  z.library.push(...z.hand.splice(0));
  let permanents = { ...state.permanents };
  const take = (n: string, from: Zone[]): TableCard => {
    for (const zone of from) {
      const i = z[zone].findIndex((c) => c.face.name === n);
      if (i >= 0) return z[zone].splice(i, 1)[0] as TableCard;
    }
    throw new Error(`${n} not found for seat ${seatNo}`);
  };
  const put = (zone: Zone, names: readonly string[] | undefined) => {
    for (const n of names ?? []) {
      let c = take(n, ["library"]);
      // A planeswalker put onto the battlefield by the test starts with its printed loyalty (CR 306.5b).
      const loy = Number(card(n).loy ?? Number.NaN);
      if (zone === "battlefield" && Number.isFinite(loy))
        c = { ...c, counters: { ...c.counters, loyalty: loy } };
      z[zone].push(c);
      if (zone === "battlefield")
        permanents = {
          ...permanents,
          [String(c.id)]: { controller: seatNo, since: -1, face: 0, damage: 0, deathtouched: false },
        };
    }
  };
  put("hand", spec.hand);
  put("battlefield", spec.battlefield);
  put("graveyard", spec.graveyard);
  put("exile", spec.exile);
  if (spec.commanderOnBattlefield) {
    for (const c of z.command.splice(0)) {
      z.battlefield.push(c);
      permanents = {
        ...permanents,
        [String(c.id)]: { controller: seatNo, since: -1, face: 0, damage: 0, deathtouched: false },
      };
    }
  }
  for (const [a, host] of spec.attach ?? []) {
    const ai = z.battlefield.findIndex((c) => c.face.name === a);
    const hc = z.battlefield.find((c) => c.face.name === host);
    const ac = z.battlefield[ai];
    if (!ac || !hc) throw new Error(`attach: ${a} or ${host} not on seat ${seatNo}'s battlefield`);
    z.battlefield[ai] = { ...ac, attachedTo: hc.id };
  }
  if (spec.life !== undefined) (p as { life: number }).life = spec.life;
  return { ...state, table: { ...state.table, players: players as never }, permanents };
}

/**
 * A game with these seats (2-6), every opening hand kept, then each seat's zones arranged from the spec, and
 * play advanced to seat 0's first main phase with priority and an empty stack.
 */
export function board(seats: readonly SeatSpec[], opts: BoardOptions = {}): GameState {
  const r = engine.createGame(
    seats.map((s, i) => deck(s, NAMES[i] ?? `P${i}`)),
    { seed: opts.seed ?? 11, startingSeat: 0, skipDeckValidation: true, ruleMode: opts.ruleMode ?? "strict" },
  );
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
  seats.forEach((spec, i) => {
    s = arrange(s, i, spec);
  });
  if (opts.ruleMode === "off") return s;
  // A no-op intent: every submit recomputes continuous effects and SBAs for the arranged board.
  s = submit(s, 0, { type: "setAutoPass", on: seats[0]?.autoPass ?? true });
  seats.forEach((spec, i) => {
    if (i > 0 && spec.autoPass === false) s = submit(s, i, { type: "setAutoPass", on: false });
  });
  return passUntil(
    s,
    (x) => x.turn?.turn.step === "main" && x.turn.priority === "p0" && x.turn.stack.length === 0,
  );
}

export function tryIntent(state: GameState, seatNo: number, intent: unknown): SubmitResult {
  return engine.submit(state, intent, seatNo, { runtime });
}

export function submit(state: GameState, seatNo: number, intent: unknown): GameState {
  const r = tryIntent(state, seatNo, intent);
  if (!r.ok)
    throw new Error(`refused (${seatNo} ${(intent as Intent).type}): ${r.error.code}: ${r.error.message}`);
  return r.state;
}

/** The refusal of an intent (fails if it was accepted). */
export function refusal(
  state: GameState,
  seatNo: number,
  intent: unknown,
): { code: string; cr?: string; message: string } {
  const r = tryIntent(state, seatNo, intent);
  if (r.ok) throw new Error(`expected a refusal of ${JSON.stringify(intent)}`);
  return r.error;
}

// ------------------------------------------------------------------------------------------------ zones

export const zone = (s: GameState, seatNo: number, z: Zone): string[] =>
  (s.table.players[seatNo]?.zones[z] ?? []).map((c) => c.face.name);
export const bf = (s: GameState, seatNo: number): string[] => zone(s, seatNo, "battlefield");
export const gy = (s: GameState, seatNo: number): string[] => zone(s, seatNo, "graveyard");
export const hand = (s: GameState, seatNo: number): string[] => zone(s, seatNo, "hand");
export const exile = (s: GameState, seatNo: number): string[] => zone(s, seatNo, "exile");
export const cmd = (s: GameState, seatNo: number): string[] => zone(s, seatNo, "command");
export const life = (s: GameState, seatNo: number): number => s.table.players[seatNo]?.life ?? 0;
export const stackNames = (s: GameState): string[] => (s.turn?.stack ?? []).map((o) => o.name);

/** A card's table id by name in a seat's zone (first match; `nth` for duplicates). */
export function id(s: GameState, seatNo: number, z: Zone, name: string, nth = 0): number {
  const x = (s.table.players[seatNo]?.zones[z] ?? []).filter((c) => c.face.name === name)[nth];
  if (!x) throw new Error(`${name} not in seat ${seatNo} ${z} (${zone(s, seatNo, z).join(", ")})`);
  return x.id;
}
export const perm = (s: GameState, seatNo: number, name: string, nth = 0): number =>
  id(s, seatNo, "battlefield", name, nth);
export function tableCard(s: GameState, cardId: number): TableCard | undefined {
  for (const p of s.table.players)
    for (const z of Object.values(p.zones)) {
      const c = (z as TableCard[]).find((x) => x.id === cardId);
      if (c) return c;
    }
  return s.table.stack.find((c) => c.id === cardId);
}
export const counters = (s: GameState, cardId: number): Record<string, number> => ({
  ...(tableCard(s, cardId) as { counters?: Record<string, number> } | undefined)?.counters,
});

// ------------------------------------------------------------------------------------------------ actions

export const priority = (s: GameState): number | null =>
  s.turn?.priority ? Number(s.turn.priority.slice(1)) : null;

export function pass(s: GameState): GameState {
  const p = priority(s);
  const a = s.turn?.awaiting as { kind?: string; player?: string; players?: string[] } | null | undefined;
  const who = a?.player ?? a?.players?.[0];
  // Nobody has priority while a player declares attackers or blockers: declaring none is "passing" there.
  if (
    p === null &&
    s.decisions.length === 0 &&
    who &&
    (a?.kind === "declareAttackers" || a?.kind === "declareBlockers")
  ) {
    const seatNo = Number(who.slice(1));
    return submit(
      s,
      seatNo,
      a.kind === "declareAttackers"
        ? { type: "declareAttackers", attackers: [] }
        : { type: "declareBlockers", blockers: [] },
    );
  }
  if (p === null)
    throw new Error(`nobody has priority; decisions: ${JSON.stringify(s.decisions.map((d) => d.kind))}`);
  return submit(s, p, { type: "passPriority" });
}

/** Passes priority (answering nothing) until `until` holds, a decision opens, or nobody has priority. */
export function passUntil(state: GameState, until: (s: GameState) => boolean, cap = 300): GameState {
  let s = state;
  for (let i = 0; i < cap && !until(s); i++) {
    if (s.decisions.length > 0) break;
    const a = s.turn?.awaiting as { kind?: string } | null | undefined;
    if (priority(s) === null && a?.kind !== "declareAttackers" && a?.kind !== "declareBlockers") break;
    s = pass(s);
  }
  return s;
}

/** Everyone passes until the stack is empty (nothing resolving) or a decision is open. */
export const resolveAll = (s: GameState): GameState =>
  passUntil(
    s,
    (x) =>
      (x.turn?.stack.length ?? 0) === 0 &&
      (x.turn?.awaiting as { kind?: string } | null)?.kind !== "resolving",
  );

/** Passes until the given seat has priority (or a decision opens). */
export const toPriority = (s: GameState, seatNo: number): GameState =>
  passUntil(s, (x) => priority(x) === seatNo);

/** Passes until the step is reached (any seat holding priority there). */
export const toStep = (s: GameState, stepName: string, active?: number): GameState =>
  passUntil(
    s,
    (x) => x.turn?.turn.step === stepName && (active === undefined || x.turn.turn.active === `p${active}`),
  );

export const toAwaiting = (s: GameState, kind: string): GameState =>
  passUntil(s, (x) => (x.turn?.awaiting as { kind?: string } | null)?.kind === kind);

export interface CastOpts {
  readonly from?: "hand" | "command";
  readonly targets?: TargetChoices;
  readonly modes?: readonly number[];
  readonly x?: number;
  readonly kicked?: number;
  readonly alternativeCost?: boolean;
  readonly exile?: readonly number[];
  readonly delve?: readonly number[];
  readonly confirm?: boolean;
}

export function castIntent(s: GameState, seatNo: number, name: string, o: CastOpts = {}): Intent {
  const from = o.from ?? "hand";
  return { type: "castSpell", card: id(s, seatNo, from, name), ...o, from } as Intent;
}

export const cast = (s: GameState, seatNo: number, name: string, o: CastOpts = {}): GameState =>
  submit(s, seatNo, castIntent(s, seatNo, name, o));

export const activate = (
  s: GameState,
  seatNo: number,
  name: string,
  ability: number,
  o: { targets?: TargetChoices; x?: number; mana?: string[] } = {},
): GameState => submit(s, seatNo, { type: "activateAbility", card: perm(s, seatNo, name), ability, ...o });

export function attack(
  s: GameState,
  seatNo: number,
  attackers: readonly [string, number | { planeswalker: number }][],
): GameState {
  const s1 = toAwaiting(s, "declareAttackers");
  const used = new Map<string, number>();
  return submit(s1, seatNo, {
    type: "declareAttackers",
    attackers: attackers.map(([n, t]) => {
      const k = used.get(n) ?? 0;
      used.set(n, k + 1);
      return { card: perm(s1, seatNo, n, k), target: typeof t === "number" ? { player: t } : t };
    }),
  });
}

/** Blocks: [blocker name, attacker seat, attacker name]. */
export function block(s: GameState, seatNo: number, blocks: readonly [string, number, string][]): GameState {
  const s1 = toAwaiting(s, "declareBlockers");
  const used = new Map<string, number>();
  return submit(s1, seatNo, {
    type: "declareBlockers",
    blockers: blocks.map(([b, aSeat, a]) => {
      const k = used.get(b) ?? 0;
      used.set(b, k + 1);
      return { card: perm(s1, seatNo, b, k), attackers: [perm(s1, aSeat, a)] };
    }),
  });
}

// ------------------------------------------------------------------------------------------------ decisions

export function decision(s: GameState, kind?: Decision["kind"]): Decision {
  const d = s.decisions.find((x) => kind === undefined || x.kind === kind);
  if (!d)
    throw new Error(`no ${kind ?? ""} decision; open: ${JSON.stringify(s.decisions.map((x) => x.kind))}`);
  return d;
}

export const answer = (s: GameState, d: Decision, a: unknown): GameState =>
  submit(s, d.seat, { type: "answerDecision", decision: d.id, answer: a });

export const answerEffect = (s: GameState, d: Decision, effect: Record<string, unknown>): GameState =>
  answer(s, d, { effect });

/** Closes a manual window as done. */
export function done(s: GameState): GameState {
  return answer(s, decision(s, "manual"), { done: true });
}

export const manuals = (s: GameState): Decision[] => s.decisions.filter((d) => d.kind === "manual");

export function noManual(s: GameState): void {
  expect(manuals(s).map((d) => (d.kind === "manual" ? d.text : ""))).toEqual([]);
}

/** Orders triggers as offered and gives every trigger target the first candidate (or the given one). */
export function settleTriggers(state: GameState, target?: (d: Decision) => TargetChoices): GameState {
  let s = state;
  for (let i = 0; i < 30; i++) {
    const d = s.decisions[0];
    if (!d) break;
    if (d.kind === "orderTriggers") s = answer(s, d, { order: d.triggers.map((t) => t.id) });
    else if (d.kind === "triggerTargets")
      s = answer(s, d, {
        targets: target
          ? target(d)
          : Object.fromEntries(d.specs.map((sp) => [sp.id, sp.candidates.slice(0, Math.max(1, sp.min))])),
      });
    else break;
  }
  return s;
}

export const logHas = (s: GameState, re: RegExp): boolean => s.log.some((e) => re.test(e.text));
export const logCr = (s: GameState, cr: string): boolean => s.log.some((e) => e.cr === cr);

export function expectJson(state: GameState): void {
  expect(JSON.parse(JSON.stringify(state))).toEqual(state);
}
