/**
 * The goldfish engine's play decisions as a small JSON `Policy` (T-113): when to keep an opening hand, which
 * land to play, which spells go first, when single-use mana is held back, and what to discard. Every field
 * is a small integer with a fixed range (`POLICY_PARAMS`), so a search can step through it and a policy
 * file stays readable. `DEFAULT_POLICY` is exactly the engine's fixed behaviour before T-113: a game played
 * with it is identical, card for card, to one played without a policy.
 *
 * The mulligan fields become the game's `MulliganRule` (`withPolicy`); the others are read by the engine
 * (`createGameState(deck, opts, policy)`). Only decisions are tunable, never rules: the free first mulligan
 * (CR 103.5c), the hand size and the land drops stay as the options and the rules say.
 */
import { DEFAULT_MULLIGAN } from "./mulligan.ts";
import type { GoldfishOptions, MulliganRule } from "./types.ts";

export interface Policy {
  /** Keep only with at least this many lands in the seven (London mulligan, CR 103.5). */
  mulliganMinLands: number;
  /** Keep only with at most this many lands in the seven. */
  mulliganMaxLands: number;
  /** Keep only with at least this many nonland cards of mana value at most the hand's lands + 1 (0 = off). */
  mulliganMinPlays: number;
  /** Mulligans allowed, the free one included; the last allowed hand is always kept. */
  mulliganMax: number;
  /** When bottoming: a land goes while the hand has more lands than this, else the most expensive spell. */
  mulliganBottomLandsAbove: number;
  /**
   * Tapped or untapped land when both add the same: 0 tapped when this turn's mana is not needed, else
   * untapped; 1 always untapped first; 2 always tapped first.
   */
  landTapped: number;
  /** 1: a land adding a missing colour comes first, then tapped or untapped; 0: tapped or untapped first. */
  landColoursFirst: number;
  /**
   * Ramp: 0 cast as the spending plan says (most mana spent this turn); 1 every ramp card that can be paid
   * goes first, after the commander; 2 ramp goes first, before the commander too.
   */
  rampFirst: number;
  /** 1: card draw that can be paid is cast before other spells (after ramp and the commander). */
  drawFirst: number;
  /** 0: among plans that spend the same mana, the higher mana value spells go first; 1: the cheaper ones. */
  cheapFirst: number;
  /**
   * 1: while a commander is in the command zone, or the deck has combos and none has been assembled yet,
   * single-use mana (Treasures, Lotus Petal, rituals) is held for commanders and combo pieces, and a ritual
   * is cast only when it lets one of those be cast; after that, and with 0, it is spent on any spell.
   */
  holdOnceMana: number;
  /** Cleanup discard: a land goes first while the hand has more lands than this (CR 514.1). */
  discardLandsAbove: number;
}

export type PolicyKey = keyof Policy;

export interface PolicyParam {
  key: PolicyKey;
  min: number;
  max: number;
  /** Plain words for reports and the guide. */
  label: string;
}

/** Every tunable decision with its range (12 parameters; the card asks for under 20). */
export const POLICY_PARAMS: readonly PolicyParam[] = [
  { key: "mulliganMinLands", min: 0, max: 4, label: "fewest lands to keep" },
  { key: "mulliganMaxLands", min: 3, max: 7, label: "most lands to keep" },
  { key: "mulliganMinPlays", min: 0, max: 3, label: "cheap spells needed to keep" },
  { key: "mulliganMax", min: 0, max: 4, label: "mulligans allowed (free one included)" },
  { key: "mulliganBottomLandsAbove", min: 1, max: 5, label: "bottom a land while lands in hand exceed" },
  { key: "landTapped", min: 0, max: 2, label: "tapped or untapped land first" },
  { key: "landColoursFirst", min: 0, max: 1, label: "missing colour before tapped or untapped" },
  { key: "rampFirst", min: 0, max: 2, label: "ramp first" },
  { key: "drawFirst", min: 0, max: 1, label: "card draw first" },
  { key: "cheapFirst", min: 0, max: 1, label: "cheaper spells first" },
  {
    key: "holdOnceMana",
    min: 0,
    max: 1,
    label: "hold single-use mana until the commander is cast or a combo assembled",
  },
  { key: "discardLandsAbove", min: 1, max: 4, label: "discard a land while lands in hand exceed" },
];

/** Today's behaviour: the engine's fixed policy and the default mulligan rule. */
export const DEFAULT_POLICY: Readonly<Policy> = Object.freeze({
  mulliganMinLands: DEFAULT_MULLIGAN.minLands,
  mulliganMaxLands: DEFAULT_MULLIGAN.maxLands,
  mulliganMinPlays: 0,
  mulliganMax: DEFAULT_MULLIGAN.maxMulligans,
  mulliganBottomLandsAbove: DEFAULT_MULLIGAN.bottomLandsAbove,
  landTapped: 0,
  landColoursFirst: 1,
  rampFirst: 0,
  drawFirst: 0,
  cheapFirst: 0,
  holdOnceMana: 0,
  discardLandsAbove: 2,
});

const clampInt = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(v)));

/** Clamps every field into its range (rounded) and keeps fewest lands to keep at most the most lands. */
export function normalisePolicy(p: Readonly<Policy>): Policy {
  const out = { ...DEFAULT_POLICY };
  for (const { key, min, max } of POLICY_PARAMS) {
    const v = p[key];
    out[key] = Number.isFinite(v) ? clampInt(v, min, max) : DEFAULT_POLICY[key];
  }
  if (out.mulliganMinLands > out.mulliganMaxLands) {
    const lo = out.mulliganMaxLands;
    out.mulliganMaxLands = out.mulliganMinLands;
    out.mulliganMinLands = lo;
  }
  return out;
}

/**
 * Reads a policy from JSON: fields missing take their default; a field of the wrong type, out of its range,
 * or unknown is an error (a policy file is never silently changed).
 */
export function parsePolicy(v: unknown): Policy {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("policy: not a JSON object");
  const rec = v as Record<string, unknown>;
  const known = new Set<string>(POLICY_PARAMS.map((p) => p.key));
  const unknown = Object.keys(rec).filter((k) => !known.has(k));
  if (unknown.length > 0) throw new Error(`policy: unknown field(s) ${unknown.join(", ")}`);
  const out = { ...DEFAULT_POLICY };
  for (const { key, min, max } of POLICY_PARAMS) {
    const x = rec[key];
    if (x === undefined) continue;
    if (typeof x !== "number" || !Number.isInteger(x) || x < min || x > max) {
      throw new Error(`policy: ${key} must be a whole number from ${min} to ${max}`);
    }
    out[key] = x;
  }
  if (out.mulliganMinLands > out.mulliganMaxLands) {
    throw new Error("policy: mulliganMinLands is above mulliganMaxLands");
  }
  return out;
}

/** The mulligan rule a policy plays with; `freeFirst` is a rule (CR 103.5c), not a decision. */
export function policyMulligan(p: Readonly<Policy>, freeFirst: boolean): MulliganRule {
  return {
    minLands: p.mulliganMinLands,
    maxLands: p.mulliganMaxLands,
    maxMulligans: p.mulliganMax,
    freeFirst,
    bottomLandsAbove: p.mulliganBottomLandsAbove,
    minPlays: p.mulliganMinPlays,
  };
}

/** Options with the policy's mulligan rule (the rest of the policy goes to `createGameState`). */
export function withPolicy(opts: GoldfishOptions, p: Readonly<Policy>): GoldfishOptions {
  return { ...opts, mulligan: policyMulligan(p, opts.mulligan.freeFirst) };
}

/** A stable string for a policy (its values in `POLICY_PARAMS` order). */
export function policyKey(p: Readonly<Policy>): string {
  return POLICY_PARAMS.map(({ key }) => p[key]).join(",");
}

/** The fields that differ from `DEFAULT_POLICY`. */
export function changedParams(p: Readonly<Policy>): PolicyKey[] {
  return POLICY_PARAMS.filter(({ key }) => p[key] !== DEFAULT_POLICY[key]).map(({ key }) => key);
}

const LAND_TAPPED = [
  "a tapped land when this turn's mana is not needed, else an untapped one",
  "an untapped land first",
  "a tapped land first",
];
const RAMP = ["as the spending plan says", "first, after the commander", "first, even before the commander"];

/** The policy in plain sentences (for the play guide and the goldfish page). */
export function describePolicy(p: Readonly<Policy>): string[] {
  const plays =
    p.mulliganMinPlays > 0
      ? `, and at least ${p.mulliganMinPlays} nonland card${p.mulliganMinPlays === 1 ? "" : "s"} costing at most the lands + 1`
      : "";
  return [
    `Keep a seven with ${p.mulliganMinLands} to ${p.mulliganMaxLands} lands${plays}; mulligan at most ${p.mulliganMax} times (the free one included).`,
    `When bottoming, a land goes while more than ${p.mulliganBottomLandsAbove} lands are in hand, else the most expensive spell.`,
    `Land drop: ${p.landColoursFirst ? "a land adding a missing colour first, then " : ""}${LAND_TAPPED[p.landTapped] ?? LAND_TAPPED[0]}.`,
    `Ramp: ${RAMP[p.rampFirst] ?? RAMP[0]}; card draw ${p.drawFirst ? "first" : "as the spending plan says"}; ${p.cheapFirst ? "cheaper" : "more expensive"} spells first when the mana spent is the same.`,
    p.holdOnceMana
      ? "While the commander is in the command zone (in a deck with combos: also until a combo is assembled), Treasures, Lotus Petal and rituals are held for the commander and combo pieces; after that they are spent on any spell."
      : "Treasures, Lotus Petal and rituals are spent on any spell.",
    `Cleanup: discard a land while more than ${p.discardLandsAbove} are in hand.`,
  ];
}
