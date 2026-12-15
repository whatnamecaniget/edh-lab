/**
 * T-149: big budgets buy speed and consistency. The builder lays a foundation (synergy, then popularity,
 * cheap first; today's small-budget behaviour), then spends what is left on swaps that are clearly better.
 * Power cards (a short list plus the Game Changers) count as strong whatever their EDHREC popularity, combos
 * with the commander come in when they fit, the price penalty, the inclusion floor and the ramp and tutor
 * caps ease as the budget grows, and lands that always enter tapped are kept in check.
 */
import { describe, expect, it } from "vitest";
import {
  type BuiltDeck,
  bracketCombos,
  budgetEase,
  buildDeck,
  deckBracket,
  landColours,
  POWER_CARDS,
  powerCardsFor,
} from "../../src/build/index.ts";
import { basicFloor } from "../../src/build/targets.ts";
import type { CompactCard } from "../../src/card.ts";
import { isLand } from "../../src/card-helpers.ts";
import type { ComboInput, EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { alwaysTapped, THEME_MARGIN, THEME_TOP } from "../../src/upgrade/swaps.ts";
import { basics, commander, mk, own } from "./fixtures.ts";

const zethi = commander("Zethi, Arcane Blademaster", "WU", {
  text: "Multikicker {W/U}\nWhenever Zethi attacks, copy each exiled card you own with a kick counter on it.",
});
const tp = { ...mk({ name: "Teferi's Protection", ci: "W", type: "Instant", eur: 33.7 }), gc: true };
const rhystic = { ...mk({ name: "Rhystic Study", ci: "U", type: "Enchantment", eur: 37.32 }), gc: true };
const vault = { ...mk({ name: "Mana Vault", ci: "", type: "Artifact", eur: 61.85, mv: 1 }), gc: true };
const vampiric = { ...mk({ name: "Vampiric Tutor", ci: "B", type: "Instant", eur: 40.57 }), gc: true };
const crypt = mk({ name: "Mana Crypt", ci: "", type: "Artifact", eur: 34.86, legality: "banned" });
const pricey = mk({ name: "Pricey Staple", ci: "U", type: "Instant", eur: 8 });
const fringe = mk({ name: "Fringe Pick", ci: "W", type: "Instant", eur: 0.5 });
/** 100 cheap spells for the page, inclusion falling from 60 % to 11 %. */
const page: CompactCard[] = Array.from({ length: 100 }, (_, i) =>
  mk({
    name: `Page Spell ${String(i).padStart(3, "0")}`,
    ci: i % 2 ? "W" : "U",
    mv: 1 + (i % 6),
    type: i % 3 ? "Creature — Test" : "Instant",
    eur: 0.2 + (i % 7) * 0.4,
  }),
);
const world: CompactCard[] = [
  zethi,
  tp,
  rhystic,
  vault,
  vampiric,
  crypt,
  pricey,
  fringe,
  ...page,
  ...basics(),
];
const pageOf = (tpInclusion = 22.8, synergy = 0.05, fringeInclusion = 7): EdhrecInput => ({
  commanders: {
    [zethi.oid]: {
      deckCount: 1000,
      themes: [],
      cards: [
        ...page.map((c, i) => [c.oid, 60 - i * 0.5, synergy] as const),
        [tp.oid, tpInclusion, 0.078],
        [pricey.oid, 55, 0.2],
        [fringe.oid, fringeInclusion, 0.8],
      ],
    },
  },
});
const edhrec = pageOf();
const roles: RolesInput = {
  ramp: [vault.oid, ...page.filter((_, i) => i % 9 === 0).map((c) => c.oid)],
  draw: [rhystic.oid, ...page.filter((_, i) => i % 8 === 1).map((c) => c.oid)],
  removal: page.filter((_, i) => i % 10 === 2).map((c) => c.oid),
  tutor: [vampiric.oid, ...page.filter((_, i) => i % 40 === 3).map((c) => c.oid)],
  "protects-creature": [tp.oid, ...page.filter((_, i) => i % 12 === 5).map((c) => c.oid)],
};
const lock: ComboInput = {
  id: "zethi-tp",
  cards: [
    { name: zethi.name, oracleId: zethi.oid },
    { name: tp.name, oracleId: tp.oid },
  ],
  produces: ["Lock"],
  identity: "WU",
};
const combos = [lock];
/** A made-up collection: the first 40 page cards. */
const collection: OwnedCard[] = own(page.slice(0, 40));
const build = (
  budgetEur: number,
  opts: {
    collection?: OwnedCard[];
    edhrec?: EdhrecInput;
    combos?: ComboInput[];
    targets?: object;
    upgrades?: boolean;
    bracket?: 1 | 2 | 3 | 4 | 5;
  } = {},
): BuiltDeck =>
  buildDeck(zethi, opts.collection ?? collection, world, opts.edhrec ?? edhrec, roles, opts.targets ?? {}, {
    seed: 1,
    budgetEur,
    combos: opts.combos ?? combos,
    upgrades: opts.upgrades ?? true,
    ...(opts.bracket ? { bracket: opts.bracket } : {}),
  });
/** The foundation alone (stage 1), without the upgrades bought with what it leaves. */
const foundation = (budgetEur: number): BuiltDeck => build(budgetEur, { combos: [], upgrades: false });
const has = (deck: BuiltDeck, c: CompactCard): boolean => deck.picks.some((p) => p.card.oid === c.oid);

describe("T-149: the power card list", () => {
  it("is short, one name per card, every group explained by its name", () => {
    const names = Object.values(POWER_CARDS).flat();
    expect(names.length).toBeLessThanOrEqual(40);
    expect(new Set(names).size).toBe(names.length);
    for (const [group, list] of Object.entries(POWER_CARDS)) expect(list.length, group).toBeGreaterThan(0);
  });

  it("CR 903.4 / 903.5c: offers only cards inside the colour identity, and never a banned card", () => {
    const found = powerCardsFor(world, "WU").map((c) => c.name);
    expect(found).toContain("Rhystic Study");
    expect(found).toContain("Teferi's Protection");
    // T-152: fast mana that costs life, a card or later turns is no power card (T-157's Forge games).
    expect(found).not.toContain("Mana Vault");
    expect(found).not.toContain("Vampiric Tutor");
    expect(found).not.toContain("Mana Crypt");
    expect(powerCardsFor(world, "B").map((c) => c.name)).toContain("Vampiric Tutor");
  });
});

describe("T-149: combos with the commander", () => {
  it("Zethi + Teferi's Protection: in the deck when the card is owned", () => {
    // Commander Brackets: a two-card combo needs bracket 4 or 5 (T-173); the default, 3, leaves it out.
    const deck = build(0, { collection: [...collection, { oid: tp.oid, qty: 1 }], bracket: 4 });
    expect(has(deck, tp)).toBe(true);
    expect(deck.picks.find((p) => p.card.oid === tp.oid)?.reason).toMatch(/combo/i);
    expect(has(build(0, { collection: [...collection, { oid: tp.oid, qty: 1 }] }), tp)).toBe(false);
  });

  it("Zethi + Teferi's Protection: bought when the budget can pay for it", () => {
    const deck = build(50, { bracket: 4 });
    expect(has(deck, tp)).toBe(true);
    const pick = deck.picks.find((p) => p.card.oid === tp.oid);
    expect(pick?.source).toBe("buy");
    expect(pick?.reason).toMatch(/Combo with Zethi, Arcane Blademaster/);
    expect(deck.buys.totalEur).toBeLessThanOrEqual(50);
    expect(has(build(30, { bracket: 4 }), tp)).toBe(false);
    expect(has(build(50), tp)).toBe(false);
  });

  it("never forced: not when the commander's page barely plays the piece, or without combo data", () => {
    const piece = mk({ name: "Test Combo Piece", ci: "U", type: "Instant", eur: 5 });
    const w = [...world, piece];
    const base = edhrec.commanders[zethi.oid] as EdhrecInput["commanders"][string];
    const e: EdhrecInput = {
      commanders: { [zethi.oid]: { ...base, cards: [...base.cards, [piece.oid, 3, 0]] } },
    };
    const k: ComboInput = {
      ...lock,
      id: "piece",
      cards: [lock.cards[0] as never, { name: piece.name, oracleId: piece.oid }],
    };
    const deck = buildDeck(zethi, collection, w, e, roles, {}, { seed: 1, budgetEur: 50, combos: [k] });
    expect(has(deck, piece)).toBe(false);
    expect(has(build(50, { combos: [] }), tp)).toBe(false);
  });

  it("CR 903.4: a combo outside the deck's colour identity is ignored", () => {
    const off: ComboInput = { ...lock, identity: "WUB" };
    expect(has(build(50, { combos: [off] }), tp)).toBe(false);
  });
});

describe("T-149: the budget eases the limits", () => {
  it("budgetEase is 0 up to 100 EUR, 1 from 2000 EUR, and rises in between", () => {
    expect(budgetEase(0)).toBe(0);
    expect(budgetEase(100)).toBe(0);
    expect(budgetEase(2000)).toBe(1);
    expect(budgetEase(5000)).toBe(1);
    let prev = 0;
    for (const b of [150, 200, 500, 1000, 1500]) {
      const e = budgetEase(b);
      expect(e).toBeGreaterThan(prev);
      expect(e).toBeLessThan(1);
      prev = e;
    }
  });

  it("the price penalty eases: the foundation buys an 8 EUR staple with 500 EUR, not with 100", () => {
    expect(has(foundation(100), pricey)).toBe(false);
    expect(has(foundation(500), pricey)).toBe(true);
  });

  it("the 10 % inclusion floor eases: an 8 % card with strong synergy is bought only with a big budget", () => {
    const e = pageOf(22.8, 0.05, 8);
    expect(has(build(100, { edhrec: e, combos: [], upgrades: false }), fringe)).toBe(false);
    expect(has(build(500, { edhrec: e, combos: [], upgrades: false }), fringe)).toBe(true);
  });

  it("T-152: the foundation's price penalty and inclusion floor hold at their 500 EUR level", () => {
    const at500 = foundation(500).picks.map((p) => [p.card.oid, p.qty]);
    for (const b of [1000, 2000, 5000])
      expect(
        foundation(b).picks.map((p) => [p.card.oid, p.qty]),
        `${b}`,
      ).toEqual(at500);
  });

  it("budgets up to 100 EUR build the foundation as before: stage 2 only spends what it leaves", () => {
    for (const b of [0, 10, 50, 100]) {
      const f = foundation(b);
      const d = build(b, { combos: [] });
      const kept = f.picks.filter((p) => !d.picks.some((q) => q.card.oid === p.card.oid && q.qty === p.qty));
      // Every card the foundation picked stays unless an upgrade replaced it.
      for (const p of kept)
        expect(
          (d.upgrades ?? []).some((u) => u.replaces.oid === p.card.oid),
          p.card.name,
        ).toBe(true);
    }
  });

  it("the ramp and tutor caps ease; targets you set are kept", () => {
    const small = build(50);
    const big = build(2000);
    expect(small.targets.roles.ramp.max).toBe(16);
    expect(small.targets.roles.tutor.max).toBe(5);
    expect(big.targets.roles.ramp.max).toBe(20);
    expect(big.targets.roles.tutor.max).toBe(7);
    expect(big.targets.roles.draw).toEqual(small.targets.roles.draw);
    const set = build(2000, { targets: { roles: { ramp: { max: 12 }, tutor: { max: 3 } } } });
    expect(set.targets.roles.ramp.max).toBe(12);
    expect(set.targets.roles.tutor.max).toBe(3);
  });
});

describe("T-149: power cards", () => {
  it("an owned power card is not cut for cheap popular buys", () => {
    const deck = build(50, { collection: [...collection, { oid: rhystic.oid, qty: 1 }] });
    expect(has(deck, rhystic)).toBe(true);
  });

  // Page cards with no synergy: no theme to keep, so power cards replace the weakest of them.
  const plainPage = pageOf(22.8, 0);

  it("a big budget buys power cards off the EDHREC page, each as an upgrade that says what it replaces and why", () => {
    const deck = build(2000, { edhrec: plainPage });
    expect(deck.validation.ok).toBe(true);
    expect(deck.buys.totalEur).toBeLessThanOrEqual(2000);
    expect(has(deck, rhystic)).toBe(true);
    // T-152: Mana Vault is not bought for being fast; the page does not play it.
    expect(has(deck, vault)).toBe(false);
    expect(has(deck, vampiric)).toBe(false);
    expect((deck.upgrades ?? []).length).toBeGreaterThan(0);
    for (const u of deck.upgrades ?? []) {
      expect(has(deck, u.card), u.card.name).toBe(true);
      expect(has(deck, u.replaces), u.replaces.name).toBe(false);
      expect(u.eur).toBeGreaterThan(0);
      expect(u.reasons.length).toBeGreaterThan(0);
      const pick = deck.picks.find((p) => p.card.oid === u.card.oid);
      expect(pick?.why).toBe("upgrade");
      expect(pick?.reason).toContain(`Replaces ${u.replaces.name}`);
    }
    expect((deck.upgrades ?? []).map((u) => u.card.name)).toContain("Rhystic Study");
  });

  it("T-152: a power card replaces a core theme card (the page's THEME_TOP) only when clearly better by THEME_MARGIN", () => {
    // Every page card has synergy 0.05: all are theme cards, the 40 with the most synergy (ties by oracle id) the core.
    const ranked = [fringe, pricey, tp, ...[...page].sort((a, b) => (a.oid < b.oid ? -1 : 1))];
    const core = new Set(ranked.slice(0, THEME_TOP).map((c) => c.oid));
    const deck = build(2000);
    const ups = deck.upgrades ?? [];
    expect(ups.map((u) => u.card.name)).toContain("Rhystic Study");
    for (const u of ups)
      if (core.has(u.replaces.oid) && !core.has(u.card.oid))
        expect(u.gain, u.card.name).toBeGreaterThanOrEqual(0.1 + THEME_MARGIN - 1e-9);
  });

  it("small budgets get no upgrades; unspent money is said to be unspent", () => {
    expect(build(0).upgrades).toEqual([]);
    const deck = build(5000);
    expect(deck.buys.totalEur).toBeLessThan(5000);
    expect(deck.upgradeStop).toMatch(/clearly better/);
  });

  it("the bracket counts Game Changers and the combos in the deck", () => {
    const owned = build(0, { collection: [...collection, { oid: tp.oid, qty: 1 }], bracket: 4 });
    const b = deckBracket(owned, combos);
    expect(b.gameChangers).toBe(1);
    expect(b.combos).toBe(1);
    expect(b.bracket).toBeGreaterThanOrEqual(3);
    expect(deckBracket(build(0), combos).combos).toBe(0);
    expect(deckBracket(build(2000, { edhrec: plainPage, bracket: 4 }), combos).gameChangers).toBeGreaterThan(
      b.gameChangers,
    );
  });
});

describe("T-149: lands", () => {
  it("CR 106.6: a land whose coloured mana can only be spent on some spells makes colourless mana for the deck", () => {
    const seedcore = mk({
      name: "The Seedcore",
      type: "Land",
      text: "{T}: Add {C}.\n{T}: Add one mana of any color. Spend this mana only to cast Phyrexian creature spells.",
    });
    const tower = mk({
      name: "Command Tower",
      type: "Land",
      text: "{T}: Add one mana of any color in your commander's color identity.",
    });
    expect(landColours(seedcore, "WUBG")).toBe("");
    expect(landColours(tower, "WUBG")).toBe("WUBG");
  });

  const tappedWorld = (ci: string, lands: CompactCard[], owned = true) => {
    const cmd = commander("Tapped Boss", ci);
    const spells = Array.from({ length: 62 }, (_, i) =>
      mk({ name: `Own Spell ${i}`, ci: ci[i % ci.length] as string }),
    );
    const w = [cmd, ...spells, ...lands, ...basics()];
    const e: EdhrecInput = {
      commanders: {
        [cmd.oid]: {
          deckCount: 1,
          themes: [],
          cards: [...spells, ...lands].map((c) => [c.oid, 40, 0] as const),
        },
      },
    };
    const collection = own(owned ? [...spells, ...lands] : spells);
    return buildDeck(cmd, collection, w, e, {}, {}, { seed: 1, budgetEur: owned ? 0 : 100 });
  };
  const tapped = (deck: BuiltDeck): CompactCard[] =>
    deck.picks.filter((p) => isLand(p.card) && alwaysTapped(p.card)).map((p) => p.card);

  it("CR 614.1d: at most 4 lands that always enter tapped, even when 10 fixing ones are owned", () => {
    const tri = Array.from({ length: 10 }, (_, i) =>
      mk({
        name: `Test Tri ${i}`,
        ci: "WUBG",
        type: "Land",
        text: "This land enters tapped.\n{T}: Add {W}, {U}, or {B}.",
      }),
    );
    const deck = tappedWorld("WUBG", tri);
    expect(tapped(deck).length).toBe(4);
  });

  it("CR 614.1d: no bought land that always enters tapped and makes fewer than 3 of the deck's colours (Valakut in mono-red, Path of Ancestry in two colours); owned ones stay, at most 4", () => {
    const valakut = mk({
      name: "Valakut, the Molten Pinnacle",
      ci: "R",
      type: "Land",
      text: "This land enters tapped.\n{T}: Add {R}.",
    });
    expect(tapped(tappedWorld("R", [valakut], false))).toEqual([]);
    expect(tapped(tappedWorld("R", [valakut])).map((c) => c.name)).toEqual([valakut.name]);
    const path = mk({
      name: "Path of Ancestry",
      type: "Land",
      text: "This land enters tapped.\n{T}: Add one mana of any color in your commander's color identity.",
    });
    const gates = Array.from({ length: 3 }, (_, i) =>
      mk({
        name: `Test Gate ${i}`,
        ci: "WB",
        type: "Land — Gate",
        text: "This land enters tapped.\n{T}: Add {W} or {B}.",
      }),
    );
    expect(tapped(tappedWorld("WB", [path, ...gates], false))).toEqual([]);
    expect(tapped(tappedWorld("WUB", [path], false)).map((c) => c.name)).toEqual(["Path of Ancestry"]);
    // Owned: the small-budget baseline keeps them (guildgates, Golgari Rot Farm), up to the cap of 4.
    expect(tapped(tappedWorld("WB", [path, ...gates])).length).toBe(4);
    const more = Array.from({ length: 3 }, (_, i) =>
      mk({
        name: `Test Gate ${i + 3}`,
        ci: "WB",
        type: "Land — Gate",
        text: "This land enters tapped.\n{T}: Add {W} or {B}.",
      }),
    );
    expect(tapped(tappedWorld("WB", [path, ...gates, ...more])).length).toBe(4);
  });
});

describe("T-149: the bracket counts combo lines, not Spellbook variants (review round 1)", () => {
  const piece = (n: string) => ({ name: n, oracleId: n });
  const k = (id: string, names: string[], produces = ["Infinite tokens"]): ComboInput => ({
    id,
    cards: names.map(piece),
    produces,
    identity: "R",
  });
  const cmd = new Set(["Krenko"]);
  const count = (have: string[], combos: ComboInput[]) =>
    bracketCombos(new Set(have), "BR", combos, cmd).length;

  it("three-card combos do not count (the official brackets limit two-card combos)", () => {
    const variants = ["Warchief", "Chieftain", "Fervor", "Mass Hysteria"].map((x, i) =>
      k(`v${i}`, ["Krenko", "Skirk Prospector", x]),
    );
    expect(
      count(["Krenko", "Skirk Prospector", "Warchief", "Chieftain", "Fervor", "Mass Hysteria"], variants),
    ).toBe(0);
  });

  it("variants that share a card other than the commander are one line; the same two cards count once", () => {
    const crusade = [
      k("a", ["Cathars' Crusade", "Ashnod's Altar"]),
      k("b", ["Cathars' Crusade", "Viscera Seer"]),
    ];
    expect(count(["Cathars' Crusade", "Ashnod's Altar", "Viscera Seer"], crusade)).toBe(1);
    expect(count(["Sword", "Heavy"], [k("x", ["Sword", "Heavy"]), k("y", ["Heavy", "Sword"])])).toBe(1);
  });

  it("two combos with the commander that share nothing else are two lines; a combo with no infinite, win or lock is none", () => {
    const two = [k("p", ["Krenko", "Piece A"]), k("q", ["Krenko", "Piece B"])];
    expect(count(["Krenko", "Piece A", "Piece B"], two)).toBe(2);
    expect(count(["A", "B"], [k("d", ["A", "B"], ["Card draw"])])).toBe(0);
    expect(count(["A", "B"], [k("w", ["A", "B"], ["Win the game"])])).toBe(1);
    expect(count(["A", "B"], [k("l", ["A", "B"], ["Lock"])])).toBe(1);
  });
});

describe("T-149: bought lands leave basics for the cards that search for them (review round 1)", () => {
  it("one basic land per card that searches for a basic land stays in the deck", () => {
    const cmd = commander("Fetch Boss", "WUBG");
    const searchers = Array.from({ length: 6 }, (_, i) =>
      mk({
        name: `Test Search ${i}`,
        ci: "G",
        type: "Sorcery",
        text: "Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
      }),
    );
    const spells = Array.from({ length: 56 }, (_, i) =>
      mk({ name: `Own Spell ${i}`, ci: "WUBG"[i % 4] as string }),
    );
    const duals = Array.from({ length: 40 }, (_, i) =>
      mk({ name: `Test Dual ${i}`, ci: ["WU", "UB", "BG", "GW"][i % 4] as string, type: "Land", eur: 0.5 }),
    );
    const w = [cmd, ...searchers, ...spells, ...duals, ...basics()];
    const e: EdhrecInput = {
      commanders: {
        [cmd.oid]: {
          deckCount: 1,
          themes: [],
          cards: [...spells, ...searchers, ...duals].map((c) => [c.oid, 50, 0] as const),
        },
      },
    };
    const deck = buildDeck(
      cmd,
      own([...searchers, ...spells]),
      w,
      e,
      {},
      {},
      { seed: 1, budgetEur: 100, upgrades: false },
    );
    const basicCount = deck.picks.filter((p) => p.source === "basic").reduce((n, p) => n + p.qty, 0);
    expect(deck.picks.filter((p) => p.land && p.source === "buy").length).toBeGreaterThan(20);
    // T-173: and never fewer than the floor of basics the upgrader keeps too (basicFloor).
    expect(basicCount).toBe(Math.max(6, basicFloor(deck.targets.lands)));
  });
});
