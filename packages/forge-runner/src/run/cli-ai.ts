/**
 * CLI of the Forge AI experiment (T-110, forge-ai-experiment.yml):
 * - `prepare`: the request (one deck under every AI profile found and each Monte Carlo mode), the opponents and
 *   experiment.json, for the `plan` CLI;
 * - `report`: the markdown report and decision from the published optimise night file.
 * Run with `pnpm --filter @edh-lab/forge-runner exec tsx src/run/cli-ai.ts <command> …`.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Gauntlet } from "@edh-lab/core";
import { MC_MODES, type McMode } from "./ai.ts";
import {
  type AiExperimentFile,
  aiReport,
  aiVerdicts,
  buildAiExperiment,
  DEFAULT_AI_EXPERIMENT_DECK,
  DEFAULT_AI_EXPERIMENT_GAMES,
  MAX_AI_EXPERIMENT_GAMES,
  resolveDeck,
} from "./ai-experiment.ts";
import {
  type CliIo,
  int,
  need,
  parseArgs,
  pathFrom,
  positive,
  readJson,
  runCli,
  str,
  UsageError,
} from "./args.ts";
import { DEFAULT_BUDGET_MIN, DEFAULT_CONCURRENCY, DEFAULT_MAX_SHARDS } from "./cli-plan.ts";
import { experimentId, optimiseFileName, parseOptimiseNight } from "./merge.ts";
import { DEFAULT_GAMES_PER_POD, DEFAULT_MIN_PER_GAME, shardCapacity } from "./plan.ts";

export const HELP = `Usage: tsx src/run/cli-ai.ts <prepare|report> [options]

prepare: one deck under every Forge AI profile and Monte Carlo mode, as an optimise request (T-110).
  --archetypes <file>    archetypes.json (the deck under test and its opponents)
  --profiles-dir <dir>   Forge's res/ai (every <name>.ai is one profile arm)
  --out <dir>            writes request.json, archetypes.json (opponents only) and experiment.json
  --deck <id or name>    archetype deck under test, default "${DEFAULT_AI_EXPERIMENT_DECK}"
  --mc <modes>           Monte Carlo modes to try, comma-separated (on, max, off), default on; "none" for none
  --games <n>            games for the whole experiment, default ${DEFAULT_AI_EXPERIMENT_GAMES}, at most ${MAX_AI_EXPERIMENT_GAMES}
  --games-per-pod <n>    default ${DEFAULT_GAMES_PER_POD} (games per arm are a multiple of 4 x this)
  --min-effect <x>       smallest win-rate change to plan for (share), default 0.05
  --max-shards <n>, --concurrency <n>, --budget-min <m>, --min-per-game <m>
                         the plan CLI's capacity options: when any is given (the rest default as in plan), the
                         games are capped at max shards x shard capacity, so the plan plays what this designs

report: the markdown report of a merged run, with core judge's verdicts and the CONTINUE / STOP decision.
  --experiment <file>    experiment.json from prepare
  --night-dir <dir>      the merge's --out dir (holds optimise-<date>-<experiment>.json.gz)
  --date <YYYY-MM-DD>    the run's night
  --profiles-dir <dir>   the .ai files the run used
  --out <file>           the report (markdown)
  --probe <file>         text to quote under "Forge probe" (sim --help, javap lines), optional
  --forge-version <v>    shown in the report, optional`;

const CAPACITY = ["max-shards", "concurrency", "budget-min", "min-per-game"];
const PREPARE = [
  "archetypes",
  "profiles-dir",
  "out",
  "deck",
  "mc",
  "games",
  "games-per-pod",
  "min-effect",
  ...CAPACITY,
];
const REPORT = ["experiment", "night-dir", "date", "profiles-dir", "out", "probe", "forge-version"];

/** `<name>.ai` files of a directory: name → text, sorted by name. */
export function readProfiles(dir: string): Record<string, string> {
  if (!existsSync(dir)) return {};
  const names = readdirSync(dir)
    .filter((f) => f.endsWith(".ai"))
    .sort();
  return Object.fromEntries(names.map((f) => [basename(f, ".ai"), readFileSync(join(dir, f), "utf8")]));
}

/** `--mc`: "on", "on,max", "none". */
export function parseModes(s: string | undefined): McMode[] {
  if (s === undefined) return ["on"];
  if (s.trim() === "none") return [];
  const modes = s.split(",").map((m) => m.trim());
  for (const m of modes) {
    if (!(MC_MODES as readonly string[]).includes(m))
      throw new UsageError(`--mc: "${m}" is not on, max or off`);
  }
  return modes as McMode[];
}

const isGauntlet = (v: unknown): v is Gauntlet =>
  typeof v === "object" &&
  v !== null &&
  (v as Gauntlet).kind === "gauntlet" &&
  Array.isArray((v as Gauntlet).decks);

function prepare(argv: readonly string[], io: CliIo): number {
  const args = parseArgs(argv, PREPARE, []);
  const archPath = pathFrom(io, need(args, "archetypes"));
  const profilesDir = pathFrom(io, need(args, "profiles-dir"));
  const out = pathFrom(io, need(args, "out"));
  const games = int(args, "games", DEFAULT_AI_EXPERIMENT_GAMES);
  const gamesPerPod = int(args, "games-per-pod", DEFAULT_GAMES_PER_POD);
  const minEffect = str(args, "min-effect") === undefined ? undefined : positive(args, "min-effect", 0.05);
  const mc = parseModes(str(args, "mc"));
  const capacity = CAPACITY.some((k) => args.has(k))
    ? int(args, "max-shards", DEFAULT_MAX_SHARDS) *
      shardCapacity(
        int(args, "concurrency", DEFAULT_CONCURRENCY),
        positive(args, "budget-min", DEFAULT_BUDGET_MIN),
        positive(args, "min-per-game", DEFAULT_MIN_PER_GAME),
      )
    : undefined;
  const archetypes = readJson(archPath);
  if (!isGauntlet(archetypes)) throw new Error(`${archPath} is not a gauntlet`);
  const deck = resolveDeck(archetypes, str(args, "deck") ?? DEFAULT_AI_EXPERIMENT_DECK);
  const profiles = Object.keys(readProfiles(profilesDir));
  const made = buildAiExperiment({
    deck,
    archetypes,
    profiles,
    mc,
    games,
    gamesPerPod,
    ...(minEffect !== undefined ? { minEffect } : {}),
    ...(capacity !== undefined ? { capacity } : {}),
  });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "request.json"), `${JSON.stringify(made.request)}\n`);
  writeFileSync(join(out, "archetypes.json"), `${JSON.stringify(made.archetypes)}\n`);
  writeFileSync(join(out, "experiment.json"), `${JSON.stringify(made.experiment, null, 1)}\n`);
  for (const w of made.experiment.warnings) io.err(`warning: ${w}`);
  io.out(
    JSON.stringify({
      deck: deck.name,
      arms: made.experiment.arms.map((a) => a.label),
      gamesPerArm: made.experiment.design.gamesPerArm,
      games: made.request.games,
      minDetectableEffect: Math.round(made.experiment.design.minDetectableEffect * 1000) / 1000,
    }),
  );
  return 0;
}

function report(argv: readonly string[], io: CliIo): number {
  const args = parseArgs(argv, REPORT, []);
  const experiment = readJson(pathFrom(io, need(args, "experiment"))) as AiExperimentFile;
  const nightDir = pathFrom(io, need(args, "night-dir"));
  const date = need(args, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new UsageError(`--date must be YYYY-MM-DD, got ${date}`);
  const profilesDir = pathFrom(io, need(args, "profiles-dir"));
  const out = pathFrom(io, need(args, "out"));
  const probePath = str(args, "probe");
  const [base, ...variants] = experiment.arms.map((a) => a.key);
  const file = join(nightDir, optimiseFileName(date, experimentId(base ?? "", variants)));
  const night = existsSync(file) ? parseOptimiseNight(readJson(file)) : null;
  if (!night) io.err(`no readable night file ${file}: the report says pending run`);
  const forgeVersion = str(args, "forge-version");
  const text = aiReport({
    experiment,
    night,
    profileFiles: readProfiles(profilesDir),
    ...(forgeVersion ? { forgeVersion } : {}),
    ...(probePath && existsSync(pathFrom(io, probePath))
      ? { probe: readFileSync(pathFrom(io, probePath), "utf8") }
      : {}),
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text);
  const v = aiVerdicts(experiment, night);
  io.out(JSON.stringify({ decision: v.decision, reason: v.reason }));
  return 0;
}

export function main(argv: readonly string[], io: CliIo): Promise<number> {
  return runCli(io, HELP, () => {
    const [cmd, ...rest] = argv.filter((a) => a !== "--");
    if (cmd === undefined || cmd === "--help" || cmd === "-h" || rest.includes("--help")) {
      io.out(HELP);
      return cmd === undefined ? 2 : 0;
    }
    if (cmd === "prepare") return prepare(rest, io);
    if (cmd === "report") return report(rest, io);
    throw new UsageError(`unknown command: ${cmd}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2), {
    cwd: process.env.INIT_CWD ?? process.cwd(),
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
  });
}
