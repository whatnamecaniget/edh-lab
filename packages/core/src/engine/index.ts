/**
 * The rules engine (T-171): an authoritative, deterministic, JSON-serialisable Commander game for 2-8 players
 * that enforces the rules by default and falls back to manual windows where card text isn't automated.
 * See docs/rules/engine.md.
 *
 * Host loop: `createGame` → for each intent from a seat `submit(state, intent, seat)` → send every seat
 * `engineDiff(previousView, viewForSeat(next, seat))`.
 */

export * as bots from "./bots/index.ts";
export { createGame } from "./game.ts";
export { parseIntent } from "./intents.ts";
export type {
  Ability,
  AbilityRuntime,
  DecisionDraft,
  EventDraft,
  Resolution,
  RuntimeKit,
  TriggerEvent,
  TriggerInstance,
} from "./runtime.ts";
export { defaultAbilities, defaultRuntime } from "./runtime.ts";
export { effectsRuntime } from "./runtime-effects.ts";
export { type SubmitOptions, submit } from "./submit.ts";
export type * from "./types.ts";
export { DEFAULT_STOPS, ENGINE_ERRORS } from "./types.ts";
export { applyEngineDiff, engineDiff, legalIntents, pendingActors, viewForSeat } from "./view.ts";
