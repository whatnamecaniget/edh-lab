/**
 * Budget upgrader (F6). Suggests swaps for a built deck: a card the deck lacks comes in, one of its weakest
 * cards goes out. Cards you already own are free swaps, listed apart; buys are limited by a EUR budget.
 * With `lands`, spare basic lands (beyond the land target) make room for spells, and once the deck is at its
 * land target (or no spare basic can leave) bought lands replace basic lands, keeping colour sources and a
 * floor of basics (never a land
 * that always enters tapped and makes fewer than 3 of the deck's colours); a nonbasic land in the deck
 * leaves only in power mode, for a better land the expensive view lifts (see swaps.ts for the rules and the
 * quality model). Power mode also keeps premium cards (PREMIUM_EUR and more) as extras on top of a working
 * deck: role gaps are filled first, each is judged against the cheaper buy that does its job, and answers are
 * compared by the gain beyond minGain of their swaps, so marginal swaps do not add up to beat a real one.
 *
 * How the budget is spent. A swap is worth making when it adds at least minGain to the deck. Answers:
 * - orders: greedy sequences of worthwhile buys, from cheap-first (value per euro at a few price scales,
 *   with and without price tiers) to best-first; every prefix of an order is an answer;
 * - small budgets: every answer the classic value-per-euro greedy (skip a card that does not fit, go on)
 *   gives for a budget up to SMALL_BUDGET_EUR, found by splitting that range wherever a card's fit changes;
 * - each answer then tops up what it leaves with the cheapest worthwhile cards, in a fixed order, until
 *   the next one does not fit: so nothing that fits and is worth buying is ever left out.
 * For a budget, the answer that improves the deck most wins (ties: less spent). No answer depends on the
 * budget except through how far it can top up, which only grows with the budget, so a larger budget never
 * gives a worse deck; planUpgrades reuses the work across budgets. Pure and deterministic (ties on name).
 *
 * Power mode (T-149, `power`): the cards on the power list (build/power.ts) are offered even when the
 * commander's page does not list them, and with `lands` so are lands off the page that make 2 or more of
 * the deck's colours and do not always enter tapped; power cards are worth at least POWER_QUALITY and never
 * leave. A swap needs the same gain at any price: price only limits what fits (T-154). With `expensive`
 * (T-154), what the most expensive decks of the commander play lifts each card's inclusion
 * (upgrade/expensive.ts, weighed by `expensiveWeight`), and the cards only they play are candidates too.
 * With `combos`, a card on the page (at least COMBO_MIN_INCLUSION %) that completes a combo with what is in
 * the deck gains COMBO_BONUS.
 */

import { bracketPartners, COMBO_MIN_INCLUSION, type ComboLink, comboLinks } from "../build/combos.ts";
import { lastingSource, manaPace } from "../build/mana.ts";
import { type CardPool, PoolCache } from "../build/pool.ts";
import {
  fitsIdentity,
  isCedhFastMana,
  isDeckLegal,
  isPowerCard,
  POWER_QUALITY,
  POWER_TEXT,
  powerCardsFor,
  powerGroup,
  tutorHasTargets,
} from "../build/power.ts";
import { BUILD_ROLES, cleanRoles, DEFAULT_ROLE_TAGS } from "../build/targets.ts";
import type { BuildRole, BuiltDeck } from "../build/types.ts";
import type { CompactCard } from "../card.ts";
import { isBasicLand, isLand } from "../card-helpers.ts";
import { type CommanderDeckInput, validateCommanderDeck } from "../deck.ts";
import { BRACKET_LIMITS, BRACKET_NAMES, type Bracket } from "../pod/bracket.ts";
import { edhrecPagesFor } from "../rank/pair.ts";
import type {
  ComboInput,
  EdhrecExpensiveInput,
  EdhrecInput,
  OwnedCard,
  PriceInput,
  RolesInput,
} from "../rank/types.ts";
import { expensivePagesFor, liftedInclusion } from "./expensive.ts";
import {
  alwaysTapped,
  applySwap,
  baseQuality,
  bestSwap,
  byName,
  cheapestSwap,
  colourBits,
  type DeckState,
  effectiveInclusion,
  type HoldRule,
  heldBack,
  type InCard,
  isTheme,
  type Limits,
  type Listed,
  landMakes,
  landQuality,
  type OutCard,
  PREMIUM_EUR,
  pageInclusion,
  plainFixer,
  type Swap,
  sameJob,
  searchesForBasic,
  startState,
  THEME_SYNERGY,
  THEME_TOP,
  worthwhile,
} from "./swaps.ts";

export interface UpgradeOptions {
  /** EUR to spend on cards you do not own. Default 25. */
  budgetEur?: number;
  /** Most EUR for any one bought card. Default: no limit (the budget still applies). */
  maxCardEur?: number;
  /** Most bought swaps. Default: no limit (the budget and the deck's slots still apply). */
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
  /**
   * Also swap lands: spare basic lands make room for spells, and lands replace basic lands (one copy each)
   * once the deck is at its land target or no spare basic can leave, keeping colour sources and a floor of
   * basics; a land that always
   * enters tapped and makes fewer than 3 of the deck's colours never comes in, and a nonbasic land in the
   * deck leaves only in power mode, for a land the expensive view lifts (see swaps.ts). Default false (spells only; a swap's `replaces` is then never a land,
   * which the optimiser's variant builder relies on).
   */
  lands?: boolean;
  /**
   * Power mode (T-149): power cards (build/power.ts) count as strong and are offered off the EDHREC page
   * (with `lands`, so are untapped lands making 2+ of the deck's colours); a power card in the deck never
   * leaves. Default false.
   */
  power?: boolean;
  /**
   * Power mode only (T-154): EDHREC's expensive view (`edhrec-expensive.json.gz`). Cards the most expensive
   * decks play more often are lifted toward their inclusion there, and cards only they play become
   * candidates. Default: none.
   */
  expensive?: EdhrecExpensiveInput;
  /** How much the expensive view counts, 0..1 (the builder passes expensiveWeightFor of its budget). Default 1. */
  expensiveWeight?: number;
  /** Commander Spellbook combos: a listed card that completes one with what is in the deck counts more. */
  combos?: readonly ComboInput[];
  /**
   * Commander bracket the upgrades keep the deck in (1-5, pod/bracket.ts BRACKET_LIMITS; T-173): no swap takes
   * Game Changers, fast mana Game Changers or extra-turn cards over the bracket's caps, brings in mass land
   * denial below 5, or completes a two-card combo where the bracket allows none. Default 3.
   */
  bracket?: 1 | 2 | 3 | 4 | 5;
}

export interface UpgradeSuggestion {
  /** The card to add. */
  card: CompactCard;
  /** The card to cut for it (one copy, for a basic land). */
  replaces?: CompactCard;
  /** Quality gain per price: gain * 100 / (1 + eur / priceScaleEur). Higher is better. */
  valueScore: number;
  /** Quality the swap adds to the deck (see swaps.ts). */
  gain: number;
  /** Short sentences for the UI. */
  reasons: string[];
  /** EUR for one copy; 0 for cards you own. */
  eur: number;
  /** EDHREC inclusion % of the new card for the commander(s). */
  inclusion: number;
  synergy: number;
}

/**
 * Why the buys end where they do. "more": nothing else that fits this budget is clearly better, but a larger
 * budget makes other swaps that add more.
 */
export type UpgradeStopKind = "budget" | "card-cap" | "max-buys" | "no-better" | "more";

export interface UpgradeStop {
  kind: UpgradeStopKind;
  /** One plain sentence for the UI. */
  message: string;
  /** When the sentence names the money left: what it needs to be said again for another amount (restateStop). */
  money?: StopMoney;
}

/** The parts of a stop sentence that names money left. */
export interface StopMoney {
  leftEur: number;
  /** The next card worth buying, when it costs more than is left. */
  next?: { name: string; eur: number };
  /** "no-better": the sentence before ", so €X stays unspent." */
  lead?: string;
  /** Power mode: what is not bought on purpose, said after the money (T-152). */
  tail?: string;
}

/** "A, B and 3 more": at most MAX_NAMED names. */
const MAX_NAMED = 2;
function nameList(names: readonly string[]): string {
  const shown = names.slice(0, MAX_NAMED);
  const more = names.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${more} more`;
  return shown.length <= 1 ? shown.join("") : `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
}

/** What power mode keeps out on purpose (heldBack), in one sentence; "" for nothing. */
function heldText(held: readonly { c: InCard; rule: HoldRule }[], bracket?: number): string {
  const names = (rule: HoldRule): string[] => held.filter((h) => h.rule === rule).map((h) => h.c.card.name);
  const theme = names("theme");
  const mana = names("mana");
  const parts: string[] = [];
  const each = (n: string[]): string => (n.length > 1 ? " each" : "");
  if (theme.length > 0) parts.push(`${nameList(theme)} would${each(theme)} cut a card of the deck's theme`);
  if (mana.length > 0) parts.push(`${nameList(mana)} would${each(mana)} replace a steadier mana source`);
  // T-173: what the deck's bracket keeps out (Game Changers, fast mana, extra turns, two-card combos).
  const barred = names("bracket");
  if (barred.length > 0) {
    const name =
      bracket && BRACKET_NAMES[bracket as Bracket] ? ` (${BRACKET_NAMES[bracket as Bracket]})` : "";
    parts.push(`${nameList(barred)} would${each(barred)} take the deck past bracket ${bracket ?? 3}${name}`);
  }
  return parts.length > 0 ? `Not bought on purpose: ${parts.join("; ")}.` : "";
}

/** EUR as the app shows it: "€1,918.34" (en-IE). */
const euro = (x: number): string =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(x);

function moneyText(m: StopMoney): string {
  const left = Math.max(0, Math.round(m.leftEur * 100) / 100);
  // What power mode keeps out on purpose (T-152), said after the money whenever money is left.
  const tail = left > 0 && m.tail ? ` ${m.tail}` : "";
  if (m.lead !== undefined) return `${m.lead}${left > 0 ? `, so ${euro(left)} stays unspent` : ""}.${tail}`;
  if (m.next && Math.round(m.next.eur * 100) > Math.round(left * 100)) {
    return `The next card worth buying, ${m.next.name}, costs ${euro(m.next.eur)}; ${euro(left)} is left.${tail}`;
  }
  return `${euro(left)} is left.${tail}`;
}

/**
 * The stop with its money said for `leftEur` instead (the builder names what the deck as built leaves: an
 * upgrade that replaces a card the foundation bought frees that card's price). A stop that names no money
 * gets "€X of the budget is not spent." when money is left, so every stop names the amount once.
 */
export function restateStop(stop: UpgradeStop, leftEur: number): UpgradeStop {
  if (!stop.money) {
    const left = Math.round(Math.max(0, leftEur) * 100) / 100;
    return left > 0
      ? { ...stop, message: `${stop.message} ${euro(left)} of the budget is not spent.` }
      : stop;
  }
  const money = { ...stop.money, leftEur };
  return { ...stop, money, message: moneyText(money) };
}

export interface UpgradeResult {
  /** Cards to buy, best value first. */
  buys: UpgradeSuggestion[];
  /** Cards you own that beat a card in the deck, best first. */
  freeSwaps: UpgradeSuggestion[];
  totalEur: number;
  budgetEur: number;
  stop: UpgradeStop;
}

/** Upgrades of one deck for any budget; the work done for one budget is reused for the next. */
export interface UpgradePlan {
  forBudget(budgetEur: number): UpgradeResult;
}

const DEFAULT_BUDGET = 25;
/** The bracket upgrades keep a deck in when none is given (T-173), as the builder's default. */
const DEFAULT_UPGRADE_BRACKET = 3;
/** Price scales of the cheap-first orders, as multiples of priceScaleEur; Infinity = best gain first. */
const ORDER_SCALES = [1, 1 / 8, 1 / 2, 4, Number.POSITIVE_INFINITY];
/** EUR tiers: an order with tiers buys every worthwhile card up to a tier before it looks at the next. */
const TIERS = [2, 10, 50, Number.POSITIVE_INFINITY];
const NO_TIERS = [Number.POSITIVE_INFINITY];
/**
 * Budgets up to this get every answer of the classic value-per-euro greedy (skip a card that does not fit,
 * go on): the budget range is split wherever a card's fit changes, so each split is one exact run.
 */
const SMALL_BUDGET_EUR = 50;
/** Safety bound on those runs' steps; the enumeration is the same for every budget, so the bound is too. */
const MAX_SMALL_STEPS = 4000;

/** What planUpgrades needs of a card pool, worked out once per pool (T-152: and again if it changes). */
interface PoolIndex {
  pool: readonly CompactCard[];
  byOid: ReadonlyMap<string, CompactCard>;
  /** Nonbasic lands legal in Commander, worked out on first use. */
  lands?: CompactCard[];
}

const indexes = new PoolCache<PoolIndex>();

/** The pool as a list and by oracle id (a map pool is its own index). */
const poolIndex = (cards: CardPool): PoolIndex =>
  indexes.get(cards, (list) => ({
    pool: list,
    byOid: Array.isArray(cards)
      ? new Map(list.map((c) => [c.oid, c]))
      : (cards as ReadonlyMap<string, CompactCard>),
  }));

function nonbasicLands(index: PoolIndex): CompactCard[] {
  index.lands ??= index.pool.filter((c) => isLand(c) && !isBasicLand(c) && isDeckLegal(c));
  return index.lands;
}

const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;
/** A candidate's quality with its power floor (as swaps.ts weighs it at best). */
const topQuality = (c: InCard): number => (c.power !== undefined ? Math.max(c.base, c.power) : c.base);
const finite = (n: number | undefined): n is number => typeof n === "number" && Number.isFinite(n);

/**
 * Best inclusion and synergy per card over the commanders' pages; with `expensive` and a weight above 0,
 * each card's lift from the expensive view (the largest over its pages) and the cards only it lists.
 */
function mergeList(
  commanders: readonly CompactCard[],
  edhrec: EdhrecInput,
  expensive: EdhrecExpensiveInput | undefined,
  weight: number,
  noLift: (oid: string) => boolean = () => false,
): Map<string, Listed> {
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
  if (!expensive || !(weight > 0)) return out;
  for (const page of expensivePagesFor(commanders, expensive)) {
    for (const [oid, inc] of page.cards) {
      // cEDH-only fast mana (build/power.ts CEDH_FAST_MANA) is judged on the commander's own page (T-152).
      if (noLift(oid)) continue;
      const prev = out.get(oid);
      const normal = prev && !prev.offPage ? prev.inclusion : 0;
      const lift = liftedInclusion(normal, inc, page.deckCount, weight) - normal;
      if (lift <= 0) continue;
      if (prev) {
        prev.lift = Math.max(prev.lift ?? 0, lift);
        prev.expensive = Math.max(prev.expensive ?? 0, inc);
      } else out.set(oid, { inclusion: 0, synergy: 0, lift, expensive: inc, offPage: true });
    }
  }
  return out;
}

/**
 * Power mode (T-152): the core of the deck's theme, the THEME_TOP nonland cards with the most synergy (and at
 * least THEME_SYNERGY) on each of the commanders' pages (see swaps.ts THEME_MARGIN).
 */
function coreTheme(
  commanders: readonly CompactCard[],
  edhrec: EdhrecInput,
  pool: ReadonlyMap<string, CompactCard>,
): Set<string> {
  const out = new Set<string>();
  for (const page of edhrecPagesFor(commanders, edhrec)) {
    const ranked = page.cards
      .filter(([oid, , syn]) => {
        const c = pool.get(oid);
        return c !== undefined && !isLand(c) && syn >= THEME_SYNERGY;
      })
      .sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : 1));
    for (const [oid] of ranked.slice(0, THEME_TOP)) out.add(oid);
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

/** One answer of the value-per-euro greedy: what it buys for any budget from `lo` cents up. */
interface Leaf {
  lo: number;
  cents: number;
  gain: number;
  steps: Swap[];
}

/** A greedy sequence of swaps from a start state, built lazily as far as a budget needs. */
interface Run {
  score: (gain: number, eur: number) => number;
  tiers: readonly number[];
  tier: number;
  state: DeckState;
  steps: Swap[];
  /** Spend and gain after the first k steps (index k). */
  cents: number[];
  gains: number[];
  done: boolean;
}

/** The best answer so far for a budget: its swaps (built only for the winner), spend and gain. */
interface Answer {
  steps: () => Swap[];
  cents: number;
  gain: number;
}

const ratio =
  (scale: number) =>
  (gain: number, eur: number): number =>
    scale === Number.POSITIVE_INFINITY ? gain : gain / (1 + eur / scale);

/**
 * A plan for upgrading `deck`: `forBudget(b)` gives the same result as suggestUpgrades with budgetEur b
 * (opts.budgetEur is ignored here). Each card is legal and new to the deck (colour identity CR 903.4,
 * singleton CR 903.5b, not banned); each swap is checked with validateCommanderDeck. `prices` (EUR per
 * oracle_id) overrides `CompactCard.eur`; a card with no price is never suggested as a buy.
 */
export function planUpgrades(
  deck: BuiltDeck,
  collection: readonly OwnedCard[],
  cards: CardPool,
  edhrec: EdhrecInput,
  roles: RolesInput,
  prices: PriceInput = new Map(),
  opts: UpgradeOptions = {},
): UpgradePlan {
  // A NaN or infinite option would poison every comparison below, so it falls back to the default.
  const capCents = finite(opts.maxCardEur)
    ? Math.round(Math.max(0, opts.maxCardEur) * 100)
    : Number.POSITIVE_INFINITY;
  const maxBuys =
    finite(opts.maxBuys) || opts.maxBuys === Number.POSITIVE_INFINITY
      ? Math.max(0, Math.floor(opts.maxBuys as number))
      : Number.POSITIVE_INFINITY;
  const maxFree = finite(opts.maxFreeSwaps) ? Math.max(0, Math.floor(opts.maxFreeSwaps)) : 15;
  const minGain = finite(opts.minGain) ? Math.max(0, opts.minGain) : 0.1;
  const scale = finite(opts.priceScaleEur) && opts.priceScaleEur > 0 ? opts.priceScaleEur : 10;
  const lands = opts.lands === true;
  const power = opts.power === true;
  const tags: Record<BuildRole, readonly string[]> = { ...DEFAULT_ROLE_TAGS, ...opts.roleTags };
  const roleOf = roleIndex(roles, tags);
  const index = poolIndex(cards);
  const { pool, byOid: poolByOid } = index;
  const listed = mergeList(
    deck.commanders,
    edhrec,
    power ? opts.expensive : undefined,
    finite(opts.expensiveWeight) ? opts.expensiveWeight : 1,
    (oid) => {
      const c = poolByOid.get(oid);
      return c !== undefined && isCedhFastMana(c);
    },
  );
  const qty = new Map<string, number>();
  for (const e of collection) qty.set(e.oid, (qty.get(e.oid) ?? 0) + e.qty);
  const owned = new Set([...qty].filter(([, n]) => n > 0).map(([oid]) => oid));
  const excluded = new Set(opts.exclude ?? []);
  const limits = new Map<BuildRole, Limits>(
    deck.roles.filter((r) => r.status !== "no-data").map((r) => [r.role, { min: r.min, max: r.max }]),
  );
  // Only combos whose other pieces can be in the deck (in it now, or on the page) can ever count.
  const reachable = new Set([...deck.commanders, ...deck.picks.map((p) => p.card)].map((c) => c.oid));
  for (const oid of listed.keys()) reachable.add(oid);
  const links = new Map<string, ComboLink[]>();
  for (const [oid, ls] of comboLinks(
    opts.combos ?? [],
    deck.colourIdentity,
    new Set(deck.commanders.map((c) => c.oid)),
  )) {
    if (!reachable.has(oid)) continue;
    const kept = ls.filter((l) => l.others.every((o) => reachable.has(o)));
    if (kept.length > 0) links.set(oid, kept);
  }
  const bracketLevel = opts.bracket && BRACKET_LIMITS[opts.bracket] ? opts.bracket : DEFAULT_UPGRADE_BRACKET;
  const { engine, state: start } = startState(deck, listed, limits, {
    lands,
    minGain,
    power,
    links,
    coreTheme: power ? coreTheme(deck.commanders, edhrec, poolByOid) : new Set(),
    bracket: BRACKET_LIMITS[bracketLevel],
    bracketLevel,
    partners: bracketPartners(
      comboLinks(opts.combos ?? [], deck.colourIdentity, new Set(deck.commanders.map((c) => c.oid))),
    ),
  });
  const everyone = [...deck.commanders, ...deck.picks.map((p) => p.card)];
  const inDeck = new Set(everyone.map((c) => c.oid));
  const names = new Set(everyone.map((c) => c.name));
  const priceOf = (c: CompactCard): number | null =>
    prices.has(c.oid) ? (prices.get(c.oid) ?? null) : c.eur;

  // Candidates: on the commander's EDHREC page, legal for this deck, not in it; lands only with `lands`.
  // Power mode adds the power cards and the untapped fixing lands the page does not list.
  const offPage: CompactCard[] = [];
  if (power) {
    offPage.push(...powerCardsFor(pool, deck.colourIdentity));
    if (lands && deck.colourIdentity.length >= 2) {
      for (const c of nonbasicLands(index)) {
        if (!fitsIdentity(c, deck.colourIdentity)) continue;
        // Only lands that tap alone for the colours they name (CR 605.1a): no {1} filters, energy or "any color".
        if (
          landMakes(c, deck.colourIdentity).length >= 2 &&
          !alwaysTapped(c) &&
          plainFixer(c, deck.colourIdentity)
        )
          offPage.push(c);
      }
    }
  }
  const deckCards = deck.picks.map((p) => p.card);
  const candidates: InCard[] = [];
  const seen = new Set<string>();
  for (const oid of [...listed.keys(), ...offPage.map((c) => c.oid)]) {
    const c = poolByOid.get(oid);
    if (!c || seen.has(oid) || excluded.has(oid) || inDeck.has(oid) || names.has(c.name)) continue;
    seen.add(oid);
    // CR 903.4 / 903.5c-d: inside the colour identity, basic land types included.
    if (c.leg.commander !== "legal" || !fitsIdentity(c, deck.colourIdentity)) continue;
    const land = isLand(c);
    if (land && (!lands || isBasicLand(c))) continue;
    const isOwned = owned.has(oid);
    const price = isOwned ? 0 : priceOf(c);
    if (price === null || !Number.isFinite(price) || price < 0) continue;
    const makes = land ? landMakes(c, deck.colourIdentity) : "";
    const l = listed.get(oid);
    const quality = land ? landQuality(l, makes, deck.colourIdentity) : baseQuality(l);
    // A narrow tutor with little to find is not a power card for this deck.
    // A Game Changer is a power card when the commander's own page plays it; what only expensive decks play
    // counts through its lifted inclusion instead (T-154: their decks are the evidence for it).
    const strong = power && isPowerCard(c, pageInclusion(l)) && tutorHasTargets(c, deckCards);
    const fits: readonly ComboLink[] | undefined =
      effectiveInclusion(l) >= COMBO_MIN_INCLUSION ? links.get(oid) : undefined;
    const roles = cleanRoles(roleOf.get(oid) ?? [], land, c);
    const cand: InCard = {
      card: c,
      roles,
      base: quality,
      listed: l,
      land,
      makes,
      mask: colourBits(makes),
      eur: price,
      owned: isOwned,
      tapped: land && alwaysTapped(c),
      searches: searchesForBasic(c),
      need: minGain,
      lasting: lastingSource(c, roles),
      pace: manaPace(c),
      theme: isTheme(l, land),
    };
    if (strong) {
      const group = powerGroup(c);
      cand.power = POWER_QUALITY;
      cand.phrase = group ? POWER_TEXT[group] : "Game Changer";
    }
    if (fits) cand.links = fits;
    candidates.push(cand);
  }
  candidates.sort((a, b) => byName(a.card, b.card));
  const byPrice = [...candidates].sort((a, b) => a.eur - b.eur || byName(a.card, b.card));
  if (power) {
    // Premium cards (owner, 2026-12-09): each is judged against the cheaper buys that do its job, and a role
    // gap goes to the cheapest buy that fills it first (swaps.ts premiumAllowed).
    const buys = byPrice.filter((c) => !c.owned && Math.round(c.eur * 100) <= capCents);
    for (const c of buys) {
      if (c.eur < PREMIUM_EUR) continue;
      const cheaper = buys.filter((a) => a.eur < c.eur && sameJob(c, a));
      if (cheaper.length > 0)
        c.cheaper = cheaper.sort((a, b) => topQuality(b) - topQuality(a) || a.eur - b.eur);
    }
    const roleBuys = new Map<BuildRole, InCard[]>();
    for (const c of buys) {
      for (const r of c.roles) {
        const list = roleBuys.get(r);
        if (list) list.push(c);
        else roleBuys.set(r, [c]);
      }
    }
    engine.roleBuys = roleBuys;
  }

  // A swap that would break the deck is never suggested; checked once per card, against the deck as built.
  const baseCodes = new Set(deck.validation.errors.map((e) => e.code));
  const baseErrors = deck.validation.errors.length;
  const validity = new Map<string, boolean>();
  // Every candidate is legal, new to the deck by name and inside the identity, so a one-for-one swap keeps a
  // valid deck valid; the full check runs only for a deck that already has errors.
  const valid = (c: InCard, o: OutCard): boolean => {
    if (baseErrors === 0) return true;
    const known = validity.get(c.card.oid);
    if (known !== undefined) return known;
    const entries: CommanderDeckInput["cards"] = [];
    let cut = false;
    for (const p of deck.picks) {
      if (!cut && p.card.oid === o.card.oid) {
        cut = true;
        if (p.qty > 1) entries.push({ card: p.card, qty: p.qty - 1 });
      } else entries.push({ card: p.card, qty: p.qty });
    }
    entries.push({ card: c.card, qty: 1 });
    const v = validateCommanderDeck({ commanders: deck.commanders, cards: entries });
    const ok = v.errors.length <= baseErrors && v.errors.every((e) => baseCodes.has(e.code));
    validity.set(c.card.oid, ok);
    return ok;
  };

  // Free swaps first, best gain first; they do not depend on the budget.
  const afterFree = start.clone();
  const free: Swap[] = [];
  while (free.length < maxFree) {
    const s = bestSwap(afterFree, engine, candidates, (c) => c.owned, ratio(Number.POSITIVE_INFINITY), valid);
    if (!s) break;
    applySwap(afterFree, engine, s);
    free.push(s);
  }

  const buyable = (c: InCard): boolean => !c.owned && Math.round(c.eur * 100) <= capCents;
  /**
   * What a swap counts for when answers are compared. Power mode: only its gain beyond minGain (owner,
   * 2026-12-09: marginal swaps must not add up to look better than a real one); else its whole gain.
   */
  const counted = (s: Swap): number => (power ? s.gain - minGain : s.gain);
  const newRun = (score: Run["score"], tiers: readonly number[], state: DeckState): Run => ({
    score,
    tiers,
    tier: 0,
    state,
    steps: [],
    cents: [0],
    gains: [0],
    done: false,
  });
  const cheapFirst = (_gain: number, eur: number): number => -eur;
  const orders: Run[] = [];
  for (const tiers of [NO_TIERS, TIERS]) {
    for (const k of ORDER_SCALES) orders.push(newRun(ratio(k * scale), tiers, afterFree.clone()));
  }
  /** Extends a run while it has spent no more than `budgetCents` and has fewer than `maxLen` steps. */
  const extend = (o: Run, budgetCents: number, maxLen: number): void => {
    while (!o.done && o.steps.length < maxLen && (o.cents[o.steps.length] ?? 0) <= budgetCents) {
      const limit = o.tiers[o.tier] ?? Number.POSITIVE_INFINITY;
      // A cheap-first run looks only at what the money left can pay for: a dearer next step would not fit this
      // budget anyway, and the run goes on from here for a larger one (the steps do not depend on the budget).
      const left = (budgetCents - (o.cents[o.steps.length] ?? 0)) / 100;
      const s =
        o.score === cheapFirst
          ? cheapestSwap(o.state, engine, byPrice, buyable, valid, left)
          : bestSwap(o.state, engine, candidates, (c) => buyable(c) && c.eur <= limit, o.score, valid);
      if (s === "beyond") return;
      if (!s) {
        if (o.tier < o.tiers.length - 1) o.tier += 1;
        else o.done = true;
        continue;
      }
      applySwap(o.state, engine, s);
      o.steps.push(s);
      const n = o.steps.length;
      o.cents[n] = (o.cents[n - 1] ?? 0) + Math.round(s.in.eur * 100);
      o.gains[n] = (o.gains[n - 1] ?? 0) + counted(s);
    }
  };
  /** Longest prefix of `o` within `budgetCents` and `maxLen` steps. */
  const prefixWithin = (o: Run, budgetCents: number, maxLen: number): number => {
    extend(o, budgetCents, maxLen);
    let k = Math.min(o.steps.length, maxLen);
    while (k > 0 && (o.cents[k] ?? 0) > budgetCents) k -= 1;
    return k;
  };
  // Top-ups: after an answer's own swaps, the cheapest worthwhile cards, one fixed order per answer.
  // Answers that reach the same deck (the same swaps, in any order) share one top-up.
  const topUps = new Map<string, Run>();
  const stateKeys = new Map<string, string>();
  const topUp = (id: string, base: () => readonly Swap[]): Run => {
    let key = stateKeys.get(id);
    if (key === undefined) {
      key = base()
        .map((s) => `${s.in.card.oid}>${s.out.card.oid}`)
        .sort()
        .join(",");
      stateKeys.set(id, key);
    }
    let run = topUps.get(key);
    if (!run) {
      const st = afterFree.clone();
      for (const s of base()) applySwap(st, engine, s);
      run = newRun(cheapFirst, NO_TIERS, st);
      topUps.set(key, run);
    }
    return run;
  };

  // Every answer of the value-per-euro greedy for budgets 0..SMALL_BUDGET_EUR, computed once.
  let leaves: Leaf[] | undefined;
  const smallAnswers = (): Leaf[] => {
    if (leaves) return leaves;
    const found: Leaf[] = [];
    let work = 0;
    const byValue = ratio(scale);
    const visit = (
      st: DeckState,
      skipped: ReadonlySet<string>,
      steps: Swap[],
      cents: number,
      gain: number,
      lo: number,
      hi: number,
    ): void => {
      for (;;) {
        work += 1;
        const s =
          steps.length >= maxBuys || work > MAX_SMALL_STEPS
            ? undefined
            : bestSwap(
                st,
                engine,
                candidates,
                (c) => buyable(c) && !skipped.has(c.card.oid) && cents + Math.round(c.eur * 100) <= hi,
                byValue,
                valid,
              );
        if (!s) {
          found.push({ lo, cents, gain, steps });
          return;
        }
        const need = cents + Math.round(s.in.eur * 100);
        if (need > lo) {
          // Budgets below `need`: this card never fits (spending only grows), so it is skipped for good.
          visit(st.clone(), new Set([...skipped, s.in.card.oid]), [...steps], cents, gain, lo, need - 1);
          lo = need;
        }
        applySwap(st, engine, s);
        steps.push(s);
        cents = need;
        gain += counted(s);
      }
    };
    visit(afterFree.clone(), new Set(), [], 0, 0, 0, SMALL_BUDGET_EUR * 100);
    // Only answers better than every one available at a lower budget can win.
    found.sort((a, b) => a.lo - b.lo);
    leaves = [];
    let top = Number.NEGATIVE_INFINITY;
    for (const leaf of found) {
      if (leaf.gain > top + 1e-9) {
        leaves.push(leaf);
        top = leaf.gain;
      }
    }
    return leaves;
  };

  const suggestion = (s: Swap): UpgradeSuggestion => {
    const reasons = [...s.reasons];
    if (s.in.card.gc && s.in.phrase !== "Game Changer") reasons.push("Game Changer.");
    reasons.push(s.in.owned ? "You own it." : `${euro(s.in.eur)}.`);
    return {
      card: s.in.card,
      replaces: s.out.card,
      valueScore: round((s.gain * 100) / (1 + s.in.eur / scale), 3),
      gain: round(s.gain, 6),
      reasons,
      eur: s.in.eur,
      inclusion: s.in.listed?.inclusion ?? 0,
      synergy: s.in.listed?.synergy ?? 0,
    };
  };
  const rank = (a: UpgradeSuggestion, b: UpgradeSuggestion): number =>
    b.valueScore - a.valueScore || byName(a.card, b.card);
  const freeSwaps = free.map(suggestion).sort(rank);

  // The answer at an unlimited budget (built once, only when a stop sentence needs it).
  let unlimited: { steps: Swap[]; cents: number; gain: number } | undefined;
  const noLimit = (): { steps: Swap[]; cents: number; gain: number } => {
    unlimited ??= solve(Number.MAX_SAFE_INTEGER);
    return unlimited;
  };
  const stopFor = (
    steps: readonly Swap[],
    budgetEur: number,
    spentCents: number,
    gain: number,
  ): UpgradeStop => {
    const k = steps.length;
    const st = afterFree.clone();
    for (const s of steps) applySwap(st, engine, s);
    const worth = worthwhile(st, engine, candidates, (c) => !c.owned)
      .filter((w) => valid(w.c, w.out))
      .sort((a, b) => a.c.eur - b.c.eur || byName(a.c.card, b.c.card));
    const inCap = worth.filter((w) => buyable(w.c));
    if (k >= maxBuys && inCap.length > 0) {
      return {
        kind: "max-buys",
        message: `Stopped at ${k} ${k === 1 ? "buy" : "buys"}, the most asked for.`,
      };
    }
    if (worth.length === 0) {
      // Nothing more fits these swaps; a larger budget may still swap differently and add more.
      const more = budgetEur > 0 && maxBuys === Number.POSITIVE_INFINITY ? noLimit() : undefined;
      if (more && more.gain > gain + 1e-9) {
        const have = new Set(steps.map((s) => s.in.card.oid));
        const extra = more.steps
          .filter((s) => !have.has(s.in.card.oid))
          .sort((a, b) => b.gain - a.gain || byName(a.in.card, b.in.card))
          .slice(0, 3)
          .map((s) => `${s.in.card.name} (${euro(s.in.eur)})`);
        return {
          kind: "more",
          message: `Nothing else this budget can buy is clearly better. With more money, other swaps add more, such as ${extra.join(", ")}.`,
        };
      }
      // Unspent money is fine when nothing is worth it (owner, 2026-12-09): say how much and why, and what the
      // deck keeps on purpose (T-152).
      const held = heldBack(st, engine, candidates, buyable).filter((h) => valid(h.c, h.out));
      const tail = heldText(held, engine.bracketLevel);
      const money: StopMoney = {
        leftEur: Math.max(0, Math.round(budgetEur * 100) - spentCents) / 100,
        lead: power
          ? "Nothing else is clearly better than a card in the deck, at any price"
          : "Nothing else on the commander's EDHREC page is clearly better than a card in the deck",
        ...(tail ? { tail } : {}),
      };
      return { kind: "no-better", message: moneyText(money), money };
    }
    const next = inCap[0];
    if (!next) {
      return {
        kind: "card-cap",
        message: `The cards still worth buying cost more than your ${euro(capCents / 100)} limit per card.`,
      };
    }
    if (budgetEur <= 0) return { kind: "budget", message: "Set a budget to see cards to buy." };
    // Every answer is topped up with the cheapest worthwhile cards, so the next one costs more than is left.
    const tail = heldText(
      heldBack(st, engine, candidates, buyable).filter((h) => valid(h.c, h.out)),
      engine.bracketLevel,
    );
    const money: StopMoney = {
      leftEur: Math.max(0, Math.round(budgetEur * 100) - spentCents) / 100,
      next: { name: next.c.card.name, eur: next.c.eur },
      ...(tail ? { tail } : {}),
    };
    return { kind: "budget", message: moneyText(money), money };
  };

  /** The best answer for a budget in cents: its swaps, spend and gain. */
  const solve = (budgetCents: number): { steps: Swap[]; cents: number; gain: number } => {
    let best: Answer | undefined;
    // An answer: `len` swaps from `base()` costing `cents`, then the top-up that fits.
    const consider = (
      key: string,
      len: number,
      base: () => readonly Swap[],
      cents: number,
      gain: number,
    ): void => {
      if (cents > budgetCents) return;
      const run = topUp(key, base);
      const k = prefixWithin(run, budgetCents - cents, maxBuys - len);
      const total = gain + (run.gains[k] ?? 0);
      const spent = cents + (run.cents[k] ?? 0);
      if (!best || total > best.gain + 1e-9 || (Math.abs(total - best.gain) <= 1e-9 && spent < best.cents)) {
        best = { steps: () => [...base(), ...run.steps.slice(0, k)], cents: spent, gain: total };
      }
    };
    consider("root", 0, () => [], 0, 0);
    orders.forEach((o, i) => {
      const k = prefixWithin(o, budgetCents, maxBuys);
      for (let j = 1; j <= k; j++) {
        consider(`o${i}:${j}`, j, () => o.steps.slice(0, j), o.cents[j] ?? 0, o.gains[j] ?? 0);
      }
    });
    // Leaves only from a positive budget: the family still only grows with the budget.
    const small = Math.min(budgetCents, SMALL_BUDGET_EUR * 100);
    if (budgetCents > 0) {
      smallAnswers().forEach((leaf, i) => {
        if (leaf.lo <= small) consider(`l${i}`, leaf.steps.length, () => leaf.steps, leaf.cents, leaf.gain);
      });
    }
    const chosen = best as Answer;
    return { steps: chosen.steps(), cents: chosen.cents, gain: chosen.gain };
  };

  return {
    forBudget(budget: number): UpgradeResult {
      const budgetEur = Math.max(0, finite(budget) ? budget : DEFAULT_BUDGET);
      const chosen = solve(Math.round(budgetEur * 100));
      const steps = chosen.steps;
      return {
        buys: steps.map(suggestion).sort(rank),
        freeSwaps: freeSwaps.map((s) => ({ ...s, reasons: [...s.reasons] })),
        totalEur: round(chosen.cents / 100, 2),
        budgetEur,
        stop: stopFor(steps, budgetEur, chosen.cents, chosen.gain),
      };
    },
  };
}

/**
 * Ranked swaps for `deck` at `opts.budgetEur` (default 25 EUR); see planUpgrades. Total spend never
 * exceeds the budget.
 */
export function suggestUpgrades(
  deck: BuiltDeck,
  collection: readonly OwnedCard[],
  cards: CardPool,
  edhrec: EdhrecInput,
  roles: RolesInput,
  prices: PriceInput = new Map(),
  opts: UpgradeOptions = {},
): UpgradeResult {
  return planUpgrades(deck, collection, cards, edhrec, roles, prices, opts).forBudget(
    opts.budgetEur ?? DEFAULT_BUDGET,
  );
}
