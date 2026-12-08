/**
 * Deck stats for the builder and the UI: curve, colour sources, pips, role counts, plus the role report
 * and the final assembly of a BuiltDeck (validation is always re-run here, so edits revalidate).
 */
import type { ColourString, CompactCard } from "../card.ts";
import { basicLandTypeColours, cardRulesLines, isLand } from "../card-helpers.ts";
import { COLOUR_ORDER, type Colour, normaliseColours } from "../colour.ts";
import { DECK_SIZE, validateCommanderDeck } from "../deck.ts";
import { BUILD_ROLES, CURVE_BUCKETS, curveBucket } from "./targets.ts";
import type {
  BuildPick,
  BuildRole,
  BuildStats,
  BuiltDeck,
  ResolvedTargets,
  RoleReport,
  Shortfall,
} from "./types.ts";

const zeroColours = (): Record<Colour, number> => ({ W: 0, U: 0, B: 0, R: 0, G: 0 });

const ANY_COLOUR = /\bmana of any (?:one )?colou?r\b|\bany colou?r of mana\b/i;

/** CR 106.6: mana that can be spent only on some spells ("Spend this mana only to cast ..."). */
const RESTRICTED = /\bspend this mana only\b/i;

/**
 * Colours of the deck's identity that a land makes: its colour identity and basic land types (CR 305.6),
 * plus the whole identity for "mana of any color" lands (Command Tower), unless that mana can only be spent
 * on some spells (CR 106.6: The Seedcore). Fetch lands and other lands whose colours are not in their
 * identity count as colourless.
 */
export function landColours(card: CompactCard, identity: ColourString): ColourString {
  if (!isLand(card)) return "";
  const any = cardRulesLines(card).some((l) => ANY_COLOUR.test(l) && !RESTRICTED.test(l));
  const made = normaliseColours(card.ci + basicLandTypeColours(card) + (any ? identity : ""));
  return [...made].filter((c) => identity.includes(c)).join("");
}

/**
 * Coloured mana symbols in a card's mana cost, a hybrid symbol split evenly between its colours
 * ({W/U} = ½ W + ½ U; {2/W} and {W/P} = 1 W). A nonland card with no mana cost data counts one per colour
 * of its identity.
 */
export function manaPips(card: CompactCard): Record<Colour, number> {
  const out = zeroColours();
  if (isLand(card)) return out;
  let any = false;
  for (const m of card.mc.matchAll(/\{([^}]+)\}/g)) {
    const colours = (m[1] ?? "")
      .toUpperCase()
      .split("/")
      .filter((p): p is Colour => (COLOUR_ORDER as readonly string[]).includes(p));
    for (const c of colours) out[c] += 1 / colours.length;
    any ||= colours.length > 0;
  }
  if (!any && card.mc === "") for (const c of normaliseColours(card.ci)) out[c as Colour] += 1;
  return out;
}

export function deckStats(
  commanders: readonly CompactCard[],
  picks: readonly BuildPick[],
  identity: ColourString,
): BuildStats {
  const curve = new Array<number>(CURVE_BUCKETS).fill(0);
  const colourSources = zeroColours();
  const pips = zeroColours();
  const roleCounts = Object.fromEntries(BUILD_ROLES.map((r) => [r, 0])) as Record<BuildRole, number>;
  const landRoleCounts = Object.fromEntries(BUILD_ROLES.map((r) => [r, 0])) as Record<BuildRole, number>;
  let lands = 0;
  let nonlands = 0;
  let mvSum = 0;
  for (const p of picks) {
    for (const r of p.roles) (p.land ? landRoleCounts : roleCounts)[r] += p.qty;
    if (p.land) {
      lands += p.qty;
      for (const c of landColours(p.card, identity)) colourSources[c as Colour] += p.qty;
      continue;
    }
    nonlands += p.qty;
    mvSum += p.card.mv * p.qty;
    const b = curveBucket(p.card.mv);
    curve[b] = (curve[b] ?? 0) + p.qty;
    const cardPips = manaPips(p.card);
    for (const c of COLOUR_ORDER) pips[c] += cardPips[c] * p.qty;
  }
  return {
    total: commanders.length + lands + nonlands,
    lands,
    nonlands,
    curve,
    averageMv: nonlands > 0 ? mvSum / nonlands : 0,
    colourSources,
    pips,
    roleCounts,
    landRoleCounts,
  };
}

export function roleReport(
  counts: Readonly<Record<BuildRole, number>>,
  targets: ResolvedTargets,
  hasData: Readonly<Record<BuildRole, boolean>>,
  landCounts: Readonly<Record<BuildRole, number>>,
): RoleReport[] {
  return BUILD_ROLES.map((role) => {
    const { min, max } = targets.roles[role];
    const count = counts[role];
    const status = !hasData[role] ? "no-data" : count < min ? "short" : count > max ? "over" : "ok";
    return { role, min, max, count, lands: landCounts[role], status };
  });
}

const ROLE_LABEL: Readonly<Record<BuildRole, string>> = {
  ramp: "ramp",
  draw: "card draw",
  removal: "removal",
  wipe: "board wipes",
  tutor: "tutors",
  protection: "protection",
  wincon: "win conditions",
};

export const roleLabel = (role: BuildRole): string => ROLE_LABEL[role];

const round2 = (x: number): number => Math.round(x * 100) / 100;

/**
 * Assembles a BuiltDeck from picks: validates with validateCommanderDeck, computes stats and the role
 * report, and lists shortfalls (roles below their minimum, fewer nonland cards or lands than the targets,
 * a deck short of 100). `extra` holds the builder's more specific messages; it replaces the generic
 * nonland/lands ones. Edits call this too, so the shortfalls stay current.
 */
export function finaliseDeck(
  base: {
    commanders: CompactCard[];
    colourIdentity: ColourString;
    picks: BuildPick[];
    targets: ResolvedTargets;
    seed: number;
  },
  hasData: Readonly<Record<BuildRole, boolean>>,
  extra: readonly Shortfall[] = [],
): BuiltDeck {
  const validation = validateCommanderDeck({
    commanders: base.commanders,
    cards: base.picks.map((p) => ({ card: p.card, qty: p.qty })),
  });
  const stats = deckStats(base.commanders, base.picks, base.colourIdentity);
  const roles = roleReport(stats.roleCounts, base.targets, hasData, stats.landRoleCounts);
  const shortfalls: Shortfall[] = [...extra];
  // Nonland and land counts against the targets; the builder's own messages (in `extra`) win.
  const nonlandTarget = DECK_SIZE - base.commanders.length - base.targets.lands;
  if (stats.nonlands < nonlandTarget && !extra.some((s) => s.kind === "nonland")) {
    shortfalls.push({
      kind: "nonland",
      wanted: nonlandTarget,
      got: stats.nonlands,
      message: `Only ${stats.nonlands} of ${nonlandTarget} nonland cards.`,
    });
  }
  if (stats.lands < base.targets.lands && !extra.some((s) => s.kind === "lands")) {
    shortfalls.push({
      kind: "lands",
      wanted: base.targets.lands,
      got: stats.lands,
      message: `Only ${stats.lands} of ${base.targets.lands} lands.`,
    });
  }
  for (const r of roles) {
    if (r.status !== "short") continue;
    shortfalls.push({
      kind: "role",
      role: r.role,
      wanted: r.min,
      got: r.count,
      message: `Only ${r.count} of ${r.min} ${roleLabel(r.role)}: not enough in your collection.`,
    });
  }
  if (stats.total < DECK_SIZE) {
    shortfalls.push({
      kind: "size",
      wanted: DECK_SIZE,
      got: stats.total,
      message: `The deck has ${stats.total} of ${DECK_SIZE} cards: not enough playable cards or basic lands.`,
    });
  }
  let count = 0;
  let totalEur = 0;
  let unpriced = 0;
  for (const p of base.picks) {
    if (p.source !== "buy") continue;
    count += p.qty;
    if (p.eur === null) unpriced += p.qty;
    else totalEur += p.eur * p.qty;
  }
  return {
    ...base,
    validation,
    stats,
    roles,
    shortfalls,
    buys: { count, totalEur: round2(totalEur), unpriced },
  };
}

/** Which roles have any of their tags in the roles input. */
export function rolesWithData(
  roles: Readonly<Record<string, readonly string[]>>,
  tags: Readonly<Record<BuildRole, readonly string[]>>,
): Record<BuildRole, boolean> {
  return Object.fromEntries(
    BUILD_ROLES.map((r) => [r, tags[r].some((t) => roles[t] !== undefined)]),
  ) as Record<BuildRole, boolean>;
}
