import { type ArmCounts, accumulate } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { doNothingDecks } from "../../src/run/decks.ts";
import {
  experimentId,
  mergeNight,
  type OptimiseNightFile,
  type OptimiseTotalsFile,
  optimiseFileName,
  parseOptimiseNight,
  parseOptimiseTotals,
  pruneList,
  type ShardOutput,
  updateOptimiseTotals,
} from "../../src/run/merge.ts";
import type { GameRecord, NightPlan } from "../../src/run/types.ts";
import { deck, gauntlet } from "./helpers.ts";

const NIGHT = "2026-12-05";
const plan: NightPlan = {
  schema: 1,
  night: NIGHT,
  gamesPerPod: 1,
  clockSec: 240,
  shards: 2,
  games: 5,
  pods: [],
  sample: [],
  calibration: [`${NIGHT}-c0001`],
  calibrationGamesPerPod: 1,
  calibrationClockSec: 300,
  warnings: ["from the plan"],
};
const decks = gauntlet([deck("a"), deck("b"), deck("c"), deck("d"), deck("e"), ...doNothingDecks()]);

const game = (
  podId: string,
  seats: string[],
  winner: number | null,
  over: Partial<GameRecord> = {},
): GameRecord => ({
  podId,
  seats,
  winner,
  turns: 40,
  endReason: winner === null ? "timeout" : "life",
  ms: 30_000,
  ...over,
});

const shard = (results: GameRecord[], over: Partial<ShardOutput["shard"]> = {}): ShardOutput => ({
  shard: {
    pods: results.length,
    played: results.length,
    skipped: [],
    games: results.length,
    timeouts: results.filter((r) => r.endReason === "timeout").length,
    retries: 0,
    failures: [],
    unknownCards: {},
    logs: [],
    replays: [],
    ms: 60_000,
    ...over,
  },
  results,
});

const s0 = shard(
  [
    game(`${NIGHT}-a0001-g1`, ["a", "b", "c", "d"], 0, { ms: 20_000 }),
    game(`${NIGHT}-c0001-g1`, ["a", "calibration-idle-1", "calibration-idle-2", "calibration-idle-3"], 0),
  ],
  {
    unknownCards: { "Odd Card": ["b"] },
    skipped: [`${NIGHT}-a0009`],
    ms: 90 * 60_000,
    warnings: [`${NIGHT}-a0001: game 1: odd`],
  },
);
const s1 = shard([game(`${NIGHT}-a0002-g1`, ["b", "c", "d", "a"], null, { ms: 40_000 })], {
  unknownCards: { "Odd Card": ["a"], "Zed Card": ["c"] },
  failures: [{ podId: `${NIGHT}-a0003`, attempts: 2, exitCode: 1, message: "exit code 1", stderrTail: "x" }],
  retries: 1,
});

describe("mergeNight", () => {
  const m = mergeNight({ plan, decks, shards: [s0, s1], forgeVersion: "2.0.16" });

  it("merges the shards' games with core mergeResults, keeping calibration pods out of the win rates", () => {
    expect(m.results.pods.map((p) => p.podId)).toEqual([`${NIGHT}-a0001-g1`, `${NIGHT}-a0002-g1`]);
    const a = m.results.stats.find((s) => s.deck === "a");
    expect(a).toMatchObject({ games: 2, wins: 1, draws: 1 });
    expect(m.results.stats.map((s) => s.deck)).toEqual(["a", "b", "c", "d"]);
    expect(m.calibration.map((c) => c.podId)).toEqual([`${NIGHT}-c0001-g1`]);
    expect(m.calibrationFile).toBe(`calibration-${NIGHT}.json.gz`);
  });

  it("writes the results file and latest.json in the format apps/web reads", () => {
    expect(m.resultsFile).toBe(`results-${NIGHT}.json.gz`);
    expect(m.results.schema).toBe(1);
    expect(m.results.date).toBe(NIGHT);
    expect(m.results.decks).toEqual(
      ["a", "b", "c", "d"].map((id) => ({ id, name: `Deck ${id}`, commanders: [`Commander ${id}`] })),
    );
    expect(m.latest).toEqual({
      schema: 1,
      date: NIGHT,
      resultsFile: `results-${NIGHT}.json.gz`,
      summary: { games: 2, msPerGame: 30_000, timeouts: 1, unknownCards: ["Odd Card", "Zed Card"] },
    });
  });

  it("summarises the night: unknown cards by deck, failures, skipped pods, retries, shard time, seat bias", () => {
    expect(m.summary).toMatchObject({
      forgeVersion: "2.0.16",
      games: 2,
      plannedGames: 5,
      timeouts: 1,
      unknownCardDecks: { "Odd Card": ["a", "b"], "Zed Card": ["c"] },
      skippedPods: 1,
      retries: 1,
      shards: 2,
      maxShardMinutes: 90,
      calibrationGames: 1,
    });
    expect(m.summary.failures).toHaveLength(1);
    expect(m.summary.seatBias?.decided).toBe(1);
    expect(m.summary.warnings).toEqual(["from the plan", `${NIGHT}-a0001: game 1: odd`]);
  });

  it("summarises the calibration games on their own (what forge-calibrate tunes its constants from)", () => {
    const calPlan = { ...plan, calibration: [1, 2, 3].map((n) => `${NIGHT}-c000${n}`) };
    const cal = mergeNight({
      plan: calPlan,
      decks,
      shards: [
        s0,
        shard([], {
          skipped: [`${NIGHT}-c0002`, `${NIGHT}-a0010`],
          failures: [
            { podId: `${NIGHT}-c0003`, attempts: 2, exitCode: 1, message: "exit code 1", stderrTail: "" },
          ],
          ms: 30 * 60_000,
        }),
      ],
      forgeVersion: "2.0.16",
    });
    expect(cal.calibrationSummary).toEqual({
      schema: 1,
      date: NIGHT,
      forgeVersion: "2.0.16",
      games: 1,
      plannedGames: 3,
      gamesPerPod: 1,
      clockSec: 300,
      msPerGame: 30_000,
      timeouts: 0,
      shards: 2,
      maxShardMinutes: 90,
      // (90 + 30) shard minutes over the 2 games the shards recorded.
      shardMinutesPerGame: 60,
      skippedPods: 1,
      failures: [expect.objectContaining({ podId: `${NIGHT}-c0003` })],
    });
    expect(mergeNight({ plan, decks, shards: [s1] }).calibrationSummary).toBeNull();
  });

  it("keeps one result per pod game when two shards report it, with a warning", () => {
    const dup = mergeNight({ plan, decks, shards: [s1, s1] });
    expect(dup.results.pods).toHaveLength(1);
    expect(dup.summary.warnings.some((w) => w.includes("more than one shard"))).toBe(true);
  });

  it("handles a night with no games", () => {
    const empty = mergeNight({ plan, decks, shards: [] });
    expect(empty.latest.summary).toEqual({ games: 0, msPerGame: 0, timeouts: 0, unknownCards: [] });
    expect(empty.summary.seatBias).toBeNull();
    expect(empty.calibrationFile).toBeNull();
  });
});

describe("optimise results (T-094)", () => {
  // Baseline "a" and variant "e" (keys ka, ke) against b, c, d: two groups of one pod per arm, 2 games a pod.
  const optPlan: NightPlan = {
    ...plan,
    gamesPerPod: 2,
    calibration: [],
    warnings: [],
    optimise: {
      arms: [
        { id: "a", key: "ka", role: "baseline" },
        { id: "e", key: "ke", role: "variant" },
      ],
      groups: [
        [`${NIGHT}-r0001`, `${NIGHT}-r0002`],
        [`${NIGHT}-r0003`, `${NIGHT}-r0004`],
      ],
      gamesPerArm: 4,
    },
  };
  const g = (pod: number, n: number, seats: string[], winner: number | null): GameRecord =>
    game(`${NIGHT}-r000${pod}-g${n}`, seats, winner);
  const full = [
    g(1, 1, ["a", "b", "c", "d"], 0),
    g(1, 2, ["a", "b", "c", "d"], 1),
    g(2, 1, ["e", "b", "c", "d"], 0),
    g(2, 2, ["e", "b", "c", "d"], 0),
    g(3, 1, ["c", "a", "d", "b"], null), // a timeout: a game for "a" that nobody won
    g(3, 2, ["c", "a", "d", "b"], 1),
    g(4, 1, ["c", "e", "d", "b"], 1),
    g(4, 2, ["c", "e", "d", "b"], 0),
  ];

  it("counts every arm's games, wins, timeouts and per-opponent records as core ArmCounts", () => {
    const m = mergeNight({ plan: optPlan, decks, shards: [shard(full)] });
    const experiment = experimentId("ka", ["ke"]);
    expect(m.optimiseFile).toBe(`optimise-${NIGHT}-${experiment}.json.gz`);
    expect(m.optimise).toEqual({
      schema: 1,
      date: NIGHT,
      experiment,
      baseline: "ka",
      arms: [
        { key: "ka", id: "a", name: "Deck a", role: "baseline" },
        { key: "ke", id: "e", name: "Deck e", role: "variant" },
      ],
      gamesPerPod: 2,
      groups: { planned: 2, complete: 2 },
      counts: [
        {
          key: "ka",
          games: 4,
          wins: 2,
          nights: 1,
          opponents: { b: { games: 4, wins: 2 }, c: { games: 4, wins: 2 }, d: { games: 4, wins: 2 } },
        },
        {
          key: "ke",
          games: 4,
          wins: 3,
          nights: 1,
          opponents: { b: { games: 4, wins: 3 }, c: { games: 4, wins: 3 }, d: { games: 4, wins: 3 } },
        },
      ],
      timeouts: [1, 0],
      inTotals: true,
    });
    // The optimise pods are ordinary games of the night's results too.
    expect(m.results.pods).toHaveLength(8);
  });

  it("names an experiment by its baseline and variant set, in any order", () => {
    expect(experimentId("ka", ["k1", "k2"])).toBe(experimentId("ka", ["k2", "k1"]));
    expect(experimentId("ka", ["k1", "k2"])).not.toBe(experimentId("k1", ["ka", "k2"]));
    expect(experimentId("ka", ["k1"])).not.toBe(experimentId("ka", ["k2"]));
  });

  it("counts only groups every arm played in full, so the arms keep the same opponents and games", () => {
    // Pod r0004 lost its second game (crash or skipped): group 2 is dropped for both arms.
    const m = mergeNight({ plan: optPlan, decks, shards: [shard(full.slice(0, 7))] });
    expect(m.optimise?.groups).toEqual({ planned: 2, complete: 1 });
    expect(m.optimise?.counts.map((c) => [c.key, c.games, c.wins])).toEqual([
      ["ka", 2, 1],
      ["ke", 2, 2],
    ]);
    expect(m.optimise?.timeouts).toEqual([0, 0]);
    expect(m.summary.warnings.join(" ")).toMatch(/optimise: 1 of 2 opponent groups incomplete/);
    // No complete group: nothing to publish for the experiment.
    const none = mergeNight({ plan: optPlan, decks, shards: [shard(full.slice(0, 3))] });
    expect(none.optimise).toBeNull();
    expect(none.optimiseFile).toBeNull();
  });

  it("writes nothing for a night with no optimise request", () => {
    const m = mergeNight({ plan, decks, shards: [s0, s1] });
    expect(m.optimise).toBeNull();
    expect(m.optimiseFile).toBeNull();
  });

  const nightFile = (date: string, counts: ArmCounts[], timeouts?: number[]): OptimiseNightFile => {
    const baseline = counts[0]?.key ?? "";
    return {
      schema: 1,
      date,
      experiment: experimentId(
        baseline,
        counts.slice(1).map((c) => c.key),
      ),
      baseline,
      arms: counts.map((c, i) => ({
        key: c.key,
        id: c.key,
        name: c.key,
        role: i === 0 ? "baseline" : "variant",
      })),
      gamesPerPod: 2,
      groups: { planned: 1, complete: 1 },
      counts,
      timeouts: timeouts ?? counts.map(() => 0),
      inTotals: true,
    };
  };
  const arm = (
    key: string,
    games: number,
    wins: number,
    opp: Record<string, [number, number]>,
  ): ArmCounts => ({
    key,
    games,
    wins,
    nights: 1,
    opponents: Object.fromEntries(Object.entries(opp).map(([o, [n, w]]) => [o, { games: n, wins: w }])),
  });

  it("sums two nights for the same deck key, timeouts too; a changed list starts a new key", () => {
    const n1 = nightFile(
      "2026-12-04",
      [arm("ka", 8, 2, { x: [8, 2] }), arm("k1", 8, 3, { x: [8, 3] })],
      [1, 2],
    );
    const n2 = nightFile(
      "2026-12-05",
      [arm("ka", 8, 1, { x: [4, 1], y: [4, 0] }), arm("k2", 8, 4, { y: [8, 4] })],
      [3, 0],
    );
    const t1 = updateOptimiseTotals(null, n1, null);
    expect(t1.warnings).toEqual([]);
    expect(t1.inTotals).toBe(true);
    const t2 = updateOptimiseTotals(t1.totals, n2, null);
    expect(t2.totals).toEqual({
      schema: 1,
      updated: "2026-12-05",
      nights: [`2026-12-04/${n1.experiment}`, `2026-12-05/${n2.experiment}`],
      counts: accumulate([n1.counts, n2.counts]),
      timeouts: { k1: 2, k2: 0, ka: 4 },
    });
    const ka = t2.totals.counts.find((c) => c.key === "ka");
    expect(ka).toEqual({
      key: "ka",
      games: 16,
      wins: 3,
      nights: 2,
      opponents: { x: { games: 12, wins: 3 }, y: { games: 4, wins: 0 } },
    });
    expect(t2.totals.counts.map((c) => c.key)).toEqual(["k1", "k2", "ka"]);
  });

  it("keeps two different experiments run on one date: both count, each is its own run", () => {
    const a = nightFile("2026-12-05", [arm("ka", 8, 2, { x: [8, 2] }), arm("k1", 8, 3, { x: [8, 3] })]);
    const b = nightFile("2026-12-05", [arm("kb", 8, 1, { y: [8, 1] }), arm("k2", 8, 4, { y: [8, 4] })]);
    // Same baseline, other variants: a different experiment too.
    const c = nightFile("2026-12-05", [arm("ka", 8, 4, { z: [8, 4] }), arm("k3", 8, 5, { z: [8, 5] })]);
    const ta = updateOptimiseTotals(null, a, null).totals;
    const tb = updateOptimiseTotals(ta, b, null);
    const tc = updateOptimiseTotals(tb.totals, c, null);
    expect(tb.warnings).toEqual([]);
    expect(tc.warnings).toEqual([]);
    expect(tc.totals.nights).toEqual([a, b, c].map((n) => `2026-12-05/${n.experiment}`).sort());
    expect(tc.totals.counts).toEqual(accumulate([a.counts, b.counts, c.counts]));
    expect(new Set([a, b, c].map((n) => optimiseFileName(n.date, n.experiment))).size).toBe(3);
  });

  it("replaces an earlier run of the same experiment on its date instead of counting it twice", () => {
    const n1 = nightFile("2026-12-04", [arm("ka", 8, 2, { x: [8, 2] }), arm("k1", 8, 3, { x: [8, 3] })]);
    const other = nightFile("2026-12-05", [arm("kb", 8, 1, { y: [8, 1] }), arm("k2", 8, 4, { y: [8, 4] })]);
    const first = nightFile(
      "2026-12-05",
      [arm("ka", 8, 1, { y: [8, 1] }), arm("k1", 8, 4, { y: [8, 4] })],
      [2, 1],
    );
    const rerun = nightFile(
      "2026-12-05",
      [arm("ka", 16, 5, { z: [16, 5] }), arm("k1", 16, 6, { z: [16, 6] })],
      [1, 1],
    );
    const upTo = (...runs: OptimiseNightFile[]) =>
      runs.reduce<OptimiseTotalsFile | null>((t, n) => updateOptimiseTotals(t, n, null).totals, null);
    const after = updateOptimiseTotals(upTo(n1, other, first), rerun, first);
    expect(after.inTotals).toBe(true);
    expect(after.totals).toEqual(upTo(n1, other, rerun));
    expect(after.totals.timeouts).toEqual({ k1: 1, k2: 0, ka: 1, kb: 0 });
    expect(after.warnings.join(" ")).toMatch(
      new RegExp(`replaced the earlier run of 2026-12-05/${first.experiment}`),
    );
  });

  it("never counts a run twice: totals that hold it without a usable earlier file stay as they were", () => {
    const n = nightFile("2026-12-05", [arm("ka", 8, 1, {}), arm("k1", 8, 2, {})]);
    const t = updateOptimiseTotals(null, n, null).totals;
    const again = updateOptimiseTotals(t, n, null);
    expect(again.totals).toEqual(t);
    expect(again.inTotals).toBe(false);
    expect(again.warnings.join(" ")).toMatch(/already holds 2026-12-05\/.*inTotals: false/);
    // That run's file is marked inTotals: false, so a later re-run cannot subtract numbers the totals never held.
    const kept = { ...n, counts: [arm("ka", 4, 0, {}), arm("k1", 4, 4, {})], inTotals: false };
    const later = updateOptimiseTotals(t, n, kept);
    expect(later.totals).toEqual(t);
    expect(later.inTotals).toBe(false);
    expect(later.warnings.join(" ")).toMatch(/never in the totals/);
  });

  it("T-121b: sums each arm's placement score (1st 1, 2nd 0.5, 3rd 0.2, 4th 0) over games with placements", () => {
    const placedGames = full.map((r, i) => {
      const seat = r.seats.indexOf(r.podId.includes("r0001") || r.podId.includes("r0003") ? "a" : "e");
      // Arm seat places, game by game: a gets 1, 4, 2, 3; e gets 1, 1, 3, 2.
      const own = [1, 4, 1, 1, 2, 3, 3, 2][i] as number;
      const placements = [2, 3, 4, 4].map((p, s) => (s === seat ? own : p));
      return i === 0 ? r : { ...r, placements }; // game 1 has no log: no place, still a game and a win
    });
    const m = mergeNight({ plan: optPlan, decks, shards: [shard(placedGames)] });
    const [a, e] = m.optimise?.counts ?? [];
    expect(a).toMatchObject({ key: "ka", games: 4, wins: 2, placeGames: 3, placeSum: 0.7, placeSumSq: 0.29 });
    expect(e).toMatchObject({ key: "ke", games: 4, wins: 3, placeGames: 4, placeSum: 2.7 });
    expect(e?.placeSumSq).toBeCloseTo(2.29, 9);
    // A night without placements keeps the file as it was before T-121b.
    const plain = mergeNight({ plan: optPlan, decks, shards: [shard(full)] });
    expect(plain.optimise?.counts.every((c) => c.placeGames === undefined)).toBe(true);
  });

  it("T-121b: placement sums add across nights and a re-run replaces them; legacy files still merge", () => {
    const withPlaces = (c: ArmCounts, n: number, sum: number, sq: number): ArmCounts => ({
      ...c,
      placeGames: n,
      placeSum: sum,
      placeSumSq: sq,
    });
    const legacy = nightFile("2026-12-03", [arm("ka", 8, 2, { x: [8, 2] }), arm("k1", 8, 3, { x: [8, 3] })]);
    const n1 = nightFile("2026-12-04", [
      withPlaces(arm("ka", 8, 2, { x: [8, 2] }), 8, 3.2, 2.3),
      withPlaces(arm("k1", 8, 3, { x: [8, 3] }), 8, 4.1, 3.4),
    ]);
    const first = nightFile("2026-12-05", [
      withPlaces(arm("ka", 8, 1, { y: [8, 1] }), 8, 2.4, 1.54),
      withPlaces(arm("k1", 8, 4, { y: [8, 4] }), 8, 4.5, 4.13),
    ]);
    const rerun = nightFile("2026-12-05", [
      withPlaces(arm("ka", 4, 1, { y: [4, 1] }), 4, 1.7, 1.29),
      withPlaces(arm("k1", 4, 2, { y: [4, 2] }), 4, 2.2, 2.04),
    ]);
    const t0 = updateOptimiseTotals(null, legacy, null).totals;
    const t1 = updateOptimiseTotals(t0, n1, null).totals;
    const t2 = updateOptimiseTotals(t1, first, null).totals;
    expect(t2.counts.find((c) => c.key === "ka")).toMatchObject({
      games: 24,
      placeGames: 16,
      placeSum: 5.6,
      placeSumSq: 3.84,
    });
    const t3 = updateOptimiseTotals(t2, rerun, first);
    expect(t3.inTotals).toBe(true);
    expect(t3.totals).toEqual(updateOptimiseTotals(t1, rerun, null).totals);
    expect(parseOptimiseTotals(JSON.parse(JSON.stringify(t3.totals)))).toEqual(t3.totals);
    expect(parseOptimiseNight(JSON.parse(JSON.stringify(n1)))).toEqual(n1);
    // Placement fields must come together and fit the games.
    expect(() =>
      parseOptimiseTotals({
        ...t3.totals,
        counts: [{ key: "ka", games: 4, wins: 1, placeGames: 5, placeSum: 1, placeSumSq: 1 }],
      }),
    ).toThrow(/optimise-totals/);
    expect(() =>
      parseOptimiseTotals({ ...t3.totals, counts: [{ key: "ka", games: 4, wins: 1, placeGames: 4 }] }),
    ).toThrow(/optimise-totals/);
  });

  it("reads published files back and refuses malformed totals", () => {
    const n = nightFile("2026-12-05", [arm("ka", 8, 1, { x: [8, 1] }), arm("k1", 8, 2, {})]);
    const t = updateOptimiseTotals(null, n, null).totals;
    expect(parseOptimiseNight(JSON.parse(JSON.stringify(n)))).toEqual(n);
    const { inTotals: _, ...noFlag } = n;
    expect(parseOptimiseNight(JSON.parse(JSON.stringify(noFlag)))).toEqual(n);
    expect(parseOptimiseNight({ schema: 1 })).toBeNull();
    expect(parseOptimiseTotals(JSON.parse(JSON.stringify(t)))).toEqual(t);
    expect(() => parseOptimiseTotals({ schema: 1, nights: "x" })).toThrow(/optimise-totals/);
    expect(() => parseOptimiseTotals({ ...t, nights: ["2026-12-05"] })).toThrow(/optimise-totals/);
    expect(() =>
      parseOptimiseTotals({ ...t, counts: [{ key: "ka", games: 1, wins: 2, nights: 1 }] }),
    ).toThrow(/optimise-totals/);
  });
});

describe("pruneList", () => {
  const files = [
    "latest.json",
    "summary.json",
    "results-2026-12-05.json.gz",
    "results-2026-11-22.json.gz",
    "results-2026-11-21.json.gz",
    "calibration-2026-11-01.json.gz",
    "logs/2026-11-21-a0001.log.gz",
    "logs/2026-11-22-a0001.log.gz",
    "replays/2026-11-20-a0001-g1.json.gz",
  ];

  it("keeps today and the 13 nights before it; undated files always stay", () => {
    expect(pruneList(files, "2026-12-05", 14)).toEqual([
      "results-2026-11-21.json.gz",
      "calibration-2026-11-01.json.gz",
      "logs/2026-11-21-a0001.log.gz",
      "replays/2026-11-20-a0001-g1.json.gz",
    ]);
  });

  it("rejects a bad date", () => {
    expect(() => pruneList(files, "soon", 14)).toThrow();
  });

  it("never prunes the AI experiment's folder (T-110): the nightly merges forge/ with 14 days", () => {
    const ai = [
      "ai-experiment/results-2026-11-01.json.gz",
      "ai-experiment/report-2026-11-01.md",
      "ai-experiment/experiment-2026-11-01.json",
      "ai-experiment/forge-2.0.16/profiles/Default.ai",
    ];
    expect(pruneList([...files, ...ai], "2026-12-05", 14)).toEqual(pruneList(files, "2026-12-05", 14));
  });

  it("never prunes the optimise files (T-094): an experiment adds up across nights", () => {
    const old = ["optimise-2026-10-01-0123456789abcdef.json.gz", "optimise-totals.json.gz"];
    expect(pruneList([...files, ...old], "2026-12-05", 14)).toEqual(pruneList(files, "2026-12-05", 14));
  });
});
