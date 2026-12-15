import { describe, expect, it } from "vitest";
import {
  addCard,
  type BuildRole,
  type BuiltDeck,
  buildDeck,
  DEFAULT_ROLE_TAGS,
  removeCard,
  resolveTargets,
  swapCards,
} from "../../src/build/index.ts";
import type { CompactCard } from "../../src/card.ts";
import { copyLimit, isBasicLand } from "../../src/card-helpers.ts";
import { isSubsetIdentity } from "../../src/colour.ts";
import type { EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { basics, commander, edhrecPage, mk, own } from "./fixtures.ts";

// A red world: commander Alpha, 120 red or colourless nonland cards, a few red lands and some off-colour cards.
const alpha = commander("Alpha", "R", { oid: "alpha" });
const reds: CompactCard[] = Array.from({ length: 120 }, (_, i) =>
  mk({
    oid: `red-${i}`,
    name: `Red ${i}`,
    ci: i % 3 === 0 ? "" : "R",
    mv: (i % 7) + 1,
    type: i % 2 === 0 ? "Creature — Goblin" : "Instant",
    eur: i % 10 === 0 ? null : 0.25 + (i % 5),
  }),
);
const redLands = Array.from({ length: 6 }, (_, i) =>
  mk({ oid: `rland-${i}`, name: `Red Land ${i}`, ci: i < 3 ? "R" : "", mv: 0, type: "Land" }),
);
const blue = mk({ oid: "blue", name: "Blue Thing", ci: "U", type: "Instant" });
const bayou = mk({ oid: "bayou", name: "Bayou", ci: "BG", mv: 0, type: "Land — Swamp Forest" });
const banned = mk({ oid: "banned", name: "Banned Thing", ci: "R", legality: "banned" });
const notLegal = mk({ oid: "notlegal", name: "Silver Thing", ci: "", legality: "not_legal" });
const world: CompactCard[] = [alpha, ...reds, ...redLands, blue, bayou, banned, notLegal, ...basics()];

/** Roles: every 8th red card ramps, every 9th draws, etc. */
function redRoles(): RolesInput {
  const tagged = (step: number, offset: number) =>
    reds.filter((_, i) => i % step === offset).map((c) => c.oid);
  return {
    ramp: tagged(8, 1),
    draw: tagged(9, 2),
    removal: tagged(10, 3),
    boardwipe: tagged(30, 4),
    tutor: tagged(40, 5),
    "protects-creature": tagged(25, 6),
    "win-condition": tagged(20, 7),
  };
}
const roles = redRoles();
const edhrec: EdhrecInput = {
  commanders: edhrecPage(alpha.oid, [banned, ...reds.slice(0, 80), redLands[0] as CompactCard, blue]),
};
const everything: OwnedCard[] = own([alpha, ...reds, ...redLands, blue, bayou, banned, notLegal]);

const build = (collection: OwnedCard[], opts = {}, targets = {}): BuiltDeck =>
  buildDeck(alpha, collection, world, edhrec, roles, targets, opts);

const count = (d: BuiltDeck): number => d.picks.reduce((n, p) => n + p.qty, 0);
const oids = (d: BuiltDeck): string[] => d.picks.map((p) => `${p.card.oid}x${p.qty}`);

describe("buildDeck: legality", () => {
  const deck = build(everything);

  it("builds a 99 that validateCommanderDeck accepts", () => {
    expect(deck.validation.errors).toEqual([]);
    expect(deck.validation.ok).toBe(true);
    expect(count(deck)).toBe(99);
    expect(deck.validation.stats.total).toBe(100);
  });

  it("CR 903.5c: every card is inside the commander's colour identity (CR 903.4)", () => {
    for (const p of deck.picks) expect(isSubsetIdentity(p.card.ci, "R")).toBe(true);
    expect(deck.picks.some((p) => p.card.oid === blue.oid || p.card.oid === bayou.oid)).toBe(false);
  });

  it("CR 903.5b: one copy of each card except basic lands", () => {
    const names = deck.picks.map((p) => p.card.name);
    expect(new Set(names).size).toBe(names.length);
    for (const p of deck.picks) if (p.qty > 1) expect(copyLimit(p.card)).toBe(Number.POSITIVE_INFINITY);
    const mountain = deck.picks.find((p) => p.card.name === "Mountain");
    expect(mountain?.source).toBe("basic");
    expect(mountain?.qty).toBeGreaterThan(1);
  });

  it("CR 903.5b: basic lands are free and need not be owned", () => {
    for (const p of deck.picks.filter((x) => isBasicLand(x.card))) {
      expect(p.source).toBe("basic");
      expect(p.card.name).not.toMatch(/Snow/);
    }
    expect(deck.buys.count).toBe(0);
  });

  it("skips banned and not-legal cards even when owned", () => {
    expect(deck.picks.some((p) => p.card.oid === banned.oid || p.card.oid === notLegal.oid)).toBe(false);
  });

  it("CR 903.3: the commander is never in the 99, even when owned", () => {
    expect(deck.picks.some((p) => p.card.oid === alpha.oid)).toBe(false);
  });

  it("only uses owned cards and basics without a budget", () => {
    const owned = new Set(everything.map((o) => o.oid));
    for (const p of deck.picks) {
      if (p.source === "owned") expect(owned.has(p.card.oid)).toBe(true);
      else expect(p.source).toBe("basic");
    }
  });

  it("honours the land target (T-173: from the spells, landsFor, unless set)", () => {
    expect(deck.stats.lands).toBe(deck.targets.lands);
    expect(deck.stats.nonlands).toBe(99 - deck.targets.lands);
    const d36 = build(everything, {}, { lands: 36 });
    expect(d36.stats.lands).toBe(36);
    expect(d36.validation.ok).toBe(true);
  });

  it("never picks an excluded card", () => {
    const top = deck.picks.find((p) => p.source === "owned" && !p.land);
    expect(top).toBeDefined();
    const d = build(everything, { exclude: [top?.card.oid ?? ""] });
    expect(d.picks.some((p) => p.card.oid === top?.card.oid)).toBe(false);
    expect(d.validation.ok).toBe(true);
  });
});

describe("buildDeck: roles", () => {
  it("meets every role minimum and stays under every maximum when the collection allows", () => {
    const deck = build(everything);
    for (const r of deck.roles) {
      expect(r.status).toBe("ok");
      expect(r.count).toBeGreaterThanOrEqual(r.min);
      expect(r.count).toBeLessThanOrEqual(r.max);
    }
    expect(deck.shortfalls).toEqual([]);
  });

  it("reports a role shortfall instead of breaking legality", () => {
    const deck = build(everything, {}, { roles: { wipe: { min: 10, max: 12 } } });
    expect(deck.validation.ok).toBe(true);
    const wipe = deck.roles.find((r) => r.role === "wipe");
    expect(wipe?.status).toBe("short");
    // Every owned wipe in colour is in the deck.
    const owned = (roles.boardwipe ?? []).length;
    expect(wipe?.count).toBe(owned);
    expect(deck.shortfalls).toContainEqual(
      expect.objectContaining({ kind: "role", role: "wipe", wanted: 10 }),
    );
  });

  it("marks roles with no tag data as no-data, not as shortfalls", () => {
    const deck = buildDeck(alpha, everything, world, edhrec, { ramp: roles.ramp ?? [] }, {}, {});
    expect(deck.roles.find((r) => r.role === "tutor")?.status).toBe("no-data");
    expect(deck.shortfalls.some((s) => s.role === "tutor")).toBe(false);
    expect(deck.validation.ok).toBe(true);
  });

  it("maps roles to Tagger tags", () => {
    expect(DEFAULT_ROLE_TAGS.wipe).toContain("boardwipe");
    expect(DEFAULT_ROLE_TAGS.protection).toContain("protects-creature");
    expect(DEFAULT_ROLE_TAGS.wincon).toContain("win-condition");
  });

  it("fills by role tags when the commander has no EDHREC page", () => {
    const deck = buildDeck(alpha, everything, world, { commanders: {} }, roles, {}, {});
    expect(deck.validation.ok).toBe(true);
    expect(deck.roles.find((r) => r.role === "ramp")?.status).toBe("ok");
    expect(deck.picks.every((p) => p.inclusion === undefined)).toBe(true);
  });
});

describe("buildDeck: thin collections", () => {
  it("fills missing nonland slots with basics and reports the shortfall", () => {
    const deck = build(own(reds.slice(0, 20)));
    expect(deck.validation.ok).toBe(true);
    expect(count(deck)).toBe(99);
    expect(deck.stats.nonlands).toBe(20);
    expect(deck.shortfalls).toContainEqual(expect.objectContaining({ kind: "nonland", wanted: 62, got: 20 }));
  });

  it("builds from basics alone when nothing is owned", () => {
    const deck = build([]);
    expect(deck.validation.ok).toBe(true);
    expect(deck.picks).toHaveLength(1);
    expect(deck.picks[0]?.qty).toBe(99);
  });
});

describe("buildDeck: buys", () => {
  const thin = own(reds.slice(60, 80));

  it("buys cheap EDHREC cards under the budget and flags them", () => {
    const deck = build(thin, { budgetEur: 10 });
    expect(deck.validation.ok).toBe(true);
    const buys = deck.picks.filter((p) => p.source === "buy");
    expect(buys.length).toBeGreaterThan(0);
    expect(deck.buys.count).toBe(buys.length);
    const sum = buys.reduce((n, p) => n + (p.eur ?? 0), 0);
    expect(deck.buys.totalEur).toBeCloseTo(sum);
    expect(deck.buys.totalEur).toBeLessThanOrEqual(10);
    for (const b of buys) {
      expect(b.eur).not.toBeNull();
      expect(b.reason).toMatch(/€/);
      expect(b.inclusion).toBeGreaterThan(0);
    }
  });

  it("respects the per-card price limit", () => {
    const deck = build(thin, { budgetEur: 100, maxCardEur: 1 });
    for (const b of deck.picks.filter((p) => p.source === "buy")) expect(b.eur).toBeLessThanOrEqual(1);
  });

  it("uses prices from the prices option", () => {
    const prices = new Map(reds.map((c) => [c.oid, 0.01]));
    const deck = build(thin, { budgetEur: 1, prices });
    expect(deck.buys.count).toBeGreaterThan(20);
    expect(deck.buys.totalEur).toBeLessThanOrEqual(1);
  });

  it("buys a cheap fixing land for a two-colour deck", () => {
    const duo = commander("Duo", "WB", { oid: "duo" });
    const dual = mk({ oid: "dual", name: "Dual", ci: "WB", mv: 0, type: "Land", eur: 0.5 });
    const fillers = Array.from({ length: 70 }, (_, i) => mk({ oid: `wb-${i}`, name: `WB ${i}`, ci: "W" }));
    const page: EdhrecInput = { commanders: edhrecPage(duo.oid, [dual]) };
    const cards = [duo, dual, ...fillers, ...basics()];
    const d = buildDeck(duo, own(fillers), cards, page, {}, {}, { budgetEur: 1 });
    const pick = d.picks.find((p) => p.card.oid === dual.oid);
    expect(pick?.source).toBe("buy");
    expect(pick?.reason).toMatch(/makes W and B/);
    expect(d.validation.ok).toBe(true);
  });

  it("buys nothing without a budget", () => {
    expect(build(thin).buys).toEqual({ count: 0, totalEur: 0, unpriced: 0 });
  });
});

describe("buildDeck: explanations", () => {
  it("gives every pick a reason, and on-list picks their inclusion", () => {
    const deck = build(everything);
    for (const p of deck.picks) expect(p.reason.length).toBeGreaterThan(5);
    const listed = new Set((edhrec.commanders[alpha.oid]?.cards ?? []).map(([oid]) => oid));
    for (const p of deck.picks.filter((x) => listed.has(x.card.oid))) {
      expect(p.inclusion).toBeGreaterThan(0);
      expect(p.reason).toMatch(/%/);
    }
    const ramp = deck.picks.find((p) => p.roles.includes("ramp"));
    expect(ramp).toBeDefined();
  });
});

describe("buildDeck: determinism", () => {
  it("returns the same deck for the same seed", () => {
    expect(oids(build(everything, { seed: 5, variety: 0.5 }))).toEqual(
      oids(build(everything, { seed: 5, variety: 0.5 })),
    );
  });

  it("does not depend on collection or card order", () => {
    const a = build(everything);
    const b = buildDeck(alpha, [...everything].reverse(), [...world].reverse(), edhrec, roles, {}, {});
    expect(oids(b).sort()).toEqual(oids(a).sort());
  });

  it("varies with the seed when variety is set", () => {
    const decks = [1, 2, 3, 4].map((seed) => oids(build(everything, { seed, variety: 1 })).join());
    expect(new Set(decks).size).toBeGreaterThan(1);
  });
});

describe("buildDeck: commanders", () => {
  it("CR 702.124c: partners build in their combined identity with 98 cards", () => {
    const pw = commander("Partner W", "W", { oid: "pw", text: "Partner" });
    const pu = commander("Partner U", "U", { oid: "pu", text: "Partner" });
    const wu = Array.from({ length: 100 }, (_, i) =>
      mk({ oid: `wu-${i}`, name: `WU ${i}`, ci: ["W", "U", "WU", ""][i % 4] ?? "", mv: (i % 6) + 1 }),
    );
    const cards = [pw, pu, ...wu, ...basics()];
    const deck = buildDeck([pw, pu], own(wu), cards, { commanders: {} }, {}, {}, {});
    expect(deck.colourIdentity).toBe("WU");
    expect(deck.validation.errors).toEqual([]);
    expect(count(deck)).toBe(98);
    expect(deck.picks.find((p) => p.card.name === "Plains")?.qty).toBeGreaterThan(0);
    expect(deck.picks.find((p) => p.card.name === "Island")?.qty).toBeGreaterThan(0);
  });

  it("CR 702.124c: a partner pair uses its own EDHREC page, not the union of the two single pages", () => {
    const pw = commander("Partner W", "W", { oid: "pw", text: "Partner" });
    const pu = commander("Partner U", "U", { oid: "pu", text: "Partner" });
    const a = mk({ oid: "only-pair", name: "Only Pair", ci: "", mv: 2 });
    const b = mk({ oid: "only-single", name: "Only Single", ci: "", mv: 2 });
    const cards = [pw, pu, a, b, ...basics()];
    const page = (n: number, cs: [string, number, number][]) => ({
      n,
      deckCount: 100,
      themes: [],
      cards: cs,
    });
    const single = page(1, [["only-single", 90, 0.2]]);
    const edhrec: EdhrecInput = {
      commanders: { pw: single, "pu+pw": page(2, [["only-pair", 80, 0.1]]) },
    };
    const deck = buildDeck([pw, pu], [], cards, edhrec, {}, {}, { budgetEur: 50 });
    expect(deck.picks.find((p) => p.card.oid === "only-pair")?.inclusion).toBe(80);
    expect(deck.picks.find((p) => p.card.oid === "only-single")?.inclusion).toBeUndefined();
    // No pair page: the single pages are merged.
    const merged = buildDeck([pw, pu], [], cards, { commanders: { pw: single } }, {}, {}, { budgetEur: 50 });
    expect(merged.picks.find((p) => p.card.oid === "only-single")?.inclusion).toBe(90);
  });

  it("CR 903.4: a colourless commander gets Wastes and colourless cards only", () => {
    const golem = commander("Golem", "", { oid: "golem", type: "Legendary Artifact Creature — Golem" });
    const deck = buildDeck(golem, everything, [golem, ...world], edhrec, roles, {}, {});
    expect(deck.validation.ok).toBe(true);
    for (const p of deck.picks) expect(p.card.ci).toBe("");
    expect(deck.picks.find((p) => p.card.name === "Wastes")?.source).toBe("basic");
  });

  it("reports a size shortfall when the pool has no basic land for the identity", () => {
    const golem = commander("Golem", "", { oid: "golem", type: "Legendary Artifact Creature — Golem" });
    const deck = buildDeck(golem, own(reds.slice(0, 9)), [golem, ...reds], { commanders: {} }, {}, {}, {});
    expect(deck.validation.ok).toBe(false);
    expect(deck.shortfalls).toContainEqual(expect.objectContaining({ kind: "size" }));
  });
});

describe("buildDeck: colour balance", () => {
  it("CR 903.4: gives more basics to the colour that needs more sources (Karsten, T-173), and some to every colour", () => {
    const leader = commander("Leader", "WB", { oid: "leader" });
    const heavyB = Array.from({ length: 70 }, (_, i) =>
      mk({
        oid: `hb-${i}`,
        name: `HB ${i}`,
        ci: i % 5 === 0 ? "W" : "B",
        mv: 3,
      }),
    );
    heavyB.forEach((c, i) => {
      c.mc = i % 5 === 0 ? "{2}{W}" : "{1}{B}{B}";
    });
    const deck = buildDeck(
      leader,
      own(heavyB),
      [leader, ...heavyB, ...basics()],
      { commanders: {} },
      {},
      {},
      {},
    );
    const swamps = deck.picks.find((p) => p.card.name === "Swamp")?.qty ?? 0;
    const plains = deck.picks.find((p) => p.card.name === "Plains")?.qty ?? 0;
    expect(swamps + plains).toBe(deck.targets.lands);
    // B wants 28 sources ({1}{B}{B}), W 16 ({2}{W}): about 28 : 16, not the 8 : 1 of the pips.
    expect(swamps).toBeGreaterThan(plains);
    expect(plains).toBeGreaterThanOrEqual(12);
    expect(deck.stats.pips.B).toBeGreaterThan(deck.stats.pips.W);
    expect(deck.stats.colourSources.B).toBe(swamps);
  });
});

describe("buildDeck: stats", () => {
  it("counts curve, colour sources, pips and roles", () => {
    const deck = build(everything);
    const nonlands = deck.picks.filter((p) => !p.land);
    expect(deck.stats.curve.reduce((a, b) => a + b, 0)).toBe(nonlands.length);
    expect(deck.stats.curve).toHaveLength(8);
    const mean = nonlands.reduce((s, p) => s + p.card.mv, 0) / nonlands.length;
    expect(deck.stats.averageMv).toBeCloseTo(mean);
    const redSources = deck.picks
      .filter((p) => p.land && p.card.ci.includes("R"))
      .reduce((n, p) => n + p.qty, 0);
    expect(deck.stats.colourSources.R).toBe(redSources);
    expect(deck.stats.colourSources.U).toBe(0);
    const ramp = deck.picks.filter((p) => !p.land && p.roles.includes("ramp")).length;
    expect(deck.stats.roleCounts.ramp).toBe(ramp);
    expect(deck.stats.total).toBe(100);
  });

  it("keeps the curve near its target", () => {
    const deck = build(everything);
    const targets = resolveTargets({}, 99);
    // Soft target: no bucket more than 4 over what it wants while others have room.
    deck.stats.curve.forEach((n, i) => {
      expect(n).toBeLessThanOrEqual((targets.curve[i] ?? 0) + 4);
    });
  });
});

describe("editing", () => {
  const deck = build(everything);
  const victim = deck.picks.find((p) => p.source === "owned" && !p.land) as BuiltDeck["picks"][number];
  const spare = reds.find((c) => !deck.picks.some((p) => p.card.oid === c.oid)) as CompactCard;

  it("removeCard drops a card and revalidates (CR 903.5a: deck size)", () => {
    const d = removeCard(deck, victim.card.oid);
    expect(count(d)).toBe(98);
    expect(d.validation.ok).toBe(false);
    expect(d.validation.errors.map((e) => e.code)).toContain("DECK_SIZE");
    expect(deck.picks).toContain(victim); // the input is not changed
  });

  it("addCard puts a card back and the deck is legal again", () => {
    const d = addCard(removeCard(deck, victim.card.oid), spare, roles);
    expect(count(d)).toBe(99);
    expect(d.validation.ok).toBe(true);
    const added = d.picks.find((p) => p.card.oid === spare.oid);
    expect(added?.why).toBe("manual");
  });

  it("swapCards replaces one card with another", () => {
    const d = swapCards(deck, victim.card.oid, spare, roles);
    expect(d.validation.ok).toBe(true);
    expect(d.picks.some((p) => p.card.oid === victim.card.oid)).toBe(false);
    expect(d.picks.some((p) => p.card.oid === spare.oid)).toBe(true);
  });

  it("CR 903.5c: swapping in an off-colour card is reported", () => {
    const d = swapCards(deck, victim.card.oid, blue, roles);
    expect(d.validation.errors.map((e) => e.code)).toContain("COLOUR_IDENTITY");
  });

  it("CR 903.5b: adding a card already in the deck is a singleton error", () => {
    const other = deck.picks.find((p) => p.source === "owned" && p !== victim) as BuiltDeck["picks"][number];
    const d = addCard(removeCard(deck, victim.card.oid), other.card, roles);
    expect(d.validation.errors.map((e) => e.code)).toContain("SINGLETON");
  });

  it("the foundation does not buy lands that only replace a free basic; an upgrade may, and says so", () => {
    const f = build(own(reds.slice(60, 80)), { budgetEur: 100, upgrades: false });
    expect(f.picks.some((p) => p.land && p.source === "buy")).toBe(false);
    // T-149: with money left, a land the page plays far more than a basic is an upgrade.
    const d = build(own(reds.slice(60, 80)), { budgetEur: 100 });
    for (const p of d.picks.filter((x) => x.land && x.source === "buy")) {
      expect(p.why).toBe("upgrade");
      expect(p.reason).toMatch(/^Replaces Mountain\./);
    }
  });

  it("CR 903.5b: basic lands stack and unstack by quantity", () => {
    const mountain = deck.picks.find((p) => p.card.name === "Mountain") as BuiltDeck["picks"][number];
    const d = swapCards(deck, victim.card.oid, mountain.card, roles);
    expect(d.picks.find((p) => p.card.name === "Mountain")?.qty).toBe(mountain.qty + 1);
    expect(d.validation.ok).toBe(true);
    const back = removeCard(d, mountain.card.oid);
    expect(back.picks.find((p) => p.card.name === "Mountain")?.qty).toBe(mountain.qty);
  });

  it("updates role counts and shortfalls after an edit", () => {
    const rampPicks = deck.picks.filter((p) => !p.land && p.roles.includes("ramp"));
    let d = deck;
    for (const p of rampPicks) d = removeCard(d, p.card.oid);
    const ramp = d.roles.find((r) => r.role === "ramp");
    expect(ramp?.count).toBe(0);
    expect(ramp?.status).toBe("short");
    expect(d.shortfalls).toContainEqual(expect.objectContaining({ kind: "role", role: "ramp" as BuildRole }));
  });

  it("flags a bought card added by hand and counts its price", () => {
    const d = addCard(removeCard(deck, victim.card.oid), spare, roles, { source: "buy" });
    expect(d.buys.count).toBe(1);
    expect(d.buys.totalEur).toBeCloseTo(spare.eur ?? 0);
  });

  it("keeps the nonland and land shortfalls current after edits", () => {
    const thinDeck = build(own(reds.slice(0, 20)));
    const card = thinDeck.picks.find((p) => !p.land) as BuiltDeck["picks"][number];
    const d = removeCard(thinDeck, card.card.oid);
    const thinSlots = 99 - thinDeck.targets.lands;
    expect(d.shortfalls).toContainEqual(
      expect.objectContaining({ kind: "nonland", wanted: thinSlots, got: 19 }),
    );

    const mountain = deck.picks.find((p) => p.card.name === "Mountain") as BuiltDeck["picks"][number];
    const moreLand = swapCards(deck, victim.card.oid, mountain.card, roles);
    expect(moreLand.shortfalls).toContainEqual(
      expect.objectContaining({
        kind: "nonland",
        wanted: 99 - deck.targets.lands,
        got: 98 - deck.targets.lands,
      }),
    );
    const lessLand = swapCards(deck, mountain.card.oid, spare, roles);
    expect(lessLand.shortfalls).toContainEqual(
      expect.objectContaining({ kind: "lands", wanted: deck.targets.lands, got: deck.targets.lands - 1 }),
    );
  });
});

describe("role tags and caps", () => {
  const ramp = mk({ oid: "rampy", name: "Rampy", ci: "R", type: "Sorcery" });
  const tutor = mk({ oid: "tutory", name: "Tutory", ci: "R", type: "Sorcery" });
  const fetch = mk({ oid: "fetchy", name: "Fetchy", ci: "", mv: 0, type: "Land" });
  const tagRoles: RolesInput = { ramp: ["rampy"], tutor: ["rampy", "tutory", "fetchy"] };

  it("does not count land searchers (ramp or lands tagged tutor) as tutors", () => {
    const cards = [alpha, ramp, tutor, fetch, ...basics()];
    const page: EdhrecInput = { commanders: edhrecPage(alpha.oid, [fetch]) };
    const d = buildDeck(alpha, own([ramp, tutor, fetch]), cards, page, tagRoles, {}, {});
    expect(d.picks.find((p) => p.card.oid === "rampy")?.roles).toEqual(["ramp"]);
    expect(d.picks.find((p) => p.card.oid === "tutory")?.roles).toEqual(["tutor"]);
    expect(d.picks.find((p) => p.card.oid === "fetchy")?.roles).toEqual([]);
    expect(d.stats.roleCounts.tutor).toBe(1);
    const added = addCard(removeCard(d, "rampy"), ramp, tagRoles);
    expect(added.picks.find((p) => p.card.oid === "rampy")?.roles).toEqual(["ramp"]);
  });

  it("goes over a role cap rather than adding basic lands, and says so", () => {
    const wipes = Array.from({ length: 30 }, (_, i) =>
      mk({ oid: `wipe-${i}`, name: `Wipe ${i}`, ci: "R", mv: (i % 5) + 2, type: "Sorcery" }),
    );
    const cards = [alpha, ...wipes, ...basics()];
    const d = buildDeck(
      alpha,
      own(wipes),
      cards,
      { commanders: {} },
      { boardwipe: wipes.map((w) => w.oid) },
      {},
      {},
    );
    expect(d.validation.ok).toBe(true);
    expect(d.stats.nonlands).toBe(30);
    const wipe = d.roles.find((r) => r.role === "wipe");
    expect(wipe).toMatchObject({ count: 30, max: 5, status: "over", lands: 0 });
    expect(d.shortfalls.some((s) => s.kind === "role")).toBe(false);
    expect(d.picks.filter((p) => /board wipes cap/.test(p.reason))).toHaveLength(25);
    const nonland = d.shortfalls.find((s) => s.kind === "nonland");
    expect(nonland?.message).toMatch(/role caps lifted for 25/);
  });

  it("does not let role caps keep an owned land out", () => {
    const rampLands = Array.from({ length: 20 }, (_, i) =>
      mk({ oid: `rl-${i}`, name: `Ramp Land ${i}`, ci: "R", mv: 0, type: "Land" }),
    );
    const cards = [alpha, ...reds, ...rampLands, ...basics()];
    const page: EdhrecInput = { commanders: edhrecPage(alpha.oid, [...reds, ...rampLands]) };
    const r: RolesInput = { ...roles, ramp: [...(roles.ramp ?? []), ...rampLands.map((l) => l.oid)] };
    const d = buildDeck(alpha, own([...reds, ...rampLands]), cards, page, r, {}, {});
    for (const l of rampLands) expect(d.picks.some((p) => p.card.oid === l.oid)).toBe(true);
    expect(d.validation.ok).toBe(true);
  });

  it("counts only nonland cards toward a role's min/max; utility lands are reported separately", () => {
    const rampLands = Array.from({ length: 20 }, (_, i) =>
      mk({ oid: `rl-${i}`, name: `Ramp Land ${i}`, ci: "R", mv: 0, type: "Land" }),
    );
    const cards = [alpha, ...reds, ...rampLands, ...basics()];
    const page: EdhrecInput = { commanders: edhrecPage(alpha.oid, [...reds, ...rampLands]) };
    const r: RolesInput = { ...roles, ramp: [...(roles.ramp ?? []), ...rampLands.map((l) => l.oid)] };
    const d = buildDeck(alpha, own([...reds, ...rampLands]), cards, page, r, {}, {});
    const ramp = d.roles.find((x) => x.role === "ramp");
    const spells = d.picks.filter((p) => !p.land && p.roles.includes("ramp")).length;
    expect(ramp?.count).toBe(spells);
    expect(ramp?.lands).toBe(d.picks.filter((p) => p.land && p.roles.includes("ramp")).length);
    expect(ramp?.lands).toBeGreaterThan(0);
    expect(ramp?.status).toBe("ok");
    expect(d.stats.roleCounts.ramp).toBe(spells);
    expect(d.roles.every((x) => x.status !== "over")).toBe(true);
    const shown = d.roles.find((x) => x.role === "draw");
    expect(shown?.lands).toBe(0);
  });

  it("wincon is informational by default (Tagger's tag is alternate wins only)", () => {
    expect(resolveTargets({}, 99).roles.wincon.min).toBe(0);
  });
});

describe("buys: value per euro", () => {
  it("spends the budget on a cheap card before a pricier one with a bit more inclusion", () => {
    const pricey = mk({ oid: "pricey", name: "Pricey", ci: "R", eur: 4 });
    const cheap = mk({ oid: "cheap", name: "Cheap", ci: "R", eur: 0.2 });
    const owned = reds.slice(0, 61);
    const page: EdhrecInput = {
      commanders: {
        [alpha.oid]: {
          deckCount: 100,
          themes: [],
          cards: [
            [pricey.oid, 90, 0],
            [cheap.oid, 80, 0],
          ],
        },
      },
    };
    const d = buildDeck(
      alpha,
      own(owned),
      [alpha, ...reds, pricey, cheap, ...basics()],
      page,
      {},
      {},
      {
        budgetEur: 4.1,
      },
    );
    // Both cannot fit (4.20 > 4.10); by score alone Pricey would win, by value per euro Cheap does.
    const bought = d.picks.filter((p) => p.source === "buy").map((p) => p.card.oid);
    expect(bought).toEqual(["cheap"]);
  });
});
