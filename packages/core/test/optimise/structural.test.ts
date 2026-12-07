import { describe, expect, it } from "vitest";
import { addCard, type BuiltDeck, buildDeck, removeCard } from "../../src/build/index.ts";
import type { CompactCard } from "../../src/card.ts";
import { isBasicLand, isLand } from "../../src/card-helpers.ts";
import { isSubsetIdentity } from "../../src/colour.ts";
import type { DeckEntry } from "../../src/deck.ts";
import { deckKey } from "../../src/optimise/candidates.ts";
import {
  basicColoursToAdd,
  LAND_STEP,
  proposeStructuralVariants,
  ROLE_STEP,
  STRUCTURAL_GROUPS,
  type StructuralContext,
  structuralCounts,
} from "../../src/optimise/structural.ts";
import type { OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { basics, loadSample, mk, rng } from "../build/fixtures.ts";

const sample = loadSample();
const pool = [...sample.cards, ...basics().filter((b) => !sample.byName.has(b.name))];

interface Scenario {
  name: string;
  deck: BuiltDeck;
  ctx: StructuralContext;
}

function scenarios(): Scenario[] {
  const out: Scenario[] = [];
  let seed = 2100;
  for (const oid of Object.keys(sample.edhrec.commanders).sort()) {
    const cmd = sample.cards.find((c) => c.oid === oid) as CompactCard;
    const list = sample.edhrec.commanders[oid]?.cards ?? [];
    for (const share of [0.5, 0.15]) {
      seed += 1;
      const rand = rng(seed);
      const collection: OwnedCard[] = list.filter(() => rand() < share).map(([o]) => ({ oid: o, qty: 1 }));
      const deck = buildDeck(cmd, collection, pool, sample.edhrec, sample.roles, {}, { seed });
      out.push({
        name: `${cmd.name} ${share}`,
        deck,
        ctx: { collection, cards: pool, edhrec: sample.edhrec, roles: sample.roles },
      });
    }
  }
  return out;
}

const all = scenarios();
const proposals = all.map((s) => ({ s, r: proposeStructuralVariants(s.deck, s.ctx) }));

const total = (cards: readonly DeckEntry[]): number => cards.reduce((n, e) => n + e.qty, 0);

describe("proposeStructuralVariants", () => {
  it("has real-data scenarios with every land and role variant", () => {
    expect(all.length).toBeGreaterThanOrEqual(10);
    const full = proposals.filter(({ r }) => r.variants.length === STRUCTURAL_GROUPS.length);
    expect(full.length).toBeGreaterThanOrEqual(5);
    for (const { r } of proposals) {
      const groups = r.variants.map((v) => v.group);
      expect(groups).toEqual(STRUCTURAL_GROUPS.filter((g) => groups.includes(g)));
      expect(groups).toContain("lands-2");
      expect(groups).toContain("lands+2");
    }
  });

  it("CR 903.4 / CR 903.5b / CR 903.1: every variant is a legal 100-card deck in identity, singleton except basics, commanders untouched", () => {
    for (const { s, r } of proposals) {
      const baseErrors = s.deck.validation.errors.map((e) => e.code);
      for (const v of r.variants) {
        const tag = `${s.name} ${v.group}`;
        expect(
          v.commanders.map((c) => c.oid),
          tag,
        ).toEqual(s.deck.commanders.map((c) => c.oid));
        if (s.deck.validation.ok) expect(v.validation.ok, tag).toBe(true);
        expect(v.validation.errors.length, tag).toBeLessThanOrEqual(baseErrors.length);
        for (const e of v.validation.errors) expect(baseErrors, tag).toContain(e.code);
        expect(v.validation.stats.total, tag).toBe(s.deck.validation.stats.total);
        expect(v.commanders.length + total(v.cards), tag).toBe(100);
        const seen = new Set<string>();
        for (const e of v.cards) {
          expect(seen.has(e.card.oid), `${tag} ${e.card.name}`).toBe(false);
          seen.add(e.card.oid);
          if (!isBasicLand(e.card)) expect(e.qty, `${tag} ${e.card.name}`).toBe(1);
        }
        for (const x of v.swaps) {
          expect(isSubsetIdentity(x.in.ci, s.deck.colourIdentity), tag).toBe(true);
          expect(x.in.leg.commander, tag).toBe("legal");
          expect(s.deck.commanders.some((c) => c.oid === x.out.oid || c.oid === x.in.oid)).toBe(false);
          expect(x.reasons.length, tag).toBeGreaterThan(0);
        }
        expect(v.key).toBe(deckKey({ commanders: v.commanders, cards: v.cards }));
      }
      expect(new Set(r.variants.map((v) => v.key)).size).toBe(r.variants.length);
      expect(r.variants.map((v) => v.key)).not.toContain(r.baseline.key);
    }
  });

  it("land variants move only the land count by 2; role variants move only their role by 3", () => {
    for (const { s, r } of proposals) {
      const base = structuralCounts(r.baseline.cards, s.ctx.roles);
      for (const v of r.variants) {
        const tag = `${s.name} ${v.group}`;
        const after = structuralCounts(v.cards, s.ctx.roles);
        const m = /^(lands|ramp|removal|draw)([+-])(\d)$/.exec(v.group);
        expect(m, tag).not.toBeNull();
        const [, what, sign, n] = m as RegExpExecArray;
        expect(Number(n)).toBe(what === "lands" ? LAND_STEP : ROLE_STEP);
        const delta = (sign === "+" ? 1 : -1) * Number(n);
        for (const key of ["lands", "ramp", "removal", "draw"] as const) {
          expect(after[key] - base[key], `${tag} ${key}`).toBe(key === what ? delta : 0);
        }
        expect(v.swaps.length, tag).toBe(Number(n));
        expect(v.label, tag).toContain(
          `${base[what as keyof typeof base]} to ${after[what as keyof typeof after]}`,
        );
      }
    }
  });

  it("lands+2 adds basics and cuts spells with no role; lands-2 cuts lands and adds spells with no role", () => {
    for (const { s, r } of proposals) {
      for (const v of r.variants) {
        if (v.group === "lands+2") {
          for (const x of v.swaps) {
            expect(isBasicLand(x.in), s.name).toBe(true);
            expect(isLand(x.out), s.name).toBe(false);
          }
        }
        if (v.group === "lands-2") {
          for (const x of v.swaps) {
            expect(isLand(x.out), s.name).toBe(true);
            expect(isLand(x.in), s.name).toBe(false);
          }
        }
      }
    }
  });

  it("adds owned cards before buys and never adds a Game Changer", () => {
    for (const { s, r } of proposals) {
      const owned = new Set((s.ctx.collection ?? []).map((c) => c.oid));
      for (const v of r.variants) {
        const ins = v.swaps.filter((x) => !isBasicLand(x.in));
        const firstBuy = ins.findIndex((x) => !owned.has(x.in.oid));
        if (firstBuy >= 0)
          expect(
            ins.slice(firstBuy).every((x) => !owned.has(x.in.oid)),
            s.name,
          ).toBe(true);
        for (const x of ins) {
          expect(x.in.gc ?? false).toBe(false);
          expect(x.owned).toBe(owned.has(x.in.oid));
        }
        expect(v.costEur).toBeCloseTo(
          v.swaps.filter((x) => !x.owned).reduce((n, x) => n + x.eur, 0),
          2,
        );
      }
    }
  });

  it("a budget limits the buys of each variant", () => {
    const s = all[0] as Scenario;
    const r = proposeStructuralVariants(s.deck, { ...s.ctx, collection: [], budgetEur: 1 });
    for (const v of r.variants) expect(v.costEur).toBeLessThanOrEqual(1);
  });

  it("is deterministic", () => {
    for (const s of all.slice(0, 4)) {
      expect(proposeStructuralVariants(s.deck, s.ctx)).toEqual(proposeStructuralVariants(s.deck, s.ctx));
    }
  });

  it("a deck of only basic lands gets no variants", () => {
    const cmd = mk({ name: "Lonely Commander", ci: "U", type: "Legendary Creature — Human" });
    const deck = buildDeck(cmd, [], [cmd, ...basics()], { commanders: {} }, {}, {}, { seed: 1 });
    const r = proposeStructuralVariants(deck, {
      cards: [cmd, ...basics()],
      edhrec: { commanders: {} },
      roles: {},
    });
    expect(r.variants).toEqual([]);
  });
});

describe("basics follow the coloured mana symbols of the spells", () => {
  // A WU deck whose spells are nearly all blue, with more Plains than Islands.
  const cmd = { ...mk({ name: "Test WU", ci: "WU", type: "Legendary Creature — Human" }), mc: "{W}{U}" };
  const blue = Array.from({ length: 58 }, (_, i) => ({
    ...mk({ oid: `blue${i}`, name: `Blue ${String(i).padStart(2, "0")}`, ci: "U", type: "Sorcery", mv: 2 }),
    mc: "{U}{U}",
    rank: 1000 + i,
  }));
  const white = Array.from({ length: 4 }, (_, i) => ({
    ...mk({ oid: `white${i}`, name: `White ${i}`, ci: "W", type: "Sorcery", mv: 1 }),
    mc: "{W}",
    rank: 2000 + i,
  }));
  const spare = Array.from({ length: 4 }, (_, i) => ({
    ...mk({ oid: `spare${i}`, name: `Spare ${i}`, ci: "U", type: "Instant", mv: 1 }),
    mc: "{U}",
    rank: 10 + i,
  }));
  const lands = basics();
  const plains = lands.find((b) => b.oid === "basic-W") as CompactCard;
  const island = lands.find((b) => b.oid === "basic-U") as CompactCard;
  const cards = [cmd, ...blue, ...white, ...spare, ...lands];
  const roles: RolesInput = {};
  function deckOf(): BuiltDeck {
    let d = buildDeck(cmd, [], cards, { commanders: {} }, roles, {}, { seed: 1 });
    for (const p of [...d.picks]) for (let n = 0; n < p.qty; n++) d = removeCard(d, p.card.oid);
    for (const c of [...blue, ...white]) d = addCard(d, c, roles, { source: "owned" });
    for (let n = 0; n < 20; n++) d = addCard(d, plains, roles, { source: "basic" });
    for (let n = 0; n < 17; n++) d = addCard(d, island, roles, { source: "basic" });
    return d;
  }
  const deck = deckOf();
  const ctx: StructuralContext = { cards, edhrec: { commanders: {} }, roles, collection: [] };
  const r = proposeStructuralVariants(deck, ctx);
  const qtyOf = (list: readonly DeckEntry[], oid: string): number =>
    list.filter((e) => e.card.oid === oid).reduce((n, e) => n + e.qty, 0);

  it("CR 903.1: the hand-made deck is a legal 100-card deck", () => {
    expect(deck.validation.ok).toBe(true);
    expect(1 + total(r.baseline.cards)).toBe(100);
  });

  it("lands+2 adds Islands (the costs are blue) for the weakest spells, keeping 100 cards", () => {
    const v = r.variants.find((x) => x.group === "lands+2");
    expect(v).toBeDefined();
    const cards2 = (v as NonNullable<typeof v>).cards;
    expect(1 + total(cards2)).toBe(100);
    expect(qtyOf(cards2, "basic-U")).toBe(19);
    expect(qtyOf(cards2, "basic-W")).toBe(20);
    // Weakest = least popular (no EDHREC page): the two White cards with the highest rank numbers.
    expect((v as NonNullable<typeof v>).swaps.map((x) => x.out.name).sort()).toEqual(["White 2", "White 3"]);
  });

  it("lands-2 cuts Plains (the colour in surplus) for the best spells with no role", () => {
    const v = r.variants.find((x) => x.group === "lands-2");
    expect(v).toBeDefined();
    const cards2 = (v as NonNullable<typeof v>).cards;
    expect(1 + total(cards2)).toBe(100);
    expect(qtyOf(cards2, "basic-W")).toBe(18);
    expect(qtyOf(cards2, "basic-U")).toBe(17);
    expect((v as NonNullable<typeof v>).swaps.map((x) => x.in.name)).toEqual(["Spare 0", "Spare 1"]);
  });

  it("basicColoursToAdd splits by pips net of the lands' sources; deterministic", () => {
    const list = r.baseline.cards;
    expect(basicColoursToAdd(list, "WU", 2)).toEqual(["U", "U"]);
    // Only white costs: every added basic is a Plains.
    const whiteOnly = list.filter((e) => !e.card.oid.startsWith("blue"));
    expect(basicColoursToAdd(whiteOnly, "WU", 3)).toEqual(["W", "W", "W"]);
    // Colourless identity: Wastes.
    expect(basicColoursToAdd([], "", 2)).toEqual(["C", "C"]);
    expect(basicColoursToAdd(list, "WU", 2)).toEqual(basicColoursToAdd(list, "WU", 2));
  });
});
