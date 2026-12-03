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
 *   combos    = 1 − exp(−raw / comboSaturation), raw = Σ_combo w_c · m_c
 *               over Spellbook combos inside the colour identity that are relevant (the commander is a
 *               piece, or a piece is on its EDHREC list) and do not need a different commander;
 *               w_c = 2 if the commander is a piece, else 1;
 *               m_c = 1 (complete), 0.5 (1 missing), 0.25 (2 missing). The commander is always available.
 *   cost      = costScaleEur / (costScaleEur + buyEur)
 *               buyEur = EUR of missing list cards with inclusion ≥ highInclusion, plus the commander
 *               if not owned (unknown prices are counted, not summed)
 *   viability = 0.6 · min(1, P / minNonlandPlayables) + 0.4 · mean_r min(1, R_r / target_r)
 *               P = owned nonland cards legal in the identity (not the commander, not basics);
 *               R_r = owned cards tagged r (roleTargets) in the identity; without any known role tag
 *               viability = min(1, P / minNonlandPlayables). viable ⇔ P ≥ minNonlandPlayables.
 *
 * score = 100 · Σ_k ŵ_k · component_k with ŵ the weights normalised to sum to 1
 * (defaults: staples 0.35, synergy 0.25, combos 0.10, cost 0.15, viability 0.15).
 * Ties: higher staples, then lower EDHREC rank, then oracle id. Every list in the breakdown is sorted
 * with an oracle-id tie-break, so the result does not depend on input order.
 *
 * Cost: one pass over each commander's list (≤ 250 cards); playable and role counts come from
 * 32 colour-identity buckets built once; combos are pre-filtered once to those within reach.
 */
import type { CompactCard } from "../card.ts";
import { isBasicLand, isLand } from "../card-helpers.ts";
import { normaliseName } from "../collection/match.ts";
import { canBeCommander } from "../commander.ts";
import { colourMask } from "../search/values.ts";
import type {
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
  highInclusion: number;
  minNonlandPlayables: number;
  roleTargets: [string, number][];
  costScaleEur: number;
  maxMissingComboPieces: number;
  comboSaturation: number;
  ownedCommandersOnly: boolean;
  viableOnly: boolean;
  limit: number;
  maxListed: number;
}

const COMBO_MISSING_FACTOR = [1, 0.5, 0.25] as const;
const MASKS = 32;

function resolveConfig(opts: RankOptions): Config {
  const w = { ...DEFAULT_RANK_WEIGHTS, ...opts.weights };
  const sum = w.staples + w.synergy + w.combos + w.cost + w.viability;
  const weights: RankWeights =
    sum > 0
      ? {
          staples: w.staples / sum,
          synergy: w.synergy / sum,
          combos: w.combos / sum,
          cost: w.cost / sum,
          viability: w.viability / sum,
        }
      : { ...DEFAULT_RANK_WEIGHTS };
  return {
    weights,
    highInclusion: opts.highInclusion ?? 40,
    minNonlandPlayables: Math.max(1, opts.minNonlandPlayables ?? 60),
    roleTargets: Object.entries(opts.roleTargets ?? DEFAULT_RANK_ROLE_TARGETS)
      .filter(([, t]) => t > 0)
      .sort(([a], [b]) => cmp(a, b)),
    costScaleEur: Math.max(1e-9, opts.costScaleEur ?? 50),
    maxMissingComboPieces: Math.min(2, Math.max(0, Math.floor(opts.maxMissingComboPieces ?? 2))),
    comboSaturation: Math.max(1e-9, opts.comboSaturation ?? 3),
    ownedCommandersOnly: opts.ownedCommandersOnly ?? false,
    viableOnly: opts.viableOnly ?? false,
    limit: opts.limit ?? Number.POSITIVE_INFINITY,
    maxListed: Math.max(0, opts.maxListed ?? 20),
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

interface PlayableCounts {
  nonland: number[];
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
  for (const combo of combos) {
    const oids: string[] = [];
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
    const names = oids.map((o) => facts(o)?.card.name ?? o);
    out.push({ combo, oids, names, mask, needsCommander, missing });
  }
  return out;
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
  cmdOid: string,
  cmdMask: number,
  page: EdhrecCommanderInput,
): {
  staples: CommanderBreakdown["staples"];
  synergy: CommanderBreakdown["synergy"];
  missing: MissingCard[];
  listed: Set<string>;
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
  const listed = new Set<string>();
  for (const [oid, inclusion, synergy] of page.cards) {
    if (oid === cmdOid || listed.has(oid)) continue;
    const f = ctx.facts(oid);
    if (!f?.legal || f.basic || (f.mask & ~cmdMask) !== 0) continue;
    listed.add(oid);
    const w = Math.max(0, inclusion) / 100;
    const s = Math.max(0, synergy) * w;
    totalW += w;
    totalS += s;
    if (ctx.owned.has(oid)) {
      ownedW += w;
      ownedS += s;
      ownedCards.push({ oid, name: f.card.name, inclusion, synergy, w, s });
    } else if (inclusion >= ctx.cfg.highInclusion) {
      missing.push({ oid, name: f.card.name, inclusion, synergy, eur: ctx.price(oid) });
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
  cmdOid: string,
  cmdMask: number,
  listed: ReadonlySet<string>,
): CommanderBreakdown["combos"] {
  const complete: ComboMatch[] = [];
  const near: ComboMatch[] = [];
  let raw = 0;
  // Relevant combos touch the commander or a listed card: gather them from the piece index, in input order.
  const stamp = ++ctx.comboIndex.stamp;
  const candidates: number[] = [];
  for (const oid of [cmdOid, ...listed]) {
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
    if (p.needsCommander !== undefined && p.needsCommander !== cmdOid) continue;
    const usesCommander = p.oids.includes(cmdOid);
    const missingOids = usesCommander ? p.missing.filter((o) => o !== cmdOid) : p.missing;
    if (missingOids.length > ctx.cfg.maxMissingComboPieces) continue;
    const missing: ComboMissingPiece[] = missingOids.map((oid) => ({
      oid,
      name: ctx.facts(oid)?.card.name ?? oid,
      eur: ctx.price(oid),
    }));
    const missingEur = missing.some((m) => m.eur === null)
      ? null
      : missing.reduce((sum, m) => sum + (m.eur ?? 0), 0);
    const weight = (usesCommander ? 2 : 1) * (COMBO_MISSING_FACTOR[missing.length] ?? 0);
    raw += weight;
    const match: ComboMatch = {
      id: p.combo.id,
      pieces: p.names,
      produces: [...p.combo.produces],
      usesCommander,
      missing,
      missingEur,
      weight,
    };
    if (p.combo.popularity !== undefined) match.popularity = p.combo.popularity;
    (missing.length === 0 ? complete : near).push(match);
  }
  const byPopularity = (a: ComboMatch, b: ComboMatch): number =>
    (b.popularity ?? 0) - (a.popularity ?? 0) || cmp(a.id, b.id);
  complete.sort((a, b) => Number(b.usesCommander) - Number(a.usesCommander) || byPopularity(a, b));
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
    nearCount: near.length,
    complete: complete.slice(0, ctx.cfg.maxListed),
    near: near.slice(0, ctx.cfg.maxListed),
  };
}

function scoreViability(
  ctx: ScoreContext,
  cmd: CardFacts,
  cmdOwned: boolean,
  cmdMask: number,
): CommanderBreakdown["viability"] {
  const self = (counted: boolean): number => (cmdOwned && cmd.legal && !cmd.basic && counted ? 1 : 0);
  const nonlandPlayables = (ctx.playables.nonland[cmdMask] ?? 0) - self(!cmd.land);
  const landPlayables = (ctx.playables.land[cmdMask] ?? 0) - self(cmd.land);
  const roles: RoleCount[] = ctx.playables.roles.map((r) => ({
    role: r.role,
    owned: (r.counts[cmdMask] ?? 0) - self(r.tagged.has(cmd.card.oid)),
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

function scoreCommander(ctx: ScoreContext, cmd: CardFacts, page: EdhrecCommanderInput): RankedCommander {
  const { cfg } = ctx;
  const oid = cmd.card.oid;
  const owned = ctx.owned.has(oid);
  const list = scoreList(ctx, oid, cmd.mask, page);
  const combos = scoreCombos(ctx, oid, cmd.mask, list.listed);
  const viability = scoreViability(ctx, cmd, owned, cmd.mask);

  const cmdEur = ctx.price(oid);
  let missingStaplesEur = 0;
  let unpricedCount = 0;
  for (const m of list.missing) {
    if (m.eur === null) unpricedCount++;
    else missingStaplesEur += m.eur;
  }
  let buyEur = missingStaplesEur;
  if (!owned) {
    if (cmdEur === null) unpricedCount++;
    else buyEur += cmdEur;
  }
  const cost: CommanderBreakdown["cost"] = {
    score: cfg.costScaleEur / (cfg.costScaleEur + buyEur),
    buyEur,
    missingStaplesEur,
    missingCount: list.missing.length,
    unpricedCount,
    cards: list.missing.slice(0, cfg.maxListed),
  };

  const components: RankWeights = {
    staples: list.staples.score,
    synergy: list.synergy.score,
    combos: combos.score,
    cost: cost.score,
    viability: viability.score,
  };
  const w = cfg.weights;
  const score =
    100 *
    (w.staples * components.staples +
      w.synergy * components.synergy +
      w.combos * components.combos +
      w.cost * components.cost +
      w.viability * components.viability);

  const edhrec: RankedCommander["edhrec"] = { deckCount: page.deckCount, themes: [...page.themes] };
  if (page.n !== undefined) edhrec.popularityRank = page.n;
  return {
    rank: 0,
    oid,
    name: cmd.card.name,
    colourIdentity: cmd.card.ci,
    score,
    components,
    commander: { owned, eur: cmdEur },
    edhrec,
    breakdown: { staples: list.staples, synergy: list.synergy, combos, cost, viability },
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
    const cmd = facts(oid);
    if (!cmd?.legal || !canBeCommander(cmd.card)) continue;
    if (cfg.ownedCommandersOnly && !owned.has(oid)) continue;
    const r = scoreCommander(ctx, cmd, page);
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
