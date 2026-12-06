// A stand-in for `java -jar forge.jar sim …` in tests: prints captured real Forge output (fixtures/real) so the
// shard logic is tested without Java. Started as `node fake-forge.mjs <the java arguments>`.
//
// Behaviour comes from the JSON file named by $FAKE_FORGE (keyed by the `-s` seed, else "default"):
//   { "state": "<dir>", "bySeed": { "<seed>": Behaviour }, "default": Behaviour }
//   Behaviour = { stdout?: fixture file, stdoutText?: string, stderr?: fixture file, exit?: number, hangMs?: number,
//                 failTimes?: number, oomTimes?: number }
// - stdout/stderr: files in fixtures/real, printed as they are;
// - hangMs: after printing stdout, wait this long before exiting (to trip the wall-clock limit);
// - failTimes: the first N runs with this seed print a Java stack trace and exit 1 (a crash);
// - oomTimes: the first N runs with this seed die like Forge with a full heap (OutOfMemoryError, exit 1).
// Like real Forge it fails at once when started outside the install dir (no jar in its cwd). Every call is
// appended to <state>/calls.jsonl (with its -a profiles and -mc mode, null when not given).
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "fixtures", "real");
const argv = process.argv.slice(2);
const after = (flag) => argv[argv.indexOf(flag) + 1];
const jar = after("-jar");
const deckDir = after("-D");
const decks = [];
for (let i = argv.indexOf("-d") + 1; i < argv.length && !argv[i].startsWith("-"); i++) decks.push(argv[i]);
const seed = argv.includes("-s") ? after("-s") : "none";
// -a: one AI profile per player (T-110); null when not given.
let ai = null;
if (argv.includes("-a")) {
  ai = [];
  for (let i = argv.indexOf("-a") + 1; i < argv.length && !argv[i].startsWith("-"); i++) ai.push(argv[i]);
}
const mc = argv.includes("-mc") ? after("-mc") : null;

/**
 * Like Forge with -a: each entry of the sim header line gets " [<profile>]" (docs/forge-notes.md, Parser facts).
 * Player names elsewhere in the output stay as they are.
 */
function withProfiles(text) {
  if (!ai) return text;
  return text
    .split("\n")
    .map((line) => {
      const m = /^(Ai\(1\)-.*)( - \S+ games? of .*)$/.exec(line.replace(/\r$/, ""));
      if (!m) return line;
      const parts = m[1].split(/ vs (?=Ai\(\d+\)-)/);
      return parts.map((p, i) => `${p} [${ai[i] ?? ""}]`).join(" vs ") + m[2];
    })
    .join("\n");
}

const scenario = JSON.parse(readFileSync(process.env.FAKE_FORGE, "utf8"));
appendFileSync(
  join(scenario.state, "calls.jsonl"),
  `${JSON.stringify({ cwd: process.cwd(), seed, decks, games: after("-n"), clock: after("-c"), quiet: argv.includes("-q"), xmx: argv.find((a) => a.startsWith("-Xmx")), ai, mc })}\n`,
);

// Exits through process.exitCode so piped output is flushed first.
function main() {
  if (!jar || !existsSync(jar)) {
    process.stderr.write("java.util.MissingResourceException: Can't find bundle for base name en-US\n");
    process.exitCode = 1;
    return;
  }
  for (const d of decks) {
    if (!existsSync(join(deckDir, d))) {
      process.stderr.write(`deck not found: ${d}\n`);
      process.exitCode = 1;
      return;
    }
  }

  const b = scenario.bySeed?.[seed] ?? scenario.default ?? {};
  const counter = join(scenario.state, `runs-${seed}.txt`);
  const runs = existsSync(counter) ? Number(readFileSync(counter, "utf8")) : 0;
  writeFileSync(counter, String(runs + 1));
  if (runs < (b.oomTimes ?? 0)) {
    process.stderr.write("main > java.lang.OutOfMemoryError: Java heap space\n== Report a crash ==\n");
    process.exitCode = 1;
    return;
  }
  if (runs < (b.failTimes ?? 0)) {
    process.stderr.write('Exception in thread "main" java.lang.NullPointerException\n\tat forge.Fake.run\n');
    process.exitCode = 1;
    return;
  }
  if (b.stdout) process.stdout.write(withProfiles(readFileSync(join(fixtures, b.stdout), "utf8")));
  if (b.stdoutText) process.stdout.write(withProfiles(b.stdoutText));
  if (b.stderr) process.stderr.write(readFileSync(join(fixtures, b.stderr)));
  process.exitCode = b.exit ?? 0;
  if (b.hangMs) setTimeout(() => {}, b.hangMs);
}
main();
