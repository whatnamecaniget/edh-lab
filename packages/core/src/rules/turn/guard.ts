/**
 * Boundary guards: every public function checks the state's shape first and turns any unexpected failure into a
 * TurnRuleError, so a malformed relay message can never surface as a TypeError.
 */
import { TurnRuleError } from "./errors.ts";
import type { TurnState } from "./types.ts";
import { assertState } from "./validate.ts";

function rethrow(e: unknown): never {
  if (e instanceof TurnRuleError) throw e;
  throw new TurnRuleError(`Malformed input (${e instanceof Error ? e.message : String(e)})`, "");
}

/** Wraps a function so it throws only TurnRuleError. */
export function guard<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  return (...args: A): R => {
    try {
      return fn(...args);
    } catch (e) {
      return rethrow(e);
    }
  };
}

/** Like guard, and checks the first argument is a TurnState. */
export function guardState<A extends unknown[], R>(
  fn: (state: TurnState, ...args: A) => R,
): (state: TurnState, ...args: A) => R {
  return (state: TurnState, ...args: A): R => {
    try {
      assertState(state);
      return fn(state, ...args);
    } catch (e) {
      return rethrow(e);
    }
  };
}
