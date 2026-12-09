// T-157: reads the Forge A/B runs. Download each run first (artifacts: forge-plan, kept 3 days; forge-shard-N,
// kept 14 days):  gh run download <run id> -D <dir>
// then:  node docs/t157-forge/analyse.mjs <dir> [<dir>...]
// Prints, per deck (request id): games, wins, win rate with a 95 % Wilson interval, games stopped by the clock,
// mean winning round (Forge's turn counter / 4) with a 95 % interval, mean place; and per pair of decks of one
// commander, the paired gain: the mean over opponent groups (same opponents, seats and seed) of the first deck's
// win share minus the second's (the later deck in budget order minus the earlier), with a 95 % interval. Groups of different runs are paired only when their
// opponents, seats and seeds match (runs planned on the same UTC date with the same number of groups).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dirs = process.argv.slice(2);
if (dirs.length === 0) throw new Error("usage: node analyse.mjs <run dir> [<run dir>...]");
const isArm = (seat) => /^t15[47]-/.test(seat);
const commanderOf = (arm) => arm.split("-")[1];

const records = [];
/** Per group index: arm -> win share in that group's pod; and the group's signature per run. */
const perGroup = new Map();
const signatures = new Map();
const mismatched = new Set();
for (const dir of dirs) {
  const byPod = new Map();
  for (const d of readdirSync(dir)) {
    const f = join(dir, d, "results.jsonl");
    if (!existsSync(f)) continue;
    for (const line of readFileSync(f, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      records.push(r);
      const pod = r.podId.replace(/-g\d+$/, "");
      byPod.set(pod, [...(byPod.get(pod) ?? []), r]);
    }
  }
  const plan = JSON.parse(readFileSync(join(dir, "forge-plan", "plan.json"), "utf8"));
  const pods = new Map(plan.pods.map((p) => [p.id, p]));
  plan.optimise.groups.forEach((group, gi) => {
    const first = pods.get(group[0]);
    const sig = JSON.stringify([first.seats.map((s) => (isArm(s) ? "*" : s)), first.seed]);
    const prev = signatures.get(gi);
    if (prev !== undefined && prev !== sig) mismatched.add(gi);
    signatures.set(gi, sig);
    const m = perGroup.get(gi) ?? new Map();
    perGroup.set(gi, m);
    for (const id of group) {
      const rs = byPod.get(id) ?? [];
      if (rs.length < plan.gamesPerPod) continue;
      const arm = pods.get(id).seats.find(isArm);
      m.set(arm, rs.filter((r) => r.winner !== null && r.seats[r.winner] === arm).length / rs.length);
    }
  });
}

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
    const d = [];
    for (const [gi, m] of perGroup)
      if (!mismatched.has(gi) && m.has(a) && m.has(b)) d.push(m.get(a) - m.get(b));
    if (d.length) lines.push(`| ${a} vs ${b} | ${d.length} | ${pts(meanCi(d))} |`);
  }
}
if (mismatched.size)
  lines.push("", `${mismatched.size} group(s) differ between runs: left out of the paired gains.`);
console.log(lines.join("\n"));
