/**
 * Shapes produced by the Forge output parser. Seat numbers are 0-based everywhere: seat 0 is Forge's `Ai(1)`,
 * the first deck given to `sim -d`. See docs/forge-notes.md for the raw format these come from.
 */

/** Why a game ended (from the point of view of the last player to lose). */
export type EndReason =
  | "life"
  | "commander"
  | "poison"
  | "decked"
  | "concede"
  | "timeout"
  | "draw"
  | "unknown";

export interface GameResult {
  /** Forge's game number (`Game Result: Game N`), 1-based. */
  index: number;
  /** Deck names in seat order (`Ai(N)-<name>` from the header line, without the `Ai(N)-` label). */
  seats: string[];
  /** Winning seat (0-based), or null for a timeout, a draw or a game whose result is missing. */
  winner: number | null;
  /**
   * Turns taken in the game (Forge's global turn counter, every player's turn counts). Exact when the game log
   * is present (the last `Turn: Turn T` line). In quiet output Forge prints only ceil(T / 2), so this is
   * 2N - 1 there (T is 2N - 1 or 2N).
   */
  turns: number;
  endReason: EndReason;
  /** Per seat: Forge's loss text (`has lost because life total reached 0`, ...) or null (winner, survivor). */
  lossReasons: (string | null)[];
  /** Wall time Forge reports for the game (`ended in X ms`). */
  ms?: number;
}

export interface SimParse {
  games: GameResult[];
  /** Card names Forge did not recognise (stderr lines, when stderr is part of the text). */
  unknownCards: string[];
  warnings: string[];
}

export type GameEventKind =
  | "land"
  | "cast"
  | "resolve"
  | "attack"
  | "damage"
  | "lifeChange"
  | "death"
  | "draw"
  | "commanderCast"
  | "mulligan"
  | "other";

export interface GameEvent {
  /** Forge's global turn number (`Turn: Turn T`); 0 before the first turn (mulligans). */
  turn: number;
  /** The player the event is about (see `parseGameLog`); the active player when the line names nobody. */
  seat: number;
  /** The step or phase in effect (`Main phase, precombat`, `Declare Attackers Step`, ...). */
  phase?: string;
  kind: GameEventKind;
  /** Card name (no Forge object id) when the line names one card: the land, spell, source, attacker list. */
  card?: string;
  /** Damage dealt, signed life change, hand size after a mulligan, number of attackers. */
  amount?: number;
  /** The player dealt damage or attacked (0-based seat), when that is a player. */
  target?: number;
  /** The raw log entry (several lines joined with `\n` for multi-line entries). */
  text: string;
}

export interface ParseLogOptions {
  /** Commander names per seat (0-based), to tell `commanderCast` from `cast`. */
  commanders?: string[][];
}
