/**
 * The rules engine at the shared table (T-175): `engineGame` plugs the engine and its bots into the table
 * session (`../session`), `engineDeckChecker` checks lobby decks with the real card data. See
 * docs/table-session.md.
 */
export * from "./deck";
export * from "./engine-game";
