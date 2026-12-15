/**
 * Deck builder (F5): a legal Commander 99 from owned cards, plus optional cheap buys under a EUR budget.
 *
 * Candidates: owned cards (and, with a budget, cards on the commanders' EDHREC lists with a known price)
 * that are legal in Commander, inside the combined colour identity (CR 903.4, 903.5c; basic land types too,
 * 903.5d), not a commander and not excluded. One card per name (CR 903.5b); basic lands are handled apart:
 * free, never bought, any number (903.5b). Cards missing from EDHREC still qualify, scored by role tags.
 *
 * Score of a candidate (i = inclusion / 100, s = synergy, both the best over the commanders' pages):
 *   on the EDHREC list:  0.1 + i + 0.5·max(0, s)
 *   off the list:        0.01 + 0.04·popularity (from CompactCard.rank) + 0.03·min(2, roles)
 *   × (1 + variety·(u − ½)), u a seeded hash of the oracle id;
 *   a buy × 0.7 / (1 + eur / scale): value per euro, so the budget goes on cheap cards first; the scale is
 *   2 EUR up to 100 EUR of budget and grows to 50 EUR at 2000 EUR (budgetEase).
 * A power card (power.ts) scores as if at least 50 % of decks played it.
 * Lands get + 0.15 per extra identity colour they make (multicolour decks only).
 * Roles come from Tagger tags (cleanRoles: land searchers tagged `tutor` count as ramp, not tutors).
 *
 * Steps, each greedy and deterministic (ties: seeded hash, then oracle id):
 * 0. Combos with the commander (combos.ts): a card on the page that completes one, owned or affordable.
 * 1. Role minimums, in BUILD_ROLES order: the best nonland card with the role, until the minimum is met.
 * 2. The other nonland slots (99 − land target): the best card, × 0.6 if its curve bucket is full. Buys here
 *    need at least `minBuyInclusion` % inclusion (10 %, easing to 5 % with the budget; power cards need none). A card does not take a role above its maximum, unless
 *    the slot would otherwise go to a basic land: then a second pass lifts the caps (role status "over").
 * 3. Nonbasic lands, up to the land target: those on the EDHREC list or making 2+ identity colours; at most
 *    4 lands that make none of a coloured deck's colours, and at most 4 that always enter tapped (CR
 *    614.1d), a bought one making at least 3 of the deck's colours; bought lands leave one basic land per
 *    card that searches for one. Owned lands first; only fixing lands (2+
 *    colours) are bought, and only for slots a basic would otherwise take. Role caps do not apply.
 * 4. Basic lands for the remaining land slots and any nonland slots left empty, split between the colours
 *    by the pips of the nonland cards (each colour at least 15 %), net of the nonbasic lands' sources.
 *    Without a basic land for the identity (no Wastes in the pool), owned lands and then any remaining
 *    owned card fill in; what still cannot be filled is reported as a shortfall.
 * Every pick carries a reason; shortfalls are reported, never patched with illegal cards.
 * 5. With budget left: upgrades (upgrades.ts), swaps judged by how much better they make the deck, at any
 *    price; with `expensive`, what the most expensive decks of the commander play counts as the budget eases,
 *    up to its 500 EUR level (expensiveWeightFor, T-157).
 * Ramp and tutor caps ease with the budget (easeTargets).
 */
import type { ColourString, CompactCard } from "../card.ts";
import { basicLandTypeColours, isBasicLand, isLand, parseTypeLine } from "../card-helpers.ts";
import { COLOUR_ORDER, type Colour } from "../colour.ts";
import { combinedColourIdentity } from "../commander.ts";
import { DECK_SIZE } from "../deck.ts";
import { edhrecPagesFor } from "../rank/pair.ts";
import type { ComboInput, EdhrecInput, OwnedCard, RolesInput } from "../rank/types.ts";
import { profileCard } from "../sim/profile.ts";
import { alwaysTapped, searchesForBasic } from "../upgrade/swaps.ts";
import { COMBO_MIN_INCLUSION, type ComboLink, comboLinks, comboText, completedCombo } from "./combos.ts";
import { lastingSource } from "./mana.ts";
import { type CardPool, PoolCache } from "./pool.ts";
import { fitsIdentity, isDeckLegal, isPowerCard, POWER_QUALITY } from "./power.ts";
import { finaliseDeck, landColours, manaPips, roleLabel, rolesWithData } from "./stats.ts";
import {
  BUILD_ROLES,
  CURVE_BUCKETS,
  cleanRoles,
  curveBucket,
  DEFAULT_ROLE_TAGS,
  easeTargets,
  resolveTargets,
} from "./targets.ts";
import type {
  BuildOptions,
  BuildPick,
  BuildRole,
  BuildTargets,
  BuiltDeck,
  PickWhy,
  ResolvedTargets,
  Shortfall,
} from "./types.ts";
import { upgradeDeck } from "./upgrades.ts";

const BUY_FACTOR = 0.7;
/** EUR at which a buy's score halves (on top of BUY_FACTOR), at budgets up to EASE_FROM_EUR. */
const BUY_PRICE_SCALE = 2;
/** The price scale at budgets from EASE_TO_EUR: a 56 EUR card keeps about 30 % of its score, not 2 %. */
const BUY_PRICE_SCALE_MAX = 50;
/** The inclusion floor for buys at budgets from EASE_TO_EUR (10 % up to EASE_FROM_EUR). */
const MIN_BUY_INCLUSION_EASED = 5;
const MIN_BUY_INCLUSION = 10;
/** Most lands that always enter tapped (CR 614.1d), and the fewest of the deck's colours such a land makes. */
export const MAX_TAPPED_LANDS = 4;
export const TAPPED_LAND_MIN_COLOURS = 3;
/** Budgets up to this build as before; from EASE_TO_EUR the limits are fully eased (see budgetEase). */
export const EASE_FROM_EUR = 100;
export const EASE_TO_EUR = 2000;

/**
 * How far a budget eases the builder's limits: 0 up to EASE_FROM_EUR, 1 from EASE_TO_EUR, on a log scale
 * in between (200 EUR ≈ 0.23, 500 ≈ 0.54, 1000 ≈ 0.77). It eases the price penalty on buys, the inclusion
 * floor for buys and the ramp and tutor caps.
 */
export function budgetEase(budgetEur: number): number {
  if (!Number.isFinite(budgetEur) || budgetEur <= EASE_FROM_EUR) return 0;
  return Math.min(1, Math.log(budgetEur / EASE_FROM_EUR) / Math.log(EASE_TO_EUR / EASE_FROM_EUR));
}

/** The budget above which what expensive decks play counts no more (owner, T-157). */
export const EXPENSIVE_CAP_EUR = 500;

/**
 * How much what the most expensive decks play counts at a budget (T-157): budgetEase up to EXPENSIVE_CAP_EUR,
 * then held at its value there (about 0.54). In Forge (T-154), Edgar's and Atraxa's 500 EUR decks won more
 * than their 1000 EUR ones, whose higher weight traded creatures and removal for tutors and tax engines. The
 * other limits (price penalty, inclusion floor, ramp and tutor caps) still ease up to EASE_TO_EUR.
 */
export function expensiveWeightFor(budgetEur: number): number {
  return budgetEase(Math.min(budgetEur, EXPENSIVE_CAP_EUR));
}
/** Most the ramp floor (T-152) raises the ramp minimum above its base. */
export const RAMP_FLOOR_EXTRA = 2;
/** Mana sources of the 100 EUR build a bigger budget may trade for better spells before the floor holds. */
export const RAMP_FLOOR_SLACK = 1;
const FULL_BUCKET_FACTOR = 0.6;
const FIXING_BONUS = 0.15;
const MAX_COLOURLESS_LANDS = 4;
const MIN_COLOUR_SHARE = 0.15;
const SYNERGY_REASON = 0.3;

interface Config {
  seed: number;
  variety: number;
  budgetEur: number;
  maxCardEur: number;
  minBuyInclusion: number;
  /** EUR at which a buy's score halves, eased by the budget. */
  priceScale: number;
  prices: ReadonlyMap<string, number | null> | undefined;
  combos: readonly ComboInput[];
  exclude: ReadonlySet<string>;
  roleTags: Record<BuildRole, readonly string[]>;
}

const finiteAtLeast = (v: number | undefined, fallback: number, min: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= min ? v : fallback;

function resolveOptions(opts: BuildOptions): Config {
  const roleTags = { ...DEFAULT_ROLE_TAGS };
  for (const role of BUILD_ROLES) {
    const tags = opts.roleTags?.[role];
    if (tags) roleTags[role] = tags;
  }
  const budgetEur = finiteAtLeast(opts.budgetEur, 0, 0);
  // The foundation's price penalty and inclusion floor ease up to EXPENSIVE_CAP_EUR and hold there (T-152): above
  // it the foundation stays the 500 EUR one, and the money goes to swaps judged on their gain. Before, every
  // budget re-picked the foundation, and a dearer one could drop mana sources a cheaper one played.
  const ease = budgetEase(Math.min(budgetEur, EXPENSIVE_CAP_EUR));
  return {
    seed: Math.floor(finiteAtLeast(opts.seed, 1, Number.NEGATIVE_INFINITY)),
    variety: Math.min(1, finiteAtLeast(opts.variety, 0, 0)),
    budgetEur,
    maxCardEur: finiteAtLeast(opts.maxCardEur, Number.POSITIVE_INFINITY, 0),
    minBuyInclusion: finiteAtLeast(
      opts.minBuyInclusion,
      MIN_BUY_INCLUSION - (MIN_BUY_INCLUSION - MIN_BUY_INCLUSION_EASED) * ease,
      0,
    ),
    // Geometric: 2 EUR, about 4 at 200 EUR, 11 at 500, 24 at 1000, 50 from 2000.
    priceScale: BUY_PRICE_SCALE * (BUY_PRICE_SCALE_MAX / BUY_PRICE_SCALE) ** ease,
    prices: opts.prices,
    combos: opts.combos ?? [],
    exclude: new Set(opts.exclude ?? []),
    roleTags,
  };
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Seeded hash of a string to [0, 1) (FNV-1a, then a murmur3 finaliser). */
function hashUnit(seed: number, s: string): number {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

interface Candidate {
  card: CompactCard;
  owned: boolean;
  eur: number | null;
  inclusion?: number;
  synergy?: number;
  roles: BuildRole[];
  land: boolean;
  bucket: number;
  /** Land: identity colours it makes. */
  makes: ColourString;
  /** Land: always enters tapped (CR 614.1d). */
  tapped: boolean;
  /** On the power list, or a Game Changer the page plays (see power.ts). */
  power: boolean;
  /**
   * A nonland card with the ramp role that makes mana (mana.ts lastingSource, or text unknown): only these fill
   * the ramp minimum.
   */
  source: boolean;
  /** A combo it completes with the commanders alone, when the page shows it fits. */
  combo?: ComboLink;
  score: number;
  tie: number;
}

/** Best inclusion and synergy per card over the commanders' EDHREC pages. */
function mergeEdhrec(
  commanders: readonly CompactCard[],
  edhrec: EdhrecInput,
): Map<string, { inclusion: number; synergy: number }> {
  const out = new Map<string, { inclusion: number; synergy: number }>();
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

/** The basic land per colour ("C" = Wastes): plain over snow, then by name. */
function findBasics(pool: Iterable<CompactCard>): Map<Colour | "C", CompactCard> {
  const best = new Map<Colour | "C", { card: CompactCard; snow: boolean }>();
  for (const card of pool) {
    if (!card.type.includes("Basic") || !isBasicLand(card) || !isDeckLegal(card)) continue;
    const made = basicLandTypeColours(card);
    const key = made === "" ? "C" : made.length === 1 ? (made as Colour) : undefined;
    if (!key) continue;
    const snow = parseTypeLine(card.type).supertypes.includes("Snow");
    const prev = best.get(key);
    if (!prev || (prev.snow && !snow) || (prev.snow === snow && cmp(card.name, prev.card.name) < 0)) {
      best.set(key, { card, snow });
    }
  }
  return new Map([...best].map(([k, v]) => [k, v.card]));
}

const pct = (x: number): string => `${Math.round(x)}%`;
const eurText = (x: number): string => `€${x.toFixed(2)}`;

function listText(c: Candidate): string {
  if (c.inclusion === undefined) return "";
  const syn = (c.synergy ?? 0) >= SYNERGY_REASON ? `, synergy +${(c.synergy ?? 0).toFixed(2)}` : "";
  return `In ${pct(c.inclusion)} of decks${syn}.`;
}

function colourList(colours: string): string {
  const cs = [...colours];
  if (cs.length <= 1) return cs.join("");
  return `${cs.slice(0, -1).join(", ")} and ${cs[cs.length - 1]}`;
}

function toPick(c: Candidate, why: PickWhy, lead: string): BuildPick {
  const parts = [lead, listText(c), c.power && !c.land ? "Power card." : ""];
  if (!c.owned) parts.push(c.eur === null ? "Buy." : `Buy for ${eurText(c.eur)}.`);
  const pick: BuildPick = {
    card: c.card,
    qty: 1,
    source: c.owned ? "owned" : "buy",
    why,
    reason: parts.filter((p) => p !== "").join(" "),
    roles: [...c.roles],
    eur: c.eur,
    land: c.land,
  };
  if (c.inclusion !== undefined) pick.inclusion = c.inclusion;
  if (c.synergy !== undefined) pick.synergy = c.synergy;
  return pick;
}

/** Highest score first; ties by seeded hash, then oracle id. */
const byScore = (a: Candidate, b: Candidate): number =>
  b.score - a.score || a.tie - b.tie || cmp(a.card.oid, b.card.oid);

/**
 * Per card pool (the same 30,000 cards for every build): the pool by oracle id, and the basic land per colour.
 * Kept per pool object and worked out again if the pool changes in place (pool.ts).
 */
interface PoolFacts {
  map: ReadonlyMap<string, CompactCard>;
  basics: ReadonlyMap<Colour | "C", CompactCard>;
}

const poolFacts = new PoolCache<PoolFacts>();

function factsOf(cards: CardPool): PoolFacts {
  return poolFacts.get(cards, (list) => {
    let map: ReadonlyMap<string, CompactCard>;
    if (Array.isArray(cards)) {
      const m = new Map<string, CompactCard>();
      for (const c of list) m.set(c.oid, c);
      map = m;
    } else map = cards as ReadonlyMap<string, CompactCard>;
    return { map, basics: findBasics(list) };
  });
}

interface BuildState {
  cfg: Config;
  targets: ResolvedTargets;
  hasData: Record<BuildRole, boolean>;
  roleCounts: Record<BuildRole, number>;
  /** Nonland picks with the ramp role that make mana (Candidate.source). */
  sources: number;
  curve: number[];
  spentCents: number;
  taken: Set<string>;
}

function newState(cfg: Config, targets: ResolvedTargets, hasData: Record<BuildRole, boolean>): BuildState {
  return {
    cfg,
    targets,
    hasData,
    roleCounts: Object.fromEntries(BUILD_ROLES.map((r) => [r, 0])) as Record<BuildRole, number>,
    sources: 0,
    curve: new Array<number>(CURVE_BUCKETS).fill(0),
    spentCents: 0,
    taken: new Set(),
  };
}

function affordable(st: BuildState, c: Candidate): boolean {
  if (c.owned) return true;
  if (c.eur === null || c.eur > st.cfg.maxCardEur) return false;
  return st.spentCents + Math.round(c.eur * 100) <= Math.round(st.cfg.budgetEur * 100);
}

/** Taking the card keeps every role (with data) at or under its maximum. */
function underRoleMax(st: BuildState, c: Candidate): boolean {
  return c.roles.every((r) => !st.hasData[r] || st.roleCounts[r] + 1 <= st.targets.roles[r].max);
}

function take(st: BuildState, c: Candidate): void {
  st.taken.add(c.card.oid);
  if (!c.land) for (const r of c.roles) st.roleCounts[r] += 1;
  if (c.source) st.sources += 1;
  if (!c.land) st.curve[c.bucket] = (st.curve[c.bucket] ?? 0) + 1;
  if (!c.owned && c.eur !== null) st.spentCents += Math.round(c.eur * 100);
}

/** Oracle ids with a positive owned quantity (several entries per card are summed). */
function ownedOids(collection: readonly OwnedCard[]): Set<string> {
  const qty = new Map<string, number>();
  for (const e of collection) qty.set(e.oid, (qty.get(e.oid) ?? 0) + e.qty);
  return new Set([...qty].filter(([, n]) => n > 0).map(([oid]) => oid));
}

function collectCandidates(
  commanders: readonly CompactCard[],
  identity: ColourString,
  owned: ReadonlySet<string>,
  cardMap: ReadonlyMap<string, CompactCard>,
  list: ReadonlyMap<string, { inclusion: number; synergy: number }>,
  rolesOf: ReadonlyMap<string, BuildRole[]>,
  cfg: Config,
): Candidate[] {
  const commanderOids = new Set(commanders.map((c) => c.oid));
  const commanderNames = new Set(commanders.map((c) => c.name));
  const links = comboLinks(cfg.combos, identity, commanderOids);
  const oids = new Set(owned);
  if (cfg.budgetEur > 0) for (const oid of list.keys()) oids.add(oid);
  const byName = new Map<string, Candidate>();
  for (const oid of [...oids].sort(cmp)) {
    const card = cardMap.get(oid);
    if (!card || commanderOids.has(oid) || commanderNames.has(card.name) || cfg.exclude.has(oid)) continue;
    if (!isDeckLegal(card) || !fitsIdentity(card, identity) || isBasicLand(card)) continue;
    const isOwned = owned.has(oid);
    const eur = cfg.prices?.has(oid) ? (cfg.prices.get(oid) ?? null) : card.eur;
    const entry = list.get(oid);
    if (!isOwned && (entry === undefined || entry.inclusion <= 0)) continue;
    const land = isLand(card);
    const roles = cleanRoles(rolesOf.get(oid) ?? [], land, card);
    const makes = land ? landColours(card, identity) : "";
    const tie = hashUnit(cfg.seed, oid);
    // A power card counts as a staple in at least half the decks: its price, not its strength, keeps it rare.
    const power = isPowerCard(card, entry?.inclusion);
    const inclusion = power ? Math.max(entry?.inclusion ?? 0, POWER_QUALITY * 100) : entry?.inclusion;
    let score =
      inclusion !== undefined
        ? 0.1 + inclusion / 100 + 0.5 * Math.max(0, entry?.synergy ?? 0)
        : 0.01 +
          (card.rank ? 0.04 * (1 - Math.min(1, card.rank / 30000)) : 0) +
          0.03 * Math.min(2, roles.length);
    if (land && identity.length >= 2 && makes.length >= 2) score += FIXING_BONUS * (makes.length - 1);
    score *= 1 + cfg.variety * (hashUnit(cfg.seed ^ 0x5bd1e995, oid) - 0.5);
    if (!isOwned) score *= BUY_FACTOR / (1 + (eur ?? 0) / cfg.priceScale);
    const c: Candidate = {
      card,
      owned: isOwned,
      eur,
      roles,
      land,
      bucket: curveBucket(card.mv),
      makes,
      tapped: land && entersTapped(card),
      power,
      // A card whose text is not known keeps the benefit of the doubt, as cleanRoles gives it.
      source: !land && roles.includes("ramp") && (card.text === "" || lastingSource(card, roles)),
      score,
      tie,
    };
    // A combo with the commander fits when the page plays the piece (never forced in from off the page).
    const combo = land ? undefined : completedCombo(links, oid, (o) => commanderOids.has(o));
    if (combo && (entry?.inclusion ?? 0) >= COMBO_MIN_INCLUSION) c.combo = combo;
    if (entry) {
      c.inclusion = entry.inclusion;
      c.synergy = entry.synergy;
    }
    const prev = byName.get(card.name);
    if (!prev || (c.owned && !prev.owned)) byName.set(card.name, c);
  }
  return [...byName.values()].sort(byScore);
}

/**
 * A land that enters tapped in the first turns: always (alwaysTapped, CR 614.1d), or as the goldfish plays it
 * (Turbulent Fen's "unless your opponents control eight or more lands"); fetchlands that put their land onto
 * the battlefield tapped are left to alwaysTapped.
 */
function entersTapped(card: CompactCard): boolean {
  if (alwaysTapped(card)) return true;
  const land = profileCard(card, 31, []).land;
  return land?.tapped === "always" && land.fetch === undefined;
}

/** Smallest edge over a basic land a bought land must have, before its price (as the upgrader's minGain). */
const LAND_MIN_EDGE = 0.1;
/**
 * The foundation buys lands for value: per EUR a bought land costs, its edge over a basic must be this much
 * larger (0.1 per 100 EUR). Dearer lands are not left out: the upgrade stage weighs them against every other
 * swap on their gain alone (T-154), so the foundation does not spend the budget on lands first.
 */
const FOUNDATION_LAND_EDGE_PER_EUR = 0.001;

/** A land's edge over a basic: its listed quality plus the fixing bonus, as the upgrader weighs it. */
const landEdge = (c: Candidate, identity: ColourString): number =>
  (c.inclusion ?? 0) / 100 +
  0.3 * (c.synergy ?? 0) +
  (identity.length >= 2 && c.makes.length >= 2 ? FIXING_BONUS * (c.makes.length - 1) : 0);

/** Step 3: nonbasic lands. Role caps do not apply: a land never displaces a spell, only a basic. */
function pickLands(
  st: BuildState,
  lands: readonly Candidate[],
  identity: ColourString,
  picks: BuildPick[],
  searchers: number,
): void {
  let colourless = 0;
  let count = 0;
  let tapped = 0;
  // Cards that search for a basic land (Cultivate, Farseek, fetchlands) need basics to find: a bought land
  // never takes the deck below one basic per searcher (owned lands come first, as before).
  let wanted = searchers;
  // Owned lands first: a bought land only replaces a basic, never an owned land.
  const ordered = [...lands.filter((c) => c.owned), ...lands.filter((c) => !c.owned)];
  for (const c of ordered) {
    if (count >= st.targets.lands) break;
    const fixing = identity.length >= 2 && c.makes.length >= 2;
    if (c.inclusion === undefined && !fixing && !c.power) continue;
    // CR 614.1d: a land that always enters tapped costs a turn's mana: at most a few, and a bought one only
    // for real fixing (owned ones are free, so the cap alone applies to them).
    if (c.tapped && tapped >= MAX_TAPPED_LANDS) continue;
    if (c.tapped && !c.owned && c.makes.length < TAPPED_LAND_MIN_COLOURS) continue;
    // Only fixing lands are worth buying; anything else a free basic land replaces. The foundation buys them
    // for value (the dearer, the clearer the edge); the upgrade stage judges dear ones on their gain alone.
    if (!c.owned && (!fixing || (c.inclusion ?? 0) < st.cfg.minBuyInclusion)) continue;
    if (!c.owned && landEdge(c, identity) < LAND_MIN_EDGE + FOUNDATION_LAND_EDGE_PER_EUR * (c.eur ?? 0))
      continue;
    const none = identity.length > 0 && c.makes === "";
    if (none && colourless >= MAX_COLOURLESS_LANDS) continue;
    const searches = searchesForBasic(c.card) ? 1 : 0;
    if (!c.owned && st.targets.lands - count - 1 < wanted + searches) continue;
    if (!affordable(st, c)) continue;
    take(st, c);
    count += 1;
    wanted += searches;
    if (none) colourless += 1;
    if (c.tapped) tapped += 1;
    const lead = c.makes.length >= 2 ? `Land that makes ${colourList(c.makes)}.` : "Land.";
    picks.push(toPick(c, "land", lead));
  }
}

/**
 * Step 0: cards that complete a combo with the commanders (on the page with at least COMBO_MIN_INCLUSION
 * %), owned or bought whatever the price penalty, when the budget can pay for them.
 */
function pickCombos(
  st: BuildState,
  nonlands: readonly Candidate[],
  slots: number,
  commanders: readonly CompactCard[],
  picks: BuildPick[],
): void {
  const names = commanders.map((c) => c.name);
  for (const c of nonlands) {
    if (picks.length >= slots) return;
    if (!c.combo || st.taken.has(c.card.oid) || !affordable(st, c)) continue;
    take(st, c);
    const what = comboText(c.combo.produces);
    picks.push(toPick(c, "combo", `Combo with ${names.join(" and ")}: ${what}.`));
  }
}

/**
 * Step 1: role minimums. The ramp minimum is filled with mana sources only (T-152): Tagger tags recursion and
 * flip cards ramp (Sun Titan, Carmen, Legion's Landing), which make no mana, and took the slots of Talismans.
 */
function pickRoles(st: BuildState, nonlands: readonly Candidate[], slots: number, picks: BuildPick[]): void {
  for (const role of BUILD_ROLES) {
    if (!st.hasData[role]) continue;
    const { min } = st.targets.roles[role];
    const count = (): number => (role === "ramp" ? st.sources : st.roleCounts[role]);
    for (const c of nonlands) {
      if (count() >= min || picks.length >= slots) break;
      if (st.taken.has(c.card.oid) || !c.roles.includes(role) || (role === "ramp" && !c.source)) continue;
      if (!affordable(st, c) || !underRoleMax(st, c)) continue;
      take(st, c);
      const lead = `${roleLabel(role)[0]?.toUpperCase()}${roleLabel(role).slice(1)}, ${count()} of ${min}.`;
      picks.push(toPick(c, "role", lead));
    }
  }
}

/**
 * Step 2: the other nonland slots, by score with the curve as a soft target. With `liftCaps`, role maximums
 * are ignored (a card over a cap beats a basic land); returns how many cards went over a cap.
 */
function pickFill(
  st: BuildState,
  nonlands: readonly Candidate[],
  slots: number,
  picks: BuildPick[],
  liftCaps = false,
): number {
  let over = 0;
  while (picks.length < slots) {
    let best: Candidate | undefined;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const c of nonlands) {
      // Sorted by score: once the raw score cannot beat the best adjusted one, stop.
      if (c.score < bestScore || (c.score === bestScore && best !== undefined)) break;
      if (st.taken.has(c.card.oid)) continue;
      if (!c.owned && !c.power && (c.inclusion ?? 0) < st.cfg.minBuyInclusion) continue;
      if (!affordable(st, c) || (!liftCaps && !underRoleMax(st, c))) continue;
      const full = (st.curve[c.bucket] ?? 0) >= (st.targets.curve[c.bucket] ?? 0);
      const s = full ? c.score * FULL_BUCKET_FACTOR : c.score;
      if (s > bestScore) {
        best = c;
        bestScore = s;
      }
    }
    if (!best) return over;
    const capped = best.roles.filter((r) => st.hasData[r] && st.roleCounts[r] + 1 > st.targets.roles[r].max);
    take(st, best);
    const why: PickWhy =
      best.inclusion === undefined ? "filler" : (best.synergy ?? 0) >= SYNERGY_REASON ? "synergy" : "staple";
    let lead =
      best.inclusion !== undefined
        ? ""
        : best.roles.length > 0
          ? `Not on the EDHREC list; ${best.roles.map(roleLabel).join(", ")}.`
          : "Filler from your collection.";
    if (capped.length > 0) {
      over += 1;
      lead = `${lead} Over the ${capped.map(roleLabel).join(" and ")} cap, instead of a basic land.`.trim();
    }
    picks.push(toPick(best, why, lead));
  }
  return over;
}

/** Step 4: basic lands, split by pips net of the nonbasic lands' colour sources. */
function pickBasics(
  count: number,
  identity: ColourString,
  basics: ReadonlyMap<Colour | "C", CompactCard>,
  picks: readonly BuildPick[],
  landSlots: number,
): BuildPick[] {
  if (count <= 0) return [];
  const colours = COLOUR_ORDER.filter((c) => identity.includes(c) && basics.has(c));
  const qty = new Map<Colour | "C", number>();
  if (colours.length === 0) {
    if (basics.has("C")) qty.set("C", count);
  } else {
    const pips: Record<string, number> = {};
    const sources: Record<string, number> = {};
    for (const c of colours) {
      pips[c] = 0;
      sources[c] = 0;
    }
    for (const p of picks) {
      if (p.land) for (const c of landColours(p.card, identity)) sources[c] = (sources[c] ?? 0) + 1;
      else {
        const cardPips = manaPips(p.card);
        for (const c of colours) pips[c] = (pips[c] ?? 0) + cardPips[c];
      }
    }
    const total = colours.reduce((n, c) => n + (pips[c] ?? 0), 0);
    const raw = colours.map((c) => Math.max(MIN_COLOUR_SHARE, total > 0 ? (pips[c] ?? 0) / total : 1));
    const rawSum = raw.reduce((a, b) => a + b, 0);
    const share = new Map(colours.map((c, i) => [c, (raw[i] ?? 0) / rawSum]));
    for (let k = 0; k < count; k++) {
      let best: Colour = colours[0] as Colour;
      let bestDeficit = Number.NEGATIVE_INFINITY;
      for (const c of colours) {
        const deficit = (share.get(c) ?? 0) * landSlots - (sources[c] ?? 0);
        if (deficit > bestDeficit) {
          best = c;
          bestDeficit = deficit;
        }
      }
      sources[best] = (sources[best] ?? 0) + 1;
      qty.set(best, (qty.get(best) ?? 0) + 1);
    }
  }
  const out: BuildPick[] = [];
  for (const [key, n] of qty) {
    const card = basics.get(key) as CompactCard;
    out.push({
      card,
      qty: n,
      source: "basic",
      why: "basic",
      reason: key === "C" ? "Basic land (colourless)." : `Basic land for ${key}.`,
      roles: [],
      eur: 0,
      land: true,
    });
  }
  return out;
}

/**
 * Builds a Commander deck: the 99 (98 with two commanders) for `commanders` from `collection`, plus buys
 * under `opts.budgetEur`. `cards` is the card pool (cards.json.gz), `edhrec` and `roles` the data-branch
 * caches. Never throws on thin inputs: what could not be met is in `shortfalls`, and `validation` is the
 * result of validateCommanderDeck on the deck as built.
 */
export function buildDeck(
  commanders: CompactCard | readonly CompactCard[],
  collection: readonly OwnedCard[],
  cards: CardPool,
  edhrec: EdhrecInput,
  roles: RolesInput,
  targets: BuildTargets = {},
  opts: BuildOptions = {},
): BuiltDeck {
  const cmds: CompactCard[] = Array.isArray(commanders)
    ? [...(commanders as readonly CompactCard[])]
    : [commanders as CompactCard];
  const cfg = resolveOptions(opts);
  const identity = combinedColourIdentity(cmds);
  const slots = Math.max(0, DECK_SIZE - cmds.length);
  const facts = factsOf(cards);
  const cardMap = facts.map;
  const hasData = rolesWithData(roles, cfg.roleTags);
  const owned = ownedOids(collection);
  const list = mergeEdhrec(cmds, edhrec);
  const rolesOf = roleIndex(roles, cfg.roleTags);
  const plain = resolveTargets(targets, slots);
  const nonlandSlots = slots - plain.lands;
  const spells = (c: Config, tt: ResolvedTargets) => {
    const candidates = collectCandidates(cmds, identity, owned, cardMap, list, rolesOf, c);
    const st = newState(c, tt, hasData);
    const nonlandCands = candidates.filter((x) => !x.land);
    const picks: BuildPick[] = [];
    pickCombos(st, nonlandCands, nonlandSlots, cmds, picks);
    pickRoles(st, nonlandCands, nonlandSlots, picks);
    pickFill(st, nonlandCands, nonlandSlots, picks);
    // Slots still open would go to basic lands: a playable card over a role cap is better.
    const overCaps = pickFill(st, nonlandCands, nonlandSlots, picks, true);
    return { candidates, st, picks, overCaps };
  };
  let t = easeTargets(plain, targets, budgetEase(cfg.budgetEur));
  // T-152: a bigger budget plays no fewer mana sources than a build at EASE_FROM_EUR, the last budget that
  // builds as before (an eased price penalty let dear spells push cheap ramp out, so 2000 EUR decks were
  // slower in the goldfish than 200 EUR ones), less RAMP_FLOOR_SLACK (one source may go for a better spell) and
  // at most RAMP_FLOOR_EXTRA above the base minimum: past that, the 100 EUR count is an artefact of its budget,
  // not what the deck needs. The caller's own ramp minimum stands. On the six report decks it binds only Meren's.
  if (cfg.budgetEur > EASE_FROM_EUR && hasData.ramp && targets.roles?.ramp?.min === undefined) {
    const probe = spells(resolveOptions({ ...opts, budgetEur: EASE_FROM_EUR }), plain);
    const floor = Math.min(
      t.roles.ramp.max,
      plain.roles.ramp.min + RAMP_FLOOR_EXTRA,
      probe.st.sources - RAMP_FLOOR_SLACK,
    );
    if (floor > t.roles.ramp.min) t = { ...t, roles: { ...t.roles, ramp: { ...t.roles.ramp, min: floor } } };
  }
  const { candidates, st, picks: nonlandPicks, overCaps } = spells(cfg, t);
  const landCands = candidates.filter((c) => c.land);
  const nonlandCands = candidates.filter((c) => !c.land);
  const landPicks: BuildPick[] = [];
  const searchers = [...cmds, ...nonlandPicks.map((p) => p.card)].filter(searchesForBasic).length;
  pickLands(st, landCands, identity, landPicks, searchers);

  const basicsByColour = facts.basics;
  const hasBasic =
    basicsByColour.has("C") || COLOUR_ORDER.some((c) => identity.includes(c) && basicsByColour.has(c));
  const extra: Shortfall[] = [];
  if (nonlandPicks.length < nonlandSlots) {
    const caps = overCaps > 0 ? `, even with role caps lifted for ${overCaps}` : "";
    extra.push({
      kind: "nonland",
      wanted: nonlandSlots,
      got: nonlandPicks.length,
      message: `Only ${nonlandPicks.length} of ${nonlandSlots} nonland cards${caps}${hasBasic ? ": filled with basic lands" : ""}.`,
    });
  }
  const open = slots - landPicks.length - nonlandPicks.length;
  const fallback: BuildPick[] = [];
  if (!hasBasic && open > 0) {
    // No basic land for this identity in the pool: any owned land, then any owned card left.
    const rest = [...landCands, ...nonlandCands].filter((c) => c.owned && !st.taken.has(c.card.oid));
    for (const c of rest.slice(0, open)) {
      take(st, c);
      fallback.push(toPick(c, c.land ? "land" : "filler", c.land ? "Land." : "Filler from your collection."));
    }
  }
  const pickedSoFar = [...landPicks, ...nonlandPicks, ...fallback];
  const basicPicks = pickBasics(slots - pickedSoFar.length, identity, basicsByColour, pickedSoFar, t.lands);
  const picks = [...nonlandPicks, ...fallback, ...landPicks, ...basicPicks];
  const lands = picks.reduce((n, p) => n + (p.land ? p.qty : 0), 0);
  if (lands < t.lands) {
    extra.push({
      kind: "lands",
      wanted: t.lands,
      got: lands,
      message: `Only ${lands} of ${t.lands} lands: no basic land for this colour identity in the card data.`,
    });
  }
  const foundation = finaliseDeck(
    { commanders: cmds, colourIdentity: identity, picks, targets: t, seed: cfg.seed },
    hasData,
    extra,
  );
  // Stage 2: what the foundation left goes on swaps that are clearly better (see upgrades.ts).
  if (opts.upgrades === false) return foundation;
  return upgradeDeck(foundation, collection, cardMap, edhrec, roles, {
    budgetEur: cfg.budgetEur - foundation.buys.totalEur,
    maxCardEur: cfg.maxCardEur,
    prices: cfg.prices,
    exclude: [...cfg.exclude],
    roleTags: cfg.roleTags,
    combos: cfg.combos,
    // What expensive decks play counts as far as the whole budget eases the limits, held at its
    // EXPENSIVE_CAP_EUR level above it (T-157): not at all up to EASE_FROM_EUR, so small budgets build as before.
    ...(opts.expensive
      ? { expensive: opts.expensive, expensiveWeight: expensiveWeightFor(cfg.budgetEur) }
      : {}),
  });
}
