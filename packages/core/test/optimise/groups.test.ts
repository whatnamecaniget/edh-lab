import { describe, expect, it } from "vitest";
import { type BuiltDeck, buildDeck } from "../../src/build/index.ts";
import type { CompactCard } from "../../src/card.ts";
import { isSubsetIdentity } from "../../src/colour.ts";
import type { DeckEntry } from "../../src/deck.ts";
import { deckKey, proposeVariants } from "../../src/optimise/candidates.ts";
import {
  type GroupContext,
  groupSwaps,
  MAX_GROUP_SWAPS,
  proposeGroupVariants,
  SWAP_ROLES,
  swapRoleOf,
} from "../../src/optimise/groups.ts";
import type { VariantSwap } from "../../src/optimise/types.ts";
import type { OwnedCard } from "../../src/rank/types.ts";
import { basics, loadSample, mk, rng } from "../build/fixtures.ts";

const sample = loadSample();
const pool = [...sample.cards, ...basics().filter((b) => !sample.byName.has(b.name))];

interface Scenario {
  name: string;
  deck: BuiltDeck;
  ctx: GroupContext;
}

function scenarios(): Scenario[] {
  const out: Scenario[] = [];
  let seed = 1200;
  for (const oid of Object.keys(sample.edhrec.commanders).sort()) {
    const cmd = sample.cards.find((c) => c.oid === oid) as CompactCard;
    const list = sample.edhrec.commanders[oid]?.cards ?? [];
    for (const [share, budget] of [
      [0.5, 60],
      [0.15, 30],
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
const proposals = all.map((s) => ({ s, r: proposeGroupVariants(s.deck, s.ctx) }));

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

const swapKey = (x: VariantSwap): string => `${x.out.oid}>${x.in.oid}`;

describe("proposeGroupVariants", () => {
  it("has real-data scenarios with several role groups and an all-groups variant", () => {
    expect(all.length).toBeGreaterThanOrEqual(10);
    const multi = proposals.filter(({ r }) => r.variants.filter((v) => v.group !== "all").length >= 2);
    expect(multi.length).toBeGreaterThanOrEqual(5);
    for (const { r } of multi) expect(r.variants.at(-1)?.group).toBe("all");
  });

  it("CR 903.4 / CR 903.5b: every group variant is legal in colour identity, singleton, commanders untouched", () => {
    for (const { s, r } of proposals) {
      const baseErrors = s.deck.validation.errors.map((e) => e.code);
      for (const v of r.variants) {
        const tag = `${s.name} ${v.id}`;
        expect(
          v.commanders.map((c) => c.oid),
          tag,
        ).toEqual(s.deck.commanders.map((c) => c.oid));
        if (s.deck.validation.ok) expect(v.validation.ok, tag).toBe(true);
        expect(v.validation.errors.length).toBeLessThanOrEqual(baseErrors.length);
        for (const e of v.validation.errors) expect(baseErrors).toContain(e.code);
        expect(v.validation.stats.total).toBe(s.deck.validation.stats.total);
        const added = minus(v.cards, r.baseline.cards);
        expect(added, tag).toBe(minus(r.baseline.cards, v.cards));
        expect(added, tag).toBe(v.swaps.length);
        const seen = new Set<string>();
        for (const e of v.cards) {
          if (!/Basic/.test(e.card.type)) {
            expect(e.qty, `${tag} ${e.card.name}`).toBe(1);
            expect(seen.has(e.card.oid), `${tag} ${e.card.name}`).toBe(false);
          }
          seen.add(e.card.oid);
        }
        for (const x of v.swaps) {
          expect(isSubsetIdentity(x.in.ci, s.deck.colourIdentity), tag).toBe(true);
          expect(x.in.leg.commander).toBe("legal");
          expect(s.deck.commanders.some((c) => c.oid === x.out.oid)).toBe(false);
        }
        expect(v.key).toBe(deckKey({ commanders: v.commanders, cards: v.cards }));
      }
    }
  });

  it("role groups never share a swap; each holds at most 8 swaps whose incoming card has its role", () => {
    for (const { s, r } of proposals) {
      const groups = r.variants.filter((v) => v.group !== "all");
      const ins = groups.flatMap((v) => v.swaps.map((x) => x.in.oid));
      const outs = groups.flatMap((v) => v.swaps.map((x) => x.out.oid));
      expect(new Set(ins).size, s.name).toBe(ins.length);
      expect(new Set(outs).size, s.name).toBe(outs.length);
      expect(new Set(groups.map((v) => v.group)).size).toBe(groups.length);
      for (const v of groups) {
        expect(v.swaps.length).toBeGreaterThan(0);
        expect(v.swaps.length).toBeLessThanOrEqual(MAX_GROUP_SWAPS);
        for (const x of v.swaps) expect(swapRoleOf(x.in, s.ctx.roles), s.name).toBe(v.group);
      }
      const allV = r.variants.find((v) => v.group === "all");
      if (allV) {
        expect(groups.length).toBeGreaterThanOrEqual(2);
        expect(allV.swaps.map(swapKey).sort()).toEqual(groups.flatMap((v) => v.swaps.map(swapKey)).sort());
      }
      expect(new Set(r.variants.map((v) => v.key)).size).toBe(r.variants.length);
      expect(r.variants.map((v) => v.key)).not.toContain(r.baseline.key);
    }
  });

  it("every variant names the role it tests and carries the swaps' reasons", () => {
    const order = [...SWAP_ROLES, "all"];
    for (const { r } of proposals) {
      const groups = r.variants.map((v) => v.group);
      expect(groups).toEqual([...groups].sort((a, b) => order.indexOf(a) - order.indexOf(b)));
      for (const v of r.variants) {
        expect(order).toContain(v.group);
        expect(v.id).toBe(v.group);
        expect(v.label).toMatch(
          v.group === "all" ? /all/i : new RegExp(v.group === "other" ? "other" : v.group, "i"),
        );
        expect(v.label).toContain(String(v.swaps.length));
        for (const x of v.swaps) expect(x.reasons.length).toBeGreaterThan(0);
      }
    }
  });

  // Runs the upgrader over every scenario: allow for a loaded machine (T-149).
  it("uses the upgrader's swap list (proposeVariants' swaps) and takes owned cards first in each group", {
    timeout: 30_000,
  }, () => {
    for (const { s, r } of proposals) {
      const single = proposeVariants(
        s.deck,
        { ...s.ctx, swapsPerVariant: 1, upgrade: { maxFreeSwaps: 32, maxBuys: 32, ...s.ctx.upgrade } },
        Number.POSITIVE_INFINITY,
      );
      const known = new Set(single.variants.flatMap((v) => v.swaps.map(swapKey)));
      for (const v of r.variants) {
        for (const x of v.swaps) expect(known.has(swapKey(x)), s.name).toBe(true);
        // Owned swaps come first; a buy is only used when the role has no owned swap left over.
        const firstBuy = v.swaps.findIndex((x) => !x.owned);
        if (firstBuy >= 0) expect(v.swaps.slice(firstBuy).every((x) => !x.owned)).toBe(true);
        if (v.group !== "all" && v.swaps.some((x) => !x.owned)) {
          const ownedOfRole = single.variants
            .flatMap((u) => u.swaps)
            .filter((x) => x.owned && swapRoleOf(x.in, s.ctx.roles) === v.group);
          const usedIn = new Set(v.swaps.map((x) => x.in.oid));
          for (const x of ownedOfRole) expect(usedIn.has(x.in.oid), s.name).toBe(true);
        }
        const cost = v.swaps.filter((x) => !x.owned).reduce((n, x) => n + x.eur, 0);
        expect(v.costEur).toBeCloseTo(cost, 2);
      }
    }
  });

  it("is deterministic", () => {
    for (const s of all.slice(0, 4)) {
      expect(proposeGroupVariants(s.deck, s.ctx)).toEqual(proposeGroupVariants(s.deck, s.ctx));
    }
  });

  it("maxSwaps lowers the per-group cap (never above 8)", () => {
    const s = proposals.find(({ r }) => r.variants.some((v) => v.group !== "all" && v.swaps.length >= 3))?.s;
    expect(s).toBeDefined();
    const sc = s as Scenario;
    for (const v of proposeGroupVariants(sc.deck, { ...sc.ctx, maxSwaps: 2 }).variants) {
      if (v.group !== "all") expect(v.swaps.length).toBeLessThanOrEqual(2);
    }
    for (const v of proposeGroupVariants(sc.deck, { ...sc.ctx, maxSwaps: 50 }).variants) {
      if (v.group !== "all") expect(v.swaps.length).toBeLessThanOrEqual(MAX_GROUP_SWAPS);
    }
  });

  it("a deck with nothing to upgrade gets no variants", () => {
    const cmd = mk({ name: "Lonely Commander", ci: "U", type: "Legendary Creature — Human" });
    const deck = buildDeck(cmd, [], [cmd, ...basics()], { commanders: {} }, {}, {}, { seed: 1 });
    const r = proposeGroupVariants(deck, {
      collection: [],
      cards: [cmd, ...basics()],
      edhrec: { commanders: {} },
      roles: {},
    });
    expect(r.variants).toEqual([]);
    expect(r.baseline.key).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("swapRoleOf", () => {
  const roles = {
    ramp: ["r"],
    "mana-rock": ["rock"],
    removal: ["k", "rk"],
    draw: ["d", "kd"],
    "card-advantage": ["ca"],
    boardwipe: ["w"],
  };
  it("reads the builder's role tags; a card in several roles goes to the first of ramp, removal, draw", () => {
    expect(swapRoleOf({ oid: "r" }, roles)).toBe("ramp");
    expect(swapRoleOf({ oid: "rock" }, roles)).toBe("ramp");
    expect(swapRoleOf({ oid: "k" }, roles)).toBe("removal");
    expect(swapRoleOf({ oid: "d" }, roles)).toBe("draw");
    expect(swapRoleOf({ oid: "ca" }, roles)).toBe("draw");
    expect(swapRoleOf({ oid: "kd" }, { ...roles, removal: ["kd"] })).toBe("removal");
    expect(swapRoleOf({ oid: "w" }, roles)).toBe("other");
    expect(swapRoleOf({ oid: "zzz" }, roles)).toBe("other");
  });
  it("custom role tags replace the defaults for their role", () => {
    expect(swapRoleOf({ oid: "w" }, roles, { removal: ["removal", "boardwipe"] })).toBe("removal");
    expect(swapRoleOf({ oid: "rock" }, roles, { ramp: ["ramp"] })).toBe("other");
  });
});

describe("groupSwaps", () => {
  const card = (oid: string): CompactCard => mk({ name: oid, ci: "U", type: "Instant" });
  const swap = (inName: string, owned: boolean, valueScore: number): VariantSwap => ({
    in: { ...card(inName), oid: inName },
    out: { ...card(`out-${inName}`), oid: `out-${inName}` },
    eur: owned ? 0 : 1,
    owned,
    valueScore,
    gain: valueScore / 100,
    reasons: ["x"],
  });
  const roles = { ramp: Array.from({ length: 12 }, (_, i) => `r${i}`), removal: ["k0"] };

  it("partitions by role, owned first then best value, capped per group; leftovers are dropped", () => {
    const swaps = [
      ...Array.from({ length: 10 }, (_, i) => swap(`r${i}`, i < 7, 100 - i)),
      swap("k0", false, 5),
      swap("o0", true, 1),
    ];
    const g = groupSwaps(swaps, roles);
    expect(Object.keys(g)).toEqual([...SWAP_ROLES]);
    expect(g.ramp.map((x) => x.in.oid)).toEqual(["r0", "r1", "r2", "r3", "r4", "r5", "r6", "r7"]);
    expect(g.removal.map((x) => x.in.oid)).toEqual(["k0"]);
    expect(g.draw).toEqual([]);
    expect(g.other.map((x) => x.in.oid)).toEqual(["o0"]);
    // Owned beat buys even with a lower value score.
    const mixed = groupSwaps([swap("r0", false, 90), swap("r1", true, 10)], roles, { maxSwaps: 1 });
    expect(mixed.ramp.map((x) => x.in.oid)).toEqual(["r1"]);
  });

  it("is independent of input order (ties break on card names)", () => {
    const swaps = [swap("r1", false, 50), swap("r0", false, 50), swap("r2", true, 10)];
    expect(groupSwaps(swaps, roles)).toEqual(groupSwaps([...swaps].reverse(), roles));
    expect(groupSwaps(swaps, roles).ramp.map((x) => x.in.oid)).toEqual(["r2", "r0", "r1"]);
  });
});
