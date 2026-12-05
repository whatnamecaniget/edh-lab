// Runs one Forge Commander sim (headless) on 2-4 .dck files and captures its output.
// Usage: node scripts/forge/run-game.mjs --decks a.dck b.dck c.dck d.dck --out <file> [options]
// See --help. stdout goes to <file>, stderr to <file with .stderr.txt>, and a JSON summary is printed.
// Needs Node >= 22.18: it imports the forge-runner .ts sources directly (type stripping).
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DEFAULT_CLOCK_SEC, simArgs } from "../../packages/forge-runner/src/forge.ts";
import { forgeJarIn } from "../../packages/forge-runner/src/run/jar.ts";
import { unknownToForge } from "../../packages/forge-runner/src/unknown.ts";

const HELP = `Usage: node scripts/forge/run-game.mjs --decks a.dck b.dck c.dck d.dck --out <file> [options]

Runs Forge's headless sim mode (java -jar <forge jar> sim -D <dir> -d <decks> -f Commander -n N -c S)
from the Forge install dir, with a wall-clock timeout. Seats follow the --decks order.

Options:
  --decks <files...>  2-4 Forge .dck files (Commander pods use 3-4)
  --out <file>        where to write stdout; stderr goes next to it (x.txt or x.stdout.txt -> x.stderr.txt)
  --forge <dir>       Forge install dir (default: $FORGE_DIR, else .forge in the current directory)
  --games <n>         games in this run (-n), default 1
  --clock <s>         Forge's per-game clock (-c): the game is stopped as a draw after s seconds, default ${DEFAULT_CLOCK_SEC}
  --seed <n>          RNG seed (-s), a whole number >= 0
  --quiet             results only (-q); without it Forge prints the full per-turn game log
  --timeout <s>       wall-clock limit for the whole java process, default games x clock + 120
  --xmx <size>        Java heap, default 2g
  --java <path>       java executable, default "java"
  --help              this text

Uses the jar named in packages/forge-runner/forge-version.json when the install dir has it.
Exit code: Forge's exit code, 124 if the wall-clock timeout killed it, 2 for bad arguments, 1 when java could
not be started.`;

/** A whole number >= min from an option value; throws naming the option on "abc", "1.5" or "". */
const wholeNumber = (flag, v, min) => {
  if (!/^-?\d+$/.test(v.trim())) throw new Error(`${flag} must be a whole number, got "${v}"`);
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min) throw new Error(`${flag} must be >= ${min}, got ${v}`);
  return n;
};

const parse = (argv) => {
  const o = { decks: [], games: 1, clock: DEFAULT_CLOCK_SEC, quiet: false, xmx: "2g", java: "java" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--help" || a === "-h") o.help = true;
    else if (a === "--decks")
      while (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) o.decks.push(argv[++i]);
    else if (a === "--out") o.out = next();
    else if (a === "--forge") o.forge = next();
    else if (a === "--games") o.games = wholeNumber(a, next(), 1);
    else if (a === "--clock") o.clock = wholeNumber(a, next(), 1);
    else if (a === "--seed") o.seed = wholeNumber(a, next(), 0);
    else if (a === "--timeout") o.timeout = wholeNumber(a, next(), 1);
    else if (a === "--xmx") o.xmx = next();
    else if (a === "--java") o.java = next();
    else if (a === "--quiet") o.quiet = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  return o;
};

let opts;
try {
  opts = parse(process.argv.slice(2));
} catch (e) {
  console.error(`${e.message}\n\n${HELP}`);
  process.exit(2);
}
if (opts.help) {
  console.log(HELP);
  process.exit(0);
}
const fail = (msg) => {
  console.error(msg);
  process.exit(2);
};
if (opts.decks.length < 2 || opts.decks.length > 4) fail(`--decks needs 2-4 files, got ${opts.decks.length}`);
if (!opts.out) fail("--out is required");
for (const d of opts.decks) if (!existsSync(d)) fail(`deck not found: ${d}`);

const forgeDir = resolve(opts.forge ?? process.env.FORGE_DIR ?? ".forge");
if (!existsSync(forgeDir)) fail(`Forge dir not found: ${forgeDir} (run scripts/forge/install.mjs <dir>)`);
// The pinned jar (forge-version.json) when present, else the first desktop jar in the dir.
const jar = forgeJarIn(forgeDir);
if (!jar) fail(`no forge-gui-desktop-*-jar-with-dependencies.jar in ${forgeDir}`);

const run = async (deckDir) => {
  // Forge reads decks from one directory (-D); copy them in with a seat prefix so names never collide.
  const deckFiles = opts.decks.map((d, i) => {
    const name = `${i + 1}-${basename(d)}`;
    copyFileSync(d, join(deckDir, name));
    return name;
  });
  let args;
  try {
    args = simArgs({
      jar,
      deckDir,
      decks: deckFiles,
      games: opts.games,
      clockSec: opts.clock,
      seed: opts.seed,
      quiet: opts.quiet,
      xmx: opts.xmx,
    });
  } catch (e) {
    console.error(e.message);
    return 2;
  }
  const timeoutSec = opts.timeout ?? opts.games * opts.clock + 120;

  const out = resolve(opts.out);
  // game.txt -> game.stderr.txt; game.stdout.txt -> game.stderr.txt
  const errFile = out.replace(/(\.stdout)?(\.[^./\\]+)?$/, ".stderr.txt");
  mkdirSync(dirname(out), { recursive: true });

  const t0 = Date.now();
  const child = spawn(opts.java, args, { cwd: forgeDir, stdio: ["ignore", "pipe", "pipe"] });
  const stdout = [];
  const stderr = [];
  child.stdout.on("data", (b) => stdout.push(b));
  child.stderr.on("data", (b) => stderr.push(b));
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill("SIGKILL");
  }, timeoutSec * 1000);

  const { code, signal, error } = await new Promise((done) => {
    let spawnError;
    child.on("error", (e) => {
      spawnError = e;
    });
    child.on("close", (c, s) => done({ code: c, signal: s, error: spawnError }));
  });
  clearTimeout(timer);
  const ms = Date.now() - t0;

  const outText = Buffer.concat(stdout);
  const errText = Buffer.concat(stderr);
  writeFileSync(out, outText);
  writeFileSync(errFile, errText);

  // A spawn error also reports a negative errno as the close code; that is not a Forge exit code.
  const exitCode = timedOut ? 124 : error ? 1 : (code ?? 1);
  console.log(
    JSON.stringify(
      {
        command: `java ${args.join(" ")}`,
        cwd: forgeDir,
        exitCode,
        signal,
        timedOut,
        error: error?.message,
        ms,
        stdout: out,
        stderr: errFile,
        stdoutBytes: outText.length,
        stderrBytes: errText.length,
        unknownCards: unknownToForge(errText.toString("utf8")),
      },
      null,
      2,
    ),
  );
  return exitCode;
};

// The temp deck dir is removed however the run ends (bad arguments, spawn error, timeout, exception).
const deckDir = mkdtempSync(join(tmpdir(), "forge-decks-"));
let exitCode = 1;
try {
  exitCode = await run(deckDir);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
} finally {
  rmSync(deckDir, { recursive: true, force: true });
}
process.exit(exitCode);
