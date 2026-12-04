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
 *   a buy × 0.7 / (1 + eur / 2): value per euro, so the budget goes on cheap cards first.
 * Lands get + 0.15 per extra identity colour they make (multicolour decks only).
 * Roles come from Tagger tags (cleanRoles: land searchers tagged `tutor` count as ramp, not tutors).
 *
 * Steps, each greedy and deterministic (ties: seeded hash, then oracle id):
 * 1. Role minimums, in BUILD_ROLES order: the best nonland card with the role, until the minimum is met.
 * 2. The other nonland slots (99 − land target): the best card, × 0.6 if its curve bucket is full. Buys here
 *    need at least `minBuyInclusion` % inclusion. A card does not take a role above its maximum, unless
 *    the slot would otherwise go to a basic land: then a second pass lifts the caps (role status "over").
 * 3. Nonbasic lands, up to the land target: those on the EDHREC list or making 2+ identity colours; at most
 *    4 lands that make none of a coloured deck's colours. Owned lands first; only fixing lands (2+
 *    colours) are bought, and only for slots a basic would otherwise take. Role caps do not apply.
 * 4. Basic lands for the remaining land slots and any nonland slots left empty, split between the colours
 *    by the pips of the nonland cards (each colour at least 15 %), net of the nonbasic lands' sources.
 *    Without a basic land for the identity (no Wastes in the pool), owned lands and then any remaining
 *    owned card fill in; what still cannot be filled is reported as a shortfall.
 * Every pick carries a reason; shortfalls are reported, never patched with illegal cards.
 */
import type { ColourString, CompactCard } from "../card.ts";
import { basicLandTypeColours, isBasicLand, isLand, parseTypeLine } from "../card-helpers.ts";
import { COLOUR_ORDER, type Colour } from "../colour.ts";
import { combinedColourIdentity } from "../commander.ts";
import { BANNED_AS_COMPANION, DECK_SIZE } from "../deck.ts";
import { edhrecPagesFor } from "../rank/pair.ts";
import type { EdhrecInput, OwnedCard, RolesInput } from "../rank/types.ts";
import { colourMask } from "../search/values.ts";
import { finaliseDeck, landColours, manaPips, roleLabel, rolesWithData } from "./stats.ts";
import {
  BUILD_ROLES,
  CURVE_BUCKETS,
  cleanRoles,
  curveBucket,
  DEFAULT_ROLE_TAGS,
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

type CardPool = ReadonlyMap<string, CompactCard> | readonly CompactCard[];

const BUY_FACTOR = 0.7;
/** EUR at which a buy's score halves (on top of BUY_FACTOR). */
const BUY_PRICE_SCALE = 2;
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
  prices: ReadonlyMap<string, number | null> | undefined;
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
  return {
    seed: Math.floor(finiteAtLeast(opts.seed, 1, Number.NEGATIVE_INFINITY)),
    variety: Math.min(1, finiteAtLeast(opts.variety, 0, 0)),
    budgetEur: finiteAtLeast(opts.budgetEur, 0, 0),
    maxCardEur: finiteAtLeast(opts.maxCardEur, Number.POSITIVE_INFINITY, 0),
    minBuyInclusion: finiteAtLeast(opts.minBuyInclusion, 10, 0),
    prices: opts.prices,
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

/** Legal in Commander; Lutri-style "banned as a companion" cards are legal in the deck. */
const isDeckLegal = (card: CompactCard): boolean =>
  card.leg.commander === "legal" || (card.leg.commander === "banned" && BANNED_AS_COMPANION.has(card.name));

/** CR 903.5c and 903.5d: colour identity and basic land types inside the commanders' identity. */
function fitsIdentity(card: CompactCard, identityMask: number): boolean {
  return (
    (colourMask(card.ci) & ~identityMask) === 0 &&
    (colourMask(basicLandTypeColours(card)) & ~identityMask) === 0
  );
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
  const parts = [lead, listText(c)];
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

function toCardMap(cards: CardPool): ReadonlyMap<string, CompactCard> {
  if (!Array.isArray(cards)) return cards as ReadonlyMap<string, CompactCard>;
  const map = new Map<string, CompactCard>();
  for (const c of cards as readonly CompactCard[]) map.set(c.oid, c);
  return map;
}

interface BuildState {
  cfg: Config;
  targets: ResolvedTargets;
  hasData: Record<BuildRole, boolean>;
  roleCounts: Record<BuildRole, number>;
  curve: number[];
  spentCents: number;
  taken: Set<string>;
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
  const identityMask = colourMask(identity);
  const commanderOids = new Set(commanders.map((c) => c.oid));
  const commanderNames = new Set(commanders.map((c) => c.name));
  const oids = new Set(owned);
  if (cfg.budgetEur > 0) for (const oid of list.keys()) oids.add(oid);
  const byName = new Map<string, Candidate>();
  for (const oid of [...oids].sort(cmp)) {
    const card = cardMap.get(oid);
    if (!card || commanderOids.has(oid) || commanderNames.has(card.name) || cfg.exclude.has(oid)) continue;
    if (!isDeckLegal(card) || !fitsIdentity(card, identityMask) || isBasicLand(card)) continue;
    const isOwned = owned.has(oid);
    const eur = cfg.prices?.has(oid) ? (cfg.prices.get(oid) ?? null) : card.eur;
    const entry = list.get(oid);
    if (!isOwned && (entry === undefined || entry.inclusion <= 0)) continue;
    const land = isLand(card);
    const roles = cleanRoles(rolesOf.get(oid) ?? [], land);
    const makes = land ? landColours(card, identity) : "";
    const tie = hashUnit(cfg.seed, oid);
    let score = entry
      ? 0.1 + entry.inclusion / 100 + 0.5 * Math.max(0, entry.synergy)
      : 0.01 +
        (card.rank ? 0.04 * (1 - Math.min(1, card.rank / 30000)) : 0) +
        0.03 * Math.min(2, roles.length);
    if (land && identity.length >= 2 && makes.length >= 2) score += FIXING_BONUS * (makes.length - 1);
    score *= 1 + cfg.variety * (hashUnit(cfg.seed ^ 0x5bd1e995, oid) - 0.5);
    if (!isOwned) score *= BUY_FACTOR / (1 + (eur ?? 0) / BUY_PRICE_SCALE);
    const c: Candidate = {
      card,
      owned: isOwned,
      eur,
      roles,
      land,
      bucket: curveBucket(card.mv),
      makes,
      score,
      tie,
    };
    if (entry) {
      c.inclusion = entry.inclusion;
      c.synergy = entry.synergy;
    }
    const prev = byName.get(card.name);
    if (!prev || (c.owned && !prev.owned)) byName.set(card.name, c);
  }
  return [...byName.values()].sort(byScore);
}

/** Step 3: nonbasic lands. Role caps do not apply: a land never displaces a spell, only a basic. */
function pickLands(
  st: BuildState,
  lands: readonly Candidate[],
  identity: ColourString,
  picks: BuildPick[],
): void {
  let colourless = 0;
  let count = 0;
  // Owned lands first: a bought land only replaces a basic, never an owned land.
  const ordered = [...lands.filter((c) => c.owned), ...lands.filter((c) => !c.owned)];
  for (const c of ordered) {
    if (count >= st.targets.lands) break;
    const fixing = identity.length >= 2 && c.makes.length >= 2;
    if (c.inclusion === undefined && !fixing) continue;
    // Only fixing lands are worth buying; anything else a free basic land replaces.
    if (!c.owned && (!fixing || (c.inclusion ?? 0) < st.cfg.minBuyInclusion)) continue;
    const none = identity.length > 0 && c.makes === "";
    if (none && colourless >= MAX_COLOURLESS_LANDS) continue;
    if (!affordable(st, c)) continue;
    take(st, c);
    count += 1;
    if (none) colourless += 1;
    const lead = c.makes.length >= 2 ? `Land that makes ${colourList(c.makes)}.` : "Land.";
    picks.push(toPick(c, "land", lead));
  }
}

/** Step 1: role minimums. */
function pickRoles(st: BuildState, nonlands: readonly Candidate[], slots: number, picks: BuildPick[]): void {
  for (const role of BUILD_ROLES) {
    if (!st.hasData[role]) continue;
    const { min } = st.targets.roles[role];
    for (const c of nonlands) {
      if (st.roleCounts[role] >= min || picks.length >= slots) break;
      if (st.taken.has(c.card.oid) || !c.roles.includes(role)) continue;
      if (!affordable(st, c) || !underRoleMax(st, c)) continue;
      take(st, c);
      const lead = `${roleLabel(role)[0]?.toUpperCase()}${roleLabel(role).slice(1)}, ${st.roleCounts[role]} of ${min}.`;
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
      if (!c.owned && (c.inclusion ?? 0) < st.cfg.minBuyInclusion) continue;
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
  const t = resolveTargets(targets, slots);
  const cardMap = toCardMap(cards);
  const hasData = rolesWithData(roles, cfg.roleTags);
  const candidates = collectCandidates(
    cmds,
    identity,
    ownedOids(collection),
    cardMap,
    mergeEdhrec(cmds, edhrec),
    roleIndex(roles, cfg.roleTags),
    cfg,
  );
  const st: BuildState = {
    cfg,
    targets: t,
    hasData,
    roleCounts: Object.fromEntries(BUILD_ROLES.map((r) => [r, 0])) as Record<BuildRole, number>,
    curve: new Array<number>(CURVE_BUCKETS).fill(0),
    spentCents: 0,
    taken: new Set(),
  };
  const landCands = candidates.filter((c) => c.land);
  const nonlandCands = candidates.filter((c) => !c.land);

  const nonlandSlots = slots - t.lands;
  const nonlandPicks: BuildPick[] = [];
  pickRoles(st, nonlandCands, nonlandSlots, nonlandPicks);
  pickFill(st, nonlandCands, nonlandSlots, nonlandPicks);
  // Slots still open would go to basic lands: a playable card over a role cap is better.
  const overCaps = pickFill(st, nonlandCands, nonlandSlots, nonlandPicks, true);
  const landPicks: BuildPick[] = [];
  pickLands(st, landCands, identity, landPicks);

  const basicsByColour = findBasics(cardMap.values());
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
  return finaliseDeck(
    { commanders: cmds, colourIdentity: identity, picks, targets: t, seed: cfg.seed },
    hasData,
    extra,
  );
}
