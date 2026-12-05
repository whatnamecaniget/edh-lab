import { REPLAY_SCHEMA_VERSION, type Replay, type ReplayEndReason, type ReplayFrame } from "@edh-lab/core";
import type { GameEvent } from "../parse/types.ts";
import { type Board, bindUnique, emptyBoard, findId, place, see, snapshot, take } from "./board.ts";

/**
 * Verbose Forge 2.0.16 log events (`parseGameLog`) → `Replay`. Best effort: Forge prints what happened, never the
 * board, so the board is rebuilt from the lines that imply a change. What is and is not reconstructed:
 *
 * - Life: exact. Every seat starts at `startingLife` (40, CR 903.7); each `Life: <seat> a > b` line sets it to b.
 * - Battlefield (names per seat, entry order): lands from `Land: … played X (id)` (log); permanent spells when a
 *   `Resolve Stack: X` / `X - Creature P / T` line follows `… cast X` (estimated: enters under the caster, no id
 *   until one is printed); permanents first seen by id as attackers, blockers (log seat) or mana sources (seat of
 *   the next cast/activation; estimated). Removed on `X (id) was put into <zone> from Battlefield` by id, else by
 *   name (estimated), and all at once when a seat's life drops to 0 (CR 800.4a; estimated).
 * - Graveyard counts: dead non-token permanents, resolved instants/sorceries and countered spells (to the caster),
 *   discards, surveil-to-graveyard. Exile counts: non-token permanents exiled from the battlefield. A commander
 *   leaving the battlefield is assumed to go to the command zone (counted nowhere).
 * - Not reconstructed: counters, attachments, tapped state, power/toughness, token types and token creation
 *   (tokens appear only once seen by id), cards entering by search/reanimation/flicker until seen by id, bounce
 *   to hand/library (no log line), mills other than surveil, the board of a player beaten by commander damage or
 *   poison (no log line), control changes, copies.
 *
 * Converter assumptions to verify at Gate P4 (all from the 2.0.16 fixtures, real logs, see docs/forge-notes.md):
 * permanent spells resolve as `Name` or `Name - Creature P / T` with no object id, instants/sorceries as
 * `Name (id) - <effect>`; mana lines come before the cast or activation they pay for; a spell cast on one turn
 * resolves on that turn; a commander that dies or is exiled goes to the command zone; ids are unique per game.
 *
 * Frames: one per log entry, in log order; `Phase:` lines are folded into the frames' `phase` instead of being
 * frames of their own; any line the converter does not understand is a frame that leaves the board unchanged.
 * A final frame states the result (`winner`, `endReason`).
 */

export interface ReplayResult {
  winner: number | null;
  endReason: ReplayEndReason;
  /** Seat that took turn 1, if known from elsewhere (the log's `Turn: Turn 1` line wins). */
  firstSeat?: number;
}

export interface ReplayMeta {
  /** Deck names in seat order. */
  seats: string[];
  /** Commander names per seat (also used to tell commanders' zone changes apart). */
  commanders: string[][];
  gameId?: string;
  /** The parsed game result (`parseSimOutput`); without it the replay ends with `unknown`. */
  result?: ReplayResult;
  /** Starting life (default 40, CR 903.7). */
  startingLife?: number;
}

interface Pending {
  seat: number;
  name: string;
}

interface State {
  board: Board;
  commanders: string[][];
  /** Spells cast and not yet resolved or countered, oldest first. */
  stack: Pending[];
  /** Mana sources seen by id but not yet placed: they belong to whoever casts or activates next. */
  mana: { name: string; id: number }[];
}

const firstLine = (text: string): string => text.split("\n", 1)[0] ?? "";
const isToken = (name: string): boolean => name.endsWith(" Token");
const isCommander = (s: State, seat: number, name: string): boolean =>
  s.commanders[seat]?.includes(name) ?? false;

/** `Name (123)` → name and id; a name without an id gives the name alone. */
function named(s: string): { name: string; id?: number } {
  const m = / \((\d+)\)$/.exec(s);
  return m?.[1] ? { name: s.slice(0, m.index), id: Number(m[1]) } : { name: s };
}

/** Removes and returns the most recent pending spell with this name. */
function popSpell(s: State, name: string): Pending | null {
  for (let i = s.stack.length - 1; i >= 0; i--) {
    if (s.stack[i]?.name === name) return s.stack.splice(i, 1)[0] ?? null;
  }
  return null;
}

/** Gives the buffered mana sources to `seat`; true when that changed the board. */
function payMana(s: State, seat: number): boolean {
  let changed = false;
  for (const m of s.mana) changed = see(s.board, seat, m.name, m.id) || changed;
  s.mana = [];
  return changed;
}

/** A spell that left the stack for its caster's graveyard (a commander goes to the command zone instead). */
function toGraveyard(s: State, spell: Pending): void {
  if (isCommander(s, spell.seat, spell.name)) return;
  s.board.graveyard[spell.seat] = (s.board.graveyard[spell.seat] ?? 0) + 1;
}

/** Each step returns true when it inferred (rather than read) a board change. */
type Step = (s: State, e: GameEvent, line: string) => boolean;

const turnStep: Step = (s) => {
  s.stack = [];
  s.mana = [];
  return false;
};

const landStep: Step = (s, e) => {
  if (!e.card) return false;
  if (e.id === undefined) place(s.board, e.seat, e.card);
  else see(s.board, e.seat, e.card, e.id);
  return false;
};

const castStep: Step = (s, e, line) => {
  const paid = / (?:cast|activated) /.test(line) ? payMana(s, e.seat) : false;
  if ((e.kind === "cast" || e.kind === "commanderCast") && e.card) {
    s.stack.push({ seat: e.seat, name: e.card });
    if (e.kind === "commanderCast")
      s.board.commanderCasts[e.seat] = (s.board.commanderCasts[e.seat] ?? 0) + 1;
  }
  return paid;
};

const SURVEIL = / surveiled (\d+) card\(s\) to the graveyard$/;
const COUNTER = /\bCounter (.+?) \(\d+\)/;

const resolveStep: Step = (s, e, line) => {
  const body = line.replace(/^Resolve Stack: /, "");
  const surveil = SURVEIL.exec(body);
  if (surveil?.[1]) {
    s.board.graveyard[e.seat] = (s.board.graveyard[e.seat] ?? 0) + Number(surveil[1]);
    return false;
  }
  let inferred = false;
  const countered = COUNTER.exec(body);
  const victim = countered?.[1] ? popSpell(s, countered[1]) : null;
  if (victim) {
    toGraveyard(s, victim);
    inferred = true;
  }
  const card = e.card;
  if (!card) return inferred;
  if (e.id !== undefined) bindUnique(s.board, card, e.id);
  const permanent = body === card || body.startsWith(`${card} - Creature `);
  const spell = e.id !== undefined && body.startsWith(`${card} (${e.id}) - `);
  if (!permanent && !spell) return inferred;
  const pending = popSpell(s, card);
  if (!pending) return inferred;
  if (permanent) place(s.board, pending.seat, card);
  else toGraveyard(s, pending);
  return true;
};

const ZONE = /^Zone Change: (.+?) was put into (\w+) from Battlefield\.?$/;

const zoneStep: Step = (s, e, line) => {
  const m = ZONE.exec(line);
  if (!m?.[1] || !m[2]) return false;
  const { name, id } = named(m[1]);
  const gone = take(s.board, name, id, e.seat);
  if (!gone) return true;
  if (!isToken(name) && !isCommander(s, gone.seat, name)) {
    if (m[2] === "Graveyard") s.board.graveyard[gone.seat] = (s.board.graveyard[gone.seat] ?? 0) + 1;
    if (m[2] === "Exile") s.board.exile[gone.seat] = (s.board.exile[gone.seat] ?? 0) + 1;
  }
  return !gone.exact;
};

/** A damage source printed with its id is a permanent (or a resolving spell): learn its id if unambiguous. */
const damageStep: Step = (s, e) => {
  if (e.kind === "damage" && e.card && e.id !== undefined) bindUnique(s.board, e.card, e.id);
  return false;
};

const discardStep: Step = (s, e) => {
  if (e.card) s.board.graveyard[e.seat] = (s.board.graveyard[e.seat] ?? 0) + 1;
  return false;
};

const LIFE = /(-?\d+) > (-?\d+)$/;

const lifeStep: Step = (s, e, line) => {
  const m = LIFE.exec(line);
  if (!m?.[2]) return false;
  const before = s.board.life[e.seat] ?? 0;
  const after = Number(m[2]);
  s.board.life[e.seat] = after;
  const perms = s.board.battlefield[e.seat];
  if (after > 0 || before <= 0 || !perms || perms.length === 0) return false;
  perms.length = 0;
  return true;
};

const ASSIGNED = / assigned (.+) to (?:attack|block) /;
const OBJECT = /(?:^|, | and )(.+?) \((\d+)\)/g;

const combatStep: Step = (s, e, line) => {
  const list = ASSIGNED.exec(line)?.[1];
  if (!list) return false;
  let changed = false;
  for (const m of list.matchAll(OBJECT)) {
    if (m[1] && m[2]) changed = see(s.board, e.seat, m[1], Number(m[2])) || changed;
  }
  return changed;
};

const manaStep: Step = (s, e) => {
  if (e.card && e.id !== undefined && !findId(s.board, e.id) && !s.mana.some((m) => m.id === e.id)) {
    s.mana.push({ name: e.card, id: e.id });
  }
  return false;
};

/** Steps by log entry type (the text before the first `: `); combat continuation lines have none. */
const STEPS: [RegExp, Step][] = [
  [/^Turn: /, turnStep],
  [/^Land: /, landStep],
  [/^Add To Stack: /, castStep],
  [/^Resolve Stack: /, resolveStep],
  [/^Zone Change: /, zoneStep],
  [/^Damage: /, damageStep],
  [/^Discard: /, discardStep],
  [/^Life: /, lifeStep],
  [/^Mana: /, manaStep],
  [/ assigned .+ to (?:attack|block) /, combatStep],
];

/** A `Phase:` line the parser understood: it only moves the phase, so it is folded into later frames. */
const isPhaseLine = (e: GameEvent): boolean =>
  e.text.startsWith("Phase: ") && e.phase !== undefined && e.text.endsWith(e.phase);

function endText(seats: readonly string[], result: ReplayResult | undefined): string {
  if (!result) return "Game over: no result logged (unknown)";
  const who =
    result.winner === null ? "no winner" : `${seats[result.winner] ?? `Seat ${result.winner + 1}`} won`;
  return `Game over: ${who} (${result.endReason})`;
}

/**
 * Builds the replay of one game from its parsed verbose log. Never throws on odd input: lines it does not
 * understand become frames that leave the board unchanged. See the module comment for what is reconstructed.
 */
export function buildReplay(events: readonly GameEvent[], meta: ReplayMeta): Replay {
  const n = meta.seats.length;
  const s: State = {
    board: emptyBoard(n, meta.startingLife ?? 40),
    commanders: meta.commanders,
    stack: [],
    mana: [],
  };
  const frames: ReplayFrame[] = [];
  let turn = 0;
  let firstSeat = meta.result?.firstSeat;
  let last: { seat: number; phase?: string } = { seat: 0 };
  for (const e of events) {
    turn = Math.max(turn, e.turn);
    if (e.turn === 1 && e.text.startsWith("Turn: Turn 1 ")) firstSeat = e.seat;
    last = { seat: e.seat, ...(e.phase !== undefined ? { phase: e.phase } : {}) };
    if (isPhaseLine(e)) continue;
    const line = firstLine(e.text);
    // A seat outside `meta.seats` (mismatched meta) still gets its frame but never touches the board.
    const step = e.seat >= 0 && e.seat < n ? STEPS.find(([re]) => re.test(line))?.[1] : undefined;
    const inferred = step ? step(s, e, line) : false;
    frames.push({
      i: frames.length,
      turn,
      seat: e.seat,
      ...(e.phase !== undefined ? { phase: e.phase } : {}),
      text: e.text,
      ...snapshot(s.board),
      boardConfidence: inferred ? "estimated" : "log",
    });
  }
  const winner = meta.result?.winner ?? null;
  const endReason = meta.result?.endReason ?? "unknown";
  frames.push({
    i: frames.length,
    turn,
    seat: winner ?? last.seat,
    ...(last.phase !== undefined ? { phase: last.phase } : {}),
    text: endText(meta.seats, meta.result),
    ...snapshot(s.board),
    boardConfidence: "log",
    winner,
    endReason,
  });
  return {
    schemaVersion: REPLAY_SCHEMA_VERSION,
    ...(meta.gameId !== undefined ? { gameId: meta.gameId } : {}),
    seats: [...meta.seats],
    commanders: meta.commanders.map((c) => [...c]),
    ...(firstSeat !== undefined ? { firstSeat } : {}),
    turns: turn,
    winner,
    endReason,
    frames,
  };
}
