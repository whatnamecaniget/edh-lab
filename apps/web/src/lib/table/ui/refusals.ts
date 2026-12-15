/**
 * Why a move was refused, with the Comprehensive Rules number (T-184). The engine's refusals reach the screen
 * as a code (the session passes nothing else), so the rule is looked up by code here. The engine's own message
 * and `cr` are richer (they name the exact check); when core sends its numbers along, use them first and keep
 * this table as the fallback. Codes that stand for several rules (`decision`) carry none: the open decision
 * has its own (`Decision.cr`), which the caller passes in.
 */
import { errorText } from "./model";

export interface RefusalInfo {
  /** The plain sentence (same words as `errorText`). */
  text: string;
  /** Comprehensive Rules number, when the code stands for one rule. */
  cr?: string;
  /** One short sentence on what the rule says. */
  why?: string;
}

interface RuleNote {
  cr?: string;
  why: string;
}

/** Engine refusal codes that stand for one rule, with what it means for the player. */
export const REFUSAL_RULES: Readonly<Record<string, RuleNote | undefined>> = {
  "no-priority": {
    cr: "117.1",
    why: "only the player with priority can cast spells or activate abilities, so wait until it is yours.",
  },
  timing: {
    cr: "117.1a",
    why: "sorcery-speed spells and abilities need your main phase with an empty stack; instants can go any time you have priority.",
  },
  "land-drop": {
    cr: "305.2",
    why: "you can play one land a turn unless an effect lets you play more.",
  },
  cost: {
    cr: "601.2h",
    why: "a spell or ability needs its whole cost paid, mana included; partial payments are not allowed.",
  },
  target: {
    cr: "601.2c",
    why: "each target must be a legal choice for the spell or ability when you cast or activate it.",
  },
  mode: {
    cr: "700.2a",
    why: "you choose the modes as you cast the spell, and a mode with no legal target can't be chosen.",
  },
  attack: {
    cr: "508.1a",
    why: "only untapped creatures you control, with haste or under your control since your turn began, can attack.",
  },
  block: {
    cr: "509.1a",
    why: "only untapped creatures you control can block, and only creatures attacking you or your planeswalkers.",
  },
  damage: {
    cr: "510.1c",
    why: "a blocked creature divides all of its combat damage among the creatures blocking it.",
  },
  decision: undefined,
};

/** The refusal behind a code (`code:confirm` reads as `code`); `fallbackCr` is the open decision's own rule. */
export function refusalInfo(code: string, fallbackCr?: string): RefusalInfo {
  const bare = code.replace(/:confirm$/, "");
  const note = REFUSAL_RULES[bare];
  const cr = note?.cr ?? fallbackCr;
  return {
    text: errorText(code),
    ...(cr ? { cr } : {}),
    ...(note?.why ? { why: note.why } : {}),
  };
}

/** One line for logs and alerts: the sentence, then "Rule 117.1: ..." when the refusal has one. */
export function refusalLine(code: string, fallbackCr?: string): string {
  const { text, cr, why } = refusalInfo(code, fallbackCr);
  if (!cr) return text;
  return why ? `${text} Rule ${cr}: ${why}` : `${text} Rule ${cr}.`;
}
