/**
 * Calibration pods' Forge output → metrics per calibration deck (T-075). A calibration pod seats one deck of the
 * gauntlet against three do-nothing decks (basic lands only); the deck is found by its seat name (the `.dck`
 * `Name=`, which is the gauntlet deck's name or id). Games need the full log (sim without `-q`).
 */
import type { CalibrationMetrics } from "@edh-lab/core";
import { parseGameLog } from "../parse/log.ts";
import { parseSimOutput, splitGames } from "../parse/sim.ts";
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

export interface CollectedCalibration {
  /** Metrics per deck id, one entry per usable game. */
  byDeck: Record<string, CalibrationMetrics[]>;
  /** Games used. */
  games: number;
  /** Games skipped (no calibration deck, several gauntlet decks, no log). */
  skipped: number;
  warnings: string[];
}

const TURN = /^Turn: Turn \d+ \(/;

/** The one seat of the game that is a gauntlet deck, or a reason why there is none. */
function calibrationSeat(
  seats: readonly string[],
  byName: ReadonlyMap<string, CalibrationDeckRef>,
): { seat: number; deck: CalibrationDeckRef } | string {
  const found = seats.flatMap((name, seat) => {
    const deck = byName.get(name.trim());
    return deck ? [{ seat, deck }] : [];
  });
  const [first] = found;
  if (!first) return "no gauntlet deck among the seats";
  if (found.length > 1) return `${found.length} gauntlet decks in one pod: not a calibration pod`;
  return first;
}

/**
 * Reads every game of the given logs and extracts the calibration deck's metrics. Logs without a sim header
 * are ignored; games that are not calibration games or have no log are skipped with a warning.
 */
export function collectCalibration(
  logs: readonly CalibrationLog[],
  decks: readonly CalibrationDeckRef[],
): CollectedCalibration {
  const byName = new Map<string, CalibrationDeckRef>();
  for (const d of decks) {
    byName.set(d.id.trim(), d);
    byName.set(d.name.trim(), d);
  }
  const out: CollectedCalibration = { byDeck: {}, games: 0, skipped: 0, warnings: [] };
  for (const log of logs) {
    const sim = parseSimOutput(log.text);
    if (sim.games.length === 0) continue;
    for (const w of sim.warnings) out.warnings.push(`${log.file}: ${w}`);
    const texts = splitGames(log.text);
    for (const [i, result] of sim.games.entries()) {
      const tag = `${log.file} game ${result.index}`;
      const found = calibrationSeat(result.seats, byName);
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
      out.games++;
    }
  }
  return out;
}
