/**
 * Paying costs (CR 601.2f–h, 118.3): can a cost be paid from the pool and the untapped mana sources, and which
 * sources should be tapped (autoPay).
 *
 * The solver works on single mana. Every demand (one per symbol, generic counted one by one) must be matched
 * to one mana a chosen source can make: a bipartite matching (augmenting paths), so feasibility is exact for a
 * fixed choice of abilities. Sources whose abilities each make one mana and cost no mana (lands, Talismans,
 * Treasure) are merged into one mana of the union of their types (exact: only one of them can be activated).
 * The rest (Gilded Lotus, Crystal Vein, filter lands, Signets) are enumerated. Abilities with a mana cost
 * (Signets, filter lands) add their cost as demands that may only be paid by mana made earlier in the
 * activation order, so the plan can always be carried out (no Signet pays for itself through another).
 *
 * autoPay then drops sources from a payable set, most valuable first (sacrifice, pain, flexible colours,
 * colours no untapped source would still make), while the rest still pays, and keeps the cheapest result.
 * So a Forest pays generic before a Command Tower, a Talisman's {C} is used before its painful colours, and a
 * Treasure is sacrificed only when nothing else pays.
 */
import { MANA } from "../../sim/types.ts";
import { resolveX } from "./cost.ts";
import {
  ANY_TYPE,
  COLOURS_MASK,
  coloursMask,
  firstType,
  GENERIC_ONLY,
  maskTypes,
  maskWords,
  PAYS_GENERIC,
  popcount,
} from "./symbols.ts";
import type {
  AdditionalCost,
  Cost,
  ManaAbility,
  ManaActivation,
  ManaMask,
  ManaPoolState,
  ManaRestriction,
  ManaSourceState,
  ManaType,
  ManaUnit,
  PaymentPlan,
  PaymentPurpose,
  PaymentResult,
  PayOptions,
  PayReason,
  SpentMana,
} from "./types.ts";

/** Two-brid and Phyrexian symbols beyond this many are not enumerated (two generic, 2 life). */
const CHOICE_BITS = 10;
/** Most ability combinations of multi-mana sources tried. */
const MAX_CONFIGS = 4096;
/** Most payable combinations autoPay minimises and scores (the rest are only checked by canPayCost). */
const MAX_PLANNED = 24;

// ---------------------------------------------------------------------------------------------------------
// Restrictions (CR 106.6)

/** Built-in reading of restriction codes; "other" never passes without a hook. */
export function restrictionAllows(r: ManaRestriction, purpose: PaymentPurpose | undefined): boolean {
  if (!purpose) return false;
  const spell = purpose.kind === "spell";
  switch (r.code) {
    case "commander":
      return spell && purpose.commander === true;
    case "artifact":
      return !spell || (purpose.types ?? []).includes("Artifact");
    case "creature":
      return spell && (purpose.types ?? []).includes("Creature");
    case "multicoloured":
      return spell && (purpose.colours ?? "").length >= 2;
    case "legendary":
      return spell && purpose.legendary === true;
    default:
      return false;
  }
}

function allows(r: ManaRestriction | undefined, opts: PayOptions, purpose = opts.purpose): boolean {
  if (!r) return true;
  return opts.canSpend ? opts.canSpend(r, purpose) : restrictionAllows(r, purpose);
}

const ABILITY: PaymentPurpose = { kind: "ability" };

/** Where mana with this restriction may go: the cost being paid, and mana abilities' own costs. */
function spendFlags(
  r: ManaRestriction | undefined,
  opts: PayOptions,
): { payCost: boolean; payAbility: boolean } {
  return { payCost: allows(r, opts), payAbility: allows(r, opts, ABILITY) };
}

// ---------------------------------------------------------------------------------------------------------
// Suppliers: the pool's mana, each usable source, and keyword helpers.

interface Demand {
  readonly mask: number;
  readonly snow: boolean;
}

interface Mode {
  /** Index into the source's abilities; −1 for pool mana and helpers. */
  readonly ability: number;
  readonly units: readonly ManaMask[];
  /** Mana demands of the ability's own cost (filters, Signets). */
  readonly cost: readonly ManaMask[] | null;
  readonly life: number;
  readonly damage: number;
  readonly sacrifice: boolean;
  readonly restriction?: ManaRestriction;
  /** Its mana may pay the cost being paid (CR 106.6 restrictions against `purpose`). */
  readonly payCost: boolean;
  /** Its mana may pay a mana ability's own cost (a Signet's {1}). */
  readonly payAbility: boolean;
}

interface Supplier {
  readonly kind: "pool" | "source" | "convoke" | "improvise" | "delve";
  readonly id: string;
  readonly poolIndex: number;
  readonly modes: readonly Mode[];
  /** Simple supplier: its modes merged into one mana of their union (feasibility only). */
  readonly merged: Mode | null;
  readonly snow: boolean;
  /** Union of the colours it can make. */
  readonly colours: ManaMask;
  readonly index: number;
  readonly source?: ManaSourceState;
}

const UNUSED = -2;
const MERGED = -1;

/** Mana types one ability can make in this context, as one or more modes. */
function abilityModes(
  a: ManaAbility,
  index: number,
  src: ManaSourceState,
  opts: PayOptions,
  wanted: ManaMask,
): Mode[] {
  const base = {
    ability: index,
    cost: a.manaCost ? costMasks(a) : null,
    life: a.life ?? 0,
    damage: (a.damage ?? 0) + (a.tap ? (src.damageWhenTapped ?? 0) : 0),
    sacrifice: a.sacrificeSelf === true,
    ...(a.restriction ? { restriction: a.restriction } : {}),
    ...spendFlags(a.restriction, opts),
  };
  if (!base.payCost && !base.payAbility) return [];
  const p = a.produces;
  const fixed = (units: readonly ManaMask[]): Mode[] =>
    units.length > 0 && units.every((u) => u !== 0) ? [{ ...base, units }] : [];
  switch (p.kind) {
    case "fixed":
      return fixed(p.units);
    case "options":
      return p.options.flatMap(fixed);
    case "oneType": {
      const relevant = p.mask & wanted;
      const colours = relevant !== 0 ? relevant : p.mask & -p.mask;
      return maskTypes(colours).map((t) => ({ ...base, units: Array<ManaMask>(p.amount).fill(MANA[t]) }));
    }
    case "identity": {
      // CR 903.4f: without a commander (null), or unknown (undefined), the ability makes no mana.
      if (opts.commanderIdentity === null || opts.commanderIdentity === undefined) return [];
      return fixed(Array<ManaMask>(p.amount).fill(coloursMask(opts.commanderIdentity)));
    }
    case "landTypes": {
      const m = p.whose === "you" ? opts.ownLandTypes : opts.opponentLandTypes;
      if (m === undefined) return [];
      return fixed([p.coloursOnly ? m & COLOURS_MASK : m & ANY_TYPE]);
    }
    case "chosenColour": {
      const m = (src.chosenColour ? MANA[src.chosenColour] : 0) | (p.plus ?? 0);
      return m ? fixed(Array<ManaMask>(p.amount).fill(m)) : [];
    }
  }
}

/** One demand mask per mana in an ability's own cost (generic as PAYS_GENERIC). */
function costMasks(a: ManaAbility): ManaMask[] {
  const c = a.manaCost;
  if (!c) return [];
  return [
    ...c.pips,
    ...Array<ManaMask>(c.colourless).fill(MANA.C),
    ...Array<ManaMask>(c.generic).fill(PAYS_GENERIC),
  ];
}

/** Can the ability be activated now, by itself (no choices left to the player)? */
function usable(a: ManaAbility, src: ManaSourceState, opts: PayOptions): boolean {
  if (a.zone !== "battlefield" || a.otherCosts) return false;
  if ((a.tap || a.untap) && src.sick) return false; // CR 302.6
  if (a.tap && src.tapped) return false; // CR 107.5
  if (a.untap && !src.tapped) return false; // CR 107.6
  if (a.sacrificeSelf && opts.allowSacrifice === false) return false;
  if (a.condition && !(opts.conditionHolds?.(src.id, a.condition) ?? false)) return false;
  return !(a.removeCounters && (src.counters?.[a.removeCounters.counter] ?? 0) < a.removeCounters.count);
}

function unionOf(modes: readonly Mode[]): ManaMask {
  let m = 0;
  for (const mode of modes) for (const u of mode.units) m |= u;
  return m;
}

/** A source whose modes each make one unrestricted mana, cost no mana and no life: mergeable. */
function isSimple(modes: readonly Mode[]): boolean {
  return modes.every((m) => m.units.length === 1 && m.cost === null && m.life === 0 && !m.restriction);
}

function buildSuppliers(sources: readonly ManaSourceState[], opts: PayOptions, wanted: ManaMask): Supplier[] {
  const out: Supplier[] = [];
  const push = (s: Omit<Supplier, "index">): void => {
    out.push({ ...s, index: out.length });
  };
  const pool = opts.pool?.units ?? [];
  pool.forEach((u, i) => {
    const flags = spendFlags(u.restriction, opts);
    if (!flags.payCost && !flags.payAbility) return;
    const mode: Mode = {
      ability: -1,
      units: [MANA[u.type]],
      cost: null,
      life: 0,
      damage: 0,
      sacrifice: false,
      ...flags,
    };
    push({
      kind: "pool",
      id: "pool",
      poolIndex: i,
      modes: [mode],
      merged: mode,
      snow: u.snow === true,
      colours: MANA[u.type] & COLOURS_MASK,
    });
  });
  const exclude = new Set(opts.exclude ?? []);
  for (const src of sources) {
    if (exclude.has(src.id)) continue;
    const modes: Mode[] = [];
    src.abilities.forEach((a, i) => {
      if (usable(a, src, opts)) modes.push(...abilityModes(a, i, src, opts, wanted));
    });
    if (modes.length === 0) continue;
    const simple = isSimple(modes);
    const union = unionOf(modes);
    const merged: Mode | null = simple
      ? {
          ability: modes[0]?.ability ?? 0,
          units: [union],
          cost: null,
          life: 0,
          damage: Math.min(...modes.map((m) => m.damage)),
          sacrifice: modes.every((m) => m.sacrifice),
          payCost: true,
          payAbility: true,
        }
      : null;
    push({
      kind: "source",
      id: src.id,
      poolIndex: -1,
      modes,
      merged,
      snow: src.snow === true,
      colours: union & COLOURS_MASK,
      source: src,
    });
  }
  const helper = (kind: Supplier["kind"], id: string, mask: ManaMask): void => {
    const mode: Mode = {
      ability: -1,
      units: [mask],
      cost: null,
      life: 0,
      damage: 0,
      sacrifice: false,
      payCost: true,
      payAbility: false, // keyword helpers pay the spell only
    };
    push({ kind, id, poolIndex: -1, modes: [mode], merged: mode, snow: false, colours: 0 });
  };
  for (const c of opts.convoke ?? []) helper("convoke", c.id, coloursMask(c.colours) | GENERIC_ONLY); // CR 702.51a
  for (const a of opts.improvise ?? []) helper("improvise", a.id, GENERIC_ONLY); // CR 702.126a
  for (let i = 0; i < (opts.delve ?? 0); i++) helper("delve", `delve:${i}`, GENERIC_ONLY); // CR 702.66a
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Demand for one announced choice of two-brid and Phyrexian payments (CR 601.2b).

interface Choice {
  readonly demands: readonly Demand[];
  /** Life the choice pays (2 per Phyrexian symbol paid with life) plus life in the cost's actions. */
  readonly life: number;
  readonly phyrexian: readonly ("mana" | "life")[];
  readonly twoBrid: readonly ("colour" | "generic")[];
}

function choices(cost: Cost, opts: PayOptions): Choice[] {
  const req = resolveX(cost);
  const t = req.twoBrid.length;
  const p = req.phyrexian.length;
  const tb = Math.min(t, CHOICE_BITS);
  const pb = Math.min(p, CHOICE_BITS - tb);
  const actionLife = cost.additional.reduce((s, a) => s + (a.kind === "payLife" ? a.amount : 0), 0);
  const list: Choice[] = [];
  for (let bits = 0; bits < 1 << (tb + pb); bits++) {
    const demands: Demand[] = [];
    for (const m of req.pips) demands.push({ mask: m, snow: false });
    for (let i = 0; i < req.colourless; i++) demands.push({ mask: MANA.C, snow: false });
    let generic = req.generic;
    const twoBrid: ("colour" | "generic")[] = [];
    req.twoBrid.forEach((m, j) => {
      if (j < tb && bits & (1 << j)) {
        demands.push({ mask: m, snow: false });
        twoBrid.push("colour");
      } else {
        generic += 2;
        twoBrid.push("generic");
      }
    });
    let life = actionLife;
    const phyrexian: ("mana" | "life")[] = [];
    req.phyrexian.forEach((m, j) => {
      if (j < pb && bits & (1 << (tb + j))) {
        demands.push({ mask: m, snow: false });
        phyrexian.push("mana");
      } else {
        life += 2; // CR 107.4f
        phyrexian.push("life");
      }
    });
    for (let i = 0; i < req.snow; i++) demands.push({ mask: ANY_TYPE, snow: true });
    for (let i = 0; i < generic; i++) demands.push({ mask: PAYS_GENERIC, snow: false });
    list.push({ demands, life, phyrexian, twoBrid });
  }
  const lifeFirst = opts.phyrexian === "prefer-life";
  const manaPaid = (c: Choice): number => c.phyrexian.filter((x) => x === "mana").length;
  const colourPaid = (c: Choice): number => c.twoBrid.filter((x) => x === "colour").length;
  // Preferred first: Phyrexian paid with mana (or life), then two-brid paid with colour (fewer mana).
  return list.sort(
    (a, b) =>
      (lifeFirst ? manaPaid(a) - manaPaid(b) : manaPaid(b) - manaPaid(a)) || colourPaid(b) - colourPaid(a),
  );
}

// ---------------------------------------------------------------------------------------------------------
// Matching

interface Supply {
  readonly mask: number;
  readonly snow: boolean;
  readonly supplier: number;
  /** Mana-cost ability (its mana only exists once its cost is paid). */
  readonly costly: boolean;
  readonly payCost: boolean;
  readonly payAbility: boolean;
  /** Lower is spent first. */
  readonly rank: number;
}

interface Match {
  readonly demands: readonly Demand[];
  /** For each demand, the supplier whose cost it belongs to (−1: the cost itself). */
  readonly demandOwner: readonly number[];
  readonly supplies: readonly Supply[];
  /** Supply index paying each demand. */
  readonly assign: Int32Array;
  /** Mana-cost suppliers in an order they can be activated in. */
  readonly costOrder: readonly number[];
}

function modeOf(s: Supplier, choice: number): Mode | null {
  if (choice === UNUSED) return null;
  if (choice === MERGED) return s.merged;
  return s.modes[choice] ?? null;
}

function supplierRank(s: Supplier, mode: Mode): number {
  if (s.kind === "pool") return -1000; // floating mana first: it would be lost (CR 500.5)
  return modeCost(s, mode);
}

/** What using a source costs the player (lower is better). */
function modeCost(s: Supplier, mode: Mode): number {
  if (s.kind === "pool") return 0;
  if (s.kind === "convoke") return 2000;
  if (s.kind === "improvise") return 1500;
  if (s.kind === "delve") return 500;
  return (
    25 +
    (mode.sacrifice ? 10000 : 0) +
    1000 * (mode.life + mode.damage) +
    (mode.cost ? 50 : 0) +
    10 * popcount(s.colours)
  );
}

/** Matchings one canPayCost / autoPay call may try before giving up (bounds the worst case). */
const MATCH_BUDGET = 3000;
let budget = MATCH_BUDGET;
let exhausted = false;

function resetBudget(n: number): void {
  budget = n;
  exhausted = false;
}

/** Largest number of mana-cost abilities whose activation orders are searched exhaustively (5! = 120). */
const MAX_PERMUTED = 5;

/**
 * Tries to pay every demand of `base` and of the chosen abilities' own costs (CR 601.2g: mana abilities are
 * activated before costs are paid, each paying its own cost first). Returns the matching or null.
 *
 * First a relaxed matching (an ability's cost may take any other ability's mana); if it pays and the "pays
 * for" graph has no cycle, the topological order is the activation order. If there is a cycle (two Signets
 * paying for each other), activation orders are searched: each ability's cost then takes only mana made
 * before it.
 */
function tryMatch(
  suppliers: readonly Supplier[],
  config: Int32Array,
  base: readonly Demand[],
  life: number,
  lifeLimit: number,
): Match | null {
  const demands: Demand[] = [...base];
  const demandOwner: number[] = base.map(() => -1);
  const supplies: Supply[] = [];
  const costly: number[] = [];
  let lifeUsed = life;
  for (const s of suppliers) {
    const mode = modeOf(s, config[s.index] ?? UNUSED);
    if (!mode) continue;
    lifeUsed += mode.life;
    const rank = supplierRank(s, mode);
    for (const u of mode.units)
      supplies.push({
        mask: u,
        snow: s.snow,
        supplier: s.index,
        costly: mode.cost !== null,
        payCost: mode.payCost,
        payAbility: mode.payAbility,
        rank,
      });
    if (mode.cost) {
      costly.push(s.index);
      for (const m of mode.cost) {
        demands.push({ mask: m, snow: false });
        demandOwner.push(s.index);
      }
    }
  }
  if (lifeUsed > lifeLimit) return null; // CR 119.4
  if (supplies.length < demands.length) return null;
  if (--budget < 0) {
    exhausted = true;
    return null;
  }
  const relaxed = matchWith(demands, demandOwner, supplies, null);
  if (!relaxed) return null;
  if (costly.length === 0) return { demands, demandOwner, supplies, assign: relaxed, costOrder: [] };
  const topo = topoOrder(costly, demandOwner, supplies, relaxed);
  if (topo) return { demands, demandOwner, supplies, assign: relaxed, costOrder: topo };
  for (const perm of permutations(costly)) {
    const rankOf = new Map(perm.map((s, i) => [s, i]));
    const assign = matchWith(demands, demandOwner, supplies, rankOf);
    if (assign) return { demands, demandOwner, supplies, assign, costOrder: perm };
  }
  return null;
}

/**
 * Augmenting-path matching of demands to supplies. With `rankOf`, an ability's cost takes only mana from
 * pool, free sources, or mana-cost abilities ranked before it; without it, from anything but itself.
 */
function matchWith(
  demands: readonly Demand[],
  demandOwner: readonly number[],
  supplies: readonly Supply[],
  rankOf: ReadonlyMap<number, number> | null,
): Int32Array | null {
  // Spend preferred mana first: pool, then cheap single-type sources.
  const supplyOrder = supplies
    .map((_, i) => i)
    .sort(
      (a, b) =>
        (supplies[a]?.rank ?? 0) - (supplies[b]?.rank ?? 0) ||
        popcount(supplies[a]?.mask ?? 0) - popcount(supplies[b]?.mask ?? 0) ||
        a - b,
    );
  // Most constrained demands first: snow, then the fewest types, generic last.
  const demandOrder = demands
    .map((_, i) => i)
    .sort((a, b) => demandKey(demands[a]) - demandKey(demands[b]) || a - b);
  const owner = new Int32Array(supplies.length).fill(-1);
  const assign = new Int32Array(demands.length).fill(-1);
  const seen = new Int32Array(supplies.length);
  let stamp = 0;
  const edge = (d: number, s: Supply): boolean => {
    const dem = demands[d] as Demand;
    if ((s.mask & dem.mask) === 0 || (dem.snow && !s.snow)) return false;
    const payer = demandOwner[d] ?? -1;
    if (payer < 0) return s.payCost;
    if (!s.payAbility || s.supplier === payer) return false;
    if (!rankOf || !s.costly) return true;
    return (rankOf.get(s.supplier) ?? 0) < (rankOf.get(payer) ?? 0);
  };
  const augment = (d: number): boolean => {
    for (const si of supplyOrder) {
      if (seen[si] === stamp) continue;
      const sup = supplies[si] as Supply;
      if (!edge(d, sup)) continue;
      seen[si] = stamp;
      const prev = owner[si] ?? -1;
      if (prev < 0 || augment(prev)) {
        owner[si] = d;
        assign[d] = si;
        return true;
      }
    }
    return false;
  };
  for (const d of demandOrder) {
    stamp++;
    if (!augment(d)) return null;
  }
  return assign;
}

/** Topological order of the mana-cost abilities by "pays for" edges, or null on a cycle. */
function topoOrder(
  costly: readonly number[],
  demandOwner: readonly number[],
  supplies: readonly Supply[],
  assign: Int32Array,
): number[] | null {
  const before = new Map<number, Set<number>>(costly.map((c) => [c, new Set<number>()]));
  demandOwner.forEach((payer, d) => {
    if (payer < 0) return;
    const s = supplies[assign[d] ?? -1];
    if (s?.costly) before.get(payer)?.add(s.supplier);
  });
  const out: number[] = [];
  const done = new Set<number>();
  while (out.length < costly.length) {
    const next = costly.find((c) => !done.has(c) && [...(before.get(c) ?? [])].every((b) => done.has(b)));
    if (next === undefined) return null;
    done.add(next);
    out.push(next);
  }
  return out;
}

/** Orders to try for the mana-cost abilities: all of them up to MAX_PERMUTED, else index and reverse order. */
function permutations(items: readonly number[]): number[][] {
  if (items.length > MAX_PERMUTED) return [[...items], [...items].reverse()];
  if (items.length <= 1) return [[...items]];
  const out: number[][] = [];
  items.forEach((x, i) => {
    for (const rest of permutations([...items.slice(0, i), ...items.slice(i + 1)])) out.push([x, ...rest]);
  });
  return out;
}

function demandKey(d: Demand | undefined): number {
  if (!d) return 0;
  if (d.snow) return 0;
  if (d.mask === PAYS_GENERIC) return 100;
  return popcount(d.mask);
}

// ---------------------------------------------------------------------------------------------------------
// Configurations: which ability each non-simple source uses.

/**
 * Choice lists per supplier: simple ones are merged; others list their modes, and "unused" unless some mode
 * costs nothing (more mana never hurts, so such a mode is always at least as good as not activating).
 */
function choiceLists(suppliers: readonly Supplier[]): number[][] {
  return suppliers.map((s) => {
    if (s.merged) return [MERGED];
    const list = s.modes.map((_, i) => i);
    if (!s.modes.some((m) => m.cost === null && m.life === 0)) list.push(UNUSED);
    return list;
  });
}

/** Calls `visit` with each configuration until it returns true; at most MAX_CONFIGS. */
function eachConfig(suppliers: readonly Supplier[], visit: (config: Int32Array) => boolean): void {
  const lists = choiceLists(suppliers);
  const config = new Int32Array(suppliers.length);
  const pos = new Int32Array(suppliers.length);
  lists.forEach((l, i) => {
    config[i] = l[0] ?? UNUSED;
  });
  const varying = lists.map((l, i) => (l.length > 1 ? i : -1)).filter((i) => i >= 0);
  for (let n = 0; n < MAX_CONFIGS; n++) {
    if (visit(config)) return;
    // Odometer over the varying suppliers.
    let k = 0;
    for (; k < varying.length; k++) {
      const i = varying[k] as number;
      const list = lists[i] as number[];
      pos[i] = ((pos[i] ?? 0) + 1) % list.length;
      config[i] = list[pos[i] ?? 0] ?? UNUSED;
      if (pos[i] !== 0) break;
    }
    if (k === varying.length) return;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Public API

function lifeLimit(opts: PayOptions): number {
  return opts.life ?? Number.POSITIVE_INFINITY;
}

/**
 * Colours worth making with "any one colour" abilities (Gilded Lotus): the cost's coloured symbols and the
 * coloured symbols in the costs of mana abilities (a filter land's {R/G}).
 */
function wantedColours(cost: Cost, sources: readonly ManaSourceState[]): ManaMask {
  const req = cost.mana;
  let m = 0;
  for (const x of req.pips) m |= x;
  for (const x of req.twoBrid) m |= x;
  for (const x of req.phyrexian) m |= x;
  for (const s of sources) for (const a of s.abilities) for (const x of a.manaCost?.pips ?? []) m |= x;
  return m & COLOURS_MASK;
}

/** Most mana each supplier could give towards the cost (any of its modes' types): an upper bound. */
function optimisticSupply(suppliers: readonly Supplier[]): { mask: number; snow: boolean }[] {
  const supply: { mask: number; snow: boolean }[] = [];
  for (const s of suppliers) {
    const modes = s.modes.filter((m) => m.payCost);
    if (modes.length === 0) continue;
    const n = Math.max(...modes.map((m) => m.units.length));
    const mask = unionOf(modes);
    for (let i = 0; i < n; i++) supply.push({ mask, snow: s.snow });
  }
  return supply;
}

/** Choices worth searching: life allows them and no colour, snow or amount bound rules them out. */
function viable(c: Choice, limit: number, supply: readonly { mask: number; snow: boolean }[]): boolean {
  return c.life <= limit && manaReasons(c.demands, supply).length === 0;
}

/** Reasons the cost's actions can't be done, before any mana (CR 118.3, 118.6). */
function actionReasons(cost: Cost, opts: PayOptions): PayReason[] {
  const out: PayReason[] = [];
  if (cost.unpayable)
    out.push({
      code: "unpayable",
      need: 0,
      have: 0,
      message: "It has no mana cost, so it can't be paid (CR 118.6).",
    });
  const discard = cost.additional.reduce(
    (s, a) => s + (a.kind === "discard" && a.what !== "hand" ? a.count : 0),
    0,
  );
  if (opts.handSize !== undefined && discard > opts.handSize)
    out.push({
      code: "hand",
      need: discard,
      have: opts.handSize,
      message: `Needs ${discard} cards to discard, you have ${opts.handSize}.`,
    });
  return out;
}

/**
 * Can the cost be paid now from the pool and the sources (CR 601.2g–h)? Exact for the abilities it can use;
 * see the module note for what is left to the player.
 */
export function canPayCost(
  cost: Cost,
  pool: ManaPoolState,
  sources: readonly ManaSourceState[],
  options: Omit<PayOptions, "pool"> = {},
): boolean {
  const opts: PayOptions = { ...options, pool };
  if (actionReasons(cost, opts).length > 0) return false;
  const suppliers = buildSuppliers(sources, opts, wantedColours(cost, sources));
  const limit = lifeLimit(opts);
  const supply = optimisticSupply(suppliers);
  resetBudget(MATCH_BUDGET);
  for (const c of choices(cost, opts)) {
    if (!viable(c, limit, supply)) continue;
    let ok = false;
    eachConfig(suppliers, (config) => {
      ok = tryMatch(suppliers, config, c.demands, c.life, limit) !== null;
      return ok || exhausted;
    });
    if (ok) return true;
    if (exhausted) return false;
  }
  return false;
}

/** Plan quality (lower is better): what is used, mana wasted, and colours left untapped. */
function score(suppliers: readonly Supplier[], config: Int32Array, match: Match, opts: PayOptions): number {
  let s = 0;
  let made = 0;
  let paidBySources = 0;
  let leftColours = 0;
  const keep = opts.keepTypes ?? 0;
  for (const sup of suppliers) {
    const mode = modeOf(sup, config[sup.index] ?? UNUSED);
    if (!mode) {
      if (sup.kind === "source") leftColours |= sup.colours;
      continue;
    }
    if (sup.kind === "pool") continue;
    s += modeCost(sup, mode) + 200 * popcount(unionOf(sup.modes) & keep);
    if (sup.kind === "source") made += mode.units.length;
  }
  for (let d = 0; d < match.demands.length; d++) {
    const sup = match.supplies[match.assign[d] ?? -1];
    if (sup && suppliers[sup.supplier]?.kind === "source") paidBySources++;
  }
  return s + 30 * (made - paidBySources) - 5 * popcount(leftColours);
}

/** Drops sources, most valuable first, while the rest still pays. `multiFirst` drops multi-mana sources earlier. */
function minimise(
  suppliers: readonly Supplier[],
  start: Int32Array,
  c: Choice,
  limit: number,
  opts: PayOptions,
  multiFirst: boolean,
): { config: Int32Array; match: Match } | null {
  const config = start.slice();
  let match = tryMatch(suppliers, config, c.demands, c.life, limit);
  if (!match) return null;
  const tried = new Uint8Array(suppliers.length);
  const keep = opts.keepTypes ?? 0;
  for (;;) {
    // Colours only one untapped source still makes: keep that source if possible.
    const untapped = new Int32Array(6);
    for (const s of suppliers) {
      if (s.kind !== "source" || (config[s.index] ?? UNUSED) !== UNUSED) continue;
      for (let b = 0; b < 6; b++) if (unionOf(s.modes) & (1 << b)) untapped[b] = (untapped[b] ?? 0) + 1;
    }
    let best = -1;
    let bestValue = Number.NEGATIVE_INFINITY;
    for (const s of suppliers) {
      const choice = config[s.index] ?? UNUSED;
      if (s.kind === "pool" || choice === UNUSED || tried[s.index]) continue;
      const mode = modeOf(s, choice) as Mode;
      const union = unionOf(s.modes);
      let value = modeCost(s, mode) + 200 * popcount(union & keep);
      for (let b = 0; b < 5; b++) if (union & (1 << b) && (untapped[b] ?? 0) === 0) value += 40;
      value += (multiFirst ? 15 : -15) * (mode.units.length - 1);
      if (value > bestValue) {
        best = s.index;
        bestValue = value;
      }
    }
    if (best < 0) return { config, match };
    const saved = config[best] ?? UNUSED;
    config[best] = UNUSED;
    const m = tryMatch(suppliers, config, c.demands, c.life, limit);
    if (m) match = m;
    else {
      config[best] = saved;
      tried[best] = 1;
    }
  }
}

/** The type a mana from `sup` takes to pay a demand of `mask` (cheapest mode for merged sources). */
function pickType(
  sup: Supplier,
  unitMask: ManaMask,
  demandMask: ManaMask,
  keep: ManaMask,
): ManaType | undefined {
  const can = unitMask & demandMask & ANY_TYPE;
  if (can === 0) return undefined;
  const types = maskTypes(can);
  const generic = demandMask === PAYS_GENERIC;
  let best: ManaType | undefined;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const t of types) {
    const modeCostFor = Math.min(
      ...sup.modes
        .filter((m) => m.units.some((u) => u & MANA[t]))
        .map((m) => m.damage * 1000 + m.life * 1000),
    );
    // For generic: no pain first, then {C}, then colours you don't want to keep.
    const pref = generic ? (t === "C" ? 0 : 1) + (MANA[t] & keep ? 2 : 0) : 0;
    const c = modeCostFor * 10 + pref;
    if (c < bestCost) {
      best = t;
      bestCost = c;
    }
  }
  return best;
}

/** The mode of a merged source that makes `t` most cheaply. */
function modeFor(sup: Supplier, t: ManaType): Mode {
  const cands = sup.modes.filter((m) => m.units.some((u) => u & MANA[t]));
  cands.sort(
    (a, b) => a.damage + a.life + (a.sacrifice ? 100 : 0) - (b.damage + b.life + (b.sacrifice ? 100 : 0)),
  );
  return (cands[0] ?? sup.modes[0]) as Mode;
}

function buildPlan(
  suppliers: readonly Supplier[],
  config: Int32Array,
  match: Match,
  c: Choice,
  cost: Cost,
  opts: PayOptions,
): PaymentPlan {
  const keep = opts.keepTypes ?? 0;
  // Type of each matched supply unit.
  const unitType = new Map<number, ManaType | undefined>();
  match.demands.forEach((d, i) => {
    const si = match.assign[i] ?? -1;
    const sup = match.supplies[si] as Supply;
    unitType.set(si, pickType(suppliers[sup.supplier] as Supplier, sup.mask, d.mask, keep));
  });
  const spentOf = (si: number): SpentMana | null => {
    const sup = match.supplies[si] as Supply;
    const s = suppliers[sup.supplier] as Supplier;
    const t = unitType.get(si);
    if (!t || (s.kind !== "pool" && s.kind !== "source")) return null;
    return s.kind === "pool" ? { type: t, from: "pool", poolIndex: s.poolIndex } : { type: t, from: s.id };
  };
  const spent: SpentMana[] = [];
  const convoked: { id: string; type?: ManaType }[] = [];
  const improvised: string[] = [];
  let delved = 0;
  const paidFor = new Map<number, SpentMana[]>();
  match.demands.forEach((_, i) => {
    const si = match.assign[i] ?? -1;
    const sup = match.supplies[si] as Supply;
    const s = suppliers[sup.supplier] as Supplier;
    const owner = match.demandOwner[i] ?? -1;
    if (s.kind === "convoke") {
      const t = unitType.get(si);
      convoked.push(t ? { id: s.id, type: t } : { id: s.id });
      return;
    }
    if (s.kind === "improvise") {
      improvised.push(s.id);
      return;
    }
    if (s.kind === "delve") {
      delved++;
      return;
    }
    const sm = spentOf(si);
    if (!sm) return;
    if (owner < 0) spent.push(sm);
    else paidFor.set(owner, [...(paidFor.get(owner) ?? []), sm]);
  });

  const activations: ManaActivation[] = [];
  const leftover: ManaUnit[] = [];
  let life = c.life;
  let damage = 0;
  const sacrificed: string[] = [];
  const usedPool = new Set<number>();
  const supplyIndexBySupplier = new Map<number, number[]>();
  match.supplies.forEach((s, i) => {
    supplyIndexBySupplier.set(s.supplier, [...(supplyIndexBySupplier.get(s.supplier) ?? []), i]);
  });
  // Free abilities first (source order), then mana-cost abilities in an order their costs can be paid in.
  const used = suppliers.filter((s) => s.kind === "source" && (config[s.index] ?? UNUSED) !== UNUSED);
  const ordered = [
    ...used.filter((s) => !modeOf(s, config[s.index] ?? UNUSED)?.cost),
    ...match.costOrder.map((i) => suppliers[i] as Supplier),
  ];
  for (const s of ordered) {
    const choice = config[s.index] ?? UNUSED;
    const units = supplyIndexBySupplier.get(s.index) ?? [];
    let mode = modeOf(s, choice) as Mode;
    const produced: ManaType[] = [];
    if (choice === MERGED) {
      const t = unitType.get(units[0] ?? -1) ?? firstType((s.merged?.units[0] ?? 0) & ANY_TYPE) ?? "C";
      mode = modeFor(s, t);
      produced.push(t);
    } else {
      for (const si of units) {
        const t = unitType.get(si) ?? preferType((match.supplies[si]?.mask ?? 0) & ANY_TYPE, keep);
        if (t) produced.push(t);
      }
    }
    // Mana made but not spent stays in the pool (CR 106.4).
    units.forEach((si, k) => {
      if (unitType.get(si) !== undefined) return;
      const t = produced[k];
      if (!t) return;
      leftover.push({
        type: t,
        source: s.id,
        ...(s.snow ? { snow: true } : {}),
        ...(mode.restriction ? { restriction: mode.restriction } : {}),
      });
    });
    const ability = s.source?.abilities[mode.ability];
    life += mode.life;
    damage += mode.damage;
    if (mode.sacrifice) sacrificed.push(s.id);
    const paid = paidFor.get(s.index);
    activations.push({
      source: s.id,
      ability: mode.ability,
      produced,
      ...(paid ? { paidWith: paid } : {}),
      ...(mode.life ? { life: mode.life } : {}),
      ...(mode.damage ? { damage: mode.damage } : {}),
      ...(mode.sacrifice ? { sacrifice: true } : {}),
      ...(ability?.removeCounters ? { removeCounters: ability.removeCounters } : {}),
    });
  }
  for (const sm of [...spent, ...[...paidFor.values()].flat()])
    if (sm.poolIndex !== undefined) usedPool.add(sm.poolIndex);
  const poolUnits = opts.pool?.units ?? [];
  const pool: ManaPoolState = { units: [...poolUnits.filter((_, i) => !usedPool.has(i)), ...leftover] };
  const choicesLeft: AdditionalCost[] = cost.additional.filter((a) => a.kind !== "payLife");
  return {
    activations,
    spent,
    phyrexian: c.phyrexian,
    twoBrid: c.twoBrid,
    convoked,
    improvised,
    delved,
    life,
    damage,
    sacrificed,
    choices: choicesLeft,
    pool,
  };
}

function preferType(mask: ManaMask, keep: ManaMask): ManaType | undefined {
  return firstType(mask & keep) ?? firstType(mask);
}

/**
 * Chooses which mana abilities to activate and what to spend (CR 601.2g–h), or explains why the cost can't be
 * paid with the shortest list of reasons.
 */
export function autoPay(
  cost: Cost,
  sources: readonly ManaSourceState[],
  options: PayOptions = {},
): PaymentResult {
  const pre = actionReasons(cost, options);
  if (pre.length > 0) return { ok: false, reasons: pre };
  const suppliers = buildSuppliers(sources, options, wantedColours(cost, sources));
  const limit = lifeLimit(options);
  const supply = optimisticSupply(suppliers);
  resetBudget(2 * MATCH_BUDGET);
  for (const c of choices(cost, options)) {
    if (!viable(c, limit, supply)) continue;
    let best: { config: Int32Array; match: Match; score: number } | null = null;
    let planned = 0;
    eachConfig(suppliers, (config) => {
      if (exhausted) return true;
      if (!tryMatch(suppliers, config, c.demands, c.life, limit)) return exhausted;
      if (++planned > MAX_PLANNED) return true;
      for (const multiFirst of [true, false]) {
        const r = minimise(suppliers, config, c, limit, options, multiFirst);
        if (!r) continue;
        const sc = score(suppliers, r.config, r.match, options);
        if (!best || sc < best.score) best = { ...r, score: sc };
      }
      return false;
    });
    const found = best as { config: Int32Array; match: Match; score: number } | null;
    if (found) return { ok: true, plan: buildPlan(suppliers, found.config, found.match, c, cost, options) };
    if (exhausted) break;
  }
  if (exhausted)
    return {
      ok: false,
      reasons: [
        {
          code: "search",
          need: 0,
          have: 0,
          message: "Too many ways to make this mana to check them all: pay it by hand.",
        },
      ],
    };
  return { ok: false, reasons: explain(cost, suppliers, options) };
}

/**
 * The largest X the cost can be paid with (CR 107.3a), −1 if it can't be paid even with X = 0. A cost without
 * X gives 0 when payable.
 */
export function maxPayableX(
  cost: Cost,
  pool: ManaPoolState,
  sources: readonly ManaSourceState[],
  options: Omit<PayOptions, "pool"> = {},
): number {
  const at = (x: number): boolean => canPayCost({ ...cost, xValue: x }, pool, sources, options);
  if (!at(0)) return -1;
  if (cost.mana.x === 0) return 0;
  let hi =
    pool.units.length +
    (options.delve ?? 0) +
    (options.convoke?.length ?? 0) +
    (options.improvise?.length ?? 0);
  for (const s of sources) hi += Math.max(0, ...s.abilities.map((a) => productionSize(a)));
  let lo = 0;
  hi = Math.floor(hi / cost.mana.x);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (at(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function productionSize(a: ManaAbility): number {
  const p = a.produces;
  switch (p.kind) {
    case "fixed":
      return p.units.length;
    case "options":
      return Math.max(0, ...p.options.map((o) => o.length));
    case "oneType":
    case "identity":
    case "chosenColour":
      return p.amount;
    case "landTypes":
      return 1;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Reasons

/** Shortest list of reasons over the announced choices: the most optimistic supply, constraint by constraint. */
function explain(cost: Cost, suppliers: readonly Supplier[], opts: PayOptions): PayReason[] {
  const limit = lifeLimit(opts);
  const supply = optimisticSupply(suppliers);
  let best: PayReason[] | null = null;
  for (const c of choices(cost, opts).slice(0, 64)) {
    const reasons: PayReason[] = [];
    if (c.life > limit)
      reasons.push({
        code: "life",
        need: c.life,
        have: limit,
        message: `Needs ${c.life} life, you have ${limit}.`,
      });
    reasons.push(...manaReasons(c.demands, supply));
    if (reasons.length === 0)
      reasons.push({
        code: "order",
        need: c.demands.length,
        have: supply.length,
        message: "The mana can't be made in a usable order: some sources need mana first.",
      });
    if (!best || reasons.length < best.length) best = reasons;
  }
  return best ?? [];
}

function manaReasons(
  demands: readonly Demand[],
  supply: readonly { mask: number; snow: boolean }[],
): PayReason[] {
  const out: PayReason[] = [];
  const total = supply.length;
  if (demands.length > total)
    out.push({
      code: "amount",
      need: demands.length,
      have: total,
      message: `Needs ${demands.length} mana, you can make ${total}.`,
    });
  const snowNeed = demands.filter((d) => d.snow).length;
  const snowHave = supply.filter((s) => s.snow).length;
  if (snowNeed > snowHave)
    out.push({
      code: "snow",
      need: snowNeed,
      have: snowHave,
      message: `Needs ${snowNeed} mana from snow sources, you can make ${snowHave}.`,
    });
  const singles = [MANA.W, MANA.U, MANA.B, MANA.R, MANA.G, MANA.C];
  let found = false;
  for (const m of singles) {
    const need = demands.filter((d) => !d.snow && d.mask === m).length;
    const have = supply.filter((s) => s.mask & m).length;
    if (need > have) {
      found = true;
      out.push({
        code: m === MANA.C ? "colourless" : "colour",
        need,
        have,
        mask: m,
        message: `Needs ${need} ${maskWords(m)} mana, you can make ${have}.`,
      });
    }
  }
  if (found || out.length > 0) return out;
  // Hall's condition over unions of the distinct coloured demands (hybrid symbols): the smallest set short.
  const masks = [...new Set(demands.filter((d) => !d.snow && d.mask !== PAYS_GENERIC).map((d) => d.mask))];
  if (masks.length > 12) return out;
  let worst: PayReason | null = null;
  for (let sub = 1; sub < 1 << masks.length; sub++) {
    let u = 0;
    for (let i = 0; i < masks.length; i++) if (sub & (1 << i)) u |= masks[i] ?? 0;
    const need = demands.filter((d) => !d.snow && d.mask !== PAYS_GENERIC && (d.mask & ~u) === 0).length;
    const have = supply.filter((s) => s.mask & u).length;
    if (need > have && (!worst || popcount(u) < popcount(worst.mask ?? 0)))
      worst = {
        code: "colours",
        need,
        have,
        mask: u,
        message: `Needs ${need} ${maskWords(u)} mana, you can make ${have}.`,
      };
  }
  if (worst) out.push(worst);
  return out;
}
