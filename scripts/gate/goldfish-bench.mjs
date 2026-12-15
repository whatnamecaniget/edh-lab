// P3 gate: goldfish on a real, auto-built deck. Fetches `origin/data`, builds a deck with core's `buildDeck`
// for a top-10 EDHREC commander (empty collection, 100 EUR buy budget, as the earlier gates did), compiles it,
// plays 100,000 games single-threaded and prints games/s, profile coverage and the report headlines.
// Usage: node --experimental-transform-types --no-warnings scripts/gate/goldfish-bench.mjs [commander name] [games]
// Needs git + network only for `git fetch origin data`; nothing is written to the repo.
import { spawnSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import {
  buildDeck,
  compileDeck,
  resolveOptions,
  runGoldfish,
  toReport,
} from "../../packages/core/src/index.ts";

const git = (args) => spawnSync("git", args, { maxBuffer: 1024 * 1024 * 1024 });
const fetched = git(["fetch", "origin", "data", "--depth", "1"]);
if (fetched.status !== 0) console.error("git fetch origin data failed; using the existing origin/data ref");
const show = (file) => {
  const r = git(["show", `origin/data:${file}`]);
  if (r.status !== 0) {
    console.error(`cannot read origin/data:${file}; run: git fetch origin data --depth 1`);
    process.exit(1);
  }
  return file.endsWith(".gz") ? gunzipSync(r.stdout) : r.stdout;
};
const json = (file) => JSON.parse(show(file).toString("utf8"));

const cards = json("cards.json.gz");
const edhrec = json("edhrec.json.gz");
const roles = json("roles.json");
let combos = [];
if (git(["cat-file", "-e", "origin/data:combos.json.gz"]).status === 0) combos = json("combos.json.gz");
else {
  console.error("no combos on origin/data: running without combos");
}
const byOid = new Map(cards.map((c) => [c.oid, c]));

const top10 = Object.entries(edhrec.commanders)
  .filter(([oid, page]) => byOid.has(oid) && typeof page.n === "number")
  .sort((a, b) => a[1].n - b[1].n)
  .slice(0, 10)
  .map(([oid, page]) => ({ card: byOid.get(oid), n: page.n }));
console.log("Top 10 EDHREC commanders:", top10.map((c) => `${c.n}. ${c.card.name}`).join("; "));

const wanted = process.argv[2];
const games = Number(process.argv[3] ?? 100000);
const pick = wanted
  ? top10.find((c) => c.card.name.toLowerCase().startsWith(wanted.toLowerCase()))
  : top10[0];
if (!pick) {
  console.error(`"${wanted}" is not in the top 10`);
  process.exit(1);
}

const pct = (e) => `${(e.p * 100).toFixed(1)}%`;
const _lowerPct = (e) => (e.p === undefined ? "n/a" : pct(e));

const built = buildDeck(pick.card, [], cards, edhrec, roles, {}, { seed: 1, budgetEur: 100 });
const deck = { commanders: [pick.card], cards: built.picks.map((p) => ({ card: p.card, qty: p.qty })) };
console.log(
  `\nCommander: ${pick.card.name} (EDHREC rank ${pick.n}), identity ${built.colourIdentity || "colourless"}`,
  `\nBuilt deck: ${built.picks.reduce((n, p) => n + p.qty, 0)} cards + commander, ${built.validation.errors?.length ?? "?"} validation errors, buys ${built.buys.count} cards EUR ${built.buys.totalEur.toFixed(2)}`,
);

const compiled = compileDeck(deck, { roles, combos });
const cov = compiled.coverage;
console.log(
  `\nProfile coverage (${compiled.profiles.length} distinct cards): modelled ${cov.modelled}, text-only ${cov.textOnly}, unmodelled ${cov.unmodelled.length}`,
);
for (const u of cov.unmodelled) console.log(`  unmodelled: ${u.name} [${u.roles.join(", ")}]`);
for (const w of compiled.warnings) console.log(`  warning: ${w}`);
console.log(`Combos reachable for this deck: ${compiled.combos.length}`);

const opts = resolveOptions({ games, seed: 1 });
const t0 = performance.now();
const acc = runGoldfish(compiled, opts);
const seconds = (performance.now() - t0) / 1000;
console.log(
  `\n${games.toLocaleString("en")} games single-threaded in ${seconds.toFixed(2)} s: ${Math.round(games / seconds).toLocaleString("en")} games/s (${Math.round((games / seconds) * 60).toLocaleString("en")} games/min)`,
);

const r = toReport(acc);
const T = r.maxTurns;
const turnShare = (arr, t) => pct(arr[t - 1]);
console.log(`\nHeadlines (${r.games.toLocaleString("en")} games, ${T} turns):`);
console.log(`  keep a 7-card hand: ${pct(r.mulligan.keep7)}; mean mulligans ${r.mulligan.mean.toFixed(2)}`);
console.log(
  `  land drop on curve by turn 4: ${turnShare(r.lands.onCurve, 4)}; by turn 8: ${turnShare(r.lands.onCurve, Math.min(8, T))}`,
);
console.log(
  `  mean mana available turn 4: ${r.mana.meanAvailable[3].toFixed(2)}; turn 8: ${r.mana.meanAvailable[Math.min(7, T - 1)].toFixed(2)}`,
);
console.log(`  all colours by turn 4: ${turnShare(r.mana.allColours, 4)}`);
console.log(`  curve out: ${pct(r.curveOut)}; flood: ${pct(r.flood)}; decked: ${pct(r.decked)}`);
const by = r.commander.byTurn[0];
console.log(
  `  commander cast by turn 4: ${turnShare(by, 4)}; by turn 6: ${turnShare(by, Math.min(6, T))}; by turn ${T}: ${turnShare(by, T)}; never: ${pct(r.commander.never[0])}; median turn ${r.commander.median[0] ?? "never"}`,
);
if (r.combo) {
  console.log(
    `  combo assembled by turn ${T}: ${turnShare(r.combo.byTurn, T)}; median turn ${r.combo.median ?? "never"}; considered ${r.combo.considered}`,
  );
}
console.log(
  `  kill by turn ${T}: ${turnShare(r.kill.byTurn, T)}; median ${r.kill.median ?? "never"}; causes ${JSON.stringify(r.kill.causes)}`,
);
