import { describe, expect, it } from "vitest";
import { doNothingDecks } from "../../src/run/decks.ts";
import { mergeNight, pruneList, type ShardOutput } from "../../src/run/merge.ts";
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
