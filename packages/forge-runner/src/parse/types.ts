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
  | "altwin"
  | "timeout"
  | "draw"
  | "unknown";

export interface GameResult {
  /** Forge's game number (`Game Result: Game N`), 1-based. */
  index: number;
  /** Deck names in seat order (`Ai(N)-<name>` from the header line, without the `Ai(N)-` label). */
  seats: string[];
  /**
   * Seat that took turn 1 (Forge picks it at random, seeded), from the log's `Turn: Turn 1` line; absent in
   * quiet (`-q`) output.
   */
  firstSeat?: number;
  /** Winning seat (0-based), or null for a timeout, a draw or a game whose result is missing. */
  winner: number | null;
  /**
   * Turns taken in the game (Forge's global turn counter: every player's turn counts, so 45 in a 4-player game
   * is about 11 rounds; divide before comparing with per-player goldfish turns). Exact when the game log
   * is present (the last `Turn: Turn T` line). In quiet output Forge prints only ceil(T / 2), so this is
   * 2N - 1 there (T is 2N - 1 or 2N).
   */
  turns: number;
  endReason: EndReason;
  /** Per seat: Forge's loss text (`has lost because life total reached 0`, ...) or null (winner, survivor). */
  lossReasons: (string | null)[];
  /**
   * Finishing place per seat (seat index -> 1..n, 1 = winner), read from the game log's order of knock-outs
   * (T-121b, docs/optimiser-notes.md). Tied seats share the lowest place they span; in a game nobody won the
   * survivors tie above the losers. Absent in quiet (`-q`) output and when the result could not be read.
   */
  placements?: number[];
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
  /**
   * Forge's object id of that card (`Goblin Token (434)` → 434) when the line prints one: lands, deaths, damage
   * sources, single attackers, discards, `Card (id) - …` resolves and mana sources. Casts print no id. Ids are
   * stable per card across zones within one game (a commander keeps its id through every death and recast), so they tell apart two permanents with the same name.
   */
  id?: number;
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
