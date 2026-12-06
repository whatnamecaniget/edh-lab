// Goldfish play-policy search (T-113), run by .github/workflows/policy-tune.yml (Actions only).
// For every deck of a request (the forge-nightly format, copied from the app), searches the goldfish
// engine's play policy (core tunePolicy: random search, local refinement, pruning, on selection games) and
// writes <out>/policy/<deckKey>.json with the default and the tuned policy compared on held-out games only.
//
// Usage: node --experimental-transform-types --no-warnings scripts/tune/tune.mjs \
//          --request <file> --data <dir> --out <dir> [--deck <id>] [--summary <file>]
//          [--seed 1] [--candidates 40] [--select-games 1000] [--refine-games 3000]
//          [--refine-rounds 10] [--held-out-games 10000] [--min-effect 0.02] [--max-turns 10] [--opponents 1|3]
//          [--mana-weight 0.01]
// --data is a checkout of the data branch: cards.json.gz (required), roles.json and combos.json.gz (optional).
// Exit 0 when every deck was written, 1 when one failed (the others are still written), 2 on bad arguments.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { gunzipSync } from "node:zlib";
import { compileDeck, DEFAULT_TUNE, describePolicy, tunePolicy } from "../../packages/core/src/index.ts";
import { parseRequest } from "../../packages/forge-runner/src/run/plan.ts";
import { resolveDeck } from "../../packages/guide/src/deck.ts";

export const POLICY_SCHEMA = 1;

const readJson = (path) => {
  const buf = readFileSync(path);
  return JSON.parse((path.endsWith(".gz") ? gunzipSync(buf) : buf).toString("utf8"));
};

function intArg(values, name, fallback, min) {
  const v = values[name];
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw new Error(`--${name} must be a whole number >= ${min}`);
  return n;
}

function parse(argv) {
  const { values } = parseArgs({
    args: argv.filter((a) => a !== "--"),
    strict: true,
    allowPositionals: false,
    options: {
      request: { type: "string" },
      data: { type: "string" },
      out: { type: "string" },
      deck: { type: "string" },
      summary: { type: "string" },
      seed: { type: "string" },
      candidates: { type: "string" },
      "select-games": { type: "string" },
      "refine-games": { type: "string" },
      "refine-rounds": { type: "string" },
      "held-out-games": { type: "string" },
      "max-turns": { type: "string" },
      opponents: { type: "string" },
      "mana-weight": { type: "string" },
      "min-effect": { type: "string" },
    },
  });
  for (const k of ["request", "data", "out"]) if (!values[k]) throw new Error(`--${k} is required`);
  const opponents = intArg(values, "opponents", 1, 1);
  if (opponents !== 1 && opponents !== 3) throw new Error("--opponents must be 1 or 3");
  const manaWeight =
    values["mana-weight"] === undefined ? DEFAULT_TUNE.objective.manaWeight : Number(values["mana-weight"]);
  if (!Number.isFinite(manaWeight) || manaWeight < 0) throw new Error("--mana-weight must be a number >= 0");
  const minEffect =
    values["min-effect"] === undefined ? DEFAULT_TUNE.minEffect : Number(values["min-effect"]);
  if (!Number.isFinite(minEffect) || minEffect < 0) throw new Error("--min-effect must be a number >= 0");
  const maxTurns = intArg(values, "max-turns", 10, 1);
  if (maxTurns > 20) throw new Error("--max-turns must be at most 20");
  return {
    request: values.request,
    data: values.data,
    out: values.out,
    deck: values.deck || undefined,
    summary: values.summary || undefined,
    config: {
      seed: intArg(values, "seed", DEFAULT_TUNE.seed, 0),
      candidates: intArg(values, "candidates", DEFAULT_TUNE.candidates, 0),
      selectGames: intArg(values, "select-games", DEFAULT_TUNE.selectGames, 1),
      refineGames: intArg(values, "refine-games", DEFAULT_TUNE.refineGames, 1),
      refineRounds: intArg(values, "refine-rounds", DEFAULT_TUNE.refineRounds, 0),
      heldOutGames: intArg(values, "held-out-games", DEFAULT_TUNE.heldOutGames, 2),
      minEffect,
      objective: { manaWeight },
      options: { maxTurns, opponents },
    },
  };
}

const fmt = (x, d = 2) =>
  x === null || x === undefined ? "never" : typeof x === "number" ? x.toFixed(d) : String(x);
const turn = (t) => (t === null ? "not within the turns played" : `turn ${t}`);

/** The policy file for one deck (what policy/<deckKey>.json holds). */
export function policyFile(resolved, compiled, result, now) {
  return {
    schema: POLICY_SCHEMA,
    deckKey: resolved.key,
    deck: { id: resolved.id, name: resolved.name, commanders: resolved.facts.commanders },
    generatedAt: now.toISOString(),
    coverage: {
      modelled: compiled.coverage.modelled,
      textOnly: compiled.coverage.textOnly,
      unmodelled: compiled.coverage.unmodelled.length,
      combos: compiled.combos.length,
    },
    rules: describePolicy(result.policy),
    ...result,
  };
}

/** Markdown lines for the run summary. */
export function summaryLines(file) {
  const h = file.heldOut;
  const d = h.difference;
  return [
    `### ${file.deck.name} (${file.deckKey})`,
    "",
    `Held-out games: ${h.games} per policy (seeds never used by the search; ${file.search.tried} policies tried).`,
    "",
    "| | default | tuned |",
    "|---|---|---|",
    `| plan online (median) | ${turn(h.before.keyTurn.median)} | ${turn(h.after.keyTurn.median)} |`,
    `| plan online (mean turn) | ${fmt(h.before.keyTurn.mean)} | ${fmt(h.after.keyTurn.mean)} |`,
    `| mana spent per game | ${fmt(h.before.manaSpent, 1)} | ${fmt(h.after.manaSpent, 1)} |`,
    `| objective (lower is better) | ${fmt(h.before.objective, 3)} | ${fmt(h.after.objective, 3)} |`,
    "",
    `Difference tuned − default: ${fmt(d.mean, 3)} (95% CI ${fmt(d.lo, 3)} to ${fmt(d.hi, 3)}). ${
      file.improved
        ? `Improved: the tuned policy is published (changed: ${file.changed.join(", ")}).`
        : "No improvement shown on held-out games: the default policy is published."
    }`,
    "",
  ];
}

export async function main(argv, io = { out: console.log, err: console.error, now: () => new Date() }) {
  let args;
  try {
    args = parse(argv);
  } catch (e) {
    io.err(e instanceof Error ? e.message : String(e));
    return 2;
  }
  const at = (p) => resolve(p);
  let request;
  let cards;
  let roles;
  let combos = [];
  try {
    request = parseRequest(readJson(at(args.request)));
    const data = at(args.data);
    const list = readJson(join(data, "cards.json.gz"));
    if (!Array.isArray(list) || list.length === 0) throw new Error("cards.json.gz has no cards");
    cards = new Map(list.map((c) => [c.oid, c]));
    if (existsSync(join(data, "roles.json"))) roles = readJson(join(data, "roles.json"));
    else io.out("roles.json: not on data, profiling from Oracle text and hand models only");
    if (existsSync(join(data, "combos.json.gz"))) combos = readJson(join(data, "combos.json.gz"));
    else io.out("combos.json.gz: not on data, tuning without combos");
  } catch (e) {
    io.err(`error: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
  const decks = request.gauntlet.decks.filter((d) => !args.deck || d.id === args.deck);
  if (decks.length === 0) {
    io.err(`error: no deck ${args.deck ? `with id ${args.deck} ` : ""}in the request`);
    return 1;
  }
  const dir = join(at(args.out), "policy");
  mkdirSync(dir, { recursive: true });
  const summary = ["## Goldfish play-policy search", ""];
  let failed = 0;
  for (const deck of decks) {
    try {
      const resolved = resolveDeck(deck, cards);
      const compiled = compileDeck(resolved.input, { ...(roles ? { roles } : {}), combos });
      const t0 = performance.now();
      const result = tunePolicy(compiled, args.config);
      const seconds = (performance.now() - t0) / 1000;
      const file = policyFile(resolved, compiled, result, io.now());
      writeFileSync(join(dir, `${resolved.key}.json`), `${JSON.stringify(file)}\n`);
      io.out(
        `${resolved.name} (${resolved.key}): ${result.improved ? "improved" : "default kept"}; held-out difference ${fmt(result.heldOut.difference.mean, 3)} [${fmt(result.heldOut.difference.lo, 3)}, ${fmt(result.heldOut.difference.hi, 3)}]; ${result.search.tried} policies tried in ${seconds.toFixed(1)} s`,
      );
      summary.push(...summaryLines(file));
    } catch (e) {
      failed++;
      const msg = `deck ${deck.id} (${deck.name}): ${e instanceof Error ? e.message : String(e)}`;
      io.err(`error: ${msg}`);
      summary.push(`### ${deck.name}`, "", `Failed: ${msg}`, "");
    }
  }
  if (args.summary) appendFileSync(args.summary, `${summary.join("\n")}\n`);
  return failed > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
