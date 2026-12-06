/**
 * Ask, check, retry: the writer's answer is parsed (`parseGuide`) and checked against the deck (`checkGuide`);
 * on any problem the writer is asked again with the problems listed, at most MAX_ATTEMPTS times in all.
 */
import {
  type CommanderDeckInput,
  checkGuide,
  formatGuideIssues,
  type Guide,
  type GuideCheck,
  parseGuide,
} from "@edh-lab/core";
import { extractJson } from "./json.ts";
import type { Logger } from "./log.ts";
import { checkPolicyFacts, type PolicyFacts } from "./policy.ts";
import { retryPrompt } from "./prompt.ts";
import type { GuideWriter } from "./writer.ts";

/** One first try and two retries. */
export const MAX_ATTEMPTS = 3;

export interface GenerateInput {
  writer: GuideWriter;
  prompt: string;
  deck: CommanderDeckInput;
  oracleNames: readonly string[];
  log: Logger;
  maxAttempts?: number;
  /** Tuned policy facts the guide must agree with (T-116). */
  policy?: PolicyFacts | null;
  /** Prefix for log lines, e.g. the deck name. */
  label?: string;
}

export type GenerateResult =
  | { ok: true; guide: Guide; check: GuideCheck; attempts: number }
  | { ok: false; attempts: number; problems: string[] };

type Judged = { ok: true; guide: Guide; check: GuideCheck } | { ok: false; problems: string[] };

/** Parses and checks one answer. */
export function judgeAnswer(
  answer: string,
  deck: CommanderDeckInput,
  oracleNames: readonly string[],
  policy: PolicyFacts | null = null,
): Judged {
  const json = extractJson(answer);
  if (!json.ok) return { ok: false, problems: [json.error] };
  const parsed = parseGuide(json.value);
  if (!parsed.ok) return { ok: false, problems: parsed.errors };
  const check = checkGuide(parsed.guide, deck, oracleNames);
  const problems = [
    ...(check.ok ? [] : formatGuideIssues(check.issues)),
    ...checkPolicyFacts(parsed.guide, policy),
  ];
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, guide: parsed.guide, check };
}

export async function generateGuide(i: GenerateInput): Promise<GenerateResult> {
  const max = i.maxAttempts ?? MAX_ATTEMPTS;
  const label = i.label ? `${i.label}: ` : "";
  let prompt = i.prompt;
  let problems: string[] = [];
  for (let attempt = 1; attempt <= max; attempt++) {
    const answer = await i.writer.write(prompt);
    const judged = judgeAnswer(answer, i.deck, i.oracleNames, i.policy ?? null);
    if (judged.ok) {
      i.log.info(`${label}attempt ${attempt}: guide accepted (${judged.check.cards.length} cards named)`);
      return { ok: true, guide: judged.guide, check: judged.check, attempts: attempt };
    }
    problems = judged.problems;
    i.log.warn(`${label}attempt ${attempt}: ${problems.length} problem(s): ${problems.join(" | ")}`);
    prompt = retryPrompt(i.prompt, answer, problems);
  }
  return { ok: false, attempts: max, problems };
}
