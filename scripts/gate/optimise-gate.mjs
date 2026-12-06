// T-099: Gate P5 verification (F12, F13) from the optimiser's real data on the `data` branch. The verdicts are
// recomputed with the repo's own code (core `judge` and `checkGuide`); nothing is hand-rolled. Prints markdown (the
// table of docs/gate-p5.md). Until a real optimise run exists the rows print PENDING and the exit code is 0.
//
// Usage:
//   node scripts/gate/optimise-gate.mjs [--ref origin/data | --data <dir>] [--request <file>] [--experiment id]
//     [--min-games n] [--alpha 0.05] [--out report.md] [--strict]
//
// Data: by default `git cat-file origin/data:<path>` (run `git fetch origin data --depth 1` first); --data reads the
// same layout from a directory. --request is the request JSON the guides were written from (guide.yml input,
// same format as forge-nightly): with it every guide is re-checked against its full deck with checkGuide.
// Without it a guide is checked as far as the file allows (see checkOneGuide).
//
// Rows (docs/PLAN.md F12, F13, T-099):
//   F12  at least one variant is "better" than its baseline at Holm-adjusted p < alpha (core judge)
//   F13  every guide passes the card-name check
// Exit: 0 unless --strict and a row FAILs (then 1); 2 on bad arguments or a data source that cannot be read.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const SELF = fileURLToPath(import.meta.url);
const REPO = join(dirname(SELF), "..", "..");
const IS_MAIN = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

// The repo's modules are TypeScript: run again with type transforms on (the same trick as forge-gate.mjs).
if (IS_MAIN && !process.execArgv.includes("--experimental-transform-types")) {
  const res = spawnSync(
    process.execPath,
    ["--experimental-transform-types", "--no-warnings", SELF, ...process.argv.slice(2)],
    { stdio: "inherit" },
  );
  process.exit(res.status ?? 1);
}

const { judge, checkGuide, normaliseCardName } = await import("../../packages/core/src/index.ts");
// The optimiser page's own design (budget one night, minEffect 0.05, 8 seats), so the gate waits for the same
// requiredGamesPerArm the page shows.
const { designFor } = await import("../../apps/web/src/lib/optimise/model.ts");

/** Games per arm the page's design needs for these deck keys (baseline first), from core designExperiment. */
export const requiredGamesFor = (keys) => designFor(keys, null)?.requiredGamesPerArm ?? 0;

const TOTALS = "forge/optimise-totals.json.gz";
const BRACKET = /\[\[([^\]]*)\]\]/g;
const pct = (x, d = 1) => (x * 100).toFixed(d) + "%";
const NIGHT_FILE = /^forge\/optimise-\d{4}-\d{2}-\d{2}-[^/]+\.json\.gz$/;

// ---- pure checks (exported for the test) -----------------------------------------------------------------------

/**
 * F12 from the published files. `totals` is optimise-totals.json.gz (or null), `runs` the parsed
 * optimise-<date>-<experiment>.json.gz night files. Experiments are grouped by experiment id; only runs the totals
 * hold count (inTotals !== false). minGames per experiment = max(the games the runs planned per arm, the design's
 * requiredGamesPerArm for the experiment's decks), so nothing is judged before the full design is in; --min-games
 * overrides it. `experiment` (id or unique prefix) judges only that experiment. With several experiments judged
 * no correction is applied across them: each is judged on its own (Holm over its own variants) and the row is
 * PASS when any one has a better variant.
 */
export function checkF12(totals, runs, { alpha = 0.05, minGames, experiment } = {}) {
  if (!totals || !Array.isArray(totals.counts) || runs.length === 0) {
    return {
      status: "PENDING",
      detail: "no optimise run on the data branch yet (forge/optimise-totals.json.gz)",
    };
  }
  const held = new Set(totals.nights ?? []);
  const byExp = new Map();
  const covered = new Set();
  for (const r of runs) {
    if (r.inTotals === false || !held.has(r.date + "/" + r.experiment)) continue;
    covered.add(r.date + "/" + r.experiment);
    const e = byExp.get(r.experiment) ?? {
      baseline: r.baseline,
      arms: r.arms,
      planned: 0,
      complete: 0,
      runs: 0,
    };
    e.planned += r.groups.planned * r.gamesPerPod;
    e.complete += r.groups.complete * r.gamesPerPod;
    e.runs += 1;
    byExp.set(r.experiment, e);
  }
  const warnings = [...held]
    .filter((n) => !covered.has(n) && (!experiment || n.split("/")[1]?.startsWith(experiment)))
    .map(
      (n) =>
        "- WARNING: " +
        n +
        " is in the totals but has no night file with inTotals true, so its planned games are unknown (the design's requirement still applies)",
    );
  if (byExp.size === 0) {
    return { status: "PENDING", detail: "optimise files exist but none of their runs is in the totals" };
  }
  let ids = [...byExp.keys()].sort();
  if (experiment) {
    ids = ids.filter((id) => id.startsWith(experiment));
    if (ids.length !== 1) {
      return {
        status: "FAIL",
        detail:
          ids.length === 0
            ? "no experiment " + experiment + " in the totals (have: " + [...byExp.keys()].join(", ") + ")"
            : "--experiment " + experiment + " matches " + ids.length + " experiments; give more of the id",
      };
    }
  }
  const countsOf = new Map(totals.counts.map((c) => [c.key, c]));
  const rows = [];
  let anyBetter = false;
  for (const id of ids) {
    const e = byExp.get(id);
    const base = countsOf.get(e.baseline);
    const variantKeys = e.arms.filter((a) => a.role === "variant").map((a) => a.key);
    const missing = [e.baseline, ...variantKeys].filter((k) => !countsOf.has(k));
    if (!base || variantKeys.length === 0 || missing.length > 0) {
      rows.push({
        experiment: id,
        error:
          "counts missing from the totals for " +
          (missing.map((k) => k.slice(0, 8)).join(", ") || "its variants"),
      });
      continue;
    }
    const required = requiredGamesFor([e.baseline, ...variantKeys]);
    const j = judge({
      baseline: base,
      variants: variantKeys.map((k) => countsOf.get(k)),
      alpha,
      minGames: minGames ?? Math.max(e.planned, required),
    });
    if (j.variants.some((v) => v.verdict === "better")) anyBetter = true;
    rows.push({
      experiment: id,
      planned: e.planned,
      required,
      complete: e.complete,
      runs: e.runs,
      judgement: j,
    });
  }
  const lines = rows.map((r) => {
    if (r.error) return "- " + r.experiment.slice(0, 8) + ": ERROR " + r.error;
    const b = r.judgement.baseline;
    const vs = r.judgement.variants
      .map(
        (v) =>
          v.key.slice(0, 8) +
          " " +
          pct(v.winRate.p) +
          " (" +
          v.wins +
          "/" +
          v.games +
          ", diff " +
          pct(v.diff) +
          ", adjusted p " +
          v.adjustedP.toPrecision(2) +
          ", " +
          v.verdict +
          ")",
      )
      .join("; ");
    return (
      "- " +
      r.experiment.slice(0, 8) +
      ": baseline " +
      b.key.slice(0, 8) +
      " " +
      pct(b.winRate.p) +
      " (" +
      b.wins +
      "/" +
      b.games +
      "); needs " +
      r.judgement.minGames +
      " games per arm (planned " +
      r.planned +
      ", design " +
      r.required +
      "), complete " +
      r.complete +
      "; " +
      vs
    );
  });
  if (rows.length > 1) {
    lines.push(
      "- NOTE: " +
        rows.length +
        " experiments judged, each on its own; no correction across experiments. Use --experiment <id> to judge one.",
    );
  }
  lines.push(...warnings);
  const hasError = rows.some((r) => r.error);
  const verdicts = rows.flatMap((r) => r.judgement?.variants ?? []);
  const unfinished = verdicts.length > 0 && verdicts.every((v) => !v.complete);
  const status = hasError ? "FAIL" : anyBetter ? "PASS" : "FAIL";
  return {
    status,
    detail: hasError
      ? "an experiment has decks missing from the totals"
      : anyBetter
        ? "at least one variant is better than its baseline at adjusted p < " + alpha
        : unfinished
          ? "no verdict yet: no variant has the games the full design needs (run the experiment again)"
          : "no variant is better than its baseline at adjusted p < " + alpha,
    lines,
  };
}

/** Every [[Card Name]] in a guide's strings (the card-name check works on these). */
export function bracketNames(guide) {
  const out = [];
  const walk = (v) => {
    if (typeof v === "string") for (const m of v.matchAll(BRACKET)) out.push(m[1] ?? "");
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(guide);
  return out;
}

/**
 * One guide file against the card list. With the deck (resolved from --request, matched by deckKey) it is the
 * full core `checkGuide`: names, cards in the deck, card count, colour identity, commanders. Without the deck it
 * is what the file allows: the check the writer recorded must be ok, every [[name]] in the text and every card
 * the check recorded must be a real card name.
 */
export function checkOneGuide(file, oracleNames, deck) {
  if (!file || typeof file !== "object" || !file.guide)
    return { ok: false, mode: "none", problems: ["not a guide file"] };
  if (deck) {
    const r = checkGuide(file.guide, deck, oracleNames);
    return { ok: r.ok, mode: "full", problems: (r.issues ?? []).map((i) => i.code + ": " + i.message) };
  }
  const known = new Set([...oracleNames].map(normaliseCardName));
  const problems = [];
  if (!file.check || file.check.ok !== true) problems.push("the recorded check is not ok");
  for (const n of [...bracketNames(file.guide), ...(file.check?.cards ?? [])]) {
    if (!known.has(normaliseCardName(n))) problems.push('"' + n + '" is not a card name');
  }
  return { ok: problems.length === 0, mode: "recorded", problems: [...new Set(problems)] };
}

/** F13 over every guide file; `decks` maps deckKey (or deckId) to a resolved CommanderDeckInput. */
export function checkF13(guides, oracleNames, decks = new Map()) {
  if (guides.length === 0)
    return { status: "PENDING", detail: "no guide on the data branch yet (guide/*.json)" };
  const results = guides.map((g) => ({
    name: g.deckName ?? g.deckKey ?? "?",
    ...checkOneGuide(g, oracleNames, decks.get(g.deckKey) ?? decks.get(g.deckId)),
  }));
  const failed = results.filter((r) => !r.ok);
  const full = results.filter((r) => r.mode === "full").length;
  return {
    status: failed.length === 0 ? "PASS" : "FAIL",
    partial: failed.length === 0 && full < results.length,
    detail: `${
      failed.length === 0 && full < results.length
        ? "PARTIAL, only card names were checked for the guides without a deck (pass --request for the real gate): "
        : ""
    }${results.length - failed.length} of ${results.length} guides pass (${full} checked against the full deck, ${results.length - full} from the file alone)`,
    lines: failed.map((r) => "- " + r.name + ": " + r.problems.slice(0, 5).join("; ")),
  };
}

export function renderReport(rows, overall) {
  const out = ["# Gate P5 (optimise)", "", "| Row | Status | Detail |", "| --- | --- | --- |"];
  for (const r of rows) out.push("| " + r.id + " | " + r.status + " | " + r.detail + " |");
  for (const r of rows) if (r.lines?.length) out.push("", "**" + r.id + "**", "", ...r.lines);
  out.push("", "Gate: " + overall);
  return out.join("\n");
}

export function overallStatus(rows) {
  if (rows.some((r) => r.status === "FAIL")) return "FAILED";
  if (rows.some((r) => r.status === "PENDING")) return "pending run";
  return rows.some((r) => r.partial) ? "PASSED (partial: F13 checked card names only)" : "PASSED";
}

// ---- data access ---------------------------------------------------------------------------------------------
function makeSource(opts) {
  if (opts.data) {
    if (!existsSync(opts.data) || !statSync(opts.data).isDirectory()) {
      throw new Error("--data " + opts.data + " is not a directory");
    }
    const walk = (rel) =>
      readdirSync(join(opts.data, rel)).flatMap((n) => {
        const r = rel + "/" + n;
        return statSync(join(opts.data, r)).isDirectory() ? walk(r) : [r];
      });
    return {
      label: "directory " + opts.data,
      read: (p) => (existsSync(join(opts.data, p)) ? readFileSync(join(opts.data, p)) : null),
      list: (dir) => (existsSync(join(opts.data, dir)) ? walk(dir) : []),
    };
  }
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", opts.ref + "^{commit}"], {
      cwd: REPO,
      stdio: "ignore",
    });
  } catch {
    throw new Error(
      opts.ref + " is not a git ref here (run: git fetch origin data --depth 1, or use --data <dir>)",
    );
  }
  const git = (args) => {
    try {
      return execFileSync("git", args, {
        cwd: REPO,
        maxBuffer: 1 << 30,
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      return null;
    }
  };
  return {
    label: "git ref " + opts.ref,
    read: (p) => git(["show", opts.ref + ":" + p]),
    list: (dir) =>
      (git(["ls-tree", "-r", "--name-only", opts.ref, dir + "/"])?.toString("utf8") ?? "")
        .split("\n")
        .filter(Boolean),
  };
}
const parseJson = (buf, gz) => JSON.parse((gz ? gunzipSync(buf) : buf).toString("utf8"));

export function parseArgv(argv) {
  const o = { ref: "origin/data", alpha: 0.05 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--strict") o.strict = true;
    else if (
      ["--ref", "--data", "--request", "--out", "--min-games", "--alpha", "--experiment"].includes(k) &&
      argv[i + 1] !== undefined
    ) {
      const v = argv[++i];
      o[k.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] =
        k === "--min-games" || k === "--alpha" ? Number(v) : v;
    } else throw new Error("bad argument: " + k);
  }
  if (o.minGames !== undefined && !(Number.isFinite(o.minGames) && o.minGames >= 0)) {
    throw new Error("--min-games must be a number >= 0");
  }
  if (!(o.alpha > 0 && o.alpha < 1)) throw new Error("--alpha must be a number between 0 and 1");
  return o;
}

async function main() {
  let opts;
  try {
    opts = parseArgv(process.argv.slice(2));
  } catch (e) {
    console.error(
      e.message +
        "\nusage: optimise-gate.mjs [--ref r | --data dir] [--request f.json] [--experiment id] [--min-games n] [--alpha p] [--out f.md] [--strict]",
    );
    process.exit(2);
  }
  let source;
  try {
    source = makeSource(opts);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const totalsBuf = source.read(TOTALS);
  const totals = totalsBuf ? parseJson(totalsBuf, true) : null;
  const runs = source
    .list("forge")
    .filter((p) => NIGHT_FILE.test(p))
    .map((p) => parseJson(source.read(p), true));
  const guides = source
    .list("guide")
    .filter((p) => p.endsWith(".json"))
    .map((p) => parseJson(source.read(p), false));

  const cardsBuf = source.read("cards.json.gz");
  const cards = cardsBuf ? parseJson(cardsBuf, true) : null;
  const oracleNames = cards ? cards.map((c) => c.name) : [];

  const decks = new Map();
  if (opts.request && cards) {
    const { parseRequest } = await import("../../packages/forge-runner/src/run/plan.ts");
    const { resolveDeck } = await import("../../packages/guide/src/deck.ts");
    const byOid = new Map(cards.map((c) => [c.oid, c]));
    const req = parseRequest(JSON.parse(readFileSync(opts.request, "utf8")));
    for (const d of req.gauntlet.decks) {
      const r = resolveDeck(d, byOid);
      decks.set(r.key, r.input);
      decks.set(r.id, r.input);
    }
  }

  const f12 = {
    id: "F12",
    ...checkF12(totals, runs, { alpha: opts.alpha, minGames: opts.minGames, experiment: opts.experiment }),
  };
  const f13 =
    guides.length > 0 && !cards
      ? {
          id: "F13",
          status: "FAIL",
          detail: "guides exist but cards.json.gz is missing on the data branch, so names cannot be checked",
        }
      : { id: "F13", ...checkF13(guides, oracleNames, decks) };
  const rows = [f12, f13];
  const overall = overallStatus(rows);
  const report = renderReport(rows, overall) + "\n\nData: " + source.label + "\n";
  console.log(report);
  for (const r of rows)
    console.log(r.status + " " + r.id + (r.partial ? " (names only)" : "") + ": " + r.detail);
  const pending = rows.filter((r) => r.status === "PENDING").map((r) => r.id);
  if (overall === "pending run")
    console.log(
      "Gate status: pending run (" + pending.join(", ") + " waiting for real data; see docs/gate-p5.md).",
    );
  if (opts.out) writeFileSync(opts.out, report);
  if (opts.strict && overall === "FAILED") process.exit(1);
}

if (IS_MAIN) await main();
