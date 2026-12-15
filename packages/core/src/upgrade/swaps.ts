/**
 * Swap engine of the upgrader (internal): the deck as counts (roles, lands, colour sources, basic lands),
 * the cards that can leave it, and the best swap for each card that can come in.
 *
 * A card's quality for the deck is inclusion / 100 + 0.3 · synergy (+ 0.15 per extra identity colour a
 * land makes, multicolour decks only), plus what its roles do for the role targets. A swap's gain is the
 * deck's worth after minus before, where the role part of the worth is, per role with data,
 *   0.25 · min(n, min) − 0.15 · max(0, n − max)
 * so the outgoing card's roles are taken out before the incoming card's are counted: a same-role swap at
 * the cap costs nothing. A basic land is worth 0 (its EDHREC inclusion says nothing). A spare basic land
 * (one beyond the land target, holding a spell's slot) is worth −0.2, so any listed spell beats it.
 *
 * Lands (opt-in): a nonbasic land in the deck leaves only in power mode, for a better land the expensive
 * view lifts (T-154, landMayReplaceLand). Spare basics can leave for spells. A land can
 * replace one copy of a basic land only once the deck is at its land target, or while no spare basic can
 * leave (spare basics go to spells first), and never when it always enters tapped and makes fewer than 3
 * of the deck's colours. Every swap keeps:
 * - each colour of the identity at or above its floor (the lower of its sources at the start and the
 *   higher of 8 and 85 % of its pip share of the land target; pips of the spells and the commander, each
 *   colour at least 15 %);
 * - a floor of basic lands: the larger of MIN_BASICS (or a quarter of the land target, if more) and the
 *   number of cards that search for a basic land, never more than the deck had;
 * - at most 4 lands that make none of a coloured deck's colours.
 * Fetchlands count the colours they can fetch. At most MAX_TAPPED_LANDS lands that always enter tapped.
 *
 * Power mode (T-149, opt-in): power cards (build/power.ts) are worth at least POWER_QUALITY while their
 * roles are under their maximums, and never leave the deck; a lasting mana source (and one the goldfish plays,
 * for one as quick, T-152) leaves only for another
 * one. A swap needs the same gain (minGain) at any price: price only limits what fits the budget (T-154).
 * With the expensive view (T-154, upgrade/expensive.ts), a card's inclusion is lifted toward what the most
 * expensive decks of the commander play (`Listed.lift`), for the cards in the deck as for those coming in.
 * Combos (opt-in): a card that completes a Spellbook combo with what is in the deck
 * gains COMBO_BONUS, and a card in a complete combo is worth COMBO_BONUS more (what cutting it would lose).
 */
import { COMBO_BONUS, type ComboLink } from "../build/combos.ts";
import { lastingSource, manaPace } from "../build/mana.ts";
import { isPowerCard } from "../build/power.ts";
import { colourNeeds, fetchedTypes, landColours, landSources, manaPips } from "../build/stats.ts";
import { basicFloor, MIN_BASICS } from "../build/targets.ts";
import type { BuildPick, BuildRole, BuiltDeck } from "../build/types.ts";
import type { ColourString, CompactCard } from "../card.ts";
import {
  basicLandTypeColours,
  cardFaces,
  cardRulesLines,
  hasType,
  isBasicLand,
  isLand,
} from "../card-helpers.ts";
import { COLOUR_ORDER, type Colour } from "../colour.ts";
import { type BracketLimits, isExtraTurn, isGameChangerFastMana, isMassLandDenial } from "../pod/bracket.ts";
import { profileCard } from "../sim/profile.ts";

export const SYNERGY_WEIGHT = 0.3;
export const NEED_BONUS = 0.25;
export const SURPLUS_PENALTY = 0.15;
export const FIXING_BONUS = 0.15;
/** Worth of a basic land beyond the land target. */
export const SPARE_BASIC = -0.2;
export const MAX_COLOURLESS_LANDS = 4;
/** Most lands that always enter tapped (CR 614.1d) a land swap leaves in the deck. */
export const MAX_TAPPED_LANDS = 4;
/**
 * Power mode (T-154, T-152): a nonland card with at least this synergy on the commander's own page is a theme
 * card. Theme cards leave for cards that are not only while the deck keeps THEME_KEEP of the theme cards it had,
 * so money buys staples around the theme, not instead of it. T-152: all of them (at 0.8, Atraxa's 2000 EUR deck
 * traded eight infect cards for tutors and tax engines); a theme card may still leave for another theme card.
 */
export const THEME_SYNERGY = 0.05;
export const THEME_KEEP = 0.8;
/**
 * Power mode (T-152): the core of the theme, the THEME_TOP nonland cards with the most synergy on the commander's
 * own page (THEME_SYNERGY or more). A card outside the core replaces a core card only when its gain clears minGain
 * by THEME_MARGIN as well, at any price. Relative to the page, so it holds a theme whose cards have modest synergy
 * (Atraxa's infect cards, 0.08 to 0.14, ranks 15 to 41 on its page) and frees typal decks' 0.06 fillers.
 */
export const THEME_TOP = 40;
export const THEME_MARGIN = 0.15;

/** A theme card: a nonland card with THEME_SYNERGY or more on the commander's own page. */
export const isTheme = (listed: Listed | undefined, land: boolean): boolean =>
  !land && listed !== undefined && !listed.offPage && listed.synergy >= THEME_SYNERGY;

/**
 * Power mode (T-154, owner 2026-12-09: premium cards are extras on top of a working deck). A buy costing at
 * least this much is a premium card: it comes in only once the deck has no role gap (a role with data below
 * its minimum), unless it fills a gap no cheaper buy fills or completes a combo; and only when it is clearly
 * better (minGain) than the best cheaper buy that does the same job and is not in the deck yet.
 */
export const PREMIUM_EUR = 20;

/** Fewest basic lands a deck keeps (when it has them): this, or a quarter of the land target if more (T-173: one floor, build/targets.ts basicFloor, for the builder and the upgrader). */
export { MIN_BASICS };

const SOURCE_FLOOR = 0.85;
/** Fewest sources a colour of the identity keeps, when the deck has that many to start with. */
const MIN_SOURCES = 8;
const MIN_COLOUR_SHARE = 0.15;

export interface Listed {
  /** Inclusion % on the commander's EDHREC page (0 for a card only the expensive view lists). */
  inclusion: number;
  synergy: number;
  /** Inclusion % in the expensive view, when it lists the card (T-154). */
  expensive?: number;
  /** Points of inclusion the expensive view adds (liftedInclusion − inclusion), at least 0. */
  lift?: number;
  /** Listed by the expensive view only, not on the commander's page. */
  offPage?: boolean;
}

/** Inclusion % on the commander's own page; undefined for a card it does not list. */
export const pageInclusion = (l: Listed | undefined): number | undefined =>
  l && !l.offPage ? l.inclusion : undefined;

/** Inclusion % a card counts with: its page's, lifted by the expensive view (T-154). */
export const effectiveInclusion = (l: Listed | undefined): number => (l?.inclusion ?? 0) + (l?.lift ?? 0);

export interface Limits {
  min: number;
  max: number;
}

/** A card that can come in. */
export interface InCard {
  card: CompactCard;
  roles: BuildRole[];
  base: number;
  listed: Listed | undefined;
  land: boolean;
  makes: ColourString;
  /** `makes` as a WUBRG bit mask. */
  mask: number;
  /** EUR for one copy; 0 for an owned card. */
  eur: number;
  owned: boolean;
  /** A land that always enters tapped (see alwaysTapped). */
  tapped: boolean;
  /** Searches your library for a basic land (see searchesForBasic). */
  searches: boolean;
  /** Smallest gain a swap bringing it in must give (minGain, whatever the price). */
  need: number;
  /** Combos it is in (with the deck's combo data), when the page shows they fit. */
  links?: readonly ComboLink[];
  /** Power mode: the quality a power card is worth at least, while its roles are under their maximums. */
  power?: number;
  /** Power mode: what the power card is, in a few words ("Fast mana", "Tutor", "Game Changer"). */
  phrase?: string;
  /** A lasting mana source (build/mana.ts lastingSource), unread ramp cards included. */
  lasting: boolean;
  /** How soon it makes mana in the goldfish (build/mana.ts manaPace): 0 not a source it plays. */
  pace: number;
  /** A theme card (isTheme). */
  theme: boolean;
  /** Power mode, premium buys: cheaper buys that do the same job (sameJob), best quality first. */
  cheaper?: readonly InCard[];
}

/** A card that can leave: a spell, or one copy of a basic land. */
export interface OutCard {
  card: CompactCard;
  roles: BuildRole[];
  base: number;
  listed: Listed | undefined;
  land: boolean;
  basic: boolean;
  makes: ColourString;
  /** `makes` as a WUBRG bit mask. */
  mask: number;
  /** Searches your library for a basic land (see searchesForBasic). */
  searches: boolean;
  /** A lasting mana source (build/mana.ts lastingSource): in power mode it leaves only for another one. */
  lasting: boolean;
  /** How soon it makes mana in the goldfish (manaPace): in power mode it leaves only for one as quick. */
  pace: number;
  /** A land that always enters tapped (see alwaysTapped). */
  tapped: boolean;
  /** A theme card (isTheme). */
  theme: boolean;
}

export interface Swap {
  in: InCard;
  out: OutCard;
  /** The deck's worth after the swap minus before. */
  gain: number;
  /** A spell takes the slot of a basic land beyond the land target. */
  spare: boolean;
  reasons: string[];
}

/** Fixed facts about the deck being upgraded. */
export interface Engine {
  identity: ColourString;
  /** Identity colours, WUBRG order. */
  colours: readonly Colour[];
  limits: ReadonlyMap<BuildRole, Limits>;
  landTarget: number;
  /** Lands may leave and come in. */
  lands: boolean;
  minGain: number;
  /** Pip share per identity colour (each at least 15 %, summing to 1). */
  share: Readonly<Record<Colour, number>>;
  floors: Readonly<Record<Colour, number>>;
  /** Basic lands in the deck as built. */
  startBasics: number;
  /** Karsten's sources per identity colour (build/stats.ts colourNeeds), for land swaps (T-173). */
  needs?: Readonly<Record<Colour, number>>;
  /** Fewest basic lands to keep before counting searchers: MIN_BASICS or a quarter of the land target. */
  minBasics: number;
  /** Power mode (see the top of this file). */
  power: boolean;
  /** Power mode: fewest theme cards the deck keeps (THEME_KEEP of those it had, rounded up); 0 otherwise. */
  themeFloor: number;
  /** Power mode: the core theme cards (THEME_TOP), by oracle id; empty otherwise. */
  coreTheme: ReadonlySet<string>;
  /** Power mode: buys (not owned cards) per role, cheapest first, for the premium rule (premiumAllowed). */
  roleBuys?: ReadonlyMap<BuildRole, readonly InCard[]>;
  /** Combos by piece (empty without combo data). */
  links: ReadonlyMap<string, readonly ComboLink[]>;
  /** Commanders and every card in the deck as built, by oracle id. */
  commanders: ReadonlySet<string>;
  startIn: ReadonlySet<string>;
  /** Commander bracket limits (T-173): Game Changers, fast mana, extra turns, two-card combos, land denial. */
  bracket?: BracketLimits;
  /** The bracket's number, for the stop sentence (T-173). */
  bracketLevel?: number;
  /** Per piece, the pieces it makes a two-card bracket combo with (build/combos.ts bracketPartners). */
  partners?: ReadonlyMap<string, readonly string[]>;
}

const SEARCH_ANY = /\bsearch your library for ([^.]*)/i;

/**
 * Colours of the identity a land makes, counting what a fetchland can fetch (CR 701.23: a "Swamp or Forest
 * card" by its basic land types, a "basic land card" any colour of the identity) and "mana of any type"
 * lands (Reflecting Pool) as the whole identity.
 */
export const landMakes = (card: CompactCard, identity: ColourString): ColourString =>
  landSources(card, identity);

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Sentences of a card's rules text (reminder text removed). */
const sentences = (card: CompactCard): string[] => cardRulesLines(card).flatMap((l) => l.split(/(?<=\.)\s+/));

/** "Search your library for ... put it onto the battlefield tapped", with no "untap" after (Fabled Passage). */
const FETCH_TAPPED =
  /\bsearch your library for [^.]*\bput (?:it|them|that card|those cards) onto the battlefield tapped\b/i;
const MANA_ABILITY = /^\{T\}[^:]*: Add\b/i;

/**
 * A land that always enters tapped (CR 614.1d): "This land enters tapped." with no condition (guildgates,
 * gain lands, temples, bounce lands, triomes); a land creature, which can't tap for mana the turn it enters
 * (CR 302.6); or a land with no mana ability of its own whose fetch puts its land onto the battlefield
 * tapped (Evolving Wilds, Terramorphic Expanse). "Enters tapped unless …", shock lands and snarls ("If you
 * don't, it enters tapped") and Fabled Passage (untaps with four lands) are not always tapped.
 */
export function alwaysTapped(card: CompactCard): boolean {
  if (!isLand(card)) return false;
  if (hasType(card, "Creature") && !card.kw.includes("Haste")) return true;
  const self = [card.name, ...cardFaces(card).map((f) => f.name)].map(escapeRe).join("|");
  const entersTapped = new RegExp(
    `^(?:this land|this card|it|~|${self}) enters(?: the battlefield)? tapped\\b`,
    "i",
  );
  if (sentences(card).some((s) => entersTapped.test(s) && !/\b(?:unless|if)\b/i.test(s))) return true;
  const lines = cardRulesLines(card);
  if (lines.some((l) => MANA_ABILITY.test(l)) || basicLandTypeColours(card) !== "") return false;
  return lines.some((l) => FETCH_TAPPED.test(l) && !/\buntap\b/i.test(l));
}

/**
 * A mana or fetch ability that costs nothing but the tap (and maybe life or sacrificing the land): "{T}: Add
 * ...", "{T}, Pay 1 life: Add ...", "{T}, Pay 1 life, Sacrifice this land: Search ...". Not "{1}, {T}: Add one
 * mana of any color" (filter lands) or "{T}, Pay {E}: ...". The effect must be more than colourless mana.
 */
const FREE_FIX =
  /^\{T\}(?:,\s*(?:Pay (?:\d+|one|two) life|Sacrifice [^,:]+))*:\s*(?:Add\b(?!\s*(?:\{C\})+\.?$)|Search your library\b)/i;

/**
 * CR 605.1a: a land whose colours come from tapping it alone (no mana or energy paid on top). Lands off both
 * EDHREC lists count as fixing only then: a land that "makes" five colours through a {1} filter is no fixer.
 */
export const freeFixer = (card: CompactCard): boolean =>
  // CR 305.6: a land with basic land types taps for those colours.
  basicLandTypeColours(card) !== "" || cardRulesLines(card).some((l) => FREE_FIX.test(l.trim()));

/**
 * A land off both EDHREC lists that power mode may offer as fixing: it taps alone for its colours (freeFixer)
 * and names them, rather than "mana of any color" (most such lands limit what the mana is for, or what it
 * needs: legendary spells, a Goat, an artifact). City of Brass and Command Tower come from the lists instead.
 */
export const plainFixer = (card: CompactCard, identity: ColourString): boolean => {
  if (!freeFixer(card) || cardRulesLines(card).some((l) => /\bany (?:colou?r|type)\b/i.test(l))) return false;
  // As the goldfish plays it: untapped, and 2+ of the deck's colours (made or fetched).
  const land = profileCard(card, 31, []).land;
  if (!land || land.tapped === "always") return false;
  // A fetchland the profile cannot read ("a basic land card") counts the colours it can fetch.
  const fetched = searchesForBasic(card) ? colourBits(landMakes(card, identity)) : 0;
  if (land.amount < 1 && !land.fetch && !fetched) return false;
  const made = (land.colours | (land.fetch ?? 0) | fetched) & colourBits(identity);
  let n = 0;
  for (let m = made; m > 0; m >>= 1) n += m & 1;
  return n >= 2;
};

const BASIC_TYPE = /\b(?:basic|Plains|Island|Swamp|Mountain|Forest)\b/;
const LANDCYCLING = /\b(?:basic land|plains|island|swamp|mountain|forest)cycling\b/i;

/**
 * A card that searches your library for a basic land (CR 701.23): "a basic land card", or a card with a
 * basic land type ("a Forest card", fetchlands), or basic landcycling and typecycling. "Its controller may
 * search their library" (Path to Exile) and "a land card" (Expedition Map) do not count.
 */
export function searchesForBasic(card: CompactCard): boolean {
  if (isBasicLand(card)) return false;
  for (const line of cardRulesLines(card)) {
    if (LANDCYCLING.test(line)) return true;
    const m = SEARCH_ANY.exec(line);
    if (m && BASIC_TYPE.test(m[1] ?? "")) return true;
  }
  return false;
}

export const baseQuality = (listed: Listed | undefined): number =>
  effectiveInclusion(listed) / 100 + SYNERGY_WEIGHT * (listed?.synergy ?? 0);

/** Base quality of a land: listed quality plus the fixing bonus in multicolour decks. */
export const landQuality = (
  listed: Listed | undefined,
  makes: ColourString,
  identity: ColourString,
): number =>
  baseQuality(listed) + (identity.length >= 2 && makes.length >= 2 ? FIXING_BONUS * (makes.length - 1) : 0);

const zero = (): Record<Colour, number> => ({ W: 0, U: 0, B: 0, R: 0, G: 0 });

/** Mutable deck counts while swaps are applied. */
export class DeckState {
  counts: Record<BuildRole, number>;
  sources: Record<Colour, number>;
  landCount: number;
  /** Lands making none of a coloured deck's colours. */
  colourless: number;
  /** Basic lands left, by oracle id. */
  basics: Map<string, { out: OutCard; qty: number }>;
  /** Power mode with lands: nonbasic lands that can leave for a better land (one copy each), by oracle id. */
  lands: Map<string, OutCard>;
  /** Basic lands left in all. */
  basicCount: number;
  /** Cards (commanders included) that search your library for a basic land. */
  searchers: number;
  /** Cards that can still leave (one copy each), by oracle id. */
  outs: Map<string, OutCard>;
  /** Cards brought in. */
  added: Set<string>;
  /** Cards (not basic lands) taken out. */
  removed: Set<string>;
  /** Lands that always enter tapped. */
  tapped: number;
  /** Theme cards in the deck (isTheme). */
  theme: number;
  /** Game Changers, Permanent Fast Mana Game Changers and extra-turn cards in the deck (bracket limits). */
  gc: number;
  fast: number;
  extra: number;
  /** Typed fetchlands in the deck and the basics of each type they want (fetchWants), by oracle id. */
  fetches: Map<string, Partial<Record<Colour, number>>>;
  /** Nonbasic lands with each basic land type (fetch targets), per colour. */
  typed: Record<Colour, number>;

  constructor(from?: DeckState) {
    this.counts = { ...(from?.counts ?? ({} as Record<BuildRole, number>)) };
    this.sources = { ...(from?.sources ?? zero()) };
    this.landCount = from?.landCount ?? 0;
    this.colourless = from?.colourless ?? 0;
    this.basicCount = from?.basicCount ?? 0;
    this.searchers = from?.searchers ?? 0;
    this.basics = new Map([...(from?.basics ?? [])].map(([k, v]) => [k, { ...v }]));
    this.lands = new Map(from?.lands ?? []);
    this.outs = new Map(from?.outs ?? []);
    this.added = new Set(from?.added ?? []);
    this.removed = new Set(from?.removed ?? []);
    this.tapped = from?.tapped ?? 0;
    this.theme = from?.theme ?? 0;
    this.gc = from?.gc ?? 0;
    this.fast = from?.fast ?? 0;
    this.extra = from?.extra ?? 0;
    this.fetches = new Map(from?.fetches ?? []);
    this.typed = { ...(from?.typed ?? zero()) };
  }

  clone(): DeckState {
    return new DeckState(this);
  }
}

/** The engine and starting state for `deck`. `listed` and `rolesOf` give each out card its quality. */
export function startState(
  deck: BuiltDeck,
  listed: ReadonlyMap<string, Listed>,
  limits: ReadonlyMap<BuildRole, Limits>,
  opts: {
    lands: boolean;
    minGain: number;
    power?: boolean;
    links?: ReadonlyMap<string, readonly ComboLink[]>;
    /** Power mode: the core theme cards (see THEME_TOP). */
    coreTheme?: ReadonlySet<string>;
    bracket?: BracketLimits;
    bracketLevel?: number;
    partners?: ReadonlyMap<string, readonly string[]>;
  },
): { engine: Engine; state: DeckState } {
  const identity = deck.colourIdentity;
  const st = new DeckState();
  st.counts = { ...deck.stats.roleCounts };
  st.landCount = deck.stats.lands;
  const pips = zero();
  // The commander is cast every game: its pips count toward the colour split too.
  for (const p of [...deck.commanders.map((card) => ({ card, qty: 1 })), ...deck.picks]) {
    const f = bracketFacts(p.card);
    st.gc += f.gc ? p.qty : 0;
    st.fast += f.fast ? p.qty : 0;
    st.extra += f.extra ? p.qty : 0;
  }
  for (const c of deck.commanders) {
    const cardPips = manaPips(c);
    for (const x of COLOUR_ORDER) pips[x] += cardPips[x];
    if (searchesForBasic(c)) st.searchers += 1;
  }
  for (const p of deck.picks) {
    const wants = fetchWants(p.card, identity);
    // A fetchland with nothing to fetch asks for nothing of the deck (it holds no other land back).
    if (wants && Object.values(wants).every((v) => Number.isFinite(v ?? 0)))
      st.fetches.set(p.card.oid, wants);
    for (const x of typedColours(p.card, identity)) st.typed[x as Colour] += p.qty;
    if (searchesForBasic(p.card)) st.searchers += p.qty;
    const land = p.land || isLand(p.card);
    if (land) {
      if (alwaysTapped(p.card)) st.tapped += p.qty;
      const makes = landMakes(p.card, identity);
      if (identity !== "" && makes === "") st.colourless += p.qty;
      for (const c of makes) st.sources[c as Colour] += p.qty;
      if (isBasicLand(p.card)) {
        st.basics.set(p.card.oid, { out: toOut(p, listed, identity, makes), qty: p.qty });
        st.basicCount += p.qty;
      } else if (
        opts.power &&
        opts.lands &&
        p.qty === 1 &&
        !isPowerCard(p.card, pageInclusion(listed.get(p.card.oid)))
      ) {
        // Power mode (T-154): a nonbasic land can leave, only for a better land; elsewhere it stays.
        st.lands.set(p.card.oid, toOut(p, listed, identity, makes));
      }
      continue;
    }
    const cardPips = manaPips(p.card);
    for (const c of COLOUR_ORDER) pips[c] += cardPips[c] * p.qty;
    if (isTheme(listed.get(p.card.oid), false)) st.theme += p.qty;
    // Power mode: a power card in the deck stays (it is not cut for a more popular card).
    if (opts.power && isPowerCard(p.card, pageInclusion(listed.get(p.card.oid)))) continue;
    if (p.qty === 1) st.outs.set(p.card.oid, toOut(p, listed, identity, ""));
  }
  const colours = COLOUR_ORDER.filter((c) => identity.includes(c));
  const total = colours.reduce((n, c) => n + pips[c], 0);
  const raw = colours.map((c) => Math.max(MIN_COLOUR_SHARE, total > 0 ? pips[c] / total : 1));
  const rawSum = raw.reduce((a, b) => a + b, 0);
  const share = zero();
  const floors = zero();
  colours.forEach((c, i) => {
    share[c] = (raw[i] ?? 0) / rawSum;
    const wanted = Math.max(MIN_SOURCES, Math.ceil(SOURCE_FLOOR * share[c] * deck.targets.lands));
    floors[c] = Math.min(st.sources[c], wanted);
  });
  return {
    engine: {
      identity,
      colours,
      limits,
      landTarget: deck.targets.lands,
      lands: opts.lands,
      needs: colourNeeds(
        deck.commanders,
        deck.picks.filter((p) => !p.land).map((p) => p.card),
        identity,
      ),
      minGain: opts.minGain,
      share,
      floors,
      startBasics: st.basicCount,
      minBasics: basicFloor(deck.targets.lands),
      power: opts.power === true,
      themeFloor: opts.power === true ? Math.ceil(THEME_KEEP * st.theme - 1e-9) : 0,
      coreTheme: opts.power === true ? (opts.coreTheme ?? new Set()) : new Set(),
      links: opts.links ?? new Map(),
      commanders: new Set(deck.commanders.map((c) => c.oid)),
      startIn: new Set(deck.picks.map((p) => p.card.oid)),
      ...(opts.bracket ? { bracket: opts.bracket } : {}),
      ...(opts.bracketLevel ? { bracketLevel: opts.bracketLevel } : {}),
      ...(opts.partners ? { partners: opts.partners } : {}),
    },
    state: st,
  };
}

function toOut(
  p: BuildPick,
  listed: ReadonlyMap<string, Listed>,
  identity: ColourString,
  makes: ColourString,
): OutCard {
  // A basic land is worth nothing beyond its mana: its EDHREC inclusion only says decks run basics.
  const basic = isBasicLand(p.card);
  const l = basic ? undefined : listed.get(p.card.oid);
  const land = p.land || isLand(p.card);
  return {
    card: p.card,
    roles: land ? [] : [...p.roles],
    base: land ? landQuality(l, makes, identity) : baseQuality(l),
    listed: l,
    land,
    basic,
    makes,
    mask: colourBits(makes),
    searches: searchesForBasic(p.card),
    lasting: lastingSource(p.card, p.roles),
    pace: manaPace(p.card),
    tapped: land && alwaysTapped(p.card),
    theme: isTheme(l, land),
  };
}

const BIT: Readonly<Record<Colour, number>> = { W: 1, U: 2, B: 4, R: 8, G: 16 };

/** Colours as a WUBRG bit mask. */
export const colourBits = (s: ColourString): number => {
  let m = 0;
  for (const c of s) m |= BIT[c as Colour] ?? 0;
  return m;
};

/** In the deck now: a commander, a card brought in, or a card of the deck as built not taken out. */
const present = (st: DeckState, eng: Engine, oid: string): boolean =>
  eng.commanders.has(oid) || st.added.has(oid) || (eng.startIn.has(oid) && !st.removed.has(oid));

/** The combo a card with these links completes now with what is in the deck, not counting `without`. */
export function comboNow(
  st: DeckState,
  eng: Engine,
  links: readonly ComboLink[] | undefined,
  without?: string,
): ComboLink | undefined {
  return links?.find((l) => l.others.every((o) => o !== without && present(st, eng, o)));
}

/** Worth an out card adds to the deck now (its quality, roles counted as they are). */
function outWorth(o: OutCard, st: DeckState, eng: Engine): number {
  let q = o.base;
  if (comboNow(st, eng, eng.links.get(o.card.oid))) q += COMBO_BONUS;
  for (const r of o.roles) {
    const lim = eng.limits.get(r);
    if (!lim) continue;
    const n = st.counts[r];
    if (n <= lim.min) q += NEED_BONUS;
    else if (n > lim.max) q -= SURPLUS_PENALTY;
  }
  return q;
}

/**
 * Most an incoming spell can be worth after any card leaves: as if the outgoing card shared all its roles
 * (a role count one lower never makes a role worth less).
 */
/** Highest base quality an incoming card can have: the power floor, when it has one. */
const topBase = (c: InCard): number => (c.power !== undefined ? Math.max(c.base, c.power) : c.base);

/**
 * Base quality of an incoming spell once `out` has left: the power floor applies only while each of its
 * roles with data is under its maximum (a sixth tutor is not a power card any more).
 */
function inBase(c: InCard, out: OutCard | undefined, st: DeckState, eng: Engine): number {
  if (c.power === undefined) return c.base;
  for (const r of c.roles) {
    const lim = eng.limits.get(r);
    if (lim && st.counts[r] - (out?.roles.includes(r) ? 1 : 0) >= lim.max) return c.base;
  }
  return Math.max(c.base, c.power);
}

function inUpper(c: InCard, st: DeckState, eng: Engine): number {
  let q = topBase(c);
  if (comboNow(st, eng, c.links)) q += COMBO_BONUS;
  for (const r of c.roles) {
    const lim = eng.limits.get(r);
    if (!lim) continue;
    const n = st.counts[r] - 1;
    if (n < lim.min) q += NEED_BONUS;
    else if (n >= lim.max) q -= SURPLUS_PENALTY;
  }
  return q;
}

/** Worth an incoming spell adds once `out` has left (its roles counted on top of what stays). */
function inWorth(c: InCard, out: OutCard | undefined, st: DeckState, eng: Engine): number {
  let q = inBase(c, out, st, eng);
  if (comboNow(st, eng, c.links, out?.card.oid)) q += COMBO_BONUS;
  for (const r of c.roles) {
    const lim = eng.limits.get(r);
    if (!lim) continue;
    const n = st.counts[r] - (out?.roles.includes(r) ? 1 : 0);
    if (n < lim.min) q += NEED_BONUS;
    else if (n >= lim.max) q -= SURPLUS_PENALTY;
  }
  return q;
}

/**
 * A land swap keeps every colour at or above its floor (or no lower than now). `inMask` undefined: no land
 * comes in (a spare basic leaves for a spell). A land making none of a coloured deck's colours comes in only
 * while the deck has fewer than MAX_COLOURLESS_LANDS of them.
 */
function coloursSound(st: DeckState, eng: Engine, outMask: number, inMask: number | undefined): boolean {
  const lost = outMask & ~(inMask ?? 0);
  if (lost !== 0) {
    for (const c of eng.colours) {
      if ((lost & BIT[c]) !== 0 && st.sources[c] - 1 < eng.floors[c]) return false;
    }
    // T-173 (audit item 11): a colour short of its Karsten need gives up a source only while it stays above the
    // deck's weakest colour (sources / need), so a swap never makes the worst colour worse.
    if (eng.needs) {
      const ratio = (c: Colour, d: number): number => (st.sources[c] + d) / (eng.needs?.[c] ?? 1);
      const counted = eng.colours.filter((c) => (eng.needs?.[c] ?? 0) > 0);
      const before = Math.min(...counted.map((c) => ratio(c, 0)));
      for (const c of counted) {
        if ((lost & BIT[c]) === 0) continue;
        const after = ratio(c, -1);
        if (after < 1 && after < before - 1e-9) return false;
      }
    }
  }
  if (eng.identity !== "" && inMask === 0 && outMask !== 0) return st.colourless < MAX_COLOURLESS_LANDS;
  return true;
}

/**
 * The deck keeps its floor of basic lands after a swap that takes `basicsOut` basics out and changes the
 * number of cards searching for a basic by `searchers`: the larger of minBasics and that number, never
 * more than the deck had. A swap that neither cuts a basic nor adds a searcher always keeps it.
 */
function basicsSound(st: DeckState, eng: Engine, basicsOut: number, searchers: number): boolean {
  if (basicsOut <= 0 && searchers <= 0) return true;
  const floor = Math.min(eng.startBasics, Math.max(eng.minBasics, st.searchers + searchers));
  return st.basicCount - basicsOut >= floor;
}

/** Change in the number of cards searching for a basic land when `c` comes in for `o`. */
const searchDelta = (c: InCard, o: OutCard): number => Number(c.searches) - Number(o.searches);

/**
 * A land can replace a basic land only with the deck at or below its land target (spare basics leave for
 * spells first), or above it when no spare basic can leave (the colour or basic floors hold them: a thin
 * five-colour deck needs 40 basics for 8 sources a colour, so only a better land lets spells in), and not
 * when it always enters tapped and makes fewer than 3 of the deck's colours, or the deck already has
 * MAX_TAPPED_LANDS such lands.
 */
const landMayComeIn = (c: InCard, outs: Outs, st: DeckState, eng: Engine): boolean =>
  eng.lands &&
  (st.landCount <= eng.landTarget || !outs.spareOpen) &&
  !(c.tapped && (c.makes.length < 3 || st.tapped >= MAX_TAPPED_LANDS)) &&
  basicsSound(st, eng, 1, 0);

/**
 * Power mode (T-154): a land may replace a nonbasic land of the deck (one for one, so the land count stays)
 * only when the expensive view lifts it (the most expensive decks of the commander play it more): that is the
 * evidence it is the better land. A land judged by its colours alone (off both lists) never does: a filter
 * or pain land "making" four colours is not better than a dual the page plays. And never a land that always
 * enters tapped and makes fewer than 3 of the deck's colours (as for a basic land).
 */
const landMayReplaceLand = (c: InCard): boolean =>
  (c.listed?.lift ?? 0) > 0 && !(c.tapped && c.makes.length < 3);

/** The basic land that can best leave as a spare: the colour most over its share, kept above its floor. */
function spareBasic(st: DeckState, eng: Engine): OutCard | undefined {
  if (!eng.lands || st.landCount <= eng.landTarget || !basicsSound(st, eng, 1, 0)) return undefined;
  let best: OutCard | undefined;
  let bestRoom = Number.NEGATIVE_INFINITY;
  for (const { out, qty } of st.basics.values()) {
    if (qty <= 0 || !coloursSound(st, eng, out.mask, undefined)) continue;
    const room =
      out.makes === ""
        ? 0
        : Math.min(
            ...[...out.makes].map((c) => st.sources[c as Colour] - eng.share[c as Colour] * eng.landTarget),
          );
    if (room > bestRoom || (room === bestRoom && best && out.card.name < best.card.name)) {
      best = out;
      bestRoom = room;
    }
  }
  return best;
}

interface Pair {
  out: OutCard;
  gain: number;
  spare: boolean;
}

/** Cards that can leave this step: spells (and a spare basic) weakest first; basics for a bought land. */
interface Outs {
  spells: { out: OutCard; worth: number; spare: boolean }[];
  basics: OutCard[];
  /** Lowest base quality of a basic land that can leave (+Infinity for none). */
  basicFloor: number;
  /** Power mode: nonbasic lands that can leave for a better land, with their worth now, weakest first. */
  lands: { out: OutCard; worth: number }[];
  /** Lowest worth of those (+Infinity for none). */
  landFloor: number;
  /** A spare basic land can leave for a spell now. */
  spareOpen: boolean;
}

function outsNow(st: DeckState, eng: Engine): Outs {
  const spells: { out: OutCard; worth: number; spare: boolean }[] = [];
  const basics: OutCard[] = [];
  for (const o of st.outs.values()) spells.push({ out: o, worth: outWorth(o, st, eng), spare: false });
  const spare = spareBasic(st, eng);
  if (spare) spells.push({ out: spare, worth: SPARE_BASIC, spare: true });
  spells.sort(
    (a, b) => a.worth - b.worth || Number(b.spare) - Number(a.spare) || byName(a.out.card, b.out.card),
  );
  if (eng.lands) for (const { out, qty } of st.basics.values()) if (qty > 0) basics.push(out);
  basics.sort((a, b) => byName(a.card, b.card));
  let basicFloor = Number.POSITIVE_INFINITY;
  for (const o of basics) basicFloor = Math.min(basicFloor, o.base);
  const lands: { out: OutCard; worth: number }[] = [];
  if (eng.lands) for (const o of st.lands.values()) lands.push({ out: o, worth: outWorth(o, st, eng) });
  lands.sort((a, b) => a.worth - b.worth || byName(a.out.card, b.out.card));
  const landFloor = lands[0]?.worth ?? Number.POSITIVE_INFINITY;
  return { spells, basics, basicFloor, lands, landFloor, spareOpen: spare !== undefined };
}

/** What the Commander Brackets count of a card, worked out once per card. */
interface BracketFacts {
  gc: boolean;
  fast: boolean;
  extra: boolean;
  mld: boolean;
}
const facts = new WeakMap<CompactCard, BracketFacts>();
export function bracketFacts(card: CompactCard): BracketFacts {
  let f = facts.get(card);
  if (!f) {
    const fast = isGameChangerFastMana(card);
    f = { gc: card.gc === true || fast, fast, extra: isExtraTurn(card), mld: isMassLandDenial(card) };
    facts.set(card, f);
  }
  return f;
}

/**
 * T-173: `c` may replace `o` inside the deck's bracket (Engine.bracket): Game Changers, fast mana Game
 * Changers and extra-turn cards under their caps, no mass land denial below bracket 5, and no two-card combo
 * completed with what stays in the deck where the bracket allows none.
 */
function bracketAllows(c: InCard, o: OutCard, st: DeckState, eng: Engine): boolean {
  const l = eng.bracket;
  if (!l) return true;
  const fi = bracketFacts(c.card);
  const fo = bracketFacts(o.card);
  // Only a swap that adds one over the cap is barred: a Game Changer for a Game Changer keeps the count, so a
  // deck already past its bracket can still trade one for another.
  if (fi.gc && !fo.gc && st.gc + 1 > l.gameChangers) return false;
  if (fi.fast && !fo.fast && st.fast + 1 > l.fastMana) return false;
  if (fi.extra && !fo.extra && st.extra + 1 > l.extraTurnCards) return false;
  if (fi.mld && !l.massLandDenial) return false;
  if (l.twoCardCombos) return true;
  return !(eng.partners?.get(c.card.oid) ?? []).some((p) => p !== o.card.oid && present(st, eng, p));
}

/**
 * T-173, CR 701.23: the basics a typed fetchland wants of each type it fetches (2, or 4 when it fetches one
 * type only), as the builder's first pass keeps them; undefined for a card that is no fetchland. A fetchland
 * with nothing to fetch in this deck wants an impossible number (it never comes in).
 */
export function fetchWants(
  card: CompactCard,
  identity: ColourString,
): Partial<Record<Colour, number>> | undefined {
  if (!isLand(card) || !searchesForBasic(card) || landColours(card, identity) !== "") return undefined;
  const typed = fetchedTypes(card, identity);
  if (typed === "") return landSources(card, identity) === "" ? { W: Number.POSITIVE_INFINITY } : undefined;
  const each = typed.length === 1 ? 4 : 2;
  return Object.fromEntries([...typed].map((c) => [c, each]));
}

/** Identity colours a nonbasic land's basic land types give it (CR 305.6: a fetchland can find it). */
export const typedColours = (card: CompactCard, identity: ColourString): ColourString =>
  isLand(card) && !isBasicLand(card)
    ? [...basicLandTypeColours(card)].filter((x) => identity.includes(x)).join("")
    : "";

/**
 * After `c` replaces `o`, every typed fetchland in the deck still has the targets it wants (fetchWants): basics
 * of each type, and nonbasic lands with that basic land type (shocks, triomes, original duals). Only the
 * colours the swap changes are checked; a fetchland with no target at all never comes in.
 */
function fetchSound(c: InCard, o: OutCard, st: DeckState, eng: Engine): boolean {
  const incoming = fetchWants(c.card, eng.identity);
  if (incoming && Object.values(incoming).some((v) => !Number.isFinite(v ?? 0))) return false;
  const outTyped = o.land && !o.basic ? typedColours(o.card, eng.identity) : "";
  const inTyped = c.land ? typedColours(c.card, eng.identity) : "";
  const changed = new Set<string>([...Object.keys(incoming ?? {}), ...outTyped]);
  if (o.basic) for (const x of o.makes) changed.add(x);
  for (const k of changed) {
    let need = incoming?.[k as Colour] ?? 0;
    for (const [oid, w] of st.fetches) if (oid !== o.card.oid) need = Math.max(need, w[k as Colour] ?? 0);
    if (need <= 0) continue;
    let have = st.typed[k as Colour] + Number(inTyped.includes(k)) - Number(outTyped.includes(k));
    for (const { out, qty } of st.basics.values()) if (out.makes === k) have += qty;
    if (o.basic && o.makes === k) have -= 1;
    if (have < need) return false;
  }
  return true;
}

/** Taking `o` out for `c` leaves a role (with data) below its minimum that `c` does not fill. */
const belowMin = (c: InCard, o: OutCard, st: DeckState, eng: Engine): boolean =>
  o.roles.some((r) => {
    const lim = eng.limits.get(r);
    return lim !== undefined && st.counts[r] <= lim.min && !c.roles.includes(r);
  });

export const byName = (a: CompactCard, b: CompactCard): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/** Most `c` can gain this step, whatever leaves (cheap; for skipping cards). */
function gainUpper(c: InCard, outs: Outs, st: DeckState, eng: Engine): number {
  if (c.land) {
    const forBasic = landMayComeIn(c, outs, st, eng)
      ? topBase(c) - outs.basicFloor
      : Number.NEGATIVE_INFINITY;
    const forLand = landMayReplaceLand(c) ? topBase(c) - outs.landFloor : Number.NEGATIVE_INFINITY;
    return Math.max(forBasic, forLand);
  }
  const weakest = outs.spells[0];
  return weakest ? inUpper(c, st, eng) - weakest.worth : Number.NEGATIVE_INFINITY;
}

/**
 * Power-mode rules that keep a card in the deck on purpose (T-152), named when money stays unspent:
 * "theme": a theme card leaves only for another (THEME_KEEP); "mana": a mana source the goldfish plays leaves
 * only for one at least as quick (manaPace).
 */
export type HoldRule = "theme" | "mana" | "bracket";
const NO_RULES: ReadonlySet<HoldRule> = new Set();

/**
 * Best card to leave for `c` (every card that can leave is weighed), or undefined when nothing can. `ignore`
 * lifts power-mode rules, only to tell what they hold back (heldBack).
 */
function pairFor(
  c: InCard,
  outs: Outs,
  st: DeckState,
  eng: Engine,
  ignore: ReadonlySet<HoldRule> = NO_RULES,
): Pair | undefined {
  let best: Pair | undefined;
  if (!c.land) {
    const upper = inUpper(c, st, eng);
    for (const o of outs.spells) {
      // Outs are weakest first: once even the best case cannot win, nothing later can.
      if (best && upper - o.worth <= best.gain) break;
      if (!basicsSound(st, eng, o.out.basic ? 1 : 0, searchDelta(c, o.out))) continue;
      // T-173: no swap takes a role below its minimum, unless the card coming in fills it (Yuriko's 500 EUR
      // deck lost both its board wipes to better-rated spells).
      if (belowMin(c, o.out, st, eng) || (!ignore.has("bracket") && !bracketAllows(c, o.out, st, eng)))
        continue;
      if (o.out.basic && !fetchSound(c, o.out, st, eng)) continue;
      // Power mode: a lasting mana source leaves only for another one, and one the goldfish plays only for one
      // at least as quick (T-152: a Talisman is not traded for a mox, Mana Echoes or a dork; the deck stays as
      // fast as the goldfish measured it).
      if (eng.power && o.out.lasting && !c.lasting) continue;
      if (eng.power && o.out.pace > c.pace && !ignore.has("mana")) continue;
      // Power mode: a theme card leaves for a card off the theme only above the theme floor (THEME_KEEP), and a
      // core theme card only for a clearly better card (THEME_MARGIN on top of minGain, T-152).
      if (o.out.theme && !c.theme && st.theme - 1 < eng.themeFloor && !ignore.has("theme")) continue;
      const gain = inWorth(c, o.out, st, eng) - o.worth;
      if (!ignore.has("theme") && eng.coreTheme.has(o.out.card.oid) && !eng.coreTheme.has(c.card.oid)) {
        if (gain < c.need + THEME_MARGIN) continue;
      }
      if (!best || gain > best.gain) best = { out: o.out, gain, spare: o.spare };
    }
    return best;
  }
  if (landMayComeIn(c, outs, st, eng) && basicsSound(st, eng, 1, Number(c.searches))) {
    for (const o of outs.basics) {
      if (!coloursSound(st, eng, o.mask, c.mask) || (!ignore.has("bracket") && !bracketAllows(c, o, st, eng)))
        continue;
      if (!fetchSound(c, o, st, eng)) continue;
      const gain = topBase(c) - o.base;
      if (!best || gain > best.gain + 1e-12) best = { out: o, gain, spare: false };
    }
  }
  if (!landMayReplaceLand(c)) return best;
  for (const o of outs.lands) {
    // Weakest first: once even the best case cannot win, nothing later can.
    if (best && topBase(c) - o.worth <= best.gain + 1e-12) break;
    if (
      !coloursSound(st, eng, o.out.mask, c.mask) ||
      (!ignore.has("bracket") && !bracketAllows(c, o.out, st, eng))
    )
      continue;
    if (!fetchSound(c, o.out, st, eng)) continue;
    if (c.tapped && !o.out.tapped && st.tapped >= MAX_TAPPED_LANDS) continue;
    if (!basicsSound(st, eng, 0, searchDelta(c, o.out))) continue;
    best = { out: o.out, gain: topBase(c) - o.worth, spare: false };
  }
  return best;
}

/**
 * The best swap by `score` among the cards `allow` lets in, with a gain of at least minGain, that
 * `valid` accepts; undefined when there is none. Ties: higher gain, then name.
 */
export function bestSwap(
  st: DeckState,
  eng: Engine,
  cands: readonly InCard[],
  allow: (c: InCard) => boolean,
  score: (gain: number, eur: number) => number,
  valid: (c: InCard, o: OutCard) => boolean,
): Swap | undefined {
  const outs = outsNow(st, eng);
  const rejected = new Set<string>();
  for (;;) {
    let best: { c: InCard; p: Pair; s: number } | undefined;
    for (const c of cands) {
      if (st.added.has(c.card.oid) || rejected.has(c.card.oid) || !allow(c)) continue;
      const upper = gainUpper(c, outs, st, eng);
      if (upper < c.need || (best && score(upper, c.eur) < best.s)) continue;
      if (!premiumAllowed(c, st, eng)) continue;
      const p = pairFor(c, outs, st, eng);
      if (!p || p.gain < c.need) continue;
      const s = score(p.gain, c.eur);
      if (
        !best ||
        s > best.s ||
        (s === best.s &&
          (p.gain > best.p.gain || (p.gain === best.p.gain && byName(c.card, best.c.card) < 0)))
      ) {
        best = { c, p, s };
      }
    }
    if (!best) return undefined;
    if (!valid(best.c, best.p.out)) {
      rejected.add(best.c.card.oid);
      continue;
    }
    return {
      in: best.c,
      out: best.p.out,
      gain: best.p.gain,
      spare: best.p.spare,
      reasons: reasonsFor(best.c, best.p, st, eng),
    };
  }
}

/**
 * The cheapest swap with a gain of at least minGain (ties: higher gain, then name) that `valid` accepts.
 * `byPrice` must be sorted by eur, then name; the scan stops at the first price that has one. With `maxEur`
 * it also stops at cards dearer than that (T-152, speed): "beyond" means none up to `maxEur` and some left
 * unseen, so the answer is the same for a larger `maxEur` only after scanning on.
 */
export function cheapestSwap(
  st: DeckState,
  eng: Engine,
  byPrice: readonly InCard[],
  allow: (c: InCard) => boolean,
  valid: (c: InCard, o: OutCard) => boolean,
  maxEur = Number.POSITIVE_INFINITY,
): Swap | "beyond" | undefined {
  const outs = outsNow(st, eng);
  let best: { c: InCard; p: Pair } | undefined;
  for (const c of byPrice) {
    if (best && c.eur > best.c.eur) break;
    if (!best && c.eur > maxEur) return "beyond";
    if (st.added.has(c.card.oid) || !allow(c)) continue;
    const upper = gainUpper(c, outs, st, eng);
    if (upper < c.need || (best && upper <= best.p.gain)) continue;
    if (!premiumAllowed(c, st, eng)) continue;
    const p = pairFor(c, outs, st, eng);
    if (!p || p.gain < c.need || (best && p.gain <= best.p.gain)) continue;
    if (!valid(c, p.out)) continue;
    best = { c, p };
  }
  if (!best) return undefined;
  return {
    in: best.c,
    out: best.p.out,
    gain: best.p.gain,
    spare: best.p.spare,
    reasons: reasonsFor(best.c, best.p, st, eng),
  };
}

/**
 * Two cards do the same job: lands when the cheaper one makes every colour the other makes and enters
 * untapped unless the other does not; spells when the cheaper one has every role of the other (at least one)
 * and makes lasting mana if the other does. A spell with no role has no stand-in.
 */
export function sameJob(premium: InCard, cheaper: InCard): boolean {
  if (premium.land !== cheaper.land) return false;
  if (premium.land) {
    return (premium.mask & ~cheaper.mask) === 0 && (!cheaper.tapped || premium.tapped);
  }
  return (
    premium.roles.length > 0 &&
    premium.roles.every((r) => cheaper.roles.includes(r)) &&
    (!premium.lasting || cheaper.lasting)
  );
}

/**
 * Power mode: a premium buy (PREMIUM_EUR or more) may come in now. A role gap must be filled first, unless
 * this card fills one that no cheaper buy outside the deck fills, or it completes a combo; and it must be
 * clearly better (minGain) than the best cheaper buy of the same job not in the deck yet (InCard.cheaper).
 */
export function premiumAllowed(c: InCard, st: DeckState, eng: Engine): boolean {
  if (!eng.power || c.owned || c.eur < PREMIUM_EUR) return true;
  if (comboNow(st, eng, c.links)) return true;
  let gap = false;
  let fills = false;
  for (const [role, lim] of eng.limits) {
    if (st.counts[role] >= lim.min) continue;
    gap = true;
    if (!c.roles.includes(role)) continue;
    const cheaper = (eng.roleBuys?.get(role) ?? []).some(
      (a) => a.eur < c.eur && a !== c && !st.added.has(a.card.oid),
    );
    if (!cheaper) fills = true;
  }
  if (gap && !fills) return false;
  const alt = c.cheaper?.find((a) => !st.added.has(a.card.oid));
  return !alt || topBase(c) - topBase(alt) >= eng.minGain - 1e-9;
}

/** Every card `allow` lets in that has a swap worth making now, with its gain. */
export function worthwhile(
  st: DeckState,
  eng: Engine,
  cands: readonly InCard[],
  allow: (c: InCard) => boolean,
): { c: InCard; out: OutCard; gain: number }[] {
  const outs = outsNow(st, eng);
  const found: { c: InCard; out: OutCard; gain: number }[] = [];
  for (const c of cands) {
    if (st.added.has(c.card.oid) || !allow(c) || gainUpper(c, outs, st, eng) < c.need) continue;
    if (!premiumAllowed(c, st, eng)) continue;
    const p = pairFor(c, outs, st, eng);
    if (p && p.gain >= c.need) found.push({ c, out: p.out, gain: p.gain });
  }
  return found;
}

/**
 * Power mode: cards `allow` lets in that would be worth buying now if a HoldRule did not keep the card they
 * would replace, with the rule that holds each back ("theme" when lifting it alone is enough), best gain first.
 * For the sentence that says why money stays unspent.
 */
export function heldBack(
  st: DeckState,
  eng: Engine,
  cands: readonly InCard[],
  allow: (c: InCard) => boolean,
): { c: InCard; out: OutCard; gain: number; rule: HoldRule }[] {
  // T-173: the bracket holds cards back in any mode; the theme and mana rules only in power mode.
  const rules: HoldRule[] = [
    ...(eng.power ? (["theme", "mana"] as const) : []),
    ...(eng.bracket ? (["bracket"] as const) : []),
  ];
  if (rules.length === 0) return [];
  const outs = outsNow(st, eng);
  const both: ReadonlySet<HoldRule> = new Set(rules);
  const theme: ReadonlySet<HoldRule> = new Set(["theme"]);
  const bracket: ReadonlySet<HoldRule> = new Set(["bracket"]);
  const found: { c: InCard; out: OutCard; gain: number; rule: HoldRule }[] = [];
  for (const c of cands) {
    if (c.land || st.added.has(c.card.oid) || !allow(c) || gainUpper(c, outs, st, eng) < c.need) continue;
    if (!premiumAllowed(c, st, eng)) continue;
    const now = pairFor(c, outs, st, eng);
    if (now && now.gain >= c.need) continue;
    const lifted = pairFor(c, outs, st, eng, both);
    if (!lifted || lifted.gain < c.need) continue;
    const works = (r: ReadonlySet<HoldRule>): boolean => {
      const p = pairFor(c, outs, st, eng, r);
      return p !== undefined && p.gain >= c.need;
    };
    const rule: HoldRule =
      eng.power && works(theme)
        ? "theme"
        : eng.bracket && works(bracket)
          ? "bracket"
          : eng.power
            ? "mana"
            : "bracket";
    found.push({ c, out: lifted.out, gain: lifted.gain, rule });
  }
  return found.sort((a, b) => b.gain - a.gain || byName(a.c.card, b.c.card));
}

const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

function colourList(colours: string): string {
  const cs = [...colours];
  return cs.length <= 1 ? cs.join("") : `${cs.slice(0, -1).join(", ")} and ${cs[cs.length - 1]}`;
}

/** Smallest lift (inclusion points) worth naming in a reason. */
const LIFT_SHOWN = 1;

/** "In 16% of decks", with what expensive decks play when it lifted the card (T-154). */
function listedText(l: Listed): string {
  const exp = round(l.expensive ?? 0, 0);
  if (l.offPage) return `In ${exp}% of expensive decks`;
  const inc = round(l.inclusion, 0);
  return (l.lift ?? 0) >= LIFT_SHOWN
    ? `In ${inc}% of decks, ${exp}% of expensive ones`
    : `In ${inc}% of decks`;
}

function reasonsFor(c: InCard, p: Pair, st: DeckState, eng: Engine): string[] {
  const listed = c.listed ? listedText(c.listed) : "Not on the commander's EDHREC page";
  // A power card says what it is; its popularity is not why it comes in.
  const lead = c.phrase ? [`${c.phrase}.`, ...(c.listed ? [`${listed}.`] : [])] : undefined;
  const r = p.spare
    ? [...(lead ?? [`${listed}.`]), `Takes the slot of a spare ${p.out.card.name}.`]
    : p.out.basic || lead
      ? (lead ?? [`${listed}.`])
      : [`${listed}, against ${round(p.out.listed?.inclusion ?? 0, 0)}% for ${p.out.card.name}.`];
  const combo = comboNow(st, eng, c.links, p.out.card.oid);
  if (combo) r.push(`Completes a combo: ${combo.produces[0] ?? "combo"}.`);
  if ((c.listed?.synergy ?? 0) >= 0.2) r.push(`Strong synergy (+${round(c.listed?.synergy ?? 0, 2)}).`);
  if (c.land && c.makes.length >= 2) r.push(`Makes ${colourList(c.makes)}.`);
  for (const role of c.roles) {
    const lim = eng.limits.get(role);
    const n = st.counts[role] - (p.out.roles.includes(role) ? 1 : 0);
    if (lim && n < lim.min) r.push(`Fills a ${role} gap.`);
  }
  for (const role of p.out.roles) {
    const lim = eng.limits.get(role);
    if (lim && st.counts[role] > lim.max) r.push(`The deck has too much ${role}.`);
  }
  return r;
}

/** Applies a swap to the state. */
export function applySwap(st: DeckState, eng: Engine, s: Swap): void {
  const o = s.out;
  if (o.basic) {
    const b = st.basics.get(o.card.oid);
    if (b) b.qty -= 1;
    st.basicCount -= 1;
  } else {
    st.outs.delete(o.card.oid);
    st.lands.delete(o.card.oid);
    st.removed.add(o.card.oid);
  }
  if (o.tapped) st.tapped -= 1;
  st.searchers += searchDelta(s.in, o);
  st.theme += Number(s.in.theme) - Number(o.theme);
  if (!o.basic) st.fetches.delete(o.card.oid);
  const wants = fetchWants(s.in.card, eng.identity);
  if (wants) st.fetches.set(s.in.card.oid, wants);
  for (const x of typedColours(o.card, eng.identity)) st.typed[x as Colour] -= 1;
  for (const x of typedColours(s.in.card, eng.identity)) st.typed[x as Colour] += 1;
  const fi = bracketFacts(s.in.card);
  const fo = bracketFacts(o.card);
  st.gc += Number(fi.gc) - Number(fo.gc);
  st.fast += Number(fi.fast) - Number(fo.fast);
  st.extra += Number(fi.extra) - Number(fo.extra);
  if (o.land) {
    for (const c of o.makes) st.sources[c as Colour] -= 1;
    if (eng.identity !== "" && o.makes === "") st.colourless -= 1;
    st.landCount -= 1;
  } else for (const r of o.roles) st.counts[r] -= 1;
  const c = s.in;
  st.added.add(c.card.oid);
  if (c.land) {
    for (const x of c.makes) st.sources[x as Colour] += 1;
    if (eng.identity !== "" && c.makes === "") st.colourless += 1;
    if (c.tapped) st.tapped += 1;
    st.landCount += 1;
  } else for (const r of c.roles) st.counts[r] += 1;
}
