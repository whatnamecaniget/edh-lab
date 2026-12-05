import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Gauntlet, PodPlan } from "@edh-lab/core";
import { DEFAULT_CLOCK_SEC } from "../forge.ts";
import {
  type CliIo,
  int,
  need,
  parseArgs,
  pathFrom,
  positive,
  readJson,
  runCli,
  str,
  UsageError,
} from "./args.ts";
import type { Layouts } from "./decks.ts";
import { CALIBRATION_CLOCK_SEC, CALIBRATION_GAMES_PER_POD, stripeShards } from "./plan.ts";
import type { ForgeCommand } from "./pod.ts";
import { type KeepLogs, runShard } from "./shard.ts";
import type { NightPlan } from "./types.ts";

export const HELP = `Usage: pnpm --filter @edh-lab/forge-runner run-shard --plan plan.json --decks decks.json --forge <dir> --out <dir> [options]

Plays the pods of a plan (or of one shard of it) with Forge and writes results.jsonl, unknown-cards.json,
shard.json, logs/<pod id>.log.gz (kept logs) and, with --replays, replays/<game id>.json.gz into --out.

Options:
  --plan <file>         plan.json from the plan CLI, or a bare PodPlan[] array
  --decks <file>        the Gauntlet the pods' deck ids refer to (decks.json)
  --forge <dir>         Forge install dir (scripts/forge/install.mjs)
  --out <dir>           output dir
  --shard <i>           play only shard i of the plan's shards (pods i, i + S, …); default: the whole plan
  --layouts <file>      oracle id -> layout (layouts.json), for Forge card names
  --concurrency <n>     Forge processes at a time, default 2
  --games-per-pod <n>   games per process (-n); default from the plan, else 1
  --clock <s>           Forge's per-game clock (-c); default from the plan, else ${DEFAULT_CLOCK_SEC}
  --timeout <s>         wall-clock limit per process, default games-per-pod x clock + 120
  --budget-min <m>      stop starting pods after m minutes (running pods finish); default no limit
  --keep-logs <mode>    all | sample | none, default sample
  --replays             write a replay of each game of the kept sample logs (never calibration logs) to replays/
  --xmx <size>          Java heap per process, default 3g (the retry of an out-of-memory pod gets 4g)
  --java <path>         java executable, default java

Exit code: 0 when the shard ran (failures are reported in shard.json), 1 when every pod it started failed, 2 for
bad arguments.`;

const OPTIONS = [
  "plan",
  "decks",
  "forge",
  "out",
  "shard",
  "layouts",
  "concurrency",
  "games-per-pod",
  "clock",
  "timeout",
  "budget-min",
  "keep-logs",
  "xmx",
  "java",
];

/** plan.json (a NightPlan) or a bare PodPlan[] → the fields run-shard needs. */
function readPlan(v: unknown): Pick<NightPlan, "pods"> & Partial<NightPlan> {
  if (Array.isArray(v)) return { pods: v as PodPlan[] };
  if (typeof v === "object" && v !== null && Array.isArray((v as NightPlan).pods)) return v as NightPlan;
  throw new Error("--plan is neither a plan.json nor a PodPlan[] array");
}

export function main(argv: readonly string[], io: CliIo, command?: ForgeCommand): Promise<number> {
  return runCli(io, HELP, async () => {
    if (argv.includes("--help") || argv.includes("-h")) {
      io.out(HELP);
      return 0;
    }
    const args = parseArgs(argv, OPTIONS, ["replays"]);
    // Every argument is checked before any file is read.
    const planPath = pathFrom(io, need(args, "plan"));
    const decksPath = pathFrom(io, need(args, "decks"));
    const forgeDir = pathFrom(io, need(args, "forge"));
    const outDir = pathFrom(io, need(args, "out"));
    const keepLogs = (str(args, "keep-logs") ?? "sample") as KeepLogs;
    if (!["all", "sample", "none"].includes(keepLogs))
      throw new UsageError("--keep-logs must be all, sample or none");
    const shardIndex = str(args, "shard") === undefined ? undefined : int(args, "shard", 0, 0);
    const concurrency = int(args, "concurrency", 2);
    const budget = str(args, "budget-min") === undefined ? undefined : positive(args, "budget-min", 1) * 60;
    for (const key of ["games-per-pod", "clock", "timeout"]) int(args, key, 1);

    const plan = readPlan(readJson(planPath));
    const decks = readJson(decksPath) as Gauntlet;
    if (decks?.kind !== "gauntlet" || !Array.isArray(decks.decks))
      throw new Error("--decks is not a gauntlet");
    let pods = plan.pods;
    if (shardIndex !== undefined) {
      const shards = plan.shards ?? 1;
      if (shardIndex >= shards) {
        throw new UsageError(`--shard ${shardIndex} is out of range: the plan has ${shards} shard(s)`);
      }
      pods = stripeShards(pods, shards)[shardIndex] ?? [];
    }
    const gamesPerPod = int(args, "games-per-pod", plan.gamesPerPod ?? 1);
    const clockSec = int(args, "clock", plan.clockSec ?? DEFAULT_CLOCK_SEC);
    const timeoutSec = int(args, "timeout", gamesPerPod * clockSec + 120);
    const layoutsPath = str(args, "layouts");
    const layouts = layoutsPath === undefined ? {} : (readJson(pathFrom(io, layoutsPath)) as Layouts);
    const java = str(args, "java");

    const result = await runShard({
      plan: pods,
      decks,
      forgeDir,
      outDir,
      concurrency,
      timeoutSec,
      keepLogs,
      ...(args.has("replays") ? { replays: true } : {}),
      gamesPerPod,
      clockSec,
      ...(plan.sample ? { sample: plan.sample } : {}),
      ...(plan.calibration && plan.calibration.length > 0
        ? {
            calibration: {
              pods: plan.calibration,
              gamesPerPod: plan.calibrationGamesPerPod ?? CALIBRATION_GAMES_PER_POD,
              clockSec: plan.calibrationClockSec ?? CALIBRATION_CLOCK_SEC,
            },
          }
        : {}),
      ...(budget !== undefined ? { budgetSec: budget } : {}),
      layouts,
      ...(str(args, "xmx") ? { xmx: str(args, "xmx") as string } : {}),
      ...(command ? { command } : java ? { command: { exe: java } } : {}),
      log: io.err,
    });
    const { results: _records, ...summary } = result;
    io.out(JSON.stringify({ ...summary, logs: summary.logs.length, replays: summary.replays.length }));
    return result.played > 0 && result.games === 0 && result.failures.length === result.played ? 1 : 0;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2), {
    cwd: process.env.INIT_CWD ?? process.cwd(),
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
  });
}
