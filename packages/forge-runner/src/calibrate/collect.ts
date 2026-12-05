/**
 * Calibration pods' Forge output → metrics per calibration deck (T-075). A calibration pod seats one deck of the
 * gauntlet against three do-nothing decks (basic lands only) whose `.dck` `Name=` starts with
 * `DO_NOTHING_PREFIX`; the deck is found by its seat name (its `Name=` is the gauntlet deck's name or id). Games
 * need the full log (sim without `-q`) and their `Game Result:` line (a truncated or crashed game is skipped).
 */
import type { CalibrationMetrics } from "@edh-lab/core";
import { parseGameLog } from "../parse/log.ts";
import { parseSimOutput, splitGames } from "../parse/sim.ts";
import type { EndReason } from "../parse/types.ts";
import { extractMetrics } from "./metrics.ts";

export interface CalibrationDeckRef {
  id: string;
  name: string;
  /** Commander names as Forge prints them (`forgeName`); the first is the one compared with goldfish. */
  commanders: readonly string[];
}

export interface CalibrationLog {
  /** Where the text came from, for warnings. */
  file: string;
  /** Forge `sim` stdout (optionally followed by stderr). */
  text: string;
}

/** `.dck` `Name=` prefix of the do-nothing decks in calibration pods (e.g. `Do nothing 1`). */
export const DO_NOTHING_PREFIX = "Do nothing";

export interface CollectOptions {
  /**
   * Require the other seats to be do-nothing decks (`DO_NOTHING_PREFIX`); default true. False accepts any pod
   * with exactly one gauntlet deck: only for reading ordinary captures (tests, smoke runs), whose opponents
   * interact, so the numbers are not a goldfish comparison.
   */
  requireDoNothing?: boolean;
}

/** One used calibration game, for the report's run section (how far games get before they end). */
export interface CalibrationRun {
  deck: string;
  /** Own turns the calibration deck took (`landsByTurn.length`). */
  ownTurns: number;
  endReason: EndReason;
  /** The calibration deck won. */
  won: boolean;
  /** Forge's own ms for the game (no JVM start). */
  ms: number;
}

export interface CollectedCalibration {
  /** Metrics per deck id, one entry per usable game. */
  byDeck: Record<string, CalibrationMetrics[]>;
  /** Games used. */
  games: number;
  /** Games skipped (not a calibration pod, no log, no result line). */
  skipped: number;
  /** The used games in reading order. */
  runs: CalibrationRun[];
  warnings: string[];
}

const TURN = /^Turn: Turn \d+ \(/;

/** The one seat of the game that is a gauntlet deck, or a reason why there is none. */
function calibrationSeat(
  seats: readonly string[],
  byName: ReadonlyMap<string, CalibrationDeckRef>,
  requireDoNothing: boolean,
): { seat: number; deck: CalibrationDeckRef } | string {
  const found = seats.flatMap((name, seat) => {
    const deck = byName.get(name.trim());
    return deck ? [{ seat, deck }] : [];
  });
  const [first] = found;
  if (!first) return "no gauntlet deck among the seats";
  if (found.length > 1) return `${found.length} gauntlet decks in one pod: not a calibration pod`;
  if (requireDoNothing) {
    const others = seats.filter((_, s) => s !== first.seat);
    const odd = others.filter((name) => !name.trim().startsWith(DO_NOTHING_PREFIX));
    if (odd.length > 0) return `opponents are not "${DO_NOTHING_PREFIX}" decks (${odd.join(", ")})`;
  }
  return first;
}

/**
 * Reads every game of the given logs and extracts the calibration deck's metrics. Logs without a sim header
 * are ignored; games that are not calibration games or have no log are skipped with a warning.
 */
export function collectCalibration(
  logs: readonly CalibrationLog[],
  decks: readonly CalibrationDeckRef[],
  opts: CollectOptions = {},
): CollectedCalibration {
  const requireDoNothing = opts.requireDoNothing ?? true;
  const out: CollectedCalibration = { byDeck: {}, games: 0, skipped: 0, runs: [], warnings: [] };
  const byName = new Map<string, CalibrationDeckRef>();
  for (const d of decks) {
    for (const key of new Set([d.id.trim(), d.name.trim()])) {
      const had = byName.get(key);
      if (had && had !== d) {
        out.warnings.push(`decks "${had.id}" and "${d.id}" share the name or id "${key}": "${d.id}" is used`);
      }
      byName.set(key, d);
    }
  }
  for (const log of logs) {
    const sim = parseSimOutput(log.text);
    if (sim.games.length === 0) continue;
    for (const w of sim.warnings) out.warnings.push(`${log.file}: ${w}`);
    const texts = splitGames(log.text);
    for (const [i, result] of sim.games.entries()) {
      const tag = `${log.file} game ${result.index}`;
      if (result.ms === undefined) {
        out.skipped++;
        out.warnings.push(`${tag}: no result line (truncated or crashed game)`);
        continue;
      }
      const found = calibrationSeat(result.seats, byName, requireDoNothing);
      if (typeof found === "string") {
        out.skipped++;
        out.warnings.push(`${tag}: ${found}`);
        continue;
      }
      const { seat, deck } = found;
      const commanders = result.seats.map((_, s) => (s === seat ? [...deck.commanders] : []));
      const events = parseGameLog(texts[i] ?? "", { commanders });
      if (!events.some((e) => e.kind === "other" && TURN.test(e.text))) {
        out.skipped++;
        out.warnings.push(`${tag}: no game log (run sim without -q)`);
        continue;
      }
      const first = deck.commanders[0];
      const metrics = extractMetrics(events, seat, {
        ...(first !== undefined ? { commanders: [first] } : {}),
        result,
      });
      const list = out.byDeck[deck.id] ?? [];
      list.push(metrics);
      out.byDeck[deck.id] = list;
      out.runs.push({
        deck: deck.id,
        ownTurns: metrics.landsByTurn.length,
        endReason: result.endReason,
        won: result.winner === seat && result.endReason !== "timeout",
        ms: result.ms,
      });
      out.games++;
    }
  }
  return out;
}
