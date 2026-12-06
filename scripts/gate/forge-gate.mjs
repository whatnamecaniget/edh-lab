// T-082: Gate P4 verification (F9 to F11, calibration, unknown cards) from the real nightly data on the `data`
// branch. Every number is recomputed with the repo's own code (core gauntlet/matchup, forge-runner parser and
// calibration, the web replay loader); nothing is hand-rolled. Prints markdown (the tables of docs/gate-p4.md)
// and, with --strict, exits 1 when a row fails (default: exit 0, the verdict is in the output).
//
// Usage:
//   node scripts/gate/forge-gate.mjs [--ref origin/data | --data <dir>] [--seed 20261205] [--replays 5]
//     [--out report.md] [--skip-recalibrate] [--offline] [--strict]
//
// Data: by default `git cat-file origin/data:<path>` (run `git fetch origin data --depth 1` first); `--data <dir>`
// reads the same layout from a directory instead (an extracted `data` branch). `--offline` skips the `gh` calls
// that re-read the run times; the recorded values below are used then.
//
// Rows (docs/PLAN.md F9 to F11, T-082):
//   1 F9    >= 2,000 games in one nightly within free Actions limits, win rates with intervals per archetype
//   2 F10   every claim of sample matchup reports has evidence that resolves in the data
//   3 F11   N random nightly replays open with the web loader and play to the end; end reason and winner agree
//   4 CAL   calibration pooled verdict is within tolerance (re-run from the raw logs and compared)
//   5 UNK   unknown cards < 2% of the archetype cards
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

// The repo's modules are TypeScript: run again with type transforms on (calibrate.mjs and goldfish-bench.mjs
// take the flag on their command line; the card command is plain `node scripts/gate/forge-gate.mjs`).
if (!process.execArgv.includes("--experimental-transform-types")) {
  const res = spawnSync(
    process.execPath,
    [
      "--experimental-transform-types",
      "--no-warnings",
      fileURLToPath(import.meta.url),
      ...process.argv.slice(2),
    ],
    { stdio: "inherit" },
  );
  process.exit(res.status ?? 1);
}

const core = await import("../../packages/core/src/index.ts");
const { parseSimOutput } = await import("../../packages/forge-runner/src/parse/index.ts");
const web = await import("../../apps/web/src/lib/forge/replay.ts");
const {
  buildMatchupReport,
  compareToBaseline,
  deckFeatures,
  mergeResults,
  OTHER_WINNERS,
  reportProblems,
  seatBias,
  TERM_NAMES,
  winRate,
} = core;
const { atEnd } = web;

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");

// ---- facts recorded from GitHub -------------------------------------------------------------------------------
// The run ids and minutes are read with `gh` (the run of the night's date, see ghFacts). These pinned values are
// the fallback: used with --offline and when gh cannot answer.
const NIGHTLY_RUN = {
  id: "47574133622",
  workflow: "forge-nightly (workflow_dispatch)",
  // 2026-12-05 21:57:58Z to 23:40:42Z; 16 jobs: plan, 14 shards, publish; sum of the jobs' own durations.
  wallMinutes: 102.7,
  jobMinutes: 1328.9,
  jobs: 16,
};
const CALIBRATION_RUN = {
  id: "47571615299",
  workflow: "forge-calibrate (workflow_dispatch)",
  wallMinutes: 0,
  jobMinutes: 524.3,
  jobs: 8,
};
const REPO_SLUG = "whatnamecaniget/edh-lab";
/** GitHub's documented limits for standard runners in a public repo (free): job time and concurrent jobs. */
const LIMITS = { jobHours: 6, concurrentJobs: 20 };

const GATE = { games: 2000, unknownShare: 0.02 };

// ---- arguments ------------------------------------------------------------------------------------------------
function parseArgs(argv) {
  const o = { ref: "origin/data", seed: 20261205, replays: 5 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--skip-recalibrate") o.skipRecalibrate = true;
    else if (k === "--strict") o.strict = true;
    else if (k === "--offline") o.offline = true;
    else if (["--ref", "--data", "--seed", "--replays", "--out"].includes(k) && argv[i + 1] !== undefined) {
      o[k.slice(2)] = k === "--seed" || k === "--replays" ? Number(argv[++i]) : argv[++i];
    } else {
      console.error(
        `bad argument: ${k}\nusage: forge-gate.mjs [--ref r | --data dir] [--seed n] [--replays n] [--out f.md] [--skip-recalibrate] [--offline] [--strict]`,
      );
      process.exit(2);
    }
  }
  return o;
}
const opts = parseArgs(process.argv.slice(2));

// ---- data access ----------------------------------------------------------------------------------------------
function gitBatch(ref, paths) {
  if (paths.length === 0) return [];
  const out = execFileSync("git", ["cat-file", "--batch"], {
    input: `${paths.map((p) => `${ref}:${p}`).join("\n")}\n`,
    maxBuffer: 1 << 30,
    cwd: REPO,
  });
  const bufs = [];
  let at = 0;
  for (const p of paths) {
    const eol = out.indexOf(0x0a, at);
    const head = out.subarray(at, eol).toString("utf8");
    const m = /^\S+ blob (\d+)$/.exec(head);
    if (!m) {
      throw new Error(
        `${ref}:${p} is not on the data branch (${head}). Run: git fetch origin data --depth 1`,
      );
    }
    const size = Number(m[1]);
    bufs.push(out.subarray(eol + 1, eol + 1 + size));
    at = eol + 1 + size + 1;
  }
  return bufs;
}

function listDir(root, prefix) {
  const out = [];
  const walk = (rel) => {
    for (const name of readdirSync(join(root, rel))) {
      const r = `${rel}/${name}`;
      if (statSync(join(root, r)).isDirectory()) walk(r);
      else out.push(r);
    }
  };
  walk(prefix.replace(/\/$/, ""));
  return out;
}

const source = opts.data
  ? {
      label: `directory ${opts.data}`,
      read: (p) => readFileSync(join(opts.data, p)),
      many: (ps) => ps.map((p) => readFileSync(join(opts.data, p))),
      list: (prefix) => listDir(opts.data, prefix),
    }
  : {
      label: `git ref ${opts.ref}`,
      read: (p) => gitBatch(opts.ref, [p])[0],
      many: (ps) => gitBatch(opts.ref, ps),
      list: (prefix) =>
        execFileSync("git", ["ls-tree", "-r", "--name-only", opts.ref, `${prefix.replace(/\/$/, "")}/`], {
          cwd: REPO,
          maxBuffer: 1 << 28,
        })
          .toString("utf8")
          .split("\n")
          .filter(Boolean),
    };

const gz = (buf) => gunzipSync(buf);
const json = (buf) => JSON.parse(buf.toString("utf8"));
const jsonGz = (buf) => json(gz(buf));

// ---- small helpers -------------------------------------------------------------------------------------------
const pct = (x, d = 1) => `${(x * 100).toFixed(d)}%`;
const fixed = (x, d = 2) => x.toFixed(d);
const n0 = (x) => x.toLocaleString("en");
const table = (head, rows) =>
  [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);

// ---- load the night ------------------------------------------------------------------------------------------
const latest = json(source.read("forge/latest.json"));
const summary = json(source.read("forge/summary.json"));
const results = jsonGz(source.read(`forge/${latest.resultsFile}`));
const archetypes = json(source.read("archetypes.json"));
const archetypeMeta = json(source.read("archetypes-meta.json"));
const nameOf = new Map(results.decks.map((d) => [d.id, d.name]));
const label = (id) => nameOf.get(id) ?? id;
const podById = new Map(results.pods.map((p) => [p.podId, p]));
const winnerDeck = (p) => (p.winner === null ? null : (p.seats[p.winner] ?? null));
const logIdOf = (podId) => podId.replace(/-g\d+$/, "");

// Only the latest night's files: kept replays and logs of earlier nights (up to 14 days) belong to older results files.
const nightPrefix = `${latest.date}-`;
const replayFiles = source
  .list("forge/replays")
  .filter((f) => f.endsWith(".json.gz") && baseName(f).startsWith(nightPrefix));
const replayIdOf = (f) => baseName(f).replace(/\.json\.gz$/, "");
const replayIds = new Set(replayFiles.map(replayIdOf));
const logFiles = source
  .list("forge/logs")
  .filter((f) => f.endsWith(".log.gz") && baseName(f).startsWith(nightPrefix));

const sections = [];
const rows = [];

/**
 * The kept Forge logs, parsed with the repo's parser. Pod ids restart at a0001 on every run, so logs and replays
 * kept by an earlier run of the same date stay on `data` under ids this night's results reuse. A log game belongs
 * to this night when the game time Forge printed (`ended in X ms`) equals the results file's `ms`; its outcome
 * must then agree too. A log whose games all belong is current; the others are leftovers.
 */
let logCache = null;
function loadLogs() {
  if (logCache) return logCache;
  const bufs = source.many(logFiles);
  const out = {
    files: logFiles.length,
    games: 0,
    current: 0,
    leftover: 0,
    warnings: 0,
    disagree: [],
    currentIds: new Set(),
    leftoverIds: new Set(),
  };
  logFiles.forEach((f, i) => {
    const id = baseName(f).replace(/\.log\.gz$/, "");
    const parsed = parseSimOutput(gz(bufs[i]).toString("utf8"));
    out.warnings += parsed.warnings.length;
    let own = 0;
    for (const g of parsed.games) {
      out.games++;
      const pod = podById.get(`${id}-g${g.index}`);
      if (pod && g.ms !== undefined && g.ms === pod.ms) {
        out.current++;
        own++;
        if (pod.winner !== g.winner || pod.endReason !== g.endReason || pod.turns !== g.turns) {
          out.disagree.push(`${id}-g${g.index}`);
        }
      } else out.leftover++;
    }
    (own > 0 && own === parsed.games.length ? out.currentIds : out.leftoverIds).add(id);
  });
  logCache = out;
  return out;
}

// ============================================================================================================
// GitHub facts
// ============================================================================================================
function ghFacts() {
  const out = {
    nightly: { ...NIGHTLY_RUN, source: "recorded" },
    calibration: { ...CALIBRATION_RUN, source: "recorded" },
    isPrivate: false,
    repoSource: "recorded",
  };
  if (opts.offline) return out;
  const gh = (args) => {
    try {
      return JSON.parse(
        execFileSync("gh", args, { timeout: 30000, stdio: ["ignore", "pipe", "ignore"] }).toString("utf8"),
      );
    } catch {
      return null;
    }
  };
  const minutesOf = (j) =>
    j.startedAt && j.completedAt
      ? (new Date(j.completedAt).getTime() - new Date(j.startedAt).getTime()) / 60000
      : 0;
  const repo = gh(["repo", "view", REPO_SLUG, "--json", "isPrivate"]);
  if (repo) Object.assign(out, { isPrivate: repo.isPrivate, repoSource: "gh" });
  // The night's run: the newest successful run of the workflow created on the summary's date (UTC day).
  const runOn = (workflow, date) => {
    const runs = gh([
      "run",
      "list",
      "-R",
      REPO_SLUG,
      "--workflow",
      workflow,
      "--status",
      "success",
      "--json",
      "databaseId,createdAt,displayTitle,event",
      "--limit",
      "20",
    ]);
    const hit = (runs ?? [])
      .filter((r) => r.createdAt.slice(0, 10) === date)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return hit ? String(hit.databaseId) : null;
  };
  const calibrationDate = json(source.read("forge/calibration-summary.json")).date;
  for (const [key, workflow, date, pinned] of [
    ["nightly", "forge-nightly.yml", summary.date, NIGHTLY_RUN],
    ["calibration", "forge-calibrate.yml", calibrationDate, CALIBRATION_RUN],
  ]) {
    const id = runOn(workflow, date);
    const r = id ? gh(["run", "view", id, "-R", REPO_SLUG, "--json", "jobs,createdAt,updatedAt"]) : null;
    if (!r) {
      process.stderr.write(
        `note: ${key} run for ${date} not read from gh; using the pinned run ${pinned.id}\n`,
      );
      continue;
    }
    out[key] = {
      ...pinned,
      id,
      conclusion: "success", // listed with --status success
      wallMinutes: (new Date(r.updatedAt).getTime() - new Date(r.createdAt).getTime()) / 60000,
      jobMinutes: r.jobs.reduce((s, j) => s + minutesOf(j), 0),
      jobs: r.jobs.length,
      source: "gh",
    };
  }
  return out;
}
const gh = ghFacts();

// ============================================================================================================
// Row 1: F9
// ============================================================================================================
function rowF9() {
  const problems = [];
  const games = results.pods.length;
  if (summary.games !== games)
    problems.push(`summary.games ${summary.games} != ${games} pods in the results file`);
  if (latest.summary.games !== games) problems.push(`latest.json games ${latest.summary.games} != ${games}`);
  if (games < GATE.games) problems.push(`only ${games} games, need >= ${GATE.games}`);
  if (summary.failures.length > 0) problems.push(`${summary.failures.length} failed pods`);
  if (gh.isPrivate) problems.push("repository is private (minutes cap applies)");
  if (gh.nightly.conclusion !== undefined && gh.nightly.conclusion !== "success") {
    problems.push(`run conclusion ${gh.nightly.conclusion}`);
  }
  if (summary.maxShardMinutes > LIMITS.jobHours * 60) problems.push("a shard exceeded the 6 h job limit");
  if (summary.shards > LIMITS.concurrentJobs) {
    problems.push(`${summary.shards} shards exceed ${LIMITS.concurrentJobs} concurrent jobs`);
  }

  // The repo's aggregation, recomputed from the raw pods and compared with what the nightly published.
  const stats = mergeResults(results.pods);
  const same = JSON.stringify(stats) === JSON.stringify(results.stats);
  if (!same) problems.push("mergeResults(pods) differs from the stats stored in the results file");
  const bias = seatBias(results.pods);
  if (!close(bias.chiSquare, summary.seatBias.chiSquare, 1e-6) || !close(bias.p, summary.seatBias.p, 1e-6)) {
    problems.push(`seat bias recomputed (chi2 ${bias.chiSquare}, p ${bias.p}) != summary`);
  }
  if (bias.p < 0.01) problems.push(`seat bias p ${bias.p.toFixed(4)} < 0.01: the harness favours a seat`);
  if (stats.length !== results.decks.length) {
    problems.push(`${stats.length} decks in stats, ${results.decks.length} in the deck list`);
  }
  const minGames = Math.min(...stats.map((s) => s.games));
  const maxGames = Math.max(...stats.map((s) => s.games));

  // The parser, run over this night's kept logs, agrees with the published results (winner, end reason, turns).
  const logs = loadLogs();
  if (logs.disagree.length > 0) {
    problems.push(
      `${logs.disagree.length} of this night's ${logs.current} kept log games disagree with the results (${logs.disagree.slice(0, 5).join(", ")})`,
    );
  }

  const ends = {};
  for (const p of results.pods) ends[p.endReason] = (ends[p.endReason] ?? 0) + 1;
  const decided = results.pods.filter((p) => p.winner !== null).length;
  const meta = new Map(archetypeMeta.decks.map((d) => [d.id, d]));
  const byRate = [...stats].sort((a, b) => b.winRate.p - a.winRate.p);
  const rowsMd = byRate.map((s) => {
    const base = compareToBaseline(s.wins, s.games);
    const m = meta.get(s.deck);
    const pv = base.pValue < 0.001 ? "<0.001" : base.pValue.toFixed(3);
    return [
      label(s.deck),
      m ? `${m.archetype}/${m.theme}` : "",
      String(s.games),
      String(s.wins),
      pct(s.winRate.p),
      `${pct(s.winRate.lo)} to ${pct(s.winRate.hi)}`,
      base.direction === "even" ? "even" : `${base.direction} (p ${pv})`,
      s.meanWinTurn === null ? "-" : fixed(s.meanWinTurn, 1),
      String(s.draws),
    ];
  });
  const sumWins = stats.reduce((s, x) => s + x.wins, 0);
  const md = [
    `Nightly run [${gh.nightly.id}](https://github.com/${REPO_SLUG}/actions/runs/${gh.nightly.id}) (${gh.nightly.workflow}, ${gh.nightly.source}): ${n0(games)} games played of ${n0(summary.plannedGames)} planned, ${summary.shards} shards, longest shard ${fixed(summary.maxShardMinutes, 1)} min (job limit ${LIMITS.jobHours * 60}), wall time ${fixed(gh.nightly.wallMinutes, 1)} min, ${gh.nightly.jobs} jobs adding up to ${n0(Math.round(gh.nightly.jobMinutes))} runner minutes, ${summary.shards} concurrent jobs (limit ${LIMITS.concurrentJobs}), public repo (${gh.repoSource}: private = ${gh.isPrivate}), so the minutes are free. Forge ${summary.forgeVersion}.`,
    "",
    `Games: ${n0(games)} (${n0(games / 2)} Forge processes of 2 games). Ends: ${Object.entries(ends)
      .map(([k, v]) => `${k} ${v}`)
      .join(
        ", ",
      )}. Decided ${n0(decided)} (${pct(decided / games)}); clock stops ${summary.timeouts} (${pct(summary.timeouts / games)}); skipped pods ${summary.skippedPods}; failures ${summary.failures.length}; retries ${summary.retries}; Forge time per game ${fixed(summary.msPerGame / 1000, 1)} s. Seat bias: wins by seat ${bias.wins.join("/")} (expected ${bias.expected[0]} each), chi-square ${fixed(bias.chiSquare, 2)} on ${bias.df} df, p ${fixed(bias.p, 3)} (recomputed with core \`seatBias\`; the summary says ${fixed(summary.seatBias.p, 3)}).`,
    "",
    `Stats recomputed with core \`mergeResults\` over the ${n0(games)} pods: ${same ? "identical to the published stats" : "DIFFERENT from the published stats"}. ${stats.length} archetype decks, ${minGames} to ${maxGames} games each, ${n0(sumWins)} wins in total (fair share 25%; draws and clock stops count as no win, so the mean win rate is ${pct(sumWins / (games * 4))}). Intervals are Wilson 95% (core \`winRate\`); "vs 25%" is the exact binomial test of core \`compareToBaseline\` (not corrected for 30 comparisons; the fair share is below 25% when games end with no winner).`,
    "",
    `Parser check: the repo's \`parseSimOutput\` over the ${logs.files} kept logs on \`data\` (${logs.games} games, parser warnings: ${logs.warnings}). ${logs.current} games belong to this night (Forge's printed game time equals the results file's \`ms\`) and ${logs.disagree.length === 0 ? "all agree" : `${logs.current - logs.disagree.length} agree, ${logs.disagree.length} DISAGREE`} with the results on winner, end reason and turns. The other ${logs.leftover} games (${logs.leftoverIds.size} logs) are leftovers of earlier runs on the same date: pod ids restart at a0001 on every run, so the kept logs and replays of an earlier run stay under ids this night's results reuse (see rows 2 and 3).`,
    "",
    table(
      [
        "Deck",
        "Archetype",
        "Games",
        "Wins",
        "Win rate",
        "95% interval",
        "vs 25%",
        "Mean win turn",
        "No winner",
      ],
      rowsMd,
    ),
  ].join("\n");
  sections.push(`## (1) F9: games per night and win rates\n\n${md}`);
  rows.push({
    id: "F9",
    check: ">= 2,000 games in one nightly within free Actions limits, win rates with intervals",
    evidence: `run ${gh.nightly.id}: ${n0(games)} games, ${summary.shards} shards, longest ${fixed(summary.maxShardMinutes, 1)} min, ${n0(Math.round(gh.nightly.jobMinutes))} runner min, public repo; stats recomputed with core mergeResults ${same ? "identical" : "DIFFERENT"}; seat bias p ${fixed(bias.p, 2)}; parser agrees with the results on ${logs.current - logs.disagree.length}/${logs.current} of this night's kept log games (${logs.leftover} more kept log games are leftovers of earlier runs)`,
    problems,
  });
}

// ============================================================================================================
// Row 2: F10
// ============================================================================================================
function buildFeatures(cardsByOid, roles) {
  const m = new Map();
  for (const d of archetypes.decks) {
    const cards = [
      ...d.commanders.map((c) => ({ oid: c.oid, qty: 1 })),
      ...d.cards.map((c) => ({ oid: c.oid, qty: c.qty })),
    ].map((c) => ({ ...c, land: (cardsByOid.get(c.oid)?.type ?? "").includes("Land") }));
    m.set(d.id, deckFeatures({ deck: d.id, cards, roles, bracket: d.bracket }));
  }
  return m;
}

/** Independent audit of one evidence item against the results; returns problem strings. */
function auditEvidence(subject, e, statsOf) {
  const out = [];
  if (e.kind === "pods") {
    const ids = e.podIds ?? [];
    if (ids.length === 0) out.push("pods evidence without pod ids");
    const pods = ids.map((id) => podById.get(id));
    ids.forEach((id, i) => {
      const p = pods[i];
      if (!p) {
        out.push(`pod ${id} not in results`);
        return;
      }
      if (!p.seats.includes(subject)) out.push(`pod ${id} does not contain the subject`);
      if (e.deck !== undefined && !p.seats.includes(e.deck))
        out.push(`pod ${id} does not contain ${label(e.deck)}`);
    });
    if (e.games !== ids.length) out.push(`games ${e.games} != ${ids.length} pods`);
    if (e.winsOf !== undefined && pods.every(Boolean)) {
      const won = pods.filter((p) =>
        e.winsOf === OTHER_WINNERS
          ? p.winner !== null && winnerDeck(p) !== subject
          : winnerDeck(p) === e.winsOf,
      );
      const listed = e.wonPodIds ?? [];
      if (won.length !== listed.length || won.some((p, i) => p.podId !== listed[i])) {
        out.push(`won pods listed (${listed.length}) are not the pods that deck won (${won.length})`);
      }
      if (e.wins !== won.length) out.push(`wins ${e.wins} != ${won.length}`);
      if (e.meanTurn !== undefined && won.length > 0) {
        const mean = won.reduce((s, p) => s + p.turns, 0) / won.length;
        if (!close(mean, e.meanTurn)) out.push(`mean turn ${e.meanTurn} != recomputed ${mean}`);
      }
    }
  } else if (e.kind === "stats") {
    let rec;
    if (e.deck === subject && e.winsOf === subject) rec = statsOf.get(subject);
    else if (e.winsOf === subject) rec = statsOf.get(subject)?.vsDeck[e.deck];
    else if (e.winsOf === e.deck) rec = statsOf.get(e.deck)?.vsDeck[subject];
    if (!rec) out.push("stats evidence has no matching head-to-head in the results");
    else {
      if (rec.games !== e.games || rec.wins !== e.wins) {
        out.push(`stats ${e.wins}/${e.games} != recomputed ${rec.wins}/${rec.games}`);
      }
      if (e.interval) {
        const iv = winRate(rec.wins, rec.games);
        if (!close(iv.lo, e.interval[0]) || !close(iv.hi, e.interval[1])) {
          out.push("interval differs from the Wilson interval of the counts");
        }
      }
    }
  } else if (e.kind !== "feature") out.push(`unknown evidence kind ${e.kind}`);
  return out;
}

function evidenceLine(e) {
  if (e.kind === "feature") return `model term ${e.feature ?? "?"} of ${e.deck ? label(e.deck) : "?"}`;
  const parts = [e.kind === "stats" ? "Forge totals" : `${e.podIds?.length ?? 0} pods`];
  if (e.deck) parts.push(`deck ${label(e.deck)}`);
  if (e.games !== undefined) {
    const by = e.winsOf ? ` by ${e.winsOf === OTHER_WINNERS ? "opponents" : label(e.winsOf)}` : "";
    parts.push(`${e.wins} wins of ${e.games}${by}`);
  }
  if (e.interval) parts.push(`interval ${pct(e.interval[0])} to ${pct(e.interval[1])}`);
  if (e.meanTurn !== undefined) parts.push(`mean turn ${fixed(e.meanTurn, 1)}`);
  if (e.podIds?.length) parts.push(`first pods ${e.podIds.slice(0, 2).join(", ")}`);
  return parts.join("; ");
}

async function rowF10() {
  const problems = [];
  const cardsByOid = new Map(jsonGz(source.read("cards.json.gz")).map((c) => [c.oid, c]));
  const roles = json(source.read("roles.json"));
  const features = buildFeatures(cardsByOid, roles);
  const stats = mergeResults(results.pods);
  const statsOf = new Map(stats.map((s) => [s.deck, s]));

  // Three real decks: the best, the median and the worst win rate of the night.
  const byRate = [...stats].sort((a, b) => b.winRate.p - a.winRate.p);
  const subjects = [byRate[0], byRate[Math.floor(byRate.length / 2)], byRate[byRate.length - 1]].map(
    (s) => s.deck,
  );

  const perDeck = [];
  const samples = [];
  for (const subject of subjects) {
    const input = { subject, stats, pods: results.pods, features };
    const report = buildMatchupReport(input);
    const own = [];
    const claims = [
      ...report.beats.map((c) => ({ section: "beats", ...c })),
      ...report.losesTo.map((c) => ({ section: "loses to", ...c })),
      ...report.pros.map((c) => ({ section: "pros", ...c })),
      ...report.cons.map((c) => ({ section: "cons", ...c })),
      ...report.threats.map((t) => ({
        section: "threat",
        text: t.text,
        evidence: t.evidence,
        strength: "measured",
      })),
    ];
    for (const p of reportProblems(report, input)) own.push(`reportProblems: ${p}`);

    const refs = new Set();
    let evidenceItems = 0;
    let measured = 0;
    let measuredWithReplay = 0;
    for (const c of claims) {
      if (c.evidence.length === 0) own.push(`"${c.text}" has no evidence`);
      let hasReplay = false;
      for (const e of c.evidence) {
        evidenceItems++;
        for (const msg of auditEvidence(subject, e, statsOf)) own.push(`"${c.text.slice(0, 60)}": ${msg}`);
        for (const id of e.podIds ?? []) {
          refs.add(id);
          if (replayIds.has(id) && loadLogs().currentIds.has(logIdOf(id))) hasReplay = true;
        }
        if (e.kind === "feature") {
          if (e.feature !== undefined && !TERM_NAMES.includes(e.feature))
            own.push(`unknown model term ${e.feature}`);
          if (e.deck !== undefined && !features.has(e.deck))
            own.push(`feature evidence for ${e.deck} without features`);
        }
      }
      if (c.strength !== "model-only") {
        measured++;
        if (hasReplay) measuredWithReplay++;
      }
    }

    // Every referenced pod exists in the results; replays that exist open and agree with the pod record.
    const missingPods = [...refs].filter((id) => !podById.has(id));
    for (const id of missingPods.slice(0, 5)) own.push(`pod ${id} is not in the results file`);
    const logs = loadLogs();
    const withLog = [...refs].filter((id) => logs.currentIds.has(logIdOf(id))).length;
    const withReplay = [...refs].filter((id) => replayIds.has(id));
    const bufs = source.many(withReplay.map((id) => `forge/replays/${id}.json.gz`));
    let replayOk = 0;
    let replayLeftover = 0;
    const leftoverIds = [];
    for (const [i, id] of withReplay.entries()) {
      const r = await checkReplay(id, bufs[i]);
      if (r.problems.length === 0) replayOk++;
      else if (r.leftover) {
        replayLeftover++;
        leftoverIds.push(id);
      } else own.push(`replay ${id}: ${r.problems[0]}`);
    }
    if (replayLeftover > 0) {
      own.push(
        `${replayLeftover} of ${withReplay.length} linked replays are leftovers of an earlier run: the link opens a different game than the pod record (${leftoverIds.slice(0, 3).join(", ")})`,
      );
    }
    for (const m of own) problems.push(`${label(subject)}: ${m}`);

    const count = (s) => claims.filter((c) => c.strength === s).length;
    perDeck.push({
      name: label(subject),
      cells: [
        label(subject),
        String(report.games),
        `${pct(report.winRate.p)} (${pct(report.winRate.lo)} to ${pct(report.winRate.hi)})`,
        `${report.beats.length}/${report.losesTo.length}/${report.pros.length}/${report.cons.length}/${report.threats.length}`,
        `${count("strong")}/${count("weak")}/${count("model-only")}`,
        String(evidenceItems),
        String(refs.size),
        String(refs.size - missingPods.length),
        String(withLog),
        `${withReplay.length} (${replayOk} open and agree, ${replayLeftover} show another game)`,
        `${measuredWithReplay} of ${measured}`,
        String(own.length),
      ],
      claims: claims.length,
      refs: refs.size,
      replays: withReplay.length,
      replayOk,
      replayLeftover,
    });
    for (const strength of ["strong", "weak", "model-only"]) {
      const c = claims.find((x) => x.strength === strength);
      if (c)
        samples.push({
          subject,
          strength,
          section: c.section,
          text: c.text,
          evidence: c.evidence.map(evidenceLine),
        });
    }
  }
  // Keep the sample list short: the first deck's three strengths, then one more per other deck.
  const shownSamples = samples.filter(
    (s, i) => i < 3 || (s.strength === "strong" && s.subject !== samples[0].subject),
  );

  const md = [
    `Reports built with core \`buildMatchupReport\` (model features from archetypes.json, roles.json and cards.json; default weights) from the ${n0(results.pods.length)} real pods, for the decks with the best, median and worst win rate. This script audits every evidence item against the results file, independently of the report code: pod ids exist and contain the subject (and the named opponent), the listed won pods are exactly the pods that deck won, counts equal list lengths, win counts and Wilson intervals equal the recomputed \`mergeResults\` head-to-head, mean winning turns equal the mean of the listed pods, model terms are known. Core \`reportProblems\` must also return nothing. Then every referenced pod must exist in the results. A pod's log (\`forge/logs/<night>-aNNNN.log.gz\`) and replay (\`forge/replays/<pod>.json.gz\`) are kept only for samples; every replay that does exist is opened with the web loader and must agree with its pod (seats, winner, end reason). The report text names opponents by deck id (the page maps ids to names), so the sample claims below show ids.`,
    "",
    table(
      [
        "Subject",
        "Games",
        "Win rate",
        "Claims beats/loses/pros/cons/threats",
        "strong/weak/model-only",
        "Evidence items",
        "Pod refs",
        "In results",
        "With log",
        "With replay",
        "Measured claims with a pod that has this night's replay",
        "Problems",
      ],
      perDeck.map((d) => d.cells),
    ),
    "",
    "Sample claims and their evidence:",
    "",
    ...shownSamples.flatMap((s) => [
      `- ${label(s.subject)} (${s.section}, ${s.strength}): ${s.text}`,
      ...s.evidence.map((l) => `  - ${l}`),
    ]),
  ].join("\n");
  sections.push(`## (2) F10: sample matchup reports\n\n${md}`);
  rows.push({
    id: "F10",
    check: "every claim in a sample matchup report has resolvable evidence",
    evidence: `${perDeck.length} real decks (best, median, worst win rate): ${perDeck
      .map(
        (d) =>
          `${d.name}: ${d.claims} claims, ${d.refs} pod refs all in results, ${d.replays} linked replays: ${d.replayOk} open and agree, ${d.replayLeftover} show another game`,
      )
      .join("; ")}; ${problems.length} problems`,
    problems,
  });
}

// ============================================================================================================
// Row 3: F11
// ============================================================================================================
async function checkReplay(id, bytes) {
  const out = { id, problems: [] };
  let replay;
  try {
    replay = await web.decodeReplayBytes(new Uint8Array(bytes));
  } catch (err) {
    out.problems.push(`does not open: ${err.message}`);
    return out;
  }
  const pod = podById.get(id);
  const last = replay.frames.at(-1);
  out.replay = replay;
  out.frames = replay.frames.length;
  out.leftover = !loadLogs().currentIds.has(logIdOf(id));
  if (out.leftover) {
    out.problems.push(
      "leftover of an earlier run on the same date (its log is not this night's): it shows a different game than the pod record",
    );
  }
  if (!pod) out.problems.push("no pod record in the results");
  if (replay.gameId !== id) out.problems.push(`game id ${String(replay.gameId)}`);
  if (!last || last.i !== replay.frames.length - 1) out.problems.push("last frame index wrong");
  if (last && (last.endReason !== replay.endReason || last.winner !== replay.winner)) {
    out.problems.push("last frame disagrees with the header");
  }
  for (let i = 1; i < replay.frames.length; i++) {
    const a = replay.frames[i - 1];
    const b = replay.frames[i];
    if (b.i !== a.i + 1 || b.turn < a.turn) {
      out.problems.push(`frames out of order at ${i}`);
      break;
    }
  }
  // The viewer's own state machine: step to the end, and play with ticks to the end.
  let s = web.initPlayback(replay.frames.length);
  let steps = 0;
  while (!atEnd(s) && steps <= replay.frames.length) {
    s = web.step(s, 1);
    steps++;
  }
  if (!atEnd(s) || s.index !== replay.frames.length - 1)
    out.problems.push("stepping does not reach the last frame");
  let p = web.play(web.initPlayback(replay.frames.length));
  let ticks = 0;
  while (p.playing && ticks <= replay.frames.length) {
    p = web.tick(p);
    ticks++;
  }
  if (replay.frames.length > 1 && (p.playing || p.index !== replay.frames.length - 1)) {
    out.problems.push("playback does not end on the last frame");
  }
  if (pod) {
    const names = pod.seats.map(label);
    if (JSON.stringify(replay.seats) !== JSON.stringify(names))
      out.problems.push("seat names differ from the results");
    if (replay.winner !== pod.winner)
      out.problems.push(`winner seat ${replay.winner} != results ${pod.winner}`);
    if (replay.endReason !== pod.endReason)
      out.problems.push(`end reason ${replay.endReason} != results ${pod.endReason}`);
    if (last && (last.winner !== pod.winner || last.endReason !== pod.endReason)) {
      out.problems.push("last frame winner or end reason != results");
    }
    if (replay.firstSeat !== undefined && pod.firstSeat !== undefined && replay.firstSeat !== pod.firstSeat) {
      out.problems.push("first seat differs");
    }
    out.pod = pod;
  }
  return out;
}

async function rowF11() {
  const problems = [];
  const ids = [...replayIds].sort();
  const rand = mulberry32(opts.seed);
  const pool = [...ids];
  const picked = [];
  while (picked.length < Math.min(opts.replays, pool.length)) {
    picked.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  }
  const bufs = new Map(
    source.many(ids.map((id) => `forge/replays/${id}.json.gz`)).map((b, i) => [ids[i], b]),
  );
  const checked = [];
  for (const id of picked) checked.push(await checkReplay(id, bufs.get(id)));
  let allFrames = 0;
  let current = 0;
  let currentOk = 0;
  let leftover = 0;
  let opened = 0;
  const badIds = [];
  const reasons = {};
  for (const id of ids) {
    const r = await checkReplay(id, bufs.get(id));
    allFrames += r.frames ?? 0;
    if (r.replay) opened++;
    const key = r.replay?.endReason ?? "unreadable";
    reasons[key] = (reasons[key] ?? 0) + 1;
    if (r.leftover) leftover++;
    else {
      current++;
      if (r.problems.length === 0) currentOk++;
      else if (badIds.length < 5) badIds.push(`${id}: ${r.problems[0]}`);
    }
  }
  for (const c of checked) {
    for (const m of c.leftover ? c.problems.slice(0, 1) : c.problems) problems.push(`${c.id}: ${m}`);
  }
  if (current !== currentOk) {
    problems.push(
      `${current - currentOk} of this night's ${current} replays fail the checks (${badIds.join("; ")})`,
    );
  }
  if (leftover > 0) {
    problems.push(
      `${leftover} of ${ids.length} replays on data are leftovers of earlier runs on the same date (ids reused; the replay shows a different game than the pod record), so a random pick fails ${pct(leftover / ids.length, 0)} of the time`,
    );
  }
  if (picked.length < opts.replays) problems.push(`only ${picked.length} replays exist`);

  const rowsMd = checked.map((c) => [
    c.id,
    c.replay ? c.replay.seats.map((n, i) => (i === c.replay.winner ? `**${n}**` : n)).join(" / ") : "-",
    String(c.frames ?? "-"),
    c.replay ? c.replay.endReason : "-",
    c.pod
      ? `${c.pod.endReason}, ${c.pod.winner === null ? "no winner" : label(c.pod.seats[c.pod.winner])}`
      : "-",
    c.leftover ? "no, leftover" : "yes",
    c.problems.length === 0 ? "yes" : `NO: ${c.problems[0].slice(0, 70)}`,
  ]);
  const md = [
    `Replays on \`data\`: ${ids.length} files in \`forge/replays\` (${n0(allFrames)} frames) from ${n0(new Set(ids.map(logIdOf)).size)} Forge processes; ${opened} open with the web loader. ${opts.replays} are picked with a seeded shuffle (seed ${opts.seed}). Each is opened with the web viewer's own loader (\`decodeReplayBytes\`: gunzip, JSON, schema validation) and stepped with the viewer's playback state machine (\`step\`, then \`play\` and \`tick\`) to the last frame, which must carry the winner and end reason and agree with the results file (seat names, winner seat, end reason, first seat).`,
    "",
    table(
      [
        "Game id",
        "Seats (winner bold)",
        "Frames",
        "End reason (replay)",
        "Results file says",
        "From this night",
        "Opens, plays to end, agrees",
      ],
      rowsMd,
    ),
    "",
    `All ${ids.length} replays: **${current} belong to this night's run and ${currentOk === current ? "all pass" : `${currentOk} pass`}** (open, play to the last frame, seats, winner, end reason and first seat equal the results); **${leftover} are leftovers** of earlier runs on the same date (an earlier run's kept replay under an id this night's results reuse; its log's game time differs from the results' \`ms\`, and in nearly all of them the four decks differ). End reasons of all replays: ${Object.entries(
      reasons,
    )
      .map(([k, v]) => `${k} ${v}`)
      .join(", ")}.`,
    "",
    "Browser side (not re-run here): the Playwright spec `apps/web/e2e/replay.spec.ts` plays a fixture to the last frame and checks the winner and reason line (T-081; CI results on `ci-status`).",
  ].join("\n");
  sections.push(`## (3) F11: replays open and play to the end\n\n${md}`);
  rows.push({
    id: "F11",
    check: "any 5 nightly games open and play to the end",
    evidence: `${picked.length} random replays (seed ${opts.seed}): ${checked.filter((c) => c.problems.length === 0).length} open, play to the last frame and agree with the results. Over all ${ids.length} replays: ${currentOk} of ${current} from this night's run pass, ${leftover} are leftovers of earlier runs that show another game than their pod record`,
    problems,
  });
}

// ============================================================================================================
// Row 4: calibration
// ============================================================================================================
const sectionOf = (md, from, to) => {
  const a = md.indexOf(from);
  if (a < 0) return "";
  const b = md.indexOf(to, a + from.length);
  return md.slice(a, b < 0 ? undefined : b).trim();
};
const tableRows = (text) =>
  text
    .split("\n")
    .filter((l) => l.startsWith("|") && !l.startsWith("| ---"))
    .slice(1)
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    );

function rowCalibration() {
  const problems = [];
  const md = source.read("forge/calibration-latest.md").toString("utf8");
  const calSummary = json(source.read("forge/calibration-summary.json"));
  const verdict = sectionOf(md, "### Verdict: all decks pooled", "### Forge run");
  const status = /Status: \*\*([\w-]+)\*\*/.exec(verdict)?.[1] ?? "unreadable";
  const pooled = tableRows(verdict);
  const toleranceRows = pooled.filter((r) => r[5] !== "-");
  if (status !== "ok") problems.push(`pooled status is ${status}`);
  for (const r of toleranceRows) if (r[6] !== "ok") problems.push(`pooled metric "${r[0]}" is ${r[6]}`);
  if (toleranceRows.length === 0) problems.push("no pooled metric has a tolerance");

  const perDeck = tableRows(
    sectionOf(md, "### Per deck (informational)", "\n### ").replace("### Per deck (informational)", ""),
  );
  const misses = perDeck.filter((r) => r[2] === "miss");
  const excluded = perDeck.filter((r) => r[2].startsWith("harness-excluded"));
  const inconclusive = perDeck.filter((r) => r[2] === "inconclusive");
  const okDecks = perDeck.filter((r) => r[2] === "ok");

  // Re-run the calibration report from the raw logs with scripts/gate/calibrate.mjs and compare the verdict.
  let rerun = "re-run skipped (--skip-recalibrate)";
  let rerunSame = null;
  if (!opts.skipRecalibrate) {
    const dir = mkdtempSync(join(tmpdir(), "edh-gate-cal-"));
    // Logs are named <night>-cNNNN; earlier calibration runs' logs stay on `data` for the keep-days window,
    // so only this summary's night belongs to the published report.
    const calNight = typeof calSummary.date === "string" ? calSummary.date : "";
    const calLogs = source
      .list("forge/calibration-logs")
      .filter((f) => /\.(gz|log|txt)$/.test(f) && baseName(f).startsWith(`${calNight}-`));
    const logDir = join(dir, "logs");
    mkdirSync(logDir, { recursive: true });
    for (const [i, b] of source.many(calLogs).entries()) writeFileSync(join(logDir, baseName(calLogs[i])), b);
    for (const f of ["archetypes.json", "cards.json.gz", "roles.json", "combos.json.gz"]) {
      writeFileSync(join(dir, f), source.read(f));
    }
    const out = join(dir, "report.md");
    const res = spawnSync(
      process.execPath,
      [
        "--experimental-transform-types",
        "--no-warnings",
        join(HERE, "calibrate.mjs"),
        "--results",
        logDir,
        "--decks",
        join(dir, "archetypes.json"),
        "--cards",
        join(dir, "cards.json.gz"),
        "--roles",
        join(dir, "roles.json"),
        "--combos",
        join(dir, "combos.json.gz"),
        "--max-turns",
        "7",
        "--out",
        out,
      ],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    );
    if (res.status !== 0) {
      problems.push(`calibrate.mjs failed (exit ${res.status}): ${(res.stderr ?? "").slice(0, 200)}`);
      rerun = "re-run failed";
    } else {
      const again = sectionOf(readFileSync(out, "utf8"), "### Verdict: all decks pooled", "### Forge run");
      rerunSame = again === verdict;
      rerun = rerunSame
        ? `re-run from the ${calLogs.length} raw logs (calibrate.mjs: 10,000 goldfish games per deck, seed 1, 7 turns) gives a pooled verdict section identical to the published one`
        : "re-run from the raw logs gives a DIFFERENT pooled verdict section";
      if (!rerunSame) problems.push("calibration re-run differs from the published pooled verdict");
    }
  }

  const text = [
    `Calibration run [${gh.calibration.id}](https://github.com/${REPO_SLUG}/actions/runs/${gh.calibration.id}) (${gh.calibration.workflow}, ${gh.calibration.source}): ${n0(calSummary.games)} games of ${n0(calSummary.plannedGames)}, ${calSummary.shards} shards, longest ${fixed(calSummary.maxShardMinutes, 1)} min, ${n0(Math.round(gh.calibration.jobMinutes))} runner minutes (${gh.calibration.jobs} jobs), clock ${calSummary.clockSec} s, ${calSummary.timeouts} clock stops (${pct(calSummary.timeouts / calSummary.games)}), skipped pods ${calSummary.skippedPods}, failures ${calSummary.failures.length}. ${rerun}.`,
    "",
    `Pooled verdict (published \`forge/calibration-latest.md\`): status **${status}**. Per metric: the mean of the decks' Forge minus goldfish deltas with a 95% interval over decks; a miss is a whole interval outside the tolerance.`,
    "",
    table(
      ["Metric", "Decks", "Forge", "Goldfish", "Mean delta F-G (95% CI over decks)", "Tolerance", "Result"],
      pooled.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], r[6]]),
    ),
    "",
    `Per deck (informational, about 120 games each): ${okDecks.length} ok, ${inconclusive.length} inconclusive, ${misses.length} miss (every miss is flagged as a harness effect of the Forge AI, not pooled as a model bug), ${excluded.length} harness-excluded.`,
    "",
    table(
      ["Deck", "Status", "Misses"],
      [...misses, ...excluded].map((r) => [
        r[0],
        r[2].startsWith("harness-excluded")
          ? "harness-excluded (Forge AI casts it only with a creature card in its graveyard)"
          : r[2],
        r[3],
      ]),
    ),
  ].join("\n");
  sections.push(`## (4) Calibration: goldfish vs Forge\n\n${text}`);
  rows.push({
    id: "CAL",
    check: "calibration table within tolerance, or a follow-up task per miss",
    evidence: `run ${gh.calibration.id}: pooled verdict ${status}; ${toleranceRows.length} toleranced metrics ${toleranceRows.every((r) => r[6] === "ok") ? "all ok" : "NOT all ok"}; ${misses.length} per-deck misses and ${excluded.length} harness-excluded deck informational; ${rerunSame === true ? "re-run from the raw logs identical" : rerun}`,
    problems,
  });
}

// ============================================================================================================
// Row 5: unknown cards
// ============================================================================================================
function rowUnknown() {
  const problems = [];
  const cardsByOid = new Map(jsonGz(source.read("cards.json.gz")).map((c) => [c.oid, c]));
  const distinct = new Map(); // oid -> name
  let slots = 0;
  let unmatchedSlots = 0;
  for (const d of archetypes.decks) {
    for (const c of d.commanders) {
      distinct.set(c.oid, c.name);
      slots++;
    }
    for (const c of d.cards) {
      distinct.set(c.oid, c.name);
      slots += c.qty;
    }
    unmatchedSlots += (d.unmatched ?? []).length;
  }
  const notInData = [...distinct.keys()].filter((oid) => !cardsByOid.has(oid));
  const norm = (s) => s.toLowerCase().replace(/[‘’]/g, "'");
  const unknown = new Set([...summary.unknownCards, ...latest.summary.unknownCards].map(norm));
  const unknownDecks = Object.keys(summary.unknownCardDecks ?? {});
  const hits = [...distinct.values()].filter((name) => unknown.has(norm(name)));
  const share = distinct.size === 0 ? 1 : hits.length / distinct.size;
  if (share >= GATE.unknownShare) {
    problems.push(`unknown cards ${pct(share)} of the archetype cards (gate < ${pct(GATE.unknownShare, 0)})`);
  }
  if (notInData.length > 0) problems.push(`${notInData.length} archetype cards are not in cards.json`);
  if (unmatchedSlots > 0)
    problems.push(`${unmatchedSlots} archetype card slots were unmatched when the archetypes were built`);
  const text = `Forge prints unknown cards on stderr while loading decks (\`unknownToForge\`); the nightly collects them in \`forge/summary.json\` (\`unknownCards\`, \`unknownCardDecks\`) and \`latest.json\`. Night ${summary.date}: **${summary.unknownCards.length} unknown card names** (${unknownDecks.length} decks affected). The ${archetypes.decks.length} archetype decks hold ${n0(slots)} card slots and ${n0(distinct.size)} distinct cards (commanders included); distinct cards Forge did not know: ${hits.length} (${pct(share, 2)}; gate < ${pct(GATE.unknownShare, 0)}). Archetype cards missing from cards.json: ${notInData.length}; slots unmatched when the archetypes were built: ${unmatchedSlots}.`;
  sections.push(`## (5) Unknown cards\n\n${text}`);
  rows.push({
    id: "UNK",
    check: "unknown cards < 2% of archetype cards",
    evidence: `${summary.unknownCards.length} unknown card names in the ${n0(results.pods.length)}-game night (${hits.length} of ${n0(distinct.size)} distinct archetype cards = ${pct(share, 2)}; ${n0(slots)} slots, ${unmatchedSlots} unmatched); all archetype cards present in cards.json: ${notInData.length === 0}`,
    problems,
  });
}

// ============================================================================================================
rowF9();
await rowF10();
await rowF11();
rowCalibration();
rowUnknown();

const failed = rows.filter((r) => r.problems.length > 0);
const gate = failed.length === 0 ? "PASS" : "FAILED";
const head = [
  `# Gate P4 run (${summary.date} nightly, data from ${source.label})`,
  `**Gate P4: ${gate}.** ${rows.length - failed.length} of ${rows.length} rows pass.`,
  table(
    ["Row", "Check", "Evidence", "Result"],
    rows.map((r) => [r.id, r.check, r.evidence, r.problems.length === 0 ? "PASS" : "FAIL"]),
  ),
  ...failed.map(
    (r) =>
      `Failures in ${r.id}:\n${r.problems
        .slice(0, 20)
        .map((p) => `- ${p}`)
        .join("\n")}`,
  ),
];
const report = [...head, ...sections].join("\n\n");
console.log(report);
if (opts.out) writeFileSync(opts.out, `${report}\n`);
// A failed row is reported, not an error (like calibrate.mjs), so the card's command chain goes on; --strict
// turns it into exit code 1. Unusable inputs (no data branch, unreadable files) always throw.
process.exit(failed.length > 0 && opts.strict ? 1 : 0);
