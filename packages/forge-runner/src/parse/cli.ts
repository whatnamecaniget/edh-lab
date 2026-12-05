import { readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseSimOutput } from "./sim.ts";
import type { SimParse } from "./types.ts";

const HELP = `Usage: pnpm --filter @edh-lab/forge-runner parse <stdout file> [stderr file ...]

Reads Forge sim output (stdout, then optionally stderr for unknown cards) and prints
{ games, unknownCards, warnings } as JSON. Relative paths are resolved from the directory pnpm was started in.`;

export interface CliIo {
  cwd: string;
  read: (path: string) => string;
  out: (s: string) => void;
  err: (s: string) => void;
}

/** Runs the CLI; returns the exit code (0 ok, 2 bad arguments or unreadable file). */
export function main(argv: readonly string[], io: CliIo): number {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    (argv.length === 0 ? io.err : io.out)(HELP);
    return argv.length === 0 ? 2 : 0;
  }
  const texts: string[] = [];
  for (const file of argv) {
    const path = isAbsolute(file) ? file : resolve(io.cwd, file);
    try {
      texts.push(io.read(path));
    } catch (e) {
      io.err(`cannot read ${path}: ${(e as Error).message}`);
      return 2;
    }
  }
  const result: SimParse = parseSimOutput(texts.join("\n"));
  io.out(JSON.stringify(result, null, 2));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2), {
    // pnpm --filter runs scripts in the package dir; INIT_CWD is where the user ran pnpm.
    cwd: process.env.INIT_CWD ?? process.cwd(),
    read: (p) => readFileSync(p, "utf8"),
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
  });
}
