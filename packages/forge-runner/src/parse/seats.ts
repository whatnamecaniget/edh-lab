/**
 * Seats in Forge sim output. Every player is labelled `Ai(N)-<deck name>` (N = 1-based position in `sim -d`); the
 * deck name is the `.dck` `Name=` and may contain anything (commas, apostrophes, ` vs `, ` has `). So labels are
 * matched against the exact names from the header line, never by a greedy regex. Seats are 0-based here.
 *
 * Header (forge.view.SimulateMatch): `Ai(1)-<name> vs Ai(2)-<name> … - <n> game(s) of <format>[ seed <s>]`, where
 * `<n>` is `Lang.nounWithNumeral` (`one game`, `three games`, …). With `-a <profile>` Forge appends ` [<profile>]`
 * to each header entry (not to the player's name in the log); that case was not observed. So the caller passes the
 * profiles the process was started with, and exactly that suffix is taken off each seat's entry: a deck name that
 * itself ends in brackets (`B [x]`) is kept as it is.
 */

const HEADER = /^(Ai\(1\)-.*) - (\S+) games? of (.+?)(?: seed (-?\d+))?$/;
const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];

export interface SimHeader {
  /** Deck names in seat order. */
  seats: string[];
  /** Games announced (`-n`), or null when the count word is not understood. */
  games: number | null;
  format: string;
  seed: number | null;
}

/**
 * Reads the sim header line, or null when the line is not one. `profiles`: the `-a` profile of each seat (T-110),
 * whose ` [<profile>]` suffix Forge adds to the header entry; only that exact suffix is removed, once.
 */
export function parseHeader(line: string, profiles?: readonly string[]): SimHeader | null {
  const m = HEADER.exec(line);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const parts = m[1].split(/ vs (?=Ai\(\d+\)-)/);
  const seats: string[] = [];
  for (const [i, part] of parts.entries()) {
    const prefix = `Ai(${i + 1})-`;
    if (!part.startsWith(prefix)) return null;
    const entry = part.slice(prefix.length);
    const suffix = profiles?.[i] === undefined ? null : ` [${profiles[i]}]`;
    seats.push(suffix !== null && entry.endsWith(suffix) ? entry.slice(0, -suffix.length) : entry);
  }
  const word = m[2].toLowerCase();
  const games = /^\d+$/.test(word) ? Number(word) : NUMBER_WORDS.indexOf(word);
  return {
    seats,
    games: games < 0 ? null : games,
    format: m[3],
    seed: m[4] === undefined ? null : Number(m[4]),
  };
}

export const isHeader = (line: string): boolean => parseHeader(line) !== null;

/** Seat names by 0-based seat; filled from the header or learnt from `Turn:` lines. */
export type SeatNames = (string | undefined)[];

const TURN_LABEL = /^Turn: Turn \d+ \(Ai\((\d+)\)-(.*)\)$/;

/** Seat names from the header if there is one, else from the log's `Turn: Turn T (Ai(N)-<name>)` lines. */
export function seatNames(lines: readonly string[]): SeatNames {
  for (const line of lines) {
    const h = parseHeader(line);
    if (h) return h.seats;
  }
  const names: SeatNames = [];
  for (const line of lines) {
    const m = TURN_LABEL.exec(line);
    if (m?.[1] && m[2] !== undefined) names[Number(m[1]) - 1] ??= m[2];
  }
  return names;
}

/** A seat label at the start of `s`: the 0-based seat and the text after the label, or null. */
export function readSeat(s: string, names: SeatNames): { seat: number; rest: string } | null {
  const m = /^Ai\((\d+)\)-/.exec(s);
  if (!m?.[1]) return null;
  const seat = Number(m[1]) - 1;
  const name = names[seat];
  if (name === undefined || !s.startsWith(name, m[0].length)) return null;
  return { seat, rest: s.slice(m[0].length + name.length) };
}

/** The seat whose full label is exactly `s` (e.g. a damage or attack target), or null. */
export function seatOf(s: string, names: SeatNames): number | null {
  const r = readSeat(s, names);
  return r && r.rest === "" ? r.seat : null;
}
