/**
 * Test support (not used by the app): sets up a game in a known spot, so a test or a screenshot run reaches one
 * effect decision (scry, a library search, "you may", modes) without playing for it. Zones are edited
 * directly, as the engine's own scenario tests do; every step after that is a legal move through
 * `engine.submit` with the effect runtime the table plays with.
 */
import { engine } from "@edh-lab/core";

type State = engine.GameState;
type Zone = "library" | "hand" | "battlefield" | "graveyard" | "exile" | "command";
interface Obj {
  id: number;
  face: { name: string };
}
type Mutable = { zones: Record<Zone, Obj[]> };

const runtime = engine.effectsRuntime;

export function submit(state: State, seat: number, intent: Record<string, unknown>): State {
  const r = engine.submit(state, intent, seat, { runtime });
  if (!r.ok) throw new Error(`refused: ${r.error.code}: ${r.error.message}`);
  return r.state;
}

const editable = (state: State): Mutable[] =>
  state.table.players.map((p) => ({
    ...p,
    zones: Object.fromEntries(Object.entries(p.zones).map(([k, v]) => [k, [...v]])),
  })) as unknown as Mutable[];

const ZONES: Zone[] = ["library", "hand", "graveyard", "exile", "command", "battlefield"];

function take(p: Mutable, name: string, not: Zone | null, only?: Zone): Obj {
  for (const z of only ? [only] : ZONES) {
    if (z === not) continue;
    const i = p.zones[z].findIndex((c) => c.face.name === name);
    if (i >= 0) return p.zones[z].splice(i, 1)[0] as Obj;
  }
  throw new Error(`${name} not found`);
}

/** Moves the named cards of a seat into a zone (battlefield: not summoning sick). */
export function rig(state: State, seat: number, zone: Zone, names: string[]): State {
  const players = editable(state);
  const p = players[seat] as Mutable;
  let permanents = { ...state.permanents };
  for (const name of names) {
    const found = take(p, name, zone);
    p.zones[zone].push(found);
    if (zone === "battlefield")
      permanents = {
        ...permanents,
        [String(found.id)]: { controller: seat, since: -1, face: 0, damage: 0, deathtouched: false },
      };
  }
  return { ...state, table: { ...state.table, players: players as never }, permanents };
}

/** Puts the named cards on top of a seat's library, the first one on top. */
export function stackTop(state: State, seat: number, names: string[]): State {
  const players = editable(state);
  const p = players[seat] as Mutable;
  const found = names.map((n) => take(p, n, null, "library"));
  p.zones.library.unshift(...found);
  return { ...state, table: { ...state.table, players: players as never } };
}

export function idOf(state: State, seat: number, zone: Zone, name: string): number {
  const zones = state.table.players[seat]?.zones as unknown as Mutable["zones"] | undefined;
  const c = zones?.[zone].find((x) => x.face.name === name);
  if (!c) throw new Error(`${name} not in seat ${seat} ${zone}`);
  return c.id;
}

/** Everyone passes priority until `until` holds, a decision opens or the cap is reached. */
export function passUntil(state: State, until: (s: State) => boolean, cap = 300): State {
  let s = state;
  for (let i = 0; i < cap && !until(s); i++) {
    const t = s.turn;
    if (!t || t.priority === null || s.decisions.length > 0) break;
    s = submit(s, Number(t.priority.slice(1)), { type: "passPriority" });
  }
  return s;
}

/** To seat 0's main phase with priority and an empty stack (or the first decision on the way). */
export const toMain = (state: State): State =>
  passUntil(
    submit(state, 0, { type: "setAutoPass", on: true }),
    (s) =>
      s.turn?.turn.step === "main" &&
      s.turn.turn.active === "p0" &&
      s.turn.priority === "p0" &&
      s.turn.stack.length === 0,
  );

/**
 * Everyone passes until the stack is empty or a decision of seat 0 is open. Another seat's manual window (its
 * commander's "check whether this triggers") is closed with done.
 */
export function resolveStack(state: State): State {
  let s = state;
  for (let i = 0; i < 50; i++) {
    s = passUntil(s, (x) => (x.turn?.stack.length ?? 0) === 0 && x.turn?.awaiting === null);
    const other = s.decisions.find((d) => d.seat !== 0 && d.kind === "manual");
    if (!other || s.decisions.some((d) => d.seat === 0)) return s;
    s = submit(s, other.seat, { type: "answerDecision", decision: other.id, answer: { done: true } });
  }
  return s;
}

/** Everyone keeps their seven (or the bottom count asked for after mulligans). */
export function keepAll(state: State): State {
  let s = state;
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

export interface Spot {
  hand: string[];
  battlefield: string[];
  /** Top of the library, first = top. */
  top?: string[];
  /** The spell seat 0 casts from its hand. */
  cast?: string;
  /** Answers given on the way: the decision's `effect` prompt type → its answer. */
  answers?: Record<string, engine.EffectAnswer>;
}

/** Seat 0 in its main phase with the cards in place; casts `cast` and resolves it up to the first decision. */
export function atDecision(base: State, spot: Spot): State {
  let s = rig(base, 0, "hand", spot.hand);
  s = rig(s, 0, "battlefield", spot.battlefield);
  if (spot.top) s = stackTop(s, 0, spot.top);
  s = toMain(s);
  if (spot.cast) s = resolveStack(submit(s, 0, { type: "castSpell", card: idOf(s, 0, "hand", spot.cast) }));
  return s;
}

/** Changes a card's rules text in the game's own card data (a test card for a screen the fixtures have none for). */
export function setText(state: State, name: string, from: string, to: string): State {
  const entry = Object.entries(state.cards).find(([, c]) => c.name === name);
  if (!entry) throw new Error(`${name} has no card data`);
  const [oid, card] = entry;
  if (!card.text.includes(from)) throw new Error(`${name}: no "${from}" in its text`);
  return { ...state, cards: { ...state.cards, [oid]: { ...card, text: card.text.replace(from, to) } } };
}

/** The first open decision of a seat, as that seat's view shows it. */
export function openDecision(state: State, seat: number): engine.Decision | undefined {
  return engine.viewForSeat(state, seat, runtime).legal?.decisions.find((d) => d.kind !== "manual");
}

/** Answers a decision with the engine's `{ effect }` answer. */
export function answer(state: State, d: engine.Decision, answerBody: engine.DecisionAnswer): State {
  return submit(state, d.seat, { type: "answerDecision", decision: d.id, answer: answerBody });
}
