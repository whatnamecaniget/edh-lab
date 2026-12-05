/**
 * Plays one shard of the nightly plan: writes one `.dck` per deck, runs `concurrency` Forge processes at a time
 * (one per pod, each with a wall-clock limit), retries a crashed pod once (only the retry's results count, so a
 * pod never yields two results), and stops starting pods when the time budget is used up.
 *
 * Output in `outDir`:
 * - `results.jsonl`: one `GameRecord` (core `PodResult` + `ms`) per game, in plan order;
 * - `unknown-cards.json`: card name → deck ids, for names Forge did not recognise;
 * - `shard.json`: the `ShardResult` summary without the records (played, skipped, timeouts, failures, logs);
 * - `logs/<pod id>.log.gz`: gzip of Forge's stdout (header + full game log of each game of the pod) for the
 *   kept pods;
 * - `replays/<pod id>-g<n>.json.gz` (option `replays`): the replay of each game of a kept sample log (T-080).
 * - `logs/calibration/<pod id>.log.gz`: every calibration pod's stdout (T-075 reads this folder on its own;
 *   only the final attempt of a retried pod is kept, so no game is counted twice).
 * - `decks/d001.dck` …: the decks as played.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { Gauntlet, PodPlan } from "@edh-lab/core";
import { DEFAULT_CLOCK_SEC } from "../forge.ts";
import { convertLogToReplayFile } from "../replay/file.ts";
import { type DeckFile, deckFiles, type Layouts } from "./decks.ts";
import { forgeJarIn } from "./jar.ts";
import { DEFAULT_SAMPLE_PODS, pickSample } from "./plan.ts";
import { type ForgeCommand, type PodOutcome, podOutcome, type RawRun, runPod } from "./pod.ts";
import { type GameRecord, MAX_WARNINGS, type PodFailure, type ShardResult } from "./types.ts";

export type KeepLogs = "all" | "sample" | "none";

export interface RunShardOptions {
  plan: PodPlan[];
  decks: Gauntlet;
  forgeDir: string;
  outDir: string;
  /** Forge processes at a time (each keeps about 2 cores busy). */
  concurrency: number;
  /** Wall-clock limit per pod process, seconds. */
  timeoutSec: number;
  /** "sample": the `sample` pods, calibration pods, and every pod with a timeout or a crash. */
  keepLogs: KeepLogs;
  /**
   * Write a replay (T-080) of every game of each kept sample log (not calibration logs) to
   * `replays/<game id>.json.gz`, the game id being the record's `podId` (`<pod id>-g<n>`) that the matchups
   * evidence links to. A conversion failure is a warning in shard.json, never a shard failure.
   */
  replays?: boolean;
  /** Games per pod (`-n`), default 1. */
  gamesPerPod?: number;
  /** Forge's per-game clock (`-c`), default 300 s. */
  clockSec?: number;
  /** Pod ids kept under "sample" (default: 24 pods spread over `plan`). */
  sample?: readonly string[];
  /**
   * Calibration pods (T-075): played with their own games per pod (5 since T-084: independent shuffles from the
   * pod's `-s` seed) and clock (60 s), the wall-clock limit `gamesPerPod x clockSec + 120`, and their logs always kept (unless keepLogs is "none")
   * under `logs/calibration/`.
   */
  calibration?: { pods: readonly string[]; gamesPerPod: number; clockSec: number };
  /** Stop starting pods once this many seconds have passed (running pods finish). Default: no limit. */
  budgetSec?: number;
  /** Oracle id → layout for Forge card names (see decks.ts). */
  layouts?: Layouts;
  /** Jar file name in `forgeDir` (default: the pinned jar, else the first desktop jar). */
  jar?: string;
  xmx?: string;
  command?: ForgeCommand;
  now?: () => number;
  log?: (msg: string) => void;
}

const STDERR_TAIL_LINES = 20;
const tail = (text: string): string => text.split(/\r?\n/).slice(-STDERR_TAIL_LINES).join("\n").trim();

/** Where the kept log of a pod goes (relative to the shard's outDir). T-080 reads these. */
export const podLogPath = (podId: string): string => `logs/${podId}.log.gz`;
/** Where the replay of a game goes (relative to the shard's outDir); `gameId` is the record's `podId`. */
export const replayPath = (gameId: string): string => `replays/${gameId}.json.gz`;
/** Folder (inside the shard's `logs/`) of the calibration pods' logs. */
export const CALIBRATION_LOG_DIR = "calibration";
/** Where a calibration pod's log goes (relative to the shard's outDir). T-075 reads these. */
export const calibrationLogPath = (podId: string): string => `logs/${CALIBRATION_LOG_DIR}/${podId}.log.gz`;

function seatFiles(pod: PodPlan, byId: ReadonlyMap<string, DeckFile>): DeckFile[] {
  return pod.seats.map((id) => {
    const f = byId.get(id);
    if (!f) throw new Error(`pod ${pod.id}: deck ${id} is not in the decks file`);
    return f;
  });
}

export async function runShard(opts: RunShardOptions): Promise<ShardResult> {
  const now = opts.now ?? Date.now;
  const log = opts.log ?? (() => {});
  const t0 = now();
  const games = opts.gamesPerPod ?? 1;
  if (!Number.isInteger(opts.concurrency) || opts.concurrency < 1) {
    throw new Error(`concurrency must be a whole number >= 1: ${opts.concurrency}`);
  }
  if (!(opts.timeoutSec > 0)) throw new Error(`timeoutSec must be > 0: ${opts.timeoutSec}`);

  const deckDir = join(opts.outDir, "decks");
  mkdirSync(deckDir, { recursive: true });
  mkdirSync(join(opts.outDir, "logs", CALIBRATION_LOG_DIR), { recursive: true });
  const files = deckFiles(opts.decks, opts.layouts);
  for (const f of files) writeFileSync(join(deckDir, f.file), f.text);
  const byId = new Map(files.map((f) => [f.id, f]));
  const seats = new Map(opts.plan.map((p) => [p.id, seatFiles(p, byId)]));

  const jar = opts.jar ?? forgeJarIn(opts.forgeDir);
  if (!jar) throw new Error(`no Forge desktop jar in ${opts.forgeDir} (run scripts/forge/install.mjs)`);

  const sample = new Set(opts.sample ?? pickSample(opts.plan, DEFAULT_SAMPLE_PODS));
  const cal = opts.calibration;
  const calPods = new Set(cal?.pods ?? []);
  /** Games, clock and wall-clock limit of a pod's Forge run. */
  const runOf = (pod: PodPlan): { games: number; clockSec: number; timeoutSec: number } =>
    cal && calPods.has(pod.id)
      ? { games: cal.gamesPerPod, clockSec: cal.clockSec, timeoutSec: cal.gamesPerPod * cal.clockSec + 120 }
      : { games, clockSec: opts.clockSec ?? DEFAULT_CLOCK_SEC, timeoutSec: opts.timeoutSec };
  const resultsPath = join(opts.outDir, "results.jsonl");
  writeFileSync(resultsPath, "");

  const byPod = new Map<string, GameRecord[]>();
  const failures: PodFailure[] = [];
  const unknown = new Map<string, Set<string>>();
  const logs: string[] = [];
  const replays: string[] = [];
  const warnings = new Map<string, string[]>();
  const started = new Set<string>();
  let retries = 0;

  const attempt = async (pod: PodPlan): Promise<{ raw: RawRun; out: PodOutcome }> => {
    const run = runOf(pod);
    const raw = await runPod({
      pod,
      files: (seats.get(pod.id) as DeckFile[]).map((f) => f.file),
      deckDir,
      forgeDir: opts.forgeDir,
      jar,
      ...run,
      ...(opts.xmx ? { xmx: opts.xmx } : {}),
      ...(opts.command ? { command: opts.command } : {}),
    });
    return { raw, out: podOutcome(raw, pod, run.games) };
  };

  const writeReplays = async (
    pod: PodPlan,
    records: readonly GameRecord[],
    logGzPath: string,
  ): Promise<void> => {
    const podDecks = seats.get(pod.id) as DeckFile[];
    const meta = { seats: podDecks.map((d) => d.title), commanders: podDecks.map((d) => d.commanders) };
    for (const r of records) {
      const n = Number(/-g(\d+)$/.exec(r.podId)?.[1]);
      if (!Number.isInteger(n) || n < 1) continue;
      const rel = replayPath(r.podId);
      try {
        await convertLogToReplayFile({
          logGzPath,
          outPath: join(opts.outDir, rel),
          meta: { ...meta, gameId: r.podId },
          game: n,
        });
        replays.push(rel);
      } catch (e) {
        const msg = `${r.podId}: replay not written (${e instanceof Error ? e.message : String(e)})`;
        warnings.set(pod.id, [...(warnings.get(pod.id) ?? []), msg]);
        log(msg);
      }
    }
  };

  const play = async (pod: PodPlan): Promise<void> => {
    let tries = 1;
    let run = await attempt(pod);
    if (run.out.crashed) {
      retries++;
      tries++;
      log(`${pod.id}: ${run.out.message}; retrying once`);
      run = await attempt(pod);
    }
    const { raw, out } = run;
    if (out.crashed) {
      log(`${pod.id}: failed twice (${out.message})`);
      failures.push({
        podId: pod.id,
        attempts: tries,
        exitCode: raw.exitCode,
        message: out.message,
        stderrTail: tail(raw.stderr),
      });
    }
    byPod.set(pod.id, out.results);
    if (out.warnings.length > 0)
      warnings.set(
        pod.id,
        out.warnings.map((w) => `${pod.id}: ${w}`),
      );
    if (out.results.length > 0) {
      appendFileSync(resultsPath, `${out.results.map((r) => JSON.stringify(r)).join("\n")}\n`);
    }
    const podDecks = seats.get(pod.id) as DeckFile[];
    for (const name of out.unknownCards) {
      const owners = podDecks.filter((d) => d.cardNames.includes(name)).map((d) => d.id);
      const set = unknown.get(name) ?? new Set<string>();
      for (const id of owners.length > 0 ? owners : pod.seats) set.add(id);
      unknown.set(name, set);
    }
    const timedOut = out.results.some((r) => r.endReason === "timeout");
    const isCal = calPods.has(pod.id);
    const keep =
      opts.keepLogs === "all" ||
      (opts.keepLogs === "sample" && (isCal || sample.has(pod.id) || timedOut || out.crashed));
    if (keep && raw.stdout.length > 0) {
      const rel = isCal ? calibrationLogPath(pod.id) : podLogPath(pod.id);
      writeFileSync(join(opts.outDir, rel), gzipSync(raw.stdout));
      logs.push(rel);
      if (opts.replays && !isCal) await writeReplays(pod, out.results, join(opts.outDir, rel));
    }
  };

  const budgetMs = opts.budgetSec === undefined ? Number.POSITIVE_INFINITY : opts.budgetSec * 1000;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < opts.plan.length) {
      if (now() - t0 >= budgetMs) return;
      const pod = opts.plan[next++] as PodPlan;
      started.add(pod.id);
      await play(pod);
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency, opts.plan.length) }, worker));

  const results = opts.plan.flatMap((p) => byPod.get(p.id) ?? []);
  writeFileSync(resultsPath, results.map((r) => `${JSON.stringify(r)}\n`).join(""));
  const unknownCards = Object.fromEntries(
    [...unknown.keys()].sort().map((name) => [name, [...(unknown.get(name) as Set<string>)].sort()]),
  );
  writeFileSync(join(opts.outDir, "unknown-cards.json"), `${JSON.stringify(unknownCards, null, 1)}\n`);
  const order = new Map(opts.plan.map((p, i) => [p.id, i]));
  logs.sort((a, b) => a.localeCompare(b));
  replays.sort((a, b) => a.localeCompare(b));
  failures.sort((a, b) => (order.get(a.podId) ?? 0) - (order.get(b.podId) ?? 0));
  const shard: ShardResult = {
    pods: opts.plan.length,
    played: started.size,
    skipped: opts.plan.filter((p) => !started.has(p.id)).map((p) => p.id),
    games: results.length,
    timeouts: results.filter((r) => r.endReason === "timeout").length,
    retries,
    failures,
    unknownCards,
    logs,
    replays,
    warnings: opts.plan.flatMap((p) => warnings.get(p.id) ?? []).slice(0, MAX_WARNINGS),
    ms: now() - t0,
    results,
  };
  const { results: _omit, ...summary } = shard;
  writeFileSync(join(opts.outDir, "shard.json"), `${JSON.stringify(summary, null, 1)}\n`);
  log(
    `shard: ${shard.played}/${shard.pods} pods, ${shard.games} games, ${shard.timeouts} timeouts, ` +
      `${shard.failures.length} failures, ${shard.skipped.length} skipped`,
  );
  return shard;
}
