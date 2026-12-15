/**
 * Boundary guards: every public function first checks that its state argument is a well-formed TurnState
 * (deep shape check), then runs. Arguments are validated inside each function, so any input throws a
 * TurnRuleError. Nothing is caught here: an engine callback's error surfaces as EngineCallbackError and any
 * other error is a bug in this module, never disguised as a rule error.
 */
import type { TurnState } from "./types.ts";
import { assertState } from "./validate.ts";

/** Plain functions validate their own arguments; kept as a marker of the public boundary. */
export function guard<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  return fn;
}

/** Checks the first argument is a well-formed TurnState, then calls fn. */
export function guardState<A extends unknown[], R>(
  fn: (state: TurnState, ...args: A) => R,
): (state: TurnState, ...args: A) => R {
  return (state: TurnState, ...args: A): R => {
    assertState(state);
    return fn(state, ...args);
  };
}
