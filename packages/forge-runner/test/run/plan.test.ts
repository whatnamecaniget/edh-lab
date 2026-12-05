import { describe, expect, it } from "vitest";
import { DO_NOTHING_IDS } from "../../src/run/decks.ts";
import {
  buildNightPlan,
  type ForgeRequest,
  type NightPlanInput,
  parseRequest,
  pickSample,
  shardCapacity,
  shardCount,
  stripeShards,
} from "../../src/run/plan.ts";
import { deck, gauntlet, pod } from "./helpers.ts";

const NIGHT = "2026-12-05";
const archetypes = gauntlet(
  Array.from({ length: 30 }, (_, i) => deck(`arch-${String(i + 1).padStart(2, "0")}`)),
);
const input = (over: Partial<NightPlanInput> = {}): NightPlanInput => ({
  night: NIGHT,
  archetypes,
  clockSec: 240,
  maxShards: 8,
  shardCapacity: 300,
  ...over,
});
const request = (ids: string[], over: Partial<ForgeRequest> = {}): ForgeRequest => ({
  schema: 1,
  games: 100,
  opponents: "archetypes",
  gauntlet: gauntlet(ids.map((id) => deck(id))),
  ...over,
});

describe("parseRequest", () => {
  it("accepts the T-078 request format", () => {
    const r = request(["mine-1"]);
    expect(parseRequest(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });

  it("rejects wrong schema, games, opponents and empty or malformed gauntlets with a plain message", () => {
    const ok = JSON.parse(JSON.stringify(request(["m"])));
    expect(() => parseRequest({ ...ok, schema: 2 })).toThrow(/schema 2/);
    expect(() => parseRequest({ ...ok, games: 0 })).toThrow(/games/);
    expect(() => parseRequest({ ...ok, games: 1.5 })).toThrow(/games/);
    expect(() => parseRequest({ ...ok, opponents: "everyone" })).toThrow(/opponents/);
    expect(() => parseRequest({ ...ok, gauntlet: { kind: "gauntlet", decks: [] } })).toThrow(/no decks/);
    expect(() => parseRequest({ ...ok, gauntlet: { kind: "gauntlet", decks: [{ id: "x" }] } })).toThrow(
      /deck 1/,
    );
    expect(() => parseRequest([])).toThrow(/object/);
  });
});

describe("buildNightPlan", () => {
  it("sizes the archetype round robin to the games budget, with night-prefixed unique pod ids", () => {
    const { plan, decks } = buildNightPlan(input({ games: 2400, gamesPerPod: 2 }));
    expect(plan.games).toBeLessThanOrEqual(2400);
    expect(plan.games).toBeGreaterThan(2300);
    expect(plan.games).toBe(plan.pods.length * 2);
    expect(plan.pods.every((p) => p.id.startsWith(`${NIGHT}-a`) && p.seats.length === 4)).toBe(true);
    expect(new Set(plan.pods.map((p) => p.id)).size).toBe(plan.pods.length);
    expect(plan.shards).toBe(8);
    expect(plan.sample).toHaveLength(24);
    expect(new Set(plan.sample).size).toBe(24);
    expect(plan.calibration).toEqual([]);
    expect(decks.decks.map((d) => d.id)).toEqual(archetypes.decks.map((d) => d.id));
    // every deck plays about the same number of pods
    const counts = new Map<string, number>();
    for (const p of plan.pods) for (const s of p.seats) counts.set(s, (counts.get(s) ?? 0) + 1);
    expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1);
  });

  it("is deterministic and varies with the night", () => {
    const a = buildNightPlan(input({ games: 400 })).plan;
    expect(buildNightPlan(input({ games: 400 })).plan).toEqual(a);
    const b = buildNightPlan(input({ games: 400, night: "2026-12-06" })).plan;
    expect(b.pods.map((p) => p.seats)).not.toEqual(a.pods.map((p) => p.seats));
    expect(b.pods[0]?.id).toBe("2026-12-06-a0001");
  });

  it("uses fewer shards for a small night", () => {
    expect(buildNightPlan(input({ games: 400 })).plan.shards).toBe(2);
    expect(buildNightPlan(input({ games: 4 })).plan.shards).toBe(1);
  });

  it("puts request pods first, out of the same budget, each with one request deck against archetypes", () => {
    const { plan, decks } = buildNightPlan(
      input({ games: 1000, gamesPerPod: 2, request: request(["mine-1", "mine-2"], { games: 100 }) }),
    );
    const req = plan.pods.filter((p) => p.id.startsWith(`${NIGHT}-r`));
    expect(req).toHaveLength(50);
    expect(plan.pods.slice(0, 50)).toEqual(req);
    for (const p of req) {
      expect(p.seats.filter((s) => s.startsWith("mine-"))).toHaveLength(1);
    }
    expect(plan.games).toBeLessThanOrEqual(1000);
    expect(decks.decks.map((d) => d.id).slice(0, 2)).toEqual(["mine-1", "mine-2"]);
  });

  it('plays a "pod" request as a round robin of the request decks, and falls back to "both" below 4 decks', () => {
    const pod4 = buildNightPlan(
      input({ request: request(["m1", "m2", "m3", "m4"], { opponents: "pod", games: 40 }), games: 40 }),
    ).plan;
    expect(pod4.pods.length).toBeGreaterThan(0);
    expect(pod4.pods.every((p) => p.seats.every((s) => s.startsWith("m")))).toBe(true);
    const pod2 = buildNightPlan(input({ request: request(["m1", "m2"], { opponents: "pod" }) })).plan;
    expect(pod2.warnings.join(" ")).toMatch(/at least 4/);
    expect(pod2.pods.some((p) => p.id.startsWith(`${NIGHT}-r`))).toBe(true);
  });

  it("gives every request deck at least one pod even when its games are few", () => {
    const { plan } = buildNightPlan(input({ request: request(["m1", "m2", "m3"], { games: 1 }) }));
    expect(plan.pods.filter((p) => p.id.startsWith(`${NIGHT}-r`))).toHaveLength(3);
  });

  it("adds calibration pods against the do-nothing decks, keeps them out of the sample and lists them", () => {
    const { plan, decks } = buildNightPlan(input({ games: 2400, calibrate: true, calibrationPods: 2 }));
    expect(plan.calibration).toHaveLength(60);
    const cal = plan.pods.filter((p) => plan.calibration.includes(p.id));
    for (const p of cal) {
      expect(p.seats.filter((s) => (DO_NOTHING_IDS as readonly string[]).includes(s))).toHaveLength(3);
    }
    expect(plan.sample.some((id) => plan.calibration.includes(id))).toBe(false);
    expect(decks.decks.filter((d) => d.id.startsWith("calibration-"))).toHaveLength(3);
  });

  it("asks 10 single-game calibration pods per deck at a 300 s clock when the night has room", () => {
    const { plan } = buildNightPlan(input({ games: 5000, maxShards: 20, calibrate: true }));
    expect(plan.calibration).toHaveLength(30 * 10);
    expect(plan.calibrationGamesPerPod).toBe(1);
    expect(plan.calibrationClockSec).toBe(300);
    expect(plan.warnings.join(" ")).not.toMatch(/calibrate/);
  });

  it("counts a calibration game as ~4 min (6 regular games) and caps calibration at 40% of the night, with a warning", () => {
    const { plan } = buildNightPlan(input({ games: 2400, gamesPerPod: 2, calibrate: true }));
    // 40% of 2,400 regular games = 960 = 160 calibration games: 5 per deck.
    expect(plan.calibration).toHaveLength(30 * 5);
    expect(plan.warnings.join(" ")).toMatch(/10 pods per deck asked, 5 fit 40% of the night/);
    const regular = plan.pods.length - plan.calibration.length;
    expect(plan.games).toBe(regular * 2 + plan.calibration.length);
    const load = regular * 2 + plan.calibration.length * 6;
    expect(load).toBeLessThanOrEqual(2400);
    expect((plan.calibration.length * 6) / load).toBeLessThanOrEqual(0.41);
    expect(regular * 2).toBeGreaterThan(1400);
    expect(plan.shards).toBe(8);
    // Calibration is planned before the round robin, so a shard's time budget cuts the round robin first.
    const firstRoundRobin = plan.pods.findIndex((p) => p.id.includes("-a"));
    expect(plan.pods.slice(0, firstRoundRobin).every((p) => plan.calibration.includes(p.id))).toBe(true);
  });

  it("sizes the shards by cost, not by game count, when calibration games are planned", () => {
    const { plan } = buildNightPlan(
      input({ games: 600, calibrate: true, shardCapacity: 100, maxShards: 20 }),
    );
    const regular = plan.pods.length - plan.calibration.length;
    const load = regular * 2 + plan.calibration.length * 6;
    expect(plan.shards).toBe(Math.ceil(load / 100));
    expect(plan.shards).toBeGreaterThan(Math.ceil(plan.games / 100));
  });

  it("derives each pod kind's seeds from the night, so one night's streams never repeat the next night's", () => {
    const req = request(["m1", "m2"]);
    const seeds = (night: string) =>
      new Set(
        buildNightPlan(input({ night, games: 400, request: req, calibrate: true })).plan.pods.map(
          (p) => p.seed,
        ),
      );
    const a = seeds("2026-12-05");
    const b = seeds("2026-12-06");
    expect([...a].filter((s) => b.has(s))).toEqual([]);
  });

  it("plans only the request when data has no archetypes yet, and nothing at all without either", () => {
    const only = buildNightPlan(
      input({ archetypes: null, request: request(["m1", "m2", "m3", "m4"], { opponents: "pod" }) }),
    ).plan;
    expect(only.pods.length).toBeGreaterThan(0);
    expect(only.warnings.join(" ")).toMatch(/archetypes/);
    const none = buildNightPlan(input({ archetypes: null })).plan;
    expect(none.pods).toEqual([]);
    expect(none.games).toBe(0);
  });

  it("refuses a request deck whose id is also an archetype deck's", () => {
    const clash = request(["arch-01"]);
    expect(() => buildNightPlan(input({ request: clash }))).toThrow(/arch-01/);
  });

  it("rejects a bad night or budget", () => {
    expect(() => buildNightPlan(input({ night: "05/12/2026" }))).toThrow(/YYYY-MM-DD/);
    expect(() => buildNightPlan(input({ games: -1 }))).toThrow(/games/);
    expect(() => buildNightPlan(input({ gamesPerPod: 0 }))).toThrow(/gamesPerPod/);
  });
});

describe("shards and samples", () => {
  const pods = Array.from({ length: 10 }, (_, i) => pod(`p${i}`, ["a", "b", "c", "d"], i));

  it("stripes pods over shards: every pod once, plan order kept, sizes within 1", () => {
    const s = stripeShards(pods, 3);
    expect(s.map((x) => x.map((p) => p.id))).toEqual([
      ["p0", "p3", "p6", "p9"],
      ["p1", "p4", "p7"],
      ["p2", "p5", "p8"],
    ]);
    expect(() => stripeShards(pods, 0)).toThrow();
  });

  it("samples pods evenly over the plan, or all of a short plan", () => {
    expect(pickSample(pods, 5)).toEqual(["p0", "p2", "p4", "p6", "p8"]);
    expect(pickSample(pods, 20)).toHaveLength(10);
  });

  it("counts shards from the budget: games = shards x concurrency x minutes / minutes per game", () => {
    expect(shardCapacity(2, 100, 2 / 3)).toBe(300);
    expect(shardCount(2400, 300, 8)).toBe(8);
    expect(shardCount(5000, 300, 8)).toBe(8);
    expect(shardCount(301, 300, 8)).toBe(2);
    expect(shardCount(0, 300, 8)).toBe(1);
  });
});
