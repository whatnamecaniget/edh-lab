/**
 * Why a move was refused, with the Comprehensive Rules number (T-184). The engine's refusal carries its own `cr`
 * and a plain sentence (`EngineError`): they travel with the refusal (`Outcome.cr`, `.message`) and are shown
 * first, because the engine uses one code for several rules (attack: 506.2, 508.1a, 508.1c, 508.1d, 701.15b goad,
 * 702.3b; block: 509.1a-c, 702.111b menace; cost: 118.9, 601.2h, 602.5a, 903.3d …). This table is only the
 * fallback for a refusal that arrives without a number, and holds only codes that stand for one rule. A code
 * that stands for many (`decision`) falls back to the open decision's own rule, passed in by the caller.
 */
import { errorText } from "./model";

export interface RefusalInfo {
  /** The plain sentence: the engine's own when it sent one, else the code's. */
  text: string;
  /** Comprehensive Rules number. */
  cr?: string;
  /** One short sentence on what the rule says (fallback table only; the engine's sentence already says it). */
  why?: string;
}

/** What came with the refusal, and the open decision's rule. */
export interface RefusalFacts {
  /** The engine's `cr`. */
  cr?: string | undefined;
  /** The engine's sentence. */
  message?: string | undefined;
  /** `Decision.cr` of the decision being answered. */
  decisionCr?: string | undefined;
}

/** Codes that stand for exactly one rule. */
export const REFUSAL_RULES: Readonly<Record<string, { cr: string; why: string }>> = {
  mode: {
    cr: "700.2a",
    why: "you choose the modes as you cast the spell, and a mode with no legal target can't be chosen.",
  },
  damage: {
    cr: "510.1c",
    why: "a blocked creature divides all of its combat damage among the creatures blocking it.",
  },
};

const NUMBER = /^\d{3}(\.\d{1,3}[a-z]?)?$/;

/** The refusal behind a code (`code:confirm` reads as `code`). The engine's number and sentence come first. */
export function refusalInfo(code: string, facts: RefusalFacts = {}): RefusalInfo {
  const bare = code.replace(/:confirm$/, "");
  const sent = facts.cr && NUMBER.test(facts.cr) ? facts.cr : undefined;
  const note = REFUSAL_RULES[bare];
  const cr = sent ?? note?.cr ?? facts.decisionCr;
  const text = facts.message?.trim() || errorText(code);
  const why = sent || !note ? undefined : note.why;
  return { text, ...(cr ? { cr } : {}), ...(why ? { why } : {}) };
}

/** One line for logs and alerts: the sentence, then "Rule 117.1" (and what it says, from the fallback table). */
export function refusalLine(code: string, facts: RefusalFacts = {}): string {
  const { text, cr, why } = refusalInfo(code, facts);
  if (!cr) return text;
  return why ? `${text} Rule ${cr}: ${why}` : `${text} Rule ${cr}.`;
}
