/**
 * Seating and turn-order helpers (CR 101.4, 103.1, 800.4). Pure reads over TurnState.
 */
import type { PlayerId, TurnState } from "./types.ts";

export function isInGame(state: TurnState, player: PlayerId): boolean {
  return state.seats.includes(player) && !state.eliminated.includes(player);
}

/** Players still in the game, in seat order. */
export function livingPlayers(state: TurnState): PlayerId[] {
  return state.seats.filter((p) => !state.eliminated.includes(p));
}

/**
 * The next player in turn order after `player` who is still in the game (works for a player who has left too:
 * CR 800.4a, 800.4j). Returns null when nobody else is left.
 */
export function nextPlayerAfter(state: TurnState, player: PlayerId): PlayerId | null {
  const n = state.seats.length;
  const from = state.seats.indexOf(player);
  for (let k = 1; k <= n; k++) {
    const p = state.seats[(from + k) % n] as PlayerId;
    if (p !== player && isInGame(state, p)) return p;
  }
  return null;
}

/**
 * CR 101.4: active player first, then the others in turn order. If the active player has left the game
 * (CR 800.4j), the order starts with the next player in turn order.
 */
export function apnapOrder(state: TurnState): PlayerId[] {
  const n = state.seats.length;
  const from = Math.max(0, state.seats.indexOf(state.turn.active));
  const out: PlayerId[] = [];
  for (let k = 0; k < n; k++) {
    const p = state.seats[(from + k) % n] as PlayerId;
    if (isInGame(state, p)) out.push(p);
  }
  return out;
}

/** Who receives priority when "the active player" would (CR 117.3a, 117.3b, 800.4j). */
export function firstToAct(state: TurnState): PlayerId | null {
  return apnapOrder(state)[0] ?? null;
}

/** Sorts players into APNAP order (dropping any who left). */
export function inApnapOrder(state: TurnState, players: readonly PlayerId[]): PlayerId[] {
  return apnapOrder(state).filter((p) => players.includes(p));
}
