import type { Verdict } from "./types.ts";

/**
 * Thrown by a transition the rules (or the input's shape) don't allow. `rule` is the Comprehensive Rules number
 * that forbids it, or "" for malformed input that no rule covers.
 */
export class TurnRuleError extends Error {
  readonly rule: string;
  constructor(reason: string, rule: string) {
    super(rule === "" ? reason : `${reason} (CR ${rule})`);
    this.name = "TurnRuleError";
    this.rule = rule;
  }
}

export const OK: Verdict = { ok: true };

export function no(reason: string, rule: string): Verdict {
  return { ok: false, reason, rule };
}

/** Throws the verdict's reason when it is a no. */
export function enforce(v: Verdict): void {
  if (!v.ok) throw new TurnRuleError(v.reason, v.rule);
}

/** Malformed input: a TurnRuleError with no rule number. */
export function malformed(what: string): never {
  throw new TurnRuleError(`Malformed input: ${what}`, "");
}

/**
 * An engine callback (TurnContext.isTargetLegal) threw. Passed through unchanged by the boundary guard so
 * engine bugs are never disguised as rule errors; `cause` holds the original error.
 */
export class EngineCallbackError extends Error {
  constructor(what: string, cause: unknown) {
    super(`Engine callback ${what} threw: ${cause instanceof Error ? cause.message : String(cause)}`, {
      cause,
    });
    this.name = "EngineCallbackError";
  }
}
