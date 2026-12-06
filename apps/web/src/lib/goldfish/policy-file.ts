/**
 * Reads `policy/<deckKey>.json` from `data` (written by `scripts/tune/tune.mjs`, T-113) for the goldfish page.
 * Only the whole policy is validated, on held-out games; a single setting is never shown as proven.
 */
import {
  type CommanderDeckInput,
  DEFAULT_POLICY,
  deckKey,
  describePolicy,
  POLICY_PARAMS,
  type Policy,
  type PolicyKey,
  parsePolicy,
} from "@edh-lab/core";

export interface PolicyStats {
  keyTurnMedian: number | null;
  keyTurnMean: number;
  manaSpent: number;
}

export interface PolicyInterval {
  mean: number;
  lo: number;
  hi: number;
}

export interface PolicyChange {
  key: PolicyKey;
  label: string;
  from: number;
  to: number;
}

export interface PolicyInfo {
  /** The policy the tuner published: the tuned one when `improved`, else the default. */
  policy: Policy;
  improved: boolean;
  verdict: string;
  tradeOff: string;
  games: number;
  maxTurns: number;
  before: PolicyStats;
  after: PolicyStats;
  keyTurnDifference: PolicyInterval;
  manaDifference: PolicyInterval;
  /** Settings that differ from the default, with plain labels. */
  changes: PolicyChange[];
  /** The whole policy as plain sentences. */
  rules: string[];
}

const rec = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function stats(v: unknown): PolicyStats | null {
  const d = rec(v);
  const kt = rec(d.keyTurn);
  const mean = num(kt.mean);
  const mana = num(d.manaSpent);
  if (mean === null || mana === null) return null;
  return { keyTurnMedian: num(kt.median), keyTurnMean: mean, manaSpent: mana };
}

function interval(v: unknown): PolicyInterval | null {
  const i = rec(v);
  const mean = num(i.mean);
  const lo = num(i.lo);
  const hi = num(i.hi);
  return mean === null || lo === null || hi === null ? null : { mean, lo, hi };
}

/** Parses a policy file; throws on a file that is not one (the caller shows nothing for it). */
export function parsePolicyFile(raw: unknown): PolicyInfo {
  const f = rec(raw);
  const policy = parsePolicy(f.policy);
  const h = rec(f.heldOut);
  const before = stats(h.before);
  const after = stats(h.after);
  const keyTurnDifference = interval(h.keyTurnDifference);
  const manaDifference = interval(h.manaDifference);
  const games = num(h.games);
  if (!before || !after || !keyTurnDifference || !manaDifference || games === null) {
    throw new Error("policy file: held-out numbers missing");
  }
  const changes = POLICY_PARAMS.filter((p) => policy[p.key] !== DEFAULT_POLICY[p.key]).map((p) => ({
    key: p.key,
    label: p.label,
    from: DEFAULT_POLICY[p.key],
    to: policy[p.key],
  }));
  return {
    policy,
    improved: f.improved === true && changes.length > 0,
    verdict: str(f.verdict),
    tradeOff: str(h.tradeOff),
    games,
    maxTurns: num(rec(f.objective).maxTurns) ?? 10,
    before,
    after,
    keyTurnDifference,
    manaDifference,
    changes,
    rules: describePolicy(policy),
  };
}

/** The key the tuner files this deck under: core `deckKey` of the deck as the goldfish page runs it. */
export function policyKeyFor(
  input: CommanderDeckInput,
  unmatched: readonly { name: string; qty: number }[],
): string {
  return deckKey({
    commanders: input.commanders,
    companion: input.companion,
    cards: input.cards,
    unmatched: [...unmatched],
  });
}
