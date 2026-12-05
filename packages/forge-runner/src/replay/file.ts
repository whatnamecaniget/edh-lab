import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { REPLAY_SCHEMA_VERSION, type Replay } from "@edh-lab/core";
import { parseGameLog } from "../parse/log.ts";
import { parseSimOutput, splitGames } from "../parse/sim.ts";
import { buildReplay } from "./build.ts";

export interface ReplayFileMeta {
  /** Deck names in seat order. */
  seats: string[];
  /** Commander names per seat. */
  commanders: string[][];
  /** Stored in the replay; by convention the output file name without `.json.gz`. */
  gameId?: string;
}

/**
 * The replay of one game of verbose Forge `sim` stdout (the header line and that game's log, as `splitGames`
 * returns it, or a whole run). `game` is 1-based among the run's games (default 1). Throws when there is no such
 * game in the text.
 */
export function replayFromLog(text: string, meta: ReplayFileMeta, game = 1): Replay {
  const games = splitGames(text);
  const one = games[game - 1];
  if (one === undefined) throw new Error(`no game ${game} in the log (${games.length} found)`);
  const result = parseSimOutput(one).games[0];
  const events = parseGameLog(one, { commanders: meta.commanders });
  return buildReplay(events, {
    ...meta,
    ...(result
      ? {
          result: {
            winner: result.winner,
            endReason: result.endReason,
            ...(result.firstSeat !== undefined ? { firstSeat: result.firstSeat } : {}),
          },
        }
      : {}),
  });
}

/** Replay → gzipped JSON, as stored in `forge/replays/<gameId>.json.gz`. */
export const encodeReplay = (replay: Replay): Buffer => gzipSync(JSON.stringify(replay), { level: 9 });

/** Gzipped replay JSON → replay (no validation beyond the schema version). */
export function decodeReplay(gz: Uint8Array): Replay {
  const replay = JSON.parse(gunzipSync(gz).toString("utf8")) as Replay;
  if (replay.schemaVersion !== REPLAY_SCHEMA_VERSION)
    throw new Error(`unknown replay schema version ${String(replay.schemaVersion)}`);
  return replay;
}

export interface ConvertLogOptions {
  /** Gzipped verbose Forge `sim` stdout (one run; see `game`). */
  logGzPath: string;
  /** Where to write the gzipped replay, normally `forge/replays/<gameId>.json.gz`; parent dirs are created. */
  outPath: string;
  meta: ReplayFileMeta;
  /** Which game of the run (1-based, default 1). */
  game?: number;
}

/**
 * Reads a gzipped verbose log, builds the replay of one game and writes it gzipped to `outPath`. Self-contained
 * so `runShard` (T-074) can call it for its sampled games behind a `--replays` option; that wiring is a later
 * task. Returns the size written. Throws when the log cannot be read or holds no such game.
 */
export async function convertLogToReplayFile(opts: ConvertLogOptions): Promise<{ bytesGzip: number }> {
  const text = gunzipSync(await readFile(opts.logGzPath)).toString("utf8");
  const gz = encodeReplay(replayFromLog(text, opts.meta, opts.game ?? 1));
  await mkdir(dirname(opts.outPath), { recursive: true });
  await writeFile(opts.outPath, gz);
  return { bytesGzip: gz.length };
}
