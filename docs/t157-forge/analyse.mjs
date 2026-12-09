// T-157: reads the Forge A/B runs. Download each run first (artifacts: forge-plan, kept 3 days; forge-shard-N,
// kept 14 days):  gh run download <run id> -D <dir>
// then:  node docs/t157-forge/analyse.mjs <dir> [<dir>...]
// Prints, per deck (request id): games, wins, win rate with a 95 % Wilson interval, games stopped by the clock,
// mean winning round (Forge's turn counter / 4) with a 95 % interval, mean place; and per pair of decks of one
// commander, the paired gain: the mean over opponent groups (same opponents, seats and seed) of the first deck's
// win share minus the second's (the later deck in budget order minus the earlier), with a 95 % interval.
// Groups are keyed by their signature (the opponents in their seats, the deck's seat as "*", and the seed), not by
// their place in the plan, so two decks of one run always pair, and decks of different runs pair only on groups
// with the same opponents, seats and seed (runs planned on the same UTC date; other runs share no group).
// Self-check (synthetic runs, no files):  node docs/t157-forge/analyse.mjs --self-check
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const isArm = (seat) => /^t15[47]-/.test(seat);
const commanderOf = (arm) => arm.split("-")[1];

/**
 * Win share per deck per opponent group, keyed by the group's signature.
 * runs: [{ plan, results }], plan as forge-plan/plan.json, results the games' records of that run.
 * Returns Map<signature, Map<deck, [sum of win shares, runs]>>; a group whose pods have not all their games is
 * left out for that deck. A repeated signature within one run gets a suffix so it stays a group of its own.
 */
function groupShares(runs) {
  const perGroup = new Map();
  for (const { plan, results } of runs) {
    const byPod = new Map();
    for (const r of results) {
      const pod = r.podId.replace(/-g\d+$/, "");
      byPod.set(pod, [...(byPod.get(pod) ?? []), r]);
    }
    const pods = new Map(plan.pods.map((p) => [p.id, p]));
    const seen = new Map();
    for (const group of plan.optimise.groups) {
      const first = pods.get(group[0]);
      const base = JSON.stringify([first.seats.map((s) => (isArm(s) ? "*" : s)), first.seed]);
      const k = seen.get(base) ?? 0;
      seen.set(base, k + 1);
      const sig = k ? `${base}#${k}` : base;
      const m = perGroup.get(sig) ?? new Map();
      perGroup.set(sig, m);
      for (const id of group) {
        const rs = byPod.get(id) ?? [];
        if (rs.length < plan.gamesPerPod) continue;
        const arm = pods.get(id).seats.find(isArm);
        const share = rs.filter((r) => r.winner !== null && r.seats[r.winner] === arm).length / rs.length;
        const [sum, n] = m.get(arm) ?? [0, 0];
        m.set(arm, [sum + share, n + 1]);
      }
    }
  }
  return perGroup;
}

/** Per group both decks played: deck a's mean win share minus deck b's. */
function pairedDiffs(perGroup, a, b) {
  const d = [];
  for (const m of perGroup.values()) {
    if (!m.has(a) || !m.has(b)) continue;
    const [sa, na] = m.get(a);
    const [sb, nb] = m.get(b);
    d.push(sa / na - sb / nb);
  }
  return d;
}

/** Synthetic runs: two decks of one run pair even when another run was planned on another date. */
function selfCheck() {
  const opp = ["o1", "o2", "o3"];
  const run = (date, seeds, arms, wins) => {
    const pods = [];
    const groups = [];
    const results = [];
    seeds.forEach((seed, gi) => {
      const ids = arms.map((arm, ai) => {
        const id = `${date}-r${gi}${ai}`;
        const seats = [arm, ...opp];
        pods.push({ id, seats, seed });
        for (let g = 0; g < 2; g++)
          results.push({ podId: `${id}-g${g}`, seats, winner: g < wins[ai] ? 0 : 1 });
        return id;
      });
      groups.push(ids);
    });
    return { plan: { gamesPerPod: 2, pods, optimise: { groups } }, results };
  };
  const a = run("2026-12-09", [11, 12], ["t157-x-500", "t157-x-2000cap"], [1, 2]);
  const b = run("2026-12-10", [21, 22, 23], ["t157-y-500"], [0]);
  const c = run("2026-12-09", [11, 12], ["t154-x-500"], [2]);
  const g = groupShares([a, b, c]);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const checks = [
    [
      "one run's decks pair beside a run of another date",
      pairedDiffs(g, "t157-x-2000cap", "t157-x-500"),
      [0.5, 0.5],
    ],
    ["runs of the same date pair on the same groups", pairedDiffs(g, "t154-x-500", "t157-x-500"), [0.5, 0.5]],
    ["runs of different dates share no group", pairedDiffs(g, "t157-y-500", "t157-x-500"), []],
  ];
  for (const [what, got, want] of checks) {
    if (!same(got, want)) throw new Error(`self-check failed: ${what}: got ${JSON.stringify(got)}`);
    console.log(`ok: ${what}`);
  }
}

if (process.argv[2] === "--self-check") {
  selfCheck();
  process.exit(0);
}
const dirs = process.argv.slice(2);
if (dirs.length === 0) throw new Error("usage: node analyse.mjs <run dir> [<run dir>...] | --self-check");
const runs = dirs.map((dir) => {
  const results = [];
  for (const d of readdirSync(dir)) {
    const f = join(dir, d, "results.jsonl");
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, "utf8").split("\n")) if (line.trim()) results.push(JSON.parse(line));
  }
  return { plan: JSON.parse(readFileSync(join(dir, "forge-plan", "plan.json"), "utf8")), results };
});
const records = runs.flatMap((r) => r.results);
const perGroup = groupShares(runs);

const wilson = (k, n) => {
  if (!n) return [0, 0, 1];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [p, c - h, c + h];
};
const meanCi = (xs) => {
  const n = xs.length;
  if (!n) return [Number.NaN, Number.NaN, Number.NaN];
  const m = xs.reduce((a, b) => a + b, 0) / n;
  const v = xs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, n - 1);
  const h = 1.96 * Math.sqrt(v / n);
  return [m, m - h, m + h];
};
const pct = ([p, lo, hi]) => `${(p * 100).toFixed(1)}% [${(lo * 100).toFixed(1)}, ${(hi * 100).toFixed(1)}]`;
const num = ([m, lo, hi]) => `${m.toFixed(2)} [${lo.toFixed(2)}, ${hi.toFixed(2)}]`;
const pts = ([m, lo, hi]) => {
  const s = (x) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}`;
  return `${s(m)} [${s(lo).replace("+", "")}, ${s(hi).replace("+", "")}]`;
};

/** Decks in a fixed order: by commander, then budget (0, 200, 500, 500fm, 1000, 2000, 2000nocap, 2000cap). */
const RANK = ["0", "200", "500", "500fm", "1000", "2000", "2000nocap", "2000cap"];
const order = (a, b) =>
  commanderOf(a).localeCompare(commanderOf(b)) ||
  RANK.indexOf(a.split("-")[2]) - RANK.indexOf(b.split("-")[2]) ||
  a.localeCompare(b);
const arms = [...new Set(records.flatMap((r) => r.seats.filter(isArm)))].sort(order);
const lines = [
  "| Deck | Games | Wins | Win rate [95% CI] | Clock stops | Mean winning round [95% CI] | Mean place |",
];
lines.push("| --- | --- | --- | --- | --- | --- | --- |");
for (const a of arms) {
  const games = records.filter((r) => r.seats.includes(a));
  const wins = games.filter((r) => r.winner !== null && r.seats[r.winner] === a);
  const places = games.filter((r) => r.placements).map((r) => r.placements[r.seats.indexOf(a)]);
  lines.push(
    `| ${a} | ${games.length} | ${wins.length} | ${pct(wilson(wins.length, games.length))} | ${games.filter((r) => r.endReason === "timeout").length} | ${num(meanCi(wins.map((r) => r.turns / 4)))} | ${meanCi(places)[0].toFixed(2)} |`,
  );
}
lines.push("", "| Comparison | Groups | Paired gain, win share points [95% CI] |", "| --- | --- | --- |");
for (const [i, a] of arms.entries()) {
  for (const b of arms.slice(0, i)) {
    if (commanderOf(a) !== commanderOf(b)) continue;
    const d = pairedDiffs(perGroup, a, b);
    if (d.length) lines.push(`| ${a} vs ${b} | ${d.length} | ${pts(meanCi(d))} |`);
  }
}
console.log(lines.join("\n"));
