// T-075/T-084: goldfish vs Forge calibration report. Reads the Forge output of calibration pods (each gauntlet
// deck vs three do-nothing decks, sim run WITHOUT -q so the game log is there), extracts per-game metrics of the
// calibration deck, plays the same deck in goldfish and prints the verdict pooled over decks (core
// poolCalibration: per metric the mean of the decks' deltas with a 95% interval over decks), how far the Forge
// games got (share reaching own turn 7: the check that the calibration clock is long enough), then a table per
// deck (informational). Decks without Forge games say "pending real run"; decks Forge cannot pilot like goldfish
// (forge-runner `HARNESS_EXCLUSIONS`, T-086) show "harness-excluded: <reason>" and are not pooled. A tolerance
// miss never fails: the exit code is 0 unless the inputs are unusable. forge-calibrate.yml runs it with
// --max-turns 7.
//
// Usage:
//   node --experimental-transform-types --no-warnings scripts/gate/calibrate.mjs \
//     --results <dir> --decks <gauntlet.json> [--cards <cards.json[.gz]>] [--roles <roles.json>] \
//     [--combos <combos.json[.gz]>] [--games 10000] [--seed 1] [--max-turns 20] [--out <report.md>]
//
// --results: a directory searched recursively for Forge sim stdout files (*.txt, *.log, optionally .gz); a
//   missing or empty directory means no real run yet. The calibration deck's seat is found by the `.dck` Name=
//   being the gauntlet deck's id or name; the other three seats must be named `Do nothing ...`
//   (DO_NOTHING_PREFIX), other pods are skipped with a warning.
// --max-turns: goldfish turns, 7 to 20 (lands at turn 7 need 7); turn metrics are compared up to it. With the
//   60 s calibration clock use 7: the commander rows then keep the games that reached own turn 7 or were won.
// --decks: a `Gauntlet` JSON (core `buildGauntlet`, e.g. archetypes.json from the data branch).
// Card data (for goldfish): --cards/--roles/--combos, else read from the local `origin/data` ref
// (`git fetch origin data --depth 1` first). Without card data the report is still printed, goldfish "not run".
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import {
  compareMetrics,
  compileDeck,
  DEFAULT_CALIBRATION_TOLERANCE,
  poolCalibration,
  resolveOptions,
  runGoldfish,
  toReport,
} from "../../packages/core/src/index.ts";
import {
  calibrationMarkdown,
  calibrationRunStats,
  collectCalibration,
  harnessExclusion,
} from "../../packages/forge-runner/src/calibrate/index.ts";
import { forgeName } from "../../packages/forge-runner/src/dck.ts";

const USAGE =
  "usage: calibrate.mjs --results <dir> --decks <gauntlet.json> [--cards f] [--roles f] [--combos f] " +
  "[--games n] [--seed n] [--max-turns n] [--out file.md]";

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key?.startsWith("--") || value === undefined || value.startsWith("--")) {
      console.error(`bad argument: ${key ?? ""}\n${USAGE}`);
      process.exit(2);
    }
    opts[key.slice(2)] = value;
    i++;
  }
  if (!opts.results || !opts.decks) {
    console.error(USAGE);
    process.exit(2);
  }
  return opts;
}

function int(opts, name, fallback, min, max) {
  if (opts[name] === undefined) return fallback;
  const n = Number(opts[name]);
  if (!Number.isInteger(n) || n < min || n > max) {
    console.error(`--${name} must be an integer from ${min} to ${max}: ${opts[name]}`);
    process.exit(2);
  }
  return n;
}

const unzip = (buf, name) => (name.endsWith(".gz") ? gunzipSync(buf) : buf);
function readJson(file) {
  try {
    return JSON.parse(unzip(readFileSync(file), file).toString("utf8"));
  } catch (e) {
    console.error(`cannot read ${file}: ${e instanceof Error ? e.message : e}`);
    process.exit(2);
  }
}

/** A file from the local origin/data ref, or null when it is not there. */
function fromDataBranch(file) {
  const r = spawnSync("git", ["show", `origin/data:${file}`], { maxBuffer: 1024 * 1024 * 1024 });
  return r.status === 0 ? JSON.parse(unzip(r.stdout, file).toString("utf8")) : null;
}

function load(opts, flag, dataFile) {
  if (opts[flag]) return readJson(opts[flag]);
  return fromDataBranch(dataFile);
}

const LOG = /\.(txt|log)(\.gz)?$/i;

function logFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...logFiles(path));
    else if (LOG.test(name)) out.push(path);
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
const games = int(opts, "games", 10_000, 1, 1_000_000);
const seed = int(opts, "seed", 1, 0, 2 ** 32 - 1);
const maxTurns = int(opts, "max-turns", 20, 7, 20);

const gauntlet = readJson(opts.decks);
if (gauntlet?.kind !== "gauntlet" || !Array.isArray(gauntlet.decks)) {
  console.error(`${opts.decks} is not a gauntlet JSON (kind "gauntlet" with decks[])`);
  process.exit(2);
}

const cards = load(opts, "cards", "cards.json.gz");
const byOid = new Map((cards ?? []).map((c) => [c.oid, c]));
const roles = load(opts, "roles", "roles.json") ?? undefined;
const combos = load(opts, "combos", "combos.json.gz") ?? undefined;
if (!cards) console.error("no card data (--cards or origin/data:cards.json.gz): goldfish not run");

/** Forge's name for a gauntlet card ref: the full card when known (DFC front face), else the name as is. */
const nameOf = (ref) => {
  const card = byOid.get(ref.oid);
  return card ? forgeName(card) : ref.name;
};

const refs = gauntlet.decks.map((d) => ({ id: d.id, name: d.name, commanders: d.commanders.map(nameOf) }));
const files = logFiles(opts.results);
const logs = files.map((file) => ({ file, text: unzip(readFileSync(file), file).toString("utf8") }));
const collected = collectCalibration(logs, refs);

/** Goldfish report of a gauntlet deck, or a reason why there is none. */
function goldfish(deck) {
  if (!cards) return "no card data";
  const missing = [];
  const card = (ref) => {
    const c = byOid.get(ref.oid);
    if (!c) missing.push(ref.name);
    return c;
  };
  const commanders = deck.commanders.map(card).filter(Boolean);
  const entries = deck.cards.flatMap((e) => {
    const c = card(e);
    return c ? [{ card: c, qty: e.qty }] : [];
  });
  if (commanders.length === 0) return "commander not in the card data";
  if (missing.length > 0)
    console.error(`${deck.name}: ${missing.length} cards not in the card data, left out`);
  const compiled = compileDeck({ commanders, cards: entries }, { roles, combos });
  return toReport(runGoldfish(compiled, resolveOptions({ games, seed, maxTurns, opponents: 3 })));
}

const commandersById = new Map(refs.map((r) => [r.id, r.commanders]));
const sections = gauntlet.decks.map((deck) => {
  const report = goldfish(deck);
  if (typeof report === "string") return { deck: deck.name, report: null, why: report };
  const forge = collected.byDeck[deck.id] ?? [];
  const excluded = harnessExclusion(commandersById.get(deck.id) ?? []);
  return {
    deck: deck.name,
    report: compareMetrics(forge, report, DEFAULT_CALIBRATION_TOLERANCE),
    ...(excluded !== null ? { excluded } : {}),
  };
});
// Harness-excluded decks keep their own rows but stay out of the verdict (T-086).
const reports = sections.flatMap((s) => (s.report && s.excluded === undefined ? [s.report] : []));
const pooled = reports.length > 0 ? poolCalibration(reports, DEFAULT_CALIBRATION_TOLERANCE) : null;
const run = calibrationRunStats(collected.runs);

const header = [
  `Forge output: ${files.length} files in ${opts.results}; ${collected.games} calibration games used, ` +
    `${collected.skipped} skipped. Goldfish: ${games} games per deck, seed ${seed}, ${maxTurns} turns, 3 opponents.`,
  "",
];
const md = `${calibrationMarkdown(sections, { pooled, run })}\n${header.join("\n")}`;
const warnings = collected.warnings.length
  ? `\n<details><summary>${collected.warnings.length} warnings</summary>\n\n${collected.warnings
      .map((w) => `- ${w}`)
      .join("\n")}\n\n</details>\n`
  : "";
const out = `${md}${warnings}`;
if (opts.out) writeFileSync(opts.out, out);
process.stdout.write(out);
