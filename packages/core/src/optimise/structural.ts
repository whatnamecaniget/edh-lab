/**
 * Structural variants (T-121d): variants that change the deck's shape rather than its cards one by one. Goldfish
 * effects of shape are large (a land more or less, three ramp spells more or less), so Forge has a chance to see
 * them where it cannot see a single swap (docs/optimiser-notes.md).
 *
 * Eight variants at most, in STRUCTURAL_GROUPS order:
 * - `lands+2`: the two weakest spells with no role out, two basic lands in, each of the colour whose share of the
 *   spells' coloured mana symbols is furthest above its land sources (the builder's split, manaPips/landColours).
 * - `lands-2`: two lands out (the basics of the colours most in surplus for their share of the symbols; a
 *   nonbasic land with no role only when no basic is left), the two best spells with no role in.
 * - `ramp+3` / `removal+3` / `draw+3`: the three weakest spells with no role out, the three best cards of the role
 *   in. `ramp-3` / ...: the reverse, the three weakest cards of the role out, the three best with no role in.
 * A "card of the role" has that role and neither of the other two of ramp, removal and draw, and "no role" means
 * none of the builder's roles (DEFAULT_ROLE_TAGS, wipes, tutors and protection included), so each variant moves
 * exactly one count: the land count by 2, or one role count by 3.
 *
 * Strength (best and weakest): on the commanders' EDHREC pages first, by inclusion + 0.3 x synergy (the
 * upgrader's quality), then by popularity (CompactCard.rank), then by name. Cards come in owned first, then the
 * strongest; a buy needs a price and fits `budgetEur` (per variant, default no limit). Cards in, from `cards`:
 * legal in Commander, in the commanders' colour identity (CR 903.4), new to the deck by oracle id and name
 * (CR 903.5b), never a Game Changer (so the bracket does not move). Commanders are never touched and every swap
 * is one card for one card, so the deck keeps its size (CR 903.1). Each variant is checked with
 * validateCommanderDeck and dropped when it has more errors than the baseline or a new kind of error; a variant
 * that cannot be filled (too few cards to cut or to add) is left out. Pure and deterministic.
 */
import { landColours, manaPips } from "../build/stats.ts";
import { BUILD_ROLES, DEFAULT_ROLE_TAGS } from "../build/targets.ts";
import type { BuildRole, BuiltDeck } from "../build/types.ts";
import type { ColourString, CompactCard } from "../card.ts";
import { basicLandTypeColours, isBasicLand, isLand, parseTypeLine } from "../card-helpers.ts";
import { COLOUR_ORDER, type Colour, isSubsetIdentity, normaliseColours } from "../colour.ts";
import { type DeckEntry, validateCommanderDeck } from "../deck.ts";
import { edhrecPagesFor } from "../rank/pair.ts";
import type { EdhrecInput, OwnedCard, PriceInput, RolesInput } from "../rank/types.ts";
import { deckKey } from "./candidates.ts";
import type { Variant, VariantProposal, VariantSwap } from "./types.ts";

/** The roles a structural variant changes the count of. */
export type StructuralRole = "ramp" | "removal" | "draw";
export type StructuralGroup =
  | "lands-2"
  | "lands+2"
  | "ramp+3"
  | "ramp-3"
  | "removal+3"
  | "removal-3"
  | "draw+3"
  | "draw-3";

export const STRUCTURAL_ROLES: readonly StructuralRole[] = ["ramp", "removal", "draw"];
/** Every structural group, in the order variants are listed. */
export const STRUCTURAL_GROUPS: readonly StructuralGroup[] = [
  "lands-2",
  "lands+2",
  "ramp+3",
  "ramp-3",
  "removal+3",
  "removal-3",
  "draw+3",
  "draw-3",
];
/** Lands a land variant adds or cuts. */
export const LAND_STEP = 2;
/** Cards of a role a role variant adds or cuts. */
export const ROLE_STEP = 3;
/** Smallest share of the basics a colour of the identity gets, as the builder's basics (build.ts). */
const MIN_COLOUR_SHARE = 0.15;
/** Weight of EDHREC synergy against inclusion, as the upgrader's quality (upgrade.ts). */
const SYNERGY_WEIGHT = 0.3;
/** EUR at which a swap's value score halves, as the upgrader's default. */
const PRICE_SCALE_EUR = 10;

/** A variant that changes one count of the deck's shape. */
export interface StructuralVariant extends Variant {
  /** The group's name, as `group`. */
  id: StructuralGroup;
  group: StructuralGroup;
  /** What the variant tests, for people: "Ramp +3 (9 to 12)". */
  label: string;
}

export interface StructuralProposal {
  baseline: VariantProposal["baseline"];
  /** In STRUCTURAL_GROUPS order; groups that cannot be filled are left out. */
  variants: StructuralVariant[];
}

export interface StructuralContext {
  /** The card pool cards come in from (cards.json.gz). */
  cards: ReadonlyMap<string, CompactCard> | readonly CompactCard[];
  edhrec: EdhrecInput;
  roles: RolesInput;
  /** Cards you own: they come in first, free. */
  collection?: readonly OwnedCard[];
  /** EUR per oracle id; overrides `CompactCard.eur`. */
  prices?: PriceInput;
  /** Most EUR of buys in one variant. Default: no limit. */
  budgetEur?: number;
  /** Tagger tags per role; roles left out keep DEFAULT_ROLE_TAGS (as the builder and upgrader read them). */
  roleTags?: Partial<Record<BuildRole, readonly string[]>>;
}

/** The counts a structural variant moves: land cards, and nonland cards with each role. */
export interface StructuralCounts {
  lands: number;
  ramp: number;
  removal: number;
  draw: number;
}

type RoleIndex = ReadonlyMap<string, readonly BuildRole[]>;

function roleIndex(roles: RolesInput, roleTags?: Partial<Record<BuildRole, readonly string[]>>): RoleIndex {
  const tags: Record<BuildRole, readonly string[]> = { ...DEFAULT_ROLE_TAGS, ...roleTags };
  const out = new Map<string, BuildRole[]>();
  for (const role of BUILD_ROLES) {
    for (const tag of tags[role]) {
      for (const oid of roles[tag] ?? []) {
        const list = out.get(oid);
        if (!list) out.set(oid, [role]);
        else if (!list.includes(role)) list.push(role);
      }
    }
  }
  return out;
}

/**
 * Land cards (CR 205.3i, front face) and nonland cards per role (a card with two roles counts in both), counting
 * copies. Roles from the builder's tags (DEFAULT_ROLE_TAGS unless `roleTags` replaces a role's).
 */
export function structuralCounts(
  cards: readonly DeckEntry[],
  roles: RolesInput,
  roleTags?: Partial<Record<BuildRole, readonly string[]>>,
): StructuralCounts {
  const index = roleIndex(roles, roleTags);
  const out: StructuralCounts = { lands: 0, ramp: 0, removal: 0, draw: 0 };
  for (const e of cards) {
    if (isLand(e.card)) {
      out.lands += e.qty;
      continue;
    }
    const rs = index.get(e.card.oid) ?? [];
    for (const r of STRUCTURAL_ROLES) if (rs.includes(r)) out[r] += e.qty;
  }
  return out;
}

type BasicKey = Colour | "C";

interface ManaNeed {
  colours: Colour[];
  share: Record<Colour, number>;
  sources: Record<Colour, number>;
  lands: number;
}

const zero = (): Record<Colour, number> => ({ W: 0, U: 0, B: 0, R: 0, G: 0 });

/** The identity's colours, their share of the nonland cards' coloured mana symbols, and the lands' sources. */
function manaNeed(cards: readonly DeckEntry[], identity: ColourString): ManaNeed {
  const colours = COLOUR_ORDER.filter((c) => identity.includes(c));
  const pips = zero();
  const sources = zero();
  let lands = 0;
  for (const e of cards) {
    if (isLand(e.card)) {
      lands += e.qty;
      for (const c of landColours(e.card, identity)) sources[c as Colour] += e.qty;
      continue;
    }
    const p = manaPips(e.card);
    for (const c of colours) pips[c] += p[c] * e.qty;
  }
  const total = colours.reduce((n, c) => n + pips[c], 0);
  const raw = colours.map((c) => Math.max(MIN_COLOUR_SHARE, total > 0 ? pips[c] / total : 1));
  const rawSum = raw.reduce((a, b) => a + b, 0);
  const share = zero();
  colours.forEach((c, i) => {
    share[c] = (raw[i] ?? 0) / rawSum;
  });
  return { colours, share, sources, lands };
}

/**
 * The colours of `n` basic lands to add to `cards`, one at a time: the colour whose share of the spells' coloured
 * mana symbols (each colour at least 15%) times the land count after the adds is furthest above its land sources
 * (ties: WUBRG order). "C" (Wastes) for a colourless identity. `available` limits the colours (those with a
 * basic land to add); none left gives fewer than `n`. Deterministic.
 */
export function basicColoursToAdd(
  cards: readonly DeckEntry[],
  identity: ColourString,
  n: number,
  available?: ReadonlySet<BasicKey>,
): BasicKey[] {
  const need = manaNeed(cards, identity);
  const colours = need.colours.filter((c) => !available || available.has(c));
  if (need.colours.length === 0) {
    return !available || available.has("C") ? Array.from({ length: n }, () => "C") : [];
  }
  if (colours.length === 0) return [];
  const landsAfter = need.lands + n;
  const out: BasicKey[] = [];
  for (let k = 0; k < n; k++) {
    let best = colours[0] as Colour;
    let bestDeficit = Number.NEGATIVE_INFINITY;
    for (const c of colours) {
      const deficit = need.share[c] * landsAfter - need.sources[c];
      if (deficit > bestDeficit) {
        best = c;
        bestDeficit = deficit;
      }
    }
    need.sources[best] += 1;
    out.push(best);
  }
  return out;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

interface Listed {
  inclusion: number;
  synergy: number;
}

function listedFor(commanders: readonly CompactCard[], edhrec: EdhrecInput): Map<string, Listed> {
  const out = new Map<string, Listed>();
  for (const page of edhrecPagesFor(commanders, edhrec)) {
    for (const [oid, inclusion, synergy] of page.cards) {
      const prev = out.get(oid);
      out.set(oid, {
        inclusion: Math.max(prev?.inclusion ?? 0, inclusion),
        synergy: Math.max(prev?.synergy ?? Number.NEGATIVE_INFINITY, synergy),
      });
    }
  }
  return out;
}

const basicKeyOf = (card: CompactCard): BasicKey | null => {
  const made = normaliseColours(basicLandTypeColours(card));
  return made === "" ? "C" : made.length === 1 ? (made as Colour) : null;
};

const isSnow = (card: CompactCard): boolean => parseTypeLine(card.type).supertypes.includes("Snow");

/** What one swap says about its two cards. */
interface Side {
  card: CompactCard;
  why: string;
}

interface Plan {
  outs: Side[];
  ins: Side[];
}

/**
 * Structural variants of `deck` (see the module comment): the land count -2/+2 and the ramp, removal and draw
 * counts +3/-3, in STRUCTURAL_GROUPS order, each left out when it cannot be filled. Deterministic.
 */
export function proposeStructuralVariants(deck: BuiltDeck, ctx: StructuralContext): StructuralProposal {
  const baseCards: DeckEntry[] = deck.picks.map((p) => ({ card: p.card, qty: p.qty }));
  const baseKey = deckKey({ commanders: deck.commanders, cards: baseCards });
  const proposal: StructuralProposal = {
    baseline: { key: baseKey, commanders: [...deck.commanders], cards: baseCards },
    variants: [],
  };
  const identity = deck.colourIdentity;
  const index = roleIndex(ctx.roles, ctx.roleTags);
  const listed = listedFor(deck.commanders, ctx.edhrec);
  const pool: readonly CompactCard[] = Array.isArray(ctx.cards)
    ? (ctx.cards as readonly CompactCard[])
    : [...(ctx.cards as ReadonlyMap<string, CompactCard>).values()];
  const owned = new Set<string>();
  const qty = new Map<string, number>();
  for (const e of ctx.collection ?? []) qty.set(e.oid, (qty.get(e.oid) ?? 0) + e.qty);
  for (const [oid, n] of qty) if (n > 0) owned.add(oid);
  const prices = ctx.prices ?? new Map<string, number | null>();
  const budget =
    typeof ctx.budgetEur === "number" && Number.isFinite(ctx.budgetEur) && ctx.budgetEur >= 0
      ? Math.round(ctx.budgetEur * 100)
      : Number.POSITIVE_INFINITY;

  const rolesOf = (c: CompactCard): readonly BuildRole[] => index.get(c.oid) ?? [];
  const noRole = (c: CompactCard): boolean => rolesOf(c).length === 0;
  const onlyRole = (c: CompactCard, role: StructuralRole): boolean => {
    const rs = rolesOf(c);
    return rs.includes(role) && STRUCTURAL_ROLES.every((r) => r === role || !rs.includes(r));
  };
  const score = (c: CompactCard): number => {
    const l = listed.get(c.oid);
    return l ? l.inclusion / 100 + SYNERGY_WEIGHT * l.synergy : 0;
  };
  /** Positive when `a` is stronger than `b`; 0 only for the same card. */
  const stronger = (a: CompactCard, b: CompactCard): number =>
    Number(listed.has(a.oid)) - Number(listed.has(b.oid)) ||
    score(a) - score(b) ||
    (b.rank ?? Number.MAX_SAFE_INTEGER) - (a.rank ?? Number.MAX_SAFE_INTEGER) ||
    cmp(b.name, a.name) ||
    cmp(b.oid, a.oid);
  const listedText = (c: CompactCard): string => {
    const l = listed.get(c.oid);
    return l ? `in ${Math.round(l.inclusion)}% of decks` : "not on the commander's EDHREC page";
  };

  const commanderOids = new Set(deck.commanders.map((c) => c.oid));
  const inDeck = new Set([...commanderOids, ...baseCards.map((e) => e.card.oid)]);
  const names = new Set([...deck.commanders, ...baseCards.map((e) => e.card)].map((c) => c.name));

  // Spells the deck can lose: one copy, not a land; weakest first.
  const spells = baseCards
    .filter((e) => e.qty === 1 && !isLand(e.card) && !isBasicLand(e.card) && !commanderOids.has(e.card.oid))
    .map((e) => e.card)
    .sort((a, b) => stronger(a, b));
  // Cards that can come in: legal, in identity, new by oracle id and name, no Game Changer, not a land;
  // owned first, then the strongest.
  const priceOf = (c: CompactCard): number | null =>
    owned.has(c.oid) ? 0 : prices.has(c.oid) ? (prices.get(c.oid) ?? null) : c.eur;
  const adds = pool
    .filter(
      (c) =>
        !isLand(c) &&
        c.leg.commander === "legal" &&
        !c.gc &&
        isSubsetIdentity(c.ci, identity) &&
        !inDeck.has(c.oid) &&
        !names.has(c.name),
    )
    .sort((a, b) => Number(owned.has(b.oid)) - Number(owned.has(a.oid)) || stronger(b, a));

  /** The first `n` cards to add that pass `keep`, within the budget; null when fewer than `n` fit. */
  const take = (n: number, keep: (c: CompactCard) => boolean): CompactCard[] | null => {
    const out: CompactCard[] = [];
    const seen = new Set<string>();
    let spent = 0;
    for (const c of adds) {
      if (out.length >= n) break;
      if (!keep(c) || seen.has(c.oid) || seen.has(c.name)) continue;
      const price = priceOf(c);
      if (price === null || !Number.isFinite(price) || price < 0) continue;
      const cents = Math.round(price * 100);
      if (spent + cents > budget) continue;
      spent += cents;
      seen.add(c.oid);
      seen.add(c.name);
      out.push(c);
    }
    return out.length === n ? out : null;
  };

  const roleWord = (r: StructuralRole): string => (r === "draw" ? "card draw" : r);
  const weakestSpells = (n: number, keep: (c: CompactCard) => boolean, why: (c: CompactCard) => string) => {
    const list = spells.filter(keep).slice(0, n);
    return list.length === n ? list.map((card) => ({ card, why: why(card) })) : null;
  };
  const noRoleCut = (c: CompactCard): string =>
    `Cuts ${c.name}, the weakest spell with no role (${listedText(c)}).`;
  const noRoleAdd = (c: CompactCard): string =>
    `Adds ${c.name}, the best card with no role (${listedText(c)}).`;

  // Basic land per colour: the deck's own (most copies, then name), else the pool's (plain over snow, then name).
  const basicFor = new Map<BasicKey, CompactCard>();
  for (const e of [...baseCards].sort((a, b) => b.qty - a.qty || cmp(a.card.name, b.card.name))) {
    const key = isBasicLand(e.card) ? basicKeyOf(e.card) : null;
    if (key && !basicFor.has(key)) basicFor.set(key, e.card);
  }
  const poolBasics = pool
    .filter((c) => isBasicLand(c) && c.leg.commander === "legal")
    .sort((a, b) => Number(isSnow(a)) - Number(isSnow(b)) || cmp(a.name, b.name) || cmp(a.oid, b.oid));
  for (const c of poolBasics) {
    const key = basicKeyOf(c);
    if (key && !basicFor.has(key)) basicFor.set(key, c);
  }

  const landsMore = (): Plan | null => {
    const outs = weakestSpells(LAND_STEP, noRole, noRoleCut);
    if (!outs) return null;
    const cutOids = new Set(outs.map((o) => o.card.oid));
    const after = baseCards.filter((e) => !cutOids.has(e.card.oid));
    const keys = basicColoursToAdd(after, identity, LAND_STEP, new Set(basicFor.keys()));
    if (keys.length < LAND_STEP) return null;
    const ins = keys.map((k) => {
      const card = basicFor.get(k) as CompactCard;
      return { card, why: `Adds a ${card.name}, the basic land the mana costs need most.` };
    });
    return { outs, ins };
  };

  const landsFewer = (): Plan | null => {
    const need = manaNeed(baseCards, identity);
    const landsAfter = need.lands - LAND_STEP;
    const left = new Map(baseCards.filter((e) => isLand(e.card)).map((e) => [e.card.oid, e.qty]));
    const outs: Side[] = [];
    for (let k = 0; k < LAND_STEP; k++) {
      let best: { card: CompactCard; surplus: number; order: number } | null = null;
      for (const e of baseCards) {
        if (!isBasicLand(e.card) || (left.get(e.card.oid) ?? 0) <= 0) continue;
        const key = basicKeyOf(e.card);
        const c = key && key !== "C" && need.colours.includes(key) ? key : null;
        // A basic that makes none of the identity's colours goes first.
        const surplus = c ? need.sources[c] - need.share[c] * landsAfter : Number.POSITIVE_INFINITY;
        const order = c ? COLOUR_ORDER.indexOf(c) : -1;
        if (
          !best ||
          surplus > best.surplus ||
          (surplus === best.surplus &&
            (order < best.order || (order === best.order && cmp(e.card.name, best.card.name) < 0)))
        ) {
          best = { card: e.card, surplus, order };
        }
      }
      if (best) {
        left.set(best.card.oid, (left.get(best.card.oid) ?? 0) - 1);
        for (const c of landColours(best.card, identity)) need.sources[c as Colour] -= 1;
        outs.push({
          card: best.card,
          why: `Cuts a ${best.card.name}, the basic land the mana costs need least.`,
        });
        continue;
      }
      // No basic left: the weakest nonbasic land with no role.
      const land = baseCards
        .filter(
          (e) => isLand(e.card) && !isBasicLand(e.card) && (left.get(e.card.oid) ?? 0) > 0 && noRole(e.card),
        )
        .map((e) => e.card)
        .sort((a, b) => stronger(a, b))[0];
      if (!land) return null;
      left.set(land.oid, (left.get(land.oid) ?? 0) - 1);
      outs.push({
        card: land,
        why: `Cuts ${land.name}, the weakest land with no role (${listedText(land)}).`,
      });
    }
    const ins = take(LAND_STEP, noRole);
    return ins ? { outs, ins: ins.map((card) => ({ card, why: noRoleAdd(card) })) } : null;
  };

  const roleMore = (role: StructuralRole): Plan | null => {
    const outs = weakestSpells(ROLE_STEP, noRole, noRoleCut);
    const ins = take(ROLE_STEP, (c) => onlyRole(c, role));
    if (!outs || !ins) return null;
    return {
      outs,
      ins: ins.map((card) => ({ card, why: `Adds ${card.name} (${roleWord(role)}, ${listedText(card)}).` })),
    };
  };

  const roleFewer = (role: StructuralRole): Plan | null => {
    const outs = weakestSpells(
      ROLE_STEP,
      (c) => onlyRole(c, role),
      (c) => `Cuts ${c.name}, the weakest ${roleWord(role)} card (${listedText(c)}).`,
    );
    const ins = take(ROLE_STEP, noRole);
    if (!outs || !ins) return null;
    return { outs, ins: ins.map((card) => ({ card, why: noRoleAdd(card) })) };
  };

  const baseCounts = structuralCounts(baseCards, ctx.roles, ctx.roleTags);
  const baseCodes = new Set(deck.validation.errors.map((e) => e.code));
  const baseErrors = deck.validation.errors.length;
  const keys = new Set([baseKey]);
  const TITLE: Record<keyof StructuralCounts, string> = {
    lands: "Lands",
    ramp: "Ramp",
    removal: "Removal",
    draw: "Card draw",
  };

  const make = (group: StructuralGroup, plan: Plan | null): StructuralVariant | null => {
    if (!plan) return null;
    const swaps: VariantSwap[] = plan.outs.map((o, i) => {
      const inSide = plan.ins[i] as Side;
      const basic = isBasicLand(inSide.card);
      const isOwned = basic || owned.has(inSide.card.oid);
      const eur = isOwned ? 0 : (priceOf(inSide.card) ?? 0);
      const gain = round(score(inSide.card) - score(o.card), 3);
      return {
        in: inSide.card,
        out: o.card,
        eur,
        owned: isOwned,
        valueScore: round((gain * 100) / (1 + eur / PRICE_SCALE_EUR), 3),
        gain,
        reasons: [
          o.why,
          inSide.why,
          basic ? "Basic land, free." : isOwned ? "You own it." : `€${eur.toFixed(2)}.`,
        ],
      };
    });
    const cards: DeckEntry[] = baseCards.map((e) => ({ card: e.card, qty: e.qty }));
    const at = new Map(cards.map((e, i) => [e.card.oid, i]));
    for (const s of swaps) {
      const o = cards[at.get(s.out.oid) as number] as DeckEntry;
      o.qty -= 1;
      const i = at.get(s.in.oid);
      if (i === undefined) {
        at.set(s.in.oid, cards.length);
        cards.push({ card: s.in, qty: 1 });
      } else (cards[i] as DeckEntry).qty += 1;
    }
    const list = cards.filter((e) => e.qty > 0);
    const validation = validateCommanderDeck({ commanders: deck.commanders, cards: list });
    const worse =
      validation.errors.length > baseErrors || validation.errors.some((e) => !baseCodes.has(e.code));
    const key = deckKey({ commanders: deck.commanders, cards: list });
    if (worse || keys.has(key)) return null;
    keys.add(key);
    const m = /^(lands|ramp|removal|draw)([+-])\d$/.exec(group) as RegExpExecArray;
    const what = m[1] as keyof StructuralCounts;
    const after = structuralCounts(list, ctx.roles, ctx.roleTags);
    return {
      id: group,
      group,
      label: `${TITLE[what]} ${m[2]}${swaps.length} (${baseCounts[what]} to ${after[what]})`,
      key,
      commanders: [...deck.commanders],
      cards: list,
      swaps,
      costEur: round(
        swaps.reduce((n, s) => n + (s.owned ? 0 : s.eur), 0),
        2,
      ),
      expectedValue: round(
        swaps.reduce((n, s) => n + s.valueScore, 0),
        3,
      ),
      expectedGain: round(
        swaps.reduce((n, s) => n + s.gain, 0),
        3,
      ),
      validation,
    };
  };

  const plans: Record<StructuralGroup, () => Plan | null> = {
    "lands-2": landsFewer,
    "lands+2": landsMore,
    "ramp+3": () => roleMore("ramp"),
    "ramp-3": () => roleFewer("ramp"),
    "removal+3": () => roleMore("removal"),
    "removal-3": () => roleFewer("removal"),
    "draw+3": () => roleMore("draw"),
    "draw-3": () => roleFewer("draw"),
  };
  for (const group of STRUCTURAL_GROUPS) {
    const v = make(group, plans[group]());
    if (v) proposal.variants.push(v);
  }
  return proposal;
}
