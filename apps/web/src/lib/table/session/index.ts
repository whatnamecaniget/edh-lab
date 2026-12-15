/**
 * Table session (T-143): lobby, seats and reconnect, host-authoritative sync over the relay. UI-free.
 * `createHostSession` on the host's browser, `createGuestSession` on each guest's; `tableGame` adapts the
 * T-141 table, `podDeckChecker` checks lobby decks. See protocol.ts for the wire messages.
 */
export * from "./auth";
export * from "./deck";
export * from "./game";
export * from "./guest";
export * from "./host";
export * from "./limits";
export * from "./protocol";
export * from "./store";
export * from "./table-game";
export * from "./wire";
