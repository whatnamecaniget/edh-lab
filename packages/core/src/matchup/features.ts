/**
 * Deck -> matchup features. Every feature is scaled as (raw - reference) / scale, so the reference deck
 * scores 0 on all of them and a weight reads as "log-strength per scale step away from a typical deck".
 *
 * Reference deck (a typical bracket-3 list, goldfished): kills on turn 9, casts its commander on turn 4,
 * hits land drops and colours by turn 4 in 60% of games, runs 8 removal, 2 counterspells, 2 sweepers,
 * 2 real tutors and 3 protection pieces.
 *
 * Goldfish features (speed, commanderSpeed, consistency) need a `GoldfishReport`; without one they take the
 * reference value and the deck is flagged `roleOnly`.
 */
import type { RolesInput } from "../rank/types.ts";
import type { GoldfishReport } from "../sim/report.ts";
import type { DeckFeatures, FeatureName, MatchupRole } from "./types.ts";

/** Tagger tags per role, in priority order for the interaction roles (a card counts in the first match). */
export const MATCHUP_ROLE_TAGS: Readonly<Record<MatchupRole, readonly string[]>> = {
  sweeper: ["boardwipe", "sweeper"],
  counterspell: ["counterspell"],
  removal: ["removal"],
  tutor: ["tutor"],
  protection: ["protects-creature"],
};

/** Interaction roles in counting priority: a sweeper tagged `removal` counts only as a sweeper. */
const INTERACTION: readonly MatchupRole[] = ["sweeper", "counterspell", "removal"];

/** Tag that marks land searchers (Cultivate) which Tagger also tags `tutor`. */
const RAMP_TAG = "ramp";

/** Per oracle id: the matchup roles and whether it is ramp. Build once from roles.json and reuse. */
export type MatchupRoleIndex = ReadonlyMap<string, { roles: ReadonlySet<MatchupRole>; ramp: boolean }>;

export function matchupRoleIndex(roles: RolesInput): MatchupRoleIndex {
  const out = new Map<string, { roles: Set<MatchupRole>; ramp: boolean }>();
  const entry = (oid: string) => {
    let e = out.get(oid);
    if (!e) {
      e = { roles: new Set(), ramp: false };
      out.set(oid, e);
    }
    return e;
  };
  for (const [role, tags] of Object.entries(MATCHUP_ROLE_TAGS) as [MatchupRole, readonly string[]][]) {
    for (const tag of tags) for (const oid of roles[tag] ?? []) entry(oid).roles.add(role);
  }
  for (const oid of roles[RAMP_TAG] ?? []) {
    const e = out.get(oid);
    if (e) e.ramp = true;
  }
  return out;
}

/** Reference values and scales; value = (raw - REF) / SCALE (for turns: (REF - raw) / SCALE, faster = higher). */
export const FEATURE_REFERENCE = {
  killTurn: { ref: 9, scale: 2 },
  commanderTurn: { ref: 4, scale: 2 },
  consistency: { ref: 0.6, scale: 0.2 },
  removal: { ref: 8, scale: 4 },
  counterspell: { ref: 2, scale: 3 },
  sweeper: { ref: 2, scale: 2 },
  tutor: { ref: 2, scale: 3 },
  protection: { ref: 3, scale: 3 },
  bracket: { ref: 3, scale: 1 },
} as const;

/** Turns are clamped to this range so one odd report cannot dominate a pod. */
const TURN_MIN = 1;
const TURN_MAX = 15;
/** Pace: 1 at a turn-6 kill or sooner, 0 at turn 14 or later; the reference deck (turn 9) is 0.625. */
const PACE_FAST = 6;
const PACE_SLOW = 14;
/** Turn at which consistency is read (on-curve land drops and all colours available). */
const CONSISTENCY_TURN = 4;

const GOLDFISH_FEATURES: readonly FeatureName[] = ["speed", "commanderSpeed", "consistency"];

export interface DeckFeatureInput {
  deck: string;
  /** Every card, commanders included. `land` keeps land searchers (Evolving Wilds) out of the tutor count. */
  cards: readonly { oid: string; qty: number; land?: boolean }[];
  /** roles.json (tag -> oracle ids) or an index built from it with `matchupRoleIndex`. */
  roles: RolesInput | MatchupRoleIndex;
  /** Commander bracket, 1-5. */
  bracket: number;
  goldfish?: GoldfishReport | null;
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

const minOrNull = (xs: readonly (number | null)[]): number | null => {
  const known = xs.filter((x): x is number => x !== null);
  return known.length === 0 ? null : Math.min(...known);
};

/** Pace for an effective kill turn (see `DeckFeatures.pace`). */
export const paceOf = (killTurn: number): number =>
  clamp((PACE_SLOW - killTurn) / (PACE_SLOW - PACE_FAST), 0, 1);

/** Pace of the reference deck, also used when an opponent has no goldfish report. */
export const REFERENCE_PACE = paceOf(FEATURE_REFERENCE.killTurn.ref);

function countRoles(cards: DeckFeatureInput["cards"], index: MatchupRoleIndex): Record<MatchupRole, number> {
  const counts: Record<MatchupRole, number> = {
    removal: 0,
    counterspell: 0,
    sweeper: 0,
    tutor: 0,
    protection: 0,
  };
  for (const c of cards) {
    const e = index.get(c.oid);
    if (!e) continue;
    const interaction = INTERACTION.find((r) => e.roles.has(r));
    if (interaction) counts[interaction] += c.qty;
    if (e.roles.has("tutor") && !e.ramp && !c.land) counts.tutor += c.qty;
    if (e.roles.has("protection")) counts.protection += c.qty;
  }
  return counts;
}

interface GoldfishInputs {
  /** Effective kill turn used for speed: the clamped median, or maxTurns + 1 when it never kills. */
  kill: number;
  commander: number;
  consistency: number;
  killTurn: number | null;
  commanderTurn: number | null;
}

function readGoldfish(g: GoldfishReport | null | undefined): GoldfishInputs | null {
  if (!g || g.games <= 0) return null;
  const never = g.maxTurns + 1;
  const killTurn = minOrNull([g.kill.median, g.combo?.median ?? null]);
  const commanderTurn = minOrNull(g.commander.median);
  const i = Math.min(CONSISTENCY_TURN, g.maxTurns) - 1;
  const onCurve = g.lands.onCurve[i]?.p;
  const colours = g.mana.allColours[i]?.p;
  if (onCurve === undefined || colours === undefined) return null;
  return {
    kill: clamp(killTurn ?? never, TURN_MIN, TURN_MAX),
    commander: clamp(commanderTurn ?? never, TURN_MIN, TURN_MAX),
    consistency: (onCurve + colours) / 2,
    killTurn,
    commanderTurn,
  };
}

const scaled = (raw: number, k: keyof typeof FEATURE_REFERENCE): number =>
  (raw - FEATURE_REFERENCE[k].ref) / FEATURE_REFERENCE[k].scale;

const fasterBy = (turn: number, k: "killTurn" | "commanderTurn"): number =>
  (FEATURE_REFERENCE[k].ref - turn) / FEATURE_REFERENCE[k].scale;

export function deckFeatures(input: DeckFeatureInput): DeckFeatures {
  const { bracket } = input;
  if (!Number.isInteger(bracket) || bracket < 1 || bracket > 5) {
    throw new Error(`deckFeatures: bracket must be a whole number 1-5, got ${bracket}`);
  }
  const index = input.roles instanceof Map ? input.roles : matchupRoleIndex(input.roles as RolesInput);
  const counts = countRoles(input.cards, index);
  const g = readGoldfish(input.goldfish);

  const values: Record<FeatureName, number> = {
    speed: g ? fasterBy(g.kill, "killTurn") : 0,
    commanderSpeed: g ? fasterBy(g.commander, "commanderTurn") : 0,
    consistency: g ? scaled(g.consistency, "consistency") : 0,
    removal: scaled(counts.removal, "removal"),
    counterspell: scaled(counts.counterspell, "counterspell"),
    sweeper: scaled(counts.sweeper, "sweeper"),
    tutor: scaled(counts.tutor, "tutor"),
    protection: scaled(counts.protection, "protection"),
    bracket: scaled(bracket, "bracket"),
  };

  return {
    deck: input.deck,
    values,
    pace: g ? paceOf(g.kill) : REFERENCE_PACE,
    interactionLoad: (counts.removal + counts.counterspell + counts.sweeper) / 10,
    roleOnly: g === null,
    missing: g ? [] : [...GOLDFISH_FEATURES],
    counts,
    goldfish: {
      killTurn: g?.killTurn ?? null,
      commanderTurn: g?.commanderTurn ?? null,
      consistency: g?.consistency ?? null,
    },
    bracket,
  };
}
