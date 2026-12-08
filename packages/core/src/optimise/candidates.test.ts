import { describe, expect, it } from "vitest";
import { basics, loadSample, mk, rng } from "../../test/build/fixtures.ts";
import { type BuiltDeck, buildDeck } from "../build/index.ts";
import type { CompactCard } from "../card.ts";
import { isSubsetIdentity } from "../colour.ts";
import type { DeckEntry } from "../deck.ts";
import type { OwnedCard } from "../rank/types.ts";
import { suggestUpgrades } from "../upgrade/upgrade.ts";
import { deckKey, proposeVariants } from "./candidates.ts";
import type { VariantContext } from "./types.ts";

describe("deckKey", () => {
  const cmd = { oid: "cmd-1" };
  const list = [
    { oid: "a", qty: 1 },
    { oid: "b", qty: 1 },
    { oid: "c", qty: 1 },
    { oid: "island", qty: 30 },
  ];

  it("deckKey: 16 lowercase hex characters, the same for the same list", () => {
    const k = deckKey({ commanders: [cmd], cards: list });
    expect(k).toMatch(/^[0-9a-f]{16}$/);
    expect(deckKey({ commanders: [cmd], cards: list.map((e) => ({ ...e })) })).toBe(k);
  });

  it("deckKey: order-independent (cards, commanders) and entry-shape-independent", () => {
    const k = deckKey({ commanders: [{ oid: "p1" }, { oid: "p2" }], cards: list });
    expect(deckKey({ commanders: [{ oid: "p2" }, { oid: "p1" }], cards: [...list].reverse() })).toBe(k);
    const asEntries = list.map((e) => ({ card: { oid: e.oid }, qty: e.qty }));
    expect(deckKey({ commanders: [{ oid: "p1" }, { oid: "p2" }], cards: asEntries })).toBe(k);
    // Split entries of one card sum.
    const split = [...list.slice(0, 3), { oid: "island", qty: 10 }, { oid: "island", qty: 20 }];
    expect(deckKey({ commanders: [{ oid: "p2" }, { oid: "p1" }], cards: split })).toBe(k);
  });

  it("deckKey: changes with any card change", () => {
    const k = deckKey({ commanders: [cmd], cards: list });
    const keys = [
      deckKey({ commanders: [cmd], cards: [...list.slice(1), { oid: "d", qty: 1 }] }),
      deckKey({ commanders: [cmd], cards: list.slice(1) }),
      deckKey({ commanders: [cmd], cards: [...list.slice(0, 3), { oid: "island", qty: 29 }] }),
      deckKey({ commanders: [{ oid: "cmd-2" }], cards: list }),
      deckKey({ commanders: [cmd, { oid: "a" }], cards: list.slice(1) }),
      deckKey({ commanders: [cmd], cards: list, companion: { oid: "lurrus" } }),
      deckKey({ commanders: [cmd], cards: list, unmatched: [{ name: "Unknown Card", qty: 1 }] }),
    ];
    for (const x of keys) expect(x).not.toBe(k);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("deckKey: a commander is not the same as that card in the 99", () => {
    const a = deckKey({ commanders: [{ oid: "x" }], cards: [{ oid: "y", qty: 1 }] });
    const b = deckKey({ commanders: [{ oid: "y" }], cards: [{ oid: "x", qty: 1 }] });
    expect(a).not.toBe(b);
  });

  it("deckKey: unmatched names ignore case, order and outer spaces", () => {
    const a = deckKey({
      commanders: [cmd],
      cards: list,
      unmatched: [
        { name: "Foo", qty: 1 },
        { name: "Bar", qty: 2 },
      ],
    });
    const b = deckKey({
      commanders: [cmd],
      cards: list,
      unmatched: [
        { name: " bar", qty: 2 },
        { name: "FOO", qty: 1 },
      ],
    });
    expect(a).toBe(b);
  });

  it("deckKey: 2,000 one-card variants of a deck get 2,000 different keys", () => {
    const keys = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      keys.add(deckKey({ commanders: [cmd], cards: [...list.slice(1), { oid: `card-${i}`, qty: 1 }] }));
    }
    expect(keys.size).toBe(2000);
  });
});

const sample = loadSample();
const pool = [...sample.cards, ...basics().filter((b) => !sample.byName.has(b.name))];

interface Scenario {
  name: string;
  deck: BuiltDeck;
  ctx: VariantContext;
}

function scenarios(): Scenario[] {
  const out: Scenario[] = [];
  let seed = 900;
  for (const oid of Object.keys(sample.edhrec.commanders).sort()) {
    const cmd = sample.cards.find((c) => c.oid === oid) as CompactCard;
    const list = sample.edhrec.commanders[oid]?.cards ?? [];
    for (const [share, budget] of [
      [0.5, 40],
      [0.15, 20],
    ] as const) {
      seed += 1;
      const rand = rng(seed);
      const collection: OwnedCard[] = list.filter(() => rand() < share).map(([o]) => ({ oid: o, qty: 1 }));
      const deck = buildDeck(cmd, collection, pool, sample.edhrec, sample.roles, {}, { seed });
      out.push({
        name: `${cmd.name} ${share} ${budget}`,
        deck,
        ctx: {
          collection,
          cards: pool,
          edhrec: sample.edhrec,
          roles: sample.roles,
          upgrade: { budgetEur: budget },
        },
      });
    }
  }
  return out;
}

const all = scenarios();

/** Cards in `a` not in `b`, counting copies. */
function minus(a: readonly DeckEntry[], b: readonly DeckEntry[]): number {
  const n = new Map<string, number>();
  for (const e of b) n.set(e.card.oid, (n.get(e.card.oid) ?? 0) + e.qty);
  let out = 0;
  for (const e of a) {
    const have = n.get(e.card.oid) ?? 0;
    out += Math.max(0, e.qty - have);
    n.set(e.card.oid, Math.max(0, have - e.qty));
  }
  return out;
}

describe("proposeVariants", () => {
  it("has real-data scenarios with variants", () => {
    expect(all.length).toBeGreaterThanOrEqual(10);
    const n = all.reduce((s, x) => s + proposeVariants(x.deck, x.ctx, 3).variants.length, 0);
    expect(n).toBeGreaterThanOrEqual(20);
  });

  it("CR 903.4 / 903.5b / 903.3: every variant validates, keeps the commander and identity, and differs by <= 5 cards", () => {
    for (const s of all) {
      const r = proposeVariants(s.deck, s.ctx, 4);
      const baseErrors = s.deck.validation.errors.map((e) => e.code);
      for (const v of r.variants) {
        expect(
          v.commanders.map((c) => c.oid),
          s.name,
        ).toEqual(s.deck.commanders.map((c) => c.oid));
        if (s.deck.validation.ok) expect(v.validation.ok, `${s.name} ${v.id}`).toBe(true);
        expect(v.validation.errors.length).toBeLessThanOrEqual(baseErrors.length);
        for (const e of v.validation.errors) expect(baseErrors).toContain(e.code);
        expect(v.validation.stats.total).toBe(s.deck.validation.stats.total);
        const added = minus(v.cards, r.baseline.cards);
        const removed = minus(r.baseline.cards, v.cards);
        expect(added).toBe(removed);
        expect(added).toBeGreaterThan(0);
        expect(added).toBeLessThanOrEqual(5);
        expect(v.swaps.length).toBe(added);
        for (const x of v.swaps) {
          expect(isSubsetIdentity(x.in.ci, s.deck.colourIdentity)).toBe(true);
          expect(x.in.leg.commander).toBe("legal");
          expect(s.deck.commanders.some((c) => c.oid === x.out.oid)).toBe(false);
        }
      }
    }
  });

  // Runs the upgrader over every scenario: allow for a loaded machine (T-149).
  it("variants are distinct, differ from the baseline, are at most k and ranked by expected value", {
    timeout: 30_000,
  }, () => {
    for (const s of all) {
      for (const k of [1, 2, 5]) {
        const r = proposeVariants(s.deck, s.ctx, k);
        expect(r.variants.length).toBeLessThanOrEqual(k);
        const keys = r.variants.map((v) => v.key);
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys).not.toContain(r.baseline.key);
        expect(r.variants.map((v) => v.id)).toEqual(r.variants.map((_, i) => `v${i + 1}`));
        for (let i = 1; i < r.variants.length; i++) {
          expect(r.variants[i - 1]?.expectedValue).toBeGreaterThanOrEqual(
            r.variants[i]?.expectedValue as number,
          );
        }
      }
    }
  });

  it("keys match deckKey of the lists and the baseline key is the built deck's", () => {
    const s = all[0] as Scenario;
    const r = proposeVariants(s.deck, s.ctx, 3);
    expect(r.baseline.key).toBe(
      deckKey({
        commanders: s.deck.commanders,
        cards: s.deck.picks.map((p) => ({ card: p.card, qty: p.qty })),
      }),
    );
    for (const v of r.variants) expect(v.key).toBe(deckKey({ commanders: v.commanders, cards: v.cards }));
  });

  it("owned cards first, then buys: no buy is used while an owned swap is left out; cost counts buys only", () => {
    for (const s of all) {
      const up = suggestUpgrades(
        s.deck,
        s.ctx.collection,
        s.ctx.cards,
        s.ctx.edhrec,
        s.ctx.roles,
        new Map(),
        s.ctx.upgrade,
      );
      const r = proposeVariants(s.deck, s.ctx, 3);
      const used = r.variants.flatMap((v) => v.swaps);
      if (used.some((x) => !x.owned)) {
        const usedIn = new Set(used.map((x) => x.in.oid));
        for (const f of up.freeSwaps) expect(usedIn.has(f.card.oid), s.name).toBe(true);
      }
      for (const v of r.variants) {
        const cost = v.swaps.filter((x) => !x.owned).reduce((n, x) => n + x.eur, 0);
        expect(v.costEur).toBeCloseTo(cost, 2);
        for (const x of v.swaps) if (x.owned) expect(x.eur).toBe(0);
      }
    }
  });

  it("swapsPerVariant bounds the swap set and is capped at 5", () => {
    const s = all.find((x) => proposeVariants(x.deck, x.ctx, 3).variants.length === 3) as Scenario;
    expect(s).toBeDefined();
    for (const v of proposeVariants(s.deck, { ...s.ctx, swapsPerVariant: 2 }, 3).variants) {
      expect(v.swaps.length).toBeLessThanOrEqual(2);
    }
    for (const v of proposeVariants(s.deck, { ...s.ctx, swapsPerVariant: 9 }, 3).variants) {
      expect(v.swaps.length).toBeLessThanOrEqual(5);
    }
  });

  it("k = Infinity gives every disjoint group of the upgrader's swaps", () => {
    const s = all[0] as Scenario;
    const up = suggestUpgrades(
      s.deck,
      s.ctx.collection,
      s.ctx.cards,
      s.ctx.edhrec,
      s.ctx.roles,
      new Map(),
      s.ctx.upgrade,
    );
    const swaps = up.freeSwaps.length + up.buys.length;
    const r = proposeVariants(s.deck, s.ctx, Number.POSITIVE_INFINITY);
    expect(r.variants.length).toBe(Math.ceil(swaps / 5));
    expect(r.variants.reduce((n, v) => n + v.swaps.length, 0)).toBe(swaps);
    expect(proposeVariants(s.deck, s.ctx, Number.NaN).variants).toEqual([]);
  });

  it("is deterministic; k of 0 gives no variants", () => {
    const s = all[1] as Scenario;
    expect(proposeVariants(s.deck, s.ctx, 3)).toEqual(proposeVariants(s.deck, s.ctx, 3));
    expect(proposeVariants(s.deck, s.ctx, 0).variants).toEqual([]);
  });

  it("a deck with nothing to upgrade gets no variants", () => {
    const cmd = mk({ name: "Lonely Commander", ci: "U", type: "Legendary Creature — Human" });
    const deck = buildDeck(cmd, [], [cmd, ...basics()], { commanders: {} }, {}, {}, { seed: 1 });
    const r = proposeVariants(
      deck,
      { collection: [], cards: [cmd, ...basics()], edhrec: { commanders: {} }, roles: {} },
      3,
    );
    expect(r.variants).toEqual([]);
    expect(r.baseline.key).toMatch(/^[0-9a-f]{16}$/);
  });
});
