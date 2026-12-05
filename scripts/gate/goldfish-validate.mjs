// P3 gate: goldfish engine vs exact maths. Runs the scenarios of packages/core/test/sim/validation.test.ts
// (one source of truth) with more games and prints the check table for docs/gate-p3.md.
// Usage: GOLDFISH_VALIDATE_GAMES=1000000 node scripts/gate/goldfish-validate.mjs [table.md]
//   games default 100,000 per scenario; exits non-zero when any check is outside the gate
//   (|sim − exact| ≤ 0.01 and ≤ 4.5 standard errors). No network, no data branch.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const games = process.env.GOLDFISH_VALIDATE_GAMES ?? "100000";
const dir = mkdtempSync(join(tmpdir(), "edh-goldfish-"));
const tablePath = join(dir, "validation.json");

const started = Date.now();
const res = spawnSync(
  "pnpm",
  ["--filter", "@edh-lab/core", "exec", "vitest", "run", "test/sim/validation.test.ts"],
  {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, GOLDFISH_VALIDATE_GAMES: games, GOLDFISH_VALIDATE_TABLE: tablePath },
  },
);
const seconds = (Date.now() - started) / 1000;

let table;
try {
  table = JSON.parse(readFileSync(tablePath, "utf8"));
} catch {
  console.error("goldfish-validate: the test run wrote no table");
  process.exit(res.status || 1);
}

const fmt = (v, d = 6) => v.toFixed(d);
const signed = (v) => (v >= 0 ? "+" : "") + v.toFixed(6);
const lines = [
  `Goldfish engine vs exact maths: ${table.games.toLocaleString("en")} games per scenario, ` +
    `gate |delta| <= ${table.maxDelta} and <= ${table.maxSe} SE (run took ${seconds.toFixed(1)} s).`,
  "",
  "| scenario | check | exact | sim | delta | SE | delta / SE |",
  "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
];
let maxDelta = 0;
let maxZ = 0;
let failed = 0;
for (const r of table.rows) {
  const z = r.z === null ? Number.POSITIVE_INFINITY : r.z; // JSON turns Infinity into null
  maxDelta = Math.max(maxDelta, Math.abs(r.delta));
  maxZ = Math.max(maxZ, z);
  const pass = Math.abs(r.delta) <= table.maxDelta && z <= table.maxSe;
  if (!pass) failed++;
  lines.push(
    `| ${r.scenario} | ${r.check}${pass ? "" : " **FAIL**"} | ${fmt(r.exact)} | ${fmt(r.sim)} | ` +
      `${signed(r.delta)} | ${fmt(r.se)} | ${z.toFixed(2)} |`,
  );
}
lines.push(
  "",
  `${table.rows.length} checks, ${failed} outside the gate; max |delta| ${fmt(maxDelta)}, ` +
    `max |delta| / SE ${maxZ.toFixed(2)}.`,
);
const text = lines.join("\n");
console.log(`\n${text}`);
if (process.argv[2]) writeFileSync(process.argv[2], `${text}\n`);
process.exit(failed > 0 || res.status !== 0 ? 1 : 0);
