/**
 * Forge game log → the calibration deck's per-game metrics (T-075), in the deck's own turns so they compare with
 * goldfish's per-player turns. Forge's `turn` is a global counter (every player's turn counts), so own turns are
 * counted from the `Turn: Turn T (<seat>)` events naming the seat.
 */
import type { CalibrationMetrics } from "@edh-lab/core";
import type { GameEvent, GameResult } from "../parse/types.ts";

export interface ExtractOptions {
  /**
   * Commander names that count as "the commander". When given, a `cast` or `commanderCast` of one of them
   * counts (so the log need not be parsed with `commanders`) and other commanders do not: pass only the first
   * partner to compare with goldfish commander 0. Without it, any `commanderCast` event of the seat counts.
   */
  commanders?: readonly string[];
  /** The game's result (`parseSimOutput`): `endTurn` is kept only when this seat won. */
  result?: Pick<GameResult, "winner" | "endReason">;
}

const TURN = /^Turn: Turn \d+ \(/;
const STOPPED = "Stopping slow match as draw";

const isTurn = (e: GameEvent): boolean => e.kind === "other" && TURN.test(e.text);

function isCommanderCast(e: GameEvent, seat: number, names: readonly string[] | undefined): boolean {
  if (e.seat !== seat) return false;
  if (names === undefined) return e.kind === "commanderCast";
  return (e.kind === "cast" || e.kind === "commanderCast") && e.card !== undefined && names.includes(e.card);
}

/**
 * Metrics of `seat` (0-based) from one game's events (`parseGameLog`):
 * - `commanderTurn`: own turn of the first cast of the commander (a cast before the seat's first turn counts
 *   as turn 1), null when never cast.
 * - `landsByTurn[t - 1]`: `Land:` drops by the seat up to the start of its own turn t + 1 (or the end of the
 *   log), one entry per own turn taken. Lands put onto the battlefield by spells are not in Forge's log.
 * - `mulligans`: the seat's `has mulliganed down to N` lines (the free first one included).
 * - `endTurn`: own turns taken when the log ends; null when the game hit the clock (`Stopping slow match as
 *   draw`), when `opts.result` says this seat did not win, or when the seat took no turn.
 */
export function extractMetrics(
  events: readonly GameEvent[],
  seat: number,
  opts: ExtractOptions = {},
): CalibrationMetrics {
  let own = 0;
  let lands = 0;
  let mulligans = 0;
  let commanderTurn: number | null = null;
  let timedOut = false;
  const landsByTurn: number[] = [];
  for (const e of events) {
    if (isTurn(e)) {
      if (e.seat !== seat) continue;
      if (own > 0) landsByTurn.push(lands);
      own++;
    } else if (e.kind === "land" && e.seat === seat) {
      lands++;
    } else if (e.kind === "mulligan" && e.seat === seat) {
      mulligans++;
    } else if (commanderTurn === null && isCommanderCast(e, seat, opts.commanders)) {
      commanderTurn = Math.max(1, own);
    } else if (e.text.trim() === STOPPED) {
      timedOut = true;
    }
  }
  if (own > 0) landsByTurn.push(lands);
  const result = opts.result;
  const lost = result !== undefined && (result.winner !== seat || result.endReason === "timeout");
  const endTurn = timedOut || lost || own === 0 ? null : own;
  return { commanderTurn, landsByTurn, mulligans, endTurn };
}
