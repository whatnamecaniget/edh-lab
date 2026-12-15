/**
 * T-173: deck builder and upgrader fixes from the deck-quality audit (docs/audit/deck-quality.md): money kept
 * for lands, a per-card price ceiling in the first pass, fetchlands as colour sources, basics split by
 * Karsten's source counts, role minimums kept by the upgrader, a bracket option, the land count from the
 * spells and one floor of basic lands. Synthetic worlds; the real-data numbers are in the report.
 */
import { describe, expect, it } from "vitest";
import { addCard, removeCard } from "../../src/build/edit.ts";
import { type BuiltDeck, buildDeck } from "../../src/build/index.ts";
import { colourNeeds, deckStats, karstenSources, landSources } from "../../src/build/stats.ts";
import { basicFloor, landsFor } from "../../src/build/targets.ts";
import type { CompactCard } from "../../src/card.ts";
import type { ComboInput, EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { fetchWants } from "../../src/upgrade/swaps.ts";
import { suggestUpgrades } from "../../src/upgrade/upgrade.ts";
import { basics, commander, mk } from "./fixtures.ts";

const spell = (
  name: string,
  ci: string,
  mc: string,
  mv: number,
  extra: Partial<CompactCard> = {},
): CompactCard => ({
  ...mk({ name, ci, mv, type: "Creature — Test" }),
  mc,
  ...extra,
});
const land = (name: string, ci: string, text: string, eur = 0.3, type = "Land"): CompactCard =>
  mk({ name, ci, mv: 0, type, text, eur });

const TOWER = land(
  "Command Tower",
  "",
  "{T}: Add one mana of any color in your commander's color identity.",
  0.2,
);
const fetchText = (a: string, b: string): string =>
  `{T}, Pay 1 life, Sacrifice this land: Search your library for a ${a} or ${b} card, put it onto the battlefield, then shuffle.`;
const MARSH_FLATS = land("Marsh Flats", "", fetchText("Plains", "Swamp"), 0.5);
const VERDANT = land("Verdant Catacombs", "", fetchText("Swamp", "Forest"), 0.5);
const STRAND = land("Flooded Strand", "", fetchText("Plains", "Island"), 0.5);

interface Listing {
  card: CompactCard;
  inc: number;
  syn?: number;
}
function page(cmd: CompactCard, list: readonly Listing[]): EdhrecInput {
  return {
    commanders: {
      [cmd.oid]: {
        n: 1,
        deckCount: 1000,
        themes: [],
        cards: list.map((l) => [l.card.oid, l.inc, l.syn ?? 0] as [string, number, number]),
      },
    },
  };
}
const pool = (cmds: readonly CompactCard[], list: readonly Listing[], extra: readonly CompactCard[] = []) => [
  ...cmds,
  ...list.map((l) => l.card),
  ...extra,
  ...basics(),
];
const own = (cs: readonly CompactCard[]): OwnedCard[] => cs.map((c) => ({ oid: c.oid, qty: 1 }));
const qty = (d: BuiltDeck, name: string): number => d.picks.find((p) => p.card.name === name)?.qty ?? 0;
const has = (d: BuiltDeck, name: string): boolean => qty(d, name) > 0;
const basicCount = (d: BuiltDeck): number =>
  d.picks.filter((p) => p.source === "basic").reduce((n, p) => n + p.qty, 0);
const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

describe("T-173 land sources and Karsten counts", () => {
  it("CR 701.23: a fetchland is a source of the basic land types it can fetch", () => {
    expect(landSources(MARSH_FLATS, "WB")).toBe("WB");
    expect(landSources(VERDANT, "WB")).toBe("B");
    expect(landSources(STRAND, "BG")).toBe("");
    expect(landSources(TOWER, "WB")).toBe("WB");
    const cmd = commander("Duo", "WB");
    const stats = deckStats(
      [cmd],
      [
        {
          card: MARSH_FLATS,
          qty: 1,
          source: "owned",
          why: "land",
          reason: "",
          roles: [],
          eur: 0,
          land: true,
        },
      ],
      "WB",
    );
    expect(stats.colourSources).toMatchObject({ W: 1, B: 1 });
  });

  it("Karsten's 99-card source counts by pips and mana value", () => {
    expect(karstenSources(1, 1)).toBe(19);
    expect(karstenSources(2, 3)).toBe(28);
    expect(karstenSources(3, 3)).toBe(36);
    expect(karstenSources(0, 3)).toBe(0);
    const cmd = spell("Duo", "WB", "{W}{B}", 2, { type: "Legendary Creature — Human" });
    const bb = range(5).map((i) => spell(`BB ${i}`, "B", "{1}{B}{B}", 3));
    const one = spell("One W", "W", "{W}{W}{W}", 3);
    // One odd card does not set the need: the third most demanding W card does (here the commander's 1 pip).
    expect(colourNeeds([cmd], [...bb, one], "WB")).toMatchObject({ W: 18, B: 28 });
  });

  it("basic lands go to the colour furthest below its Karsten need, not by pip share", () => {
    const cmd = spell("Duo", "WB", "{W}{B}", 2, { type: "Legendary Creature — Human" });
    const list: Listing[] = [
      ...range(52).map((i) => ({ card: spell(`Black ${i}`, "B", "{1}{B}{B}", 3), inc: 40 })),
      ...range(10).map((i) => ({ card: spell(`White ${i}`, "W", "{W}", 1), inc: 40 })),
    ];
    const d = buildDeck(
      cmd,
      own(list.map((l) => l.card)),
      pool([cmd], list),
      page(cmd, list),
      {},
      {},
      { budgetEur: 0 },
    );
    // Karsten: W wants 19 sources, B 28, so about 40 % of the basics are Plains (pip share gave 15 %).
    expect(qty(d, "Plains")).toBeGreaterThanOrEqual(12);
    expect(qty(d, "Swamp")).toBeGreaterThan(qty(d, "Plains"));
  });
});

describe("T-173 first pass: money for lands and a price ceiling", () => {
  it("keeps money for Command Tower and a cheap dual before spells spend the budget", () => {
    const cmd = commander("Duo", "WB");
    const dual = land("Scrubland", "WB", "", 0.6, "Land — Plains Swamp");
    const list: Listing[] = [
      { card: TOWER, inc: 90 },
      { card: dual, inc: 40 },
      ...range(70).map((i) => ({
        card: spell(`Spell ${i}`, i % 2 ? "W" : "B", i % 2 ? "{W}" : "{B}", 2, { eur: 0.5 }),
        inc: 50,
      })),
    ];
    const d = buildDeck(cmd, [], pool([cmd], list), page(cmd, list), {}, {}, { budgetEur: 30 });
    expect(has(d, "Command Tower")).toBe(true);
    expect(has(d, "Scrubland")).toBe(true);
    expect(d.buys.totalEur).toBeLessThanOrEqual(30);
  });

  it("caps a first-pass buy at about 3 x the budget left per open slot, so the slots get spells", () => {
    const cmd = commander("Blue", "U");
    const dear = range(40).map((i) => spell(`Dear ${i}`, "U", "{U}", 2, { eur: 30 }));
    const cheap = range(80).map((i) => spell(`Cheap ${i}`, "U", "{U}", 2, { eur: 1.5 }));
    const list: Listing[] = [
      ...dear.map((card) => ({ card, inc: 99, syn: 1 })),
      ...cheap.map((card) => ({ card, inc: 12 })),
    ];
    const roles: RolesInput = {
      draw: dear.slice(0, 20).map((c) => c.oid),
      removal: dear.slice(20).map((c) => c.oid),
    };
    const d = buildDeck(
      cmd,
      [],
      pool([cmd], list),
      page(cmd, list),
      roles,
      {},
      { budgetEur: 200, upgrades: false },
    );
    expect(d.stats.nonlands).toBeGreaterThanOrEqual(55);
    // The ceiling is on what is left per open slot: the first buys (the role step) stay cheap; once the slots
    // are nearly full, money left over may buy a dear card.
    const roleBuys = d.picks.filter((p) => p.source === "buy" && p.why === "role");
    expect(Math.max(0, ...roleBuys.map((p) => p.eur ?? 0))).toBeLessThanOrEqual((3 * 200) / 60);
    // The roles stay short, and the message says the budget was the cause, not the collection.
    const draw = d.shortfalls.find((s) => s.role === "draw");
    expect(draw?.message).toMatch(/budget/);
    expect(draw?.message).not.toMatch(/collection/);
  });
});

describe("T-173 fetchlands and the floor of basic lands", () => {
  it("CR 701.23: a fetchland comes with basics to fetch (2+ of each type), and never without a target", () => {
    const cmd = spell("Meren", "BG", "{2}{B}{G}", 4, { type: "Legendary Creature — Human" });
    const list: Listing[] = [
      { card: VERDANT, inc: 60 },
      { card: STRAND, inc: 60 },
      ...range(70).map((i) => ({ card: spell(`Black ${i}`, "B", "{B}{B}", 2), inc: 40 })),
    ];
    const d = buildDeck(
      cmd,
      own(list.map((l) => l.card)),
      pool([cmd], list),
      page(cmd, list),
      {},
      {},
      { budgetEur: 0 },
    );
    expect(has(d, "Verdant Catacombs")).toBe(true);
    expect(has(d, "Flooded Strand")).toBe(false);
    expect(qty(d, "Forest")).toBeGreaterThanOrEqual(2);
    expect(qty(d, "Swamp")).toBeGreaterThanOrEqual(2);
  });

  it("owned lands never take the deck below the shared floor of basics (the upgrader's MIN_BASICS)", () => {
    const cmd = commander("Duo", "WB");
    const duals = range(40).map((i) => land(`Dual ${i}`, "WB", "", 0.3, "Land — Plains Swamp"));
    const spells = range(70).map((i) => spell(`Spell ${i}`, "B", "{B}", 2));
    const list: Listing[] = [...duals, ...spells].map((card) => ({ card, inc: 30 }));
    const d = buildDeck(
      cmd,
      own([...duals, ...spells]),
      pool([cmd], list),
      page(cmd, list),
      {},
      {},
      { budgetEur: 0 },
    );
    expect(basicCount(d)).toBeGreaterThanOrEqual(basicFloor(d.targets.lands));
    expect(basicFloor(37)).toBe(10);
  });
});

describe("T-173 upgrader and fetchlands", () => {
  it("CR 701.23: a typed fetchland wants 2 basics of each type it fetches, 4 of its only one", () => {
    expect(fetchWants(STRAND, "BG")).toEqual({ W: Number.POSITIVE_INFINITY });
    expect(fetchWants(VERDANT, "BG")).toEqual({ B: 2, G: 2 });
    expect(fetchWants(MARSH_FLATS, "BG")).toEqual({ B: 4 });
    expect(fetchWants(TOWER, "BG")).toBeUndefined();
  });

  it("CR 701.23: the upgrader never brings in a fetchland with nothing to fetch", () => {
    const cmd = spell("Meren", "BG", "{2}{B}{G}", 4, { type: "Legendary Creature — Human" });
    const mine = range(62).map((i) => spell(`Black ${i}`, "B", "{B}{B}", 2));
    const list: Listing[] = [...mine.map((card) => ({ card, inc: 40 })), { card: STRAND, inc: 60 }];
    const deck = buildDeck(
      cmd,
      own(mine),
      pool([cmd], list),
      page(cmd, list),
      {},
      { lands: 37 },
      { budgetEur: 0 },
    );
    const r = suggestUpgrades(deck, own(mine), pool([cmd], list), page(cmd, list), {}, new Map(), {
      budgetEur: 50,
      lands: true,
    });
    expect(r.buys.map((b) => b.card.name)).not.toContain("Flooded Strand");
  });
});

describe("T-173 land count from the spells", () => {
  it("Karsten's formula: 31.42 + 3.13 x average mana value - 0.28 x cheap ramp and draw, held to 32..40", () => {
    expect(landsFor(2.5, 20)).toBe(34);
    expect(landsFor(4.2, 4)).toBe(40);
    expect(landsFor(1.5, 30)).toBe(32);
    expect(landsFor(3, 10)).toBe(38);
  });

  it("a low curve plays fewer lands than 37, a high one more; a land count the caller set stands", () => {
    const cmd = commander("Red", "R");
    const make = (mv: number) => range(70).map((i) => spell(`S${mv} ${i}`, "R", "{R}", mv));
    const lowList = make(1).map((card) => ({ card, inc: 30 }));
    const low = buildDeck(
      cmd,
      own(lowList.map((l) => l.card)),
      pool([cmd], lowList),
      page(cmd, lowList),
      {},
      {},
      {},
    );
    const highList = make(5).map((card) => ({ card, inc: 30 }));
    const high = buildDeck(
      cmd,
      own(highList.map((l) => l.card)),
      pool([cmd], highList),
      page(cmd, highList),
      {},
      {},
      {},
    );
    expect(low.stats.lands).toBeLessThan(37);
    expect(high.stats.lands).toBeGreaterThan(37);
    const set = buildDeck(
      cmd,
      own(lowList.map((l) => l.card)),
      pool([cmd], lowList),
      page(cmd, lowList),
      {},
      { lands: 37 },
      {},
    );
    expect(set.stats.lands).toBe(37);
  });
});

describe("T-173 upgrader keeps role minimums", () => {
  it("never swaps a role below its minimum unless the new card fills it", () => {
    const cmd = commander("Black", "B");
    const mine = range(62).map((i) => spell(`Mine ${i}`, "B", "{B}", 2));
    const buys = range(30).map((i) => spell(`Better ${i}`, "B", "{B}", 2, { eur: 1 }));
    const wipes = mine.slice(0, 2).map((c) => c.oid);
    // The wipes are the weakest cards of the deck: without the rule they leave first.
    const list: Listing[] = [
      ...mine.map((card) => ({ card, inc: wipes.includes(card.oid) ? 1 : 40 })),
      ...buys.map((card) => ({ card, inc: 90 })),
    ];
    const roles: RolesInput = { boardwipe: wipes };
    const deck = buildDeck(cmd, own(mine), pool([cmd], list), page(cmd, list), roles, {}, { budgetEur: 0 });
    expect(deck.roles.find((r) => r.role === "wipe")?.count).toBe(2);
    const r = suggestUpgrades(deck, own(mine), pool([cmd], list), page(cmd, list), roles, new Map(), {
      budgetEur: 100,
    });
    expect(r.buys.length).toBeGreaterThan(0);
    expect(r.buys.filter((b) => wipes.includes(b.replaces?.oid ?? ""))).toEqual([]);
  });
});

describe("T-173 bracket option", () => {
  const cmd = commander("Combo", "R");
  const piece = spell("Piece", "R", "{R}", 2, { eur: 1 });
  const gcs = range(8).map((i) => spell(`Changer ${i}`, "R", "{R}", 2, { eur: 1, gc: true }));
  const filler = range(80).map((i) => spell(`Filler ${i}`, "R", "{R}", 2, { eur: 0.5 }));
  const list: Listing[] = [
    { card: piece, inc: 60 },
    ...gcs.map((card) => ({ card, inc: 80 })),
    ...filler.map((card) => ({ card, inc: 30 })),
  ];
  const combos: ComboInput[] = [
    {
      id: "k1",
      cards: [
        { oracleId: cmd.oid, name: cmd.name, commander: true },
        { oracleId: piece.oid, name: piece.name },
      ],
      produces: ["Infinite damage"],
      identity: "R",
    } as ComboInput,
  ];
  const build = (bracket?: 1 | 2 | 3 | 4 | 5) =>
    buildDeck(
      cmd,
      [],
      pool([cmd], list),
      page(cmd, list),
      {},
      {},
      { budgetEur: 100, combos, ...(bracket ? { bracket } : {}) },
    );
  const gcCount = (d: BuiltDeck): number => d.picks.filter((p) => p.card.gc).length;

  it("Commander Brackets: bracket 3 (the default) has no two-card combo and at most 3 Game Changers", () => {
    const d = build();
    expect(has(d, "Piece")).toBe(false);
    expect(gcCount(d)).toBeLessThanOrEqual(3);
    expect(gcCount(d)).toBeGreaterThan(0);
  });

  it("Commander Brackets: bracket 4 allows two-card combos and 6 Game Changers; bracket 2 none", () => {
    const four = build(4);
    expect(has(four, "Piece")).toBe(true);
    expect(gcCount(four)).toBeLessThanOrEqual(6);
    expect(gcCount(four)).toBeGreaterThan(3);
    expect(gcCount(build(2))).toBe(0);
  });

  it("Commander Brackets: the upgrader respects the bracket too", () => {
    const d = buildDeck(
      cmd,
      own(filler),
      pool([cmd], list),
      page(cmd, list),
      {},
      {},
      { budgetEur: 0, combos },
    );
    const all = pool([cmd], list);
    const r3 = suggestUpgrades(d, own(filler), all, page(cmd, list), {}, new Map(), {
      budgetEur: 100,
      combos,
    });
    expect(r3.buys.some((b) => b.card.name === "Piece")).toBe(false);
    expect(r3.buys.filter((b) => b.card.gc).length).toBeLessThanOrEqual(3);
    const r4 = suggestUpgrades(d, own(filler), all, page(cmd, list), {}, new Map(), {
      budgetEur: 100,
      combos,
      bracket: 4,
    });
    expect(r4.buys.filter((b) => b.card.gc).length).toBeGreaterThan(3);
  });
});

describe("T-173 review", () => {
  const red = commander("Red", "R");
  const filler = (n: number, inc = 30) =>
    range(n).map((i) => ({ card: spell(`Filler ${inc} ${i}`, "R", "{R}", 2), inc }));

  it("Commander Brackets: a deck already past its bracket can still trade a Game Changer for a better one", () => {
    const weak = range(5).map((i) => ({
      card: spell(`Weak Changer ${i}`, "R", "{R}", 2, { gc: true }),
      inc: 10,
    }));
    const strong = { card: spell("Strong Changer", "R", "{R}", 2, { gc: true, eur: 1 }), inc: 90 };
    const mine = [...weak, ...filler(57)];
    const list = [...mine, strong];
    const deck = buildDeck(
      red,
      own(mine.map((l) => l.card)),
      pool([red], list),
      page(red, list),
      {},
      { lands: 37 },
      { budgetEur: 0, bracket: 5 },
    );
    const r = suggestUpgrades(
      deck,
      own(mine.map((l) => l.card)),
      pool([red], list),
      page(red, list),
      {},
      new Map(),
      { budgetEur: 10 },
    );
    const buy = r.buys.find((b) => b.card.name === "Strong Changer");
    expect(buy?.replaces?.name).toMatch(/^Weak Changer/);
  });

  it("Commander Brackets: the stop sentence names what the bracket keeps out", () => {
    const changers = range(3).map((i) => ({
      card: spell(`Changer ${i}`, "R", "{R}", 2, { gc: true }),
      inc: 95,
    }));
    const extra = { card: spell("Fourth Changer", "R", "{R}", 2, { gc: true, eur: 1 }), inc: 90 };
    const mine = [...changers, ...filler(59, 20)];
    const list = [...mine, extra];
    const deck = buildDeck(
      red,
      own(mine.map((l) => l.card)),
      pool([red], list),
      page(red, list),
      {},
      { lands: 37 },
      { budgetEur: 0 },
    );
    const r = suggestUpgrades(
      deck,
      own(mine.map((l) => l.card)),
      pool([red], list),
      page(red, list),
      {},
      new Map(),
      { budgetEur: 10 },
    );
    expect(r.buys.map((b) => b.card.name)).not.toContain("Fourth Changer");
    expect(r.stop.message).toMatch(
      /Not bought on purpose: Fourth Changer would take the deck past bracket 3 \(Clash\)/,
    );
  });

  it("CR 701.23: a fetchland with nothing to fetch does not block land upgrades", () => {
    const black = commander("Black", "B");
    const heath = land("Windswept Heath", "", fetchText("Forest", "Plains"), 0.5);
    const vault = land("Black Vault", "B", "{T}: Add {B}.", 1);
    const mine = range(62).map((i) => ({ card: spell(`Mine ${i}`, "B", "{B}", 2), inc: 30 }));
    const list = [...mine, { card: vault, inc: 60 }];
    const all = pool([black], list, [heath]);
    let deck = buildDeck(
      black,
      own(mine.map((l) => l.card)),
      all,
      page(black, list),
      {},
      { lands: 37 },
      { budgetEur: 0 },
    );
    const swamp = deck.picks.find((p) => p.card.name === "Swamp")?.card as CompactCard;
    deck = addCard(removeCard(deck, swamp.oid), heath, {}, { source: "owned" });
    const r = suggestUpgrades(
      deck,
      own([...mine.map((l) => l.card), heath]),
      all,
      page(black, list),
      {},
      new Map(),
      {
        budgetEur: 10,
        lands: true,
      },
    );
    expect(r.buys.map((b) => b.card.name)).toContain("Black Vault");
  });

  it("CR 305.6: lands with basic land types count as fetch targets", () => {
    // Red only in the identity (a {B}{B} commander with a red ability): Karsten wants no red sources.
    const duo = spell("Duo", "BR", "{B}{B}", 2, { type: "Legendary Creature — Human" });
    const mire = land("Bloodstained Mire", "", fetchText("Swamp", "Mountain"), 0.5);
    const crypts = range(4).map((i) => land(`Typed Dual ${i}`, "BR", "", 0.5, "Land — Swamp Mountain"));
    const spells = range(62).map((i) => ({ card: spell(`Black ${i}`, "B", "{B}{B}", 2), inc: 40 }));
    const list: Listing[] = [
      { card: mire, inc: 70 },
      ...crypts.map((card) => ({ card, inc: 60 })),
      ...spells,
    ];
    const deck = buildDeck(
      duo,
      own(list.map((l) => l.card)),
      pool([duo], list),
      page(duo, list),
      {},
      { lands: 37 },
      { budgetEur: 0 },
    );
    expect(has(deck, "Bloodstained Mire")).toBe(true);
    // Four typed duals are its red targets, so no Mountain is forced in (before: 2).
    expect(qty(deck, "Mountain")).toBeLessThan(2);
  });

  it("a short role carries a structured cause beside its message", () => {
    const blue = commander("Blue", "U");
    const dear = range(20).map((i) => spell(`Dear ${i}`, "U", "{U}", 2, { eur: 30 }));
    const cheap = range(80).map((i) => spell(`Cheap ${i}`, "U", "{U}", 2, { eur: 1.5 }));
    const list: Listing[] = [
      ...dear.map((card) => ({ card, inc: 99 })),
      ...cheap.map((card) => ({ card, inc: 12 })),
    ];
    const roles: RolesInput = { draw: dear.map((c) => c.oid) };
    const d = buildDeck(
      blue,
      [],
      pool([blue], list),
      page(blue, list),
      roles,
      {},
      { budgetEur: 50, upgrades: false },
    );
    expect(d.shortfalls.find((s) => s.role === "draw")?.cause).toBe("budget");
    const none = buildDeck(blue, [], pool([blue], list), page(blue, list), roles, {}, { budgetEur: 0 });
    expect(none.shortfalls.find((s) => s.role === "draw")?.cause).toBe("collection");
  });

  it("three colours: a cheap triome is bought before spells spend the budget", () => {
    const tri = spell("Tri", "WUB", "{W}{U}{B}", 3, { type: "Legendary Creature — Human" });
    const triome = land("Test Triome", "WUB", "", 2.5, "Land — Plains Island Swamp");
    const list: Listing[] = [
      { card: triome, inc: 40 },
      ...range(80).map((i) => ({
        card: spell(`S ${i}`, "WUB"[i % 3] as string, `{${"WUB"[i % 3]}}`, 2, { eur: 0.5 }),
        inc: 50,
      })),
    ];
    const d = buildDeck(tri, [], pool([tri], list), page(tri, list), {}, {}, { budgetEur: 30 });
    expect(has(d, "Test Triome")).toBe(true);
  });
});
