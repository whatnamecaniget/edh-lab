// Goldfish play-policy search (T-113), run by .github/workflows/policy-tune.yml (Actions only).
// For every deck of a request (the forge-nightly format, copied from the app), searches the goldfish
// engine's play policy (core tunePolicy: random search and local refinement on selection games, a prune with
// a margin on separate ablation games) and writes <out>/policy/<deckKey>.json with the default and the tuned
// policy compared on held-out games only (objective, key turn and mana spent, each with its interval).
//
// Usage: node --experimental-transform-types --no-warnings scripts/tune/tune.mjs \
//          --request <file> --data <dir> --out <dir> [--deck <id>] [--summary <file>]
//          [--seed 1] [--candidates 40] [--select-games 1000] [--refine-games 3000] [--refine-rounds 10]
//          [--ablation-games 3000] [--prune-margin 2] [--held-out-games 10000] [--min-effect 0.02]
//          [--max-turns 10] [--opponents 1|3] [--mana-weight 0.05]
// The same --seed replays the same held-out games: give every run its own seed (the workflow uses the run id).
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
      "ablation-games": { type: "string" },
      "prune-margin": { type: "string" },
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
  const pruneMargin =
    values["prune-margin"] === undefined ? DEFAULT_TUNE.pruneMargin : Number(values["prune-margin"]);
  if (!Number.isFinite(pruneMargin) || pruneMargin < 0)
    throw new Error("--prune-margin must be a number >= 0");
  const maxTurns = intArg(values, "max-turns", 10, 1);
  if (maxTurns > 20) throw new Error("--max-turns must be at most 20");
  return {
    request: values.request,
    data: values.data,
    out: values.out,
    deck: values.deck || undefined,
    summary: values.summary || undefined,
    config: {
      // Run ids exceed 32 bits: the seed is reduced to 32 bits (recorded as search.seed in every file).
      seed: intArg(values, "seed", DEFAULT_TUNE.seed, 0) % 0x100000000,
      candidates: intArg(values, "candidates", DEFAULT_TUNE.candidates, 0),
      selectGames: intArg(values, "select-games", DEFAULT_TUNE.selectGames, 1),
      refineGames: intArg(values, "refine-games", DEFAULT_TUNE.refineGames, 1),
      refineRounds: intArg(values, "refine-rounds", DEFAULT_TUNE.refineRounds, 0),
      ablationGames: intArg(values, "ablation-games", DEFAULT_TUNE.ablationGames, 2),
      pruneMargin,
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

const ci = (i, d) => `${fmt(i.mean, d)} (95% CI ${fmt(i.lo, d)} to ${fmt(i.hi, d)})`;

/** Why the published policy is the tuned or the default one, in one sentence. */
export function verdict(result) {
  const h = result.heldOut;
  if (result.improved) {
    return `Tuned policy published: on held-out games the objective improved by ${fmt(-h.difference.mean, 3)} (whole interval below zero, at least ${result.objective.minEffect}) and the key turn is not later (${fmt(h.keyTurnDifference.mean, 3)} turns).`;
  }
  if (result.changed.length === 0) return "Default policy published: the search kept no change.";
  const why = [];
  if (!(h.difference.hi < 0)) why.push("the objective interval is not below zero");
  else if (-h.difference.mean < result.objective.minEffect)
    why.push(`the gain is under ${result.objective.minEffect}`);
  if (h.keyTurnDifference.mean > 0) why.push("the key turn is later on average");
  return `Default policy published: ${why.join(" and ")} on held-out games.`;
}

/** The policy file for one deck (what policy/<deckKey>.json holds). */
export function policyFile(resolved, compiled, result, now, options = {}) {
  return {
    schema: POLICY_SCHEMA,
    deckKey: resolved.key,
    deck: { id: resolved.id, name: resolved.name, commanders: resolved.facts.commanders },
    generatedAt: now.toISOString(),
    options: { maxTurns: result.objective.maxTurns, opponents: options.opponents ?? 1 },
    coverage: {
      modelled: compiled.coverage.modelled,
      textOnly: compiled.coverage.textOnly,
      unmodelled: compiled.coverage.unmodelled.length,
      combos: compiled.combos.length,
    },
    rules: describePolicy(result.policy),
    verdict: verdict(result),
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
    `Held-out games: ${h.games} per policy (seeds never used by the search or the prune; ${file.search.tried} policies tried; seed ${file.search.seed}).`,
    `Fields changed after the prune: ${file.changed.length ? file.changed.join(", ") : "none"}; pruned on ablation games: ${file.search.pruned.length ? file.search.pruned.join(", ") : "none"}.`,
    "",
    "| | default | tuned |",
    "|---|---|---|",
    `| plan online (median) | ${turn(h.before.keyTurn.median)} | ${turn(h.after.keyTurn.median)} |`,
    `| plan online (mean turn) | ${fmt(h.before.keyTurn.mean)} | ${fmt(h.after.keyTurn.mean)} |`,
    `| mana spent per game | ${fmt(h.before.manaSpent, 1)} | ${fmt(h.after.manaSpent, 1)} |`,
    `| objective (lower is better) | ${fmt(h.before.objective, 3)} | ${fmt(h.after.objective, 3)} |`,
    "",
    `Tuned − default per game: objective ${ci(d, 3)}; key turn ${ci(h.keyTurnDifference, 3)}; mana spent ${ci(h.manaDifference, 2)}.`,
    "",
    h.tradeOff,
    "",
    file.verdict,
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
      const file = policyFile(resolved, compiled, result, io.now(), args.config.options);
      writeFileSync(join(dir, `${resolved.key}.json`), `${JSON.stringify(file)}\n`);
      io.out(
        `${resolved.name} (${resolved.key}): ${result.improved ? "improved" : "default kept"}; objective ${ci(result.heldOut.difference, 3)}; key turn ${ci(result.heldOut.keyTurnDifference, 3)}; mana ${ci(result.heldOut.manaDifference, 2)}; kept ${result.changed.length} field(s) [${result.changed.join(", ")}], pruned ${result.search.pruned.length}; ${result.search.tried} policies tried in ${seconds.toFixed(1)} s`,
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
