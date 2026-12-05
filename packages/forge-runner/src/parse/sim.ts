import { unknownToForge } from "../unknown.ts";
import { isLogEntry, isSimLine } from "./log.ts";
import { parseHeader, readSeat, type SeatNames, type SimHeader } from "./seats.ts";
import type { EndReason, GameResult, SimParse } from "./types.ts";

/**
 * Forge 2.0.16 `sim` stdout → results. Per game Forge prints (after the game, log first when not `-q`):
 *
 *   Game Outcome: Match Duration 0m : 10s
 *   Game Outcome: Turn 23                       ← ceil(T / 2), T = global turn counter (GameLogFormatter)
 *   Game Outcome: Ai(1)-<name> has won because all opponents have lost
 *   Game Outcome: Ai(2)-<name> has lost because life total reached 0
 *   Match Result: …                             ← running total over the run; ignored
 *   Game Result: Game 1 ended in 11322 ms. Ai(1)-<name> has won!
 *   (or: Game Result: Game 1 ended in a Draw! Took N ms.)
 *
 * A clock stop prints `Stopping slow match as draw` before that game's block; Forge then says every survivor
 * "has won" and names one in `Game Result`. That is a timeout with no winner.
 */

const RESULT_WIN = /^Game Result: Game (\d+) ended in (\d+) ms\. (.*) has won!\s*$/;
const RESULT_DRAW = /^Game Result: Game (\d+) ended in a Draw! Took (\d+) ms\.?\s*$/;
const STOPPED = "Stopping slow match as draw";

/** Loss texts from Forge's `res/languages/en-US.properties` (PlayerOutcome). */
const LOSS: readonly [RegExp, EndReason, boolean][] = [
  // [pattern, reason, seen in real output]
  [/^has lost because life total reached 0$/, "life", true],
  [/^has lost due to accumulation of 21 damage from generals$/, "commander", true],
  [/^has lost because of obtaining 10 poison counters$/, "poison", false],
  [/^has lost trying to draw cards from empty library$/, "decked", false],
  [/^has conceded$/, "concede", false],
];

/** End reason for one Forge loss text; `unknown` for texts it does not know (alternate wins, bugs). */
export function classifyLoss(text: string): EndReason {
  for (const [re, reason] of LOSS) if (re.test(text)) return reason;
  return "unknown";
}

const seenInReal = (text: string): boolean => LOSS.some(([re, , seen]) => seen && re.test(text));

interface Block {
  lines: string[];
  /** Ended with a `Game Result:` line. */
  closed: boolean;
}

/** Splits the lines after the header into one block per game; a trailing block counts only if it has content. */
function blocks(lines: readonly string[]): Block[] {
  const out: Block[] = [];
  let cur: string[] = [];
  for (const line of lines) {
    cur.push(line);
    if (line.startsWith("Game Result:")) {
      out.push({ lines: cur, closed: true });
      cur = [];
    }
  }
  if (cur.some((l) => isLogEntry(l) || isSimLine(l) || l.startsWith("Game Outcome:"))) {
    out.push({ lines: cur, closed: false });
  }
  return out;
}

function findHeader(lines: readonly string[]): { at: number; header: SimHeader } | null {
  for (const [at, line] of lines.entries()) {
    const header = parseHeader(line);
    if (header) return { at, header };
  }
  return null;
}

/**
 * One text per game, each starting with the header line (so `parseGameLog` knows the seats), followed by that
 * game's lines up to its `Game Result:` line. A truncated last game is included. Empty when there is no header.
 */
export function splitGames(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const found = findHeader(lines);
  if (!found) return [];
  const head = lines[found.at] ?? "";
  return blocks(lines.slice(found.at + 1)).map((b) => [head, ...b.lines].join("\n"));
}

interface Outcome {
  /** Per seat: the text after the label (`has won because …`, `has lost …`), if printed. */
  texts: (string | undefined)[];
  outcomeTurn: number | null;
}

function readOutcome(lines: readonly string[], names: SeatNames): Outcome {
  const texts: (string | undefined)[] = names.map(() => undefined);
  let outcomeTurn: number | null = null;
  for (const line of lines) {
    if (!line.startsWith("Game Outcome: ")) continue;
    const body = line.slice("Game Outcome: ".length).trimEnd();
    const turn = /^Turn (\d+)$/.exec(body);
    if (turn?.[1]) {
      outcomeTurn = Number(turn[1]);
      continue;
    }
    const r = readSeat(body, names);
    if (r && /^ has /.test(r.rest)) texts[r.seat] = r.rest.trim();
  }
  return { texts, outcomeTurn };
}

/** Last global turn of each seat in the log (for the elimination order), and the last turn overall. */
function logTurns(
  lines: readonly string[],
  names: SeatNames,
): { last: number | null; bySeat: Map<number, number> } {
  let last: number | null = null;
  const bySeat = new Map<number, number>();
  for (const line of lines) {
    const m = /^Turn: Turn (\d+) \((.*)\)$/.exec(line);
    if (!m?.[1] || m[2] === undefined) continue;
    const t = Number(m[1]);
    last = Math.max(last ?? 0, t);
    const r = readSeat(m[2], names);
    if (r && r.rest === "") bySeat.set(r.seat, t);
  }
  return { last, bySeat };
}

/** The reason of the loser eliminated last: from the log's turn order if present, else the majority reason. */
function lastLossReason(losers: number[], reasons: EndReason[], bySeat: Map<number, number>): EndReason {
  if (losers.length === 0) return "unknown";
  if (losers.every((s) => bySeat.has(s))) {
    const last = losers.reduce((a, b) => ((bySeat.get(b) ?? 0) > (bySeat.get(a) ?? 0) ? b : a));
    return reasons[last] ?? "unknown";
  }
  const counts = new Map<EndReason, number>();
  for (const s of losers) {
    const r = reasons[s] ?? "unknown";
    counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const [top, second] = ranked;
  if (!top || (second && second[1] === top[1])) return "unknown";
  return top[0];
}

function parseBlock(block: Block, header: SimHeader, fallbackIndex: number, warnings: string[]): GameResult {
  const names = header.seats;
  const { texts, outcomeTurn } = readOutcome(block.lines, names);
  const log = logTurns(block.lines, names);
  const resultLine = block.lines.findLast((l) => l.startsWith("Game Result:")) ?? "";
  const win = RESULT_WIN.exec(resultLine);
  const draw = RESULT_DRAW.exec(resultLine);
  const index = Number(
    win?.[1] ?? draw?.[1] ?? /^Game Result: Game (\d+)/.exec(resultLine)?.[1] ?? fallbackIndex,
  );
  const ms = win?.[2] ?? draw?.[2];
  const tag = `game ${index}`;

  const turns = log.last ?? (outcomeTurn === null ? 0 : 2 * outcomeTurn - 1);
  if (log.last !== null && outcomeTurn !== null && Math.ceil(log.last / 2) !== outcomeTurn) {
    warnings.push(
      `${tag}: log ends on turn ${log.last} but Game Outcome says Turn ${outcomeTurn} (expected ceil(T/2))`,
    );
  }

  const lossReasons = names.map((_, i) => {
    const t = texts[i];
    return t !== undefined && /^has (lost|conceded)\b/.test(t) ? t : null;
  });
  for (const t of new Set(lossReasons)) {
    if (t === null) continue;
    if (classifyLoss(t) === "unknown") warnings.push(`${tag}: unclassified loss text "${t}"`);
    else if (!seenInReal(t)) warnings.push(`${tag}: loss text never seen in real Forge output: "${t}"`);
  }

  const done = (winner: number | null, endReason: EndReason): GameResult => ({
    index,
    seats: names,
    winner,
    turns,
    endReason,
    lossReasons,
    ...(ms !== undefined ? { ms: Number(ms) } : {}),
  });

  if (!block.closed || (!win && !draw)) {
    warnings.push(
      block.closed
        ? `${tag}: unreadable result line "${resultLine}"`
        : `${tag}: output ends before the game's result (truncated)`,
    );
    return done(null, "unknown");
  }
  if (draw) return done(null, "draw");
  if (block.lines.some((l) => l.trim() === STOPPED)) return done(null, "timeout");

  const winners = names.flatMap((_, i) => (texts[i]?.startsWith("has won") ? [i] : []));
  if (winners.length > 1) {
    warnings.push(`${tag}: ${winners.length} players \`has won\` without \`${STOPPED}\`: timeout`);
    return done(null, "timeout");
  }
  const named = win?.[3] === undefined ? null : readSeat(win[3], names);
  const resultSeat = named && named.rest === "" ? named.seat : null;
  const winner = winners[0] ?? resultSeat;
  if (winner === null) {
    warnings.push(`${tag}: no winner could be read`);
    return done(null, "unknown");
  }
  if (resultSeat !== null && resultSeat !== winner) {
    warnings.push(`${tag}: Game Result names seat ${resultSeat} but Game Outcome seat ${winner}`);
  }
  const losers = names.flatMap((_, i) => (lossReasons[i] === null ? [] : [i]));
  const reasons = lossReasons.map((t) => (t === null ? "unknown" : classifyLoss(t)));
  return done(winner, lastLossReason(losers, reasons, log.bySeat));
}

/**
 * Results of a Forge `sim` run. Pass stdout, optionally followed by stderr (for `unknownCards`). Seats and
 * winners are 0-based (`Ai(1)` is seat 0). Never throws: a truncated game gets `endReason: "unknown"` and a
 * warning; a run with fewer games than its header announced gets a warning.
 */
export function parseSimOutput(text: string): SimParse {
  const unknownCards = unknownToForge(text);
  const lines = text.split(/\r?\n/);
  const found = findHeader(lines);
  if (!found) return { games: [], unknownCards, warnings: ["no sim header line found"] };
  const { header } = found;
  const warnings: string[] = [];
  const games: GameResult[] = [];
  for (const block of blocks(lines.slice(found.at + 1))) {
    games.push(parseBlock(block, header, (games.at(-1)?.index ?? 0) + 1, warnings));
  }
  if (header.games !== null && games.length !== header.games) {
    warnings.push(`expected ${header.games} games (header), found ${games.length}`);
  }
  return { games, unknownCards, warnings };
}
