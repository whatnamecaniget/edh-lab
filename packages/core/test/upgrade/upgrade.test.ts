/**
 * Upgrader: swaps are legal and in budget, beat a random baseline on value over 24 real-data scenarios,
 * and the Cardmarket Wants / CSV exports have the documented format.
 */
import { describe, expect, it } from "vitest";
import { type BuiltDeck, buildDeck } from "../../src/build/index.ts";
import type { CompactCard } from "../../src/card.ts";
import { isLand } from "../../src/card-helpers.ts";
import { isSubsetIdentity } from "../../src/colour.ts";
import { validateCommanderDeck } from "../../src/deck.ts";
import type { OwnedCard } from "../../src/rank/types.ts";
import {
  suggestUpgrades,
  toCardmarketWants,
  toCsv,
  type UpgradeSuggestion,
} from "../../src/upgrade/index.ts";
import { basics, commander, loadSample, mk, rng } from "../build/fixtures.ts";

const sample = loadSample();
const pool = [...sample.cards, ...basics().filter((b) => !sample.byName.has(b.name))];

interface Scenario {
  name: string;
  cmd: CompactCard;
  collection: OwnedCard[];
  deck: BuiltDeck;
  budget: number;
  seed: number;
}

function scenarios(): Scenario[] {
  const out: Scenario[] = [];
  let seed = 500;
  for (const oid of Object.keys(sample.edhrec.commanders).sort()) {
    const cmd = sample.cards.find((c) => c.oid === oid) as CompactCard;
    const list = sample.edhrec.commanders[oid]?.cards ?? [];
    for (const [share, budget] of [
      [0.6, 30],
      [0.3, 60],
      [0.1, 15],
    ] as const) {
      seed += 1;
      const rand = rng(seed);
      const collection = list.filter(() => rand() < share).map(([o]) => ({ oid: o, qty: 1 }));
      const deck = buildDeck(cmd, collection, pool, sample.edhrec, sample.roles, {}, { seed });
      out.push({ name: `${cmd.name} ${share} ${budget}`, cmd, collection, deck, budget, seed });
    }
  }
  return out;
}

const all = scenarios();
const run = (s: Scenario, extra = {}) =>
  suggestUpgrades(s.deck, s.collection, pool, sample.edhrec, sample.roles, new Map(), {
    budgetEur: s.budget,
    ...extra,
  });

/** Applies swaps to a deck's cards and validates. */
function applied(s: Scenario, swaps: readonly UpgradeSuggestion[]) {
  const outs = new Set(swaps.map((x) => x.replaces?.oid));
  const cards = s.deck.picks.filter((p) => !outs.has(p.card.oid)).map((p) => ({ card: p.card, qty: p.qty }));
  for (const x of swaps) cards.push({ card: x.card, qty: 1 });
  return validateCommanderDeck({ commanders: s.deck.commanders, cards });
}

describe("suggestUpgrades", () => {
  it("has at least 20 scenarios", () => expect(all.length).toBeGreaterThanOrEqual(20));

  // Runs the upgrader on 24 decks: allow for a loaded machine.
  it("CR 903.4 / 903.5b: every swap is legal, in identity, new to the deck, and the deck still validates", {
    timeout: 30_000,
  }, () => {
    for (const s of all) {
      const r = run(s);
      const swaps = [...r.buys, ...r.freeSwaps];
      const have = new Set(s.deck.picks.map((p) => p.card.oid));
      const ins = new Set<string>();
      for (const x of swaps) {
        expect(isSubsetIdentity(x.card.ci, s.deck.colourIdentity)).toBe(true);
        expect(x.card.leg.commander).toBe("legal");
        expect(have.has(x.card.oid)).toBe(false);
        expect(ins.has(x.card.oid)).toBe(false);
        ins.add(x.card.oid);
        expect(x.replaces && have.has(x.replaces.oid)).toBe(true);
        expect(isLand(x.card)).toBe(false);
      }
      const v = applied(s, swaps);
      expect(v.errors.length, s.name).toBeLessThanOrEqual(s.deck.validation.errors.length);
      expect(v.stats.total).toBe(s.deck.validation.stats.total);
    }
  });

  // Runs the upgrader on 24 decks: allow for a loaded machine.
  it("total price of buys stays under the budget and the per-card cap; owned cards are free swaps", {
    timeout: 30_000,
  }, () => {
    let bought = 0;
    for (const s of all) {
      const r = run(s, { maxCardEur: 8 });
      const sum = r.buys.reduce((n, x) => n + x.eur, 0);
      expect(sum).toBeLessThanOrEqual(s.budget + 1e-9);
      expect(r.totalEur).toBeCloseTo(sum, 2);
      for (const x of r.buys) {
        expect(x.eur).toBeLessThanOrEqual(8);
        expect(s.collection.some((c) => c.oid === x.card.oid)).toBe(false);
      }
      for (const x of r.freeSwaps) {
        expect(x.eur).toBe(0);
        expect(s.collection.some((c) => c.oid === x.card.oid)).toBe(true);
      }
      bought += r.buys.length;
    }
    expect(bought).toBeGreaterThan(20);
  });

  it("a NaN budget or card cap falls back to the defaults instead of breaking the limits", () => {
    const s = all[0] as Scenario;
    const base = suggestUpgrades(s.deck, s.collection, pool, sample.edhrec, sample.roles, new Map(), {});
    const nan = suggestUpgrades(s.deck, s.collection, pool, sample.edhrec, sample.roles, new Map(), {
      budgetEur: Number.NaN,
      maxCardEur: Number.NaN,
    });
    expect(nan).toEqual(base);
    expect(nan.budgetEur).toBe(25);
    expect(nan.totalEur).toBeLessThanOrEqual(25);
  });

  it("a zero budget buys nothing that costs money", () => {
    const r = run(all[0] as Scenario, { budgetEur: 0 });
    expect(r.buys.filter((b) => b.eur > 0)).toEqual([]);
  });

  it("lists buys best value first and is deterministic", () => {
    const s = all[2] as Scenario;
    const a = run(s);
    expect(run(s)).toEqual(a);
    for (let i = 1; i < a.buys.length; i++) {
      expect((a.buys[i - 1] as UpgradeSuggestion).valueScore).toBeGreaterThanOrEqual(
        (a.buys[i] as UpgradeSuggestion).valueScore,
      );
    }
  });

  it("prices override card prices; a card with no price is never bought", () => {
    const s = all[2] as Scenario;
    const first = run(s).buys[0] as UpgradeSuggestion;
    const r = suggestUpgrades(
      s.deck,
      s.collection,
      pool,
      sample.edhrec,
      sample.roles,
      new Map([[first.card.oid, null]]),
      { budgetEur: s.budget },
    );
    expect(r.buys.some((b) => b.card.oid === first.card.oid)).toBe(false);
  });

  it("a NaN, infinite or negative price is never bought", () => {
    const s = all[2] as Scenario;
    const buys = run(s).buys;
    expect(buys.length).toBeGreaterThan(2);
    const bad = [Number.NaN, Number.POSITIVE_INFINITY, -5];
    const prices = new Map(buys.slice(0, 3).map((b, i) => [b.card.oid, bad[i] as number]));
    const r = suggestUpgrades(s.deck, s.collection, pool, sample.edhrec, sample.roles, prices, {
      budgetEur: s.budget,
    });
    for (const b of r.buys) {
      expect(prices.has(b.card.oid)).toBe(false);
      expect(Number.isFinite(b.eur) && b.eur >= 0).toBe(true);
    }
    expect(Number.isFinite(r.totalEur)).toBe(true);
    expect(r.totalEur).toBeLessThanOrEqual(s.budget + 1e-9);
  });

  it("a partner pair merges both commanders' EDHREC pages", () => {
    const a = commander("Partner A", "U");
    const b = commander("Partner B", "B");
    const x = mk({ name: "Only A Likes", ci: "U", eur: 1 });
    const y = mk({ name: "Only B Likes", ci: "B", eur: 1 });
    const junk = Array.from({ length: 30 }, (_, i) => mk({ name: `Junk ${i}`, ci: "" }));
    const world = [a, b, x, y, ...junk, ...basics()];
    const edhrec = {
      commanders: {
        [a.oid]: { cards: [[x.oid, 90, 0.5]] },
        [b.oid]: { cards: [[y.oid, 90, 0.5]] },
      },
    } as unknown as typeof sample.edhrec;
    const own = junk.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck([a, b], own, world, edhrec, {}, {}, { seed: 1 });
    expect(deck.picks.some((p) => p.card.oid === x.oid || p.card.oid === y.oid)).toBe(false);
    const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 10, minGain: 0.1 });
    expect(new Set(r.buys.map((q) => q.card.oid))).toEqual(new Set([x.oid, y.oid]));
  });

  it("a cached pair page is used for two commanders, in either order, instead of the singles", () => {
    const a = commander("Partner A", "U");
    const b = commander("Partner B", "B");
    const x = mk({ name: "Only A Likes", ci: "U", eur: 1 });
    const z = mk({ name: "Only The Pair Likes", ci: "B", eur: 1 });
    const junk = Array.from({ length: 30 }, (_, i) => mk({ name: `Junk ${i}`, ci: "" }));
    const world = [a, b, x, z, ...junk, ...basics()];
    const key = [a.oid, b.oid].sort().join("+");
    const edhrec = {
      commanders: {
        [a.oid]: { cards: [[x.oid, 90, 0.5]] },
        [key]: { cards: [[z.oid, 90, 0.5]] },
      },
    } as unknown as typeof sample.edhrec;
    const own = junk.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck([b, a], own, world, { commanders: {} }, {}, {}, { seed: 1 });
    const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 10, minGain: 0.1 });
    expect(r.buys.map((q) => q.card.oid)).toEqual([z.oid]);
  });

  it("never suggests excluded cards", () => {
    const s = all[0] as Scenario;
    const first = run(s).buys[0] as UpgradeSuggestion;
    const r = run(s, { exclude: [first.card.oid] });
    expect(r.buys.some((b) => b.card.oid === first.card.oid)).toBe(false);
  });

  // Runs the upgrader on 24 decks: allow for a loaded machine.
  it("picks beat a random baseline on value over >= 20 scenarios", { timeout: 30_000 }, () => {
    // Held-out measure: the ranker scores inclusion, synergy and role need; this judges on raw inclusion
    // gain per price only, so a pass is not the ranker agreeing with itself.
    const meta = (oid: string, cmd: CompactCard) => {
      const e = sample.edhrec.commanders[cmd.oid]?.cards.find((c) => c[0] === oid);
      return { inc: e?.[1] ?? 0 };
    };
    const value = (s: Scenario, x: { card: CompactCard; out: CompactCard; eur: number }) => {
      const a = meta(x.card.oid, s.cmd);
      const b = meta(x.out.oid, s.cmd);
      return (a.inc - b.inc) / (1 + x.eur / 10);
    };
    let wins = 0;
    let used = 0;
    for (const s of all) {
      const r = run(s, { maxFreeSwaps: 0 });
      if (r.buys.length === 0) continue;
      used += 1;
      const mine =
        r.buys.reduce(
          (n, x) => n + value(s, { card: x.card, out: x.replaces as CompactCard, eur: x.eur }),
          0,
        ) / r.buys.length;
      const have = new Set(s.deck.picks.map((p) => p.card.oid));
      const owned = new Set(s.collection.map((c) => c.oid));
      const cand = (sample.edhrec.commanders[s.cmd.oid]?.cards ?? [])
        .map(([o]) => pool.find((c) => c.oid === o))
        .filter(
          (c): c is CompactCard =>
            !!c &&
            !have.has(c.oid) &&
            !owned.has(c.oid) &&
            !isLand(c) &&
            c.eur !== null &&
            c.eur <= s.budget &&
            c.leg.commander === "legal" &&
            isSubsetIdentity(c.ci, s.deck.colourIdentity),
        );
      const outs = s.deck.picks.filter((p) => !p.land && !isLand(p.card)).map((p) => p.card);
      const rand = rng(s.seed);
      let base = 0;
      const draws = 20;
      for (let d = 0; d < draws; d++) {
        let sum = 0;
        for (let k = 0; k < r.buys.length; k++) {
          const c = cand[Math.floor(rand() * cand.length)] as CompactCard;
          const o = outs[Math.floor(rand() * outs.length)] as CompactCard;
          sum += value(s, { card: c, out: o, eur: c.eur ?? 0 });
        }
        base += sum / r.buys.length;
      }
      base /= draws;
      if (mine > base) wins += 1;
    }
    expect(used).toBeGreaterThanOrEqual(20);
    expect(wins).toBe(used);
  });
});

describe("exports", () => {
  const sol = mk({ name: "Sol Ring", eur: 1.5 });
  const dfc = mk({ name: 'Delver of Secrets // Insectile Aberration, "the" Test', eur: 2 });
  const list: UpgradeSuggestion[] = [
    {
      card: sol,
      replaces: mk({ name: "Filler" }),
      valueScore: 12.5,
      gain: 0.5,
      reasons: [],
      eur: 1.5,
      inclusion: 90,
      synergy: 0.1,
    },
    { card: dfc, valueScore: 3, gain: 0.1, reasons: [], eur: 2, inclusion: 40, synergy: 0 },
  ];

  it("Cardmarket Wants: one '<qty> <name>' line per card, full double-faced name", () => {
    expect(toCardmarketWants(list)).toBe(`1 Sol Ring\n1 ${dfc.name}\n`);
    expect(toCardmarketWants([{ card: sol, qty: 3 }])).toBe("3 Sol Ring\n");
    expect(toCardmarketWants([])).toBe("");
  });

  it("CSV: header, RFC 4180 quoting and CRLF, two decimals", () => {
    expect(toCsv(list)).toBe(
      [
        "quantity,name,eur,replaces,valueScore,inclusion",
        "1,Sol Ring,1.50,Filler,12.5,90",
        '1,"Delver of Secrets // Insectile Aberration, ""the"" Test",2.00,,3,40',
        "",
      ].join("\r\n"),
    );
  });
});
