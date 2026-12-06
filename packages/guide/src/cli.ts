/**
 * `pnpm --filter @edh-lab/guide write --request <file> --data <dir> --out <dir>`: writes play guides for the
 * request's decks with the Claude Agent SDK (Actions only, guide.yml). The SDK is loaded here, lazily, after
 * the token check; every line printed goes through the redacting logger.
 */
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import type { CompactCard } from "@edh-lab/core";
import { parseRequest } from "@edh-lab/forge-runner/run";
import { DEFAULT_GOLDFISH_GAMES } from "./goldfish.ts";
import { createLogger, type Logger } from "./log.ts";
import { type ForgeResultsLike, parseResults } from "./matchup.ts";
import { SYSTEM_PROMPT } from "./prompt.ts";
import { runGuides } from "./run.ts";
import { type Effort, type QueryFn, sdkWriter } from "./sdk-writer.ts";
import { MissingTokenError, readToken } from "./token.ts";

export const DEFAULT_MODEL = "claude-opus-5-5";
export const DEFAULT_EFFORT: Effort = "high";
const EFFORTS: readonly Effort[] = ["low", "medium", "high", "xhigh", "max"];

export const HELP = `Usage: pnpm --filter @edh-lab/guide write --request <file> --data <dir> --out <dir> [options]

Writes a play guide for each deck of the request with the Claude Agent SDK, checks it (checkGuide), retries
up to twice with the problems fed back, and writes <out>/guide/<deckKey>.json. All or nothing: if any deck
fails, nothing is written (exit 1). Needs CLAUDE_CODE_OAUTH_TOKEN in the environment.

Options:
  --request <file>        request JSON, the forge-nightly format ({ schema: 1, games, opponents, gauntlet })
  --data <dir>            checkout of the data branch: cards.json.gz, and forge/latest.json when present
  --out <dir>             where guide/<deckKey>.json is written
  --deck <id>             only this deck of the request (default: every deck)
  --model <id>            Claude model, default ${DEFAULT_MODEL}
  --effort <level>        low | medium | high | xhigh | max, default ${DEFAULT_EFFORT}
  --goldfish-games <n>    goldfish games for the prompt's numbers, default ${DEFAULT_GOLDFISH_GAMES}`;

export interface CliIo {
  /** Directory relative paths are resolved from (pnpm's INIT_CWD). */
  cwd: string;
  out: (s: string) => void;
  err: (s: string) => void;
}

export interface CliDeps {
  env: Readonly<Record<string, string | undefined>>;
  /** Loads the Agent SDK; only called once the token is known to be set. */
  loadSdk: () => Promise<{ query: QueryFn }>;
}

const defaultDeps: CliDeps = {
  env: process.env,
  loadSdk: async () => {
    const sdk = await import("@anthropic-ai/claude-agent-sdk");
    return { query: sdk.query };
  },
};

class UsageError extends Error {}

function readJson(path: string): unknown {
  const buf = readFileSync(path);
  return JSON.parse((path.endsWith(".gz") ? gunzipSync(buf) : buf).toString("utf8"));
}

/** The latest Forge results named by `<data>/forge/latest.json`, or null (with a note) when there are none. */
function latestResults(data: string, log: Logger): ForgeResultsLike | null {
  const latestPath = join(data, "forge", "latest.json");
  if (!existsSync(latestPath)) {
    log.info("forge results: none on data (no forge/latest.json)");
    return null;
  }
  try {
    const latest = readJson(latestPath) as { resultsFile?: unknown };
    const file = latest.resultsFile;
    // A bare file name in forge/: no path separators, no leading dot (no "..", no hidden files).
    if (typeof file !== "string" || !/^[\w-][\w.-]*$/.test(file))
      throw new Error("latest.json has no valid resultsFile");
    const results = parseResults(readJson(join(data, "forge", file)));
    log.info(`forge results ${results.date} (${file})`);
    return results;
  } catch (e) {
    log.warn(`forge results unreadable, writing without them: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

export async function main(argv: readonly string[], io: CliIo, deps: CliDeps = defaultDeps): Promise<number> {
  const log = createLogger({
    secrets: [],
    sink: (level, line) =>
      level === "info" ? io.out(line) : io.err(`${level === "warn" ? "warning" : "error"}: ${line}`),
  });
  let args: ReturnType<typeof parse>;
  try {
    args = parse(argv);
  } catch (e) {
    io.err(`${e instanceof Error ? e.message : String(e)}\n\n${HELP}`);
    return 2;
  }
  try {
    log.addSecret(readToken(deps.env));
  } catch (e) {
    if (e instanceof MissingTokenError) {
      log.error(e.message);
      return 1;
    }
    throw e;
  }
  try {
    const at = (p: string) => (isAbsolute(p) ? p : resolve(io.cwd, p));
    const request = parseRequest(readJson(at(args.request)));
    const data = at(args.data);
    const cards = readJson(join(data, "cards.json.gz")) as CompactCard[];
    if (!Array.isArray(cards) || cards.length === 0) throw new Error("cards.json.gz has no cards");
    const results = latestResults(data, log);
    const sdk = await deps.loadSdk();
    const writer = sdkWriter(sdk.query, {
      model: args.model,
      effort: args.effort,
      systemPrompt: SYSTEM_PROMPT,
      cwd: mkdtempSync(join(tmpdir(), "edh-guide-")),
      log,
    });
    const r = await runGuides({
      request,
      cards,
      results,
      writer,
      outDir: at(args.out),
      log,
      model: args.model,
      ...(args.deck ? { deckId: args.deck } : {}),
      goldfishGames: args.goldfishGames,
      policyDir: data,
    });
    log.info(
      `cost estimate $${writer.costUsd().toFixed(2)} (the SDK's API-price figure; see docs/guide-notes.md)`,
    );
    return r.ok ? 0 : 1;
  } catch (e) {
    log.error(e instanceof Error ? e.message : String(e));
    return 1;
  }
}

function parse(argv: readonly string[]) {
  const { values } = parseArgs({
    args: argv.filter((a) => a !== "--"),
    strict: true,
    allowPositionals: false,
    options: {
      request: { type: "string" },
      data: { type: "string" },
      out: { type: "string" },
      deck: { type: "string" },
      model: { type: "string" },
      effort: { type: "string" },
      "goldfish-games": { type: "string" },
    },
  });
  const need = (k: "request" | "data" | "out"): string => {
    const v = values[k];
    if (!v) throw new UsageError(`--${k} is required`);
    return v;
  };
  const effort = (values.effort ?? DEFAULT_EFFORT) as Effort;
  if (!EFFORTS.includes(effort)) throw new UsageError(`--effort must be one of ${EFFORTS.join(", ")}`);
  const g = values["goldfish-games"];
  const goldfishGames = g === undefined ? DEFAULT_GOLDFISH_GAMES : Number(g);
  if (!Number.isInteger(goldfishGames) || goldfishGames < 1)
    throw new UsageError("--goldfish-games must be >= 1");
  return {
    request: need("request"),
    data: need("data"),
    out: need("out"),
    deck: values.deck,
    model: values.model ?? DEFAULT_MODEL,
    effort,
    goldfishGames,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2), {
    cwd: process.env.INIT_CWD ?? process.cwd(),
    out: (s) => process.stdout.write(`${s}\n`),
    err: (s) => process.stderr.write(`${s}\n`),
  });
}
