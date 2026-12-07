/**
 * Optimiser role groups (T-121c): variants that test one kind of upgrade at a time. One swap is worth about
 * half a point of win rate, far below what a night of Forge games can see; eight good cards together are
 * worth about four points (docs/optimiser-notes.md, session 15). So the upgrader's swaps are not cut into
 * consecutive runs of five (proposeVariants) but grouped by what the incoming card does: ramp, removal, draw
 * or other. Each group is one variant (at most MAX_GROUP_SWAPS swaps, owned cards first), and one more
 * variant makes every group's swaps at once. A verdict then reads "more removal helps".
 *
 * The swap list is proposeVariants' own (one swap per variant, every swap), so the filters are the same:
 * a legal card in the commander's colour identity (CR 903.4), new to the deck (CR 903.5b), never cutting a
 * commander. Every group variant is checked again with validateCommanderDeck and dropped when it has more
 * errors than the baseline or a new kind of error. Pure and deterministic.
 */
import { DEFAULT_ROLE_TAGS } from "../build/targets.ts";
import type { BuildRole, BuiltDeck } from "../build/types.ts";
import { type DeckEntry, validateCommanderDeck } from "../deck.ts";
import type { RolesInput } from "../rank/types.ts";
import { deckKey, proposeVariants } from "./candidates.ts";
import type { Variant, VariantContext, VariantProposal, VariantSwap } from "./types.ts";

/** The roles a swap is grouped by, in the order variants are listed. */
export type SwapRole = "ramp" | "removal" | "draw" | "other";
/** A variant's group: one role, or "all" (every role group's swaps at once). */
export type SwapGroup = SwapRole | "all";

export const SWAP_ROLES: readonly SwapRole[] = ["ramp", "removal", "draw", "other"];
/** Most swaps in one role group. */
export const MAX_GROUP_SWAPS = 8;

/** A variant that tests one role group (or all of them). */
export interface GroupVariant extends Variant {
  /** The group's name, as `group` ("ramp", "removal", "draw", "other", "all"). */
  id: SwapGroup;
  group: SwapGroup;
  /** What the variant tests, for people: "More removal: 6 swaps". */
  label: string;
}

export interface GroupProposal {
  baseline: VariantProposal["baseline"];
  /** Role groups in SWAP_ROLES order (empty groups left out), then "all" when two or more groups exist. */
  variants: GroupVariant[];
}

/** `proposeVariants`' context without `swapsPerVariant`, plus the per-group cap. */
export interface GroupContext extends Omit<VariantContext, "swapsPerVariant"> {
  /** Most swaps per role group, 1..MAX_GROUP_SWAPS (default MAX_GROUP_SWAPS). */
  maxSwaps?: number;
}

export interface GroupSwapOptions {
  /** As `GroupContext.maxSwaps`. */
  maxSwaps?: number;
  /** Tagger tags per role; roles left out keep DEFAULT_ROLE_TAGS (as the upgrader reads them). */
  roleTags?: Partial<Record<BuildRole, readonly string[]>>;
}

const LABEL: Record<SwapGroup, string> = {
  ramp: "More ramp",
  removal: "More removal",
  draw: "More card draw",
  other: "Other upgrades",
  all: "All groups",
};

/**
 * The group of a swap's incoming card: the first of ramp, removal, draw whose role tags hold the card (the
 * builder's tags, DEFAULT_ROLE_TAGS, unless `roleTags` replaces a role's), else "other". Wipes, tutors and
 * protection count as other.
 */
export function swapRoleOf(
  card: { oid: string },
  roles: RolesInput,
  roleTags?: Partial<Record<BuildRole, readonly string[]>>,
): SwapRole {
  for (const role of SWAP_ROLES) {
    if (role === "other") break;
    const tags = roleTags?.[role] ?? DEFAULT_ROLE_TAGS[role];
    if (tags.some((t) => roles[t]?.includes(card.oid))) return role;
  }
  return "other";
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Owned first, then the best value score, then card names: the order a group takes its swaps in. */
const bySwapOrder = (a: VariantSwap, b: VariantSwap): number =>
  Number(b.owned) - Number(a.owned) ||
  b.valueScore - a.valueScore ||
  cmp(a.in.name, b.in.name) ||
  cmp(a.in.oid, b.in.oid) ||
  cmp(a.out.oid, b.out.oid);

const capOf = (maxSwaps: number | undefined): number =>
  typeof maxSwaps === "number" && Number.isFinite(maxSwaps)
    ? Math.min(MAX_GROUP_SWAPS, Math.max(1, Math.floor(maxSwaps)))
    : MAX_GROUP_SWAPS;

/**
 * Splits swaps into role groups by the incoming card (`swapRoleOf`): each group takes owned swaps first,
 * then the best value, up to the cap; swaps past the cap are left out. A swap is in at most one group.
 * Independent of input order.
 */
export function groupSwaps(
  swaps: readonly VariantSwap[],
  roles: RolesInput,
  opts: GroupSwapOptions = {},
): Record<SwapRole, VariantSwap[]> {
  const cap = capOf(opts.maxSwaps);
  const out: Record<SwapRole, VariantSwap[]> = { ramp: [], removal: [], draw: [], other: [] };
  for (const s of [...swaps].sort(bySwapOrder)) {
    const list = out[swapRoleOf(s.in, roles, opts.roleTags)];
    if (list.length < cap) list.push(s);
  }
  return out;
}

const round2 = (x: number): number => Math.round(x * 100) / 100;
const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/**
 * Role-group variants of `deck` (see the module comment): one per non-empty role group in SWAP_ROLES order,
 * then "all" when there are two or more. None when the upgrader has no swaps. Deterministic.
 */
export function proposeGroupVariants(deck: BuiltDeck, ctx: GroupContext): GroupProposal {
  const { maxSwaps, ...rest } = ctx;
  // Enough upgrader swaps to fill every group; the budget still limits the buys.
  const room = SWAP_ROLES.length * MAX_GROUP_SWAPS;
  const singles = proposeVariants(
    deck,
    { ...rest, swapsPerVariant: 1, upgrade: { maxFreeSwaps: room, maxBuys: room, ...ctx.upgrade } },
    Number.POSITIVE_INFINITY,
  );
  const proposal: GroupProposal = { baseline: singles.baseline, variants: [] };
  const swaps = singles.variants.flatMap((v) => v.swaps);
  if (swaps.length === 0) return proposal;
  const grouped = groupSwaps(swaps, ctx.roles, {
    ...(maxSwaps !== undefined ? { maxSwaps } : {}),
    ...(ctx.upgrade?.roleTags ? { roleTags: ctx.upgrade.roleTags } : {}),
  });

  const baseCards = singles.baseline.cards;
  const baseCodes = new Set(deck.validation.errors.map((e) => e.code));
  const baseErrors = deck.validation.errors.length;
  const keys = new Set([singles.baseline.key]);
  const make = (group: SwapGroup, list: VariantSwap[]): GroupVariant | null => {
    const swapIn = new Map(list.map((s) => [s.out.oid, s.in]));
    const cards: DeckEntry[] = baseCards.map((e) => {
      const c = swapIn.get(e.card.oid);
      return c ? { card: c, qty: 1 } : { card: e.card, qty: e.qty };
    });
    const validation = validateCommanderDeck({ commanders: deck.commanders, cards });
    const worse =
      validation.errors.length > baseErrors || validation.errors.some((e) => !baseCodes.has(e.code));
    const key = deckKey({ commanders: deck.commanders, cards });
    if (worse || keys.has(key)) return null;
    keys.add(key);
    return {
      id: group,
      group,
      label: `${LABEL[group]}: ${list.length} ${list.length === 1 ? "swap" : "swaps"}`,
      key,
      commanders: [...deck.commanders],
      cards,
      swaps: list,
      costEur: round2(list.reduce((n, s) => n + (s.owned ? 0 : s.eur), 0)),
      expectedValue: round3(list.reduce((n, s) => n + s.valueScore, 0)),
      expectedGain: round3(list.reduce((n, s) => n + s.gain, 0)),
      validation,
    };
  };

  for (const role of SWAP_ROLES) {
    const list = grouped[role];
    if (list.length === 0) continue;
    const v = make(role, list);
    if (v) proposal.variants.push(v);
  }
  if (proposal.variants.length >= 2) {
    const v = make("all", proposal.variants.flatMap((g) => g.swaps).sort(bySwapOrder));
    if (v) proposal.variants.push(v);
  }
  return proposal;
}
