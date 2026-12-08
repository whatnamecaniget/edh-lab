/**
 * Swap engine of the upgrader (internal): the deck as counts (roles, lands, colour sources, basic lands),
 * the cards that can leave it, and the best swap for each card that can come in.
 *
 * A card's quality for the deck is inclusion / 100 + 0.3 · synergy (+ 0.15 per extra identity colour a
 * land makes, multicolour decks only), plus what its roles do for the role targets. A swap's gain is the
 * deck's worth after minus before, where the role part of the worth is, per role with data,
 *   0.25 · min(n, min) − 0.15 · max(0, n − max)
 * so the outgoing card's roles are taken out before the incoming card's are counted: a same-role swap at
 * the cap costs nothing. A spare basic land (one beyond the land target, holding a spell's slot) is worth
 * −0.2, so any listed spell beats it.
 *
 * Lands (opt-in): spare basics can leave for spells, and a land can replace a land when no colour of the
 * identity drops below its floor (the lower of its sources at the start and the higher of 8 and 85 % of
 * its pip share of the land target; pips of the spells and the commander, each colour at least 15 %), and
 * at most 4 lands make none of a coloured deck's colours. Fetchlands count the colours they can fetch,
 * and an owned fetchland never leaves.
 */
import { landColours, manaPips } from "../build/stats.ts";
import type { BuildPick, BuildRole, BuiltDeck } from "../build/types.ts";
import type { ColourString, CompactCard } from "../card.ts";
import { cardRulesLines, isBasicLand, isLand } from "../card-helpers.ts";
import { COLOUR_ORDER, type Colour, normaliseColours } from "../colour.ts";

export const SYNERGY_WEIGHT = 0.3;
export const NEED_BONUS = 0.25;
export const SURPLUS_PENALTY = 0.15;
export const FIXING_BONUS = 0.15;
/** Worth of a basic land beyond the land target. */
export const SPARE_BASIC = -0.2;
export const MAX_COLOURLESS_LANDS = 4;
const SOURCE_FLOOR = 0.85;
/** Fewest sources a colour of the identity keeps, when the deck has that many to start with. */
const MIN_SOURCES = 8;
const MIN_COLOUR_SHARE = 0.15;

export interface Listed {
  inclusion: number;
  synergy: number;
}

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
}

/** A card that can leave: a spell, a nonbasic land, or one copy of a basic land. */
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
 * Colours of the identity a land makes, counting what a fetchland can fetch (CR 701.23: a "Swamp or Forest
 * card" by its basic land types, a "basic land card" any colour of the identity) and "mana of any type"
 * lands (Reflecting Pool) as the whole identity; `fetch`: it searches the library for a land.
 */
export function landMakes(
  card: CompactCard,
  identity: ColourString,
): { makes: ColourString; fetch: boolean } {
  if (!isLand(card)) return { makes: "", fetch: false };
  const lines = cardRulesLines(card);
  const search = lines.map((l) => SEARCH.exec(l)).find((m) => m !== null);
  const made = landColours(card, identity);
  if (made !== "") return { makes: made, fetch: search !== undefined };
  if (lines.some((l) => ANY_TYPE.test(l))) return { makes: identity, fetch: false };
  if (!search) return { makes: "", fetch: false };
  const what = search[1] ?? "";
  let found = "";
  for (const [name, c] of BASIC_TYPES) if (new RegExp(`\\b${name}\\b`).test(what)) found += c;
  if (found === "" && /\bbasic land\b/i.test(what)) found = identity;
  const makes = [...normaliseColours(found)].filter((c) => identity.includes(c)).join("");
  return { makes, fetch: true };
}

export const baseQuality = (listed: Listed | undefined): number =>
  (listed?.inclusion ?? 0) / 100 + SYNERGY_WEIGHT * (listed?.synergy ?? 0);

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
  /** Cards that can still leave (one copy each), by oracle id. */
  outs: Map<string, OutCard>;
  /** Cards brought in. */
  added: Set<string>;

  constructor(from?: DeckState) {
    this.counts = { ...(from?.counts ?? ({} as Record<BuildRole, number>)) };
    this.sources = { ...(from?.sources ?? zero()) };
    this.landCount = from?.landCount ?? 0;
    this.colourless = from?.colourless ?? 0;
    this.basics = new Map([...(from?.basics ?? [])].map(([k, v]) => [k, { ...v }]));
    this.outs = new Map(from?.outs ?? []);
    this.added = new Set(from?.added ?? []);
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
  opts: { lands: boolean; minGain: number },
): { engine: Engine; state: DeckState } {
  const identity = deck.colourIdentity;
  const st = new DeckState();
  st.counts = { ...deck.stats.roleCounts };
  st.landCount = deck.stats.lands;
  const pips = zero();
  // The commander is cast every game: its pips count toward the colour split too.
  for (const c of deck.commanders) {
    const cardPips = manaPips(c);
    for (const x of COLOUR_ORDER) pips[x] += cardPips[x];
  }
  for (const p of deck.picks) {
    const land = p.land || isLand(p.card);
    if (land) {
      const { makes, fetch } = landMakes(p.card, identity);
      if (identity !== "" && makes === "") st.colourless += p.qty;
      for (const c of makes) st.sources[c as Colour] += p.qty;
      const out = toOut(p, listed, identity, makes);
      if (isBasicLand(p.card)) st.basics.set(p.card.oid, { out, qty: p.qty });
      // An owned fetchland stays: it fixes better than its colours show.
      else if (p.qty === 1 && opts.lands && !fetch) st.outs.set(p.card.oid, out);
      continue;
    }
    const cardPips = manaPips(p.card);
    for (const c of COLOUR_ORDER) pips[c] += cardPips[c] * p.qty;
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
      minGain: opts.minGain,
      share,
      floors,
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
  const l = listed.get(p.card.oid);
  const land = p.land || isLand(p.card);
  return {
    card: p.card,
    roles: land ? [] : [...p.roles],
    base: land ? landQuality(l, makes, identity) : baseQuality(l),
    listed: l,
    land,
    basic: isBasicLand(p.card),
    makes,
    mask: colourBits(makes),
  };
}

const BIT: Readonly<Record<Colour, number>> = { W: 1, U: 2, B: 4, R: 8, G: 16 };

/** Colours as a WUBRG bit mask. */
export const colourBits = (s: ColourString): number => {
  let m = 0;
  for (const c of s) m |= BIT[c as Colour] ?? 0;
  return m;
};

/** Worth an out card adds to the deck now (its quality, roles counted as they are). */
function outWorth(o: OutCard, st: DeckState, eng: Engine): number {
  let q = o.base;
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
function inUpper(c: InCard, st: DeckState, eng: Engine): number {
  let q = c.base;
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
  let q = c.base;
  for (const r of c.roles) {
    const lim = eng.limits.get(r);
    if (!lim) continue;
    const n = st.counts[r] - (out?.roles.includes(r) ? 1 : 0);
    if (n < lim.min) q += NEED_BONUS;
    else if (n >= lim.max) q -= SURPLUS_PENALTY;
  }
  return q;
}

/** A land swap keeps every colour at or above its floor (or no lower than now). */
function coloursSound(st: DeckState, eng: Engine, outMask: number, inMask: number): boolean {
  const lost = outMask & ~inMask;
  if (lost !== 0) {
    for (const c of eng.colours) {
      if ((lost & BIT[c]) !== 0 && st.sources[c] - 1 < eng.floors[c]) return false;
    }
  }
  if (eng.identity !== "" && inMask === 0 && outMask !== 0) return st.colourless < MAX_COLOURLESS_LANDS;
  return true;
}

/** The basic land that can best leave as a spare: the colour most over its share, kept above its floor. */
function spareBasic(st: DeckState, eng: Engine): OutCard | undefined {
  if (!eng.lands || st.landCount <= eng.landTarget) return undefined;
  let best: OutCard | undefined;
  let bestRoom = Number.NEGATIVE_INFINITY;
  for (const { out, qty } of st.basics.values()) {
    if (qty <= 0 || !coloursSound(st, eng, out.mask, 0)) continue;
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

/** Cards that can leave this step: spells (and a spare basic) weakest first, then lands. */
interface Outs {
  spells: { out: OutCard; worth: number; spare: boolean }[];
  lands: OutCard[];
  /** Lowest base quality of a land that can leave (+Infinity for none). */
  landFloor: number;
}

function outsNow(st: DeckState, eng: Engine): Outs {
  const spells: { out: OutCard; worth: number; spare: boolean }[] = [];
  const lands: OutCard[] = [];
  for (const o of st.outs.values()) {
    if (o.land) lands.push(o);
    else spells.push({ out: o, worth: outWorth(o, st, eng), spare: false });
  }
  const spare = spareBasic(st, eng);
  if (spare) spells.push({ out: spare, worth: SPARE_BASIC, spare: true });
  spells.sort(
    (a, b) => a.worth - b.worth || Number(b.spare) - Number(a.spare) || byName(a.out.card, b.out.card),
  );
  if (eng.lands) for (const { out, qty } of st.basics.values()) if (qty > 0) lands.push(out);
  lands.sort((a, b) => byName(a.card, b.card));
  let landFloor = Number.POSITIVE_INFINITY;
  for (const o of lands) landFloor = Math.min(landFloor, o.base);
  return { spells, lands, landFloor };
}

export const byName = (a: CompactCard, b: CompactCard): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/** Most `c` can gain this step, whatever leaves (cheap; for skipping cards). */
function gainUpper(c: InCard, outs: Outs, st: DeckState, eng: Engine): number {
  if (c.land) return eng.lands ? c.base - outs.landFloor : Number.NEGATIVE_INFINITY;
  const weakest = outs.spells[0];
  return weakest ? inUpper(c, st, eng) - weakest.worth : Number.NEGATIVE_INFINITY;
}

/** Best card to leave for `c` (every card that can leave is weighed), or undefined when nothing can. */
function pairFor(c: InCard, outs: Outs, st: DeckState, eng: Engine): Pair | undefined {
  let best: Pair | undefined;
  if (!c.land) {
    const upper = inUpper(c, st, eng);
    for (const o of outs.spells) {
      // Outs are weakest first: once even the best case cannot win, nothing later can.
      if (best && upper - o.worth <= best.gain) break;
      const gain = inWorth(c, o.out, st, eng) - o.worth;
      if (!best || gain > best.gain) best = { out: o.out, gain, spare: o.spare };
    }
    return best;
  }
  if (!eng.lands) return undefined;
  for (const o of outs.lands) {
    if (!coloursSound(st, eng, o.mask, c.mask)) continue;
    const gain = c.base - o.base;
    if (!best || gain > best.gain + 1e-12) best = { out: o, gain, spare: false };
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
      if (upper < eng.minGain || (best && score(upper, c.eur) < best.s)) continue;
      const p = pairFor(c, outs, st, eng);
      if (!p || p.gain < eng.minGain) continue;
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
 * `byPrice` must be sorted by eur, then name; the scan stops at the first price that has one.
 */
export function cheapestSwap(
  st: DeckState,
  eng: Engine,
  byPrice: readonly InCard[],
  allow: (c: InCard) => boolean,
  valid: (c: InCard, o: OutCard) => boolean,
): Swap | undefined {
  const outs = outsNow(st, eng);
  let best: { c: InCard; p: Pair } | undefined;
  for (const c of byPrice) {
    if (best && c.eur > best.c.eur) break;
    if (st.added.has(c.card.oid) || !allow(c)) continue;
    const upper = gainUpper(c, outs, st, eng);
    if (upper < eng.minGain || (best && upper <= best.p.gain)) continue;
    const p = pairFor(c, outs, st, eng);
    if (!p || p.gain < eng.minGain || (best && p.gain <= best.p.gain)) continue;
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
    if (st.added.has(c.card.oid) || !allow(c) || gainUpper(c, outs, st, eng) < eng.minGain) continue;
    const p = pairFor(c, outs, st, eng);
    if (p && p.gain >= eng.minGain) found.push({ c, out: p.out, gain: p.gain });
  }
  return found;
}

const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

function colourList(colours: string): string {
  const cs = [...colours];
  return cs.length <= 1 ? cs.join("") : `${cs.slice(0, -1).join(", ")} and ${cs[cs.length - 1]}`;
}

function reasonsFor(c: InCard, p: Pair, st: DeckState, eng: Engine): string[] {
  const inc = round(c.listed?.inclusion ?? 0, 0);
  const r = p.spare
    ? [`In ${inc}% of decks.`, `Takes the slot of a spare ${p.out.card.name}.`]
    : [`In ${inc}% of decks, against ${round(p.out.listed?.inclusion ?? 0, 0)}% for ${p.out.card.name}.`];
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
  } else st.outs.delete(o.card.oid);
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
    st.landCount += 1;
  } else for (const r of c.roles) st.counts[r] += 1;
}
