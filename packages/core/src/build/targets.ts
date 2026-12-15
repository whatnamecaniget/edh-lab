/**
 * Default deck targets for the builder: roles (as Scryfall Tagger tags, see packages/data roles.ts), land
 * count and mana curve. All soft except the land count, which the builder meets when it can.
 */
import type { CompactCard } from "../card.ts";
import { manaKind, nonUntappingRock } from "./mana.ts";
import type { BuildRole, BuildTargets, ResolvedTargets, RoleTarget } from "./types.ts";

/** Roles in the order the builder fills their minimums. */
export const BUILD_ROLES: readonly BuildRole[] = [
  "ramp",
  "removal",
  "draw",
  "wipe",
  "protection",
  "tutor",
  "wincon",
];

/** Tagger tags per role (slugs from roles.json; `protects-creature` is Tagger's protection tag). */
export const DEFAULT_ROLE_TAGS: Readonly<Record<BuildRole, readonly string[]>> = {
  ramp: ["ramp", "mana-rock", "mana-dork"],
  draw: ["draw", "card-advantage"],
  removal: ["removal"],
  wipe: ["boardwipe", "sweeper"],
  tutor: ["tutor"],
  protection: ["protects-creature"],
  wincon: ["win-condition"],
};

export const DEFAULT_ROLE_TARGETS: Readonly<Record<BuildRole, RoleTarget>> = {
  ramp: { min: 10, max: 16 },
  draw: { min: 10, max: 16 },
  removal: { min: 8, max: 14 },
  wipe: { min: 2, max: 5 },
  tutor: { min: 1, max: 5 },
  protection: { min: 2, max: 6 },
  // Tagger's `win-condition` holds only alternate-win cards (~60), so it is informational by default.
  wincon: { min: 0, max: 8 },
};

/** Land count of the first pass; the builder then sets it from the spells (landsFor) unless the caller set one. */
export const DEFAULT_LANDS = 37;
/** Fewest and most lands landsFor gives. */
export const MIN_LANDS = 32;
export const MAX_LANDS = 40;
/** Mana value up to which a ramp or draw card counts as cheap in landsFor. */
export const CHEAP_MV = 2;

/**
 * Lands for a 99-card deck (T-173), Frank Karsten's regression for Commander ("How many lands do you need in
 * your Commander deck?", 2022): 31.42 + 3.13 × average mana value of the spells − 0.28 × cheap ramp and card
 * draw (mana value CHEAP_MV or less), rounded and held to MIN_LANDS..MAX_LANDS.
 */
export function landsFor(averageMv: number, cheapRampDraw: number): number {
  const raw = 31.42 + 3.13 * (Number.isFinite(averageMv) ? averageMv : 3) - 0.28 * Math.max(0, cheapRampDraw);
  return Math.min(MAX_LANDS, Math.max(MIN_LANDS, Math.round(raw)));
}

/** Fewest basic lands a deck keeps, builder and upgrader alike (T-173): this, or BASIC_SHARE of the lands. */
export const MIN_BASICS = 10;
export const BASIC_SHARE = 0.25;

/**
 * The floor of basic lands for a land target, shared by the builder's first pass (no nonbasic land takes the
 * deck below it) and the upgrader (no land swap does): MIN_BASICS or a quarter of the lands, if more.
 */
export const basicFloor = (landTarget: number): number =>
  Math.min(landTarget, Math.max(MIN_BASICS, Math.ceil(BASIC_SHARE * landTarget)));

/**
 * Tagger's `tutor` tag also covers land searchers (Cultivate, Farseek, Evolving Wilds). A card that is a
 * land or also has `ramp` does not count as a tutor, so those never use up the tutor cap. With `card`
 * (and its oracle text known), `ramp` leaves cards known not to make lasting mana (mana.ts): altars, Mana
 * Drain, rituals, one-shot Treasure and Path to Exile neither fill the ramp minimum nor use up its cap. Rocks
 * that do not untap (Mana Vault, Grim and Basalt Monolith) keep it (T-152): their first turn is real
 * acceleration, though they are no lasting source. A card the goldfish cannot read keeps the tag (T-149);
 * only a mana source fills the ramp minimum (build.ts).
 */
export function cleanRoles(roles: readonly BuildRole[], land: boolean, card?: CompactCard): BuildRole[] {
  let out = land || roles.includes("ramp") ? roles.filter((r) => r !== "tutor") : [...roles];
  if (card && !land && card.text !== "" && out.includes("ramp") && !rampCounts(card)) {
    out = out.filter((r) => r !== "ramp");
  }
  return out;
}

/** Counts toward the ramp role: anything but a card known not to make lasting mana, and rocks that do not untap. */
export const rampCounts = (card: CompactCard): boolean =>
  manaKind(card) !== "burst" || nonUntappingRock(card);

/** How much a fully eased budget (budgetEase 1) raises a role's maximum. */
export const EASED_ROLE_MAX: Readonly<Partial<Record<BuildRole, number>>> = { ramp: 4, tutor: 2 };

/**
 * Targets with the ramp and tutor maximums raised by `ease` (0..1, see budgetEase): a big budget buys fast
 * mana and tutors without running into the caps. A maximum the caller set is kept.
 */
export function easeTargets(t: ResolvedTargets, given: BuildTargets, ease: number): ResolvedTargets {
  if (!(ease > 0)) return t;
  const roles = { ...t.roles };
  for (const role of BUILD_ROLES) {
    const extra = EASED_ROLE_MAX[role];
    if (!extra || given.roles?.[role]?.max !== undefined) continue;
    roles[role] = { ...roles[role], max: roles[role].max + Math.round(extra * Math.min(1, ease)) };
  }
  return { ...t, roles };
}

/** Share of nonland cards at MV 0..6 and 7+. */
export const DEFAULT_CURVE: readonly number[] = [0.02, 0.1, 0.24, 0.22, 0.17, 0.11, 0.08, 0.06];

export const CURVE_BUCKETS = 8;

const wholeNumber = (v: number | undefined, fallback: number, max = Number.POSITIVE_INFINITY): number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.floor(v)) : fallback;

/** Curve bucket of a mana value: 0..6, or 7 for 7 and more. */
export const curveBucket = (mv: number): number =>
  Math.min(CURVE_BUCKETS - 1, Math.max(0, Math.floor(Number.isFinite(mv) ? mv : 0)));

function resolveCurve(curve: readonly number[] | undefined): readonly number[] {
  if (!curve || curve.length !== CURVE_BUCKETS) return DEFAULT_CURVE;
  if (!curve.every((x) => Number.isFinite(x) && x >= 0)) return DEFAULT_CURVE;
  const sum = curve.reduce((a, b) => a + b, 0);
  return sum > 0 ? curve.map((x) => x / sum) : DEFAULT_CURVE;
}

/**
 * Targets with defaults filled in, for a deck with `slots` cards besides the commanders (99, or 98 with
 * two). Bad values fall back to the defaults; a max below its min is raised to the min.
 */
export function resolveTargets(targets: BuildTargets, slots: number): ResolvedTargets {
  const lands = wholeNumber(targets.lands, Math.min(DEFAULT_LANDS, slots), slots);
  const roles = {} as Record<BuildRole, RoleTarget>;
  for (const role of BUILD_ROLES) {
    const d = DEFAULT_ROLE_TARGETS[role];
    const t = targets.roles?.[role];
    const min = wholeNumber(t?.min, d.min, slots);
    const max = Math.max(min, wholeNumber(t?.max, Math.max(d.max, min), slots));
    roles[role] = { min, max };
  }
  const nonlands = slots - lands;
  const curve = resolveCurve(targets.curve).map((share) => Math.ceil(share * nonlands));
  return { lands, roles, curve };
}
