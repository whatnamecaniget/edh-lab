// Runs scripts/tune/tune.mjs end to end on a tiny data dir (node --test; the CLI imports the TypeScript
// sources, so it runs in a child process with --experimental-transform-types).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, "tune.mjs");

const card = (oid, name, type, mc, mv, text = "", ci = "B", pow) => ({
  oid,
  name,
  layout: "normal",
  mc,
  mv,
  type,
  text,
  ci,
  colors: ci,
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
  ...(pow === undefined ? {} : { pow }),
});

const cards = [
  card("cmdr", "Ritual Commander", "Legendary Creature — Human", "{4}", 4, "", "B", "3"),
  card("swamp", "Swamp", "Basic Land — Swamp", "", 0, "({T}: Add {B}.)"),
  ...Array.from({ length: 15 }, (_, i) =>
    card(`rit-${i}`, `Ritual ${i}`, "Instant", "{B}", 1, "Add {B}{B}{B}."),
  ),
  ...Array.from({ length: 46 }, (_, i) => card(`three-${i}`, `Three ${i}`, "Artifact", "{3}", 3, "", "")),
];
const ref = (c) => ({ oid: c.oid, name: c.name });
const deck = {
  id: "toy",
  name: "Ritual toy",
  legal: true,
  bracket: 2,
  power: 3,
  commanders: [ref(cards[0])],
  cards: [{ ...ref(cards[1]), qty: 38 }, ...cards.slice(2).map((c) => ({ ...ref(c), qty: 1 }))],
  unmatched: [],
};
const broken = {
  ...deck,
  id: "broken",
  name: "Broken",
  cards: [{ oid: "nope", name: "Not A Card", qty: 99 }],
};
const request = (decks) => ({
  schema: 1,
  games: 100,
  opponents: "archetypes",
  gauntlet: { app: "edh-lab", kind: "gauntlet", schema: 1, exportedAt: "2026-01-01T00:00:00.000Z", decks },
});

/** A temp dir with the request, a data dir holding cards.json.gz, and room for the output. */
function setup(decks) {
  const dir = mkdtempSync(join(tmpdir(), "edh-tune-"));
  const paths = {
    data: join(dir, "data"),
    out: join(dir, "out"),
    request: join(dir, "request.json"),
    summary: join(dir, "summary.md"),
  };
  writeFileSync(paths.request, JSON.stringify(request(decks)));
  mkdirSync(paths.data, { recursive: true });
  writeFileSync(join(paths.data, "cards.json.gz"), gzipSync(JSON.stringify(cards)));
  return paths;
}

function run(paths, extra = []) {
  return spawnSync(
    process.execPath,
    [
      "--experimental-transform-types",
      "--no-warnings",
      cli,
      "--request",
      paths.request,
      "--data",
      paths.data,
      "--out",
      paths.out,
      "--summary",
      paths.summary,
      "--candidates",
      "6",
      "--select-games",
      "200",
      "--refine-games",
      "400",
      "--refine-rounds",
      "2",
      "--ablation-games",
      "400",
      "--held-out-games",
      "2000",
      "--max-turns",
      "8",
      ...extra,
    ],
    { encoding: "utf8" },
  );
}

test("tune.mjs writes policy/<deckKey>.json with held-out results and a summary", () => {
  const paths = setup([deck]);
  const r = run(paths);
  assert.equal(r.status, 0, r.stderr);
  const files = readdirSync(join(paths.out, "policy"));
  assert.equal(files.length, 1);
  assert.match(files[0], /^[0-9a-f]{16}\.json$/);
  const file = JSON.parse(readFileSync(join(paths.out, "policy", files[0]), "utf8"));
  assert.equal(file.schema, 1);
  assert.equal(`${file.deckKey}.json`, files[0]);
  assert.equal(file.deck.name, "Ritual toy");
  assert.equal(file.heldOut.games, 2000);
  assert.equal(file.improved, true);
  assert.equal(file.policy.holdOnceMana, 1);
  assert.ok(file.heldOut.difference.hi < 0);
  assert.ok(file.heldOut.keyTurnDifference.mean < 0);
  assert.equal(typeof file.heldOut.manaDifference.mean, "number");
  assert.match(file.verdict, /^Tuned policy published/);
  assert.match(file.heldOut.tradeOff, /^Plan online earlier/);
  assert.ok(Array.isArray(file.rules) && file.rules.length > 0);
  assert.ok(file.heldOut.before.report.games === 2000 && file.heldOut.after.report.games === 2000);
  const summary = readFileSync(paths.summary, "utf8");
  assert.match(summary, /Ritual toy/);
  assert.match(summary, /Tuned policy published/);
  assert.match(summary, /key turn/);
});

test("tune.mjs: a deck that cannot be resolved fails, the others are still written (exit 1)", () => {
  const paths = setup([broken, deck]);
  const r = run(paths);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /broken/);
  assert.equal(readdirSync(join(paths.out, "policy")).length, 1);
});

test("tune.mjs: bad arguments exit 2", () => {
  const paths = setup([deck]);
  assert.equal(run(paths, ["--opponents", "2"]).status, 2);
  assert.equal(run(paths, ["--held-out-games", "1"]).status, 2);
});
