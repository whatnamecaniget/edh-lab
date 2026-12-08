// Runs the F2 reference-query suite against the current `data` branch card snapshot.
// Usage: node scripts/gate/run-reference.mjs [report.json]
// Needs git + network only for `git fetch origin data`. Extracts cards.json.gz into a temp dir (never committed).
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

const run = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32", ...opts });

run("git", ["fetch", "origin", "data", "--depth", "1"]);
const show = spawnSync("git", ["show", "origin/data:cards.json.gz"], { maxBuffer: 256 * 1024 * 1024 });
if (show.status !== 0) {
  console.error("cannot read origin/data:cards.json.gz");
  process.exit(1);
}
const dir = mkdtempSync(join(tmpdir(), "edh-cards-"));
const cardsPath = join(dir, "cards.json");
writeFileSync(cardsPath, gunzipSync(show.stdout));

const env = { ...process.env, EDH_CARDS_JSON: cardsPath };
if (process.argv[2]) env.EDH_REPORT = process.argv[2];
const res = run("pnpm", ["--filter", "@edh-lab/core", "exec", "vitest", "run", "test/search/reference"], {
  env,
});
process.exit(res.status ?? 1);
