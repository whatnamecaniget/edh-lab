import { REPLAY_SCHEMA_VERSION, type Replay, type ReplayEndReason, type ReplayFrame } from "@edh-lab/core";
import type { GameEvent } from "../parse/types.ts";
import { type Board, bindUnique, emptyBoard, findId, place, see, snapshot, take } from "./board.ts";

/**
 * Verbose Forge 2.0.16 log events (`parseGameLog`) → `Replay`. Best effort: Forge prints what happened, never the
 * board, so the board is rebuilt from the lines that imply a change. What is and is not reconstructed:
 *
 * - Life: exact. Every seat starts at `startingLife` (40, CR 903.7); each `Life: <seat> a > b` line sets it to b.
 * - Battlefield (names per seat, entry order): lands from `Land: … played X (id)` (log); permanent spells when a
 *   `Resolve Stack: X` / `X - Creature P / T` / `X (id) - Attach to …` (Aura) line follows `… cast X`
 *   (estimated: enters under the caster, no id until one is printed); permanents first seen by id as attackers,
 *   blockers (log seat), mana sources (seat of the next cast/activation) or tokens named by an "enters" trigger
 *   (`[Zone Changer: X Token (id)]`, under the trigger's activator or the active player); all estimated.
 * - Removed on `X (id) was put into <zone> from Battlefield`, on `Shuffle X (id) into its owner's library` and on
 *   `… to its owner's hand. (Targeting: X (id))`, by id, else by name (estimated); a commander when its owner
 *   casts it again (CR 601.2a: a cast card is on the stack, so a stale copy left by an unlogged move goes); all of
 *   a seat's permanents when its life drops to 0 or it has taken 21 combat damage from one commander (CR 800.4a,
 *   CR 903.10a; estimated), and in the final frame those of every player but the winner (CR 800.4a; covers
 *   poison, concession and other unlogged losses).
 * - Graveyard counts: dead non-token permanents, resolved instants/sorceries and countered spells (to the caster),
 *   discards, surveil-to-graveyard. Exile counts: only non-token permanents exiled from the battlefield (exile
 *   from hand, library, graveyard or the stack is not counted). A commander leaving the battlefield is assumed to
 *   go to the command zone (counted nowhere).
 * - Not reconstructed: counters, attachments, tapped state, power/toughness, token types and token creation
 *   (tokens appear only once seen by id), cards entering by search/reanimation/flicker until seen by id, other
 *   bounces and library moves, mills other than surveil, control changes, copies. Life never moves except on
 *   logged lines (a player beaten by commander damage keeps the last logged total).
 *
 * Converter assumptions to verify at Gate P4 (all from the 2.0.16 fixtures, real logs, see docs/forge-notes.md):
 * permanent spells resolve as `Name` or `Name - Creature P / T` with no object id, Auras as
 * `Name (id) - Attach to …`, instants/sorceries as `Name (id) - <effect>`; mana lines come before the cast or
 * activation they pay for; a spell cast on one turn resolves on that turn; a commander that dies, is exiled,
 * bounced or shuffled goes to the command zone; object ids are stable per card across zones within a game (Forge
 * prints Krenko as (201) at each of its deaths), so an id names a card, not one stay on the battlefield.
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
  /** Per seat: combat damage taken from each commander (by object id, by name when no id is logged), CR 903.10a. */
  commanderDamage: Map<string, number>[];
}

const firstLine = (text: string): string => text.split("\n", 1)[0] ?? "";
const isToken = (name: string): boolean => name.endsWith(" Token");
const isCommander = (s: State, seat: number, name: string): boolean =>
  s.commanders[seat]?.includes(name) ?? false;
const isAnyCommander = (s: State, name: string): boolean => s.commanders.some((c) => c.includes(name));

/** Removes every permanent of `seat` (it left the game, CR 800.4a); true when there were any. */
function clearSeat(board: Board, seat: number): boolean {
  const perms = board.battlefield[seat];
  if (!perms || perms.length === 0) return false;
  perms.length = 0;
  return true;
}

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
  let stale = false;
  if ((e.kind === "cast" || e.kind === "commanderCast") && e.card) {
    s.stack.push({ seat: e.seat, name: e.card });
    if (e.kind === "commanderCast") {
      s.board.commanderCasts[e.seat] = (s.board.commanderCasts[e.seat] ?? 0) + 1;
      // CR 601.2a: the commander being cast is on the stack, so a copy of it still on the battlefield was left
      // there by an unlogged move (bounce, shuffle) and goes.
      const perms = s.board.battlefield[e.seat] ?? [];
      const kept = perms.filter((p) => p.name !== e.card);
      stale = kept.length !== perms.length;
      s.board.battlefield[e.seat] = kept;
    }
  }
  return paid || stale;
};

const SURVEIL = / surveiled (\d+) card\(s\) to the graveyard$/;
const COUNTER = /\bCounter (.+?) \(\d+\)/;
const SHUFFLED = /\bShuffle (.+?) \((\d+)\) into its owner's library/g;
/**
 * `to its owner's hand. (Targeting: A (12), B (13))`, or the plural `to their owners' hands. (Targeting: …)`:
 * one or more `Name (id)` targets, comma separated.
 */
const BOUNCED = /to (?:its owner's hand|their owners' hands)\. \(Targeting: (.+?\(\d+\)(?:, .+?\(\d+\))*)\)/g;
/** One `Name (id)` target of a list (names may hold commas: the id's parentheses end each target). */
const TARGET = /(.+?) \((\d+)\)(?:, |$)/g;
const ENTERED_TOKEN = /\[Zone Changer: (.+? Token) \((\d+)\)\]/;

/** Permanents a resolving spell shuffles into a library or returns to a hand (Forge prints no zone change). */
function moveOff(s: State, e: GameEvent, body: string): boolean {
  let changed = false;
  const targets = [
    ...[...body.matchAll(SHUFFLED)].map((m) => [m[1], m[2]] as const),
    ...[...body.matchAll(BOUNCED)].flatMap((m) =>
      [...(m[1] ?? "").matchAll(TARGET)].map((t) => [t[1], t[2]] as const),
    ),
  ];
  for (const [name, id] of targets) {
    if (name && id && take(s.board, name, Number(id), e.seat)) changed = true;
  }
  return changed;
}

/** A token named by an "enters" trigger is on the battlefield, guessed under the trigger's seat. */
function enteredToken(s: State, e: GameEvent, body: string): boolean {
  const m = ENTERED_TOKEN.exec(body);
  if (!m?.[1] || !m[2] || !/\benters?\b/.test(body)) return false;
  return see(s.board, e.seat, m[1], Number(m[2]));
}

const resolveStep: Step = (s, e, line) => {
  const body = line.replace(/^Resolve Stack: /, "");
  const surveil = SURVEIL.exec(body);
  if (surveil?.[1]) {
    s.board.graveyard[e.seat] = (s.board.graveyard[e.seat] ?? 0) + Number(surveil[1]);
    return false;
  }
  const moved = moveOff(s, e, body);
  let inferred = enteredToken(s, e, body) || moved;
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
  // CR 608.3b: a resolving Aura spell enters the battlefield attached to its target (CR 303.4a), not the graveyard.
  const aura = spell && /^ +Attach to /.test(body.slice(`${card} (${e.id}) -`.length));
  if (permanent) place(s.board, pending.seat, card);
  else if (aura) place(s.board, pending.seat, card, e.id);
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

/** `deals N combat damage to` (`non-combat damage` does not match: a digit must precede ` combat`). */
const COMBAT_DAMAGE = / deals (\d+) combat damage to /;

/**
 * A damage source printed with its id is a permanent (or a resolving spell): learn its id if unambiguous. Combat
 * damage from a commander to a player is tallied per commander; at 21 that player loses (CR 903.10a).
 */
const damageStep: Step = (s, e, line) => {
  if (e.kind !== "damage" || !e.card) return false;
  if (e.id !== undefined) bindUnique(s.board, e.card, e.id);
  const amount = COMBAT_DAMAGE.exec(line)?.[1];
  const target = e.target;
  const tally = target === undefined ? undefined : s.commanderDamage[target];
  if (!amount || target === undefined || !tally || !isAnyCommander(s, e.card)) return false;
  // By object id when the line prints one (a card keeps its id across zones), else by name.
  const key = e.id !== undefined ? `#${e.id}` : e.card;
  const total = (tally.get(key) ?? 0) + Number(amount);
  tally.set(key, total);
  return total >= 21 && clearSeat(s.board, target);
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
  return after <= 0 && before > 0 && clearSeat(s.board, e.seat);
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
    commanderDamage: meta.seats.map(() => new Map<string, number>()),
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
  // CR 800.4a: every loser has left the game with their permanents, however they lost (poison, concession and
  // commander damage by a non-combat route print no line of their own).
  let cleared = false;
  if (winner !== null) {
    for (let seat = 0; seat < n; seat++) if (seat !== winner) cleared = clearSeat(s.board, seat) || cleared;
  }
  frames.push({
    i: frames.length,
    turn,
    seat: winner ?? last.seat,
    ...(last.phase !== undefined ? { phase: last.phase } : {}),
    text: endText(meta.seats, meta.result),
    ...snapshot(s.board),
    boardConfidence: cleared ? "estimated" : "log",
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
