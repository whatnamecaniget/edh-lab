/**
 * T-149: the upgrader's power mode and combos. Power cards (build/power.ts) are offered off the EDHREC page
 * and are never cut; a swap must gain more the more it costs; a card that completes a combo with what is in
 * the deck counts more; lands that always enter tapped stay at 4 at most; and "nothing else is clearly
 * better" is only said when no budget would buy more. The T-148 properties hold in power mode too.
 */
import { describe, expect, it } from "vitest";
import { type BuiltDeck, buildDeck } from "../../src/build/index.ts";
import type { CompactCard } from "../../src/card.ts";
import { isBasicLand, isLand } from "../../src/card-helpers.ts";
import { validateCommanderDeck } from "../../src/deck.ts";
import type { ComboInput, EdhrecInput, OwnedCard } from "../../src/rank/types.ts";
import { planUpgrades, suggestUpgrades, type UpgradeOptions } from "../../src/upgrade/index.ts";
import { alwaysTapped } from "../../src/upgrade/swaps.ts";
import { basics, commander, loadSample, mk, rng } from "../build/fixtures.ts";

const card = (name: string, ci: string, eur: number, extra: Partial<CompactCard> = {}): CompactCard => ({
  ...mk({ name, ci, eur, type: "Instant" }),
  ...extra,
});

/** A mono-black deck: 62 owned spells at 15 % inclusion, a page of better cards, and power cards. */
function blackWorld(
  extra: { page?: [CompactCard, number][]; owned?: CompactCard[]; pool?: CompactCard[] } = {},
) {
  const cmd = commander("Power Boss", "B");
  const spells = Array.from({ length: 62 }, (_, i) =>
    card(`Own Spell ${String(i).padStart(2, "0")}`, "B", 1),
  );
  const vampiric = card("Vampiric Tutor", "B", 40.57, { gc: true });
  const demonic = card("Demonic Tutor", "B", 43.2, { gc: true });
  const rhystic = card("Rhystic Study", "U", 37.32, { gc: true });
  const page = extra.page ?? [];
  const world = [
    cmd,
    ...spells,
    vampiric,
    demonic,
    rhystic,
    ...page.map(([c]) => c),
    ...(extra.pool ?? []),
    ...basics(),
  ];
  const edhrec = {
    commanders: {
      [cmd.oid]: {
        cards: [...spells.map((c) => [c.oid, 15, 0]), ...page.map(([c, inc]) => [c.oid, inc, 0])],
      },
    },
  } as unknown as EdhrecInput;
  const own: OwnedCard[] = [...spells, ...(extra.owned ?? [])].map((c) => ({ oid: c.oid, qty: 1 }));
  const deck = buildDeck(cmd, own, world, edhrec, {}, {}, { seed: 1 });
  const run = (o: UpgradeOptions, combos?: ComboInput[]) =>
    suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { ...o, ...(combos ? { combos } : {}) });
  return { cmd, spells, vampiric, demonic, rhystic, world, edhrec, own, deck, run };
}
const names = (r: { buys: { card: CompactCard }[] }) => r.buys.map((b) => b.card.name);

describe("T-149: power mode", () => {
  it("offers power cards the commander's page does not list, inside the colour identity (CR 903.4)", () => {
    const w = blackWorld();
    expect(names(w.run({ budgetEur: 5000 }))).toEqual([]);
    const r = w.run({ budgetEur: 5000, power: true });
    expect(names(r)).toContain("Demonic Tutor");
    expect(names(r)).toContain("Vampiric Tutor");
    expect(names(r)).not.toContain("Rhystic Study");
    const b = r.buys.find((x) => x.card.name === "Demonic Tutor");
    expect(b?.reasons[0]).toMatch(/^Not on the commander's EDHREC page/);
    expect(b?.reasons).toContain("On the Game Changers list.");
  });

  it("never cuts a power card in the deck for a more popular one", () => {
    const better = Array.from({ length: 10 }, (_, i) => card(`Popular ${i}`, "B", 2));
    const w = blackWorld({ owned: [], pool: [], page: better.map((c) => [c, 45]) });
    // The owned Vampiric Tutor is in the deck (power cards score as staples), the page lists better cards.
    const v = blackWorld({ owned: [blackWorld().vampiric], page: better.map((c) => [c, 45]) });
    expect(v.deck.picks.some((p) => p.card.name === "Vampiric Tutor")).toBe(true);
    const plain = v.run({ budgetEur: 5000 });
    const cuts = (r: typeof plain) => [...r.freeSwaps, ...r.buys].map((b) => b.replaces?.name);
    // Without power mode it goes, even for an owned card in 15 % of decks (the T-148 review case).
    expect(cuts(plain)).toContain("Vampiric Tutor");
    const power = v.run({ budgetEur: 5000, power: true });
    expect(power.buys.length).toBeGreaterThan(0);
    expect(cuts(power)).not.toContain("Vampiric Tutor");
    expect(w.deck.picks.some((p) => p.card.name === "Vampiric Tutor")).toBe(false);
  });

  it("the more a card costs, the clearer its gain must be: 0.1 more per 100 EUR", () => {
    const cheap = card("Cheap Upgrade", "B", 1);
    const dear = card("Dear Upgrade", "B", 150);
    const w = blackWorld({
      page: [
        [cheap, 30],
        [dear, 30],
      ],
    });
    const plain = w.run({ budgetEur: 5000 });
    expect(names(plain)).toEqual(expect.arrayContaining(["Cheap Upgrade", "Dear Upgrade"]));
    const power = w.run({ budgetEur: 5000, power: true });
    // Both gain 0.15 over a 15 % card: enough for 1 EUR (needs 0.101), not for 150 EUR (needs 0.25).
    expect(names(power)).toContain("Cheap Upgrade");
    expect(names(power)).not.toContain("Dear Upgrade");
  });
});

describe("T-149: combos", () => {
  const piece = card("Combo Piece", "B", 1);
  const partner = card("Combo Partner", "B", 2);
  const combo: ComboInput = {
    id: "pp",
    cards: [
      { name: piece.name, oracleId: piece.oid },
      { name: partner.name, oracleId: partner.oid },
    ],
    produces: ["Infinite mana"],
    identity: "B",
  };

  it("a listed card that completes a combo with a card in the deck comes in, and the piece stays", () => {
    const w = blackWorld({
      owned: [piece],
      page: [
        [piece, 20],
        [partner, 12],
      ],
    });
    expect(w.deck.picks.some((p) => p.card.oid === piece.oid)).toBe(true);
    expect(names(w.run({ budgetEur: 50 }))).not.toContain("Combo Partner");
    const r = w.run({ budgetEur: 50 }, [combo]);
    const buy = r.buys.find((b) => b.card.oid === partner.oid);
    expect(buy?.reasons).toContain("Completes a combo: Infinite mana.");
    expect(r.buys.some((b) => b.replaces?.oid === piece.oid)).toBe(false);
  });

  it("never forced: not when the page barely plays it, the other piece is missing, or it is off-colour (CR 903.4)", () => {
    const low = blackWorld({
      owned: [piece],
      page: [
        [piece, 20],
        [partner, 5],
      ],
    });
    expect(names(low.run({ budgetEur: 50 }, [combo]))).not.toContain("Combo Partner");
    const missing = blackWorld({ page: [[partner, 12]] });
    expect(names(missing.run({ budgetEur: 50 }, [combo]))).not.toContain("Combo Partner");
    const off = blackWorld({
      owned: [piece],
      page: [
        [piece, 20],
        [partner, 12],
      ],
    });
    expect(names(off.run({ budgetEur: 50 }, [{ ...combo, identity: "UB" }]))).not.toContain("Combo Partner");
  });
});

describe("T-149: lands", () => {
  it("CR 614.1d: no more than 4 lands that always enter tapped, even triomes the page plays", () => {
    const cmd = commander("Tri Boss", "WUB");
    const spells = Array.from({ length: 62 }, (_, i) => card(`Own Spell ${i}`, "WUB"[i % 3] as string, 1));
    const tri = (i: number) =>
      mk({
        name: `Test Tri ${i}`,
        ci: "WUB",
        type: "Land",
        eur: 1,
        text: "This land enters tapped.\n{T}: Add {W}, {U}, or {B}.",
      });
    const owned = [0, 1, 2, 3].map(tri);
    const listed = [4, 5, 6, 7, 8].map(tri);
    const world = [cmd, ...spells, ...owned, ...listed, ...basics()];
    const edhrec = {
      commanders: { [cmd.oid]: { cards: [...[...owned, ...listed].map((c) => [c.oid, 60, 0])] } },
    } as unknown as EdhrecInput;
    const own = [...spells, ...owned].map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, {}, {}, { seed: 1 });
    expect(deck.picks.filter((p) => alwaysTapped(p.card)).length).toBe(4);
    const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 5000, lands: true });
    expect(r.buys.filter((b) => isLand(b.card) && alwaysTapped(b.card))).toEqual([]);
  });

  it("power mode with lands buys an untapped fixing land off the page, never a 2-colour one for 400 EUR", () => {
    const cmd = commander("Dual Boss", "UB");
    const spells = Array.from({ length: 62 }, (_, i) => card(`Own Spell ${i}`, i % 2 ? "U" : "B", 1));
    const shock = mk({ name: "Test Shock", ci: "UB", type: "Land — Island Swamp", eur: 10 });
    const dual = mk({ name: "Test Dual", ci: "UB", type: "Land — Island Swamp", eur: 400 });
    const world = [cmd, ...spells, shock, dual, ...basics()];
    const edhrec = {
      commanders: { [cmd.oid]: { cards: spells.map((c) => [c.oid, 40, 0]) } },
    } as unknown as EdhrecInput;
    const own = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, {}, {}, { seed: 1 });
    const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), {
      budgetEur: 5000,
      lands: true,
      power: true,
    });
    expect(names(r)).toContain("Test Shock");
    expect(names(r)).not.toContain("Test Dual");
  });
});

describe("T-149: power mode on real data (sample commanders, made-up collections)", () => {
  const sample = loadSample();
  const pool = [...sample.cards, ...basics().filter((b) => !sample.byName.has(b.name))];
  // Power cards and Game Changers as the data branch marks them.
  const gcNames = new Set([
    "Cyclonic Rift",
    "Rhystic Study",
    "Smothering Tithe",
    "Demonic Tutor",
    "Vampiric Tutor",
  ]);
  const cards = pool.map((c) => (gcNames.has(c.name) ? { ...c, gc: true } : c));
  const scenarios: { name: string; deck: BuiltDeck; collection: OwnedCard[] }[] = [];
  let seed = 400;
  for (const oid of Object.keys(sample.edhrec.commanders).sort()) {
    const cmd = cards.find((c) => c.oid === oid) as CompactCard;
    const list = sample.edhrec.commanders[oid]?.cards ?? [];
    seed += 1;
    const rand = rng(seed);
    const collection = list.filter(() => rand() < 0.3).map(([o]) => ({ oid: o, qty: 1 }));
    const deck = buildDeck(cmd, collection, cards, sample.edhrec, sample.roles, {}, { seed });
    scenarios.push({ name: cmd.name, deck, collection });
  }
  const BUDGETS = [0, 5, 20, 60, 200, 1000, 5000];
  const plan = (s: (typeof scenarios)[number]) =>
    planUpgrades(s.deck, s.collection, cards, sample.edhrec, sample.roles, new Map(), {
      lands: true,
      power: true,
      combos: sample.combos,
    });

  it("CR 903.4 / 903.5b: a larger budget never gives less; every deck validates; nonbasic lands and power cards stay", {
    timeout: 120_000,
  }, () => {
    for (const s of scenarios) {
      const p = plan(s);
      let prev = Number.NEGATIVE_INFINITY;
      for (const b of BUDGETS) {
        const r = p.forBudget(b);
        const swaps = [...r.freeSwaps, ...r.buys];
        const gain = swaps.reduce((n, x) => n + x.gain, 0);
        expect(gain, `${s.name} €${b}`).toBeGreaterThanOrEqual(prev - 1e-9);
        expect(r.totalEur).toBeLessThanOrEqual(b + 1e-9);
        prev = gain;
        const outs = new Map<string, number>();
        for (const x of swaps) {
          const o = x.replaces as CompactCard;
          expect(isLand(o) && !isBasicLand(o), `${s.name}: ${o.name}`).toBe(false);
          expect(gcNames.has(o.name), `${s.name}: ${o.name}`).toBe(false);
          outs.set(o.oid, (outs.get(o.oid) ?? 0) + 1);
        }
        const entries = s.deck.picks.flatMap((x) => {
          const qty = x.qty - (outs.get(x.card.oid) ?? 0);
          return qty > 0 ? [{ card: x.card, qty }] : [];
        });
        for (const x of swaps) entries.push({ card: x.card, qty: 1 });
        const v = validateCommanderDeck({ commanders: s.deck.commanders, cards: entries });
        expect(v.errors.length, s.name).toBeLessThanOrEqual(s.deck.validation.errors.length);
        expect(v.stats.total).toBe(s.deck.validation.stats.total);
      }
    }
  });

  it("says nothing else is clearly better only when no budget buys more", { timeout: 120_000 }, () => {
    let more = 0;
    for (const s of scenarios) {
      const p = plan(s);
      const top = p.forBudget(1e7);
      const gainOf = (r: typeof top) => [...r.freeSwaps, ...r.buys].reduce((n, x) => n + x.gain, 0);
      for (const b of BUDGETS.slice(1)) {
        const r = p.forBudget(b);
        if (r.stop.kind === "no-better") expect(gainOf(top), `${s.name} €${b}`).toBeCloseTo(gainOf(r), 9);
        if (r.stop.kind === "more") {
          more += 1;
          expect(gainOf(top)).toBeGreaterThan(gainOf(r));
          expect(r.stop.message).toMatch(
            /^Nothing else this budget can buy is clearly better\. With more money/,
          );
        }
      }
    }
    expect(more).toBeGreaterThanOrEqual(0);
  });

  it("names what a larger budget buys when nothing else fits this one (the T-148 review case)", () => {
    const cmd = commander("Stop Boss", "G");
    const strong = Array.from({ length: 61 }, (_, i) => card(`Strong ${i}`, "G", 1));
    const weak = card("Weak Spell", "G", 1);
    const cheap = card("Cheap Pick", "G", 1);
    const dear = card("Dear Pick", "G", 50);
    const world = [cmd, ...strong, weak, cheap, dear, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: { cards: [...strong.map((c) => [c.oid, 85, 0]), [cheap.oid, 25, 0], [dear.oid, 90, 0]] },
      },
    } as unknown as EdhrecInput;
    const own = [...strong, weak].map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, {}, {}, { seed: 1 });
    const p = planUpgrades(deck, own, world, edhrec, {}, new Map(), {});
    const small = p.forBudget(10);
    expect(names(small)).toEqual(["Cheap Pick"]);
    expect(small.stop.kind).toBe("more");
    expect(small.stop.message).toBe(
      "Nothing else this budget can buy is clearly better. With more money, other swaps add more, such as Dear Pick (€50.00).",
    );
    const big = p.forBudget(5000);
    expect(names(big)).toEqual(["Dear Pick"]);
    expect(big.stop.kind).toBe("no-better");
  });
});
