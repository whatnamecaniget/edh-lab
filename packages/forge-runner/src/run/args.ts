/** Small argv helpers shared by the run CLIs (plan, run-shard, merge). */
import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { gunzipSync } from "node:zlib";

export interface CliIo {
  /** Directory relative paths are resolved from (pnpm's INIT_CWD: where the user ran pnpm). */
  cwd: string;
  out: (s: string) => void;
  err: (s: string) => void;
}

export class UsageError extends Error {}

export type Args = Map<string, string | true>;

/**
 * `--key value` pairs and bare `--flag`s (listed in `flags`). A lone `--` (pnpm passes it through) is
 * ignored. Throws `UsageError` on an unknown option or a missing value.
 */
export function parseArgs(
  argv: readonly string[],
  options: readonly string[],
  flags: readonly string[],
): Args {
  const out: Args = new Map();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (a === "--") continue;
    const key = a.replace(/^--/, "");
    if (flags.includes(key) && a.startsWith("--")) out.set(key, true);
    else if (options.includes(key) && a.startsWith("--")) {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new UsageError(`${a} needs a value`);
      out.set(key, v);
    } else throw new UsageError(`unknown argument: ${a}`);
  }
  return out;
}

export const str = (args: Args, key: string): string | undefined => {
  const v = args.get(key);
  return typeof v === "string" ? v : undefined;
};

export const need = (args: Args, key: string): string => {
  const v = str(args, key);
  if (v === undefined) throw new UsageError(`--${key} is required`);
  return v;
};

/** A whole number >= `min`, or `fallback` when absent. Rejects `abc`, `1.5`, `''`. */
export function int(args: Args, key: string, fallback: number, min = 1): number {
  const v = str(args, key);
  if (v === undefined) return fallback;
  if (!/^-?\d+$/.test(v.trim())) throw new UsageError(`--${key} must be a whole number, got "${v}"`);
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min) throw new UsageError(`--${key} must be >= ${min}, got ${v}`);
  return n;
}

/** A finite number > 0, or `fallback` when absent. */
export function positive(args: Args, key: string, fallback: number): number {
  const v = str(args, key);
  if (v === undefined) return fallback;
  const n = Number(v);
  if (v.trim() === "" || !Number.isFinite(n) || n <= 0)
    throw new UsageError(`--${key} must be > 0, got "${v}"`);
  return n;
}

export const pathFrom = (io: CliIo, p: string): string => (isAbsolute(p) ? p : resolve(io.cwd, p));

/** JSON from a file, gunzipped when it ends in `.gz`. */
export function readJson(path: string): unknown {
  const buf = readFileSync(path);
  return JSON.parse((path.endsWith(".gz") ? gunzipSync(buf) : buf).toString("utf8"));
}

/** Runs a CLI body: usage errors print the help and give 2, other errors give 1. */
export async function runCli(io: CliIo, help: string, body: () => Promise<number> | number): Promise<number> {
  try {
    return await body();
  } catch (e) {
    if (e instanceof UsageError) {
      io.err(`${e.message}\n\n${help}`);
      return 2;
    }
    io.err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}
