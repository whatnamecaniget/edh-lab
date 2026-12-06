import { deckKey, type GauntletDeck } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import {
  buildCalibrationPlan,
  type CalibrationPlanInput,
  DEFAULT_CALIBRATION_GAMES_PER_DECK,
} from "../../src/run/calibration-plan.ts";
import { DO_NOTHING_IDS } from "../../src/run/decks.ts";
import {
  buildNightPlan,
  CALIBRATION_CLOCK_SEC,
  CALIBRATION_GAMES_PER_POD,
  CALIBRATION_MIN_PER_GAME,
  DEFAULT_GAMES,
  DEFAULT_MIN_PER_GAME,
  type ForgeRequest,
  type NightPlanInput,
  parseRequest,
  pickSample,
  type RequestDeck,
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

  it("plans no calibration unless asked (the nightly spends its whole budget on the gauntlet)", () => {
    const { plan, decks } = buildNightPlan(input({ games: 2400 }));
    expect(plan.calibration).toEqual([]);
    expect(decks.decks.some((d) => d.id.startsWith("calibration-"))).toBe(false);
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

  it("plays calibration pods as 5 games per Forge process at a 60 s clock", () => {
    expect(CALIBRATION_GAMES_PER_POD).toBe(5);
    expect(CALIBRATION_CLOCK_SEC).toBe(60);
    const { plan } = buildNightPlan(input({ games: 5000, maxShards: 20, calibrate: true }));
    expect(plan.calibration).toHaveLength(30 * 10);
    expect(plan.calibrationGamesPerPod).toBe(5);
    expect(plan.calibrationClockSec).toBe(60);
    expect(plan.games).toBe((plan.pods.length - 300) * 2 + 300 * 5);
  });

  it("weighs a calibration game by CALIBRATION_MIN_PER_GAME / minutesPerGame and caps calibration at 40% of the night", () => {
    const minutesPerGame = 1.15;
    const w = CALIBRATION_MIN_PER_GAME / minutesPerGame;
    const { plan } = buildNightPlan(
      input({ games: 1000, gamesPerPod: 2, calibrate: true, calibrationPods: 20, minutesPerGame }),
    );
    const calGames = plan.calibration.length * CALIBRATION_GAMES_PER_POD;
    // 40% of 1,000 = 400 regular-game slots; 30 decks x 5 games a pod must fit in it.
    expect(calGames * w).toBeLessThanOrEqual(400 + 1e-9);
    expect(plan.calibration.length % 30).toBe(0);
    expect(plan.warnings.join(" ")).toMatch(/20 pods per deck asked, \d+ fit 40% of the night/);
    // Calibration is planned before the round robin, so a shard's time budget cuts the round robin first.
    const firstRoundRobin = plan.pods.findIndex((p) => p.id.includes("-a"));
    expect(plan.pods.slice(0, firstRoundRobin).every((p) => plan.calibration.includes(p.id))).toBe(true);
  });

  it("sizes the shards by cost, not by game count, when calibration games are planned", () => {
    const { plan } = buildNightPlan(
      input({ games: 3000, calibrate: true, shardCapacity: 100, maxShards: 40, minutesPerGame: 0.25 }),
    );
    expect(plan.calibration.length).toBeGreaterThan(0);
    const regular = plan.pods.length - plan.calibration.length;
    const w = CALIBRATION_MIN_PER_GAME / 0.25;
    const load = Math.ceil(regular * 2 + plan.calibration.length * CALIBRATION_GAMES_PER_POD * w);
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

describe("optimise requests (T-094)", () => {
  const base = deck("base");
  const variant = (id: string, card: string) => deck(id, [{ name: card }]);
  const arms = [base, variant("v1", "Sol Ring"), variant("v2", "Arcane Signet"), variant("v3", "Mind Stone")];
  const opt = (decks: GauntletDeck[], over: Partial<ForgeRequest> = {}): ForgeRequest => ({
    schema: 1,
    games: 800,
    opponents: "archetypes",
    purpose: "optimise",
    gauntlet: gauntlet(decks),
    ...over,
  });
  const raw = (r: ForgeRequest): Record<string, unknown> => JSON.parse(JSON.stringify(r));
  /** A pod's seats with the arm's id replaced by "X": what every arm of a group shares. */
  const shape = (seats: string[], arm: string): string => seats.map((s) => (s === arm ? "X" : s)).join(",");

  describe("parseRequest", () => {
    it("accepts purpose optimise and fills in every deck's key", () => {
      const r = parseRequest(raw(opt(arms)));
      expect(r.purpose).toBe("optimise");
      expect(r.gauntlet.decks.map((d) => d.key)).toEqual(arms.map((d) => deckKey(d)));
    });

    it("accepts a deck key that matches the list and rejects one that does not, naming the deck", () => {
      const keyed = arms.map((d) => ({ ...d, key: deckKey(d) }));
      expect(parseRequest(raw(opt(keyed))).gauntlet.decks).toEqual(keyed);
      const bad = [...keyed];
      bad[2] = { ...(bad[2] as GauntletDeck), key: deckKey(base) };
      expect(() => parseRequest(raw(opt(bad)))).toThrow(/deck 3 \(v2\).*key.*does not match/);
      expect(() =>
        parseRequest({ ...raw(opt(arms)), gauntlet: { ...gauntlet([{ ...base, key: 7 } as GauntletDeck]) } }),
      ).toThrow(/deck 1 has no valid key/);
      // A plain request may carry keys too; they are checked the same way.
      const plain = request(["mine-1"]);
      const wrongKey: RequestDeck = { ...(plain.gauntlet.decks[0] as GauntletDeck), key: "0000000000000000" };
      expect(() => parseRequest(raw({ ...plain, gauntlet: gauntlet([wrongKey]) }))).toThrow(/does not match/);
    });

    it("rejects an optimise request that cannot be a fair experiment, with a plain message", () => {
      expect(() => parseRequest(raw(opt([base])))).toThrow(/baseline and at least one variant/);
      expect(() => parseRequest(raw(opt(arms, { opponents: "both" })))).toThrow(/opponents "archetypes"/);
      expect(() => parseRequest(raw(opt([base, { ...base, id: "copy" }])))).toThrow(
        /decks 1 and 2 have the same list/,
      );
      expect(() => parseRequest(raw(opt([base, { ...arms[1], id: "base" } as GauntletDeck])))).toThrow(
        /deck id base/,
      );
      expect(() => parseRequest({ ...raw(opt(arms)), purpose: "fun" })).toThrow(/purpose/);
    });

    it("leaves a request without purpose exactly as it was (no purpose, no keys added)", () => {
      const r = request(["mine-1", "mine-2"]);
      const parsed = parseRequest(raw(r));
      expect(parsed).toEqual(r);
      expect("purpose" in parsed).toBe(false);
      expect(parsed.gauntlet.decks.some((d) => "key" in d)).toBe(false);
    });
  });

  describe("buildNightPlan", () => {
    const night = (r: ForgeRequest, over: Partial<NightPlanInput> = {}) =>
      buildNightPlan(
        input({ games: 2400, gamesPerPod: 2, maxShards: 16, shardCapacity: 137, request: r, ...over }),
      ).plan;

    it("plans baseline + 3 variants with equal games, the same opponent multiset, seats and seeds", () => {
      const plan = night(opt(arms));
      const o = plan.optimise;
      expect(o?.arms).toEqual([
        { id: "base", key: deckKey(base), role: "baseline" },
        ...arms.slice(1).map((d) => ({ id: d.id, key: deckKey(d), role: "variant" })),
      ]);
      // 800 games / (2 games a pod x 4 seats x 4 arms) = 25 opponent triples, each in 4 seat rotations.
      expect(o?.groups).toHaveLength(100);
      expect(o?.gamesPerArm).toBe(200);
      const byId = new Map(plan.pods.map((p) => [p.id, p]));
      const perArm = new Map<string, { opponents: string[]; seats: number[]; pods: number }>();
      for (const group of o?.groups ?? []) {
        expect(group).toHaveLength(4);
        const pods = group.map((id) => byId.get(id));
        pods.forEach((p, i) => {
          const arm = arms[i]?.id as string;
          expect(p?.seats.filter((s) => s === arm)).toHaveLength(1);
          expect(p?.seats.filter((s) => arms.some((a) => a.id === s))).toHaveLength(1);
          const rec = perArm.get(arm) ?? { opponents: [], seats: [], pods: 0 };
          rec.opponents.push(...(p?.seats.filter((s) => s !== arm) ?? []));
          rec.seats.push(p?.seats.indexOf(arm) ?? -1);
          rec.pods++;
          perArm.set(arm, rec);
        });
        // Same opponents in the same seats and the same Forge seed for every arm of the group.
        expect(new Set(pods.map((p, i) => shape(p?.seats ?? [], arms[i]?.id as string))).size).toBe(1);
        expect(new Set(pods.map((p) => p?.seed)).size).toBe(1);
      }
      const recs = [...perArm.values()];
      expect(recs.map((r) => r.pods * plan.gamesPerPod)).toEqual([200, 200, 200, 200]);
      const multiset = (r: { opponents: string[] }) => [...r.opponents].sort().join(",");
      expect(new Set(recs.map(multiset)).size).toBe(1);
      for (const r of recs) {
        expect([0, 1, 2, 3].map((s) => r.seats.filter((x) => x === s).length)).toEqual([25, 25, 25, 25]);
      }
      // Opponents are archetypes, spread evenly: 75 triple slots over 30 decks.
      const opp = recs[0]?.opponents ?? [];
      expect(opp.every((s) => s.startsWith("arch-"))).toBe(true);
      const counts = [...new Set(opp)].map((d) => opp.filter((x) => x === d).length / 4);
      expect(new Set(opp).size).toBe(30);
      expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
      // Request pods first, then the round robin with the rest of the budget.
      expect(plan.pods.slice(0, 400).every((p) => p.id.startsWith(`${NIGHT}-r`))).toBe(true);
      expect(plan.pods.length).toBeGreaterThan(400);
      expect(plan.games).toBeLessThanOrEqual(2192);
    });

    it("does not change the opponent pairing when the deck count changes", () => {
      const groupsOf = (plan: ReturnType<typeof night>, armIds: string[]) => {
        const byId = new Map(plan.pods.map((p) => [p.id, p]));
        return (plan.optimise?.groups ?? []).map((g) => {
          const p = byId.get(g[0] as string);
          return `${shape(p?.seats ?? [], armIds[0] as string)}@${p?.seed}`;
        });
      };
      // Night budget = request games, so no round robin is planned after the request (faster).
      const four = night(opt(arms, { games: 800 }), { games: 800 });
      const two = night(opt(arms.slice(0, 2), { games: 400 }), { games: 400 });
      expect(two.optimise?.gamesPerArm).toBe(200);
      expect(groupsOf(two, ["base"])).toEqual(groupsOf(four, ["base"]));
      // A smaller budget plays a prefix of the same groups.
      const small = night(opt(arms.slice(0, 2), { games: 160 }), { games: 160 });
      expect(groupsOf(small, ["base"])).toEqual(groupsOf(four, ["base"]).slice(0, 40));
    });

    it("spreads every arm over every shard stripe, so no arm rides only on some runners", () => {
      const plan = night(opt(arms));
      const stripes = stripeShards(plan.pods, plan.shards);
      expect(plan.shards).toBe(16);
      for (const stripe of stripes) {
        const req = stripe.filter((p) => p.id.startsWith(`${NIGHT}-r`));
        for (const a of arms) {
          const n = req.filter((p) => p.seats.includes(a.id)).length;
          expect(n).toBeGreaterThanOrEqual(2);
          expect(n).toBeLessThanOrEqual(12);
        }
      }
    });

    it("plays one full block per arm when the games are few, and is cut to the budget with a warning", () => {
      const tiny = night(opt(arms, { games: 1 }));
      expect(tiny.optimise?.groups).toHaveLength(4);
      expect(tiny.optimise?.gamesPerArm).toBe(8);
      expect(tiny.warnings.join(" ")).toMatch(
        /optimise: 1 games fit, but the smallest experiment is 32 \(4 seats x 4 decks x 2 games a pod\): playing 32/,
      );
      expect(night(opt(arms, { games: 32 })).warnings.join(" ")).not.toMatch(/smallest experiment/);
      const cut = night(opt(arms, { games: 5000 }));
      expect(cut.warnings.join(" ")).toMatch(/request: 5000 games asked, 2192 fit the budget/);
      expect((cut.optimise?.gamesPerArm ?? 0) * 4).toBeLessThanOrEqual(2192);
      expect(cut.optimise?.gamesPerArm).toBe(544); // floor(2192 / 32) = 68 triples x 8 games
    });

    it("skips the experiment with a warning when there are fewer than 3 archetype decks", () => {
      const plan = night(opt(arms), { archetypes: gauntlet([deck("arch-1"), deck("arch-2")]) });
      expect(plan.optimise).toBeUndefined();
      expect(plan.pods).toEqual([]);
      expect(plan.warnings.join(" ")).toMatch(/optimise: needs at least 3 archetype decks/);
    });

    it("is deterministic, and a plain request plans no optimise block", () => {
      expect(night(opt(arms))).toEqual(night(opt(arms)));
      expect(night(request(["m1", "m2"])).optimise).toBeUndefined();
    });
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

  it("2,000-game nightly (run 47564014084): the slowest runners need 1.45 min per game, so a shard of 2 x 100 min holds 137", () => {
    // 12 shards: 1,894 games, 190 process-min on the four slow shards for 138-146 games (+ ~0.11 JVM start per
    // game) = 1.47 process-min per game; the mean was 1.29, the fast shards 1.0.
    expect(DEFAULT_MIN_PER_GAME).toBe(1.45);
    const cap = shardCapacity(2, 100, DEFAULT_MIN_PER_GAME);
    expect(cap).toBe(137);
    expect(shardCount(2000, cap, 16)).toBe(15);
    expect(shardCount(DEFAULT_GAMES, cap, 16)).toBe(16);
  });
});

describe("a night that fits the shards (T-087)", () => {
  const cap = shardCapacity(2, 100, DEFAULT_MIN_PER_GAME);
  const night = () =>
    buildNightPlan(input({ games: DEFAULT_GAMES, maxShards: 16, shardCapacity: cap, minutesPerGame: 1.45 }));

  it("caps the games budget at maxShards x shardCapacity instead of planning pods no shard can finish", () => {
    const { plan } = night();
    expect(plan.shards).toBe(16);
    expect(plan.games).toBeLessThanOrEqual(16 * cap);
    expect(plan.games).toBeGreaterThan(16 * cap - 30); // whole round-robin rounds: within a few pods of full
    expect(plan.warnings.join(" ")).toMatch(/2400 games asked, 2192 fit 16 shards/);
    expect(plan.warnings.join(" ")).not.toMatch(/the rest are skipped/);
  });

  it("does not warn or cap when the asked games fit", () => {
    const { plan } = buildNightPlan(
      input({ games: 2000, maxShards: 16, shardCapacity: cap, minutesPerGame: 1.45 }),
    );
    expect(plan.warnings).toEqual([]);
  });

  it("skips under 2% of the pods even when every shard runs at the slowest speed seen (1.47 min per game)", () => {
    const { plan } = night();
    const perPod = 2 * 1.47; // process-min of a 2-game pod
    const pods = stripeShards(plan.pods, plan.shards);
    let skipped = 0;
    for (const shard of pods) {
      // 2 processes start pods until 100 min are used up (200 process-min).
      const started = Math.min(shard.length, Math.ceil(200 / perPod));
      skipped += shard.length - started;
    }
    expect(skipped / plan.pods.length).toBeLessThan(0.02);
  });
});

describe("buildCalibrationPlan (forge-calibrate.yml)", () => {
  const cal = (over: Partial<CalibrationPlanInput> = {}) =>
    buildCalibrationPlan({ night: NIGHT, archetypes, maxShards: 20, shardCapacity: 260, ...over });

  it("plans only calibration pods: each deck against the three do-nothing decks, 5 games per pod", () => {
    const { plan, decks } = cal();
    expect(plan.pods).toHaveLength(30 * 24); // ceil(120 / 5) pods per deck
    expect(plan.calibration).toEqual(plan.pods.map((p) => p.id));
    expect(plan.sample).toEqual([]);
    expect(plan).toMatchObject({
      gamesPerPod: 5,
      clockSec: 60,
      calibrationGamesPerPod: 5,
      calibrationClockSec: 60,
    });
    expect(plan.games).toBe(30 * 24 * 5);
    for (const p of plan.pods) {
      expect(p.seats).toHaveLength(4);
      expect(p.seats.filter((s) => (DO_NOTHING_IDS as readonly string[]).includes(s)).sort()).toEqual([
        ...DO_NOTHING_IDS,
      ]);
    }
    expect(plan.pods[0]?.id).toBe(`${NIGHT}-c0001`);
    expect(new Set(plan.pods.map((p) => p.id)).size).toBe(plan.pods.length);
    expect(decks.decks.map((d) => d.id)).toEqual([...archetypes.decks.map((d) => d.id), ...DO_NOTHING_IDS]);
  });

  it("orders pods round by round, so a shard that runs out of time cuts every deck about equally", () => {
    const { plan } = cal();
    const deckOf = (seats: string[]) => seats.find((s) => s.startsWith("arch-"));
    const first = plan.pods.slice(0, 30).map((p) => deckOf(p.seats));
    expect(new Set(first).size).toBe(30);
    // Striped over shards, the pods a shard plays first still cover many decks.
    const shard0 = stripeShards(plan.pods, plan.shards)[0] ?? [];
    expect(new Set(shard0.slice(0, 10).map((p) => deckOf(p.seats))).size).toBe(10);
  });

  it("rotates the deck's seat over its pods and gives every pod its own seed", () => {
    const { plan } = cal();
    const seatsOf = plan.pods
      .filter((p) => p.seats.includes("arch-01"))
      .map((p) => p.seats.indexOf("arch-01"));
    expect(new Set(seatsOf)).toEqual(new Set([0, 1, 2, 3]));
    expect(new Set(plan.pods.map((p) => p.seed)).size).toBe(plan.pods.length);
  });

  it("uses seeds of its own: none repeats the nightly's pods of the same night", () => {
    const night = new Set(buildNightPlan(input({ games: 400 })).plan.pods.map((p) => p.seed));
    expect(cal().plan.pods.filter((p) => night.has(p.seed))).toEqual([]);
    expect(cal()).toEqual(cal());
  });

  it("sizes the shards from the calibration capacity, up to maxShards, and warns when games are cut", () => {
    expect(cal({ shardCapacity: 260 }).plan.shards).toBe(14); // 3,600 games / 260
    const tight = cal({ gamesPerDeck: 200, maxShards: 4 });
    expect(tight.plan.shards).toBe(4);
    expect(tight.plan.warnings.join(" ")).toMatch(/6000 calibration games but 4 shards finish about 1040/);
  });

  it("takes games per deck, games per pod and clock as options", () => {
    const { plan } = cal({ gamesPerDeck: 12, gamesPerPod: 4, clockSec: 90 });
    expect(plan.pods).toHaveLength(30 * 3);
    expect(plan).toMatchObject({
      gamesPerPod: 4,
      clockSec: 90,
      calibrationGamesPerPod: 4,
      calibrationClockSec: 90,
    });
  });

  it("first real calibration run: 0.3 process-min a game, so 120 games x 30 decks take 6 shards of ~75 min", () => {
    // Run 47560912426: 1,200 games on 5 shards of 2 processes, slowest shard 30.8 min = 0.26 process-min a game.
    expect(CALIBRATION_MIN_PER_GAME).toBe(0.3);
    expect(DEFAULT_CALIBRATION_GAMES_PER_DECK).toBe(120);
    const cap = shardCapacity(2, 100, CALIBRATION_MIN_PER_GAME);
    expect(cap).toBe(666);
    const { plan } = cal({ shardCapacity: cap });
    expect(plan.games).toBe(3600);
    expect(plan.shards).toBe(6);
    expect(plan.shards).toBeLessThanOrEqual(20);
    expect(plan.warnings).toEqual([]);
    // 600 games a shard at the measured 30.8 / 240 shard-min a game: ~77 min, inside the 100-min budget.
    expect((plan.games / plan.shards) * (30.78 / 240)).toBeLessThan(80);
  });

  it("refuses an empty gauntlet or bad numbers", () => {
    expect(() => cal({ archetypes: gauntlet([]) })).toThrow(/no archetype decks/);
    expect(() => cal({ gamesPerDeck: 0 })).toThrow(/gamesPerDeck/);
    expect(() => cal({ night: "today" })).toThrow(/YYYY-MM-DD/);
  });
});
