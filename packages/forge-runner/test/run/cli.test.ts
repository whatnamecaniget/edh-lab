import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { deckKey } from "@edh-lab/core";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { type CliIo, int, parseArgs, UsageError } from "../../src/run/args.ts";
import { main as mergeMain } from "../../src/run/cli-merge.ts";
import { main as planMain } from "../../src/run/cli-plan.ts";
import { main as shardMain } from "../../src/run/cli-shard.ts";
import { DO_NOTHING_IDS, doNothingDecks } from "../../src/run/decks.ts";
import { experimentId } from "../../src/run/merge.ts";
import type { NightPlan } from "../../src/run/types.ts";
import { cleanTmp, deck, FAKE, fakeForgeDir, gauntlet, PINNED_JAR, scenario, tmp } from "./helpers.ts";

const io = (cwd: string): CliIo & { stdout: string[]; stderr: string[] } => {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return { cwd, stdout, stderr, out: (s) => stdout.push(s), err: (s) => stderr.push(s) };
};

afterEach(() => {
  delete process.env.FAKE_FORGE;
});
afterAll(cleanTmp);

describe("argument helpers", () => {
  it("reads options and flags, ignores a lone --, rejects unknown arguments and missing values", () => {
    const a = parseArgs(["--", "--games", "12", "--calibrate"], ["games"], ["calibrate"]);
    expect(a.get("games")).toBe("12");
    expect(a.get("calibrate")).toBe(true);
    expect(() => parseArgs(["--nope"], ["games"], [])).toThrow(UsageError);
    expect(() => parseArgs(["--games"], ["games"], [])).toThrow(/needs a value/);
    expect(() => parseArgs(["--games", "--x"], ["games"], [])).toThrow(/needs a value/);
  });

  it("validates whole numbers: rejects abc, 1.5, empty and values below the minimum", () => {
    const n = (v: string, min = 1) => int(parseArgs(["--n", v], ["n"], []), "n", 7, min);
    expect(n("12")).toBe(12);
    expect(int(parseArgs([], ["n"], []), "n", 7)).toBe(7);
    expect(() => n("abc")).toThrow(/whole number/);
    expect(() => n("1.5")).toThrow(/whole number/);
    expect(() => n(" ")).toThrow(/whole number/);
    expect(() => n("0")).toThrow(/>= 1/);
    expect(n("0", 0)).toBe(0);
  });
});

// These tests start many node processes (the fake Forge, run-game.mjs): under a parallel `pnpm test` that takes
// far longer than vitest's 5 s. A timed-out test also leaves its processes running inside the temp dir, and
// `cleanTmp` then fails with EBUSY on Windows.
const SPAWNS = { timeout: 60_000 };

describe("plan → run-shard → merge (CLIs, fake Forge)", SPAWNS, () => {
  it("plans a night, plays each shard and publishes the merged files", async () => {
    const root = tmp();
    const archetypes = gauntlet(Array.from({ length: 6 }, (_, i) => deck(`arch-${i + 1}`)));
    writeFileSync(join(root, "archetypes.json"), JSON.stringify(archetypes));
    const req = { schema: 1, games: 4, opponents: "archetypes", gauntlet: gauntlet([deck("mine")]) };
    writeFileSync(join(root, "request.json"), JSON.stringify(req));
    writeFileSync(
      join(root, "cards.json.gz"),
      gzipSync(
        JSON.stringify([
          { oid: "forest", layout: "normal" },
          { oid: "cmd-mine", layout: "transform" },
        ]),
      ),
    );

    const p = io(root);
    const code = await planMain(
      [
        "--",
        "--archetypes",
        "archetypes.json",
        "--request",
        "request.json",
        "--cards",
        "cards.json.gz",
        "--out",
        "plan",
        "--night",
        "2026-12-05",
        "--games",
        "16",
        "--games-per-pod",
        "1",
        "--max-shards",
        "2",
        "--min-per-game",
        "10",
        "--budget-min",
        "100",
        "--concurrency",
        "1",
        "--sample",
        "2",
      ],
      p,
    );
    expect(p.stderr).toEqual([]);
    expect(code).toBe(0);
    const plan = JSON.parse(readFileSync(join(root, "plan", "plan.json"), "utf8")) as NightPlan;
    expect(plan.night).toBe("2026-12-05");
    expect(plan.shards).toBe(2);
    expect(plan.pods[0]?.id).toBe("2026-12-05-r0001");
    expect(plan.games).toBeLessThanOrEqual(16);
    expect(JSON.parse(readFileSync(join(root, "plan", "matrix.json"), "utf8"))).toEqual([0, 1]);
    expect(JSON.parse(readFileSync(join(root, "plan", "layouts.json"), "utf8"))).toEqual({
      "cmd-mine": "transform",
    });
    expect(JSON.parse(p.stdout[0] as string)).toMatchObject({ night: "2026-12-05", shards: 2, request: 1 });

    const forge = fakeForgeDir(root);
    scenario(root, { stdout: "verbose.stdout.txt" });
    for (const shard of ["0", "1"]) {
      const s = io(root);
      const args = [
        "--plan",
        "plan/plan.json",
        "--decks",
        "plan/decks.json",
        "--layouts",
        "plan/layouts.json",
      ];
      const rc = await shardMain(
        [
          ...args,
          "--forge",
          forge,
          "--out",
          `shards/forge-shard-${shard}`,
          "--shard",
          shard,
          "--concurrency",
          "2",
          "--replays",
        ],
        s,
        FAKE,
      );
      expect(rc).toBe(0);
      expect(JSON.parse(s.stdout[0] as string).failures).toEqual([]);
      // --replays is accepted; the sampled pods' games are converted (or warned about), never a failure.
      expect(JSON.parse(s.stdout[0] as string).replays).toEqual(expect.any(Number));
    }
    // The replay files are named <sampled pod id>-g<n>: the ids, not only the count (gamesPerPod is 1).
    const replayIds = ["0", "1"]
      .flatMap((shard) => {
        const dir = join(root, "shards", `forge-shard-${shard}`, "replays");
        return existsSync(dir) ? readdirSync(dir) : [];
      })
      .sort();
    expect(replayIds).toEqual(plan.sample.map((id) => `${id}-g1.json.gz`).sort());
    const shard0 = readFileSync(join(root, "shards", "forge-shard-0", "results.jsonl"), "utf8")
      .trim()
      .split("\n");
    const shard1 = readFileSync(join(root, "shards", "forge-shard-1", "results.jsonl"), "utf8")
      .trim()
      .split("\n");
    expect(shard0.length + shard1.length).toBe(plan.pods.length);

    // An old published night that should be pruned, and one that stays.
    const out = join(root, "publish", "forge");
    mkdirSync(join(out, "logs"), { recursive: true });
    writeFileSync(join(out, "results-2026-11-01.json.gz"), "old");
    writeFileSync(join(out, "logs", "2026-11-01-a0001.log.gz"), "old");
    writeFileSync(join(out, "results-2026-12-01.json.gz"), "recent");
    const m = io(root);
    expect(
      await mergeMain(
        [
          "--shards",
          "shards",
          "--plan",
          "plan/plan.json",
          "--decks",
          "plan/decks.json",
          "--out",
          "publish/forge",
        ],
        m,
      ),
    ).toBe(0);
    const latest = JSON.parse(readFileSync(join(out, "latest.json"), "utf8"));
    expect(latest.resultsFile).toBe("results-2026-12-05.json.gz");
    expect(latest.summary.games).toBe(plan.pods.length);
    const results = JSON.parse(gunzipSync(readFileSync(join(out, latest.resultsFile))).toString("utf8"));
    expect(results.pods).toHaveLength(plan.pods.length);
    expect(results.stats.length).toBeGreaterThan(0);
    const summary = JSON.parse(readFileSync(join(out, "summary.json"), "utf8"));
    expect(summary.forgeVersion).toBe("2.0.16");
    expect(readdirSync(join(out, "logs")).sort()).toEqual(plan.sample.map((id) => `${id}.log.gz`).sort());
    expect(existsSync(join(out, "results-2026-11-01.json.gz"))).toBe(false);
    expect(existsSync(join(out, "logs", "2026-11-01-a0001.log.gz"))).toBe(false);
    expect(existsSync(join(out, "results-2026-12-01.json.gz"))).toBe(true);
    expect(JSON.parse(m.stdout[0] as string)).toMatchObject({ shards: 2, pruned: 2 });
  });

  it("merge keeps the games and logs of a shard that did not finish, and refuses to publish an empty night", async () => {
    const root = tmp();
    const plan: NightPlan = {
      schema: 1,
      night: "2026-12-05",
      gamesPerPod: 1,
      clockSec: 240,
      shards: 1,
      games: 2,
      pods: [],
      sample: [],
      calibration: [],
      calibrationGamesPerPod: 1,
      calibrationClockSec: 300,
      warnings: [],
    };
    writeFileSync(join(root, "plan.json"), JSON.stringify(plan));
    writeFileSync(
      join(root, "decks.json"),
      JSON.stringify(gauntlet(["a", "b", "c", "d"].map((id) => deck(id)))),
    );
    const args = ["--plan", "plan.json", "--decks", "decks.json", "--shards", "shards", "--out", "forge"];

    const empty = io(root);
    expect(await mergeMain(args, empty)).toBe(3);
    expect(empty.stderr[0]).toMatch(/only 0 games/);
    expect(existsSync(join(root, "forge", "latest.json"))).toBe(false);

    const dir = join(root, "shards", "forge-shard-0");
    mkdirSync(join(dir, "logs"), { recursive: true });
    const game = {
      podId: "2026-12-05-a0001-g1",
      seats: ["a", "b", "c", "d"],
      winner: 1,
      turns: 30,
      endReason: "life",
      ms: 9,
    };
    writeFileSync(join(dir, "results.jsonl"), `${JSON.stringify(game)}\n`);
    writeFileSync(join(dir, "logs", "2026-12-05-a0001.log.gz"), gzipSync("log"));
    mkdirSync(join(dir, "replays"), { recursive: true });
    writeFileSync(join(dir, "replays", "2026-12-05-a0001-g1.json.gz"), gzipSync("{}"));
    mkdirSync(join(root, "forge", "replays"), { recursive: true });
    writeFileSync(join(root, "forge", "replays", "2026-11-01-a0001-g1.json.gz"), "old");
    const m = io(root);
    expect(await mergeMain(args, m)).toBe(0);
    const summary = JSON.parse(readFileSync(join(root, "forge", "summary.json"), "utf8"));
    expect(summary.games).toBe(1);
    expect(summary.warnings[0]).toMatch(/forge-shard-0: shard did not finish/);
    expect(existsSync(join(root, "forge", "logs", "2026-12-05-a0001.log.gz"))).toBe(true);
    // Replays are published as forge/replays/<game id>.json.gz (what copy-data.sh and the viewer read); a
    // replay older than the 14-day window goes with the other dated files.
    expect(readdirSync(join(root, "forge", "replays"))).toEqual(["2026-12-05-a0001-g1.json.gz"]);
    expect(JSON.parse(m.stdout[0] as string)).toMatchObject({ replays: 1 });
  });

  it("merge publishes a calibration-only night without touching latest.json, logs under calibration-logs/, and skips a partial JSONL line", async () => {
    const root = tmp();
    const night = "2026-12-05";
    const plan: NightPlan = {
      schema: 1,
      night,
      gamesPerPod: 2,
      clockSec: 240,
      shards: 1,
      games: 1,
      pods: [],
      sample: [],
      calibration: [`${night}-c0001`],
      calibrationGamesPerPod: 1,
      calibrationClockSec: 300,
      warnings: [],
    };
    writeFileSync(join(root, "plan.json"), JSON.stringify(plan));
    writeFileSync(join(root, "decks.json"), JSON.stringify(gauntlet([deck("x"), ...doNothingDecks()])));
    mkdirSync(join(root, "forge"), { recursive: true });
    writeFileSync(join(root, "forge", "latest.json"), "previous night");
    const dir = join(root, "shards", "forge-shard-0");
    mkdirSync(join(dir, "logs", "calibration"), { recursive: true });
    const game = {
      podId: `${night}-c0001-g1`,
      seats: ["x", ...DO_NOTHING_IDS],
      winner: 0,
      turns: 30,
      endReason: "life",
      ms: 9,
    };
    writeFileSync(join(dir, "results.jsonl"), `${JSON.stringify(game)}\n{"podId":"2026-12-05-c00`);
    writeFileSync(join(dir, "logs", "calibration", `${night}-c0001.log.gz`), gzipSync("log"));
    const m = io(root);
    const args = ["--plan", "plan.json", "--decks", "decks.json", "--shards", "shards", "--out", "forge"];
    expect(await mergeMain(args, m)).toBe(0);
    expect(m.stderr.join("\n")).toMatch(/line 2 is not valid JSON/);
    expect(m.stderr.join("\n")).toMatch(/publishing calibration only/);
    expect(readFileSync(join(root, "forge", "latest.json"), "utf8")).toBe("previous night");
    expect(existsSync(join(root, "forge", `results-${night}.json.gz`))).toBe(false);
    const cal = JSON.parse(
      gunzipSync(readFileSync(join(root, "forge", `calibration-${night}.json.gz`))).toString(),
    );
    expect(cal).toHaveLength(1);
    expect(existsSync(join(root, "forge", "calibration-logs", `${night}-c0001.log.gz`))).toBe(true);
    expect(existsSync(join(root, "forge", "logs", "calibration"))).toBe(false);
  });

  it("merge removes same-night leftovers of logs and replays, keeps other nights, and a calibration run leaves a nightly run's files alone", async () => {
    const root = tmp();
    const night = "2026-12-05";
    const plan: NightPlan = {
      schema: 1,
      night,
      gamesPerPod: 1,
      clockSec: 240,
      shards: 1,
      games: 1,
      pods: [],
      sample: [],
      calibration: [],
      calibrationGamesPerPod: 1,
      calibrationClockSec: 300,
      warnings: [],
    };
    writeFileSync(join(root, "plan.json"), JSON.stringify(plan));
    writeFileSync(
      join(root, "decks.json"),
      JSON.stringify(gauntlet(["a", "b", "c", "d"].map((id) => deck(id)))),
    );
    const out = join(root, "forge");
    for (const d of ["logs", "replays", "calibration-logs"]) mkdirSync(join(out, d), { recursive: true });
    const put = (rel: string): void => writeFileSync(join(out, rel), "old");
    put(`logs/${night}-a0001.log.gz`);
    put(`logs/${night}-a0999.log.gz`);
    put("logs/2026-12-04-a0001.log.gz");
    put(`replays/${night}-a0999-g1.json.gz`);
    put("replays/2026-12-04-a0001-g1.json.gz");
    put(`calibration-logs/${night}-c0001.log.gz`);
    const dir = join(root, "shards", "forge-shard-0");
    mkdirSync(join(dir, "logs"), { recursive: true });
    mkdirSync(join(dir, "replays"), { recursive: true });
    const game = {
      podId: `${night}-a0001-g1`,
      seats: ["a", "b", "c", "d"],
      winner: 1,
      turns: 30,
      endReason: "life",
      ms: 9,
    };
    writeFileSync(join(dir, "results.jsonl"), `${JSON.stringify(game)}\n`);
    writeFileSync(join(dir, "logs", `${night}-a0001.log.gz`), gzipSync("new"));
    writeFileSync(join(dir, "replays", `${night}-a0001-g1.json.gz`), gzipSync("{}"));
    const args = ["--plan", "plan.json", "--decks", "decks.json", "--shards", "shards", "--out", "forge"];
    expect(await mergeMain(args, io(root))).toBe(0);
    expect(readdirSync(join(out, "logs")).sort()).toEqual(
      ["2026-12-04-a0001.log.gz", `${night}-a0001.log.gz`].sort(),
    );
    expect(gunzipSync(readFileSync(join(out, "logs", `${night}-a0001.log.gz`))).toString()).toBe("new");
    expect(readdirSync(join(out, "replays")).sort()).toEqual(
      ["2026-12-04-a0001-g1.json.gz", `${night}-a0001-g1.json.gz`].sort(),
    );
    expect(existsSync(join(out, "calibration-logs", `${night}-c0001.log.gz`))).toBe(true);

    // A calibration-only run the same day replaces the night's calibration-logs, never logs/ or replays/.
    const calRoot = tmp();
    const calPlan: NightPlan = { ...plan, calibration: [`${night}-c0001`] };
    writeFileSync(join(calRoot, "plan.json"), JSON.stringify(calPlan));
    writeFileSync(join(calRoot, "decks.json"), JSON.stringify(gauntlet([deck("x"), ...doNothingDecks()])));
    const calOut = join(calRoot, "forge");
    mkdirSync(join(calOut, "logs"), { recursive: true });
    mkdirSync(join(calOut, "calibration-logs"), { recursive: true });
    writeFileSync(join(calOut, "logs", `${night}-a0001.log.gz`), "nightly");
    writeFileSync(join(calOut, "calibration-logs", `${night}-c0099.log.gz`), "stale");
    const cdir = join(calRoot, "shards", "forge-shard-0");
    mkdirSync(join(cdir, "logs", "calibration"), { recursive: true });
    const cgame = {
      podId: `${night}-c0001-g1`,
      seats: ["x", ...DO_NOTHING_IDS],
      winner: 0,
      turns: 30,
      endReason: "life",
      ms: 9,
    };
    writeFileSync(join(cdir, "results.jsonl"), `${JSON.stringify(cgame)}\n`);
    writeFileSync(join(cdir, "logs", "calibration", `${night}-c0001.log.gz`), gzipSync("cal"));
    expect(await mergeMain(args, io(calRoot))).toBe(0);
    expect(readdirSync(join(calOut, "logs"))).toEqual([`${night}-a0001.log.gz`]);
    expect(readdirSync(join(calOut, "calibration-logs"))).toEqual([`${night}-c0001.log.gz`]);
  });

  it("plan fails loudly (exit 1, nothing written) without archetypes.json and without a request", async () => {
    const root = tmp();
    writeFileSync(join(root, "request.json"), "");
    const none = io(root);
    expect(
      await planMain(["--request", "request.json", "--out", "plan", "--night", "2026-12-05"], none),
    ).toBe(1);
    expect(none.stderr.join("\n")).toMatch(/no archetypes\.json and no request/);
    expect(none.stderr.join("\n")).toMatch(/data-weekly/);
    expect(existsSync(join(root, "plan", "matrix.json"))).toBe(false);
  });

  it("plan fails loudly when the plan would have no pods (too few archetype decks, no request)", async () => {
    const root = tmp();
    writeFileSync(join(root, "a.json"), JSON.stringify(gauntlet([deck("a1"), deck("a2")])));
    const few = io(root);
    expect(await planMain(["--archetypes", "a.json", "--out", "plan", "--night", "2026-12-05"], few)).toBe(1);
    expect(few.stderr.join("\n")).toMatch(/no pods to play/);
    expect(few.stderr.join("\n")).toMatch(/only 2 archetype decks/);
    expect(existsSync(join(root, "plan", "plan.json"))).toBe(false);
  });

  it("plan --calibration-only plans calibration pods with the calibration defaults", async () => {
    const root = tmp();
    const arch = gauntlet(Array.from({ length: 30 }, (_, i) => deck(`arch-${i + 1}`)));
    writeFileSync(join(root, "a.json"), JSON.stringify(arch));
    const p = io(root);
    const code = await planMain(
      ["--calibration-only", "--archetypes", "a.json", "--out", "plan", "--night", "2026-12-05"],
      p,
    );
    expect(p.stderr).toEqual([]);
    expect(code).toBe(0);
    const plan = JSON.parse(readFileSync(join(root, "plan", "plan.json"), "utf8")) as NightPlan;
    // 120 games a deck in pods of 5; one shard of 2 x 100 min at 0.3 min a game finishes 666.
    expect(plan.pods).toHaveLength(30 * 24);
    expect(plan.calibration).toHaveLength(30 * 24);
    expect(plan).toMatchObject({ gamesPerPod: 5, clockSec: 60, calibrationGamesPerPod: 5, shards: 6 });
    expect(JSON.parse(readFileSync(join(root, "plan", "matrix.json"), "utf8"))).toEqual([0, 1, 2, 3, 4, 5]);
    const decks = JSON.parse(readFileSync(join(root, "plan", "decks.json"), "utf8"));
    expect(decks.decks.filter((d: { id: string }) => d.id.startsWith("calibration-idle-"))).toHaveLength(3);
    expect(JSON.parse(p.stdout[0] as string)).toMatchObject({
      mode: "calibration",
      pods: 720,
      games: 3600,
      shards: 6,
      shardCapacity: 666,
    });
  });

  it("plan --calibration-only needs archetypes.json and takes no request or --calibrate", async () => {
    const root = tmp();
    const missing = io(root);
    expect(await planMain(["--calibration-only", "--out", "plan"], missing)).toBe(1);
    expect(missing.stderr.join("\n")).toMatch(/needs archetypes\.json.*data-weekly/s);
    writeFileSync(join(root, "r.json"), "");
    expect(await planMain(["--calibration-only", "--out", "p", "--request", "r.json"], io(root))).toBe(2);
    expect(await planMain(["--calibration-only", "--out", "p", "--calibrate"], io(root))).toBe(2);
  });

  it("calibration run: plan --calibration-only → run-shard → merge publishes calibration files and their summary", async () => {
    const root = tmp();
    writeFileSync(join(root, "a.json"), JSON.stringify(gauntlet([deck("arch-1"), deck("arch-2")])));
    expect(
      await planMain(
        [
          "--calibration-only",
          "--archetypes",
          "a.json",
          "--out",
          "plan",
          "--night",
          "2026-12-05",
          "--games-per-deck",
          "2",
          "--games-per-pod",
          "2",
        ],
        io(root),
      ),
    ).toBe(0);
    const forge = fakeForgeDir(root);
    const state = scenario(root, { stdout: "verbose-two-clock.stdout.txt" });
    const s = io(root);
    const shardArgs = ["--plan", "plan/plan.json", "--decks", "plan/decks.json", "--forge", forge];
    expect(await shardMain([...shardArgs, "--out", "shards/forge-shard-0", "--shard", "0"], s, FAKE)).toBe(0);
    const calls = readFileSync(join(state, "calls.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.games === "2" && c.clock === "60" && c.quiet === false)).toBe(true);

    const m = io(root);
    const args = ["--plan", "plan/plan.json", "--decks", "plan/decks.json", "--shards", "shards"];
    expect(await mergeMain([...args, "--out", "forge"], m)).toBe(0);
    const out = join(root, "forge");
    expect(existsSync(join(out, "latest.json"))).toBe(false);
    const cal = JSON.parse(gunzipSync(readFileSync(join(out, "calibration-2026-12-05.json.gz"))).toString());
    expect(cal).toHaveLength(4);
    expect(readdirSync(join(out, "calibration-logs")).sort()).toEqual([
      "2026-12-05-c0001.log.gz",
      "2026-12-05-c0002.log.gz",
    ]);
    const summary = JSON.parse(readFileSync(join(out, "calibration-summary.json"), "utf8"));
    expect(summary).toMatchObject({ games: 4, plannedGames: 4, gamesPerPod: 2, clockSec: 60, shards: 1 });
    expect(JSON.parse(m.stdout[0] as string)).toMatchObject({ calibrationGames: 4 });
  });

  it("optimise request: plan → run-shard → merge publishes optimise-<night>-<experiment> and totals; a rerun replaces, never doubles", async () => {
    const root = tmp();
    const night = "2026-12-05";
    writeFileSync(
      join(root, "archetypes.json"),
      JSON.stringify(gauntlet(Array.from({ length: 6 }, (_, i) => deck(`arch-${i + 1}`)))),
    );
    const base = deck("base");
    const v1 = deck("v1", [{ name: "Sol Ring" }]);
    // The app sends each deck's key (here only the baseline's; the runner fills in a missing one).
    const req = {
      schema: 1,
      games: 8,
      opponents: "archetypes",
      purpose: "optimise",
      gauntlet: { ...gauntlet([]), decks: [{ ...base, key: deckKey(base) }, v1] },
    };
    writeFileSync(join(root, "request.json"), JSON.stringify(req));
    const planArgs = ["--archetypes", "archetypes.json", "--request", "request.json", "--out", "plan"];
    const sizing = ["--night", night, "--games", "16", "--games-per-pod", "1", "--max-shards", "2"];
    const capacity = ["--min-per-game", "10", "--budget-min", "100", "--concurrency", "1"];
    const p = io(root);
    expect(await planMain([...planArgs, ...sizing, ...capacity], p)).toBe(0);
    const plan = JSON.parse(readFileSync(join(root, "plan", "plan.json"), "utf8")) as NightPlan;
    // 8 games / (1 game a pod x 4 seats x 2 arms) = one opponent triple in 4 seat rotations.
    expect(plan.optimise?.groups).toHaveLength(4);
    expect(plan.optimise?.arms.map((a) => [a.id, a.key, a.role])).toEqual([
      ["base", deckKey(base), "baseline"],
      ["v1", deckKey(v1), "variant"],
    ]);

    const forge = fakeForgeDir(root);
    scenario(root, { stdout: "verbose.stdout.txt" });
    for (let i = 0; i < plan.shards; i++) {
      const shardArgs = ["--plan", "plan/plan.json", "--decks", "plan/decks.json", "--forge", forge];
      const out = ["--out", `shards/forge-shard-${i}`, "--shard", String(i)];
      expect(await shardMain([...shardArgs, ...out], io(root), FAKE)).toBe(0);
    }

    const out = join(root, "publish", "forge");
    mkdirSync(out, { recursive: true });
    const oldFile = "optimise-2026-11-01-0123456789abcdef.json.gz";
    writeFileSync(join(out, oldFile), "old");
    const oldSummary = "optimise-2026-11-01-0123456789abcdef.summary.json";
    writeFileSync(join(out, oldSummary), "old summary");
    // The night's round robin is already published on the same date: an experiment run must leave all of it alone.
    mkdirSync(join(out, "logs"), { recursive: true });
    mkdirSync(join(out, "replays"), { recursive: true });
    const nightsFiles: Record<string, string> = {
      [`results-${night}.json.gz`]: "night results",
      "latest.json": "night latest",
      "summary.json": "night summary",
      [`logs/${night}-a0001.log.gz`]: "night log",
      [`replays/${night}-a0001-g1.json.gz`]: "night replay",
    };
    for (const [f, text] of Object.entries(nightsFiles)) writeFileSync(join(out, f), text);
    const mergeArgs = ["--shards", "shards", "--plan", "plan/plan.json", "--decks", "plan/decks.json"];
    const m = io(root);
    expect(await mergeMain([...mergeArgs, "--out", "publish/forge"], m)).toBe(0);
    // T-156: both the night's results file and latest.json (and summary, logs, replays) survive the experiment.
    for (const [f, text] of Object.entries(nightsFiles))
      expect(readFileSync(join(out, f), "utf8")).toBe(text);
    expect(m.stderr.join("\n")).toMatch(/optimise run: .*left as they were/);
    expect(JSON.parse(m.stdout[0] as string)).toMatchObject({
      games: expect.any(Number),
      logs: 0,
      replays: 0,
    });
    const gz = (f: string) => JSON.parse(gunzipSync(readFileSync(join(out, f))).toString("utf8"));
    const experiment = experimentId(deckKey(base), [deckKey(v1)]);
    const fileName = `optimise-${night}-${experiment}.json.gz`;
    const nightFile = gz(fileName);
    expect(nightFile).toMatchObject({
      schema: 1,
      date: night,
      experiment,
      baseline: deckKey(base),
      groups: { planned: 4 },
      inTotals: true,
    });
    expect(nightFile.timeouts).toHaveLength(2);
    expect(nightFile.counts.map((c: { key: string; games: number }) => [c.key, c.games])).toEqual([
      [deckKey(base), 4],
      [deckKey(v1), 4],
    ]);
    const totals = gz("optimise-totals.json.gz");
    expect(totals).toMatchObject({ schema: 1, updated: night, nights: [`${night}/${experiment}`] });
    expect(totals.counts).toHaveLength(2);
    // The run's own summary (cost, warnings) is on data too; it is not a night file (.json.gz) and never pruned.
    const summaryName = `optimise-${night}-${experiment}.summary.json`;
    const runSummary = JSON.parse(readFileSync(join(out, summaryName), "utf8"));
    expect(runSummary).toMatchObject({ date: night, games: expect.any(Number), warnings: [] });
    expect(runSummary.games).toBeGreaterThan(0);
    expect(Object.keys(totals.timeouts).sort()).toEqual([deckKey(base), deckKey(v1)].sort());
    // Optimise files are never pruned (an old one stays; other dated files go after 14 days).
    expect(readFileSync(join(out, oldFile), "utf8")).toBe("old");
    expect(readFileSync(join(out, oldSummary), "utf8")).toBe("old summary");
    expect(JSON.parse(m.stdout[0] as string)).toMatchObject({
      optimise: { arms: 2, gamesPerArm: 4, inTotals: true },
    });

    // The publish job run again on the same shards (a re-run): same night file, totals not doubled, and the
    // replacement is reported in the run's summary file as well as on stderr.
    const again = io(root);
    expect(await mergeMain([...mergeArgs, "--out", "publish/forge"], again)).toBe(0);
    expect(gz("optimise-totals.json.gz")).toEqual(totals);
    expect(gz(fileName)).toEqual(nightFile);
    expect(again.stderr.join("\n")).toMatch(/replaced the earlier run of 2026-12-05\//);
    // The warnings are in the run's own summary file as well (summary.json stays the night's).
    expect(JSON.parse(readFileSync(join(out, summaryName), "utf8")).warnings).toEqual([
      expect.stringMatching(/replaced the earlier run of 2026-12-05\//),
    ]);
    for (const [f, text] of Object.entries(nightsFiles))
      expect(readFileSync(join(out, f), "utf8")).toBe(text);

    // The night file lost (the totals hold the run but nothing to subtract): totals kept, the new night file says
    // inTotals: false, and a later re-run does not subtract its numbers either.
    rmSync(join(out, fileName));
    const lost = io(root);
    expect(await mergeMain([...mergeArgs, "--out", "publish/forge"], lost)).toBe(0);
    expect(gz("optimise-totals.json.gz")).toEqual(totals);
    expect(gz(fileName)).toMatchObject({ inTotals: false });
    expect(lost.stderr.join("\n")).toMatch(/already holds .*totals kept as they were/);
    const lostAgain = io(root);
    expect(await mergeMain([...mergeArgs, "--out", "publish/forge"], lostAgain)).toBe(0);
    expect(gz("optimise-totals.json.gz")).toEqual(totals);
    expect(gz(fileName)).toMatchObject({ inTotals: false });
    expect(lostAgain.stderr.join("\n")).toMatch(/never in the totals/);

    // A run without an optimise request leaves both files alone.
    const plain: NightPlan = { ...plan };
    delete plain.optimise;
    writeFileSync(join(root, "plan", "plain.json"), JSON.stringify(plain));
    const plainArgs = ["--shards", "shards", "--plan", "plan/plain.json", "--decks", "plan/decks.json"];
    const before = readFileSync(join(out, "optimise-totals.json.gz"));
    const pm = io(root);
    expect(await mergeMain([...plainArgs, "--out", "publish/forge"], pm)).toBe(0);
    expect(readFileSync(join(out, "optimise-totals.json.gz"))).toEqual(before);
    expect(JSON.parse(pm.stdout[0] as string)).toMatchObject({ optimise: null });

    // Malformed totals are never overwritten: the merge fails before writing anything.
    writeFileSync(join(out, "optimise-totals.json.gz"), gzipSync('{"schema":1,"nights":"x"}'));
    writeFileSync(join(out, "latest.json"), "kept");
    const bad = io(root);
    expect(await mergeMain([...mergeArgs, "--out", "publish/forge"], bad)).toBe(1);
    expect(bad.stderr.join("\n")).toMatch(/optimise-totals/);
    expect(readFileSync(join(out, "latest.json"), "utf8")).toBe("kept");
  });

  it("reports bad input with exit code 2 (usage) or 1 (bad data)", async () => {
    const root = tmp();
    const bad = io(root);
    expect(await planMain(["--out", "x", "--games", "abc"], bad)).toBe(2);
    expect(bad.stderr[0]).toMatch(/--games must be a whole number/);
    writeFileSync(join(root, "request.json"), "{not json");
    const r = io(root);
    expect(await planMain(["--out", "x", "--request", "request.json"], r)).toBe(1);
    expect(r.stderr[0]).toMatch(/request: not valid JSON/);
    const files = ["--plan", "missing.json", "--decks", "d.json", "--forge", "f", "--out", "o"];
    expect(await shardMain(["--plan", "p.json"], io(root))).toBe(2);
    expect(await shardMain([...files, "--keep-logs", "some"], io(root))).toBe(2);
    expect(await shardMain([...files, "--timeout", "abc"], io(root))).toBe(2);
    const missing = io(root);
    expect(await shardMain(files, missing)).toBe(1);
    expect(missing.stderr[0]).toMatch(/missing\.json/);
  });
});

describe("scripts/forge/run-game.mjs", SPAWNS, () => {
  const script = join(import.meta.dirname, "..", "..", "..", "..", "scripts", "forge", "run-game.mjs");
  const run = (args: string[], env: Record<string, string> = {}) =>
    spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: { ...process.env, ...env } });

  it("rejects non-numeric --seed, --timeout, --games and --clock with exit code 2", () => {
    const decks = ["--decks", "a.dck", "b.dck", "--out", "x.txt"];
    for (const [flag, value] of [
      ["--seed", "abc"],
      ["--timeout", "abc"],
      ["--games", "0"],
      ["--clock", "1.5"],
    ] as const) {
      const r = run([...decks, flag, value]);
      expect(r.status).toBe(2);
      expect(r.stderr).toContain(flag);
    }
  });

  it("removes its temp deck dir when java cannot be started, and uses the pinned jar", () => {
    const root = tmp();
    const forge = fakeForgeDir(root);
    writeFileSync(join(forge, "forge-gui-desktop-1.0.0-jar-with-dependencies.jar"), "");
    const temp = join(root, "temp");
    mkdirSync(temp);
    const a = join(root, "a.dck");
    writeFileSync(a, "[metadata]\nName=A\n");
    const r = run(
      [
        "--decks",
        a,
        a,
        "--out",
        join(root, "out", "g.txt"),
        "--forge",
        forge,
        "--java",
        join(root, "no-java"),
      ],
      { TMPDIR: temp, TEMP: temp, TMP: temp },
    );
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout).command).toContain(PINNED_JAR);
    expect(readdirSync(temp)).toEqual([]);
  });
});
