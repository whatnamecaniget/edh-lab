/**
 * T-154: the builder and the upgrader buy expensive cards that make the deck better. What the most expensive
 * decks of the commander play (EDHREC's "Expensive" view, edhrec-expensive.json.gz) lifts a card's quality,
 * weighed by the view's deck count and by how far the budget eases the builder's limits; cards only those
 * decks play become candidates. Price only limits what fits: a swap needs the same gain at any price.
 * Small budgets build as before, lasting mana sources are not traded for one-shot cards, and the deck's theme
 * stays.
 */
import { afterEach, describe, expect, it } from "vitest";
import { budgetEase, buildDeck, EXPENSIVE_CAP_EUR, expensiveWeightFor } from "../../src/build/index.ts";
import { upgradeDeck } from "../../src/build/upgrades.ts";
import type { CompactCard } from "../../src/card.ts";
import type { EdhrecExpensiveInput, EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import {
  EXPENSIVE_PRIOR_DECKS,
  expensivePagesFor,
  liftedInclusion,
  restateStop,
  suggestUpgrades,
  type UpgradeOptions,
} from "../../src/upgrade/index.ts";
import { PREMIUM_EUR, THEME_KEEP, THEME_TOP } from "../../src/upgrade/swaps.ts";
import { basics, commander, mk } from "../build/fixtures.ts";

/** T-173: these decks keep the 37 lands they were written for (the builder now sets the count from the spells). */
const LEGACY_TARGETS = { lands: 37 };

// Synchronous upgrader runs: pause between tests so the worker answers vitest (see budget.test.ts).
afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));

const spell = (name: string, ci: string, eur: number, extra: Partial<CompactCard> = {}): CompactCard => ({
  ...mk({ name, ci, eur, type: "Instant" }),
  ...extra,
});
const names = (r: { buys: { card: CompactCard }[] }) => r.buys.map((b) => b.card.name);

/**
 * A mono-black deck of 62 owned spells (15 % of decks), with an EDHREC page and an expensive view. `page`
 * and `dear` list [card, inclusion %, synergy?] on the normal page and in the expensive view.
 */
function world(
  o: {
    page?: [CompactCard, number, number?][];
    dear?: [CompactCard, number][];
    deckCount?: number;
    pool?: CompactCard[];
    roles?: RolesInput;
    owned?: CompactCard[];
  } = {},
) {
  const cmd = commander("Dear Boss", "B");
  const spells = Array.from({ length: 62 }, (_, i) =>
    spell(`Own Spell ${String(i).padStart(2, "0")}`, "B", 1),
  );
  const page = o.page ?? [];
  const dear = o.dear ?? [];
  const cards = [
    cmd,
    ...spells,
    ...page.map(([c]) => c),
    ...dear.map(([c]) => c),
    ...(o.pool ?? []),
    ...basics(),
  ];
  const pool = [...new Map(cards.map((c) => [c.oid, c])).values()];
  const edhrec = {
    commanders: {
      [cmd.oid]: {
        deckCount: 5000,
        themes: [],
        cards: [...spells.map((c) => [c.oid, 15, 0]), ...page.map(([c, inc, syn]) => [c.oid, inc, syn ?? 0])],
      },
    },
  } as unknown as EdhrecInput;
  const expensive: EdhrecExpensiveInput = {
    commanders: {
      [cmd.oid]: { deckCount: o.deckCount ?? 5000, cards: dear.map(([c, inc]) => [c.oid, inc, 0.3]) },
    },
  };
  const roles = o.roles ?? {};
  const own: OwnedCard[] = [...spells, ...(o.owned ?? [])].map((c) => ({ oid: c.oid, qty: 1 }));
  const deck = buildDeck(cmd, own, pool, edhrec, roles, LEGACY_TARGETS, { seed: 1 });
  const run = (u: UpgradeOptions) =>
    suggestUpgrades(deck, own, pool, edhrec, roles, new Map(), { power: true, lands: true, ...u });
  const build = (budgetEur: number, withExpensive = true) =>
    buildDeck(
      cmd,
      own,
      pool,
      edhrec,
      roles,
      {},
      { seed: 1, budgetEur, ...(withExpensive ? { expensive } : {}) },
    );
  return { cmd, spells, pool, edhrec, expensive, roles, own, deck, run, build };
}

describe("T-154: what expensive decks play", () => {
  it("CR 903.4: cards only expensive decks play are candidates when affordable and inside the colour identity", () => {
    const seal = spell("Dear Seal", "B", 400);
    const offColour = spell("Dear Study", "U", 30);
    const w = world({
      dear: [
        [seal, 80],
        [offColour, 90],
      ],
    });
    // Without the expensive view the page has nothing better: no buys.
    expect(names(w.run({ budgetEur: 5000 }))).toEqual([]);
    const r = w.run({ budgetEur: 5000, expensive: w.expensive });
    expect(names(r)).toEqual(["Dear Seal"]);
    expect(r.buys[0]?.reasons[0]).toBe("In 80% of expensive decks, against 15% for Own Spell 00.");
    // Not affordable: not bought, and the stop says what the next worthy card costs.
    const poor = w.run({ budgetEur: 300, expensive: w.expensive });
    expect(names(poor)).toEqual([]);
    expect(poor.stop.message).toMatch(/Dear Seal, costs €400\.00/);
  });

  it("price only limits what fits: a 900 EUR card needs no more gain than a 1 EUR card", () => {
    const cheap = spell("Cheap Upgrade", "B", 1);
    const dear = spell("Dear Upgrade", "B", 900);
    const w = world({
      page: [
        [cheap, 30],
        [dear, 30],
      ],
    });
    expect(names(w.run({ budgetEur: 5000 }))).toEqual(["Cheap Upgrade", "Dear Upgrade"]);
  });

  it("lifts a listed card toward what expensive decks play, and says so", () => {
    const tithe = spell("Dear Tithe", "B", 40);
    const w = world({ page: [[tithe, 16]], dear: [[tithe, 60]] });
    // 16 % against 15 % is no clear gain; 60 % of expensive decks is.
    expect(names(w.run({ budgetEur: 5000 }))).toEqual([]);
    const r = w.run({ budgetEur: 5000, expensive: w.expensive });
    expect(names(r)).toEqual(["Dear Tithe"]);
    expect(r.buys[0]?.reasons[0]).toBe(
      "In 16% of decks, 60% of expensive ones, against 15% for Own Spell 00.",
    );
  });

  it("weighs the expensive view by its deck count and the weight asked for", () => {
    expect(liftedInclusion(10, 60, 5000, 1)).toBeCloseTo(10 + 50 * (5000 / (5000 + EXPENSIVE_PRIOR_DECKS)));
    expect(liftedInclusion(10, 60, EXPENSIVE_PRIOR_DECKS, 1)).toBeCloseTo(35);
    expect(liftedInclusion(10, 60, 5000, 0)).toBe(10);
    expect(liftedInclusion(10, 60, 0, 1)).toBe(10);
    expect(liftedInclusion(10, 60, 5000, 0.5)).toBeCloseTo(10 + 25 * (5000 / (5000 + EXPENSIVE_PRIOR_DECKS)));
    // Never lower: a card expensive decks skip keeps its own inclusion (they may have cut it for price).
    expect(liftedInclusion(40, 5, 5000, 1)).toBe(40);
    const tithe = spell("Dear Tithe", "B", 40);
    const few = world({ page: [[tithe, 16]], dear: [[tithe, 60]], deckCount: 3 });
    expect(names(few.run({ budgetEur: 5000, expensive: few.expensive }))).toEqual([]);
    const half = world({ page: [[tithe, 16]], dear: [[tithe, 60]] });
    expect(names(half.run({ budgetEur: 5000, expensive: half.expensive, expensiveWeight: 0 }))).toEqual([]);
  });

  it("skips broken entries in the expensive file instead of failing", () => {
    const cmd = commander("Broken Boss", "B");
    const good = spell("Good Card", "B", 5);
    const bad = {
      commanders: {
        [cmd.oid]: {
          deckCount: 900,
          cards: [null, [1, 2, 3], ["x"], [good.oid, Number.NaN, 0], [good.oid, 50, 0.2], ["y", 120, 0]],
        },
        other: null,
        third: { deckCount: "many", cards: [[good.oid, 50, 0]] },
      },
    } as unknown as EdhrecExpensiveInput;
    const pages = expensivePagesFor([cmd], bad);
    expect(pages).toEqual([{ deckCount: 900, cards: [[good.oid, 50, 0.2]] }]);
    expect(expensivePagesFor([{ oid: "third" }], bad)).toEqual([]);
    expect(expensivePagesFor([{ oid: "other" }], bad)).toEqual([]);
    expect(expensivePagesFor([cmd], { commanders: {} })).toEqual([]);
  });

  it("uses the pair's expensive view for two commanders (CR 702.124), else each commander's", () => {
    const a = commander("Pair A", "B");
    const b = commander("Pair B", "R");
    const ex: EdhrecExpensiveInput = {
      commanders: {
        [a.oid]: { deckCount: 800, cards: [["a-card", 40, 0]] },
        [b.oid]: { deckCount: 700, cards: [["b-card", 30, 0]] },
      },
    };
    expect(expensivePagesFor([a, b], ex).map((p) => p.deckCount)).toEqual([800, 700]);
    const key = a.oid <= b.oid ? `${a.oid}+${b.oid}` : `${b.oid}+${a.oid}`;
    const withPair = { commanders: { ...ex.commanders, [key]: { deckCount: 90, cards: [] } } };
    expect(expensivePagesFor([a, b], withPair).map((p) => p.deckCount)).toEqual([90]);
  });

  it("a lasting mana source is not traded for a one-shot card, however many expensive decks play it", () => {
    const withCost = (c: CompactCard, mc: string): CompactCard => ({ ...c, mc });
    const rocks = Array.from({ length: 10 }, (_, i) =>
      withCost(
        mk({ name: `Test Rock ${i}`, ci: "", type: "Artifact", eur: 1, text: "{T}: Add {C}." }),
        "{2}",
      ),
    );
    const petal = withCost(
      mk({
        name: "Dear Petal",
        ci: "",
        type: "Artifact",
        eur: 25,
        text: "{T}, Sacrifice this artifact: Add one mana of any color.",
      }),
      "{0}",
    );
    const w = world({
      owned: rocks,
      page: rocks.map((r) => [r, 5] as [CompactCard, number]),
      dear: [[petal, 95]],
      roles: { ramp: [...rocks, petal].map((c) => c.oid) },
    });
    const r = w.run({ budgetEur: 5000, expensive: w.expensive });
    const rockOids = new Set(rocks.map((c) => c.oid));
    const petalBuy = r.buys.find((b) => b.card.name === "Dear Petal");
    expect(petalBuy, "it comes in, for a spell").toBeDefined();
    expect(rockOids.has(petalBuy?.replaces?.oid ?? "")).toBe(false);
  });
});

describe("T-154: power cards and lands", () => {
  it("a Game Changer only expensive decks play is weighed by how often they play it, not as a power card", () => {
    const mox = spell("Dear Mox", "", 800, { gc: true, type: "Artifact" });
    const w = world({ dear: [[mox, 28]] });
    const r = w.run({ budgetEur: 5000, expensive: w.expensive });
    const b = r.buys.find((x) => x.card.name === "Dear Mox");
    expect(b?.reasons[0]).toBe("In 28% of expensive decks, against 15% for Own Spell 00.");
    expect(b?.gain).toBeCloseTo((28 * 5000) / 5100 / 100 - 0.15, 6);
  });

  /** A UB deck whose 37 lands are owned nonbasics: 33 untapped duals in 30 % of decks and 4 colourless gates (3 %). */
  function landWorld(dearLands: [CompactCard, number][], extra: CompactCard[] = []) {
    const landRoles: RolesInput = {};
    const cmd = commander("Land Boss", "UB");
    // T-173: 23 duals, 4 gates and the floor of 10 basics (basicFloor), which no land swap goes under.
    const duals = Array.from({ length: 23 }, (_, i) =>
      mk({ name: `Own Dual ${String(i).padStart(2, "0")}`, ci: "UB", type: "Land — Island Swamp", eur: 1 }),
    );
    const gates = Array.from({ length: 4 }, (_, i) =>
      mk({ name: `Own Gate ${i}`, ci: "", type: "Land — Gate", eur: 0.2, text: "{T}: Add {C}." }),
    );
    const spells = Array.from({ length: 62 }, (_, i) =>
      spell(`Own Spell ${String(i).padStart(2, "0")}`, i % 2 ? "U" : "B", 1),
    );
    const pool = [cmd, ...duals, ...gates, ...spells, ...dearLands.map(([c]) => c), ...extra, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: {
          deckCount: 5000,
          themes: [],
          cards: [
            ...duals.map((c) => [c.oid, 30, 0]),
            ...gates.map((c) => [c.oid, 3, 0]),
            ...spells.map((c) => [c.oid, 40, 0]),
          ],
        },
      },
    } as unknown as EdhrecInput;
    const expensive: EdhrecExpensiveInput = {
      commanders: { [cmd.oid]: { deckCount: 5000, cards: dearLands.map(([c, inc]) => [c.oid, inc, 0.3]) } },
    };
    const own = [...duals, ...gates, ...spells].map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, pool, edhrec, landRoles, LEGACY_TARGETS, { seed: 1 });
    const run = (u: UpgradeOptions) =>
      suggestUpgrades(deck, own, pool, edhrec, landRoles, new Map(), { lands: true, ...u });
    return { deck, run, expensive, gates, duals };
  }

  it("a better land replaces the weakest nonbasic land when no basic land can leave", () => {
    const tundra = mk({ name: "Dear Sea", ci: "UB", type: "Land — Island Swamp", eur: 300 });
    const w = landWorld([[tundra, 90]]);
    expect(w.deck.picks.filter((p) => p.land).every((p) => p.source !== "buy")).toBe(true);
    expect(w.deck.picks.filter((p) => p.source === "basic").reduce((n, p) => n + p.qty, 0)).toBe(10);
    // Not without power mode: a nonbasic land in the deck stays there.
    expect(names(w.run({ budgetEur: 5000, expensive: w.expensive }))).toEqual([]);
    const r = w.run({ budgetEur: 5000, power: true, expensive: w.expensive });
    expect(names(r)).toEqual(["Dear Sea"]);
    expect(r.buys[0]?.replaces?.name).toMatch(/^Own Gate \d$/);
    expect(r.buys[0]?.reasons[0]).toMatch(/^In 90% of expensive decks, against 3% for Own Gate \d\.$/);
    expect(r.buys[0]?.reasons).toContain("Makes U and B.");
  });

  it("only a land the expensive view lifts replaces a nonbasic land, not one judged by its colours alone", () => {
    // An untapped dual on no list is worth its fixing (0.15), 0.12 more than a 3 % colourless gate: enough for a
    // basic land, not to cut a land the page plays.
    const unlisted = mk({ name: "Plain Dual", ci: "UB", type: "Land — Island Swamp", eur: 1 });
    const w = landWorld([], [unlisted]);
    expect(names(w.run({ budgetEur: 5000, power: true, expensive: w.expensive }))).toEqual([]);
    const lifted = landWorld([[unlisted, 40]]);
    expect(names(lifted.run({ budgetEur: 5000, power: true, expensive: lifted.expensive }))).toEqual([
      "Plain Dual",
    ]);
  });

  it("CR 605.1a, 305.6: a land off both lists counts as fixing only when tapping it alone makes its colours", () => {
    const cmd = commander("Five Boss", "WUBRG");
    const spells = Array.from({ length: 62 }, (_, i) =>
      spell(`Own Spell ${String(i).padStart(2, "0")}`, "WUBRG"[i % 5] as string, 1),
    );
    const grotto = mk({
      name: "Filter Grotto",
      type: "Land",
      eur: 0.1,
      text: "{T}: Add {C}.\n{1}, {T}: Add one mana of any color.",
    });
    const hub = mk({
      name: "Energy Hub",
      type: "Land",
      eur: 0.1,
      text: "{T}: Add {C}.\n{T}, Pay {E}: Add one mana of any color.",
    });
    const brass = mk({
      name: "Brass Test",
      ci: "WU",
      type: "Land",
      eur: 9,
      text: "{T}: Add {C}.\n{T}: Add {W} or {U}. This land deals 1 damage to you.",
    });
    const anyColour = mk({
      name: "Any Test",
      type: "Land",
      eur: 0.5,
      text: "{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast a legendary spell.",
    });
    const vista = mk({
      name: "Vista Test",
      type: "Land",
      eur: 30,
      text: "{T}, Pay 1 life, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield, then shuffle.",
    });
    const pool = [cmd, ...spells, grotto, hub, brass, anyColour, vista, ...basics()];
    const edhrec = {
      commanders: { [cmd.oid]: { deckCount: 5000, themes: [], cards: spells.map((c) => [c.oid, 40, 0]) } },
    } as unknown as EdhrecInput;
    const own = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, pool, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
    const r = suggestUpgrades(deck, own, pool, edhrec, {}, new Map(), {
      budgetEur: 5000,
      power: true,
      lands: true,
    });
    expect(names(r)).toEqual(expect.arrayContaining(["Brass Test", "Vista Test"]));
    expect(names(r)).not.toContain("Filter Grotto");
    expect(names(r)).not.toContain("Energy Hub");
    expect(names(r)).not.toContain("Any Test");
  });

  it("CR 614.1d: a land that always enters tapped and makes under 3 of the deck's colours never replaces a nonbasic land", () => {
    const tapped = mk({
      name: "Dear Tri",
      ci: "UB",
      type: "Land",
      eur: 20,
      text: "This land enters tapped.\n{T}: Add {U} or {B}.",
    });
    const w = landWorld([[tapped, 90]]);
    // A tapped land making 2 of the deck's colours never comes in (T-148), even for a nonbasic land.
    expect(names(w.run({ budgetEur: 5000, power: true, expensive: w.expensive }))).toEqual([]);
  });
});

describe("T-154: the deck's theme stays (T-152)", () => {
  /** 40 theme cards (synergy 0.3) and 22 plain ones, owned; 40 generic staples at `stapleEur` that expensive decks love. */
  function themeWorld(stapleEur: number, stapleExpensive = 90, budgetEur = 5000) {
    const cmd = commander("Theme Boss", "B");
    const theme = Array.from({ length: 40 }, (_, i) => spell(`Theme ${String(i).padStart(2, "0")}`, "B", 1));
    const plain = Array.from({ length: 22 }, (_, i) => spell(`Plain ${String(i).padStart(2, "0")}`, "B", 1));
    const staples = Array.from({ length: 40 }, (_, i) =>
      spell(`Staple ${String(i).padStart(2, "0")}`, "B", stapleEur),
    );
    const better = spell("Better Theme", "B", 5);
    const pool = [cmd, ...theme, ...plain, ...staples, better, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: {
          deckCount: 5000,
          themes: [],
          cards: [
            ...theme.map((c) => [c.oid, 15, 0.3]),
            ...plain.map((c) => [c.oid, 15, 0]),
            ...staples.map((c) => [c.oid, 10, -0.1]),
            [better.oid, 60, 0.5],
          ],
        },
      },
    } as unknown as EdhrecInput;
    const expensive: EdhrecExpensiveInput = {
      commanders: {
        [cmd.oid]: { deckCount: 5000, cards: staples.map((c) => [c.oid, stapleExpensive, 0.3]) },
      },
    };
    const own = [...theme, ...plain].map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, pool, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
    const themeOids = new Set([...theme, better].map((c) => c.oid));
    const r = suggestUpgrades(deck, own, pool, edhrec, {}, new Map(), {
      budgetEur,
      power: true,
      expensive,
    });
    const core = new Set(
      [better, ...[...theme].sort((a, b) => (a.oid < b.oid ? -1 : 1))].slice(0, THEME_TOP).map((c) => c.oid),
    );
    return {
      core,
      inDeck: deck.picks.filter((p) => themeOids.has(p.card.oid)).length,
      r,
      cut: r.buys.filter((b) => themeOids.has(b.replaces?.oid ?? "")).length,
      added: r.buys.filter((b) => themeOids.has(b.card.oid)).length,
    };
  }

  it("cheap generic staples replace synergy cards only down to THEME_KEEP of what the deck had", () => {
    const { inDeck, r, cut, added } = themeWorld(5);
    expect(inDeck).toBe(40);
    // Every plain card goes first, then theme cards down to ceil(0.8 x 40) = 32; Better Theme replaces one more.
    expect(r.buys.filter((b) => b.replaces?.name.startsWith("Plain")).length).toBe(22);
    expect(inDeck - cut + added).toBe(Math.ceil(THEME_KEEP * 40));
    expect(names(r)).toContain("Better Theme");
    expect(cut).toBe(9);
  });

  it("T-152: a staple replaces a core theme card only when clearly better by THEME_MARGIN, at any price", () => {
    // Lifted to about 39 %, a staple beats a 15 % plain card clearly (0.21) but a theme card by less than
    // minGain + THEME_MARGIN: it takes the plain cards' slots only. A price of 19.99 or 20 EUR changes nothing.
    const runs = [PREMIUM_EUR - 0.01, PREMIUM_EUR, 200].map((eur) => themeWorld(eur, 40));
    for (const { r, core } of runs) {
      expect(r.buys.filter((b) => b.replaces?.name.startsWith("Plain")).length).toBe(22);
      // The core: Better Theme and 39 of the 40 theme cards (ties by oracle id); the 40th is fair game.
      expect(core.size).toBe(THEME_TOP);
      for (const b of r.buys)
        if (b.card.name.startsWith("Staple"))
          expect(core.has(b.replaces?.oid ?? ""), b.replaces?.name).toBe(false);
      expect(r.stop.message).toMatch(
        /Not bought on purpose: Staple \d\d, Staple \d\d and \d+ more would each cut a card of the deck's theme\.$/,
      );
    }
    expect(runs[0]?.r.buys.map((b) => b.card.name)).toEqual(runs[1]?.r.buys.map((b) => b.card.name));
  });
});

describe("T-154: premium cards are extras on top of a working deck (owner, 2026-12-09)", () => {
  const withCost = (c: CompactCard, mc: string): CompactCard => ({ ...c, mc });
  const rock = (name: string, eur: number) =>
    withCost(mk({ name, ci: "", type: "Artifact", eur, text: "{T}: Add {C}." }), "{2}");

  /** A mono-black deck at 500 EUR: `ownedRamp` owned rocks (ramp minimum 10), a 499.5 EUR engine, a cheap rock. */
  function rampWorld(ownedRamp: number, extra: [CompactCard, number][] = []) {
    const cmd = commander("Gap Boss", "B");
    const rocks = Array.from({ length: ownedRamp }, (_, i) =>
      rock(`Own Rock ${String(i).padStart(2, "0")}`, 1),
    );
    const spells = Array.from({ length: 62 - ownedRamp }, (_, i) =>
      spell(`Own Spell ${String(i).padStart(2, "0")}`, "B", 1),
    );
    const engine = spell("Dear Engine", "B", 499.5, { type: "Enchantment" });
    const cheapRock = rock("Cheap Rock", 1);
    const page: [CompactCard, number][] = [
      ...rocks.map((c) => [c, 30] as [CompactCard, number]),
      ...spells.map((c) => [c, 15] as [CompactCard, number]),
      [engine, 70],
      [cheapRock, 5],
      ...extra,
    ];
    const pool = [cmd, ...page.map(([c]) => c), ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: { deckCount: 5000, themes: [], cards: page.map(([c, inc]) => [c.oid, inc, 0]) },
      },
    } as unknown as EdhrecInput;
    const ramp = [...rocks, cheapRock, ...extra.map(([c]) => c).filter((c) => c.type === "Artifact")];
    const roles: RolesInput = { ramp: ramp.map((c) => c.oid) };
    const own = [...rocks, ...spells].map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, pool, edhrec, roles, LEGACY_TARGETS, { seed: 1 });
    return suggestUpgrades(deck, own, pool, edhrec, roles, new Map(), {
      budgetEur: 500,
      power: true,
      lands: true,
    });
  }

  it("with the foundation complete, a 500 EUR budget buys the premium card", () => {
    const r = rampWorld(12);
    expect(names(r)).toContain("Dear Engine");
  });

  it("with a role gap, a 500 EUR budget fills it with the cheap card first, and says what the premium card costs", () => {
    const r = rampWorld(9);
    expect(names(r)).toContain("Cheap Rock");
    expect(names(r)).not.toContain("Dear Engine");
    expect(r.stop.message).toMatch(
      /^The next card worth buying, Dear Engine, costs €499\.50; €\d+\.\d\d is left\.$/,
    );
  });

  it("a premium card that fills the gap itself comes in when nothing cheaper does that job", () => {
    const dearRock = rock("Dear Rock", 450);
    const r = rampWorld(9, [[dearRock, 60]]);
    // Cheap Rock fills the gap first; Dear Rock is then judged against no cheaper rock left, and fits.
    expect(names(r)).toEqual(expect.arrayContaining(["Cheap Rock", "Dear Rock"]));
  });

  it("a premium card is judged by what it adds over the best cheaper card that does the same job", () => {
    const cmd = commander("Land Judge", "UB");
    const spells = Array.from({ length: 62 }, (_, i) =>
      spell(`Own Spell ${String(i).padStart(2, "0")}`, i % 2 ? "U" : "B", 1),
    );
    const sea = mk({ name: "Dear Sea", ci: "UB", type: "Land — Island Swamp", eur: 300 });
    const grave = mk({ name: "Cheap Grave", ci: "UB", type: "Land — Island Swamp", eur: 8 });
    const pool = [cmd, ...spells, sea, grave, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: {
          deckCount: 5000,
          themes: [],
          cards: [...spells.map((c) => [c.oid, 40, 0]), [sea.oid, 40, 0], [grave.oid, 35, 0]],
        },
      },
    } as unknown as EdhrecInput;
    const own = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, pool, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
    const at = (b: number) =>
      suggestUpgrades(deck, own, pool, edhrec, {}, new Map(), { budgetEur: b, power: true, lands: true });
    // Dear Sea adds 0.05 over Cheap Grave: with room for one, the cheap land, not the 300 EUR one.
    expect(names(at(300))).toEqual(["Cheap Grave"]);
    // With room for both, both: once Cheap Grave is in, Dear Sea is judged against a basic land.
    expect(names(at(5000))).toEqual(expect.arrayContaining(["Cheap Grave", "Dear Sea"]));
  });

  it("marginal swaps do not add up to beat a real one: only the gain beyond 'clearly better' counts", () => {
    const real = spell("Real Card", "B", 100);
    const marginal = Array.from({ length: 6 }, (_, i) => spell(`Marginal ${i}`, "B", 17));
    const w = world({ page: [[real, 60], ...marginal.map((c) => [c, 26] as [CompactCard, number])] });
    // Real Card gains 0.45; five marginal swaps (85 EUR) gain 0.55 in all but only 0.05 beyond the 0.1 each needs.
    expect(names(w.run({ budgetEur: 100 }))).toEqual(["Real Card"]);
  });
});

describe("T-154: the builder", () => {
  it("names the money the deck leaves unspent once, from the deck's own buys (review of 82ee7b7)", () => {
    // The foundation buys 12 cheap cards (15 %); upgrades from the expensive view replace some of them, which
    // frees their price: the stop names what the deck as built leaves, not what the upgrade stage had.
    const cmd = commander("Refund Boss", "B");
    const own = Array.from({ length: 50 }, (_, i) =>
      spell(`Own Spell ${String(i).padStart(2, "0")}`, "B", 1),
    );
    const cheap = Array.from({ length: 12 }, (_, i) =>
      spell(`Cheap Buy ${String(i).padStart(2, "0")}`, "B", 2),
    );
    const dear = Array.from({ length: 5 }, (_, i) => spell(`Dear Card ${i}`, "B", 300 + i));
    const pool = [cmd, ...own, ...cheap, ...dear, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: {
          deckCount: 5000,
          themes: [],
          cards: [...own.map((c) => [c.oid, 15, 0]), ...cheap.map((c) => [c.oid, 15, 0])],
        },
      },
    } as unknown as EdhrecInput;
    const expensive: EdhrecExpensiveInput = {
      commanders: { [cmd.oid]: { deckCount: 5000, cards: dear.map((c) => [c.oid, 80, 0.3]) } },
    };
    const deck = buildDeck(
      cmd,
      own.map((c) => ({ oid: c.oid, qty: 1 })),
      pool,
      edhrec,
      {},
      {},
      { seed: 1, budgetEur: 5000, expensive },
    );
    expect(deck.upgrades?.some((u) => u.replaces.name.startsWith("Cheap Buy"))).toBe(true);
    const left = 5000 - deck.buys.totalEur;
    const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(left);
    expect(deck.upgradeStop).toBe(
      `Nothing else is clearly better than a card in the deck, at any price, so ${money} stays unspent.`,
    );
    expect(money).toMatch(/^€\d,\d{3}\.\d\d$/);
  });

  it("a stop that names no money gets the amount the deck leaves, once", () => {
    const stop = { kind: "more" as const, message: "Nothing else this budget can buy is clearly better." };
    expect(restateStop(stop, 1234.5).message).toBe(
      "Nothing else this budget can buy is clearly better. €1,234.50 of the budget is not spent.",
    );
    expect(restateStop(stop, 0).message).toBe(stop.message);
    const budget = {
      kind: "budget" as const,
      message: "",
      money: { leftEur: 3, next: { name: "Dear Card", eur: 5 } },
    };
    expect(restateStop(budget, 3.5).message).toBe(
      "The next card worth buying, Dear Card, costs €5.00; €3.50 is left.",
    );
    // Freed money can make the next card fit: then the sentence does not claim it costs more than is left.
    expect(restateStop(budget, 6).message).toBe("€6.00 is left.");
  });

  const dearCards = Array.from({ length: 20 }, (_, i) =>
    spell(`Dear Card ${String(i).padStart(2, "0")}`, "B", 150 + i * 10),
  );

  it("small budgets build exactly as before, with or without the expensive view", () => {
    const w = world({ dear: dearCards.map((c) => [c, 70] as [CompactCard, number]) });
    for (const b of [0, 5, 25, 60, 100]) {
      const a = w.build(b, true);
      const z = w.build(b, false);
      expect(
        a.picks.map((p) => [p.card.oid, p.qty]),
        `${b} EUR`,
      ).toEqual(z.picks.map((p) => [p.card.oid, p.qty]));
    }
  });

  it("a large budget is used while worthy cards remain, and the rest is explained", () => {
    const w = world({ dear: dearCards.map((c) => [c, 70] as [CompactCard, number]) });
    const at = (b: number) => w.build(b);
    const d2000 = at(2000);
    const d5000 = at(5000);
    expect(d2000.buys.totalEur).toBeGreaterThan(1500);
    expect(d5000.buys.totalEur).toBeGreaterThan(d2000.buys.totalEur);
    // All 20 cost 4900 EUR together: 5000 buys them all and says nothing else is worth it.
    expect(d5000.upgrades?.length).toBe(20);
    expect(d5000.upgradeStop).toBe(
      `Nothing else is clearly better than a card in the deck, at any price, so €${(5000 - d5000.buys.totalEur).toFixed(2)} stays unspent.`,
    );
    expect(d2000.upgradeStop).toMatch(
      /^The next card worth buying, Dear Card \d+, costs €\d+\.00; €[\d.]+ is left\.$/,
    );
  });
});

describe("T-157: the expensive view's weight holds at its 500 EUR level (owner, 2026-12-09)", () => {
  it("expensiveWeightFor is budgetEase up to 500 EUR and never more than its 500 EUR value above", () => {
    const at500 = budgetEase(EXPENSIVE_CAP_EUR);
    expect(EXPENSIVE_CAP_EUR).toBe(500);
    expect(at500).toBeCloseTo(0.537, 3);
    for (const b of [0, 50, 100, 150, 200, 350, 499, 500])
      expect(expensiveWeightFor(b), `${b} EUR`).toBe(budgetEase(b));
    for (const b of [501, 750, 1000, 2000, 5000, Number.POSITIVE_INFINITY]) {
      expect(expensiveWeightFor(b), `${b} EUR`).toBe(at500);
    }
    expect(expensiveWeightFor(Number.NaN)).toBe(0);
    expect(expensiveWeightFor(-5)).toBe(0);
  });

  it("a card only a weight above the 500 EUR one would buy is not bought at 1000, 2000 or 5000 EUR", () => {
    // Page 16 %, expensive decks 30 %: lifted to about 23 % at the 500 EUR weight (no clear gain over 15 %),
    // to about 30 % at full weight (a clear gain).
    const tithe = spell("Dear Tithe", "B", 40);
    const w = world({ page: [[tithe, 16]], dear: [[tithe, 30]] });
    expect(names(w.run({ budgetEur: 5000, expensive: w.expensive, expensiveWeight: 1 }))).toEqual([
      "Dear Tithe",
    ]);
    expect(
      names(
        w.run({ budgetEur: 5000, expensive: w.expensive, expensiveWeight: budgetEase(EXPENSIVE_CAP_EUR) }),
      ),
    ).toEqual([]);
    for (const b of [500, 1000, 2000, 5000]) {
      expect(
        w.build(b).picks.some((p) => p.card.oid === tithe.oid),
        `${b} EUR`,
      ).toBe(false);
    }
  });

  it("a card the 500 EUR weight buys is still bought above 500 EUR", () => {
    const tithe = spell("Dear Tithe", "B", 40);
    const w = world({ page: [[tithe, 16]], dear: [[tithe, 60]] });
    for (const b of [500, 1000, 2000, 5000]) {
      expect(
        w.build(b).picks.some((p) => p.card.oid === tithe.oid),
        `${b} EUR`,
      ).toBe(true);
    }
  });

  it("budgets up to 500 EUR build as before: the builder passes budgetEase of the budget", () => {
    const tithe = spell("Dear Tithe", "B", 40);
    const w = world({ page: [[tithe, 16]], dear: [[tithe, 60]], pool: [] });
    for (const b of [150, 200, 350, 500]) {
      const built = w.build(b);
      const base = buildDeck(
        w.cmd,
        w.own,
        w.pool,
        w.edhrec,
        w.roles,
        {},
        { seed: 1, budgetEur: b, upgrades: false },
      );
      const asBefore = upgradeDeck(base, w.own, w.pool, w.edhrec, w.roles, {
        budgetEur: b - base.buys.totalEur,
        expensive: w.expensive,
        expensiveWeight: budgetEase(b),
      });
      expect(
        built.picks.map((p) => [p.card.oid, p.qty]),
        `${b} EUR`,
      ).toEqual(asBefore.picks.map((p) => [p.card.oid, p.qty]));
    }
  });
});
