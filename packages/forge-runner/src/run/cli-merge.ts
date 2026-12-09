import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Gauntlet } from "@edh-lab/core";
import { type CliIo, int, need, parseArgs, pathFrom, readJson, runCli } from "./args.ts";
import { readPin } from "./jar.ts";
import {
  type MergeOutput,
  mergeNight,
  OPTIMISE_TOTALS_FILE,
  type OptimiseTotalsFile,
  parseOptimiseNight,
  parseOptimiseTotals,
  pruneList,
  type ShardOutput,
  updateOptimiseTotals,
} from "./merge.ts";
import { CALIBRATION_LOG_DIR } from "./shard.ts";
import type { GameRecord, NightPlan } from "./types.ts";

export const DEFAULT_KEEP_DAYS = 14;

/** `optimise-<date>-<experiment>.json.gz` -> `optimise-<date>-<experiment>.summary.json`. */
export const optimiseSummaryFileName = (optimiseFile: string): string =>
  optimiseFile.replace(/\.json\.gz$/, ".summary.json");

export const HELP = `Usage: pnpm --filter @edh-lab/forge-runner merge --shards <dir> --plan plan.json --decks decks.json --out <dir> [options]

Merges the shard outputs under --shards (every folder holding a shard.json or a results.jsonl) into the files
published under forge/ on the data branch, written into --out: results-<date>.json.gz, latest.json,
summary.json, logs/<pod id>.log.gz, replays/<game id>.json.gz and, when calibration pods were played,
calibration-<date>.json.gz, calibration-summary.json (their cost) and calibration-logs/<pod id>.log.gz.
When the plan holds an optimise request: optimise-<date>-<experiment>.json.gz and ${OPTIMISE_TOTALS_FILE}
(every run summed by deck key; the same experiment merged again on its date replaces its earlier counts).
An optimise run is an experiment, not a night (T-156): it writes only those two files, its own summary
optimise-<date>-<experiment>.summary.json (cost and warnings; never pruned) and calibration files, if any, and leaves results-<date>.json.gz, latest.json, summary.json, logs/ and replays/ as they were, so an
experiment dispatched on the night's date never replaces the round robin the Forge page and the guide read.
Then deletes dated files in --out older than --keep-days (never the optimise files). With fewer than --min-games regular games it writes
only the calibration files (latest.json, the last good results, stays); with no game at all it writes nothing
and exits 3.

Options:
  --keep-days <n>   days of dated files to keep in --out, default ${DEFAULT_KEEP_DAYS}
  --min-games <n>   fewest games worth publishing, default 1`;

const isShardDir = (dir: string): boolean =>
  existsSync(join(dir, "shard.json")) || existsSync(join(dir, "results.jsonl"));

/** Folders under `root` (itself included, two levels down) that hold a shard.json or a results.jsonl. */
export function findShardDirs(root: string): string[] {
  const out: string[] = [];
  const visit = (dir: string, depth: number): void => {
    if (isShardDir(dir)) out.push(dir);
    if (depth === 0) return;
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) visit(p, depth - 1);
    }
  };
  visit(root, 2);
  return out;
}

/**
 * One shard's output. A shard stopped before it finished (job timeout) has results.jsonl (written as pods
 * end) but no shard.json; its games still count and the summary says it did not finish.
 */
export function readShard(dir: string): ShardOutput {
  const file = join(dir, "results.jsonl");
  const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
  const results: GameRecord[] = [];
  const bad: string[] = [];
  lines.forEach((line, i) => {
    if (line.trim() === "") return;
    try {
      results.push(JSON.parse(line) as GameRecord);
    } catch {
      // A shard killed mid-write leaves a partial last line.
      bad.push(`${basename(dir)}: results.jsonl line ${i + 1} is not valid JSON (partial write?): skipped`);
    }
  });
  const summary = join(dir, "shard.json");
  if (existsSync(summary)) {
    const shard = JSON.parse(readFileSync(summary, "utf8")) as ShardOutput["shard"];
    return { shard: { ...shard, warnings: [...bad, ...(shard.warnings ?? [])] }, results };
  }
  return {
    shard: {
      pods: 0,
      played: 0,
      skipped: [],
      games: results.length,
      timeouts: results.filter((r) => r.endReason === "timeout").length,
      retries: 0,
      failures: [],
      unknownCards: {},
      logs: [],
      replays: [],
      ms: 0,
      warnings: [
        `${basename(dir)}: shard did not finish (no shard.json); its ${results.length} games are kept`,
        ...bad,
      ],
    },
    results,
  };
}

function listFiles(root: string): string[] {
  if (!existsSync(root)) return [];
  const out: string[] = [];
  const visit = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) visit(p);
      else out.push(relative(root, p).split("\\").join("/"));
    }
  };
  visit(root);
  return out;
}

/**
 * Deletes the files directly in `dir` whose name starts with `<night>-`: the leftovers of an earlier run on the
 * same date. Pod ids restart at a0001 each run, so a kept log or replay under a reused id would open a different
 * game than the one in the new results file. Other nights are left to the --keep-days rule. Returns the count.
 */
export function removeNightFiles(dir: string, night: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(night) || !existsSync(dir)) return 0;
  let n = 0;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (!name.startsWith(`${night}-`) || statSync(p).isDirectory()) continue;
    rmSync(p, { force: true });
    n++;
  }
  return n;
}

const readGzJson = (path: string): unknown => JSON.parse(gunzipSync(readFileSync(path)).toString("utf8"));

/**
 * The totals after this run (read before anything is written, so unreadable totals stop the merge with nothing
 * changed). The run's earlier night file (same date and experiment), if any, is what a re-run replaces in the
 * totals. Sets `merged.optimise.inTotals` and adds the totals' warnings to `merged.summary` (summary.json and
 * stderr).
 */
function optimiseTotals(out: string, merged: MergeOutput): OptimiseTotalsFile | null {
  if (!merged.optimise || !merged.optimiseFile) return null;
  const totalsPath = join(out, OPTIMISE_TOTALS_FILE);
  let prev: OptimiseTotalsFile | null = null;
  if (existsSync(totalsPath)) {
    let raw: unknown;
    try {
      raw = readGzJson(totalsPath);
    } catch {
      throw new Error(`${OPTIMISE_TOTALS_FILE} is not gzip JSON: fix or remove it on data`);
    }
    prev = parseOptimiseTotals(raw);
  }
  const earlierPath = join(out, merged.optimiseFile);
  let earlier = null;
  if (existsSync(earlierPath)) {
    try {
      earlier = parseOptimiseNight(readGzJson(earlierPath));
    } catch {
      earlier = null;
    }
  }
  const { totals, inTotals, warnings } = updateOptimiseTotals(prev, merged.optimise, earlier);
  merged.optimise.inTotals = inTotals;
  merged.summary.warnings.push(...warnings);
  return totals;
}

export function main(argv: readonly string[], io: CliIo): Promise<number> {
  return runCli(io, HELP, () => {
    if (argv.includes("--help") || argv.includes("-h")) {
      io.out(HELP);
      return 0;
    }
    const args = parseArgs(argv, ["shards", "plan", "decks", "out", "keep-days", "min-games"], []);
    const planPath = pathFrom(io, need(args, "plan"));
    const decksPath = pathFrom(io, need(args, "decks"));
    const out = pathFrom(io, need(args, "out"));
    const shardsRoot = pathFrom(io, need(args, "shards"));
    const keepDays = int(args, "keep-days", DEFAULT_KEEP_DAYS);
    const minGames = int(args, "min-games", 1, 0);
    const plan = readJson(planPath) as NightPlan;
    const decks = readJson(decksPath) as Gauntlet;
    const dirs = existsSync(shardsRoot) ? findShardDirs(shardsRoot) : [];
    const shards = dirs.map(readShard);
    const merged = mergeNight({ plan, decks, shards, forgeVersion: readPin().version });
    const regular = merged.summary.games >= minGames;
    const calibration = merged.calibration.length > 0;
    if (!regular && !calibration) {
      io.err(`only ${merged.summary.games} games from ${dirs.length} shard(s): nothing written`);
      return 3;
    }

    // An optimise run is an experiment: it owns its optimise files only, never the night's published files.
    const experiment = plan.optimise !== undefined;
    const night = regular && !experiment;
    const totals = regular ? optimiseTotals(out, merged) : null;
    mkdirSync(out, { recursive: true });
    if (night) {
      writeFileSync(join(out, merged.resultsFile), gzipSync(JSON.stringify(merged.results)));
      writeFileSync(join(out, "latest.json"), `${JSON.stringify(merged.latest, null, 1)}\n`);
      writeFileSync(join(out, "summary.json"), `${JSON.stringify(merged.summary, null, 1)}\n`);
    }
    if (regular) {
      // The night file replaces its own earlier copy (a re-run of the same experiment that date), whose counts the
      // totals already swapped; with inTotals: false when the totals could not take it.
      if (totals && merged.optimise && merged.optimiseFile) {
        writeFileSync(join(out, merged.optimiseFile), gzipSync(JSON.stringify(merged.optimise)));
        writeFileSync(join(out, OPTIMISE_TOTALS_FILE), gzipSync(JSON.stringify(totals)));
      }
    }
    if (experiment && regular) {
      // The run's cost and warnings (the totals' too) go into a file of its own, so they are on `data` and not only
      // in the Actions log. Its name starts with optimise- (never pruned) and does not end in .json.gz (not a night file).
      if (merged.optimiseFile) {
        const summaryFile = optimiseSummaryFileName(merged.optimiseFile);
        writeFileSync(join(out, summaryFile), `${JSON.stringify(merged.summary, null, 1)}\n`);
      }
      io.err(
        `optimise run: ${merged.resultsFile}, latest.json, summary.json, logs/ and replays/ left as they were (only the optimise files and their summary are written)`,
      );
    } else if (!regular) {
      io.err(`only ${merged.summary.games} regular games: publishing calibration only (latest.json kept)`);
    }
    if (merged.calibrationFile) {
      writeFileSync(join(out, merged.calibrationFile), gzipSync(JSON.stringify(merged.calibration)));
    }
    if (merged.calibrationSummary) {
      const text = `${JSON.stringify(merged.calibrationSummary, null, 1)}\n`;
      writeFileSync(join(out, "calibration-summary.json"), text);
    }
    // Every kept log (also those of a shard that did not finish): <shard>/logs/calibration/* go to
    // calibration-logs/ (T-075's results directory), the rest to logs/ (T-080's replay sample).
    // Same-night leftovers go first. A regular run owns logs/ and replays/ (pod ids <night>-aNNNN), a run with
    // calibration pods owns calibration-logs/ (<night>-cNNNN); neither touches the other's directories.
    if (night) {
      removeNightFiles(join(out, "logs"), plan.night);
      removeNightFiles(join(out, "replays"), plan.night);
    }
    if (calibration) removeNightFiles(join(out, "calibration-logs"), plan.night);
    let logs = 0;
    for (const dir of dirs) {
      for (const rel of listFiles(join(dir, "logs"))) {
        const isCal = rel.startsWith(`${CALIBRATION_LOG_DIR}/`);
        if (!isCal && !night) continue;
        const to = isCal
          ? join(out, "calibration-logs", rel.slice(CALIBRATION_LOG_DIR.length + 1))
          : join(out, "logs", rel);
        mkdirSync(dirname(to), { recursive: true });
        copyFileSync(join(dir, "logs", rel), to);
        logs++;
      }
    }
    // Replays of the regular games (a sample, so no calibration ones): replays/<game id>.json.gz. The game id
    // starts with the night's date, so the 14-day rule below prunes them like the other dated files.
    let replays = 0;
    if (night) {
      for (const dir of dirs) {
        for (const rel of listFiles(join(dir, "replays"))) {
          const to = join(out, "replays", rel);
          mkdirSync(dirname(to), { recursive: true });
          copyFileSync(join(dir, "replays", rel), to);
          replays++;
        }
      }
    }
    const stale = pruneList(listFiles(out), plan.night, keepDays);
    for (const rel of stale) rmSync(join(out, rel), { force: true });
    for (const w of merged.summary.warnings) io.err(`warning: ${w}`);
    const s = merged.summary;
    io.out(
      JSON.stringify({
        date: s.date,
        shards: dirs.length,
        games: s.games,
        plannedGames: s.plannedGames,
        msPerGame: s.msPerGame,
        timeouts: s.timeouts,
        unknownCards: s.unknownCards.length,
        failures: s.failures.length,
        skippedPods: s.skippedPods,
        calibrationGames: s.calibrationGames,
        logs,
        replays,
        pruned: stale.length,
        optimise:
          totals && merged.optimise
            ? {
                arms: merged.optimise.arms.length,
                gamesPerArm: merged.optimise.counts[0]?.games ?? 0,
                groups: merged.optimise.groups,
                inTotals: merged.optimise.inTotals,
              }
            : null,
      }),
    );
    return 0;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2), {
    cwd: process.env.INIT_CWD ?? process.cwd(),
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
  });
}
