/**
 * Plain, JSON-serialisable types for game setup (CR 103, 903.5-903.7): seating, commander zone, opening
 * hands, mulligans, pregame actions, and leaving the game. Nothing here is a class or holds a function,
 * so a state can go over a relay and into IndexedDB unchanged.
 */
import type { PairRoute } from "../../commander.ts";
import type { CommanderDeckInput } from "../../deck.ts";

/** One physical card in a game. `id` is unique within the game; `oid` is the Scryfall oracle_id. */
export interface CardRef {
  id: string;
  oid: string;
  name: string;
  /** Scryfall printing id, if the table knows it (passthrough for card images). */
  printingId?: string;
}

/**
 * Why a card is in the command zone. "commander" is a lone commander, or the non-Background half of a
 * Choose a Background pair, or the Doctor in a Doctor's companion pair. Partner pairs are both "partner".
 */
export type SetupCommanderRole = "commander" | "partner" | "background" | "doctors_companion";

/** A commander in the command zone. `castCount` feeds the commander tax (CR 903.8). */
export interface SetupCommandEntry extends CardRef {
  role: SetupCommanderRole;
  castCount: number;
}

export type SetupPlayerStatus = "active" | "conceded" | "left";

export interface SetupPlayer {
  /** Index in the seating order the game was created with (never changes). */
  seat: number;
  /** Stable player id from the seat input. */
  id: string;
  name: string;
  /** CR 903.7: 40 at the start of a Commander game. */
  life: number;
  /** Index 0 is the top card. */
  library: CardRef[];
  hand: CardRef[];
  command: SetupCommandEntry[];
  battlefield: CardRef[];
  exile: CardRef[];
  /** Companion, outside the game until paid for (CR 702.139a). Never in the library or command zone. */
  companion: CardRef | null;
  /** How the commanders were paired (CR 702.124), null for a single commander. */
  pairing: PairRoute | null;
  /** Combined commander colour identity (CR 903.4), WUBRG order. */
  colourIdentity: string;
  /** Mulligans taken so far. */
  mulligans: number;
  /** Library shuffles so far; the stream index of the next shuffle. */
  shuffles: number;
  /** True once this player has kept their opening hand. */
  kept: boolean;
  /** Cards revealed from the opening hand by a pregame action (Chancellor cycle). */
  revealed: string[];
  status: SetupPlayerStatus;
}

export type PregameKind =
  /** "you may begin the game with it on the battlefield" (Leyline cycle, Gemstone Caverns). */
  | "begin_on_battlefield"
  /** "you may reveal this card from your opening hand" (Chancellor cycle). The card stays in hand. */
  | "reveal_opening_hand"
  /** "Any time you could mulligan and this card is in your hand" (Serum Powder). Manual. */
  | "mulligan_alternative"
  /** Other opening-hand text the module does not model; the table resolves it by hand. */
  | "manual";

/** Data describing a card's opening-hand ability. Detected from oracle text; see `detectPregameHook`. */
export interface PregameHook {
  oid: string;
  name: string;
  kind: PregameKind;
  text: string;
  /** Only available to players who are not the starting player (Gemstone Caverns). */
  notStartingPlayer?: boolean;
  /** Cards that must be exiled from hand when this is used (Gemstone Caverns: 1). */
  exileFromHand?: number;
  /** Counters the card enters with when begun on the battlefield. */
  counters?: Record<string, number>;
}

/** A hook that applies to a specific card in a specific hand. */
export interface PregameOption extends PregameHook {
  cardId: string;
}

export type SetupPhase = "mulligan" | "pregame" | "ready" | "ended";

export type SetupEvent =
  | { type: "starting_player"; seat: number; chosen: boolean }
  | { type: "mulligan"; seat: number; round: number; number: number; free: boolean }
  | { type: "keep"; seat: number; round: number; bottomed: number }
  | { type: "pregame"; seat: number; played: string[]; exiled: string[] }
  | { type: "pregame_pass"; seat: number }
  | { type: "concede"; seat: number }
  | { type: "leave"; seat: number }
  | { type: "winner"; seat: number };

export interface SetupMulliganRound {
  /** 1-based number of the current deciding round. */
  round: number;
  /** Seats still to decide this round, in turn order. The first one acts. */
  queue: number[];
  /** Seats that chose to mulligan this round; they redraw when the round closes. */
  mulliganing: number[];
}

/** Everything the table needs between "players sit down" and "turn 1 begins". */
export interface GameSetup {
  version: 1;
  /** 1 for the first game; `restartSetup` increments it. */
  gameNumber: number;
  seed: number;
  /** Seat that takes the first turn (CR 103.1). */
  startingSeat: number;
  /** Active seats in turn order starting with the starting player (CR 103.1); a player who leaves is removed (CR 800.4a). */
  turnOrder: number[];
  players: SetupPlayer[];
  phase: SetupPhase;
  mulligan: SetupMulliganRound;
  /** Seats still to take (or pass) pregame actions, in turn order (CR 103.6). */
  pregameQueue: number[];
  /** Opening-hand abilities, by oracle_id, for every card in every deck. */
  hooks: Record<string, PregameHook>;
  /** Mulligans that cost nothing: 1 in multiplayer, 0 in a two-player game (CR 103.5c). */
  freeMulligans: number;
  /** In a two-player game the starting player skips their first draw (CR 103.8a); not in multiplayer. */
  startingPlayerSkipsFirstDraw: boolean;
  events: SetupEvent[];
  winner: number | null;
  /** Deck snapshots, kept so `restartSetup` can rebuild the same pod. */
  rosters: SetupRoster[];
}

/** What is needed to rebuild a player's zones from scratch. */
export interface SetupRoster {
  id: string;
  name: string;
  commanders: { oid: string; name: string; role: SetupCommanderRole }[];
  pairing: PairRoute | null;
  /** The library contents (not the commanders), in deck-list order, before shuffling. */
  library: { oid: string; name: string; qty: number }[];
  companion: { oid: string; name: string } | null;
  colourIdentity: string;
}

/** A player joining the pod. */
export interface SetupSeatInput {
  id: string;
  name: string;
  deck: CommanderDeckInput;
}

export type SetupAction =
  | { type: "mulligan"; seat: number }
  /** `bottom`: card ids to put on the bottom of the library, in order (the last is the very bottom). */
  | { type: "keep"; seat: number; bottom?: string[] }
  /** Empty `play` passes. `exile` is the cards exiled from hand to pay for an ability. */
  | { type: "pregame"; seat: number; play: { cardId: string; exile?: string[] }[] }
  | { type: "concede"; seat: number }
  | { type: "leave"; seat: number };

export type SetupActionResult = { ok: true; state: GameSetup } | { ok: false; error: string };
