import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import { listOwnedPlayables, rankCommanders } from "../../src/rank/index.ts";
import type {
  ComboInput,
  EdhrecCardEntry,
  EdhrecInput,
  OwnedCard,
  RankedCommander,
  RankOptions,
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
    expect(r.breakdown.cost.cards.map((c) => c.name)).toEqual(["Bolt", "Rock", "Ringer"]);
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

describe("rankCommanders: cost of the missing cards", () => {
  it("prices the most-included missing cards, plus the commander if not owned", () => {
    const r = only(rankCommanders(own(bolt), cards, edhrec, [], {}));
    expect(r.breakdown.cost.cards).toEqual([
      { oid: rock.oid, name: "Rock", inclusion: 60, synergy: 0, eur: 2 },
      { oid: ringer.oid, name: "Ringer", inclusion: 20, synergy: -0.1, eur: 3 },
    ]);
    expect(r.breakdown.cost.missingStaplesEur).toBe(5);
    expect(r.breakdown.cost.buyEur).toBe(10);
    expect(r.commander).toEqual({ owned: false, eur: 5 });
    // cost = scale / (scale + buyEur), scale 50
    expect(r.breakdown.cost.score).toBeCloseTo(50 / 60);
  });

  it("reports what the total counts: the top missingToPrice cards at minPricedInclusion or more", () => {
    const r = only(rankCommanders(own(bolt), cards, edhrec, [], {}));
    expect(r.breakdown.cost).toMatchObject({ maxPriced: 30, minInclusion: 10, missingCount: 2 });
    const o = only(
      rankCommanders(own(bolt), cards, edhrec, [], {}, undefined, {
        missingToPrice: 5,
        minPricedInclusion: 25,
      }),
    );
    expect(o.breakdown.cost).toMatchObject({ maxPriced: 5, minInclusion: 25, missingCount: 1 });
  });

  it("uses the price map over CompactCard.eur and estimates unknown prices at the median known price", () => {
    const prices = new Map<string, number | null>([
      [rock.oid, null],
      [alpha.oid, 1],
    ]);
    const r = only(rankCommanders(own(bolt), cards, edhrec, [], {}, prices));
    expect(r.breakdown.cost.cards[0]?.eur).toBeNull();
    expect(r.breakdown.cost.unpricedCount).toBe(1);
    expect(r.breakdown.cost.missingStaplesEur).toBe(3); // Ringer
    // Known: Ringer 3, commander 1 -> median 2 for Rock.
    expect(r.breakdown.cost.estimatedEur).toBe(2);
    expect(r.breakdown.cost.buyEur).toBe(6);
  });

  it("honours minPricedInclusion (and the old highInclusion name) and missingToPrice", () => {
    const a = only(rankCommanders(own(alpha), cards, edhrec, [], {}, undefined, { minPricedInclusion: 50 }));
    expect(a.breakdown.cost.cards.map((c) => c.name)).toEqual(["Bolt", "Rock"]);
    expect(a.breakdown.cost.buyEur).toBeCloseTo(2.5);
    const old = only(rankCommanders(own(alpha), cards, edhrec, [], {}, undefined, { highInclusion: 50 }));
    expect(old.breakdown.cost.buyEur).toBeCloseTo(2.5);
    expect(a.commander.owned).toBe(true);
    const b = only(rankCommanders(own(alpha), cards, edhrec, [], {}, undefined, { missingToPrice: 1 }));
    expect(b.breakdown.cost.cards.map((c) => c.name)).toEqual(["Bolt"]);
  });
});

describe("rankCommanders: staples gate", () => {
  it("scales cost and viability by min(1, staples / stapleGate)", () => {
    // Own Ringer only: staples = 0.2 / 1.6 = 0.125 -> gate 0.5 with stapleGate 0.25.
    const r = only(rankCommanders(own(ringer), cards, edhrec, [], {}));
    expect(r.breakdown.gate).toBeCloseTo(0.5);
    const c = r.components;
    // One red card owned: coverage 1/12, factor 0.1 + 0.9/12.
    expect(r.breakdown.coverage.factor).toBeCloseTo(0.175);
    const expected =
      100 *
      0.175 *
      (0.35 * c.staples + 0.25 * c.synergy + 0.1 * c.combos + 0.5 * (0.15 * c.cost + 0.15 * c.viability));
    expect(r.score).toBeCloseTo(expected);
  });

  it("gives a commander you own nothing for no credit for being cheap", () => {
    const cheap = commander("Cheap", "R", { eur: 0.1 });
    const ed: EdhrecInput = { commanders: { [cheap.oid]: page([entry(rock, 30, 0)]) } };
    const r = only(rankCommanders(own(cheap), [...cards, cheap], ed, [], {}));
    expect(r.breakdown.gate).toBe(0);
    expect(r.score).toBe(0);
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
  const list = [...alphaList, entry(engine, 30, 0.6), entry(outlet, 25, 0.3)];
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
    // near term = 0.9 · (1 − exp(−(0.25 + 0.1)))
    expect(r.breakdown.combos.raw).toBeCloseTo(0.9 * (1 - Math.exp(-0.35)));
  });

  it("a complete combo outranks any number of near-misses, and more near-misses beat fewer", () => {
    const done = [combo("done", [piece(bolt), piece(engine)], "R")];
    const sets = [
      [bolt, outlet],
      [bolt, rock],
      [bolt, ringer],
      [bolt, extra],
      [engine, outlet],
      [engine, rock],
      [engine, ringer],
      [engine, extra],
      [bolt, outlet, rock],
      [bolt, outlet, ringer],
    ];
    const manyNear = sets.map((pcs, i) =>
      combo(
        `m${i}`,
        pcs.map((c) => piece(c)),
        "R",
      ),
    );
    const mk2 = (cs: ComboInput[], have: CompactCard[]) =>
      only(rankCommanders(own(...have), world, ed, cs, {})).breakdown.combos;
    const complete = mk2(done, [bolt, engine]);
    const near = mk2(manyNear, [bolt]);
    expect(complete.completeCount).toBe(1);
    expect(near.nearCount).toBeGreaterThanOrEqual(3);
    expect(near.completeCount).toBe(0);
    expect(complete.score).toBeGreaterThan(near.score);
    expect(near.raw).toBeLessThan(1);
    const few = mk2(manyNear.slice(0, 2), [bolt]);
    expect(near.score).toBeGreaterThan(few.score);
    expect(few.score).toBeGreaterThan(0);
  });

  it("comboTopN below 1 (or not a number) falls back to the default instead of dropping every combo", () => {
    const combos = [combo("c1", [piece(alpha, true), piece(bolt)], "R")];
    const raw = (n: number) =>
      only(rankCommanders(own(bolt), world, ed, combos, {}, undefined, { comboTopN: n })).breakdown.combos
        .raw;
    expect(raw(0)).toBeCloseTo(2);
    expect(raw(-3)).toBeCloseTo(2);
    expect(raw(Number.NaN)).toBeCloseTo(2);
    expect(raw(1)).toBeCloseTo(2);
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

  it("ignores combos with fewer than 2 positive-synergy pieces on the list (not this commander's plan)", () => {
    const combos = [
      combo("off", [piece(extra), piece(outlet)], "R"), // only Outlet is on the list
      combo("staple", [piece(rock), piece(extra)], "R"), // Rock is on the list, synergy 0
      combo("half", [piece(rock), piece(bolt)], "R"), // only Bolt has synergy > 0
    ];
    const r = only(rankCommanders(own(extra, outlet, rock, bolt), world, ed, combos, {}));
    expect(r.breakdown.combos.completeCount + r.breakdown.combos.nearCount).toBe(0);
    expect(r.breakdown.combos.score).toBe(0);
  });

  it("merges Spellbook variants with the same pieces, keeping the most popular", () => {
    const a = { ...combo("a", [piece(bolt), piece(engine)], "R"), popularity: 5 };
    const b = { ...combo("b", [piece(engine), piece(bolt)], "R"), popularity: 9 };
    const r = only(rankCommanders(own(bolt, engine), world, ed, [a, b], {}));
    expect(r.breakdown.combos.completeCount).toBe(1);
    expect(r.breakdown.combos.complete[0]?.id).toBe("b");
    expect(r.breakdown.combos.complete[0]?.variants).toBe(2);
    expect(r.breakdown.combos.raw).toBeCloseTo(1);
  });

  it("sums only the comboTopN best combo weights", () => {
    const combos = [
      combo("k1", [piece(alpha, true), piece(bolt)], "R"), // 2
      combo("k2", [piece(bolt), piece(engine)], "R"), // 1
      combo("k3", [piece(bolt), piece(outlet)], "R"), // 1
      combo("k4", [piece(engine), piece(outlet)], "R"), // 1
    ];
    const all = only(rankCommanders(own(bolt, engine, outlet), world, ed, combos, {}));
    expect(all.breakdown.combos.raw).toBeCloseTo(5);
    const top2 = only(
      rankCommanders(own(bolt, engine, outlet), world, ed, combos, {}, undefined, { comboTopN: 2 }),
    );
    expect(top2.breakdown.combos.raw).toBeCloseTo(3);
    expect(top2.breakdown.combos.completeCount).toBe(4);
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

// T-147: "Ready to play" must be true. The score still treats the commander as available (cost prices it),
// but the label needs every piece owned, the commander included, no template requirement and one copy each.
describe("rankCommanders: ready combos", () => {
  const piece = (c: CompactCard, cmd = false) =>
    cmd ? { name: c.name, oracleId: c.oid, commander: true as const } : { name: c.name, oracleId: c.oid };
  const engine = mk({ name: "Engine", ci: "R", type: "Creature", eur: 4 });
  const world = [...cards, engine];
  const list = [...alphaList, entry(engine, 30, 0.6)];
  const ed: EdhrecInput = { commanders: { [alpha.oid]: page(list) } };
  const combo = (id: string, pieces: ComboInput["cards"], extra: Partial<ComboInput> = {}): ComboInput => ({
    id,
    cards: pieces,
    produces: ["Infinite damage"],
    identity: "R",
    popularity: 100,
    ...extra,
  });
  const combos = (owned: CompactCard[], cs: ComboInput[]) =>
    only(rankCommanders(own(...owned), world, ed, cs, {})).breakdown.combos;

  it("CR 903.3: a combo with your commander as a piece is ready only when you own the commander", () => {
    const cs = [combo("c1", [piece(alpha, true), piece(bolt)])];
    const without = combos([bolt], cs);
    // Still complete for the score: the commander is always available to the deck you would build.
    expect(without.completeCount).toBe(1);
    expect(without.raw).toBeCloseTo(2);
    expect(without.readyCount).toBe(0);
    expect(without.complete[0]).toMatchObject({
      ready: false,
      missing: [],
      have: ["Bolt"],
      commanderToBuy: [{ oid: alpha.oid, name: "Alpha", eur: 5 }],
      extras: [],
    });
    const withIt = combos([alpha, bolt], cs);
    expect(withIt.readyCount).toBe(1);
    expect(withIt.complete[0]).toMatchObject({ ready: true, have: ["Alpha", "Bolt"], commanderToBuy: [] });
  });

  it("CR 903.3: a near miss also names an unowned commander separately from the missing pieces", () => {
    const cs = [combo("n1", [piece(alpha, true), piece(bolt), piece(engine)])];
    const c = combos([bolt], cs).near[0];
    expect(c?.missing.map((m) => m.name)).toEqual(["Engine"]);
    expect(c?.commanderToBuy.map((m) => m.name)).toEqual(["Alpha"]);
    expect(c?.have).toEqual(["Bolt"]);
    expect(c?.ready).toBe(false);
  });

  it("a combo with a template requirement is not ready, and the requirement is listed", () => {
    const cs = [
      combo("persist", [piece(bolt), piece(engine)], {
        requires: [{ name: "Persist Creature" }, { name: "Creature with Morph", qty: 2 }],
      }),
    ];
    const c = combos([bolt, engine], cs);
    expect(c.completeCount).toBe(1);
    expect(c.readyCount).toBe(0);
    expect(c.complete[0]?.ready).toBe(false);
    expect(c.complete[0]?.extras).toEqual([
      { kind: "template", name: "Persist Creature", qty: 1, commander: false },
      { kind: "template", name: "Creature with Morph", qty: 2, commander: false },
    ]);
  });

  it("CR 903.5b: a combo needing more than one copy of a card is not ready (singleton), and says how many", () => {
    const cs = [combo("two", [{ ...piece(bolt), qty: 2 }, piece(engine)])];
    const c = combos([bolt, engine], cs).complete[0];
    expect(c?.ready).toBe(false);
    expect(c?.extras).toEqual([{ kind: "copies", name: "Bolt", qty: 2 }]);
  });

  it("a requirement that must be your commander is listed with that flag", () => {
    const cs = [
      combo("cmdreq", [piece(bolt), piece(engine)], {
        requires: [{ name: "Partner commander", commander: true }],
      }),
    ];
    expect(combos([bolt, engine], cs).complete[0]?.extras).toEqual([
      { kind: "template", name: "Partner commander", qty: 1, commander: true },
    ]);
  });

  it("an unreadable requirement from the file is never ignored: the combo is not ready", () => {
    const cs = [
      combo("bad", [piece(bolt), piece(engine)], { requires: [{} as never, { name: 7 } as never] }),
    ];
    const c = combos([bolt, engine], cs).complete[0];
    expect(c?.ready).toBe(false);
    expect(c?.extras).toHaveLength(2);
    expect(c?.extras.every((e) => e.kind === "template" && e.name.length > 0)).toBe(true);
  });

  it("merging variants of one piece set prefers the one with no extra requirement", () => {
    const plain = { ...combo("plain", [piece(bolt), piece(engine)]), popularity: 5 };
    const more = {
      ...combo("more", [piece(engine), piece(bolt)], { requires: [{ name: "Sac outlet" }] }),
      popularity: 9,
    };
    const c = combos([bolt, engine], [more, plain]);
    expect(c.completeCount).toBe(1);
    expect(c.complete[0]).toMatchObject({ id: "plain", ready: true, variants: 2 });
  });

  it("lists ready combos before complete ones that still need something", () => {
    const cs = [
      { ...combo("cmd", [piece(alpha, true), piece(bolt)]), popularity: 900 },
      { ...combo("own", [piece(bolt), piece(engine)]), popularity: 1 },
    ];
    const c = combos([bolt, engine], cs);
    expect(c.complete.map((m) => [m.id, m.ready])).toEqual([
      ["own", true],
      ["cmd", false],
    ]);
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
    // 12 more red cards, so every commander's red is fully covered and only the parts decide.
    const reds = Array.from({ length: 12 }, (_, i) => mk({ name: `Red ${i}`, ci: "R" }));
    const r = rankCommanders(own(bolt, beta, ...reds), [...world, ...reds], ed, [], {});
    expect(r.every((x) => x.breakdown.coverage.factor === 1)).toBe(true);
    expect(r.map((x) => x.name)).toEqual(["Beta", "Alpha", "Gamma"]);
    expect(r.map((x) => x.rank)).toEqual([1, 2, 3]);
    for (let i = 1; i < r.length; i++) expect(r[i - 1]?.score).toBeGreaterThanOrEqual(r[i]?.score ?? 0);
  });

  it("score is 100 x the coverage factor x the weighted sum of the components", () => {
    const r = rankCommanders(own(bolt), world, ed, [], {}, undefined, {
      weights: { staples: 1, synergy: 1, combos: 0, cost: 0, viability: 0 },
    });
    for (const x of r) {
      expect(x.score).toBeCloseTo(
        x.breakdown.coverage.factor * 50 * (x.components.staples + x.components.synergy),
      );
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

  it("equal scores are ordered by the lower EDHREC rank number, whatever the input order", () => {
    const a = commander("Tie A", "R");
    const b = commander("Tie B", "R");
    const lst = [entry(bolt, 60, 0.5), entry(rock, 50, 0), entry(ringer, 20, 0.2)];
    const e2: EdhrecInput = {
      commanders: {
        [a.oid]: { ...page(lst), n: 2 },
        [b.oid]: { ...page(lst), n: 1 },
      },
    };
    const r = rankCommanders(own(bolt), [...world, a, b], e2, [], {});
    const [x, y] = r;
    expect(x?.score).toBeCloseTo(y?.score ?? -1);
    expect(r.map((c) => c.rank)).toEqual([1, 2]);
    expect(x?.name).toBe("Tie B"); // lower EDHREC rank number first
    const again = rankCommanders(own(bolt), [...world, b, a], e2, [], {});
    expect(again.map((c) => c.name)).toEqual(r.map((c) => c.name));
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

  it("sanitises options: missing, non-finite or negative values fall back to defaults", () => {
    const base = rankCommanders(own(bolt), world, ed, [], {});
    const odd = rankCommanders(own(bolt), world, ed, [], {}, undefined, {
      weights: { staples: undefined, synergy: Number.NaN, combos: -1, cost: Number.POSITIVE_INFINITY },
      limit: -3,
      maxListed: Number.NaN,
      costScaleEur: -10,
      minNonlandPlayables: Number.NaN,
    } as unknown as RankOptions);
    expect(odd.map((x) => x.score)).toEqual(base.map((x) => x.score));
    expect(rankCommanders([], world, ed, [], {}, undefined, { limit: Number.NaN })).toHaveLength(3);
    const zero = rankCommanders(own(bolt), world, ed, [], {}, undefined, {
      weights: { staples: 0, synergy: 0, combos: 0, cost: 0, viability: 0 },
    });
    expect(zero.map((x) => x.score)).toEqual(base.map((x) => x.score));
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

describe("rankCommanders: colour coverage", () => {
  const whites = Array.from({ length: 20 }, (_, i) => mk({ name: `White ${i}`, ci: "W", type: "Creature" }));
  const mono = commander("Mono W", "W", { eur: 1 });
  const jeskai = commander("Jeskai", "WUR", { eur: 1 });
  const list = whites.map((c, i) => entry(c, 80 - i, 0.1));
  const world = [...whites, mono, jeskai];
  const byName = (r: RankedCommander[], n: string) => r.find((x) => x.name === n) as RankedCommander;

  it("CR 903.4: a white-only collection ranks a mono-W commander above a WUR commander it covers equally well", () => {
    // Same list, same owned share, same price; Jeskai is the more popular one, so only coverage separates them.
    const ed: EdhrecInput = {
      commanders: { [jeskai.oid]: page(list, 1), [mono.oid]: page(list, 2) },
    };
    const r = rankCommanders(own(...whites), world, ed, [], {});
    expect(r.map((x) => x.name)).toEqual(["Mono W", "Jeskai"]);
    const m = byName(r, "Mono W");
    const j = byName(r, "Jeskai");
    expect(j.components).toEqual(m.components);
    expect(j.breakdown.coverage).toEqual({
      score: 0,
      factor: 0.1,
      minColourCards: 12,
      colours: [
        { colour: "W", owned: 20, score: 1 },
        { colour: "U", owned: 0, score: 0 },
        { colour: "R", owned: 0, score: 0 },
      ],
      uncovered: "UR",
    });
    expect(m.breakdown.coverage.factor).toBe(1);
    expect(j.score).toBeCloseTo(0.1 * m.score);
  });

  it("CR 903.4: counts owned nonland cards per identity colour, inside the identity, not the commander, lands or basics", () => {
    const azorius = commander("Azorius", "WU");
    const w = Array.from({ length: 5 }, (_, i) => mk({ name: `W${i}`, ci: "W" }));
    const wu = Array.from({ length: 3 }, (_, i) => mk({ name: `WU${i}`, ci: "WU" }));
    const uLands = Array.from({ length: 4 }, (_, i) => mk({ name: `U land ${i}`, ci: "U", type: "Land" }));
    const plains = mk({ name: "Plains", ci: "W", type: "Basic Land — Plains" });
    const orzhov = mk({ name: "Orzhov card", ci: "WB" });
    const ed: EdhrecInput = { commanders: { [azorius.oid]: page([entry(w[0] as CompactCard, 50, 0)]) } };
    const r = only(
      rankCommanders(
        own(azorius, ...w, ...wu, ...uLands, plains, orzhov),
        [azorius, ...w, ...wu, ...uLands, plains, orzhov],
        ed,
        [],
        {},
      ),
    );
    expect(r.breakdown.coverage.colours).toEqual([
      { colour: "W", owned: 8, score: 8 / 12 },
      { colour: "U", owned: 3, score: 3 / 12 },
    ]);
    expect(r.breakdown.coverage.score).toBeCloseTo(0.25);
    expect(r.breakdown.coverage.factor).toBeCloseTo(0.1 + 0.9 * 0.25);
    expect(r.breakdown.coverage.uncovered).toBe("");
  });

  it("CR 903.4: a five-colour commander still needs coverage in all five colours", () => {
    const five = commander("Five", "WUBRG");
    const byColour = (c: string, n: number) =>
      Array.from({ length: n }, (_, i) => mk({ name: `${c} card ${i}`, ci: c }));
    const [w, u, b, r, g] = ["W", "U", "B", "R", "G"].map((c) => byColour(c, 12)) as CompactCard[][];
    const all = [five, ...(w ?? []), ...(u ?? []), ...(b ?? []), ...(r ?? []), ...(g ?? [])];
    const ed: EdhrecInput = { commanders: { [five.oid]: page((w ?? []).map((c) => entry(c, 50, 0))) } };
    const cov = (cs: CompactCard[]) => only(rankCommanders(own(...cs), all, ed, [], {})).breakdown.coverage;
    const noGreen = cov([...(w ?? []), ...(u ?? []), ...(b ?? []), ...(r ?? [])]);
    expect(noGreen.score).toBe(0);
    expect(noGreen.uncovered).toBe("G");
    expect(noGreen.factor).toBeCloseTo(0.1);
    const someGreen = cov([...(w ?? []), ...(u ?? []), ...(b ?? []), ...(r ?? []), ...(g ?? []).slice(0, 6)]);
    expect(someGreen.score).toBeCloseTo(0.5);
    const full = cov([...(w ?? []), ...(u ?? []), ...(b ?? []), ...(r ?? []), ...(g ?? [])]);
    expect(full.score).toBe(1);
    expect(full.factor).toBe(1);
    expect(full.colours.map((c) => c.colour).join("")).toBe("WUBRG");
  });

  it("CR 903.4: a colourless commander is always fully covered", () => {
    const golem = commander("Golem", "");
    const ed: EdhrecInput = { commanders: { [golem.oid]: page([entry(rock, 50, 0)]) } };
    const r = only(rankCommanders(own(rock), [golem, rock], ed, [], {}));
    expect(r.breakdown.coverage).toEqual({
      score: 1,
      factor: 1,
      minColourCards: 12,
      colours: [],
      uncovered: "",
    });
  });

  it("CR 702.124c: a partner pair is covered over its combined identity", () => {
    const pw = commander("Pw", "W", { text: "Partner" });
    const pu = commander("Pu", "U", { text: "Partner" });
    const key = [pw.oid, pu.oid].sort().join("+");
    const ed: EdhrecInput = { commanders: { [key]: page(list) } };
    const r = only(
      rankCommanders(own(...whites, pw), [...world, pw, pu], ed, [], {}, undefined, { includePairs: true }),
    );
    expect(r.breakdown.coverage.colours).toEqual([
      { colour: "W", owned: 20, score: 1 },
      { colour: "U", owned: 0, score: 0 },
    ]);
    expect(r.breakdown.coverage.uncovered).toBe("U");
  });

  it("the whole score is multiplied by the coverage factor", () => {
    const ed: EdhrecInput = { commanders: { [jeskai.oid]: page(list) } };
    const r = only(rankCommanders(own(...whites.slice(0, 3)), world, ed, [], {}));
    const c = r.components;
    const g = r.breakdown.gate;
    const raw =
      100 * (0.35 * c.staples + 0.25 * c.synergy + 0.1 * c.combos + g * (0.15 * c.cost + 0.15 * c.viability));
    expect(r.score).toBeCloseTo(0.1 * raw);
  });

  it("honours minColourCards and coverageFloor; invalid values fall back to the defaults", () => {
    const ed: EdhrecInput = { commanders: { [mono.oid]: page(list) } };
    const cov = (o: RankOptions) =>
      only(rankCommanders(own(...whites.slice(0, 6)), world, ed, [], {}, undefined, o)).breakdown.coverage;
    expect(cov({}).score).toBeCloseTo(0.5);
    expect(cov({ minColourCards: 3 }).score).toBe(1);
    expect(cov({ coverageFloor: 1 }).factor).toBe(1);
    expect(cov({ coverageFloor: 0 }).factor).toBeCloseTo(0.5);
    expect(cov({ minColourCards: 0, coverageFloor: -1 })).toEqual(cov({}));
    expect(cov({ minColourCards: Number.NaN, coverageFloor: Number.NaN })).toEqual(cov({}));
    expect(cov({ coverageFloor: 2 }).factor).toBe(1); // capped at 1, like stapleGate
  });

  it("ties stay deterministic with coverage applied: score, staples, EDHREC rank, then oracle id", () => {
    const a = commander("Tie A", "WU");
    const b = commander("Tie B", "WU");
    const ed: EdhrecInput = { commanders: { [b.oid]: page(list), [a.oid]: page(list) } };
    for (const e of [ed, { commanders: { [a.oid]: page(list), [b.oid]: page(list) } }]) {
      const r = rankCommanders(own(...whites), [...whites, b, a], e, [], {});
      expect(r[0]?.score).toBe(r[1]?.score);
      expect(r.map((x) => x.name)).toEqual(a.oid < b.oid ? ["Tie A", "Tie B"] : ["Tie B", "Tie A"]);
    }
  });
});

describe("rankCommanders: robust cost", () => {
  const a = mk({ name: "Owned A", ci: "R", eur: 1 });
  const b = mk({ name: "Owned B", ci: "R", eur: 1 });
  const filler = mk({ name: "Filler", ci: "R", eur: 2 });
  const luxury = mk({ name: "Luxury", ci: "R", eur: 150 });
  const mid = mk({ name: "Mid", ci: "R", eur: 10 });
  const p = commander("P", "R", { eur: 1 });
  const q = commander("Q", "R", { eur: 1 });
  const reds = Array.from({ length: 12 }, (_, i) => mk({ name: `Red ${i}`, ci: "R" }));
  const world = [a, b, filler, luxury, mid, p, q, ...reds];
  // P is the better fit (Mid adds unowned synergy to Q's list, Luxury adds none to P's) and differs only in
  // one 20 % card: EUR 150 for P, EUR 10 for Q.
  const ed: EdhrecInput = {
    commanders: {
      [p.oid]: page([entry(a, 60, 0.3), entry(b, 50, 0), entry(filler, 40, 0), entry(luxury, 20, 0)], 2),
      [q.oid]: page([entry(a, 60, 0.3), entry(b, 50, 0), entry(filler, 40, 0), entry(mid, 20, 0.25)], 1),
    },
  };
  const mine = own(a, b, ...reds);

  it("one EUR 150 card at 20 % inclusion does not flip two otherwise tied commanders", () => {
    const r = rankCommanders(mine, world, ed, [], {});
    expect(r.map((x) => x.name)).toEqual(["P", "Q"]);
    const pr = r[0] as RankedCommander;
    expect(pr.components.synergy).toBeGreaterThan((r[1] as RankedCommander).components.synergy);
    // The real money is still reported in full; the score counts Luxury at the cap.
    expect(pr.breakdown.cost.buyEur).toBeCloseTo(153);
    expect(pr.breakdown.cost.scoredEur).toBeCloseTo(23);
    expect(pr.breakdown.cost.cappedCount).toBe(1);
    expect(pr.breakdown.cost.maxCardEur).toBe(20);
    expect(pr.breakdown.cost.score).toBeCloseTo(50 / 73);
    // Without the cap the expensive card decides the order.
    const uncapped = rankCommanders(mine, world, ed, [], {}, undefined, {
      maxCardEur: Number.POSITIVE_INFINITY,
    });
    expect(uncapped.map((x) => x.name)).toEqual(["Q", "P"]);
    expect(uncapped[1]?.breakdown.cost.scoredEur).toBeCloseTo(153);
  });

  it("never caps the commander's own price; caps an estimated price like a known one", () => {
    const pricey = commander("Pricey", "R", { eur: 100 });
    const ed2: EdhrecInput = {
      commanders: { [pricey.oid]: page([entry(a, 60, 0), entry(luxury, 30, 0), entry(mid, 25, 0)]) },
    };
    const prices = new Map<string, number | null>([[mid.oid, null]]);
    const r = only(rankCommanders(mine, [...world, pricey], ed2, [], {}, prices));
    // Known: Luxury 150, commander 100 -> Mid estimated at the median, 125.
    expect(r.breakdown.cost.estimatedEur).toBeCloseTo(125);
    expect(r.breakdown.cost.buyEur).toBeCloseTo(375);
    expect(r.breakdown.cost.scoredEur).toBeCloseTo(20 + 20 + 100);
    expect(r.breakdown.cost.cappedCount).toBe(2);
  });

  it("maxCardEur: invalid values fall back to 20", () => {
    const at = (o: RankOptions) =>
      rankCommanders(mine, world, ed, [], {}, undefined, o).find((x) => x.name === "P")?.breakdown.cost;
    expect(at({ maxCardEur: 5 })?.scoredEur).toBeCloseTo(5 + 2 + 1);
    expect(at({ maxCardEur: -1 })?.maxCardEur).toBe(20);
    expect(at({ maxCardEur: Number.NaN })?.maxCardEur).toBe(20);
  });
});

describe("rankCommanders: partner pairs", () => {
  const pw = commander("Pair W", "W", { text: "Partner", eur: 4 });
  const pu = commander("Pair U", "U", { text: "Partner", eur: 6 });
  const plain = commander("Plain G", "G", { eur: 1 });
  const wcard = mk({ name: "W Card", ci: "W", eur: 1 });
  const ucard = mk({ name: "U Card", ci: "U", eur: 1 });
  const gcard = mk({ name: "G Card", ci: "G", eur: 1 });
  const INC = { includePairs: true };
  const world = [pw, pu, plain, wcard, ucard, gcard];
  const key = [pw.oid, pu.oid].sort().join("+");
  const ed: EdhrecInput = {
    commanders: {
      [key]: page([entry(wcard, 80, 0.2), entry(ucard, 60, 0.1), entry(gcard, 50, 0)]),
    },
  };

  it("CR 702.124c: ranks a cached pair page as one entry in the combined identity", () => {
    const r = only(rankCommanders(own(wcard, ucard), world, ed, [], {}, undefined, INC));
    expect(r.oid).toBe(key);
    expect(r.name).toBe("Pair U + Pair W");
    expect(r.pair?.map((p) => p.oid).sort()).toEqual([pu.oid, pw.oid].sort());
    expect(r.colourIdentity).toBe("WU");
    // G Card is outside W+U and not counted; both listed cards are owned.
    expect(r.breakdown.staples.listed).toBe(2);
    expect(r.breakdown.staples.score).toBeCloseTo(1);
  });

  it("buys every commander of the pair you do not own, and owns the pair only if you own both", () => {
    const none = only(rankCommanders(own(wcard), world, ed, [], {}, undefined, INC));
    expect(none.commander.owned).toBe(false);
    expect(none.commander.eur).toBe(10);
    expect(none.breakdown.cost.buyEur).toBeGreaterThanOrEqual(10);
    const half = only(rankCommanders([...own(pw), ...own(wcard)], world, ed, [], {}, undefined, INC));
    expect(half.breakdown.cost.buyEur).toBeGreaterThanOrEqual(6);
    expect(half.breakdown.cost.buyEur).toBeLessThan(10);
    const both = only(rankCommanders([...own(pw, pu), ...own(wcard)], world, ed, [], {}, undefined, INC));
    expect(both.commander.owned).toBe(true);
    const ownedOnly = rankCommanders(own(pw, wcard), world, ed, [], {}, undefined, {
      ownedCommandersOnly: true,
      includePairs: true,
    });
    expect(ownedOnly).toEqual([]);
  });

  it("CR 702.124f: skips a pair key whose commanders have no matching partner ability", () => {
    const bad = { commanders: { [[pw.oid, plain.oid].sort().join("+")]: page([entry(wcard, 80, 0)]) } };
    expect(rankCommanders(own(wcard), world, bad, [], {}, undefined, INC)).toEqual([]);
  });

  it("leaves pairs out unless includePairs is set", () => {
    expect(rankCommanders(own(wcard, ucard), world, ed, [], {})).toEqual([]);
    expect(rankCommanders(own(wcard, ucard), world, ed, [], {}, undefined, { includePairs: false })).toEqual(
      [],
    );
    expect(rankCommanders(own(wcard, ucard), world, ed, [], {}, undefined, INC)).toHaveLength(1);
  });

  it("skips a pair key naming an unknown card", () => {
    const bad = { commanders: { [`${pw.oid}+nope`]: page([entry(wcard, 80, 0)]) } };
    expect(rankCommanders(own(wcard), world, bad, [], {}, undefined, INC)).toEqual([]);
  });
});
