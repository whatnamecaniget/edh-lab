/**
 * Shared pod table (Phase 8): the pure model of a manually played Commander game.
 *
 * - `createTable` builds the state; `apply(state, action, actor, { allowed })` is the only way to change it.
 * - The state holds every hidden card, the shuffle seed and the undo history. It lives on the host only.
 * - The host sends each guest only that seat's `viewFor` (on join or rejoin) and then `viewDiff`s of it
 *   (`sync.ts`), never raw state and never another player's actions. Guests cannot run `apply`: they send
 *   intents, the host applies them. `allowed` is set by the host alone, never read from a guest message.
 *
 * See docs/rules/table.md.
 */
export * from "./apply.ts";
export * from "./history.ts";
export * from "./state.ts";
export * from "./sync.ts";
export * from "./types.ts";
export * from "./view.ts";
