import { isHeader, readSeat, type SeatNames, seatNames, seatOf } from "./seats.ts";
import type { GameEvent, GameEventKind, ParseLogOptions } from "./types.ts";

/**
 * Forge 2.0.16 game log (stdout without `-q`) → events. Each log entry is `<Type>: <text>` with Type one of
 * `forge.game.GameLogEntryType`'s captions; an entry can span several lines (blank lines and `•` bullets
 * included), so lines that do not start a new entry belong to the previous one. The log of a game is printed in
 * one block after the game ends, so `Stopping slow match as draw` / `Correcting zone for …` (printed live) come
 * before it; they are kept as `other` events.
 */
const ENTRY_TYPES = [
  "Game Outcome",
  "Match Result",
  "Sideboard",
  "Turn",
  "Mulligan",
  "Ante",
  "Draft",
  "Zone Change",
  "Player Control",
  "Damage",
  "Life",
  "Land",
  "Discard",
  "Combat",
  "Information",
  "Resolve Stack",
  "Add To Stack",
  "Replacement Effect",
  "Mana",
  "Phase",
] as const;

const ENTRY = new RegExp(`^(${ENTRY_TYPES.join("|")}): ?`);
/** Lines the sim prints itself (not log entries): each is a standalone event. */
const SIM_LINE = /^(Stopping slow match as draw|Correcting zone for .*)$/;
/** Where one game's log ends. */
const GAME_END = /^(Game Outcome|Match Result|Game Result):/;

/** True when the line starts a game-log entry (`Phase: …`, `Damage: …`, …). */
export const isLogEntry = (line: string): boolean => ENTRY.test(line) && !GAME_END.test(line);
export const isSimLine = (line: string): boolean => SIM_LINE.test(line);

interface Entry {
  type: string;
  lines: string[];
}

/** Groups the lines of one game's log into entries. Stops at the first outcome line. */
function entries(lines: readonly string[]): Entry[] {
  const out: Entry[] = [];
  let current: Entry | null = null;
  for (const line of lines) {
    if (GAME_END.test(line)) break;
    const m = ENTRY.exec(line);
    if (m?.[1]) {
      current = { type: m[1], lines: [line] };
      out.push(current);
    } else if (SIM_LINE.test(line) || current === null) {
      if (line.trim() === "") continue;
      out.push({ type: "", lines: [line] });
      current = null;
    } else {
      current.lines.push(line);
    }
  }
  for (const e of out) while (e.lines.length > 1 && e.lines.at(-1)?.trim() === "") e.lines.pop();
  return out;
}

interface State {
  turn: number;
  active: number;
  phase: string | undefined;
  names: SeatNames;
  commanders: string[][];
}

interface Extra {
  seat?: number;
  card?: string;
  id?: number;
  amount?: number;
  target?: number | null;
}

/** An event with absent fields left out (not `undefined`), keys in a stable order. */
function event(s: State, kind: GameEventKind, text: string, x: Extra = {}): GameEvent {
  const target = x.target ?? undefined;
  return {
    turn: s.turn,
    seat: x.seat ?? s.active,
    ...(s.phase !== undefined ? { phase: s.phase } : {}),
    kind,
    ...(x.card !== undefined ? { card: x.card } : {}),
    ...(x.id !== undefined ? { id: x.id } : {}),
    ...(x.amount !== undefined ? { amount: x.amount } : {}),
    ...(target !== undefined ? { target } : {}),
    text,
  };
}

/** `Name (123)` → card `Name`, id 123; a name without an object id gives the card alone. */
function named(s: string): { card: string; id?: number } {
  const m = / \((\d+)\)$/.exec(s);
  return m?.[1] ? { card: s.slice(0, m.index), id: Number(m[1]) } : { card: s };
}

/** The card (and object id) a `Resolve Stack:` / `Mana:` line starts with, when it plainly does. */
function leadingCard(body: string): { card?: string; id?: number } {
  if (body.startsWith("Ai(")) return {};
  const withId = /^(.+?) \((\d+)\) - /.exec(body);
  if (withId?.[1] && withId[2]) return { card: withId[1], id: Number(withId[2]) };
  const plain = /^([^.—[(:]+?) - /.exec(body);
  if (plain?.[1]) return { card: plain[1] };
  if (/^[^.—[(:]+$/.test(body)) return { card: body.trim() };
  return {};
}

function turnLine(s: State, text: string, body: string): GameEvent {
  const m = /^Turn (\d+) \((.*)\)$/.exec(body);
  if (m?.[1] && m[2] !== undefined) {
    s.turn = Number(m[1]);
    const seat = seatOf(m[2], s.names);
    if (seat !== null) s.active = seat;
    s.phase = undefined;
  }
  return event(s, "other", text);
}

function phaseLine(s: State, text: string, body: string): GameEvent {
  const r = readSeat(body, s.names);
  const m = r && /^'s? (.+)$/.exec(r.rest);
  if (r && m?.[1]) {
    s.active = r.seat;
    s.phase = m[1];
  }
  return event(s, "other", text);
}

function mulliganLine(s: State, text: string, body: string): GameEvent {
  const r = readSeat(body, s.names);
  if (!r) return event(s, "other", text);
  const m = /^ has mulliganed down to (\d+) cards?\.?$/.exec(r.rest);
  if (m?.[1]) return event(s, "mulligan", text, { seat: r.seat, amount: Number(m[1]) });
  return event(s, "other", text, { seat: r.seat });
}

function landLine(s: State, text: string, body: string): GameEvent {
  const r = readSeat(body, s.names);
  const m = r && /^ played (.+)$/.exec(r.rest);
  if (!r || !m?.[1]) return event(s, "other", text, r ? { seat: r.seat } : {});
  return event(s, "land", text, { seat: r.seat, ...named(m[1]) });
}

function stackLine(s: State, text: string, body: string): GameEvent {
  const r = readSeat(body, s.names);
  const m = r && /^ (\w+) (.+?)(?: targeting .*)?$/.exec(r.rest);
  if (!r || !m?.[1] || !m[2]) return event(s, "other", text, r ? { seat: r.seat } : {});
  const obj = named(m[2]);
  if (m[1] !== "cast") return event(s, "other", text, { seat: r.seat, ...obj });
  const isCommander = s.commanders[r.seat]?.includes(obj.card) ?? false;
  return event(s, isCommander ? "commanderCast" : "cast", text, { seat: r.seat, ...obj });
}

function resolveLine(s: State, text: string, body: string): GameEvent {
  const own = readSeat(body, s.names);
  const at = body.indexOf("Activator: Ai(");
  const activator = at >= 0 ? readSeat(body.slice(at + "Activator: ".length), s.names) : null;
  const seat = own?.seat ?? activator?.seat;
  return event(s, "resolve", text, { ...(seat !== undefined && { seat }), ...leadingCard(body) });
}

export interface DamageLine {
  card: string;
  id?: number;
  amount: number;
  /** What was dealt damage: a player label or a card, without the final `.` and ` (as poison counters)`. */
  dest: string;
}

/**
 * Body of a `Damage:` line: `<source>[ (id)] deals N [combat |non-combat ]damage[…] to <dest>[ (as poison
 * counters)].` Plain string search (no backtracking regex), so very long lines stay linear.
 */
export function parseDamage(body: string): DamageLine | null {
  const at = body.indexOf(" deals ");
  if (at <= 0) return null;
  const after = body.slice(at + " deals ".length);
  const m = /^(\d+) (?:combat |non-combat )?damage/.exec(after);
  if (!m?.[1]) return null;
  const to = after.indexOf(" to ", m[0].length);
  if (to < 0) return null;
  let dest = after.slice(to + " to ".length);
  if (dest.endsWith(".")) dest = dest.slice(0, -1);
  if (dest.endsWith(" (as poison counters)")) dest = dest.slice(0, -" (as poison counters)".length);
  return { ...named(body.slice(0, at)), amount: Number(m[1]), dest };
}

function damageLine(s: State, text: string, body: string): GameEvent {
  const d = parseDamage(body);
  if (!d) return event(s, "other", text);
  const { dest, ...rest } = d;
  return event(s, "damage", text, { ...rest, target: seatOf(dest, s.names) });
}

function lifeLine(s: State, text: string, body: string): GameEvent {
  const m = /^(?:Life: )?(.*) (-?\d+) > (-?\d+)$/.exec(body);
  const seat = m?.[1] === undefined ? null : seatOf(m[1], s.names);
  if (!m?.[2] || !m[3] || seat === null) return event(s, "other", text);
  return event(s, "lifeChange", text, { seat, amount: Number(m[3]) - Number(m[2]) });
}

function combatLine(s: State, text: string, body: string): GameEvent {
  const r = readSeat(body, s.names);
  if (!r) return event(s, "other", text);
  const m = /^ assigned (.+) to attack (.+?)\.?$/.exec(r.rest);
  if (!m?.[1] || !m[2]) return event(s, "other", text, { seat: r.seat });
  const attackers = m[1].match(/ \(\d+\)/g)?.length ?? 1;
  const one = attackers === 1 ? named(m[1]) : {};
  return event(s, "attack", text, { seat: r.seat, ...one, amount: attackers, target: seatOf(m[2], s.names) });
}

function zoneLine(s: State, text: string, body: string): GameEvent {
  const m = /^(.+?) was put into Graveyard from Battlefield\.?$/.exec(body);
  if (!m?.[1]) return event(s, "other", text);
  return event(s, "death", text, named(m[1]));
}

function playerLine(s: State, text: string, body: string): GameEvent {
  const r = readSeat(body, s.names);
  if (!r) return event(s, "other", text);
  const discard = /^ discards (.+?)\.?$/.exec(r.rest);
  return event(s, "other", text, { seat: r.seat, ...(discard?.[1] ? named(discard[1]) : {}) });
}

function manaLine(s: State, text: string, body: string): GameEvent {
  return event(s, "other", text, leadingCard(body));
}

type LineParser = (s: State, text: string, body: string) => GameEvent;

const PARSERS: Record<string, LineParser> = {
  Turn: turnLine,
  Phase: phaseLine,
  Mulligan: mulliganLine,
  Land: landLine,
  "Add To Stack": stackLine,
  "Resolve Stack": resolveLine,
  Damage: damageLine,
  Life: lifeLine,
  "Zone Change": zoneLine,
  Discard: playerLine,
  "Player Control": playerLine,
  Mana: manaLine,
};

/**
 * Events of one game's verbose log (the first game in `text`; split multi-game output with `splitGames`). Seats
 * are 0-based. `seat` is the player a line names first (caster, land player, mulligan, attacker, whose life
 * changed, who discards); for lines that name no player (damage, deaths, mana, replacement effects) it is the
 * active player. `turn` is Forge's global turn counter, `phase` the current step. Lines that do not parse are kept
 * as `other` with their text; nothing is dropped. Never throws.
 */
export function parseGameLog(text: string, opts: ParseLogOptions = {}): GameEvent[] {
  const all = text.split(/\r?\n/);
  const names = seatNames(all);
  const header = all.findIndex(isHeader);
  const lines = header >= 0 ? all.slice(header + 1) : all;
  const s: State = { turn: 0, active: 0, phase: undefined, names, commanders: opts.commanders ?? [] };
  const out: GameEvent[] = [];
  for (const entry of entries(lines)) {
    const text = entry.lines.join("\n");
    if (entry.type === "Combat") {
      for (const [i, line] of entry.lines.entries()) {
        if (line.trim() === "") continue;
        out.push(combatLine(s, line, i === 0 ? line.replace(ENTRY, "") : line));
      }
      continue;
    }
    const parse = PARSERS[entry.type];
    const first = entry.lines[0] ?? "";
    out.push(parse ? parse(s, text, first.replace(ENTRY, "")) : event(s, "other", text));
  }
  return out;
}

/** Global turn → 0-based seat whose turn it is, from the `Turn:` events. */
export function activeSeatByTurn(events: readonly GameEvent[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const e of events) if (e.kind === "other" && /^Turn: Turn \d+ \(/.test(e.text)) out[e.turn] = e.seat;
  return out;
}
