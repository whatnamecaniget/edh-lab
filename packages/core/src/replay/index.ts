/**
 * Replay of one simulated (Forge) game: what the replay viewer plays back. Built from a verbose Forge log by
 * `@edh-lab/forge-runner`'s `buildReplay`; stored gzipped as `forge/replays/<gameId>.json.gz`. Seats are 0-based.
 *
 * The board in each frame is a best-effort reconstruction from the log (Forge does not print the board): life
 * totals follow the logged life changes exactly; battlefield names, graveyard and exile counts are partly
 * inferred (see `boardConfidence`). Counters, attachments, tapped state and token types are not reconstructed.
 */

/** Bump when the JSON shape changes incompatibly; readers reject versions they do not know. */
export const REPLAY_SCHEMA_VERSION = 1;

/** Why the game ended, from the point of view of the last player to lose (same values as the Forge parser). */
export type ReplayEndReason =
  | "life"
  | "commander"
  | "poison"
  | "decked"
  | "concede"
  | "altwin"
  | "timeout"
  | "draw"
  | "unknown";

export interface ReplayFrame {
  /** Position in `Replay.frames` (0, 1, 2, …). */
  i: number;
  /** Forge's global turn number (every player's turn counts); 0 before the first turn (mulligans). */
  turn: number;
  /** The player the frame is about (who acted); the active player when the log line names nobody. */
  seat: number;
  /** Step or phase in effect (`Main phase, precombat`, `Declare Attackers Step`, …). */
  phase?: string;
  /** The log entry as Forge printed it (several lines joined with `\n`), or the end-of-game summary. */
  text: string;
  /** Life per seat after this frame. */
  life: number[];
  /** Permanent names per seat after this frame, in the order they entered. */
  battlefield: string[][];
  /** Cards put into each seat's graveyard so far (tokens not counted). */
  graveyard: number[];
  /**
   * Cards exiled from each seat's battlefield so far (tokens and commanders not counted). Only exile from the
   * battlefield is logged, so this is not the size of the exile zone: label it "exiled from play".
   */
  exile: number[];
  /** Times each seat has cast its commander so far. */
  commanderCasts: number[];
  /**
   * `log`: this frame changed the board only as the log line says (or not at all). `estimated`: this frame's
   * board change was inferred (a spell's controller, a permanent first seen by id, an unmatched removal, …).
   */
  boardConfidence: "log" | "estimated";
  /** Last frame only: the winning seat, or null for a timeout, a draw or an unknown result. */
  winner?: number | null;
  /** Last frame only: how the game ended. */
  endReason?: ReplayEndReason;
}

export interface Replay {
  schemaVersion: typeof REPLAY_SCHEMA_VERSION;
  /** Id of the simulated game (the file name without `.json.gz`), when known. */
  gameId?: string;
  /** Deck names in seat order. */
  seats: string[];
  /** Commander names per seat. */
  commanders: string[][];
  /** Seat that took turn 1, when the log shows it. */
  firstSeat?: number;
  /** Last global turn of the game. */
  turns: number;
  winner: number | null;
  endReason: ReplayEndReason;
  /** Ordered frames; `i` and `turn` never decrease; the last frame carries `winner` and `endReason`. */
  frames: ReplayFrame[];
}
