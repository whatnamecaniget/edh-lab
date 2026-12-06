import { type ArmCounts, accumulate } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { doNothingDecks } from "../../src/run/decks.ts";
import {
  mergeNight,
  type OptimiseNightFile,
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
    g(3, 1, ["c", "a", "d", "b"], null),
    g(3, 2, ["c", "a", "d", "b"], 1),
    g(4, 1, ["c", "e", "d", "b"], 1),
    g(4, 2, ["c", "e", "d", "b"], 0),
  ];

  it("counts every arm's games, wins and per-opponent records as core ArmCounts", () => {
    const m = mergeNight({ plan: optPlan, decks, shards: [shard(full)] });
    expect(m.optimiseFile).toBe(`optimise-${NIGHT}.json.gz`);
    expect(m.optimise).toEqual({
      schema: 1,
      date: NIGHT,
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
    });
    // The optimise pods are ordinary games of the night's results too.
    expect(m.results.pods).toHaveLength(8);
  });

  it("counts only groups every arm played in full, so the arms keep the same opponents and games", () => {
    // Pod r0004 lost its second game (crash or skipped): group 2 is dropped for both arms.
    const m = mergeNight({ plan: optPlan, decks, shards: [shard(full.slice(0, 7))] });
    expect(m.optimise?.groups).toEqual({ planned: 2, complete: 1 });
    expect(m.optimise?.counts.map((c) => [c.key, c.games, c.wins])).toEqual([
      ["ka", 2, 1],
      ["ke", 2, 2],
    ]);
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

  const nightFile = (date: string, counts: ArmCounts[]): OptimiseNightFile => ({
    schema: 1,
    date,
    baseline: counts[0]?.key ?? "",
    arms: counts.map((c, i) => ({
      key: c.key,
      id: c.key,
      name: c.key,
      role: i === 0 ? "baseline" : "variant",
    })),
    gamesPerPod: 2,
    groups: { planned: 1, complete: 1 },
    counts,
  });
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

  it("sums two nights for the same deck key; a changed list starts a new key", () => {
    const n1 = nightFile("2026-12-04", [arm("ka", 8, 2, { x: [8, 2] }), arm("k1", 8, 3, { x: [8, 3] })]);
    const n2 = nightFile("2026-12-05", [
      arm("ka", 8, 1, { x: [4, 1], y: [4, 0] }),
      arm("k2", 8, 4, { y: [8, 4] }),
    ]);
    const t1 = updateOptimiseTotals(null, n1, null);
    expect(t1.warnings).toEqual([]);
    const t2 = updateOptimiseTotals(t1.totals, n2, null);
    expect(t2.totals).toEqual({
      schema: 1,
      updated: "2026-12-05",
      nights: ["2026-12-04", "2026-12-05"],
      counts: accumulate([n1.counts, n2.counts]),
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

  it("replaces an earlier run of the same night instead of counting it twice", () => {
    const n1 = nightFile("2026-12-04", [arm("ka", 8, 2, { x: [8, 2] }), arm("k1", 8, 3, { x: [8, 3] })]);
    const first = nightFile("2026-12-05", [arm("ka", 8, 1, { y: [8, 1] }), arm("k2", 8, 4, { y: [8, 4] })]);
    const rerun = nightFile("2026-12-05", [
      arm("ka", 16, 5, { z: [16, 5] }),
      arm("k1", 16, 6, { z: [16, 6] }),
    ]);
    const before = updateOptimiseTotals(updateOptimiseTotals(null, n1, null).totals, first, null).totals;
    const after = updateOptimiseTotals(before, rerun, first);
    expect(after.totals).toEqual(
      updateOptimiseTotals(updateOptimiseTotals(null, n1, null).totals, rerun, null).totals,
    );
    expect(after.totals.counts.find((c) => c.key === "k2")).toBeUndefined();
    expect(after.warnings.join(" ")).toMatch(/replaced the earlier run of 2026-12-05/);
  });

  it("never counts a night twice: totals that already hold it without the earlier file stay as they were", () => {
    const n = nightFile("2026-12-05", [arm("ka", 8, 1, {}), arm("k1", 8, 2, {})]);
    const t = updateOptimiseTotals(null, n, null).totals;
    const again = updateOptimiseTotals(t, n, null);
    expect(again.totals).toEqual(t);
    expect(again.warnings.join(" ")).toMatch(/already holds 2026-12-05/);
  });

  it("reads published files back and refuses malformed totals", () => {
    const n = nightFile("2026-12-05", [arm("ka", 8, 1, { x: [8, 1] }), arm("k1", 8, 2, {})]);
    const t = updateOptimiseTotals(null, n, null).totals;
    expect(parseOptimiseNight(JSON.parse(JSON.stringify(n)))).toEqual(n);
    expect(parseOptimiseNight({ schema: 1 })).toBeNull();
    expect(parseOptimiseTotals(JSON.parse(JSON.stringify(t)))).toEqual(t);
    expect(() => parseOptimiseTotals({ schema: 1, nights: "x" })).toThrow(/optimise-totals/);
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
});
