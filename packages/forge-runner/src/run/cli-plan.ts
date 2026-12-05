import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Gauntlet } from "@edh-lab/core";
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
import { layoutsFor } from "./decks.ts";
import {
  buildNightPlan,
  CALIBRATION_MAX_SHARE,
  CALIBRATION_MIN_PER_GAME,
  DEFAULT_CALIBRATION_PODS,
  DEFAULT_GAMES,
  DEFAULT_GAMES_PER_POD,
  DEFAULT_MIN_PER_GAME,
  DEFAULT_SAMPLE_PODS,
  type ForgeRequest,
  parseRequest,
  shardCapacity,
} from "./plan.ts";

export const DEFAULT_CLOCK = 240;
export const DEFAULT_MAX_SHARDS = 8;
export const DEFAULT_CONCURRENCY = 2;
export const DEFAULT_BUDGET_MIN = 100;

export const HELP = `Usage: pnpm --filter @edh-lab/forge-runner plan --out <dir> [options]

Makes the night's plan: request pods (owner decks), calibration pods, then an archetype round robin sized to
the games budget. Writes <out>/plan.json, <out>/decks.json (every deck a pod names), <out>/layouts.json
(oracle id -> layout for Forge card names) and <out>/matrix.json (shard indexes for the workflow matrix).

Options:
  --archetypes <file>     archetypes.json from the data branch (a Gauntlet); omit when there is none yet
  --request <file>        the workflow's request input ({ schema: 1, games, opponents, gauntlet }); empty = none
  --cards <file>          cards.json(.gz) from the data branch, for card layouts (split vs double-faced names)
  --night <YYYY-MM-DD>    night date and pod id prefix (default: today, UTC)
  --games <n>             games budget for the night (regular games), default ${DEFAULT_GAMES}
  --games-per-pod <n>     games per Forge process (-n), default ${DEFAULT_GAMES_PER_POD}
  --clock <s>             Forge's per-game clock (-c), default ${DEFAULT_CLOCK}
  --calibrate             add calibration pods (each archetype deck vs three do-nothing decks)
  --calibration-pods <n>  calibration pods asked per archetype deck (one game each, 300 s clock), default
                          ${DEFAULT_CALIBRATION_PODS}. A calibration game counts as ~${CALIBRATION_MIN_PER_GAME} min (about 6 regular games)
                          and calibration gets at most ${CALIBRATION_MAX_SHARE * 100}% of the night, so fewer pods may fit (a warning
                          says so). T-075 wants ~40 games per deck: that takes several calibrate nights.
  --max-shards <n>        most matrix jobs, default ${DEFAULT_MAX_SHARDS}
  --concurrency <n>       Forge processes per shard (for the capacity sum), default ${DEFAULT_CONCURRENCY}
  --budget-min <m>        minutes a shard starts pods for (for the capacity sum), default ${DEFAULT_BUDGET_MIN}
  --min-per-game <m>      wall minutes per game per process, default ${DEFAULT_MIN_PER_GAME.toFixed(2)}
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

export function main(argv: readonly string[], io: CliIo, today = new Date()): Promise<number> {
  return runCli(io, HELP, () => {
    if (argv.includes("--help") || argv.includes("-h")) {
      io.out(HELP);
      return 0;
    }
    const args = parseArgs(argv, OPTIONS, ["calibrate"]);
    const out = pathFrom(io, need(args, "out"));
    const night = str(args, "night") ?? today.toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(night)) throw new UsageError(`--night must be YYYY-MM-DD, got ${night}`);

    let archetypes: Gauntlet | null = null;
    const archPath = str(args, "archetypes");
    if (archPath !== undefined) {
      const v = readJson(pathFrom(io, archPath));
      if (!isGauntlet(v)) throw new Error(`${archPath} is not a gauntlet`);
      archetypes = v;
    }
    let request: ForgeRequest | null = null;
    const reqPath = str(args, "request");
    if (reqPath !== undefined) {
      const p = pathFrom(io, reqPath);
      const text = existsSync(p) ? readFileSync(p, "utf8").trim() : "";
      if (text !== "") {
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          throw new Error("request: not valid JSON");
        }
        request = parseRequest(raw);
      }
    }

    const concurrency = int(args, "concurrency", DEFAULT_CONCURRENCY);
    const minutesPerGame = positive(args, "min-per-game", DEFAULT_MIN_PER_GAME);
    const capacity = shardCapacity(
      concurrency,
      positive(args, "budget-min", DEFAULT_BUDGET_MIN),
      minutesPerGame,
    );
    const { plan, decks } = buildNightPlan({
      night,
      archetypes,
      request,
      games: int(args, "games", DEFAULT_GAMES, 0),
      gamesPerPod: int(args, "games-per-pod", DEFAULT_GAMES_PER_POD),
      clockSec: int(args, "clock", DEFAULT_CLOCK),
      calibrate: args.get("calibrate") === true,
      calibrationPods: int(args, "calibration-pods", DEFAULT_CALIBRATION_PODS),
      maxShards: int(args, "max-shards", DEFAULT_MAX_SHARDS),
      shardCapacity: Math.max(1, capacity),
      minutesPerGame,
      sampleSize: int(args, "sample", DEFAULT_SAMPLE_PODS, 0),
    });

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
    const matrix = plan.pods.length > 0 ? Array.from({ length: plan.shards }, (_, i) => i) : [];
    writeFileSync(join(out, "matrix.json"), JSON.stringify(matrix));
    for (const w of plan.warnings) io.err(`warning: ${w}`);
    io.out(
      JSON.stringify({
        night,
        pods: plan.pods.length,
        games: plan.games,
        shards: plan.shards,
        shardCapacity: capacity,
        calibrationPods: plan.calibration.length,
        decks: decks.decks.length,
        request: request ? request.gauntlet.decks.length : 0,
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
