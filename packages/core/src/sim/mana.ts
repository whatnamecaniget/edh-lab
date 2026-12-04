/**
 * Mana sources and the payment solver for the goldfish simulator.
 *
 * A `ManaPool` is the mana still available this phase, one entry per source (struct of arrays): the mana
 * types the source can make (`ColourMask`, W U B R G and C bits) and how many mana it gives. Each mana a
 * source gives may be any one of its types, chosen independently (Sol Ring: two {C}; a Talisman: one of
 * U, B or C). A source whose mask is 0 gives nothing.
 *
 * Feasibility is exact: coloured symbols are matched to mana by Hall's theorem over the 6 mana types
 * (every set of symbols must be reachable by at least as much mana), generic is paid by whatever is left
 * (CR 107.4b). Two-brid ({2/W}) choices are enumerated; Phyrexian symbols can always fall back to 2 life
 * (the simulated player's life is not tracked). Everything runs on module-level scratch buffers: no
 * allocation per call.
 */
import { type ColourMask, MANA, type ManaCost } from "./types.ts";

/** Untapped mana sources, struct of arrays. Entries `0..count-1` are live. */
export interface ManaPool {
  /** Mana types each source can make (W 1, U 2, B 4, R 8, G 16, C 32). */
  colours: Uint8Array;
  /** Mana each source still gives this phase (0..255). */
  amount: Uint8Array;
  count: number;
}

/** Result of `pay`. The object is reused by the next call: read it before paying again. */
export interface PayResult {
  ok: boolean;
  /** Life paid for Phyrexian symbols (2 each) that were not paid with mana (CR 107.4f). */
  life: number;
}

const ALL_TYPES = 63;
/** Two-brid and Phyrexian symbols beyond this many are not enumerated (two generic, 2 life). */
const CHOICE_LIMIT = 12;
/** With more distinct coloured demands than this, Hall's condition is checked over all 64 type sets. */
const SUBSET_LIMIT = 5;

export function createManaPool(capacity: number): ManaPool {
  const n = Math.max(0, capacity | 0);
  return { colours: new Uint8Array(n), amount: new Uint8Array(n), count: 0 };
}

/** Empties the pool (keeps its buffers). */
export function clearManaPool(pool: ManaPool): void {
  pool.count = 0;
}

/** Appends a source. Grows the buffers (the only allocation here) when the pool is full. */
export function addManaSource(pool: ManaPool, colours: ColourMask, amount: number): void {
  if (pool.count === pool.colours.length) {
    const size = Math.max(4, pool.colours.length * 2);
    const c = new Uint8Array(size);
    const a = new Uint8Array(size);
    c.set(pool.colours);
    a.set(pool.amount);
    pool.colours = c;
    pool.amount = a;
  }
  pool.colours[pool.count] = colours & ALL_TYPES;
  pool.amount[pool.count] = amount;
  pool.count++;
}

/** Total mana the pool can still give. */
export function totalMana(pool: ManaPool): number {
  const { colours, amount } = pool;
  let total = 0;
  for (let i = 0; i < pool.count; i++) if ((colours[i] ?? 0) & ALL_TYPES) total += amount[i] ?? 0;
  return total;
}

/** Mana types (C included) at least one source with mana left can make. */
export function producibleColours(pool: ManaPool): ColourMask {
  const { colours, amount } = pool;
  let mask = 0;
  for (let i = 0; i < pool.count; i++) if ((amount[i] ?? 0) > 0) mask |= colours[i] ?? 0;
  return mask & ALL_TYPES;
}

// ---------------------------------------------------------------------------------------------------------
// Demand scratch: coloured demand per mana-type mask, the list of masks in use, and generic demand.

const need = new Int32Array(64);
const active = new Uint8Array(64);
let nActive = 0;
let genericNeed = 0;
let lifeNeed = 0;

/** Preference rank for spending a source: lower is spent first. Colourless-only 1, mono 2, two colours 4 … */
const RANK = new Uint8Array(64);
for (let m = 0; m < 64; m++) {
  let colours = 0;
  for (let b = 1; b < 32; b <<= 1) if (m & b) colours++;
  RANK[m] = colours * 2 + (m & MANA.C ? 1 : 0);
}

function addNeed(mask: number, n: number): void {
  if (n <= 0) return;
  const m = mask & ALL_TYPES;
  let listed = false;
  for (let a = 0; a < nActive; a++) if (active[a] === m) listed = true;
  if (!listed) active[nActive++] = m;
  need[m] = (need[m] ?? 0) + n;
}

/**
 * Loads the demand of `cost` with X = `x`. Bit j of `choice` pays two-brid symbol j with its colour
 * (else two generic); bit k + j pays Phyrexian symbol j with mana (else 2 life), k = enumerated two-brids.
 */
function loadDemand(cost: ManaCost, x: number, choice: number): void {
  for (let a = 0; a < nActive; a++) need[active[a] ?? 0] = 0;
  nActive = 0;
  genericNeed = cost.generic + x * cost.x;
  lifeNeed = 0;
  const { pips, twoBrid, phyrexian } = cost;
  for (let j = 0; j < pips.length; j++) addNeed(pips[j] ?? 0, 1);
  addNeed(MANA.C, cost.colourless);
  const k = Math.min(twoBrid.length, CHOICE_LIMIT);
  for (let j = 0; j < twoBrid.length; j++) {
    if (j < k && choice & (1 << j)) addNeed(twoBrid[j] ?? 0, 1);
    else genericNeed += 2;
  }
  const p = Math.min(phyrexian.length, CHOICE_LIMIT - k);
  for (let j = 0; j < phyrexian.length; j++) {
    if (j < p && choice & (1 << (k + j))) addNeed(phyrexian[j] ?? 0, 1);
    else lifeNeed += 2;
  }
}

/** Number of choice bits `loadDemand` reads for this cost. */
function choiceBits(cost: ManaCost, withPhyrexian: boolean): number {
  const k = Math.min(cost.twoBrid.length, CHOICE_LIMIT);
  return withPhyrexian ? k + Math.min(cost.phyrexian.length, CHOICE_LIMIT - k) : k;
}

/** Mana the pool gives from sources that can make at least one type in `mask`. */
function supplyTouching(pool: ManaPool, mask: number): number {
  const { colours, amount } = pool;
  let s = 0;
  for (let i = 0; i < pool.count; i++) if ((colours[i] ?? 0) & mask) s += amount[i] ?? 0;
  return s;
}

/** Coloured demand whose masks lie inside `u`. */
function demandInside(u: number): number {
  let d = 0;
  for (let a = 0; a < nActive; a++) {
    const m = active[a] ?? 0;
    if ((m & ~u) === 0) d += need[m] ?? 0;
  }
  return d;
}

/** Hall's condition for the coloured demand: every set of symbols has enough mana that can pay one of them. */
function colouredFits(pool: ManaPool): boolean {
  if (nActive <= SUBSET_LIMIT) {
    // Only unions of demand masks can be tight, so try every non-empty subset of the distinct masks.
    for (let s = 1; s < 1 << nActive; s++) {
      let u = 0;
      for (let a = 0; a < nActive; a++) if (s & (1 << a)) u |= active[a] ?? 0;
      const d = demandInside(u);
      if (d > 0 && d > supplyTouching(pool, u)) return false;
    }
    return true;
  }
  for (let u = 0; u < 64; u++) {
    const d = demandInside(u);
    if (d > 0 && d > supplyTouching(pool, u)) return false;
  }
  return true;
}

function colouredNeed(): number {
  let d = 0;
  for (let a = 0; a < nActive; a++) d += need[active[a] ?? 0] ?? 0;
  return d;
}

/** Can the pool pay the loaded demand? Exact (Hall's theorem plus a total check for generic). */
function fits(pool: ManaPool): boolean {
  if (colouredNeed() + genericNeed > totalMana(pool)) return false;
  return colouredFits(pool);
}

/**
 * Can the pool pay `cost` with X = `x`? Coloured symbols need their colour (CR 202.1a), hybrid either
 * (CR 107.4e), {C} colourless mana (CR 107.4c), generic any mana (CR 107.4b); Phyrexian symbols can be paid
 * with 2 life (CR 107.4f), so they never block.
 */
export function canPay(pool: ManaPool, cost: ManaCost, x = 0): boolean {
  const bits = choiceBits(cost, false);
  for (let c = (1 << bits) - 1; c >= 0; c--) {
    loadDemand(cost, x, c);
    if (fits(pool)) return true;
  }
  return false;
}

/**
 * The largest X the pool can pay for `cost` (CR 107.3a), Phyrexian symbols paid with life; 0 when the cost
 * has no X and is payable; −1 when not payable even with X = 0.
 */
export function maxX(pool: ManaPool, cost: ManaCost): number {
  const total = totalMana(pool);
  const bits = choiceBits(cost, false);
  let best = -1;
  for (let c = (1 << bits) - 1; c >= 0; c--) {
    loadDemand(cost, 0, c);
    const spare = total - colouredNeed() - genericNeed;
    if (spare < 0 || !colouredFits(pool)) continue;
    const x = cost.x > 0 ? Math.floor(spare / cost.x) : 0;
    if (x > best) best = x;
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------
// Paying: choose the preferred feasible two-brid/Phyrexian choice, set aside mana that keeps the most of the
// caller's kept mana types (see below), then assign coloured symbols one mana at a time, most constrained
// first, from the least flexible source that keeps the rest payable; then generic from the least flexible
// sources.

const result: PayResult = { ok: false, life: 0 };
let tried = new Uint8Array(64);

/** Unmarks every source in `tried`, growing it with the pool (allocation only on growth). */
function clearTried(pool: ManaPool): void {
  if (tried.length < pool.count) tried = new Uint8Array(pool.colours.length);
  tried.fill(0, 0, pool.count);
}

function popcount(c: number): number {
  let n = 0;
  for (let v = c; v; v &= v - 1) n++;
  return n;
}

/**
 * Index of the best source to spend for `mask` (sources with mana left that can make a type in it and are
 * not marked in `tried`), −1 if none. Least flexible first (`RANK`); ties go to the source whose types the
 * pool has most of (keeps scarce colours), then the one with less mana left (spends floating mana first),
 * then the lowest index.
 */
function bestSource(pool: ManaPool, mask: number): number {
  const { colours, amount } = pool;
  let best = -1;
  let bestRank = 0;
  let bestSupply = 0;
  let bestAmount = 0;
  for (let i = 0; i < pool.count; i++) {
    const col = colours[i] ?? 0;
    const amt = amount[i] ?? 0;
    if (amt === 0 || (col & mask) === 0 || tried[i]) continue;
    const rank = RANK[col] ?? 0;
    if (best >= 0 && rank > bestRank) continue;
    const supply = supplyTouching(pool, col);
    if (best >= 0 && rank === bestRank) {
      if (supply < bestSupply) continue;
      if (supply === bestSupply && amt >= bestAmount) continue;
    }
    best = i;
    bestRank = rank;
    bestSupply = supply;
    bestAmount = amt;
  }
  return best;
}

/** The demand mask with need left that the fewest mana can pay, −1 when none is left. */
function mostConstrained(pool: ManaPool): number {
  let best = -1;
  let bestSupply = 0;
  for (let a = 0; a < nActive; a++) {
    const m = active[a] ?? 0;
    if ((need[m] ?? 0) === 0) continue;
    const s = supplyTouching(pool, m);
    if (best < 0 || s < bestSupply) {
      best = m;
      bestSupply = s;
    }
  }
  return best;
}

/** Spends one mana for coloured demand `mask` from the best source that keeps the rest payable. */
function spendColoured(pool: ManaPool, mask: number, used: Uint8Array): void {
  clearTried(pool);
  need[mask] = (need[mask] ?? 0) - 1;
  for (let i = bestSource(pool, mask); i >= 0; i = bestSource(pool, mask)) {
    pool.amount[i] = (pool.amount[i] ?? 0) - 1;
    if (fits(pool)) {
      used[i] = (used[i] ?? 0) + 1;
      return;
    }
    pool.amount[i] = (pool.amount[i] ?? 0) + 1;
    tried[i] = 1;
  }
  // Falling out of the loop (no source passes) cannot happen: `fits` held before this mana, so the source a
  // full assignment uses for it keeps the rest payable.
}

// ---------------------------------------------------------------------------------------------------------
// Keeping mana types: before spending, `pay` sets aside one mana from sources that make a set of the
// caller's "kept" mana types (default: the five colours) while the cost stays payable from the rest. It
// tries the subsets of the kept types the pool can make from the most types to the fewest (ties: the set
// with W, then U, B, R, G, C) and takes the first one an exact search can set aside, so no valid payment
// leaves more kept types producible. Set-aside sources are the most flexible ones; the rest pay.

/** The five colours: the mana types `pay` keeps producible unless told otherwise. */
const COLOURS = MANA.W | MANA.U | MANA.B | MANA.R | MANA.G;

/**
 * All 64 mana-type sets in the order `pay` tries to keep them: more types first; among sets of one size,
 * the one with W first, then U, B, R, G, C. Index 63 is the empty set.
 */
const KEEP_SETS = keepSets();

function keepSets(): Uint8Array {
  // Sort key: type count, then the type bits read W-first (W is the most significant).
  const key = (m: number): number => {
    let k = 0;
    for (let b = 0; b < 6; b++) if (m & (1 << b)) k |= 32 >> b;
    return popcount(m) * 64 + k;
  };
  const sets = Array.from({ length: 64 }, (_, m) => m).sort((a, b) => key(b) - key(a));
  return Uint8Array.from(sets);
}

const keepStack = new Int32Array(8);
const keepBest = new Int32Array(8);
let keepBestN = 0;
/** Sources with mana, most flexible (`RANK`) first, ties by index: the order sources are set aside in. */
let keepOrder = new Int32Array(64);
let keepOrderN = 0;

/**
 * Fills `keepOrder` (allocation only when the pool outgrows it) and returns the most `target` types one
 * source makes.
 */
function orderForKeeping(pool: ManaPool, target: number): number {
  const { colours, amount } = pool;
  if (keepOrder.length < pool.count) keepOrder = new Int32Array(colours.length);
  keepOrderN = 0;
  let cover = 0;
  for (let i = 0; i < pool.count; i++) {
    const rank = RANK[colours[i] ?? 0] ?? 0;
    if ((amount[i] ?? 0) === 0 || rank === 0) continue;
    cover = Math.max(cover, popcount((colours[i] ?? 0) & target));
    let j = keepOrderN++;
    for (; j > 0 && (RANK[colours[keepOrder[j - 1] ?? 0] ?? 0] ?? 0) < rank; j--) {
      keepOrder[j] = keepOrder[j - 1] ?? 0;
    }
    keepOrder[j] = i;
  }
  return cover;
}

/** Does a source before `i` make exactly the same types and still have mana? (It was tried already.) */
function hasEarlierTwin(pool: ManaPool, i: number): boolean {
  const m = pool.colours[i];
  for (let j = 0; j < i; j++) if (pool.colours[j] === m && (pool.amount[j] ?? 0) > 0) return true;
  return false;
}

/**
 * Can one mana from each of a few sources be set aside so the set-aside sources make every type in
 * `target` and the loaded demand is still payable from the rest? Exact: every source making the lowest
 * missing type is tried (most flexible first, so the least flexible are left to pay). On success the
 * sources are recorded in `keepBest`. The pool is restored either way. Depth ≤ 6: each level covers at
 * least one new type.
 */
function keepSearch(pool: ManaPool, target: number, covered: number, depth: number): boolean {
  const missing = target & ~covered;
  if (missing === 0) {
    for (let d = 0; d < depth; d++) keepBest[d] = keepStack[d] ?? 0;
    keepBestN = depth;
    return true;
  }
  const t = missing & -missing;
  const { colours, amount } = pool;
  for (let o = 0; o < keepOrderN; o++) {
    const i = keepOrder[o] ?? 0;
    const m = colours[i] ?? 0;
    // Twins share a rank and keep index order in `keepOrder`, so the earlier twin was tried at this level.
    if ((m & t) === 0 || (amount[i] ?? 0) === 0 || hasEarlierTwin(pool, i)) continue;
    amount[i] = (amount[i] ?? 0) - 1;
    keepStack[depth] = i;
    const ok = fits(pool) && keepSearch(pool, target, covered | m, depth + 1);
    amount[i] = (amount[i] ?? 0) + 1;
    if (ok) return true;
  }
  return false;
}

/** Choice preference: most Phyrexian symbols paid with mana, then most two-brid symbols paid with colour. */
function choiceScore(c: number, k: number): number {
  return popcount(c >>> k) * 16 + popcount(c & ((1 << k) - 1));
}

/** First choice with `score` that is payable while keeping `target`; −1 if none. Fills `keepBest`. */
function keepChoice(
  pool: ManaPool,
  cost: ManaCost,
  x: number,
  bits: number,
  score: number,
  target: number,
): number {
  const k = Math.min(cost.twoBrid.length, CHOICE_LIMIT);
  for (let c = 0; c < 1 << bits; c++) {
    if (choiceScore(c, k) !== score) continue;
    loadDemand(cost, x, c);
    if (fits(pool) && keepSearch(pool, target, 0, 0)) return c;
  }
  return -1;
}

/**
 * Pays `cost` with X = `x` from the pool. On success the mana spent is removed from `pool.amount` (what is
 * left of a partly used source stays available as floating mana) and added to `used[i]` per source.
 * `used` must have at least `pool.count` entries (writes past its end are dropped) and, being a
 * Uint8Array, holds counts modulo 256: clear it each turn. Phyrexian symbols are paid with mana whenever
 * the rest stays payable, else 2 life each (`life`); an engine that prefers life can precompile a copy of
 * the cost with an empty `phyrexian` list and add 2 life per symbol itself. Two-brid symbols are paid with
 * their colour when possible. Among payments with that choice, the one used leaves as many of the `keep`
 * mana types producible as any payment can (default the five colours; pass e.g. the deck's colour identity,
 * plus `MANA.C` if it has {C} symbols), ties going to the set with W, then U, B, R, G, C. Within that, the
 * most flexible sources are kept, coloured symbols are paid most constrained first and generic from the
 * least flexible sources (colourless-only first). On failure nothing changes. The returned object is reused
 * by the next call.
 */
export function pay(
  pool: ManaPool,
  cost: ManaCost,
  x: number,
  used: Uint8Array,
  keep: ColourMask = COLOURS,
): Readonly<PayResult> {
  result.ok = false;
  result.life = 0;
  const k = Math.min(cost.twoBrid.length, CHOICE_LIMIT);
  const bits = choiceBits(cost, true);
  let score = -1;
  let choice = -1;
  for (let c = 0; c < 1 << bits; c++) {
    const s = choiceScore(c, k);
    if (s <= score) continue;
    loadDemand(cost, x, c);
    if (fits(pool)) {
      score = s;
      choice = c;
    }
  }
  if (choice < 0) return result;

  // Every choice with this score needs the same amount of mana, so `spare` holds for all of them. Each
  // set-aside source takes one spare mana, so at most `spare * cover` types can be kept.
  keepBestN = 0;
  loadDemand(cost, x, choice);
  const target = producibleColours(pool) & keep;
  const spare = totalMana(pool) - colouredNeed() - genericNeed;
  if (target !== 0 && spare > 0) {
    const reach = spare * orderForKeeping(pool, target);
    // The last entry, the empty set, is skipped: `choice` already pays keeping nothing.
    for (let s = 0; s < 63; s++) {
      const set = KEEP_SETS[s] ?? 0;
      if ((set & ~target) !== 0 || popcount(set) > reach) continue;
      const c = keepChoice(pool, cost, x, bits, score, set);
      if (c >= 0) {
        choice = c;
        break;
      }
    }
  }

  loadDemand(cost, x, choice);
  const { amount } = pool;
  for (let d = 0; d < keepBestN; d++) amount[keepBest[d] ?? 0] = (amount[keepBest[d] ?? 0] ?? 0) - 1;
  for (let m = mostConstrained(pool); m >= 0; m = mostConstrained(pool)) spendColoured(pool, m, used);
  clearTried(pool);
  for (let g = 0; g < genericNeed; g++) {
    const i = bestSource(pool, ALL_TYPES);
    if (i < 0) break; // unreachable: `fits` checked the total
    amount[i] = (amount[i] ?? 0) - 1;
    used[i] = (used[i] ?? 0) + 1;
  }
  for (let d = 0; d < keepBestN; d++) amount[keepBest[d] ?? 0] = (amount[keepBest[d] ?? 0] ?? 0) + 1;
  result.ok = true;
  result.life = lifeNeed;
  return result;
}
