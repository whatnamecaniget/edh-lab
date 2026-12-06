/**
 * Tuned goldfish policy (T-113) as facts for the guide (T-116). `policy/<deckKey>.json` on `data` holds the
 * policy the goldfish plays best with; its mulligan rule and play order go into the prompt as facts the writer
 * must not contradict, and `checkPolicyFacts` flags guide numbers that clearly disagree with the mulligan rule.
 * No file, or an unreadable one: no facts, and the guide is written and checked as before.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describePolicy, type Guide, type Policy, parsePolicy } from "@edh-lab/core";
import type { Logger } from "./log.ts";

export interface PolicyFacts {
  policy: Policy;
  /** Plain sentences (`describePolicy`). */
  rules: string[];
  /** Median turn the commander is cast or a combo fires with this policy, when the file has it. */
  keyTurn: number | null;
  /** True when the file's policy beat the default on held-out games. */
  improved: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Facts from a parsed policy file; throws when the policy in it is not valid. */
export function policyFacts(file: unknown): PolicyFacts {
  if (!isRecord(file)) throw new Error("policy file: not a JSON object");
  const policy = parsePolicy(file.policy);
  const held = isRecord(file.heldOut) ? file.heldOut : {};
  const after = isRecord(held.after) ? held.after : {};
  const kt = isRecord(after.keyTurn) ? after.keyTurn.median : null;
  return {
    policy,
    rules: describePolicy(policy),
    keyTurn: typeof kt === "number" && Number.isFinite(kt) ? kt : null,
    improved: file.improved === true,
  };
}

/** Reads `<dataDir>/policy/<deckKey>.json`; null when there is none or it cannot be used (warned). */
export function loadPolicyFacts(dataDir: string, deckKey: string, log: Logger): PolicyFacts | null {
  if (!/^[\w-]+$/.test(deckKey)) return null;
  const path = join(dataDir, "policy", `${deckKey}.json`);
  if (!existsSync(path)) return null;
  try {
    return policyFacts(JSON.parse(readFileSync(path, "utf8")));
  } catch (e) {
    log.warn(
      `policy/${deckKey}.json unusable, writing without it: ${e instanceof Error ? e.message : String(e)}`,
    );
    return null;
  }
}

/** The prompt section: facts the writer must not contradict. */
export function policyPromptLines(f: PolicyFacts | null): string[] {
  if (!f) return [];
  const p = f.policy;
  return [
    "",
    "## Tuned play policy (facts: do not contradict them)",
    "A search of the goldfish simulator found how this deck plays best. Treat these as facts; mulligan and opening-hand advice and the order of plays must agree with them, and the numbers must be the same.",
    ...f.rules.map((r) => `- ${r}`),
    `- The hand to keep has ${p.mulliganMinLands} to ${p.mulliganMaxLands} lands out of seven.`,
    ...(f.keyTurn !== null
      ? [`- With this policy the commander is cast or a combo fires by turn ${f.keyTurn} in the median game.`]
      : []),
    f.improved
      ? "- This policy beat the default play on held-out games."
      : "- The search found nothing better than the default play for this deck.",
  ];
}

const RANGE = /\b(\d)\s*(?:to|-|–|—)\s*(\d)\s+lands?\b/gi;
const LEAST = /\bat least (\d) lands?\b/gi;
const MOST = /\bat most (\d) lands?\b/gi;

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/);
}

/** Wording that makes a sentence something other than a plain "keep a seven with ..." rule. */
const NOT_PLAIN_KEEP =
  /\b(mulligan\w*|send|sent|ship|bottom\w*|six|five|four|[4-6]-card|after|or|but|unless|except|fewer|more|than|too)\b/i;

/** True only for a clear keep statement; when unsure, false (the sentence is not checked). */
function isKeepStatement(s: string): boolean {
  return /\bkeep\b/i.test(s) && !NOT_PLAIN_KEEP.test(s);
}

/**
 * Problems (one line each, in the checker's style) where the mulligan or opening-hand text states a land count
 * that clearly disagrees with the policy. Conservative: only "N to M lands", "at least N lands" and "at most N
 * lands" inside a plain keep sentence (no mulligan, send-back, bottom, smaller-hand or "or" wording); anything else is
 * never flagged.
 */
export function checkPolicyFacts(guide: Guide, f: PolicyFacts | null): string[] {
  if (!f) return [];
  const { mulliganMinLands: lo, mulliganMaxLands: hi } = f.policy;
  const out: string[] = [];
  const sections = [
    ["mulligan", guide.mulligan],
    ["openingHands", guide.openingHands],
  ] as const;
  for (const [name, paras] of sections) {
    paras.forEach((para, i) => {
      for (const s of sentences(para.text)) {
        if (!isKeepStatement(s)) continue;
        const where = `${name}[${i}].text`;
        for (const m of s.matchAll(RANGE)) {
          const a = Number(m[1]);
          const b = Number(m[2]);
          if (a !== lo || b !== hi)
            out.push(
              `${where}: says "${m[0]}" but the tuned policy keeps a seven with ${lo} to ${hi} lands; use those numbers.`,
            );
        }
        for (const m of s.matchAll(LEAST)) {
          if (Number(m[1]) !== lo)
            out.push(
              `${where}: says "${m[0]}" but the tuned policy keeps at least ${lo} lands; use that number.`,
            );
        }
        for (const m of s.matchAll(MOST)) {
          if (Number(m[1]) !== hi)
            out.push(
              `${where}: says "${m[0]}" but the tuned policy keeps at most ${hi} lands; use that number.`,
            );
        }
      }
    });
  }
  return out;
}
