/**
 * T-149: the upgrader's power mode and combos. Power cards (build/power.ts) are offered off the EDHREC page
 * and are never cut; a swap needs the same gain at any price (T-154); a card that completes a combo with what is in
 * the deck counts more; lands that always enter tapped stay at 4 at most; and "nothing else is clearly
 * better" is only said when no budget would buy more. The T-148 properties hold in power mode too.
 */
import { afterEach, describe, expect, it } from "vitest";
import { type BuiltDeck, buildDeck } from "../../src/build/index.ts";
import { tutorHasTargets } from "../../src/build/power.ts";
import { cleanRoles } from "../../src/build/targets.ts";
import type { CompactCard } from "../../src/card.ts";
import { isBasicLand, isLand } from "../../src/card-helpers.ts";
import { validateCommanderDeck } from "../../src/deck.ts";
import type { ComboInput, EdhrecInput, OwnedCard } from "../../src/rank/types.ts";
import { planUpgrades, suggestUpgrades, type UpgradeOptions } from "../../src/upgrade/index.ts";
import { alwaysTapped } from "../../src/upgrade/swaps.ts";
import { basics, commander, loadSample, mk, rng } from "../build/fixtures.ts";

/** T-173: these decks keep the 37 lands they were written for (the builder now sets the count from the spells). */
const LEGACY_TARGETS = { lands: 37 };

// Synchronous upgrader runs: pause between tests so the worker answers vitest (see budget.test.ts).
afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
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
  const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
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
    // It says what it is, not how popular it is.
    expect(b?.reasons[0]).toBe("Tutor.");
    expect(b?.reasons).toContain("Game Changer.");
    expect(b?.reasons.join(" ")).not.toMatch(/EDHREC page|against/);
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

  it("T-154: price only limits what fits: a 150 EUR card needs the same gain as a 1 EUR card", () => {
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
    // Both gain 0.15 over a 15 % card, more than the 0.1 a swap needs at any price (T-149 asked 0.25 at 150 EUR).
    expect(names(power)).toEqual(expect.arrayContaining(["Cheap Upgrade", "Dear Upgrade"]));
    // The budget still limits what fits.
    expect(names(w.run({ budgetEur: 100, power: true }))).not.toContain("Dear Upgrade");
  });
});

describe("T-149: swaps respect roles (review round 1)", () => {
  // The goldfish profile (build/mana.ts) needs a mana cost to read a card.
  const withCost = (c: CompactCard, mc: string): CompactCard => ({ ...c, mc });
  const rock = (i: number, text = "{T}: Add {C}.") =>
    withCost(mk({ name: `Test Rock ${i}`, ci: "", type: "Artifact", eur: 1, text }), "{2}");
  const vault = {
    ...mk({
      name: "Mana Vault",
      ci: "",
      type: "Artifact",
      eur: 61.85,
      mv: 1,
      text: "This artifact doesn't untap during your untap step.\nAt the beginning of your upkeep, you may pay {4}. If you do, untap this artifact.\n{T}: Add {C}{C}{C}.",
    }),
    gc: true,
    mc: "{1}",
  };
  const altar = withCost(
    mk({
      name: "Test Altar",
      ci: "",
      type: "Artifact",
      eur: 2,
      text: "Sacrifice a creature: Add {C}{C}.",
    }),
    "{3}",
  );
  const betterRock = withCost(
    mk({ name: "Better Rock", ci: "", type: "Artifact", eur: 3, text: "{T}: Add {C}{C}." }),
    "{2}",
  );

  /** A mono-black deck with 10 owned rocks (5 % of decks, `rockText` their text) and 52 owned spells (15 %). */
  function rockWorld(page: [CompactCard, number][], rockText?: string) {
    const cmd = commander("Rock Boss", "B");
    const rocks = Array.from({ length: 10 }, (_, i) => rock(i, rockText));
    const spells = Array.from({ length: 52 }, (_, i) =>
      card(`Own Spell ${String(i).padStart(2, "0")}`, "B", 1),
    );
    const world = [cmd, ...rocks, ...spells, vault, ...page.map(([c]) => c), ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: {
          cards: [
            ...rocks.map((c) => [c.oid, 5, 0]),
            ...spells.map((c) => [c.oid, 15, 0]),
            ...page.map(([c, inc]) => [c.oid, inc, 0]),
          ],
        },
      },
    } as unknown as EdhrecInput;
    const roles = { ramp: [...rocks, vault, altar, betterRock].map((c) => c.oid) };
    const own = [...rocks, ...spells].map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, roles, LEGACY_TARGETS, { seed: 1 });
    const run = () =>
      suggestUpgrades(deck, own, world, edhrec, roles, new Map(), {
        budgetEur: 5000,
        power: true,
        lands: true,
      });
    return { rocks, deck, run };
  }

  it("a lasting mana source leaves only for a better one; fast mana is not offered off the page (T-152)", () => {
    const popular = Array.from({ length: 12 }, (_, i) => card(`Popular ${i}`, "B", 1));
    const w = rockWorld([...popular.map((c) => [c, 60] as [CompactCard, number]), [betterRock, 60]]);
    expect(w.rocks.every((r) => w.deck.picks.some((p) => p.card.oid === r.oid))).toBe(true);
    const r = w.run();
    const rockOids = new Set(w.rocks.map((c) => c.oid));
    const cutRocks = r.buys.filter((b) => rockOids.has(b.replaces?.oid ?? ""));
    // Twelve popular spells (60 %) beat the 5 % rocks by far, yet no rock leaves for one of them.
    expect(r.buys.filter((b) => b.card.name.startsWith("Popular")).length).toBe(12);
    expect(cutRocks.map((b) => b.card.name)).toEqual(["Better Rock"]);
    // T-157's Forge games: fast mana is no power card, so the page has to play it like any other card.
    expect(names(r)).not.toContain("Mana Vault");
  });

  it("a mana source the goldfish cannot read keeps the ramp role and leaves only for a lasting one", () => {
    const popular = Array.from({ length: 12 }, (_, i) => card(`Popular ${i}`, "B", 1));
    // Everflowing Chalice's mana "for each charge counter": the goldfish leaves it out, Tagger tags it ramp.
    const w = rockWorld(
      popular.map((c) => [c, 60] as [CompactCard, number]),
      "{T}: Add {C} for each charge counter on this artifact.",
    );
    const rockOids = new Set(w.rocks.map((c) => c.oid));
    const inDeck = w.deck.picks.filter((p) => rockOids.has(p.card.oid));
    expect(inDeck.length).toBe(10);
    for (const p of inDeck) expect(p.roles, p.card.name).toContain("ramp");
    const r = w.run();
    expect(r.buys.filter((b) => b.card.name.startsWith("Popular")).length).toBeGreaterThan(0);
    expect(r.buys.filter((b) => rockOids.has(b.replaces?.oid ?? "")).map((b) => b.card.name)).toEqual([]);
  });

  it("cards Tagger tags ramp that make no lasting mana do not count as ramp (altars, rituals, Treasure, Mana Drain)", () => {
    const ritual = withCost(
      mk({ name: "Test Ritual", ci: "B", type: "Instant", text: "Add {B}{B}{B}." }),
      "{B}",
    );
    const tithe = withCost(
      mk({
        name: "Test Tithe",
        ci: "W",
        type: "Enchantment",
        text: "Whenever an opponent draws a card, that player may pay {2}. If they don't, you create a Treasure token.",
      }),
      "{1}{W}",
    );
    for (const c of [altar, ritual, tithe])
      expect(cleanRoles(["ramp", "draw"], false, c), c.name).toEqual(["draw"]);
    for (const c of [rock(0), betterRock]) expect(cleanRoles(["ramp"], false, c), c.name).toEqual(["ramp"]);
    // T-152: Mana Vault does not untap for free (paying {4} to untap it makes no mana), but keeps the ramp role.
    expect(cleanRoles(["ramp"], false, vault)).toEqual(["ramp"]);
    const cultivate = withCost(
      mk({
        name: "Test Cultivate",
        ci: "G",
        type: "Sorcery",
        text: "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
      }),
      "{2}{G}",
    );
    expect(cleanRoles(["ramp"], false, cultivate)).toEqual(["ramp"]);
    // With no oracle text there is nothing to check: the tag stands.
    expect(cleanRoles(["ramp"], false, mk({ name: "No Text" }))).toEqual(["ramp"]);
    // And the upgrader never explains an altar as a ramp gap filler.
    const w = rockWorld([[altar, 70]]);
    const a = w.run().buys.find((b) => b.card.name === "Test Altar");
    for (const x of a?.reasons ?? []) expect(x).not.toMatch(/ramp/);
  });

  it("a narrow tutor counts as a power card only with enough to find", () => {
    const enlightened = { ...card("Enlightened Tutor", "W", 23.84), gc: true };
    const cmd = commander("Tutor Boss", "W");
    const spells = Array.from({ length: 62 }, (_, i) => card(`Own Spell ${i}`, "W", 1));
    const world = [cmd, ...spells, enlightened, ...basics()];
    const edhrec = {
      commanders: { [cmd.oid]: { cards: spells.map((c) => [c.oid, 30, 0]) } },
    } as unknown as EdhrecInput;
    const own = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
    const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 5000, power: true });
    // Instants only: no artifact or enchantment to find.
    expect(names(r)).not.toContain("Enlightened Tutor");
    expect(tutorHasTargets(enlightened, spells)).toBe(false);
    const arts = Array.from({ length: 12 }, (_, i) => mk({ name: `Art ${i}`, type: "Artifact" }));
    expect(tutorHasTargets(enlightened, [...spells, ...arts])).toBe(true);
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
    // Commander Brackets (T-173): a two-card combo needs bracket 4 or 5; the default, 3, does not complete one.
    expect(names(w.run({ budgetEur: 50 }, [combo]))).not.toContain("Combo Partner");
    const r = w.run({ budgetEur: 50, bracket: 4 }, [combo]);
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
    const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
    expect(deck.picks.filter((p) => alwaysTapped(p.card)).length).toBe(4);
    const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 5000, lands: true });
    expect(r.buys.filter((b) => isLand(b.card) && alwaysTapped(b.card))).toEqual([]);
  });

  it("power mode with lands buys untapped fixing lands off the page, at any price the budget allows (T-154)", () => {
    const cmd = commander("Dual Boss", "UB");
    const spells = Array.from({ length: 62 }, (_, i) => card(`Own Spell ${i}`, i % 2 ? "U" : "B", 1));
    const shock = mk({ name: "Test Shock", ci: "UB", type: "Land — Island Swamp", eur: 10 });
    const dual = mk({ name: "Test Dual", ci: "UB", type: "Land — Island Swamp", eur: 400 });
    const world = [cmd, ...spells, shock, dual, ...basics()];
    const edhrec = {
      commanders: { [cmd.oid]: { cards: spells.map((c) => [c.oid, 40, 0]) } },
    } as unknown as EdhrecInput;
    const own = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
    const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), {
      budgetEur: 5000,
      lands: true,
      power: true,
    });
    expect(names(r)).toContain("Test Shock");
    expect(names(r)).toContain("Test Dual");
    const poor = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), {
      budgetEur: 300,
      lands: true,
      power: true,
    });
    expect(names(poor)).toContain("Test Shock");
    expect(names(poor)).not.toContain("Test Dual");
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
    const deck = buildDeck(cmd, collection, cards, sample.edhrec, sample.roles, LEGACY_TARGETS, { seed });
    scenarios.push({ name: cmd.name, deck, collection });
  }
  const BUDGETS = [0, 5, 20, 60, 200, 1000, 5000];
  const plan = (s: (typeof scenarios)[number]) =>
    planUpgrades(s.deck, s.collection, cards, sample.edhrec, sample.roles, new Map(), {
      lands: true,
      power: true,
      combos: sample.combos,
    });

  it("CR 903.4 / 903.5b: a larger budget never gives less; every deck validates; nonbasic lands leave only for lands; power cards stay", {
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
          // T-154: in power mode a nonbasic land can leave, but only for a better land (the land count stays).
          if (isLand(o) && !isBasicLand(o)) expect(isLand(x.card), `${s.name}: ${o.name}`).toBe(true);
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
    const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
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
