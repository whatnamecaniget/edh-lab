/**
 * How to start Forge's headless simulation mode. Pure: builds arguments, does not spawn anything.
 * Flags confirmed with `sim --help` of Forge 2.0.16 (see docs/forge-notes.md):
 * `sim -d <decks...> -D <dir> -n <games> -m <matches> -f <format> -s <seed> -a <ai profiles> -c <clock s> -mc <on|max|off> -q`.
 * Forge must be started with the install dir as working directory (it loads `res/` relative to it).
 */

export interface SimOptions {
  /** Jar path, absolute or relative to the Forge install dir (the working directory). */
  jar: string;
  /** Absolute directory holding the decks (`-D`). */
  deckDir: string;
  /** Deck file names inside `deckDir`, one per seat in seat order (`-d`). Commander pods use 3-4. */
  decks: string[];
  /** `-n`, default 1. */
  games?: number;
  /** `-c`: seconds before Forge stops the game as a draw. Default 300. */
  clockSec?: number;
  /** `-s`: RNG seed. */
  seed?: number;
  /** `-q`: print only the results, not the game log. */
  quiet?: boolean;
  /** Java heap, default DEFAULT_XMX ("3g"). */
  xmx?: string;
  /** `-a`: AI profile name per player, in seat order (one per deck; T-110). */
  aiProfiles?: readonly string[];
  /** `-mc`: Monte Carlo AI refinement for the process (T-110). */
  mc?: "on" | "max" | "off";
}

export const DEFAULT_CLOCK_SEC = 300;
/**
 * Default Java heap per Forge process. The first 2,000-game nightly lost a pod to `OutOfMemoryError: Java heap
 * space` at 2g (a Krenko deck, 2 attempts). The shard runs 2 processes on a 16 GB ubuntu-latest runner, so 3g
 * each leaves 10 GB for the OS and the runner agent.
 */
export const DEFAULT_XMX = "3g";
/** Heap of the retry of a pod that died with an out-of-memory error: 2 x 4g still fits a 16 GB runner. */
export const OOM_RETRY_XMX = "4g";

/**
 * `forge.profile.properties` for the install dir: keeps preferences, logs and caches inside it instead of the
 * user's profile (Forge reads this file from its working directory).
 */
export const PROFILE_PROPERTIES = "userDir=./user/\ncacheDir=./cache/\ncardPicsDir=./cache/pics/cards/\n";

const DESKTOP_JAR = /^forge-gui-desktop-[\w.-]+-jar-with-dependencies\.jar$/;

/** The desktop jar (the one with `sim` mode) among the install dir's file names. */
export function findForgeJar(files: readonly string[]): string | null {
  return files.find((f) => DESKTOP_JAR.test(f)) ?? null;
}

const positiveInt = (value: number, what: string): string => {
  if (!Number.isInteger(value) || value < 1) throw new Error(`${what} must be a positive integer: ${value}`);
  return String(value);
};

export function simArgs(opts: SimOptions): string[] {
  if (opts.decks.length < 2) throw new Error(`sim needs at least 2 decks, got ${opts.decks.length}`);
  const args = [
    `-Xmx${opts.xmx ?? DEFAULT_XMX}`,
    "-Djava.awt.headless=true",
    "-Dfile.encoding=UTF-8",
    "-Dsun.stdout.encoding=UTF-8",
    "-Dsun.stderr.encoding=UTF-8",
    "-Dio.netty.tryReflectionSetAccessible=true",
    "-jar",
    opts.jar,
    "sim",
    "-D",
    opts.deckDir,
    "-d",
    ...opts.decks,
    "-f",
    "Commander",
    "-n",
    positiveInt(opts.games ?? 1, "games"),
    "-c",
    positiveInt(opts.clockSec ?? DEFAULT_CLOCK_SEC, "clock"),
  ];
  if (opts.seed !== undefined) args.push("-s", String(Math.trunc(opts.seed)));
  if (opts.aiProfiles !== undefined) {
    if (opts.aiProfiles.length !== opts.decks.length) {
      throw new Error(
        `-a needs one AI profile per deck: ${opts.aiProfiles.length} for ${opts.decks.length} decks`,
      );
    }
    const bad = opts.aiProfiles.find((p) => p === "" || p.startsWith("-") || /\s/.test(p));
    if (bad !== undefined) throw new Error(`not an AI profile name: ${JSON.stringify(bad)}`);
    args.push("-a", ...opts.aiProfiles);
  }
  if (opts.mc !== undefined) args.push("-mc", opts.mc);
  if (opts.quiet) args.push("-q");
  return args;
}
