/**
 * Commander ranker (F4): which commanders suit this collection?
 *
 * Candidates are the commanders in the EDHREC cache. A candidate must be able to be a commander
 * (CR 903.3, 903.3a) and be legal in Commander. For each one, its EDHREC card list is filtered to the
 * cards that count: known cards, legal in Commander, inside the commander's colour identity (CR 903.5c),
 * not basic lands (free and owned by everyone) and not the commander itself. Write i = inclusion / 100,
 * s = max(0, synergy) and "owned" for cards in the collection (qty > 0).
 *
 * Components, each 0..1:
 *
 *   staples   = Σ_owned i / Σ_list i
 *               share of the inclusion mass you already own (EDHREC staples, weighted by how often played)
 *   synergy   = Σ_owned s·i / Σ_list s·i          (0 if the list has no positive synergy)
 *               the same, for cards distinctive to this commander
 *   combos    = 1 − exp(−raw / comboSaturation), raw = complete + near
 *               complete = sum of the comboTopN (5) largest w_c over the combos you can already play
 *               near     = 0.9 · (1 − exp(−Σ w_c)) over the combos missing 1 or 2 pieces (all of them)
 *               near-misses can never add up to one complete combo (0.9 < 1, the weight of the weakest
 *               complete combo), so a commander with a finished combo always beats one with only near-misses,
 *               and more near-misses still rank above fewer (the curve is strictly increasing, so the
 *               old tie at "five near-misses" is gone).
 *               Combos considered: the Spellbook ones inside the colour identity that need no other
 *               commander and are this commander's plan: the commander is a piece, or at least
 *               min(2, pieces) pieces are on its EDHREC list with synergy > 0 (a combo that merely
 *               contains Sol Ring is not); variants with the same piece set count once (the most
 *               popular one is shown);
 *               w_c = m_c · (2 if the commander is a piece, else 1);
 *               m_c = 1 (complete), 0.25 (1 missing), 0.1 (2 missing). The commander is always available
 *               to the score (cost prices it when not owned). A combo is `ready` (the only "Ready to play")
 *               when it is complete, you own the commander if it is a piece, and it has no extras: no
 *               Spellbook template requirement ("Persist Creature", never matched against the collection)
 *               and no piece needed in more than one copy (CR 903.5b). Extras do not change the score.
 *               Merged variants keep the one with the fewest extras, then the most popular.
 *   cost      = costScaleEur / (costScaleEur + scoredEur)
 *               buyEur ("About X to finish") = EUR of the missingToPrice (30) most-included list cards you do not own (inclusion
 *               ≥ minPricedInclusion, default 10 %), plus the commander if not owned. A card with no known price is
 *               estimated at the median of the priced ones (so unpriced cards never look free).
 *               scoredEur = the same sum with each missing card (known or estimated) capped at maxCardEur
 *               (default EUR 20); the commander's own price is never capped. One luxury card most decks skip
 *               (a EUR 160 dual land at 21 % inclusion) cannot decide a ranking; buyEur still reports it.
 *               Pricing the top N rather than only cards above a fixed inclusion keeps flat lists
 *               (five-colour "good stuff" commanders with few >40 % cards) from looking free.
 *               It is a yardstick, not the deck builder's shopping list.
 *   viability = 0.6 · min(1, P / minNonlandPlayables) + 0.4 · mean_r min(1, R_r / target_r)
 *               P = owned nonland cards legal in the identity (not the commander, not basics);
 *               R_r = owned cards tagged r (roleTargets) in the identity; without any known role tag
 *               viability = min(1, P / minNonlandPlayables). viable ⇔ P ≥ minNonlandPlayables.
 *
 *   coverage  = min over the identity colours (CR 903.4; a pair's combined identity, CR 702.124c) of
 *               min(1, n_c / minColourCards), n_c = owned nonland cards inside the identity whose colour identity
 *               contains colour c (not the commander, not basics); 1 for a colourless commander. Viability
 *               counts every card inside the identity, so 60 white cards make a WUR commander "viable";
 *               coverage is what says the deck has nothing red. It is a multiplier, not a weighted part.
 *
 * gate   = min(1, staples / stapleGate)   (stapleGate 0.25)
 * factor = coverageFloor + (1 − coverageFloor) · coverage   (coverageFloor 0.1, minColourCards 12)
 * score  = 100 · factor · (ŵ_staples·staples + ŵ_synergy·synergy + ŵ_combos·combos + gate·(ŵ_cost·cost + ŵ_viability·viability))
 * with ŵ the weights normalised to sum to 1 (defaults: staples 0.35, synergy 0.25, combos 0.10,
 * cost 0.15, viability 0.15). Cost and viability only say "cheap to finish" and "enough cards in these
 * colours"; the gate stops a commander you own almost nothing for from winning on those alone
 * (five-colour commanders always see the whole collection).
 * The coverage floor is low on purpose: on real data a 280-card mono-white collection still owns much of
 * an artifact commander's colourless list (Jhoira, UR, scores 32 before coverage, while the 10th mono-W or
 * colourless commander scores 8), so a floor of 0.4 left commanders the collection owns no blue or red card
 * for in its top 10.
 * Ties: higher staples, then lower EDHREC rank, then oracle id. Every list in the breakdown is sorted
 * with an oracle-id tie-break, so the result does not depend on input order.
 *
 * Known limitations:
 * - Partner pairs are ranked only with `includePairs` (default false) and when the cache has a pair page (key: pair.ts), as one entry named "A + B".
 * - A commander without an EDHREC page in the cache is never ranked, even if you own it; the cache
 *   holds the top ~500 commanders plus `commanders-extra.json`.
 *
 * Cost: one pass over each commander's list (≤ 250 cards); playable, role and per-colour counts come from
 * 32 colour-identity buckets built once; combos are pre-filtered once to those within reach and
 * indexed by piece.
 */
import type { CompactCard } from "../card.ts";
import { isBasicLand, isLand } from "../card-helpers.ts";
import { normaliseName } from "../collection/match.ts";
import { canBeCommander, combinedColourIdentity, validateCommanderPair } from "../commander.ts";
import { colourMask } from "../search/values.ts";
import { splitPairKey } from "./pair.ts";
import type {
  ColourCoverage,
  ComboExtra,
  ComboInput,
  ComboMatch,
  ComboMissingPiece,
  CommanderBreakdown,
  ContributingCard,
  EdhrecCommanderInput,
  EdhrecInput,
  MissingCard,
  OwnedCard,
  PriceInput,
  RankedCommander,
  RankOptions,
  RankWeights,
  RoleCount,
  RolesInput,
} from "./types.ts";

export const DEFAULT_RANK_WEIGHTS: Readonly<RankWeights> = {
  staples: 0.35,
  synergy: 0.25,
  combos: 0.1,
  cost: 0.15,
  viability: 0.15,
};

/** Role targets for a 100-card deck (Tagger tags from roles.json). */
export const DEFAULT_RANK_ROLE_TARGETS: Readonly<Record<string, number>> = {
  ramp: 10,
  draw: 10,
  removal: 8,
  boardwipe: 2,
};

interface Config {
  weights: RankWeights;
  minPricedInclusion: number;
  missingToPrice: number;
  stapleGate: number;
  minNonlandPlayables: number;
  roleTargets: [string, number][];
  costScaleEur: number;
  maxCardEur: number;
  minColourCards: number;
  coverageFloor: number;
  maxMissingComboPieces: number;
  comboSaturation: number;
  comboTopN: number;
  ownedCommandersOnly: boolean;
  includePairs: boolean;
  viableOnly: boolean;
  limit: number;
  maxListed: number;
}

const DEFAULT_MAX_CARD_EUR = 20;
const COMBO_MISSING_FACTOR = [1, 0.25, 0.1] as const;
/** Ceiling of the near-miss part of the combo score; below the weakest complete combo (1). */
const NEAR_CAP = 0.9;
const MASKS = 32;
const WEIGHT_KEYS = ["staples", "synergy", "combos", "cost", "viability"] as const;
/** WUBRG with their colourMask bits. */
const COLOURS = [
  ["W", 1],
  ["U", 2],
  ["B", 4],
  ["R", 8],
  ["G", 16],
] as const;

/** The default when the value is missing, not finite or below `min`; otherwise the value capped at `max`. */
function num(
  value: number | undefined,
  fallback: number,
  min: number,
  max = Number.POSITIVE_INFINITY,
): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min) return fallback;
  return Math.min(max, value);
}

function resolveConfig(opts: RankOptions): Config {
  // Each weight: a finite number ≥ 0, else the default. All zero → defaults.
  const w = {} as RankWeights;
  for (const k of WEIGHT_KEYS) w[k] = num(opts.weights?.[k], DEFAULT_RANK_WEIGHTS[k], 0);
  const sum = WEIGHT_KEYS.reduce((s, k) => s + w[k], 0);
  const base = sum > 0 ? w : DEFAULT_RANK_WEIGHTS;
  const total = sum > 0 ? sum : 1;
  const weights = {} as RankWeights;
  for (const k of WEIGHT_KEYS) weights[k] = base[k] / total;
  const limit = opts.limit;
  return {
    weights,
    minPricedInclusion: num(opts.minPricedInclusion ?? opts.highInclusion, 10, 0, 100),
    missingToPrice: Math.floor(num(opts.missingToPrice, 30, 0)),
    stapleGate: num(opts.stapleGate, 0.25, 0, 1),
    minNonlandPlayables: num(opts.minNonlandPlayables, 60, 1),
    roleTargets: Object.entries(opts.roleTargets ?? DEFAULT_RANK_ROLE_TARGETS)
      .filter(([, t]) => typeof t === "number" && Number.isFinite(t) && t > 0)
      .sort(([a], [b]) => cmp(a, b)),
    costScaleEur: num(opts.costScaleEur, 50, 1e-9),
    // Infinity turns the cap off; 0, negative or NaN fall back.
    maxCardEur:
      typeof opts.maxCardEur === "number" && opts.maxCardEur > 0 ? opts.maxCardEur : DEFAULT_MAX_CARD_EUR,
    minColourCards: num(opts.minColourCards, 12, 1),
    coverageFloor: num(opts.coverageFloor, 0.1, 0, 1),
    maxMissingComboPieces: Math.floor(num(opts.maxMissingComboPieces, 2, 0, 2)),
    comboSaturation: num(opts.comboSaturation, 3, 1e-9),
    comboTopN: Math.floor(num(opts.comboTopN, 5, 1)),
    ownedCommandersOnly: opts.ownedCommandersOnly === true,
    includePairs: opts.includePairs === true,
    viableOnly: opts.viableOnly === true,
    // Missing, non-finite or negative: no limit.
    limit:
      typeof limit === "number" && Number.isFinite(limit) && limit >= 0
        ? Math.floor(limit)
        : Number.POSITIVE_INFINITY,
    maxListed: Math.floor(num(opts.maxListed, 20, 0)),
  };
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Facts about one card that the ranker reads many times. */
interface CardFacts {
  card: CompactCard;
  mask: number;
  /** Legal in Commander. */
  legal: boolean;
  basic: boolean;
  land: boolean;
}

type CardPool = ReadonlyMap<string, CompactCard> | readonly CompactCard[];

function toCardMap(cards: CardPool): ReadonlyMap<string, CompactCard> {
  if (!Array.isArray(cards)) return cards as ReadonlyMap<string, CompactCard>;
  const map = new Map<string, CompactCard>();
  for (const c of cards as readonly CompactCard[]) map.set(c.oid, c);
  return map;
}

function factsLookup(cards: ReadonlyMap<string, CompactCard>): (oid: string) => CardFacts | undefined {
  const cache = new Map<string, CardFacts | null>();
  return (oid) => {
    const hit = cache.get(oid);
    if (hit !== undefined) return hit ?? undefined;
    const card = cards.get(oid);
    const facts: CardFacts | null = card
      ? {
          card,
          mask: colourMask(card.ci),
          legal: card.leg.commander === "legal",
          basic: isBasicLand(card),
          land: isLand(card),
        }
      : null;
    cache.set(oid, facts);
    return facts ?? undefined;
  };
}

function ownedSet(collection: readonly OwnedCard[]): Set<string> {
  const qty = new Map<string, number>();
  for (const e of collection) qty.set(e.oid, (qty.get(e.oid) ?? 0) + e.qty);
  return new Set([...qty].filter(([, n]) => n > 0).map(([oid]) => oid));
}

/** For every identity mask M, Σ bucket[m] over masks m ⊆ M. */
function subsetSums(bucket: readonly number[]): number[] {
  const out = new Array<number>(MASKS).fill(0);
  for (let M = 0; M < MASKS; M++) {
    for (let m = 0; m < MASKS; m++) if ((m & ~M) === 0) out[M] = (out[M] ?? 0) + (bucket[m] ?? 0);
  }
  return out;
}

/** For every identity mask M and colour bit k, Σ bucket[m] over masks m ⊆ M that contain k. */
function colourSums(bucket: readonly number[]): number[][] {
  const out = Array.from({ length: MASKS }, () => COLOURS.map(() => 0));
  for (let M = 0; M < MASKS; M++) {
    const row = out[M] as number[];
    for (let m = 0; m < MASKS; m++) {
      const n = bucket[m] ?? 0;
      if (n === 0 || (m & ~M) !== 0) continue;
      COLOURS.forEach(([, bit], k) => {
        if (m & bit) row[k] = (row[k] ?? 0) + n;
      });
    }
  }
  return out;
}

interface PlayableCounts {
  nonland: number[];
  /** [identity mask][WUBRG index]: owned nonland cards inside the identity that contain the colour. */
  nonlandByColour: number[][];
  land: number[];
  roles: { role: string; target: number; tagged: ReadonlySet<string>; counts: number[] }[];
}

/** Owned cards that could go in some deck, bucketed by colour identity. */
function countPlayables(
  owned: ReadonlySet<string>,
  facts: (oid: string) => CardFacts | undefined,
  roles: RolesInput,
  cfg: Config,
): PlayableCounts {
  const nonland = new Array<number>(MASKS).fill(0);
  const land = new Array<number>(MASKS).fill(0);
  const roleBuckets = cfg.roleTargets
    .filter(([role]) => roles[role] !== undefined)
    .map(([role, target]) => ({
      role,
      target,
      tagged: new Set(roles[role]),
      bucket: new Array<number>(MASKS).fill(0),
    }));
  for (const oid of owned) {
    const f = facts(oid);
    if (!f?.legal || f.basic) continue;
    const b = f.land ? land : nonland;
    b[f.mask] = (b[f.mask] ?? 0) + 1;
    for (const r of roleBuckets) if (r.tagged.has(oid)) r.bucket[f.mask] = (r.bucket[f.mask] ?? 0) + 1;
  }
  return {
    nonland: subsetSums(nonland),
    nonlandByColour: colourSums(nonland),
    land: subsetSums(land),
    roles: roleBuckets.map((r) => ({
      role: r.role,
      target: r.target,
      tagged: r.tagged,
      counts: subsetSums(r.bucket),
    })),
  };
}

interface PreparedCombo {
  combo: ComboInput;
  oids: string[];
  names: string[];
  mask: number;
  /** oid of the piece that must be the commander, if any */
  needsCommander: string | undefined;
  /** Pieces not owned. */
  missing: string[];
  /** Spellbook variants with this piece set (merged into one). */
  variants: number;
  /** Template requirements and extra copies of `combo`. */
  extras: ComboExtra[];
}

/** Placeholder for a requirement the (untrusted) combos file names badly; it still blocks "ready". */
const UNNAMED_REQUIREMENT = "Another card (see Commander Spellbook)";

const copiesOf = (qty: unknown): number =>
  typeof qty === "number" && Number.isInteger(qty) && qty > 1 ? qty : 1;

/** What a variant needs beyond one copy of each named piece (`names` aligned with `combo.cards`). */
function comboExtras(combo: ComboInput, names: readonly string[]): ComboExtra[] {
  const extras: ComboExtra[] = [];
  combo.cards.forEach((p, i) => {
    const qty = copiesOf(p.qty);
    if (qty > 1) extras.push({ kind: "copies", name: names[i] ?? p.name, qty });
  });
  const requires: readonly unknown[] = Array.isArray(combo.requires) ? combo.requires : [];
  for (const r of requires) {
    const req = (typeof r === "object" && r !== null ? r : {}) as Partial<Record<string, unknown>>;
    const name = typeof req.name === "string" && req.name.trim() ? req.name.trim() : UNNAMED_REQUIREMENT;
    extras.push({ kind: "template", name, qty: copiesOf(req.qty), commander: req.commander === true });
  }
  return extras;
}

/** Resolves pieces to oracle ids and keeps combos within reach (≤ max missing, one more if the commander may cover it). */
function prepareCombos(
  combos: readonly ComboInput[],
  cards: ReadonlyMap<string, CompactCard>,
  facts: (oid: string) => CardFacts | undefined,
  owned: ReadonlySet<string>,
  cfg: Config,
): PreparedCombo[] {
  let byName: Map<string, string> | undefined;
  const resolve = (name: string, oracleId: string | undefined): string | undefined => {
    if (oracleId && cards.has(oracleId)) return oracleId;
    if (!byName) {
      byName = new Map();
      for (const c of cards.values()) {
        byName.set(normaliseName(c.name), c.oid);
        const front = c.name.split(" // ")[0];
        if (front && front !== c.name && !byName.has(normaliseName(front)))
          byName.set(normaliseName(front), c.oid);
      }
    }
    return byName.get(normaliseName(name));
  };

  const out: PreparedCombo[] = [];
  const bySet = new Map<string, PreparedCombo>();
  for (const combo of combos) {
    const oids: string[] = [];
    const pieceNames: string[] = [];
    let needsCommander: string | undefined;
    let mask = colourMask(combo.identity);
    let ok = combo.cards.length > 0;
    for (const p of combo.cards) {
      const oid = resolve(p.name, p.oracleId);
      const f = oid === undefined ? undefined : facts(oid);
      if (!oid || !f?.legal) {
        ok = false;
        break;
      }
      pieceNames.push(f.card.name);
      if (!oids.includes(oid)) oids.push(oid);
      if (p.commander) {
        // Two required commanders (a partner pair) can never be met by one commander: skip.
        if (needsCommander !== undefined && needsCommander !== oid) {
          ok = false;
          break;
        }
        needsCommander = oid;
      }
      mask |= f.mask;
    }
    if (!ok) continue;
    const missing = oids.filter((o) => !owned.has(o));
    if (missing.length > cfg.maxMissingComboPieces + 1) continue;
    // Spellbook lists many variants of one piece set (different results, steps or extra requirements): keep
    // one, the one with the fewest extras (so the pieces alone can make it ready), then the most popular
    // (then lowest id), and count the others.
    const extras = comboExtras(combo, pieceNames);
    const key = `${[...oids].sort(cmp).join("|")}#${needsCommander ?? ""}`;
    const prev = bySet.get(key);
    if (prev) {
      prev.variants++;
      const better = extras.length - prev.extras.length || byPopularity(combo, prev.combo);
      if (better < 0) {
        prev.combo = combo;
        prev.extras = extras;
      }
      continue;
    }
    const names = oids.map((o) => facts(o)?.card.name ?? o);
    const prepared: PreparedCombo = {
      combo,
      oids,
      names,
      mask,
      needsCommander,
      missing,
      variants: 1,
      extras,
    };
    bySet.set(key, prepared);
    out.push(prepared);
  }
  return out.sort((a, b) => byPopularity(a.combo, b.combo));
}

/** Most popular first, then by id. */
function byPopularity(
  a: { popularity?: number | undefined; id: string },
  b: { popularity?: number | undefined; id: string },
): number {
  return (b.popularity ?? 0) - (a.popularity ?? 0) || cmp(a.id, b.id);
}

function sortContributors(list: ContributingCard[]): ContributingCard[] {
  return list.sort((a, b) => b.contribution - a.contribution || cmp(a.oid, b.oid));
}

interface ScoreContext {
  cfg: Config;
  owned: ReadonlySet<string>;
  facts: (oid: string) => CardFacts | undefined;
  price: (oid: string) => number | null;
  playables: PlayableCounts;
  combos: readonly PreparedCombo[];
  comboIndex: ComboIndex;
}

/** Combo positions by piece oid, plus a per-commander visit stamp to dedupe candidates. */
interface ComboIndex {
  byPiece: Map<string, number[]>;
  seen: Int32Array;
  stamp: number;
}

function indexCombos(combos: readonly PreparedCombo[]): ComboIndex {
  const byPiece = new Map<string, number[]>();
  combos.forEach((p, i) => {
    for (const oid of p.oids) {
      const list = byPiece.get(oid);
      if (list) list.push(i);
      else byPiece.set(oid, [i]);
    }
  });
  return { byPiece, seen: new Int32Array(combos.length), stamp: 0 };
}

function scoreList(
  ctx: ScoreContext,
  cmdOids: ReadonlySet<string>,
  cmdMask: number,
  page: EdhrecCommanderInput,
): {
  staples: CommanderBreakdown["staples"];
  synergy: CommanderBreakdown["synergy"];
  /** Every counted list card you do not own, by inclusion descending. */
  missing: MissingCard[];
  /** Counted list cards -> synergy. */
  listed: Map<string, number>;
} {
  let totalW = 0;
  let ownedW = 0;
  let totalS = 0;
  let ownedS = 0;
  const ownedCards: {
    oid: string;
    name: string;
    inclusion: number;
    synergy: number;
    w: number;
    s: number;
  }[] = [];
  const missing: MissingCard[] = [];
  const listed = new Map<string, number>();
  for (const [oid, inclusion, synergy] of page.cards) {
    if (cmdOids.has(oid) || listed.has(oid)) continue;
    const f = ctx.facts(oid);
    if (!f?.legal || f.basic || (f.mask & ~cmdMask) !== 0) continue;
    listed.set(oid, synergy);
    const w = Math.max(0, inclusion) / 100;
    const s = Math.max(0, synergy) * w;
    totalW += w;
    totalS += s;
    if (ctx.owned.has(oid)) {
      ownedW += w;
      ownedS += s;
      ownedCards.push({ oid, name: f.card.name, inclusion, synergy, w, s });
    } else {
      missing.push({ oid, name: f.card.name, inclusion, synergy, eur: null });
    }
  }
  const staplesCards = sortContributors(
    ownedCards.map((c) => ({
      oid: c.oid,
      name: c.name,
      inclusion: c.inclusion,
      synergy: c.synergy,
      contribution: totalW > 0 ? c.w / totalW : 0,
    })),
  );
  const synergyCards = sortContributors(
    ownedCards
      .filter((c) => c.s > 0)
      .map((c) => ({
        oid: c.oid,
        name: c.name,
        inclusion: c.inclusion,
        synergy: c.synergy,
        contribution: totalS > 0 ? c.s / totalS : 0,
      })),
  );
  missing.sort((a, b) => b.inclusion - a.inclusion || cmp(a.oid, b.oid));
  return {
    staples: {
      score: totalW > 0 ? ownedW / totalW : 0,
      owned: ownedCards.length,
      listed: listed.size,
      cards: staplesCards.slice(0, ctx.cfg.maxListed),
    },
    synergy: {
      score: totalS > 0 ? ownedS / totalS : 0,
      owned: synergyCards.length,
      cards: synergyCards.slice(0, ctx.cfg.maxListed),
    },
    missing,
    listed,
  };
}

function scoreCombos(
  ctx: ScoreContext,
  cmdOids: ReadonlySet<string>,
  cmdMask: number,
  listed: ReadonlyMap<string, number>,
): CommanderBreakdown["combos"] {
  const complete: ComboMatch[] = [];
  const near: ComboMatch[] = [];
  const completeW: number[] = [];
  let nearW = 0;
  let readyCount = 0;
  // Relevant combos contain the commander or a positive-synergy list card: gather them from the piece
  // index, in prepared order (most popular first).
  const synergetic = (oid: string): boolean => (listed.get(oid) ?? 0) > 0;
  const stamp = ++ctx.comboIndex.stamp;
  const candidates: number[] = [];
  for (const oid of [...cmdOids, ...listed.keys()]) {
    if (!cmdOids.has(oid) && !synergetic(oid)) continue;
    for (const i of ctx.comboIndex.byPiece.get(oid) ?? []) {
      if (ctx.comboIndex.seen[i] === stamp) continue;
      ctx.comboIndex.seen[i] = stamp;
      candidates.push(i);
    }
  }
  candidates.sort((a, b) => a - b);
  for (const i of candidates) {
    const p = ctx.combos[i] as PreparedCombo;
    if ((p.mask & ~cmdMask) !== 0) continue;
    if (p.needsCommander !== undefined && !cmdOids.has(p.needsCommander)) continue;
    const usesCommander = p.oids.some((o) => cmdOids.has(o));
    if (!usesCommander) {
      let onPlan = 0;
      for (const o of p.oids) if (synergetic(o)) onPlan++;
      if (onPlan < Math.min(2, p.oids.length)) continue;
    }
    // For the score the commander is always available (cost prices it when not owned); for "ready" it is not.
    const missingOids = usesCommander ? p.missing.filter((o) => !cmdOids.has(o)) : p.missing;
    if (missingOids.length > ctx.cfg.maxMissingComboPieces) continue;
    const toPiece = (oid: string): ComboMissingPiece => ({
      oid,
      name: ctx.facts(oid)?.card.name ?? oid,
      eur: ctx.price(oid),
    });
    const missing = missingOids.map(toPiece);
    const commanderToBuy = p.missing.filter((o) => cmdOids.has(o)).map(toPiece);
    const ready = missing.length === 0 && commanderToBuy.length === 0 && p.extras.length === 0;
    if (ready) readyCount++;
    const missingEur = missing.some((m) => m.eur === null)
      ? null
      : missing.reduce((sum, m) => sum + (m.eur ?? 0), 0);
    const weight = (usesCommander ? 2 : 1) * (COMBO_MISSING_FACTOR[missing.length] ?? 0);
    if (missing.length === 0) completeW.push(weight);
    else nearW += weight;
    const match: ComboMatch = {
      id: p.combo.id,
      pieces: p.names,
      produces: [...p.combo.produces],
      usesCommander,
      have: p.names.filter((_, k) => ctx.owned.has(p.oids[k] as string)),
      missing,
      commanderToBuy,
      extras: p.extras.map((e) => ({ ...e })),
      ready,
      missingEur,
      weight,
      variants: p.variants,
    };
    if (p.combo.popularity !== undefined) match.popularity = p.combo.popularity;
    (missing.length === 0 ? complete : near).push(match);
  }
  // Only the best few complete combos count: a deck runs a handful. Near misses are folded into one
  // capped term instead (see NEAR_CAP), so a long tail of them can never outweigh a finished combo.
  completeW.sort((a, b) => b - a);
  const raw =
    completeW.slice(0, ctx.cfg.comboTopN).reduce((s, w) => s + w, 0) + NEAR_CAP * (1 - Math.exp(-nearW));
  complete.sort(
    (a, b) =>
      Number(b.ready) - Number(a.ready) ||
      Number(b.usesCommander) - Number(a.usesCommander) ||
      byPopularity(a, b),
  );
  near.sort(
    (a, b) =>
      a.missing.length - b.missing.length ||
      (a.missingEur ?? Number.POSITIVE_INFINITY) - (b.missingEur ?? Number.POSITIVE_INFINITY) ||
      byPopularity(a, b),
  );
  return {
    score: 1 - Math.exp(-raw / ctx.cfg.comboSaturation),
    raw,
    completeCount: complete.length,
    readyCount,
    nearCount: near.length,
    complete: complete.slice(0, ctx.cfg.maxListed),
    near: near.slice(0, ctx.cfg.maxListed),
  };
}

/** Owned commanders are in the playable counts for their identity; they are not deck fillers. */
function ownedCommanders(
  ctx: ScoreContext,
  cmds: readonly CardFacts[],
  counted: (c: CardFacts) => boolean,
): number {
  return cmds.filter((c) => ctx.owned.has(c.card.oid) && c.legal && !c.basic && counted(c)).length;
}

function scoreViability(
  ctx: ScoreContext,
  cmds: readonly CardFacts[],
  cmdMask: number,
): CommanderBreakdown["viability"] {
  const self = (counted: (c: CardFacts) => boolean): number => ownedCommanders(ctx, cmds, counted);
  const nonlandPlayables = (ctx.playables.nonland[cmdMask] ?? 0) - self((c) => !c.land);
  const landPlayables = (ctx.playables.land[cmdMask] ?? 0) - self((c) => c.land);
  const roles: RoleCount[] = ctx.playables.roles.map((r) => ({
    role: r.role,
    owned: (r.counts[cmdMask] ?? 0) - self((c) => r.tagged.has(c.card.oid)),
    target: r.target,
  }));
  const min = ctx.cfg.minNonlandPlayables;
  const playable = Math.min(1, nonlandPlayables / min);
  const roleScore =
    roles.length > 0 ? roles.reduce((s, r) => s + Math.min(1, r.owned / r.target), 0) / roles.length : 0;
  return {
    score: roles.length > 0 ? 0.6 * playable + 0.4 * roleScore : playable,
    viable: nonlandPlayables >= min,
    nonlandPlayables,
    landPlayables,
    minNonlandPlayables: min,
    roles,
  };
}

/** Owned nonland cards per identity colour; the weakest colour decides (see the file header). */
function scoreCoverage(
  ctx: ScoreContext,
  cmds: readonly CardFacts[],
  cmdMask: number,
): CommanderBreakdown["coverage"] {
  const { minColourCards, coverageFloor } = ctx.cfg;
  const counts = ctx.playables.nonlandByColour[cmdMask] ?? [];
  const colours: ColourCoverage[] = [];
  COLOURS.forEach(([colour, bit], k) => {
    if ((cmdMask & bit) === 0) return;
    const owned = (counts[k] ?? 0) - ownedCommanders(ctx, cmds, (c) => !c.land && (c.mask & bit) !== 0);
    colours.push({ colour, owned, score: Math.min(1, owned / minColourCards) });
  });
  const score = colours.reduce((s, c) => Math.min(s, c.score), 1);
  return {
    score,
    factor: coverageFloor + (1 - coverageFloor) * score,
    minColourCards,
    colours,
    uncovered: colours
      .filter((c) => c.owned === 0)
      .map((c) => c.colour)
      .join(""),
  };
}

/**
 * Scores one commander, or a partner pair (two entries in `cmds`, CR 702.124c: combined identity; the page
 * is the pair page, the commanders you do not own are all bought).
 */
function scoreCommander(
  ctx: ScoreContext,
  cmds: readonly CardFacts[],
  oid: string,
  name: string,
  page: EdhrecCommanderInput,
): RankedCommander {
  const { cfg } = ctx;
  const cmdMask = cmds.reduce((m, c) => m | c.mask, 0);
  const cmdOids = new Set(cmds.map((c) => c.card.oid));
  const owned = cmds.every((c) => ctx.owned.has(c.card.oid));
  const list = scoreList(ctx, cmdOids, cmdMask, page);
  const combos = scoreCombos(ctx, cmdOids, cmdMask, list.listed);
  const viability = scoreViability(ctx, cmds, cmdMask);
  const coverage = scoreCoverage(ctx, cmds, cmdMask);

  const prices = cmds.map((c) => ctx.price(c.card.oid));
  const cmdEur = prices.some((p) => p === null) ? null : prices.reduce<number>((s, p) => s + (p ?? 0), 0);
  const toBuy = cmds.flatMap((c) => (ctx.owned.has(c.card.oid) ? [] : [{ eur: ctx.price(c.card.oid) }]));
  const cost = scoreCost(ctx, list.missing, toBuy);

  const components: RankWeights = {
    staples: list.staples.score,
    synergy: list.synergy.score,
    combos: combos.score,
    cost: cost.score,
    viability: viability.score,
  };
  const gate = cfg.stapleGate > 0 ? Math.min(1, components.staples / cfg.stapleGate) : 1;
  const w = cfg.weights;
  const score =
    100 *
    coverage.factor *
    (w.staples * components.staples +
      w.synergy * components.synergy +
      w.combos * components.combos +
      gate * (w.cost * components.cost + w.viability * components.viability));

  const edhrec: RankedCommander["edhrec"] = { deckCount: page.deckCount, themes: [...page.themes] };
  if (page.n !== undefined) edhrec.popularityRank = page.n;
  return {
    rank: 0,
    oid,
    name,
    colourIdentity: combinedColourIdentity(cmds.map((c) => c.card)),
    score,
    components,
    commander: { owned, eur: cmdEur },
    edhrec,
    ...(cmds.length > 1 ? { pair: cmds.map((c) => ({ oid: c.card.oid, name: c.card.name })) } : {}),
    breakdown: { staples: list.staples, synergy: list.synergy, combos, cost, viability, gate, coverage },
  };
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/**
 * Prices the missingToPrice most-included missing cards (inclusion ≥ minPricedInclusion) plus the commanders
 * you do not own (`commanders`). Unknown prices are estimated at the median known price of those cards and
 * commanders (0 if none is known). The score uses scoredEur: each missing card capped at maxCardEur, the
 * commanders uncapped.
 */
function scoreCost(
  ctx: ScoreContext,
  missing: readonly MissingCard[],
  commanders: readonly { eur: number | null }[],
): CommanderBreakdown["cost"] {
  const { cfg } = ctx;
  const priced: MissingCard[] = [];
  for (const m of missing) {
    if (priced.length >= cfg.missingToPrice || m.inclusion < cfg.minPricedInclusion) break;
    priced.push({ ...m, eur: ctx.price(m.oid) });
  }
  const known = priced.flatMap((m) => (m.eur === null ? [] : [m.eur]));
  for (const c of commanders) if (c.eur != null) known.push(c.eur);
  const estimate = median(known);
  const cap = cfg.maxCardEur;
  let missingStaplesEur = 0;
  let unpricedCount = 0;
  let scoredEur = 0;
  let cappedCount = 0;
  for (const m of priced) {
    const eur = m.eur ?? estimate;
    if (m.eur === null) unpricedCount++;
    else missingStaplesEur += m.eur;
    scoredEur += Math.min(eur, cap);
    if (eur > cap) cappedCount++;
  }
  let commanderEur = 0;
  for (const c of commanders) {
    if (c.eur === null) unpricedCount++;
    else commanderEur += c.eur;
    scoredEur += c.eur ?? estimate;
  }
  const estimatedEur = unpricedCount * estimate;
  const buyEur = missingStaplesEur + commanderEur + estimatedEur;
  return {
    score: cfg.costScaleEur / (cfg.costScaleEur + scoredEur),
    buyEur,
    scoredEur,
    cappedCount,
    maxCardEur: cap,
    missingStaplesEur,
    missingCount: priced.length,
    maxPriced: cfg.missingToPrice,
    minInclusion: cfg.minPricedInclusion,
    unpricedCount,
    estimatedEur,
    cards: priced.slice(0, cfg.maxListed),
  };
}

function compareRanked(a: RankedCommander, b: RankedCommander): number {
  return (
    b.score - a.score ||
    b.components.staples - a.components.staples ||
    (a.edhrec.popularityRank ?? Number.POSITIVE_INFINITY) -
      (b.edhrec.popularityRank ?? Number.POSITIVE_INFINITY) ||
    cmp(a.oid, b.oid)
  );
}

/**
 * Ranks the EDHREC-cached commanders for a collection, best first. Pure and deterministic; see the
 * formula at the top of this file. `prices` overrides `CompactCard.eur` per oracle id.
 */
export function rankCommanders(
  collection: readonly OwnedCard[],
  cards: CardPool,
  edhrec: EdhrecInput,
  combos: readonly ComboInput[],
  roles: RolesInput,
  prices?: PriceInput,
  opts: RankOptions = {},
): RankedCommander[] {
  const cfg = resolveConfig(opts);
  const cardMap = toCardMap(cards);
  const facts = factsLookup(cardMap);
  const owned = ownedSet(collection);
  const price = (oid: string): number | null => {
    if (prices?.has(oid)) return prices.get(oid) ?? null;
    return cardMap.get(oid)?.eur ?? null;
  };
  const prepared = prepareCombos(combos, cardMap, facts, owned, cfg);
  const ctx: ScoreContext = {
    cfg,
    owned,
    facts,
    price,
    playables: countPlayables(owned, facts, roles, cfg),
    combos: prepared,
    comboIndex: indexCombos(prepared),
  };

  const ranked: RankedCommander[] = [];
  for (const [oid, page] of Object.entries(edhrec.commanders)) {
    const ids = splitPairKey(oid) ?? [oid];
    if (ids.length > 1 && !cfg.includePairs) continue;
    const cmds: CardFacts[] = [];
    for (const id of ids) {
      const f = facts(id);
      // A Background (CR 702.124k) is an enchantment, so it fails canBeCommander and Background pairs are
      // dropped here. Doctor pairs (702.124m: a Time Lord Doctor and a creature with Doctor's companion) can
      // be cached from the listing ("A // B"); both halves are legendary creatures, so they are ranked.
      if (f?.legal && canBeCommander(f.card)) cmds.push(f);
    }
    if (cmds.length !== ids.length) continue;
    const [first, second] = cmds;
    // CR 702.124a: a pair needs a matching partner ability (the data step only writes such pairs, but the
    // file is untrusted input here).
    if (first && second && !validateCommanderPair(first.card, second.card).ok) continue;
    if (cfg.ownedCommandersOnly && !cmds.every((c) => owned.has(c.card.oid))) continue;
    const name = cmds.map((c) => c.card.name).join(" + ");
    const r = scoreCommander(ctx, cmds, oid, name, page);
    if (cfg.viableOnly && !r.breakdown.viability.viable) continue;
    ranked.push(r);
  }
  ranked.sort(compareRanked);
  const top = ranked.slice(0, cfg.limit);
  top.forEach((r, i) => {
    r.rank = i + 1;
  });
  return top;
}

/** The owned cards behind a commander's viability counts, for drill-down in the UI. Sorted oracle ids. */
export function listOwnedPlayables(
  commander: CompactCard,
  collection: readonly OwnedCard[],
  cards: CardPool,
  roles: RolesInput,
): { nonlands: string[]; lands: string[]; roles: Record<string, string[]> } {
  const facts = factsLookup(toCardMap(cards));
  const owned = ownedSet(collection);
  const mask = colourMask(commander.ci);
  const nonlands: string[] = [];
  const lands: string[] = [];
  for (const oid of owned) {
    const f = facts(oid);
    if (!f || oid === commander.oid || !f.legal || f.basic || (f.mask & ~mask) !== 0) continue;
    (f.land ? lands : nonlands).push(oid);
  }
  nonlands.sort(cmp);
  lands.sort(cmp);
  const playable = new Set([...nonlands, ...lands]);
  const byRole: Record<string, string[]> = {};
  for (const role of Object.keys(roles).sort(cmp)) {
    byRole[role] = (roles[role] ?? []).filter((oid) => playable.has(oid)).sort(cmp);
  }
  return { nonlands, lands, roles: byRole };
}
