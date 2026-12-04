import { describe, expect, it } from "vitest";
import { parseManaCost } from "../../src/sim/cost.ts";
import {
  addManaSource,
  canPay,
  clearManaPool,
  createManaPool,
  type ManaPool,
  maxX,
  pay,
  producibleColours,
  totalMana,
} from "../../src/sim/mana.ts";
import { createRng, type Rng } from "../../src/sim/rng.ts";
import { MANA, type ManaCost } from "../../src/sim/types.ts";

const { W, U, B, R, G, C } = MANA;
const ANY = W | U | B | R | G;

type Source = readonly [colours: number, amount: number];

function poolOf(...sources: Source[]): ManaPool {
  const pool = createManaPool(sources.length);
  for (const [colours, amount] of sources) addManaSource(pool, colours, amount);
  return pool;
}

function sourcesOf(pool: ManaPool): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pool.count; i++) out.push([pool.colours[i] ?? 0, pool.amount[i] ?? 0]);
  return out;
}

const FOREST: Source = [G, 1];
const ISLAND: Source = [U, 1];
const PLAINS: Source = [W, 1];
const SWAMP: Source = [B, 1];
const MOUNTAIN: Source = [R, 1];
const WASTES: Source = [C, 1];
const SOL_RING: Source = [C, 2];
const ANCIENT_TOMB: Source = [C, 2];
const BREEDING_POOL: Source = [G | U, 1];
const HALLOWED_FOUNTAIN: Source = [W | U, 1];
const TALISMAN_UB: Source = [U | B | C, 1];
const STOMPING_GROUND: Source = [R | G, 1];
const COMMAND_TOWER: Source = [ANY, 1];
const RELIQUARY_TOWER: Source = [C, 1];
const ROGUES_PASSAGE: Source = [C, 1];

/** Pays (with the default keep mask unless `keep` is given) and returns the result plus `used` per source. */
function payAll(
  pool: ManaPool,
  mc: string,
  x = 0,
  keep?: number,
): { ok: boolean; life: number; used: number[] } {
  const used = new Uint8Array(pool.count);
  const cost = parseManaCost(mc);
  const r = keep === undefined ? pay(pool, cost, x, used) : pay(pool, cost, x, used, keep);
  return { ok: r.ok, life: r.life, used: [...used] };
}

describe("canPay", () => {
  it("CR 202.1a: coloured symbols must be paid with mana of that colour", () => {
    const gg = parseManaCost("{G}{G}");
    expect(canPay(poolOf(FOREST, ISLAND), gg)).toBe(false);
    expect(canPay(poolOf(FOREST, FOREST), gg)).toBe(true);
    expect(canPay(poolOf(FOREST, BREEDING_POOL), gg)).toBe(true);
    expect(canPay(poolOf(ISLAND, ISLAND, ISLAND), parseManaCost("{1}{G}"))).toBe(false);
  });

  it("CR 107.4e: a hybrid pip is paid by either colour", () => {
    const wu = parseManaCost("{W/U}");
    expect(canPay(poolOf(PLAINS), wu)).toBe(true);
    expect(canPay(poolOf(ISLAND), wu)).toBe(true);
    expect(canPay(poolOf(SWAMP), wu)).toBe(false);
    expect(canPay(poolOf(PLAINS, ISLAND), parseManaCost("{W/U}{W/U}"))).toBe(true);
    expect(canPay(poolOf(PLAINS, SWAMP), parseManaCost("{W/U}{W/U}"))).toBe(false);
  });

  it("CR 107.4e: {2/W} paid with two generic when no white source", () => {
    const cost = parseManaCost("{2/W}");
    expect(canPay(poolOf(FOREST, ISLAND), cost)).toBe(true);
    expect(canPay(poolOf(FOREST), cost)).toBe(false);
    expect(canPay(poolOf(PLAINS), cost)).toBe(true);
    expect(canPay(poolOf(SOL_RING), cost)).toBe(true);

    const generic = payAll(poolOf(FOREST, ISLAND), "{2/W}");
    expect(generic).toEqual({ ok: true, life: 0, used: [1, 1] });
    const white = payAll(poolOf(FOREST, PLAINS), "{2/W}");
    expect(white).toEqual({ ok: true, life: 0, used: [0, 1] });
  });

  it("CR 107.4f: a Phyrexian pip is paid with its colour or 2 life when no source (life returned in the result)", () => {
    const cost = parseManaCost("{1}{G/P}");
    expect(canPay(poolOf(ISLAND), cost)).toBe(true);
    expect(canPay(createManaPool(0), parseManaCost("{G/P}"))).toBe(true);

    expect(payAll(poolOf(FOREST, ISLAND), "{1}{G/P}")).toEqual({ ok: true, life: 0, used: [1, 1] });
    const islands = payAll(poolOf(ISLAND, ISLAND), "{1}{G/P}");
    expect(islands.life).toBe(2);
    expect((islands.used[0] ?? 0) + (islands.used[1] ?? 0)).toBe(1);
    // One Forest and cost {G/P}{G/P}: one paid with mana, one with life.
    expect(payAll(poolOf(FOREST), "{G/P}{G/P}")).toEqual({ ok: true, life: 2, used: [1] });
    // The Forest is needed for {G}, so the Phyrexian pip is paid with life.
    expect(payAll(poolOf(FOREST), "{G}{G/P}")).toEqual({ ok: true, life: 2, used: [1] });
  });

  it("CR 107.4c: {C} needs a colourless-producing source", () => {
    const cost = parseManaCost("{C}");
    expect(canPay(poolOf(FOREST, ISLAND), cost)).toBe(false);
    expect(canPay(poolOf(WASTES), cost)).toBe(true);
    expect(canPay(poolOf(SOL_RING), parseManaCost("{C}{C}"))).toBe(true);
    expect(canPay(poolOf(TALISMAN_UB), cost)).toBe(true);
    expect(canPay(poolOf([ANY, 1]), cost)).toBe(false);
  });

  it("CR 107.4b: generic paid by any mana", () => {
    const cost = parseManaCost("{4}");
    expect(canPay(poolOf(PLAINS, ISLAND, SWAMP, WASTES), cost)).toBe(true);
    expect(canPay(poolOf(PLAINS, ISLAND, SOL_RING), cost)).toBe(true);
    expect(canPay(poolOf(PLAINS, ISLAND, SWAMP), cost)).toBe(false);
  });

  it("CR 107.3a: X spells pay the largest X the remaining mana allows when asked", () => {
    const fireball = parseManaCost("{X}{R}");
    const pool = poolOf(MOUNTAIN, FOREST, FOREST, FOREST, FOREST);
    expect(maxX(pool, fireball)).toBe(4);
    expect(canPay(pool, fireball, 4)).toBe(true);
    expect(canPay(pool, fireball, 5)).toBe(false);
    expect(payAll(pool, "{X}{R}", 4)).toEqual({ ok: true, life: 0, used: [1, 1, 1, 1, 1] });

    expect(maxX(poolOf(FOREST, FOREST, FOREST, FOREST, FOREST), parseManaCost("{X}{X}{G}"))).toBe(2);
    expect(maxX(poolOf(FOREST, FOREST), fireball)).toBe(-1);
    expect(maxX(poolOf(MOUNTAIN), parseManaCost("{R}"))).toBe(0);
    expect(maxX(poolOf(FOREST), parseManaCost("{R}"))).toBe(-1);
    // {2/W} paid with W leaves more for X than paying it with two generic.
    expect(maxX(poolOf(PLAINS, SOL_RING, FOREST), parseManaCost("{X}{2/W}"))).toBe(3);
  });

  it("an empty cost is payable from an empty pool", () => {
    expect(canPay(createManaPool(0), parseManaCost(""))).toBe(true);
    expect(payAll(createManaPool(0), "")).toEqual({ ok: true, life: 0, used: [] });
  });

  it("sources with no mana type or zero amount pay nothing", () => {
    expect(canPay(poolOf([0, 3]), parseManaCost("{1}"))).toBe(false);
    expect(canPay(poolOf([G, 0]), parseManaCost("{1}"))).toBe(false);
  });
});

describe("pay keeps flexibility", () => {
  it("with sources {G}, {G or U}, cost {G} pays with the mono-G source", () => {
    expect(payAll(poolOf(FOREST, BREEDING_POOL), "{G}").used).toEqual([1, 0]);
    expect(payAll(poolOf(BREEDING_POOL, FOREST), "{G}").used).toEqual([0, 1]);
  });

  it("a 2-mana rock is used for generic before splitting dual lands", () => {
    const r = payAll(poolOf(BREEDING_POOL, HALLOWED_FOUNTAIN, SOL_RING), "{2}{U}");
    expect(r.ok).toBe(true);
    expect(r.used[2]).toBe(2);
    expect((r.used[0] ?? 0) + (r.used[1] ?? 0)).toBe(1);
  });

  it("uses colourless and single-colour sources for generic before multicolour ones", () => {
    // Colourless is not kept by default, so both Wastes pay; keeping C spends one Wastes and one Forest.
    const board = [WASTES, WASTES, FOREST, FOREST, BREEDING_POOL];
    expect(payAll(poolOf(...board), "{2}").used).toEqual([1, 1, 0, 0, 0]);
    const keepC = payAll(poolOf(...board), "{2}", 0, ANY | C);
    expect(keepC.used[4]).toBe(0);
    expect((keepC.used[0] ?? 0) + (keepC.used[1] ?? 0)).toBe(1);
    expect((keepC.used[2] ?? 0) + (keepC.used[3] ?? 0)).toBe(1);
  });

  it("keeps the five colours by default, not colourless: a colourless land pays generic first", () => {
    const pool = poolOf(COMMAND_TOWER, FOREST, WASTES, BREEDING_POOL);
    expect(payAll(pool, "{2}").used).toEqual([0, 1, 1, 0]);
    expect(producibleColours(pool)).toBe(ANY);
  });

  it("a keep mask with C never spends the last colourless source when another payment keeps it", () => {
    const pool = poolOf(COMMAND_TOWER, FOREST, WASTES, BREEDING_POOL);
    expect(payAll(pool, "{2}", 0, ANY | C).used).toEqual([0, 1, 0, 1]);
    expect(producibleColours(pool)).toBe(ANY | C);
  });

  it("Forest, Island, Breeding Pool, Reliquary Tower: {1}{G} spends Forest and Tower, keeping {G}{U}", () => {
    const pool = poolOf(FOREST, ISLAND, BREEDING_POOL, RELIQUARY_TOWER);
    expect(payAll(pool, "{1}{G}").used).toEqual([1, 0, 0, 1]);
    expect(canPay(pool, parseManaCost("{G}{U}"))).toBe(true);
    // Asked to keep C too, it keeps G, U and C (three types) instead.
    const keepC = poolOf(FOREST, ISLAND, BREEDING_POOL, RELIQUARY_TOWER);
    expect(payAll(keepC, "{1}{G}", 0, ANY | C).used).toEqual([1, 1, 0, 0]);
    expect(producibleColours(keepC)).toBe(G | U | C);
  });

  it("Command Tower, Forest, Rogue's Passage, Breeding Pool: {2} spends Forest and Passage", () => {
    const pool = poolOf(COMMAND_TOWER, FOREST, ROGUES_PASSAGE, BREEDING_POOL);
    expect(payAll(pool, "{2}").used).toEqual([0, 1, 1, 0]);
    expect(canPay(pool, parseManaCost("{W}{G}"))).toBe(true);
    expect(canPay(pool, parseManaCost("{U}{B}"))).toBe(true);
  });

  it("keeps the most colours: Plains + Stomping Ground pays {1} with the Plains, keeping R and G", () => {
    const pool = poolOf(PLAINS, STOMPING_GROUND);
    expect(payAll(pool, "{1}").used).toEqual([1, 0]);
    expect(producibleColours(pool)).toBe(R | G);
  });

  it("keeps the most colours: Stomping Ground, Plains, Island pay {1}{U} with Plains and Island", () => {
    const pool = poolOf(STOMPING_GROUND, PLAINS, ISLAND);
    expect(payAll(pool, "{1}{U}").used).toEqual([0, 1, 1]);
    expect(producibleColours(pool)).toBe(R | G);
  });

  it("pay {1}{R} from Plains + 2x Stomping Ground keeps R and G (two colours) over W (one)", () => {
    const pool = poolOf(PLAINS, STOMPING_GROUND, STOMPING_GROUND);
    const r = payAll(pool, "{1}{R}");
    expect(r.used[0]).toBe(1);
    expect((r.used[1] ?? 0) + (r.used[2] ?? 0)).toBe(1);
    expect(producibleColours(pool)).toBe(R | G);
    // A caller that only cares about white keeps the Plains.
    const white = poolOf(PLAINS, STOMPING_GROUND, STOMPING_GROUND);
    expect(payAll(white, "{1}{R}", 0, W).used).toEqual([0, 1, 1]);
    expect(canPay(white, parseManaCost("{W}"))).toBe(true);
  });

  it("pay {1} from Plains + 2x Stomping Ground keeps W producible", () => {
    const pool = poolOf(PLAINS, STOMPING_GROUND, STOMPING_GROUND);
    expect(payAll(pool, "{1}").used[0]).toBe(0);
    expect(producibleColours(pool)).toBe(W | R | G);
  });

  it("when as many colours can be kept either way, ties go to W, then U, B, R, G", () => {
    expect(payAll(poolOf(PLAINS, ISLAND), "{1}").used).toEqual([0, 1]);
    expect(payAll(poolOf(ISLAND, PLAINS), "{1}").used).toEqual([1, 0]);
    expect(payAll(poolOf(FOREST, SWAMP, MOUNTAIN), "{2}").used).toEqual([1, 0, 1]);
    // Only the keep mask counts: without W in it, U wins.
    expect(payAll(poolOf(PLAINS, ISLAND), "{1}", 0, U | B | R | G).used).toEqual([1, 0]);
  });

  it("pays generic with the more redundant colour", () => {
    // Two Forests and an Island: {1} is paid with a Forest, so G and U both stay available.
    const r = payAll(poolOf(ISLAND, FOREST, FOREST), "{1}");
    expect(r.used[0]).toBe(0);
  });

  it("sources producing 2 (Sol Ring, Ancient Tomb) cannot split across colours they do not make", () => {
    expect(canPay(poolOf(SOL_RING, FOREST), parseManaCost("{G}{G}"))).toBe(false);
    expect(canPay(poolOf(SOL_RING, FOREST), parseManaCost("{1}{G}"))).toBe(true);
    expect(canPay(poolOf(SOL_RING, FOREST), parseManaCost("{2}{G}"))).toBe(true);
    expect(canPay(poolOf(ANCIENT_TOMB), parseManaCost("{1}{U}"))).toBe(false);
    expect(canPay(poolOf(ANCIENT_TOMB), parseManaCost("{C}{C}"))).toBe(true);
    expect(canPay(poolOf([B, 3]), parseManaCost("{B}{B}{B}"))).toBe(true);
    expect(canPay(poolOf([B, 3]), parseManaCost("{B}{B}{G}"))).toBe(false);
  });
});

describe("pay", () => {
  it("removes the mana it spends from the pool, so floating mana pays the next spell", () => {
    const pool = poolOf(SOL_RING, FOREST);
    const used = new Uint8Array(pool.count);
    expect(pay(pool, parseManaCost("{1}"), 0, used).ok).toBe(true);
    expect([...used]).toEqual([1, 0]);
    expect(totalMana(pool)).toBe(2);
    expect(canPay(pool, parseManaCost("{1}{G}"))).toBe(true);
    expect(pay(pool, parseManaCost("{1}{G}"), 0, used).ok).toBe(true);
    expect([...used]).toEqual([2, 1]);
    expect(totalMana(pool)).toBe(0);
  });

  it("leaves the pool and `used` untouched when the cost cannot be paid", () => {
    const pool = poolOf(FOREST, ISLAND);
    const used = new Uint8Array([0, 0]);
    const r = pay(pool, parseManaCost("{G}{G}"), 0, used);
    expect(r.ok).toBe(false);
    expect(r.life).toBe(0);
    expect([...used]).toEqual([0, 0]);
    expect(sourcesOf(pool)).toEqual([
      [G, 1],
      [U, 1],
    ]);
  });
});

describe("pool helpers", () => {
  it("totalMana and producibleColours count only sources with mana left", () => {
    const pool = poolOf(FOREST, SOL_RING, TALISMAN_UB, [R, 0], [0, 2]);
    expect(totalMana(pool)).toBe(4);
    expect(producibleColours(pool)).toBe(G | U | B | C);
  });

  it("addManaSource grows past the initial capacity and clearManaPool empties it", () => {
    const pool = createManaPool(1);
    addManaSource(pool, G, 1);
    addManaSource(pool, U, 1);
    addManaSource(pool, C, 2);
    expect(pool.count).toBe(3);
    expect(totalMana(pool)).toBe(4);
    clearManaPool(pool);
    expect(pool.count).toBe(0);
    expect(totalMana(pool)).toBe(0);
    expect(producibleColours(pool)).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------------------
// Brute-force reference: expand sources into single mana units and try every assignment of the coloured
// symbols to distinct units; generic takes any units left over.

function units(sources: readonly Source[]): number[] {
  const out: number[] = [];
  for (const [colours, amount] of sources) {
    if ((colours & 63) === 0) continue;
    for (let k = 0; k < amount; k++) out.push(colours & 63);
  }
  return out;
}

function matchAll(
  demands: readonly number[],
  supply: readonly number[],
  d = 0,
  taken: boolean[] = [],
): boolean {
  if (d === demands.length) return true;
  const need = demands[d] ?? 0;
  for (let i = 0; i < supply.length; i++) {
    if (taken[i] || ((supply[i] ?? 0) & need) === 0) continue;
    taken[i] = true;
    if (matchAll(demands, supply, d + 1, taken)) return true;
    taken[i] = false;
  }
  return false;
}

/** Can the cost be paid with the Phyrexian symbols in `phyMana` paid with mana and the rest with life? */
function brutePays(
  sources: readonly Source[],
  cost: ManaCost,
  x: number,
  phyMana: readonly number[],
): boolean {
  const supply = units(sources);
  const k = cost.twoBrid.length;
  for (let choice = 0; choice < 1 << k; choice++) {
    const demands = [...cost.pips, ...Array<number>(cost.colourless).fill(C), ...phyMana];
    let generic = cost.generic + x * cost.x;
    cost.twoBrid.forEach((m, j) => {
      if (choice & (1 << j)) demands.push(m);
      else generic += 2;
    });
    if (demands.length + generic <= supply.length && matchAll(demands, supply)) return true;
  }
  return false;
}

function subsets<T>(xs: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let s = 0; s < 1 << xs.length; s++) out.push(xs.filter((_, j) => s & (1 << j)));
  return out;
}

/** Least life a payment can cost (2 per Phyrexian symbol not paid with mana), or −1 if unpayable. */
function bruteMinLife(sources: readonly Source[], cost: ManaCost, x: number): number {
  let best = -1;
  for (const s of subsets(cost.phyrexian)) {
    const life = 2 * (cost.phyrexian.length - s.length);
    if ((best < 0 || life < best) && brutePays(sources, cost, x, s)) best = life;
  }
  return best;
}

function bruteMaxX(sources: readonly Source[], cost: ManaCost): number {
  if (!brutePays(sources, cost, 0, [])) return -1;
  if (cost.x === 0) return 0;
  let x = 0;
  while (brutePays(sources, cost, x + 1, [])) x++;
  return x;
}

const SOURCE_MASKS = [
  W,
  U,
  B,
  R,
  G,
  C,
  G | U,
  W | B,
  R | G,
  U | R,
  ANY,
  U | B | C,
  W | U | B,
  C | G,
] as const;
const SYMBOLS = [
  "{W}",
  "{U}",
  "{B}",
  "{R}",
  "{G}",
  "{C}",
  "{1}",
  "{2}",
  "{X}",
  "{W/U}",
  "{B/G}",
  "{R/W}",
  "{2/W}",
  "{2/G}",
  "{C/U}",
  "{G/P}",
  "{B/P}",
  "{G/U/P}",
] as const;

function pick<T>(rng: Rng, xs: readonly T[]): T {
  return xs[rng.int(xs.length)] as T;
}

function randomCase(rng: Rng): { sources: Source[]; mc: string; x: number } {
  const n = rng.int(9);
  const sources: Source[] = [];
  for (let i = 0; i < n; i++) sources.push([pick(rng, SOURCE_MASKS), rng.next() < 0.2 ? 2 : 1]);
  const symbols = 1 + rng.int(6);
  let mc = "";
  for (let i = 0; i < symbols; i++) mc += pick(rng, SYMBOLS);
  return { sources, mc, x: mc.includes("X") ? rng.int(3) : 0 };
}

describe("brute-force reference", () => {
  it("canPay, maxX and pay agree with every-assignment enumeration on 5,000 random cases", () => {
    const rng = createRng(2026);
    let payable = 0;
    for (let t = 0; t < 5000; t++) {
      const { sources, mc, x } = randomCase(rng);
      const cost = parseManaCost(mc);
      const label = `${mc} x=${x} from ${JSON.stringify(sources)}`;
      const pool = poolOf(...sources);
      const minLife = bruteMinLife(sources, cost, x);
      expect(canPay(pool, cost, x), label).toBe(minLife >= 0);
      expect(maxX(pool, cost), label).toBe(bruteMaxX(sources, cost));

      const used = new Uint8Array(pool.count);
      const r = pay(pool, cost, x, used);
      expect(r.ok, label).toBe(minLife >= 0);
      if (!r.ok) continue;
      payable++;
      expect(r.life, label).toBe(minLife);
      // The pool lost exactly what was used, and the used mana alone pays the cost with that life.
      const spent: Source[] = sources.map(([colours], i) => [colours, used[i] ?? 0]);
      for (let i = 0; i < sources.length; i++) {
        expect(pool.amount[i], label).toBe((sources[i]?.[1] ?? 0) - (used[i] ?? 0));
      }
      const paidPhy = cost.phyrexian.length - r.life / 2;
      const valid = subsets(cost.phyrexian)
        .filter((s) => s.length === paidPhy)
        .some((s) => brutePays(spent, cost, x, s));
      expect(valid, label).toBe(true);
      // Nothing is overpaid: at most one mana per symbol, two per two-brid symbol.
      expect(units(spent).length, label).toBeLessThanOrEqual(
        cost.generic + x * cost.x + cost.colourless + cost.pips.length + paidPhy + 2 * cost.twoBrid.length,
      );
    }
    expect(payable).toBeGreaterThan(1000);
  });

  it("after pay, no valid payment keeps more of the kept mana types, ties to W, U, B, R, G, C (300 random pools)", () => {
    const rng = createRng(77);
    let checked = 0;
    let withC = 0;
    for (let t = 0; t < 300; t++) {
      const n = 1 + rng.int(6);
      const sources: Source[] = [];
      for (let i = 0; i < n; i++) sources.push([pick(rng, SOURCE_MASKS), rng.next() < 0.2 ? 2 : 1]);
      let mc = "";
      for (let i = 1 + rng.int(4); i > 0; i--) mc += pick(rng, SYMBOLS);
      const x = mc.includes("X") ? rng.int(3) : 0;
      const cost = parseManaCost(mc);
      const leftovers = bruteLeftovers(sources, cost, x);
      // The default mask (the five colours), the five colours plus C, and a random mask.
      for (const keep of [undefined, ANY | C, rng.int(64)]) {
        const label = `${mc} x=${x} keep=${keep} from ${JSON.stringify(sources)}`;
        const pool = poolOf(...sources);
        const used = new Uint8Array(pool.count);
        const r = keep === undefined ? pay(pool, cost, x, used) : pay(pool, cost, x, used, keep);
        expect(r.ok, label).toBe(leftovers.length > 0);
        if (!r.ok) continue;
        checked++;
        const left = producibleColours(pool);
        expect(leftovers, label).toContain(left);
        const mask = keep ?? ANY;
        if (mask & C && left & C) withC++;
        const best = leftovers.map((l) => l & mask).sort(keepPreference)[0];
        expect(left & mask, label).toBe(best);
      }
    }
    expect(checked).toBeGreaterThan(450);
    expect(withC).toBeGreaterThan(20);
  });
});

/** Order of preference for kept type sets: more types first, then the set with W, then U, B, R, G, C. */
function keepPreference(a: number, b: number): number {
  if (popcount(a) !== popcount(b)) return popcount(b) - popcount(a);
  for (const t of [W, U, B, R, G, C]) if ((a & t) !== (b & t)) return a & t ? -1 : 1;
  return 0;
}

/**
 * Every producible-type mask a valid payment can leave behind. Valid payments use the choice `pay` makes:
 * the most Phyrexian symbols paid with mana, then the most two-brid symbols paid with their colour.
 */
function bruteLeftovers(sources: readonly Source[], cost: ManaCost, x: number): number[] {
  const supply = units(sources);
  const k = cost.twoBrid.length;
  const p = cost.phyrexian.length;
  const options: { demands: number[]; generic: number; score: number }[] = [];
  for (let c = 0; c < 1 << (k + p); c++) {
    const demands = [...cost.pips, ...Array<number>(cost.colourless).fill(C)];
    let generic = cost.generic + x * cost.x;
    let twoColour = 0;
    let phyMana = 0;
    cost.twoBrid.forEach((m, j) => {
      if (c & (1 << j)) {
        demands.push(m);
        twoColour++;
      } else generic += 2;
    });
    cost.phyrexian.forEach((m, j) => {
      if (c & (1 << (k + j))) {
        demands.push(m);
        phyMana++;
      }
    });
    if (demands.length + generic <= supply.length && matchAll(demands, supply)) {
      options.push({ demands, generic, score: phyMana * 16 + twoColour });
    }
  }
  const best = Math.max(-1, ...options.map((o) => o.score));
  const out = new Set<number>();
  for (const o of options.filter((q) => q.score === best)) {
    const size = o.demands.length + o.generic;
    for (let s = 0; s < 1 << supply.length; s++) {
      if (popcount(s) !== size) continue;
      const spent = supply.filter((_, i) => s & (1 << i));
      if (!matchAll(o.demands, spent)) continue;
      out.add(supply.reduce((acc, m, i) => (s & (1 << i) ? acc : acc | m), 0));
    }
  }
  return [...out];
}

function popcount(v: number): number {
  let n = 0;
  for (let b = v; b; b &= b - 1) n++;
  return n;
}

describe("performance", () => {
  it("1,000,000 canPay calls on 8 sources take under 500 ms", () => {
    const pool = poolOf(FOREST, ISLAND, BREEDING_POOL, SOL_RING, TALISMAN_UB, [ANY, 1], FOREST, WASTES);
    const costs = [
      "{2}{G}{U}",
      "{1}{G}{G}{G}",
      "{X}{U}",
      "{2/G}{G}{U}",
      "{3}{W/U}{B}",
      "{G/P}{2}",
      "{C}{4}",
    ].map(parseManaCost);
    let hits = 0;
    for (let i = 0; i < 200_000; i++) if (canPay(pool, costs[i % costs.length] as ManaCost, 2)) hits++;
    const t0 = performance.now();
    for (let i = 0; i < 1_000_000; i++) if (canPay(pool, costs[i % costs.length] as ManaCost, 2)) hits++;
    const ms = performance.now() - t0;
    console.log(`canPay: 1,000,000 calls in ${ms.toFixed(0)} ms`);
    expect(hits).toBeGreaterThan(0);
    expect(ms).toBeLessThan(500);
  });

  it("clearing and refilling a pool does not reallocate its arrays", () => {
    const pool = createManaPool(8);
    const { colours, amount } = pool;
    for (let k = 0; k < 3; k++) {
      clearManaPool(pool);
      for (let i = 0; i < 8; i++) addManaSource(pool, G, 1);
    }
    expect(pool.colours).toBe(colours);
    expect(pool.amount).toBe(amount);
  });
});
