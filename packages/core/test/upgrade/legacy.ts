/**
 * The upgrader as it was before T-148 (frozen copy, test baseline only): at most 15 buys, spells only,
 * a same-role swap at the role cap loses 0.15. Tests check the new upgrader is at least as good at small
 * budgets. Do not edit.
 */
import { BUILD_ROLES, DEFAULT_ROLE_TAGS } from "../../src/build/targets.ts";
import type { BuildPick, BuildRole, BuiltDeck } from "../../src/build/types.ts";
import type { CompactCard } from "../../src/card.ts";
import { isBasicLand, isLand } from "../../src/card-helpers.ts";
import { isSubsetIdentity } from "../../src/colour.ts";
import { type CommanderDeckInput, validateCommanderDeck } from "../../src/deck.ts";
import { edhrecPagesFor } from "../../src/rank/pair.ts";
import type { EdhrecInput, OwnedCard, PriceInput, RolesInput } from "../../src/rank/types.ts";

type CardPool = ReadonlyMap<string, CompactCard> | readonly CompactCard[];

interface UpgradeOptions {
  /** EUR to spend on cards you do not own. Default 25. */
  budgetEur?: number;
  /** Most EUR for any one bought card. Default: no limit (the budget still applies). */
  maxCardEur?: number;
  /** Most bought swaps. Default 15. */
  maxBuys?: number;
  /** Most free swaps (cards you own). Default 15. */
  maxFreeSwaps?: number;
  /** Smallest quality gain a swap must give (quality is about 0..1.5). Default 0.1. */
  minGain?: number;
  /** EUR at which a swap's value score halves. Default 10. */
  priceScaleEur?: number;
  /** Tagger tags per role; roles left out keep DEFAULT_ROLE_TAGS. */
  roleTags?: Partial<Record<BuildRole, readonly string[]>>;
  /** Oracle ids never to suggest. */
  exclude?: readonly string[];
}

interface UpgradeSuggestion {
  /** The card to add. */
  card: CompactCard;
  /** The card to cut for it. */
  replaces?: CompactCard;
  /** Quality gain per price: gain * 100 / (1 + eur / priceScaleEur). Higher is better. */
  valueScore: number;
  /** Short sentences for the UI. */
  reasons: string[];
  /** EUR for one copy; 0 for cards you own. */
  eur: number;
  /** EDHREC inclusion % of the new card for the commander(s). */
  inclusion: number;
  synergy: number;
}

interface UpgradeResult {
  /** Cards to buy, best value first. */
  buys: UpgradeSuggestion[];
  /** Cards you own that beat a card in the deck, best first. */
  freeSwaps: UpgradeSuggestion[];
  totalEur: number;
  budgetEur: number;
}

const SYNERGY_WEIGHT = 0.3;
const NEED_BONUS = 0.25;
const SURPLUS_PENALTY = 0.15;
const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

interface Listed {
  inclusion: number;
  synergy: number;
}

interface Limits {
  min: number;
  max: number;
}

function mergeList(commanders: readonly CompactCard[], edhrec: EdhrecInput): Map<string, Listed> {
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

function roleIndex(
  roles: RolesInput,
  tags: Readonly<Record<BuildRole, readonly string[]>>,
): Map<string, BuildRole[]> {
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

const byName = (a: CompactCard, b: CompactCard): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/**
 * Quality of a card for this deck: inclusion, synergy, and what its roles do for the role targets. A card
 * leaving counts its roles as they are now; a card joining counts them as one more.
 */
function quality(
  listed: Listed | undefined,
  roles: readonly BuildRole[],
  counts: Readonly<Record<BuildRole, number>>,
  limits: ReadonlyMap<BuildRole, Limits>,
  leaving: boolean,
): number {
  let q = (listed?.inclusion ?? 0) / 100 + SYNERGY_WEIGHT * (listed?.synergy ?? 0);
  for (const role of roles) {
    const lim = limits.get(role);
    if (!lim) continue;
    const n = counts[role];
    if (leaving) {
      if (n <= lim.min) q += NEED_BONUS;
      else if (n > lim.max) q -= SURPLUS_PENALTY;
    } else if (n < lim.min) q += NEED_BONUS;
    else if (n >= lim.max) q -= SURPLUS_PENALTY;
  }
  return q;
}

/** Cards a deck can lose: nonland, not a basic, one copy. */
const cuttable = (p: BuildPick): boolean => !p.land && !isLand(p.card) && !isBasicLand(p.card) && p.qty === 1;

interface Out {
  p: BuildPick;
  roles: BuildRole[];
  q: number;
}

interface Best {
  c: CompactCard;
  o: Out;
  value: number;
  eur: number;
}

/**
 * Ranked swaps for `deck`. Each swap brings in a legal card the deck lacks (colour identity CR 903.4,
 * singleton CR 903.5b, not banned) for one of the deck's weakest nonland cards, keeps the land count, and
 * is checked with validateCommanderDeck. `prices` (EUR per oracle_id) overrides `CompactCard.eur`; a card
 * with no price is never suggested as a buy. Total spend never exceeds the budget.
 */
export function legacySuggestUpgrades(
  deck: BuiltDeck,
  collection: readonly OwnedCard[],
  cards: CardPool,
  edhrec: EdhrecInput,
  roles: RolesInput,
  prices: PriceInput = new Map(),
  opts: UpgradeOptions = {},
): UpgradeResult {
  const finite = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n);
  // A NaN or infinite option would poison every comparison below, so it falls back to the default.
  const budgetEur = Math.max(0, finite(opts.budgetEur) ? opts.budgetEur : 25);
  const budgetCents = Math.round(budgetEur * 100);
  const capCents = finite(opts.maxCardEur)
    ? Math.round(Math.max(0, opts.maxCardEur) * 100)
    : Number.POSITIVE_INFINITY;
  const maxBuys = opts.maxBuys ?? 15;
  const maxFree = opts.maxFreeSwaps ?? 15;
  const minGain = opts.minGain ?? 0.1;
  const scale = opts.priceScaleEur ?? 10;
  const tags: Record<BuildRole, readonly string[]> = { ...DEFAULT_ROLE_TAGS, ...opts.roleTags };
  const roleOf = roleIndex(roles, tags);
  const listed = mergeList(deck.commanders, edhrec);
  const pool: readonly CompactCard[] = Array.isArray(cards)
    ? (cards as readonly CompactCard[])
    : [...(cards as ReadonlyMap<string, CompactCard>).values()];
  const poolByOid = new Map(pool.map((c) => [c.oid, c]));
  const qty = new Map<string, number>();
  for (const e of collection) qty.set(e.oid, (qty.get(e.oid) ?? 0) + e.qty);
  const owned = new Set([...qty].filter(([, n]) => n > 0).map(([oid]) => oid));
  const excluded = new Set(opts.exclude ?? []);
  const limits = new Map<BuildRole, Limits>(
    deck.roles.filter((r) => r.status !== "no-data").map((r) => [r.role, { min: r.min, max: r.max }]),
  );

  const counts: Record<BuildRole, number> = { ...deck.stats.roleCounts };
  const everyone = [...deck.commanders, ...deck.picks.map((p) => p.card)];
  const inDeck = new Set(everyone.map((c) => c.oid));
  const names = new Set(everyone.map((c) => c.name));
  const picks = new Map(deck.picks.map((p) => [p.card.oid, p]));
  const baseCodes = new Set(deck.validation.errors.map((e) => e.code));
  const baseErrors = deck.validation.errors.length;

  // Candidates: on the commander's EDHREC page, legal for this deck, not in it.
  const candidates = [...listed.keys()]
    .map((oid) => poolByOid.get(oid))
    .filter((c): c is CompactCard => c !== undefined)
    .filter(
      (c) =>
        !excluded.has(c.oid) &&
        !isLand(c) &&
        c.leg.commander === "legal" &&
        isSubsetIdentity(c.ci, deck.colourIdentity) &&
        !inDeck.has(c.oid) &&
        !names.has(c.name),
    )
    .sort(byName);

  const priceOf = (c: CompactCard): number | null =>
    prices.has(c.oid) ? (prices.get(c.oid) ?? null) : c.eur;
  const used = new Set<string>();
  const buys: UpgradeSuggestion[] = [];
  const freeSwaps: UpgradeSuggestion[] = [];
  let spentCents = 0;

  const validAfter = (inCard: CompactCard, outOid: string): boolean => {
    const entries: CommanderDeckInput["cards"] = [];
    for (const p of picks.values()) if (p.card.oid !== outOid) entries.push({ card: p.card, qty: p.qty });
    entries.push({ card: inCard, qty: 1 });
    const v = validateCommanderDeck({ commanders: deck.commanders, cards: entries });
    return v.errors.length <= baseErrors && v.errors.every((e) => baseCodes.has(e.code));
  };

  const reasons = (b: Best): string[] => {
    const l = listed.get(b.c.oid);
    const cRoles = roleOf.get(b.c.oid) ?? [];
    const r = [
      `In ${round(l?.inclusion ?? 0, 0)}% of decks, against ${round(listed.get(b.o.p.card.oid)?.inclusion ?? 0, 0)}% for ${b.o.p.card.name}.`,
    ];
    if ((l?.synergy ?? 0) >= 0.2) r.push(`Strong synergy (+${round(l?.synergy ?? 0, 2)}).`);
    for (const role of cRoles) {
      const lim = limits.get(role);
      if (lim && counts[role] < lim.min) r.push(`Fills a ${role} gap.`);
    }
    for (const role of b.o.roles) {
      const lim = limits.get(role);
      if (lim && counts[role] > lim.max) r.push(`The deck has too much ${role}.`);
    }
    if (b.c.gc) r.push("On the Game Changers list.");
    r.push(b.eur === 0 ? "You own it." : `€${b.eur.toFixed(2)}.`);
    return r;
  };

  const pass = (free: boolean, limit: number): void => {
    const result = free ? freeSwaps : buys;
    while (result.length < limit) {
      const outs: Out[] = [...picks.values()]
        .filter((p) => cuttable(p) && !used.has(p.card.oid))
        .map((p) => {
          const rs = roleOf.get(p.card.oid) ?? p.roles;
          return { p, roles: rs, q: quality(listed.get(p.card.oid), rs, counts, limits, true) };
        })
        .sort((a, b) => a.q - b.q || byName(a.p.card, b.p.card));
      const o = outs[0];
      if (!o) return;
      let best: Best | undefined;
      for (const c of candidates) {
        if (used.has(c.oid) || inDeck.has(c.oid) || owned.has(c.oid) !== free) continue;
        const price = free ? 0 : priceOf(c);
        if (price === null || !Number.isFinite(price) || price < 0) continue;
        const cents = Math.round(price * 100);
        if (!free && (cents > capCents || spentCents + cents > budgetCents)) continue;
        // T-173: the same rule as the upgrader: no swap takes a role below its minimum unless `c` fills it.
        const cRolesNow = roleOf.get(c.oid) ?? [];
        if (o.roles.some((r) => (limits.get(r)?.min ?? -1) >= counts[r] && !cRolesNow.includes(r))) continue;
        const qIn = quality(listed.get(c.oid), cRolesNow, counts, limits, false);
        const gain = qIn - o.q;
        if (gain < minGain) continue;
        const value = (gain * 100) / (1 + price / scale);
        if (!best || value > best.value) best = { c, o, value, eur: price };
      }
      if (!best) return;
      // A swap that would break the deck is dropped and the next best is tried.
      if (!validAfter(best.c, o.p.card.oid)) {
        used.add(best.c.oid);
        continue;
      }
      const l = listed.get(best.c.oid);
      result.push({
        card: best.c,
        replaces: o.p.card,
        valueScore: round(best.value, 3),
        reasons: reasons(best),
        eur: best.eur,
        inclusion: l?.inclusion ?? 0,
        synergy: l?.synergy ?? 0,
      });
      const cRoles = roleOf.get(best.c.oid) ?? [];
      spentCents += Math.round(best.eur * 100);
      used.add(best.c.oid);
      used.add(o.p.card.oid);
      picks.delete(o.p.card.oid);
      inDeck.delete(o.p.card.oid);
      inDeck.add(best.c.oid);
      for (const r of o.roles) counts[r] -= 1;
      for (const r of cRoles) counts[r] += 1;
      picks.set(best.c.oid, {
        card: best.c,
        qty: 1,
        source: free ? "owned" : "buy",
        why: "manual",
        reason: "",
        roles: cRoles,
        eur: best.eur,
        land: false,
      });
    }
  };
  pass(true, maxFree);
  pass(false, maxBuys);
  const rank = (a: UpgradeSuggestion, b: UpgradeSuggestion): number =>
    b.valueScore - a.valueScore || byName(a.card, b.card);
  buys.sort(rank);
  freeSwaps.sort(rank);
  return { buys, freeSwaps, totalEur: round(spentCents / 100, 2), budgetEur };
}
