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

const SEARCH = /\bsearch your library for ([^,.]*)/i;
const ANY_TYPE = /\bmana of any type\b/i;
const BASIC_TYPES: readonly [string, Colour][] = [
  ["Plains", "W"],
  ["Island", "U"],
  ["Swamp", "B"],
  ["Mountain", "R"],
  ["Forest", "G"],
];

/**
 * Colours of the identity a land's basic-land search can find by type (CR 701.23, CR 305.6): "a Plains or
 * Swamp card" gives WB. "" for a land that searches for any basic land (Evolving Wilds) or for none.
 */
export function fetchedTypes(card: CompactCard, identity: ColourString): ColourString {
  if (!isLand(card)) return "";
  const search = cardRulesLines(card)
    .map((l) => SEARCH.exec(l))
    .find((m) => m !== null);
  if (!search) return "";
  let found = "";
  for (const [name, c] of BASIC_TYPES) if (new RegExp(`\\b${name}\\b`).test(search[1] ?? "")) found += c;
  return [...normaliseColours(found)].filter((c) => identity.includes(c)).join("");
}

/**
 * Colours of the identity a land is a source of (T-173: the builder, the stats and the upgrader count the same
 * way): what it makes (landColours), what a fetchland can fetch (CR 701.23: a "Swamp or Forest card" by its
 * basic land types, a "basic land card" any colour of the identity), and "mana of any type" lands (Reflecting
 * Pool) as the whole identity.
 */
export function landSources(card: CompactCard, identity: ColourString): ColourString {
  if (!isLand(card)) return "";
  const made = landColours(card, identity);
  if (made !== "") return made;
  const lines = cardRulesLines(card);
  if (lines.some((l) => ANY_TYPE.test(l))) return identity;
  const search = lines.map((l) => SEARCH.exec(l)).find((m) => m !== null);
  if (!search) return "";
  const typed = fetchedTypes(card, identity);
  if (typed !== "") return typed;
  return /\bbasic land\b/i.test(search[1] ?? "") ? identity : "";
}

/**
 * Frank Karsten's coloured sources for a 99-card deck ("How many sources do you need to consistently cast your
 * spells?", 2022 update for Commander): by coloured pips of one colour (1, 2, 3+) and mana value. A card is
 * castable on curve about 90 % of the time with this many lands making the colour.
 */
const KARSTEN: Readonly<Record<1 | 2 | 3, readonly number[]>> = {
  1: [19, 19, 18, 16, 15, 14, 13],
  2: [30, 30, 30, 28, 26, 24, 23],
  3: [36, 36, 36, 36, 33, 31, 29],
};

/** Sources of a colour a card with `pips` symbols of it at mana value `mv` wants (0 for no pips). */
export function karstenSources(pips: number, mv: number): number {
  if (!(pips > 0)) return 0;
  const row = KARSTEN[Math.min(3, Math.ceil(pips)) as 1 | 2 | 3];
  return row[Math.max(0, Math.min(row.length - 1, Math.floor(Number.isFinite(mv) ? mv : 0)))] ?? 0;
}

/** Spells of a colour that set its need: the need is the Nth most demanding, so one odd card does not. */
export const NEED_RANK = 3;

/**
 * Sources each identity colour wants (Karsten): the most demanding commander, or the NEED_RANKth most
 * demanding of `spells`, whichever is higher. Hybrid pips count for neither colour (either pays them).
 */
export function colourNeeds(
  commanders: readonly CompactCard[],
  spells: readonly CompactCard[],
  identity: ColourString,
): Record<Colour, number> {
  const out = zeroColours();
  for (const c of COLOUR_ORDER) {
    if (!identity.includes(c)) continue;
    const of = (card: CompactCard): number => karstenSources(strictPips(card)[c], card.mv);
    const ranked = spells.map(of).sort((a, b) => b - a);
    out[c] = Math.max(0, ...commanders.map(of), ranked[NEED_RANK - 1] ?? 0);
  }
  return out;
}

/** Coloured symbols of one colour only (no hybrid) in a card's mana cost. */
function strictPips(card: CompactCard): Record<Colour, number> {
  const out = zeroColours();
  if (isLand(card)) return out;
  for (const m of card.mc.matchAll(/\{([^}]+)\}/g)) {
    const parts = (m[1] ?? "").toUpperCase().split("/");
    const c = parts[0] as Colour;
    if ((COLOUR_ORDER as readonly string[]).includes(c) && (parts.length === 1 || parts[1] === "P"))
      out[c] += 1;
  }
  return out;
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
      for (const c of landSources(p.card, identity)) colourSources[c as Colour] += p.qty;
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
