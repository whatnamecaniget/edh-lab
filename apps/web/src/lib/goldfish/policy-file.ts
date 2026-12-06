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
  /** The setting in plain words: "<lead>: <value> (default: <was>)", e.g. "Ramp: first, even before the commander". */
  lead: string;
  value: string;
  was: string;
}

export interface PolicyInfo {
  /** The policy the tuner published: the tuned one when `improved`, else the default. */
  policy: Policy;
  improved: boolean;
  tradeOff: string;
  games: number;
  maxTurns: number;
  /** Opponents the tuner played against; null when the file does not say. */
  opponents: number | null;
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

const LAND_TAPPED = [
  "a tapped land when this turn's mana is not needed, else an untapped one",
  "an untapped land first",
  "a tapped land first",
];
const RAMP = ["as the spending plan says", "first, after the commander", "first, even before the commander"];
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** One setting in plain words (the same wording as `describePolicy`): a lead and its value. */
export function settingText(key: PolicyKey, v: number): { lead: string; value: string } {
  const on = (yes: string, no: string): string => (v ? yes : no);
  switch (key) {
    case "mulliganMinLands":
      return { lead: "Keep a seven only with at least", value: plural(v, "land", "lands") };
    case "mulliganMaxLands":
      return { lead: "Keep a seven only with at most", value: plural(v, "land", "lands") };
    case "mulliganMinPlays":
      return {
        lead: "Cheap spells needed to keep a seven (costing at most the lands + 1)",
        value: v > 0 ? String(v) : "none",
      };
    case "mulliganMax":
      return { lead: "Mulligans allowed (the free one included)", value: String(v) };
    case "mulliganBottomLandsAbove":
      return {
        lead: "When bottoming, a land goes while more than this many lands are in hand",
        value: String(v),
      };
    case "landTapped":
      return { lead: "Land drop", value: LAND_TAPPED[v] ?? LAND_TAPPED[0] ?? "" };
    case "landColoursFirst":
      return { lead: "Land drop, missing colour", value: on("comes first", "does not come first") };
    case "rampFirst":
      return { lead: "Ramp", value: RAMP[v] ?? RAMP[0] ?? "" };
    case "drawFirst":
      return { lead: "Card draw", value: on("first", "as the spending plan says") };
    case "cheapFirst":
      return {
        lead: "When the mana spent is the same",
        value: on("cheaper spells first", "more expensive spells first"),
      };
    case "holdOnceMana":
      return {
        lead: "Treasures, Lotus Petal and rituals",
        value: on("held for the commander and combo pieces", "spent on any spell"),
      };
    case "discardLandsAbove":
      return { lead: "Cleanup: discard a land while more than this many are in hand", value: String(v) };
  }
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
    lead: settingText(p.key, policy[p.key]).lead,
    value: settingText(p.key, policy[p.key]).value,
    was: settingText(p.key, DEFAULT_POLICY[p.key]).value,
  }));
  return {
    policy,
    improved: f.improved === true && changes.length > 0,
    tradeOff: str(h.tradeOff),
    games,
    maxTurns: num(rec(f.objective).maxTurns) ?? 10,
    opponents: num(rec(f.options).opponents),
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
