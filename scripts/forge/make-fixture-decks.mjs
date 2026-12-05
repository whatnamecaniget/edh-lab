// Fixture decks for Forge: builds 4 Commander decks with core's `buildDeck` from `origin/data` (empty
// collection, 100 EUR buy budget, seed 1, like the P3 gate) for the most-played EDHREC commanders with
// pairwise different colour identities, and writes them as Forge `.dck` files plus `DckDeck` JSON.
// Usage: node --experimental-transform-types --no-warnings scripts/forge/make-fixture-decks.mjs [outDir]
// Default outDir: packages/forge-runner/fixtures/real/decks. Also refreshes fixtures/decks/deck-100.json
// (the first deck, input of the writer's golden test) when writing to the default dir.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { buildDeck } from "../../packages/core/src/index.ts";
import { forgeName, writeDck } from "../../packages/forge-runner/src/dck.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const defaultOut = join(root, "packages/forge-runner/fixtures/real/decks");
const outDir = resolve(process.argv[2] ?? defaultOut);
const COUNT = 4;

const git = (args) => spawnSync("git", args, { cwd: root, maxBuffer: 1024 * 1024 * 1024 });
if (git(["fetch", "origin", "data", "--depth", "1"]).status !== 0) {
  console.error("git fetch origin data failed; using the existing origin/data ref");
}
const json = (file) => {
  const r = git(["show", `origin/data:${file}`]);
  if (r.status !== 0) {
    console.error(`cannot read origin/data:${file}; run: git fetch origin data --depth 1`);
    process.exit(1);
  }
  return JSON.parse((file.endsWith(".gz") ? gunzipSync(r.stdout) : r.stdout).toString("utf8"));
};

const cards = json("cards.json.gz");
const edhrec = json("edhrec.json.gz");
const roles = json("roles.json");
const byOid = new Map(cards.map((c) => [c.oid, c]));

// Most-played commanders first; take the first COUNT whose colour identities share no colour.
const ranked = Object.entries(edhrec.commanders)
  .filter(([oid, page]) => byOid.has(oid) && typeof page.n === "number")
  .sort((a, b) => a[1].n - b[1].n)
  .map(([oid]) => byOid.get(oid));
const picked = [];
for (const c of ranked) {
  if (picked.length === COUNT) break;
  const used = picked.map((p) => p.ci).join("");
  if (c.ci === "" || [...c.ci].some((x) => used.includes(x))) continue;
  picked.push(c);
}
if (picked.length < COUNT) {
  // Five colours cannot give 4 disjoint two-colour identities; fall back to distinct identities.
  for (const c of ranked) {
    if (picked.length === COUNT) break;
    if (!picked.some((p) => p.ci === c.ci)) picked.push(c);
  }
}

const slug = (s) =>
  s
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");

mkdirSync(outDir, { recursive: true });
picked.forEach((commander, i) => {
  const built = buildDeck(commander, [], cards, edhrec, roles, {}, { seed: 1, budgetEur: 100 });
  const deck = {
    name: `Fixture ${i + 1} ${commander.name}`,
    commanders: [forgeName(commander)],
    cards: built.picks.map((p) => ({ name: forgeName(p.card), qty: p.qty })),
  };
  const total = 1 + deck.cards.reduce((n, c) => n + c.qty, 0);
  const file = `${i + 1}-${slug(commander.name)}`;
  writeFileSync(join(outDir, `${file}.dck`), writeDck(deck));
  if (i === 0 && outDir === defaultOut) {
    const fixtureDir = join(root, "packages/forge-runner/fixtures/decks");
    mkdirSync(fixtureDir, { recursive: true });
    writeFileSync(join(fixtureDir, "deck-100.json"), `${JSON.stringify(deck, null, 2)}\n`);
  }
  const layouts = built.picks.filter((p) => p.card.name.includes(" // ")).map((p) => p.card.name);
  console.log(
    `${file}.dck: ${commander.name} (${commander.ci}), ${total} cards, ${built.validation.errors?.length ?? "?"} validation errors${layouts.length ? `, multi-face: ${layouts.join("; ")}` : ""}`,
  );
});
