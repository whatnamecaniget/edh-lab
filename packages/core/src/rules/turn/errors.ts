import type { Verdict } from "./types.ts";

/** Thrown by a transition the rules don't allow. `rule` is the Comprehensive Rules number that forbids it. */
export class TurnRuleError extends Error {
  readonly rule: string;
  constructor(reason: string, rule: string) {
    super(`${reason} (CR ${rule})`);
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
