/**
 * What the session needs from a game. The session never looks inside the state: it passes intents to
 * `apply`, sends each seat `viewFor(seat)` (then diffs of it) and its own `prompt`, and stores `serialise()`.
 * The T-141 table implements it (`table-game.ts`), and so does the rules engine (`../engine/engine-game.ts`),
 * which adds the optional parts: seats it waits on, bots, and a vote the game holds itself (undo).
 */
import type { JsonValue } from "./wire";

/**
 * - ok: the intent changed the game.
 * - refused: `error` is the game's own code for the UI. `consent` is true when the same intent would be
 *   accepted with `allowed` (it touches another player's things): the player may ask the table for it.
 */
export type GameResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      consent: boolean;
      /** The Comprehensive Rules number the game gives for the refusal (the engine's own `cr`). */
      cr?: string;
      /** The game's own plain sentence for the refusal. */
      message?: string;
    };

/** A vote the game holds itself (the rules engine's undo): the session shows it as its request. */
export interface GameVote {
  by: number;
  label: string;
  /** Seats whose yes it needs (every player still in the game but the one asking). */
  voters: number[];
  /** Voters who said yes so far. */
  yes: number[];
}

/** A move a bot made, for the log: the intent and the bot's reason in plain words. */
export interface BotMove {
  intent: JsonValue;
  note: string;
}

/** Who is out and whether the game is over. Derived by the game; the session only reports it. */
export interface GameOutcome {
  /** Seats that have lost (CR 104.3), in seat order. */
  eliminated: number[];
  over: boolean;
  /** Seats that won, once `over` (empty for a draw). */
  winners: number[];
}

export interface GameHost {
  /** Matches `GameKind.kind`; stored with the save so a reload restores with the right kind. */
  readonly kind: string;
  /** Seats in the game, 0 to `seats - 1`. */
  readonly seats: number;
  /**
   * Applies `intent` (untrusted JSON from the wire) as `actor`. `allowed` comes from the session only:
   * after the table agreed, or at a table the host set to trusted. `host` is true only for the host session's
   * own bookkeeping (an abstention for a seat that cannot vote), never for a relayed message. Never throws.
   */
  apply(intent: unknown, actor: number, options: { allowed: boolean; host?: boolean }): GameResult;
  /** What `seat` may see; plain JSON. */
  viewFor(seat: number): JsonValue;
  /**
   * The decision the game waits for from `seat` (targets, a choice, a trigger order), or null. Sent to that
   * seat alone. The table has none; the rules engine will.
   */
  prompt(seat: number): JsonValue | null;
  /** The seat's answer to its prompt. Never throws. */
  answer(seat: number, answer: unknown): GameResult;
  outcome(): GameOutcome;
  /** Everything needed to restore the game (hidden cards and seed included): stays on the host. */
  serialise(): JsonValue;
  /** A cheap marker of the current state, for `rollback` when the session refuses a result. */
  checkpoint(): unknown;
  rollback(checkpoint: unknown): void;
  /** The intent that takes back the latest action, or null when there is none. */
  undoIntent(): JsonValue | null;
  isUndo(intent: unknown): boolean;
  /** Plain words for the event log, after `apply` accepted it. Public information only. */
  describe(intent: unknown, actor: number): string;
  /** Seats the game waits on now. Games without it wait on nobody in particular (bots never move). */
  waitingOn?(): number[];
  /** The game's own open vote, or null. */
  vote?(): GameVote | null;
  /** The intent that answers the game's vote for `seat` (abstain: the host's, for a seat that cannot answer). */
  voteIntent?(seat: number, answer: "yes" | "no" | "cancel" | "abstain"): JsonValue;
  /** How long a bot at `level` would think before its next move for `seat` (ms), or null when not its turn. */
  botDelay?(seat: number, level: string): number | null;
  /** Plays the bot's next move for `seat` (one intent, as that seat), or null when it could not. */
  botMove?(seat: number, level: string): BotMove | null;
}

/** What the host chose in the lobby. */
export interface GameSettings {
  /** One of `GameKind.ruleModes`. */
  ruleMode?: string;
  /** Decks that fail the legality check may play. */
  allowIllegal?: boolean;
}

/** A player's deck as the game needs it, from `DeckChecker`. */
export interface SeatSetup<D> {
  name: string;
  deck: D;
}

export interface GameKind<D> {
  readonly kind: string;
  /** Version of `serialise()`'s format; stored with the save. */
  readonly version: number;
  create(players: readonly SeatSetup<D>[], seed: number, settings?: GameSettings): GameHost;
  /** Rule modes the host can pick in the lobby, the default first. */
  readonly ruleModes?: readonly string[];
  /** Bot levels the host can seat in the lobby (none: no bots). */
  readonly botLevels?: readonly string[];
  /** Rule modes bots can play in (all when absent). */
  readonly botRuleModes?: readonly string[];
  /** The game from `serialise()` of this version, or null when the save does not fit. */
  restore(saved: JsonValue): GameHost | null;
  /** A save of an older version brought up to `version`, or null when it cannot be. */
  migrate?(saved: JsonValue, from: number): JsonValue | null;
}

/** A deck a player offers in the lobby: the list as text, as the pod page keeps it. */
export interface DeckOffer {
  name: string;
  text: string;
  /** Commander oracle ids picked by hand for lists that name none. */
  picks: string[];
}

export type DeckStatus = "legal" | "illegal" | "needs-commander";

export interface DeckVerdict<D> {
  status: DeckStatus;
  /** Shown to everyone in the lobby. */
  label: { name: string; commanders: string[] };
  /** What `GameKind.create` takes; null when the deck cannot be played at all. */
  payload: D | null;
}

/** Checks a deck on the host (card data lives there). Must not throw on any text. */
export type DeckChecker<D> = (offer: DeckOffer) => DeckVerdict<D>;
