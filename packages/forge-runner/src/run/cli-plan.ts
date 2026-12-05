import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Gauntlet } from "@edh-lab/core";
import {
  type Args,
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
import { buildCalibrationPlan, DEFAULT_CALIBRATION_GAMES_PER_DECK } from "./calibration-plan.ts";
import { layoutsFor } from "./decks.ts";
import {
  buildNightPlan,
  CALIBRATION_CLOCK_SEC,
  CALIBRATION_GAMES_PER_POD,
  CALIBRATION_MAX_SHARE,
  CALIBRATION_MIN_PER_GAME,
  DEFAULT_CALIBRATION_PODS,
  DEFAULT_GAMES,
  DEFAULT_GAMES_PER_POD,
  DEFAULT_MIN_PER_GAME,
  DEFAULT_SAMPLE_PODS,
  type ForgeRequest,
  type NightPlanOutput,
  parseRequest,
  shardCapacity,
} from "./plan.ts";

export const DEFAULT_CLOCK = 240;
/**
 * Most nightly matrix jobs. 2,400 games at 1.45 min each over 2 x 100 min shards need 18, so the plan is capped at 16 x 137 = 2,192 (T-087); 16 leaves room for
 * request games. GitHub Free runs at most 20 jobs at once (public repo: minutes are free).
 */
export const DEFAULT_MAX_SHARDS = 16;
/** Most calibration matrix jobs (the 20-job limit of GitHub Free). */
export const CALIBRATION_MAX_SHARDS = 20;
export const DEFAULT_CONCURRENCY = 2;
export const DEFAULT_BUDGET_MIN = 100;

/** What a run needs before anything can be planned (printed when it is missing). */
const NO_ARCHETYPES =
  "archetypes.json is written to the data branch by the data-weekly workflow (T-073): run it once " +
  "(Actions > data-weekly > Run workflow), then run this again";

export const HELP = `Usage: pnpm --filter @edh-lab/forge-runner plan --out <dir> [options]

Makes the night's plan: request pods (owner decks), then an archetype round robin sized to the games budget.
With --calibration-only it plans a calibration run instead (forge-calibrate.yml): every archetype deck against
three do-nothing decks, nothing else. Writes <out>/plan.json, <out>/decks.json (every deck a pod names),
<out>/layouts.json (oracle id -> layout for Forge card names) and <out>/matrix.json (shard indexes for the
workflow matrix). Fails (exit 1, nothing written) when there is nothing to play: no archetypes.json and no
request, or a plan without pods.

Options:
  --archetypes <file>     archetypes.json from the data branch (a Gauntlet)
  --request <file>        the workflow's request input ({ schema: 1, games, opponents, gauntlet }); empty = none
  --cards <file>          cards.json(.gz) from the data branch, for card layouts (split vs double-faced names)
  --night <YYYY-MM-DD>    night date and pod id prefix (default: today, UTC)
  --games <n>             games budget for the night (regular games), default ${DEFAULT_GAMES}
  --games-per-pod <n>     games per Forge process (-n), default ${DEFAULT_GAMES_PER_POD} (calibration: ${CALIBRATION_GAMES_PER_POD})
  --clock <s>             Forge's per-game clock (-c), default ${DEFAULT_CLOCK} (calibration: ${CALIBRATION_CLOCK_SEC})
  --calibrate             also add calibration pods to the night (off in the nightly since T-084), up to
                          ${CALIBRATION_MAX_SHARE * 100}% of it, --calibration-pods per deck (default ${DEFAULT_CALIBRATION_PODS}) of ${CALIBRATION_GAMES_PER_POD} games at ${CALIBRATION_CLOCK_SEC} s
  --calibration-pods <n>  calibration pods asked per archetype deck with --calibrate
  --calibration-only      plan a calibration run only (needs --archetypes; no --request, no --calibrate)
  --games-per-deck <n>    calibration games asked per deck with --calibration-only, default ${DEFAULT_CALIBRATION_GAMES_PER_DECK}
  --max-shards <n>        most matrix jobs, default ${DEFAULT_MAX_SHARDS} (calibration: ${CALIBRATION_MAX_SHARDS})
  --concurrency <n>       Forge processes per shard (for the capacity sum), default ${DEFAULT_CONCURRENCY}
  --budget-min <m>        minutes a shard starts pods for (for the capacity sum), default ${DEFAULT_BUDGET_MIN}
  --min-per-game <m>      wall minutes per game per process, default ${DEFAULT_MIN_PER_GAME} (calibration: ${CALIBRATION_MIN_PER_GAME})
  --sample <n>            pods whose logs are kept for replays, default ${DEFAULT_SAMPLE_PODS}`;

const OPTIONS = [
  "out",
  "archetypes",
  "request",
  "cards",
  "night",
  "games",
  "games-per-pod",
  "clock",
  "calibration-pods",
  "games-per-deck",
  "max-shards",
  "concurrency",
  "budget-min",
  "min-per-game",
  "sample",
];

const isGauntlet = (v: unknown): v is Gauntlet =>
  typeof v === "object" &&
  v !== null &&
  (v as Gauntlet).kind === "gauntlet" &&
  Array.isArray((v as Gauntlet).decks);

function readArchetypes(io: CliIo, args: Args): Gauntlet | null {
  const path = str(args, "archetypes");
  if (path === undefined) return null;
  const v = readJson(pathFrom(io, path));
  if (!isGauntlet(v)) throw new Error(`${path} is not a gauntlet`);
  return v;
}

function readRequest(io: CliIo, args: Args): ForgeRequest | null {
  const path = str(args, "request");
  if (path === undefined) return null;
  const p = pathFrom(io, path);
  const text = existsSync(p) ? readFileSync(p, "utf8").trim() : "";
  if (text === "") return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("request: not valid JSON");
  }
  return parseRequest(raw);
}

/** Shard capacity (games one shard finishes) from --concurrency, --budget-min and --min-per-game. */
function capacityOf(args: Args, minPerGame: number): number {
  return shardCapacity(
    int(args, "concurrency", DEFAULT_CONCURRENCY),
    positive(args, "budget-min", DEFAULT_BUDGET_MIN),
    positive(args, "min-per-game", minPerGame),
  );
}

type Planned = NightPlanOutput & { capacity: number; requestDecks: number };

function calibrationRun(io: CliIo, args: Args, night: string): Planned {
  if (args.has("request") || args.has("calibrate")) {
    throw new UsageError("--calibration-only takes no --request and no --calibrate");
  }
  // Every number is checked (usage errors) before any file is read.
  const capacity = capacityOf(args, CALIBRATION_MIN_PER_GAME);
  const options = {
    gamesPerDeck: int(args, "games-per-deck", DEFAULT_CALIBRATION_GAMES_PER_DECK),
    gamesPerPod: int(args, "games-per-pod", CALIBRATION_GAMES_PER_POD),
    clockSec: int(args, "clock", CALIBRATION_CLOCK_SEC),
    maxShards: int(args, "max-shards", CALIBRATION_MAX_SHARDS),
    shardCapacity: Math.max(1, capacity),
  };
  const archetypes = readArchetypes(io, args);
  if (archetypes === null)
    throw new Error(`calibration needs archetypes.json (--archetypes): ${NO_ARCHETYPES}`);
  return { ...buildCalibrationPlan({ night, archetypes, ...options }), capacity, requestDecks: 0 };
}

function nightRun(io: CliIo, args: Args, night: string): Planned {
  // Every number is checked (usage errors) before any file is read.
  const capacity = capacityOf(args, DEFAULT_MIN_PER_GAME);
  const options = {
    games: int(args, "games", DEFAULT_GAMES, 0),
    gamesPerPod: int(args, "games-per-pod", DEFAULT_GAMES_PER_POD),
    clockSec: int(args, "clock", DEFAULT_CLOCK),
    calibrate: args.get("calibrate") === true,
    calibrationPods: int(args, "calibration-pods", DEFAULT_CALIBRATION_PODS),
    maxShards: int(args, "max-shards", DEFAULT_MAX_SHARDS),
    shardCapacity: Math.max(1, capacity),
    minutesPerGame: positive(args, "min-per-game", DEFAULT_MIN_PER_GAME),
    sampleSize: int(args, "sample", DEFAULT_SAMPLE_PODS, 0),
  };
  const archetypes = readArchetypes(io, args);
  const request = readRequest(io, args);
  if (archetypes === null && request === null) {
    throw new Error(
      `no archetypes.json and no request: nothing to play. ${NO_ARCHETYPES}, or dispatch with a request`,
    );
  }
  return {
    ...buildNightPlan({ night, archetypes, request, ...options }),
    capacity,
    requestDecks: request ? request.gauntlet.decks.length : 0,
  };
}

export function main(argv: readonly string[], io: CliIo, today = new Date()): Promise<number> {
  return runCli(io, HELP, () => {
    if (argv.includes("--help") || argv.includes("-h")) {
      io.out(HELP);
      return 0;
    }
    const args = parseArgs(argv, OPTIONS, ["calibrate", "calibration-only"]);
    const out = pathFrom(io, need(args, "out"));
    const night = str(args, "night") ?? today.toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(night)) throw new UsageError(`--night must be YYYY-MM-DD, got ${night}`);
    const calibrationOnly = args.get("calibration-only") === true;
    const { plan, decks, capacity, requestDecks } = calibrationOnly
      ? calibrationRun(io, args, night)
      : nightRun(io, args, night);
    if (plan.pods.length === 0) {
      throw new Error(
        `no pods to play: ${plan.warnings.join("; ") || "the games budget is 0"}. Nothing was written.`,
      );
    }

    let layouts: Record<string, string> = {};
    const cardsPath = str(args, "cards");
    if (cardsPath !== undefined) {
      const cards = readJson(pathFrom(io, cardsPath));
      if (!Array.isArray(cards)) throw new Error(`${cardsPath} is not a card list`);
      layouts = layoutsFor(decks, cards as { oid: string; layout: string }[]);
    }

    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "plan.json"), `${JSON.stringify(plan)}\n`);
    writeFileSync(join(out, "decks.json"), `${JSON.stringify(decks)}\n`);
    writeFileSync(join(out, "layouts.json"), `${JSON.stringify(layouts, null, 1)}\n`);
    writeFileSync(join(out, "matrix.json"), JSON.stringify(Array.from({ length: plan.shards }, (_, i) => i)));
    for (const w of plan.warnings) io.err(`warning: ${w}`);
    io.out(
      JSON.stringify({
        mode: calibrationOnly ? "calibration" : "night",
        night,
        pods: plan.pods.length,
        games: plan.games,
        shards: plan.shards,
        shardCapacity: capacity,
        calibrationPods: plan.calibration.length,
        decks: decks.decks.length,
        request: requestDecks,
      }),
    );
    return 0;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2), {
    cwd: process.env.INIT_CWD ?? process.cwd(),
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
  });
}
