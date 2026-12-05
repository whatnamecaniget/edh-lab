// Runs one Forge Commander sim (headless) on 2-4 .dck files and captures its output.
// Usage: node scripts/forge/run-game.mjs --decks a.dck b.dck c.dck d.dck --out <file> [options]
// See --help. stdout goes to <file>, stderr to <file with .stderr.txt>, and a JSON summary is printed.
import { spawn } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DEFAULT_CLOCK_SEC, findForgeJar, simArgs } from "../../packages/forge-runner/src/forge.ts";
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
  --seed <n>          RNG seed (-s)
  --quiet             results only (-q); without it Forge prints the full per-turn game log
  --timeout <s>       wall-clock limit for the whole java process, default games x clock + 120
  --xmx <size>        Java heap, default 2g
  --java <path>       java executable, default "java"
  --help              this text

Exit code: Forge's exit code, 124 if the wall-clock timeout killed it, 2 for bad arguments.`;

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
    else if (a === "--games") o.games = Number(next());
    else if (a === "--clock") o.clock = Number(next());
    else if (a === "--seed") o.seed = Number(next());
    else if (a === "--timeout") o.timeout = Number(next());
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
const jar = findForgeJar(readdirSync(forgeDir));
if (!jar) fail(`no forge-gui-desktop-*-jar-with-dependencies.jar in ${forgeDir}`);

// Forge reads decks from one directory (-D); copy them in with a seat prefix so names never collide.
const deckDir = mkdtempSync(join(tmpdir(), "forge-decks-"));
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
  fail(e.message);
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
  child.on("error", (e) => done({ code: null, signal: null, error: e }));
  child.on("close", (c, s) => done({ code: c, signal: s }));
});
clearTimeout(timer);
const ms = Date.now() - t0;
rmSync(deckDir, { recursive: true, force: true });

const outText = Buffer.concat(stdout);
const errText = Buffer.concat(stderr);
writeFileSync(out, outText);
writeFileSync(errFile, errText);

const exitCode = timedOut ? 124 : (code ?? 1);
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
process.exit(exitCode);
