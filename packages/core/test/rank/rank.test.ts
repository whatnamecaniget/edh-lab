import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import { listOwnedPlayables, rankCommanders } from "../../src/rank/index.ts";
import type {
  ComboInput,
  EdhrecCardEntry,
  EdhrecInput,
  OwnedCard,
  RankedCommander,
  RolesInput,
} from "../../src/rank/types.ts";
import { commander, mk } from "./fixtures/world.ts";

// A small world: one red commander and the cards its EDHREC page lists.
const alpha = commander("Alpha", "R", { eur: 5 });
const bolt = mk({ name: "Bolt", ci: "R", type: "Instant", eur: 0.5 });
const rock = mk({ name: "Rock", ci: "", eur: 2 });
const ringer = mk({ name: "Ringer", ci: "R", type: "Creature — Goblin", eur: 3 });
const mountain = mk({ name: "Mountain", ci: "R", type: "Basic Land — Mountain", eur: 0.1 });
const blue = mk({ name: "Blue", ci: "U", type: "Instant" });
const banned = mk({ name: "Banned", ci: "", legality: "banned", eur: 50 });
const cards = [alpha, bolt, rock, ringer, mountain, blue, banned];

const entry = (c: CompactCard, inclusion: number, synergy: number): EdhrecCardEntry => [
  c.oid,
  inclusion,
  synergy,
];

const page = (list: EdhrecCardEntry[], n = 1) => ({ n, deckCount: 1000, themes: ["burn"], cards: list });

const alphaList = [
  entry(mountain, 95, 0),
  entry(bolt, 80, 0.5),
  entry(banned, 70, 0.2),
  entry(rock, 60, 0),
  entry(blue, 50, 0.3),
  entry(ringer, 20, -0.1),
];
const edhrec: EdhrecInput = { commanders: { [alpha.oid]: page(alphaList) } };

const own = (...cs: CompactCard[]): OwnedCard[] => cs.map((c) => ({ oid: c.oid, qty: 1 }));

function only(ranked: RankedCommander[]): RankedCommander {
  expect(ranked).toHaveLength(1);
  return ranked[0] as RankedCommander;
}

describe("rankCommanders: owned staples", () => {
  it("weights owned cards by EDHREC inclusion", () => {
    const r = only(rankCommanders(own(bolt), cards, edhrec, [], {}));
    // Counted: Bolt 0.8 + Rock 0.6 + Ringer 0.2 = 1.6; owned: Bolt 0.8.
    expect(r.breakdown.staples.score).toBeCloseTo(0.5);
    expect(r.breakdown.staples.listed).toBe(3);
    expect(r.breakdown.staples.owned).toBe(1);
    expect(r.breakdown.staples.cards).toEqual([
      { oid: bolt.oid, name: "Bolt", inclusion: 80, synergy: 0.5, contribution: expect.closeTo(0.5) },
    ]);
  });

  it("CR 903.5c: cards outside the commander's colour identity never count", () => {
    const r = only(rankCommanders(own(blue), cards, edhrec, [], {}));
    expect(r.breakdown.staples.score).toBe(0);
    expect(r.breakdown.staples.cards).toEqual([]);
    expect(r.breakdown.cost.cards.map((c) => c.name)).not.toContain("Blue");
  });

  it("skips cards banned in Commander and basic lands (free, so not a reason to pick a commander)", () => {
    const r = only(rankCommanders(own(banned, mountain), cards, edhrec, [], {}));
    expect(r.breakdown.staples.score).toBe(0);
    expect(r.breakdown.staples.listed).toBe(3);
    expect(r.breakdown.cost.cards.map((c) => c.name)).toEqual(["Bolt", "Rock"]);
  });

  it("sums several collection rows of the same card and ignores qty 0", () => {
    const rows: OwnedCard[] = [
      { oid: bolt.oid, qty: 1 },
      { oid: bolt.oid, qty: 2 },
      { oid: rock.oid, qty: 0 },
    ];
    const r = only(rankCommanders(rows, cards, edhrec, [], {}));
    expect(r.breakdown.staples.owned).toBe(1);
    expect(r.breakdown.staples.score).toBeCloseTo(0.5);
  });
});

describe("rankCommanders: synergy", () => {
  it("weights positive synergy by inclusion; negative synergy adds nothing", () => {
    const r = only(rankCommanders(own(bolt, ringer), cards, edhrec, [], {}));
    // Synergy mass: Bolt 0.5 x 0.8 = 0.4 (Rock 0, Ringer negative). Owned: Bolt.
    expect(r.breakdown.synergy.score).toBeCloseTo(1);
    expect(r.breakdown.synergy.owned).toBe(1);
    expect(r.breakdown.synergy.cards.map((c) => c.name)).toEqual(["Bolt"]);
  });

  it("is 0 when the list has no positive synergy", () => {
    const flat: EdhrecInput = { commanders: { [alpha.oid]: page([entry(rock, 60, -0.2)]) } };
    const r = only(rankCommanders(own(rock), cards, flat, [], {}));
    expect(r.breakdown.synergy.score).toBe(0);
  });
});

describe("rankCommanders: cost of missing high-inclusion cards", () => {
  it("adds missing cards at or above the inclusion threshold, plus the commander if not owned", () => {
    const r = only(rankCommanders(own(bolt), cards, edhrec, [], {}));
    expect(r.breakdown.cost.cards).toEqual([
      { oid: rock.oid, name: "Rock", inclusion: 60, synergy: 0, eur: 2 },
    ]);
    expect(r.breakdown.cost.missingStaplesEur).toBe(2);
    expect(r.breakdown.cost.buyEur).toBe(7);
    expect(r.commander).toEqual({ owned: false, eur: 5 });
    // cost = scale / (scale + buyEur), scale 50
    expect(r.breakdown.cost.score).toBeCloseTo(50 / 57);
  });

  it("uses the price map over CompactCard.eur and counts unknown prices separately", () => {
    const prices = new Map<string, number | null>([
      [rock.oid, null],
      [alpha.oid, 1],
    ]);
    const r = only(rankCommanders(own(bolt), cards, edhrec, [], {}, prices));
    expect(r.breakdown.cost.unpricedCount).toBe(1);
    expect(r.breakdown.cost.missingStaplesEur).toBe(0);
    expect(r.breakdown.cost.buyEur).toBe(1);
    expect(r.breakdown.cost.cards[0]?.eur).toBeNull();
  });

  it("honours highInclusion", () => {
    const r = only(rankCommanders(own(alpha), cards, edhrec, [], {}, undefined, { highInclusion: 10 }));
    expect(r.breakdown.cost.cards.map((c) => c.name)).toEqual(["Bolt", "Rock", "Ringer"]);
    expect(r.breakdown.cost.buyEur).toBeCloseTo(5.5);
    expect(r.commander.owned).toBe(true);
  });
});

describe("rankCommanders: combos", () => {
  const piece = (c: CompactCard, cmd = false) =>
    cmd ? { name: c.name, oracleId: c.oid, commander: true as const } : { name: c.name, oracleId: c.oid };
  const combo = (id: string, pieces: ReturnType<typeof piece>[], identity: string): ComboInput => ({
    id,
    cards: pieces,
    produces: ["Infinite damage"],
    identity,
    popularity: 100,
  });
  const engine = mk({ name: "Engine", ci: "R", type: "Creature", eur: 4 });
  const outlet = mk({ name: "Outlet", ci: "", eur: null });
  const extra = mk({ name: "Extra", ci: "R", eur: 1 });
  const islandCard = mk({ name: "Tide", ci: "U", eur: 1 });
  const other = commander("Other", "R");
  const world = [...cards, engine, outlet, extra, islandCard, other];
  const list = [...alphaList, entry(engine, 30, 0.6)];
  const ed: EdhrecInput = { commanders: { [alpha.oid]: page(list) } };

  it("lists a combo as complete when every piece is owned, and counts the commander as available", () => {
    const combos = [combo("c1", [piece(alpha, true), piece(bolt)], "R")];
    const r = only(rankCommanders(own(bolt), world, ed, combos, {}));
    expect(r.breakdown.combos.completeCount).toBe(1);
    const m = r.breakdown.combos.complete[0];
    expect(m?.usesCommander).toBe(true);
    expect(m?.missing).toEqual([]);
    expect(m?.missingEur).toBe(0);
    // raw = 2 (commander is a piece) x 1 (complete)
    expect(r.breakdown.combos.raw).toBeCloseTo(2);
    expect(r.breakdown.combos.score).toBeCloseTo(1 - Math.exp(-2 / 3));
  });

  it("lists near misses with up to 2 missing pieces and their EUR cost", () => {
    const combos = [
      combo("one", [piece(bolt), piece(engine)], "R"),
      combo("two", [piece(bolt), piece(engine), piece(extra)], "R"),
      combo("three", [piece(engine), piece(extra), piece(rock), piece(ringer)], "R"),
    ];
    const r = only(rankCommanders(own(bolt), world, ed, combos, {}));
    expect(r.breakdown.combos.near.map((c) => [c.id, c.missing.length, c.missingEur])).toEqual([
      ["one", 1, 4],
      ["two", 2, 5],
    ]);
    // raw = 0.5 (1 missing) + 0.25 (2 missing)
    expect(r.breakdown.combos.raw).toBeCloseTo(0.75);
  });

  it("reports a null combo cost when a missing piece has no price", () => {
    const combos = [combo("p", [piece(engine), piece(outlet)], "R")];
    const r = only(rankCommanders(own(engine), world, ed, combos, {}));
    expect(r.breakdown.combos.near[0]?.missingEur).toBeNull();
  });

  it("CR 903.5c: ignores combos whose colour identity is outside the commander's", () => {
    const combos = [combo("blue", [piece(bolt), piece(islandCard)], "UR")];
    const r = only(rankCommanders(own(bolt, islandCard), world, ed, combos, {}));
    expect(r.breakdown.combos.completeCount).toBe(0);
  });

  it("ignores combos that need a different commander", () => {
    const combos = [combo("x", [piece(other, true), piece(bolt)], "R")];
    const r = only(rankCommanders(own(bolt, other), world, ed, combos, {}));
    expect(r.breakdown.combos.completeCount + r.breakdown.combos.nearCount).toBe(0);
  });

  it("ignores combos with no piece on the commander's EDHREC list (not this commander's plan)", () => {
    const combos = [combo("off", [piece(extra), piece(outlet)], "R")];
    const r = only(rankCommanders(own(extra, outlet), world, ed, combos, {}));
    expect(r.breakdown.combos.completeCount).toBe(0);
  });

  it("ignores combos that need two different commanders (a partner pair)", () => {
    const combos = [combo("pair", [piece(alpha, true), piece(other, true), piece(bolt)], "R")];
    const r = only(rankCommanders(own(alpha, other, bolt), world, ed, combos, {}));
    expect(r.breakdown.combos.completeCount + r.breakdown.combos.nearCount).toBe(0);
  });

  it("skips combos with a piece banned in Commander", () => {
    const combos = [combo("ban", [piece(bolt), piece(banned)], "R")];
    const r = only(rankCommanders(own(bolt, banned), world, ed, combos, {}));
    expect(r.breakdown.combos.completeCount).toBe(0);
  });

  it("resolves pieces by name when Spellbook gave no oracle id", () => {
    const combos: ComboInput[] = [
      { id: "byname", cards: [{ name: "bolt" }, { name: "Engine" }], produces: [], identity: "R" },
    ];
    const r = only(rankCommanders(own(bolt, engine), world, ed, combos, {}));
    expect(r.breakdown.combos.completeCount).toBe(1);
  });

  it("respects maxMissingComboPieces", () => {
    const combos = [combo("two", [piece(bolt), piece(engine), piece(extra)], "R")];
    const r = only(rankCommanders(own(bolt), world, ed, combos, {}, undefined, { maxMissingComboPieces: 1 }));
    expect(r.breakdown.combos.nearCount).toBe(0);
  });
});

describe("rankCommanders: deck viability", () => {
  const filler = Array.from({ length: 70 }, (_, i) =>
    mk({ name: `Filler ${i}`, ci: i % 2 ? "R" : "", type: "Creature — Goblin" }),
  );
  const lands = Array.from({ length: 5 }, (_, i) => mk({ name: `Land ${i}`, ci: "R", type: "Land" }));
  const world = [...cards, ...filler, ...lands];
  const roles: RolesInput = { ramp: [rock.oid, filler[0]?.oid ?? ""], removal: [bolt.oid, blue.oid] };

  it("CR 903.5c: counts owned nonland playables in identity, excluding the commander, basics and off-colour cards", () => {
    const r = only(
      rankCommanders(
        own(alpha, bolt, blue, mountain, banned, ...lands, ...filler.slice(0, 10)),
        world,
        edhrec,
        [],
        roles,
      ),
    );
    expect(r.breakdown.viability.nonlandPlayables).toBe(11); // Bolt + 10 fillers
    expect(r.breakdown.viability.landPlayables).toBe(5);
    expect(r.breakdown.viability.viable).toBe(false);
  });

  it("is viable with at least minNonlandPlayables", () => {
    const r = only(rankCommanders(own(...filler.slice(0, 60)), world, edhrec, [], {}));
    expect(r.breakdown.viability.viable).toBe(true);
    expect(r.breakdown.viability.score).toBe(1);
  });

  it("counts role cards against targets; tags missing from roles.json are skipped", () => {
    const r = only(
      rankCommanders(own(rock, bolt, blue, ...filler.slice(0, 30)), world, edhrec, [], roles, undefined, {
        roleTargets: { ramp: 4, removal: 2, draw: 10 },
      }),
    );
    expect(r.breakdown.viability.roles).toEqual([
      { role: "ramp", owned: 2, target: 4 },
      { role: "removal", owned: 1, target: 2 },
    ]);
    // 0.6 x (32 / 60) + 0.4 x mean(0.5, 0.5)
    expect(r.breakdown.viability.score).toBeCloseTo(0.6 * (32 / 60) + 0.4 * 0.5);
  });

  it("listOwnedPlayables lists the cards behind the viability counts", () => {
    const p = listOwnedPlayables(alpha, own(alpha, bolt, blue, ...lands), world, roles);
    expect(p.nonlands).toEqual([bolt.oid]);
    expect(p.lands).toEqual(lands.map((l) => l.oid).sort());
    expect(p.roles).toEqual({ ramp: [], removal: [bolt.oid] });
  });
});

describe("rankCommanders: candidates", () => {
  it("CR 903.3: skips EDHREC entries that cannot be commanders, are banned, or are unknown", () => {
    const notLegendary = mk({ name: "Grunt", ci: "R", type: "Creature — Goblin" });
    const bannedCmd = commander("Bad", "R", { legality: "banned" });
    const ed: EdhrecInput = {
      commanders: {
        [alpha.oid]: page(alphaList),
        [notLegendary.oid]: page(alphaList),
        [bannedCmd.oid]: page(alphaList),
        "no-such-card": page(alphaList),
      },
    };
    const r = rankCommanders([], [...cards, notLegendary, bannedCmd], ed, [], {});
    expect(r.map((x) => x.name)).toEqual(["Alpha"]);
  });

  it("CR 903.3a: a card whose text says it can be your commander is ranked", () => {
    const walker = mk({
      name: "Walker",
      ci: "R",
      type: "Legendary Planeswalker — Test",
      text: "Walker can be your commander.",
    });
    const ed: EdhrecInput = { commanders: { [walker.oid]: page(alphaList) } };
    expect(rankCommanders([], [...cards, walker], ed, [], {})).toHaveLength(1);
  });
});

describe("rankCommanders: ordering and options", () => {
  const beta = commander("Beta", "R");
  const gamma = commander("Gamma", "R");
  const world = [...cards, beta, gamma];
  const ed: EdhrecInput = {
    commanders: {
      [gamma.oid]: page([entry(rock, 90, 0.1)], 3),
      [beta.oid]: page([entry(bolt, 90, 0.4), entry(rock, 10, 0)], 2),
      [alpha.oid]: page(alphaList, 1),
    },
  };

  it("sorts by score, best first, with 1-based ranks", () => {
    const r = rankCommanders(own(bolt, beta), world, ed, [], {});
    expect(r.map((x) => x.name)).toEqual(["Beta", "Alpha", "Gamma"]);
    expect(r.map((x) => x.rank)).toEqual([1, 2, 3]);
    for (let i = 1; i < r.length; i++) expect(r[i - 1]?.score).toBeGreaterThanOrEqual(r[i]?.score ?? 0);
  });

  it("score is 100 x the weighted sum of the components", () => {
    const r = rankCommanders(own(bolt), world, ed, [], {}, undefined, {
      weights: { staples: 1, synergy: 1, combos: 0, cost: 0, viability: 0 },
    });
    for (const x of r) {
      expect(x.score).toBeCloseTo(50 * (x.components.staples + x.components.synergy));
      expect(x.score).toBeGreaterThanOrEqual(0);
      expect(x.score).toBeLessThanOrEqual(100);
    }
  });

  it("breaks ties by EDHREC popularity, then oracle id", () => {
    const r = rankCommanders(
      [],
      [beta, gamma],
      {
        commanders: { [gamma.oid]: page([], 2), [beta.oid]: page([], 5) },
      },
      [],
      {},
    );
    expect(r.map((x) => x.name)).toEqual(["Gamma", "Beta"]);
  });

  it("is deterministic: input order does not change the result", () => {
    const a = rankCommanders(own(bolt, rock, beta), world, ed, [], {});
    const b = rankCommanders(own(beta, rock, bolt).reverse(), [...world].reverse(), ed, [], {});
    expect(b).toEqual(a);
  });

  it("ownedCommandersOnly, viableOnly and limit filter the list", () => {
    expect(
      rankCommanders(own(beta), world, ed, [], {}, undefined, { ownedCommandersOnly: true }),
    ).toHaveLength(1);
    expect(rankCommanders(own(beta), world, ed, [], {}, undefined, { viableOnly: true })).toHaveLength(0);
    expect(rankCommanders([], world, ed, [], {}, undefined, { limit: 2 }).map((x) => x.rank)).toEqual([1, 2]);
  });

  it("caps listed cards at maxListed but keeps full totals", () => {
    const many = Array.from({ length: 30 }, (_, i) => mk({ name: `M${i}`, ci: "R" }));
    const e: EdhrecInput = { commanders: { [alpha.oid]: page(many.map((c, i) => entry(c, 90 - i, 0.1))) } };
    const r = only(rankCommanders(own(...many), [...cards, ...many], e, [], {}, undefined, { maxListed: 5 }));
    expect(r.breakdown.staples.cards).toHaveLength(5);
    expect(r.breakdown.staples.owned).toBe(30);
    expect(r.breakdown.staples.score).toBeCloseTo(1);
  });

  it("accepts the card pool as a Map keyed by oracle id", () => {
    const a = rankCommanders(own(bolt), world, ed, [], {});
    const b = rankCommanders(own(bolt), new Map(world.map((c) => [c.oid, c])), ed, [], {});
    expect(b).toEqual(a);
  });
});
