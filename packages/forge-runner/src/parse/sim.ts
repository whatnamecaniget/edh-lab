import { unknownToForge } from "../unknown.ts";
import { isLogEntry, isSimLine, parseDamage } from "./log.ts";
import { parseHeader, readSeat, type SeatNames, type SimHeader, seatOf } from "./seats.ts";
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
  [/^has lost because of obtaining 10 poison counters$/, "poison", true],
  [/^has lost trying to draw cards from empty library$/, "decked", true],
  [/^has lost because an opponent has won by spell '.+'$/, "altwin", true],
  // A spell made this player lose (Pact of Negation's upkeep, Door to Nothingness, Phage the Untouchable, ...):
  // CR 104.3e. Like an opponent's alternate win (CR 104.2b) a spell's effect decided the game, so it is `altwin`
  // (the replay schema has no separate value). Seen in the first 2,000-game nightly (pods a0482, a0247).
  [/^has lost due to effect of spell '.+'$/, "altwin", true],
  [/^has conceded$/, "concede", false],
];

/** End reason for one Forge loss text; `unknown` for texts it does not know (bugs). */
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

/** Options of the sim output readers. */
export interface SimParseOptions {
  /** The `-a` profile per seat the process was started with (T-110): Forge adds ` [<profile>]` to the header. */
  aiProfiles?: readonly string[];
}

function findHeader(
  lines: readonly string[],
  opts: SimParseOptions = {},
): { at: number; header: SimHeader } | null {
  for (const [at, line] of lines.entries()) {
    const header = parseHeader(line, opts.aiProfiles);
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

interface LogFacts {
  /** Last global turn in the log, or null without a log. */
  last: number | null;
  /** Seat whose turn is `Turn 1`, when logged. */
  firstSeat: number | null;
  /** Last global turn of each seat. */
  lastTurn: Map<number, number>;
  /** Line index of each seat's last `Turn: Turn T` line. */
  lastTurnLine: Map<number, number>;
  /** Line index of the last `Life` line naming each seat or `Damage` line dealing damage to it. */
  lastHit: Map<number, number>;
  /**
   * Per line index: the index of the first line of the unbroken run of `Damage` / `Life` lines it belongs to
   * (its own index for any other line). Players last seen in one run went out together (T-121b).
   */
  runStart: number[];
}

/** What the game log (if any) says about turn order and who was hit last. */
function logFacts(lines: readonly string[], names: SeatNames): LogFacts {
  const facts: LogFacts = {
    last: null,
    firstSeat: null,
    lastTurn: new Map(),
    lastTurnLine: new Map(),
    lastHit: new Map(),
    runStart: [],
  };
  let inRun = false;
  for (const [i, line] of lines.entries()) {
    const hitLine = line.startsWith("Damage: ") || line.startsWith("Life: ");
    facts.runStart[i] = hitLine && inRun ? (facts.runStart[i - 1] ?? i) : i;
    inRun = hitLine;
    const turn = /^Turn: Turn (\d+) \((.*)\)$/.exec(line);
    if (turn?.[1] && turn[2] !== undefined) {
      const t = Number(turn[1]);
      facts.last = Math.max(facts.last ?? 0, t);
      const seat = seatOf(turn[2], names);
      if (seat !== null) {
        facts.lastTurn.set(seat, t);
        facts.lastTurnLine.set(seat, i);
        if (t === 1) facts.firstSeat = seat;
      }
      continue;
    }
    const life = /^Life: (?:Life: )?(.*) -?\d+ > -?\d+$/.exec(line);
    const damage = line.startsWith("Damage: ") ? parseDamage(line.slice("Damage: ".length)) : null;
    const who = life?.[1] ?? damage?.dest;
    const seat = who === undefined ? null : seatOf(who, names);
    if (seat !== null) facts.lastHit.set(seat, i);
  }
  return facts;
}

/** The seat among `losers` ranked highest, or null when some loser has no rank. */
function lastBy(losers: number[], rank: Map<number, number>): number | null {
  if (!losers.every((s) => rank.has(s))) return null;
  return losers.reduce((a, b) => ((rank.get(b) ?? 0) > (rank.get(a) ?? 0) ? b : a));
}

/**
 * The reason of the loser eliminated last. With a log: the loser hit last (its last `Life` line or `Damage` to
 * it), else the loser whose last turn is latest. Without a log (quiet): the majority reason, `unknown` on a tie.
 */
function lastLossReason(losers: number[], reasons: EndReason[], log: LogFacts): EndReason {
  if (losers.length === 0) return "unknown";
  const last = lastBy(losers, log.lastHit) ?? lastBy(losers, log.lastTurn);
  if (last !== null) return reasons[last] ?? "unknown";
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

/** Loss text of a player who lost because an opponent won by a spell (CR 104.2b): every such loser lost at once. */
const OPPONENT_WON = /^has lost because an opponent has won by spell '.+'$/;

/**
 * Finishing place per seat (1 = best), from the game log; undefined without a log. Forge prints no "player
 * lost" line, so a loser is placed by the last log line that shows it still in the game: its last `Life` or
 * `Damage` line (as `lastLossReason`) or its last own `Turn` line, whichever is later (a decked or
 * Pact-of-Negation loser is not hit but loses on its own turn). An eliminated player is never named again
 * (CR 800.4a), so the later that line, the later the knock-out. Losers last seen in the same unbroken run of
 * `Damage` / `Life` lines (one combat damage step, one spell's damage) tie: state-based actions see them all at
 * once (CR 704.3, 704.5a). Losers to an opponent's spell win lost at the same moment and tie too. Ties take the lowest place they span (2nd and 3rd tied are both 3rd), so a tie never
 * earns more than its share. The winner is 1st; in a game nobody won (clock stop, draw) the survivors tie
 * above every loser, so four survivors are all 4th and nobody gets the winner's place.
 */
function placementsOf(
  seats: number,
  winner: number | null,
  lossReasons: readonly (string | null)[],
  log: LogFacts,
): number[] | undefined {
  if (log.last === null) return undefined;
  const lastSeen = (s: number): number => {
    const at = Math.max(log.lastHit.get(s) ?? -1, log.lastTurnLine.get(s) ?? -1);
    return at < 0 ? at : (log.runStart[at] ?? at);
  };
  const seatList = Array.from({ length: seats }, (_, i) => i);
  const losers = seatList.filter((s) => s !== winner && lossReasons[s] != null);
  const survivors = seatList.filter((s) => s !== winner && lossReasons[s] == null);
  // Groups best first, each with a sort key; seats in a group tie.
  const together = losers.filter((s) => OPPONENT_WON.test(lossReasons[s] ?? ""));
  const apart = losers.filter((s) => !together.includes(s));
  const groups: number[][] = [];
  if (winner !== null) groups.push([winner]);
  if (survivors.length > 0) groups.push(survivors);
  if (together.length > 0) groups.push(together);
  const byTime = new Map<number, number[]>();
  for (const s of apart) byTime.set(lastSeen(s), [...(byTime.get(lastSeen(s)) ?? []), s]);
  for (const t of [...byTime.keys()].sort((a, b) => b - a)) groups.push(byTime.get(t) as number[]);
  const out = new Array<number>(seats).fill(seats);
  let placed = 0;
  for (const g of groups) {
    placed += g.length;
    for (const s of g) out[s] = placed;
  }
  return out;
}

function parseBlock(block: Block, header: SimHeader, fallbackIndex: number, warnings: string[]): GameResult {
  const names = header.seats;
  const { texts, outcomeTurn } = readOutcome(block.lines, names);
  const log = logFacts(block.lines, names);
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

  /** `read`: false when the result itself could not be read; such a game gets no placements either. */
  const done = (winner: number | null, endReason: EndReason, read = true): GameResult => {
    const placements = read ? placementsOf(names.length, winner, lossReasons, log) : undefined;
    return {
      index,
      seats: names,
      ...(log.firstSeat !== null ? { firstSeat: log.firstSeat } : {}),
      winner,
      turns,
      endReason,
      lossReasons,
      ...(placements ? { placements } : {}),
      ...(ms !== undefined ? { ms: Number(ms) } : {}),
    };
  };

  if (!block.closed || (!win && !draw)) {
    warnings.push(
      block.closed
        ? `${tag}: unreadable result line "${resultLine}"`
        : `${tag}: output ends before the game's result (truncated)`,
    );
    return done(null, "unknown", false);
  }
  if (draw) return done(null, "draw");
  const winners = names.flatMap((_, i) => (texts[i]?.startsWith("has won") ? [i] : []));
  if (block.lines.some((l) => l.trim() === STOPPED)) {
    if (winners.length === 1) {
      warnings.push(`${tag}: \`${STOPPED}\` but only one player \`has won\`: counted as a timeout`);
    }
    return done(null, "timeout");
  }
  if (winners.length > 1) {
    warnings.push(`${tag}: ${winners.length} players \`has won\` without \`${STOPPED}\`: timeout`);
    return done(null, "timeout");
  }
  const named = win?.[3] === undefined ? null : readSeat(win[3], names);
  const resultSeat = named && named.rest === "" ? named.seat : null;
  const winner = winners[0] ?? resultSeat;
  if (winner === null) {
    warnings.push(`${tag}: no winner could be read`);
    return done(null, "unknown", false);
  }
  if (resultSeat !== null && resultSeat !== winner) {
    warnings.push(`${tag}: Game Result names seat ${resultSeat} but Game Outcome seat ${winner}`);
  }
  // CR 104.2b: `has won due to effect of '<card>'` is an alternate win whatever happened to the others before.
  if (/^has won due to effect of '.+'$/.test(texts[winner] ?? "")) return done(winner, "altwin");
  const losers = names.flatMap((_, i) => (lossReasons[i] === null ? [] : [i]));
  const reasons = lossReasons.map((t) => (t === null ? "unknown" : classifyLoss(t)));
  return done(winner, lastLossReason(losers, reasons, log));
}

/**
 * Results of a Forge `sim` run. Pass stdout, optionally followed by stderr (for `unknownCards`). Seats and
 * winners are 0-based (`Ai(1)` is seat 0). Never throws: a truncated game gets `endReason: "unknown"` and a
 * warning; a run with fewer games than its header announced gets a warning.
 */
export function parseSimOutput(text: string, opts: SimParseOptions = {}): SimParse {
  const unknownCards = unknownToForge(text);
  const lines = text.split(/\r?\n/);
  const found = findHeader(lines, opts);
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
