// T-115: Gate P7 verification (rows AI1, AI2) from the data branch and docs/forge-ai-notes.md. Plain JS, no repo
// imports. Prints markdown (the table of docs/gate-p7.md).
//
// Usage:
//   node scripts/gate/tune-gate.mjs [--ref origin/data | --data <dir>] [--notes docs/forge-ai-notes.md]
//     [--min-games 1000] [--out report.md] [--strict]
//
// Rows:
//   AI1  closed by the documented negative result: PASS only if the Decision section of the notes says STOP, else PENDING
//   AI2  at least one policy/<deckKey>.json is improved:true with a real held-out comparison: after beats before on
//        the objective, the 95% interval of the difference is below zero, the key turn is not later on average
//        (keyTurnDifference.mean <= 0) and heldOut.games >= min-games (1000). PENDING when no policy file exists.
// Exit: 0 unless --strict and a row FAILs (then 1); 2 on bad arguments or a data source that cannot be read.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const IS_MAIN = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
const POLICY_FILE = /^policy\/[^/]+\.json$/;
const num = (x, d = 3) => (Number.isFinite(x) ? (x >= 0 ? "+" : "") + x.toFixed(d) : "?");
const ci = (i, d = 3) => (i ? num(i.mean, d) + " (" + num(i.lo, d) + ".." + num(i.hi, d) + ")" : "?");

// ---- pure checks (exported for the test) ---------------------------------------------------------------------------

/** AI1: PASS only when the "## Decision" section of the notes says STOP. */
export function checkAI1(notesText) {
  const m = notesText ? /^##\s+Decision\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/m.exec(notesText) : null;
  if (m && /\bSTOP\b/.test(m[1])) {
    return {
      status: "PASS",
      detail: "closed by documented STOP, docs/forge-ai-notes.md",
    };
  }
  return { status: "PENDING", detail: "docs/forge-ai-notes.md has no Decision section saying STOP" };
}

/**
 * Why a policy file does not count (empty list = it counts). Mirrors core claimImprovement
 * (packages/core/src/sim/tune.ts): objective interval below zero, gain (-mean) >= objective.minEffect, key turn
 * mean <= 0. A disagreement with the file's own improved flag is named, in either direction.
 */
export function policyProblems(file, minGames = 1000) {
  if (file?.unreadable) return ["unreadable: " + file.unreadable];
  const h = file?.heldOut;
  if (!h || !h.before || !h.after || !h.difference || !h.keyTurnDifference) return ["no held-out comparison"];
  const out = [];
  const minEffect = file.objective?.minEffect;
  const hasMin = typeof minEffect === "number" && Number.isFinite(minEffect);
  if (!hasMin) out.push("objective.minEffect is missing");
  const gain = -h.difference.mean;
  const belowZero = h.difference.hi < 0;
  const enough = hasMin && gain >= minEffect;
  const keyOk = h.keyTurnDifference.mean <= 0;
  if (!belowZero) out.push("the 95% interval of the objective difference includes zero");
  if (hasMin && !enough) out.push("gain under minEffect (" + gain.toFixed(4) + " < " + minEffect + ")");
  if (!keyOk) out.push("the key turn is later on average");
  if (!(h.after.objective < h.before.objective)) out.push("after does not beat before on the objective");
  if (!(h.games >= minGames)) out.push("only " + h.games + " held-out games (need " + minGames + ")");
  if (hasMin) {
    const claim = belowZero && enough && keyOk;
    if (claim && file.improved !== true)
      out.push("file says improved " + file.improved + " but claimImprovement says true (disagreement)");
    if (!claim && file.improved === true)
      out.push("file says improved true but claimImprovement says false (disagreement)");
  }
  if (file.improved !== true && !out.some((p) => p.includes("disagreement")))
    out.push("improved is not true");
  return out;
}

/** AI2 over the parsed policy files. */
export function checkAI2(files, { minGames = 1000 } = {}) {
  if (files.length === 0)
    return { status: "PENDING", detail: "no policy file on the data branch yet (policy/*.json)" };
  const rows = files.map((f) => ({ f, problems: policyProblems(f, minGames) }));
  const good = rows.filter((r) => r.problems.length === 0);
  const lines = rows.map(({ f, problems }) => {
    const h = f.heldOut;
    return (
      "- " +
      (f.deck?.name ?? (f.unreadable ? "policy file" : "?")) +
      " (" +
      (f.deckKey ?? "?") +
      "): improved " +
      f.improved +
      "; objective " +
      ci(h?.difference) +
      "; key turn " +
      ci(h?.keyTurnDifference) +
      "; mana " +
      ci(h?.manaDifference, 2) +
      "; held-out games " +
      (h?.games ?? "?") +
      "; " +
      (problems.length === 0 ? "COUNTS" : "does not count: " + problems.join(", ")) +
      "; " +
      (h?.tradeOff ?? "no trade-off sentence")
    );
  });
  return {
    status: good.length > 0 ? "PASS" : "FAIL",
    detail:
      good.length > 0
        ? good.length +
          " of " +
          files.length +
          " tuned policies beat the default on held-out games (interval below zero, key turn not later, at least " +
          minGames +
          " games)"
        : "none of " + files.length + " policy files has a real held-out improvement",
    lines,
  };
}

export function renderReport(rows, overall) {
  const out = ["# Gate P7 (tuning)", "", "| Row | Status | Detail |", "| --- | --- | --- |"];
  for (const r of rows) out.push("| " + r.id + " | " + r.status + " | " + r.detail + " |");
  for (const r of rows) if (r.lines?.length) out.push("", "**" + r.id + "**", "", ...r.lines);
  out.push("", "Gate: " + overall);
  return out.join("\n");
}

export function overallStatus(rows) {
  if (rows.some((r) => r.status === "FAIL")) return "FAILED";
  if (rows.some((r) => r.status === "PENDING")) return "pending run";
  return "PASSED";
}

// ---- data access ---------------------------------------------------------------------------------------------------
function makeSource(opts) {
  if (opts.data) {
    if (!existsSync(opts.data) || !statSync(opts.data).isDirectory()) {
      throw new Error("--data " + opts.data + " is not a directory");
    }
    return {
      label: "directory " + opts.data,
      list: (dir) =>
        existsSync(join(opts.data, dir)) ? readdirSync(join(opts.data, dir)).map((n) => dir + "/" + n) : [],
      read: (p) => (existsSync(join(opts.data, p)) ? readFileSync(join(opts.data, p)) : null),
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

export function parseArgv(argv) {
  let explicitRef = false;
  const o = { ref: "origin/data", notes: join(REPO, "docs", "forge-ai-notes.md"), minGames: 1000 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--strict") o.strict = true;
    else if (
      ["--ref", "--data", "--notes", "--out", "--min-games"].includes(k) &&
      argv[i + 1] !== undefined
    ) {
      const v = argv[++i];
      if (k === "--ref") explicitRef = true;
      o[k.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = k === "--min-games" ? Number(v) : v;
    } else throw new Error("bad argument: " + k);
  }
  if (o.data && explicitRef) throw new Error("--ref and --data cannot be used together");
  if (!(Number.isFinite(o.minGames) && o.minGames >= 0)) throw new Error("--min-games must be a number >= 0");
  return o;
}

function main() {
  let opts;
  try {
    opts = parseArgv(process.argv.slice(2));
  } catch (e) {
    console.error(
      e.message +
        "\nusage: tune-gate.mjs [--ref r | --data dir] [--notes f.md] [--min-games n] [--out f.md] [--strict]",
    );
    process.exit(2);
  }
  let files;
  let source;
  try {
    source = makeSource(opts);
    files = source
      .list("policy")
      .filter((p) => POLICY_FILE.test(p))
      .sort()
      .map((p) => {
        try {
          return JSON.parse(source.read(p).toString("utf8"));
        } catch (e) {
          return { unreadable: p + " (" + e.message + ")" };
        }
      });
  } catch (e) {
    console.error("cannot read policy files: " + e.message);
    process.exit(2);
  }
  const notes = existsSync(opts.notes) ? readFileSync(opts.notes, "utf8") : null;
  const rows = [
    { id: "AI1", ...checkAI1(notes) },
    { id: "AI2", ...checkAI2(files, { minGames: opts.minGames }) },
  ];
  const overall = overallStatus(rows);
  const report = renderReport(rows, overall) + "\n\nData: " + source.label + "\n";
  console.log(report);
  for (const r of rows)
    console.log(
      r.status +
        " " +
        r.id +
        (r.id === "AI1" && r.status === "PASS"
          ? " (closed by documented STOP, docs/forge-ai-notes.md)"
          : ": " + r.detail),
    );
  if (opts.out) writeFileSync(opts.out, report);
  if (opts.strict && overall === "FAILED") process.exit(1);
}

if (IS_MAIN) main();
