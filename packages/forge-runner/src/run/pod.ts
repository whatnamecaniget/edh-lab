/**
 * One pod = one Forge process: `java … sim -D <deck dir> -d <4 files> -n <games> -c <clock> -s <seed>`, started
 * with the Forge install dir as working directory (Forge loads `res/` relative to it), always with the full
 * game log (no `-q`: the log gives exact turn counts, the first player and the replay sample).
 */
import { spawn } from "node:child_process";
import type { PodPlan } from "@edh-lab/core";
import { simArgs } from "../forge.ts";
import { parseSimOutput } from "../parse/sim.ts";
import type { GameResult } from "../parse/types.ts";
import type { PodAi } from "./ai.ts";
import type { GameRecord } from "./types.ts";

/** Forge's `-s`: our plan seeds are unsigned 32-bit; keep them in Java's positive int range. */
export const forgeSeed = (seed: number): number => Math.abs(Math.trunc(seed)) % 2_147_483_647;

export interface ForgeCommand {
  /** Executable, default "java". Tests use node with a fake Forge script in `prefix`. */
  exe: string;
  /** Arguments before the JVM options (the fake Forge script path in tests). */
  prefix?: string[];
}

export interface RunPodOptions {
  pod: PodPlan;
  /** Deck file names (in `deckDir`) by seat. */
  files: string[];
  deckDir: string;
  forgeDir: string;
  jar: string;
  games: number;
  clockSec: number;
  /** Wall-clock limit for the whole process; it is killed after that. */
  timeoutSec: number;
  xmx?: string;
  /** `-a` / `-mc` for this process (T-110); none by default. */
  ai?: PodAi;
  command?: ForgeCommand;
}

export interface RawRun {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  /** Spawn error (java not found, …). */
  error?: string;
  ms: number;
}

export function runPod(o: RunPodOptions): Promise<RawRun> {
  const args = simArgs({
    jar: o.jar,
    deckDir: o.deckDir,
    decks: o.files,
    games: o.games,
    clockSec: o.clockSec,
    seed: forgeSeed(o.pod.seed),
    ...(o.xmx ? { xmx: o.xmx } : {}),
    ...(o.ai?.profiles ? { aiProfiles: o.ai.profiles } : {}),
    ...(o.ai?.mc ? { mc: o.ai.mc } : {}),
  });
  const cmd = o.command ?? { exe: "java" };
  const t0 = Date.now();
  return new Promise((done) => {
    const child = spawn(cmd.exe, [...(cmd.prefix ?? []), ...args], {
      cwd: o.forgeDir,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stderr.on("data", (b: Buffer) => err.push(b));
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, o.timeoutSec * 1000);
    let spawnError: string | undefined;
    child.on("error", (e) => {
      spawnError = e.message;
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      done({
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
        exitCode: code,
        timedOut,
        ...(spawnError !== undefined ? { error: spawnError } : {}),
        ms: Date.now() - t0,
      });
    });
  });
}

/** Java died because its heap was full (`java.lang.OutOfMemoryError: Java heap space`, on stderr or stdout). */
export const isOutOfMemory = (raw: Pick<RawRun, "stdout" | "stderr">): boolean =>
  /OutOfMemoryError/.test(raw.stderr) || /OutOfMemoryError/.test(raw.stdout);

export interface PodOutcome {
  /** One record per game: finished games, then (after a wall-clock kill) the unfinished ones as timeouts. */
  results: GameRecord[];
  /** The process failed (exit code, spawn error, or fewer finished games than asked without a kill). */
  crashed: boolean;
  message: string;
  unknownCards: string[];
  warnings: string[];
}

/** A game Forge finished: it printed its `Game Result` line, which carries the ms. */
const finished = (g: GameResult): boolean => g.ms !== undefined;

const record = (pod: PodPlan, n: number, g: Omit<GameRecord, "podId" | "seats">): GameRecord => ({
  podId: `${pod.id}-g${n}`,
  seats: pod.seats,
  ...g,
});

/**
 * Game records of one Forge run of `pod` (`games` games). Pure. Timeouts are never dropped: a game Forge's clock
 * stopped is a timeout (no winner), and when our wall-clock limit killed the process every game it had not
 * finished is recorded as a timeout too. `aiProfiles`: the `-a` profiles the process was started with (T-110), so the
 * header's ` [<profile>]` suffixes are read off and the winners match the seats.
 */
export function podOutcome(
  raw: RawRun,
  pod: PodPlan,
  games: number,
  aiProfiles?: readonly string[],
): PodOutcome {
  const parsed = parseSimOutput(`${raw.stdout}\n${raw.stderr}`, aiProfiles ? { aiProfiles } : {});
  const done = parsed.games.filter(finished).slice(0, games);
  const results = done.map((g, i) =>
    record(pod, i + 1, {
      winner: g.winner,
      turns: g.turns,
      endReason: g.endReason,
      ms: g.ms ?? 0,
      ...(g.firstSeat !== undefined ? { firstSeat: g.firstSeat } : {}),
      ...(g.placements !== undefined ? { placements: g.placements } : {}),
    }),
  );
  const base = { unknownCards: parsed.unknownCards, warnings: parsed.warnings };
  if (raw.timedOut) {
    const missing = games - results.length;
    const usedMs = results.reduce((s, r) => s + r.ms, 0);
    const share = missing > 0 ? Math.max(0, Math.round((raw.ms - usedMs) / missing)) : 0;
    for (let i = results.length; i < games; i++) {
      results.push(record(pod, i + 1, { winner: null, turns: 0, endReason: "timeout", ms: share }));
    }
    return { ...base, results, crashed: false, message: `killed by the wall-clock limit after ${raw.ms} ms` };
  }
  if (raw.error !== undefined)
    return { ...base, results, crashed: true, message: `spawn failed: ${raw.error}` };
  if (raw.exitCode !== 0) return { ...base, results, crashed: true, message: `exit code ${raw.exitCode}` };
  if (results.length < games) {
    return { ...base, results, crashed: true, message: `${results.length} of ${games} games finished` };
  }
  return { ...base, results, crashed: false, message: "ok" };
}
