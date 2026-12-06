// Runs scripts/gate/optimise-gate.mjs on synthetic data directories (node --test; the CLI imports the TypeScript
// sources, so it runs in a child process with --experimental-transform-types).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const cli = join(dirname(fileURLToPath(import.meta.url)), "optimise-gate.mjs");

const card = (oid, name, type, mc, mv, ci = "B") => ({
  oid,
  name,
  layout: "normal",
  mc,
  mv,
  type,
  text: "",
  ci,
  colors: ci,
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
});
const cards = [
  card("cmdr", "Gate Commander", "Legendary Creature — Human", "{4}", 4),
  card("swamp", "Swamp", "Basic Land — Swamp", "", 0),
  ...Array.from({ length: 60 }, (_, i) => card("c" + i, "Gate Card " + i, "Artifact", "{3}", 3, "")),
  card("other", "Stray Real Card", "Instant", "{B}", 1),
];
const ref = (c) => ({ oid: c.oid, name: c.name });
const deck = {
  id: "toy",
  name: "Toy",
  legal: true,
  bracket: 2,
  power: 3,
  commanders: [ref(cards[0])],
  cards: [{ ...ref(cards[1]), qty: 39 }, ...cards.slice(2, 62).map((c) => ({ ...ref(c), qty: 1 }))],
  unmatched: [],
};
// 1 commander + 39 + 60 = 100 cards.
const request = {
  schema: 1,
  games: 100,
  opponents: "archetypes",
  gauntlet: {
    app: "edh-lab",
    kind: "gauntlet",
    schema: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    decks: [deck],
  },
};

const gz = (v) => gzipSync(JSON.stringify(v));
const counts = (key, games, wins) => ({ key, games, wins, nights: 1 });
const night = (experiment, date, arms, groups, gamesPerPod = 1) => ({
  schema: 1,
  date,
  experiment,
  baseline: arms[0],
  arms: arms.map((a, i) => ({
    key: a,
    id: "d" + i,
    name: "Deck " + i,
    role: i === 0 ? "baseline" : "variant",
  })),
  gamesPerPod,
  groups,
  counts: [],
  timeouts: [],
});

/** A data dir; `files` maps relative path to Buffer or string. */
function dataDir(files) {
  const dir = mkdtempSync(join(tmpdir(), "edh-gate5-"));
  for (const [p, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), content);
  }
  return dir;
}
const run = (dir, extra = []) =>
  spawnSync(
    process.execPath,
    ["--experimental-transform-types", "--no-warnings", cli, "--data", dir, ...extra],
    {
      encoding: "utf8",
    },
  );

/** Totals and one night file for a weakened baseline (8 good cards swapped for filler) against its variant. */
const experiment = (baseWins, varWins, games = 200, planned = 200) => ({
  "forge/optimise-totals.json.gz": gz({
    schema: 1,
    updated: "2026-12-07",
    nights: ["2026-12-07/exp1"],
    counts: [counts("base", games, baseWins), counts("fix", games, varWins)],
    timeouts: { base: 0, fix: 0 },
  }),
  "forge/optimise-2026-12-07-exp1.json.gz": gz(
    night("exp1", "2026-12-07", ["base", "fix"], { planned, complete: planned }),
  ),
});

const guideFile = (text, extra = {}) => ({
  schema: 1,
  deckKey: "k1",
  deckId: "toy",
  deckName: "Toy",
  model: "m",
  attempts: 1,
  check: { ok: true, cards: ["Gate Card 1"] },
  guide: {
    schema: 1,
    commanders: ["Gate Commander"],
    colourIdentity: "B",
    cardCount: 100,
    planSummary: [{ text }],
    openingHands: [],
    mulligan: [],
    turnByTurn: [],
    combos: [],
    matchups: [],
    mistakes: [],
    ...extra,
  },
});

test("no optimise run and no guide: both rows PENDING, exit 0, status pending run", () => {
  const r = run(dataDir({ "cards.json.gz": gz(cards) }));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /PENDING F12/);
  assert.match(r.stdout, /PENDING F13/);
  assert.match(r.stdout, /Gate status: pending run/);
});

test("--strict still exits 0 while pending", () => {
  assert.equal(run(dataDir({}), ["--strict"]).status, 0);
});

test("F12 PASS: a variant far above a weakened baseline is better at adjusted p < 0.05", () => {
  const r = run(dataDir({ "cards.json.gz": gz(cards), ...experiment(40, 90) }), ["--strict"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /PASS F12/);
  assert.match(r.stdout, /better/);
});

test("F12 FAIL: equal arms are inconclusive; --strict exits 1, default exits 0", () => {
  const files = { "cards.json.gz": gz(cards), ...experiment(60, 61) };
  const strict = run(dataDir(files), ["--strict"]);
  assert.equal(strict.status, 1);
  assert.match(strict.stdout, /FAIL F12/);
  assert.match(strict.stdout, /Gate: FAILED/);
  assert.equal(run(dataDir(files)).status, 0);
});

test("F12: a big difference before the planned games is not judged (inconclusive)", () => {
  const r = run(dataDir({ "cards.json.gz": gz(cards), ...experiment(10, 40, 50, 400) }));
  assert.match(r.stdout, /FAIL F12/);
  assert.match(r.stdout, /no verdict yet/);
});

test("F12: a run the totals do not hold is ignored (PENDING)", () => {
  const files = experiment(40, 90);
  files["forge/optimise-totals.json.gz"] = gz({
    schema: 1,
    updated: "2026-12-07",
    nights: [],
    counts: [],
    timeouts: {},
  });
  const r = run(dataDir({ "cards.json.gz": gz(cards), ...files }));
  assert.match(r.stdout, /PENDING F12/);
});

test("F13 PASS without a request: real card names, recorded check ok", () => {
  const r = run(
    dataDir({
      "cards.json.gz": gz(cards),
      "guide/k1.json": JSON.stringify(guideFile("Play [[Gate Card 1]] early, then [[Swamp]].")),
    }),
  );
  assert.match(r.stdout, /PASS F13/);
  assert.match(r.stdout, /from the file alone/);
});

test("F13 FAIL: a bracketed name that is not a card", () => {
  const r = run(
    dataDir({
      "cards.json.gz": gz(cards),
      "guide/k1.json": JSON.stringify(guideFile("Play [[Gate Cardd 1]] early.")),
    }),
    ["--strict"],
  );
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL F13/);
  assert.match(r.stdout, /Gate Cardd 1/);
});

test("F13 FAIL: the recorded check was not ok", () => {
  const f = guideFile("Play [[Swamp]].");
  f.check.ok = false;
  const r = run(dataDir({ "cards.json.gz": gz(cards), "guide/k1.json": JSON.stringify(f) }));
  assert.match(r.stdout, /FAIL F13/);
});

test("F13 with --request: full checkGuide passes a clean guide against its deck", () => {
  const dir = dataDir({
    "cards.json.gz": gz(cards),
    "request.json": JSON.stringify(request),
    "guide/k1.json": JSON.stringify(guideFile("Play [[Gate Card 1]] early.")),
  });
  const r = run(dir, ["--request", join(dir, "request.json")]);
  assert.match(r.stdout, /PASS F13/);
  assert.match(r.stdout, /1 checked against the full deck/);
});

test("F13 with --request: a real card that is not in the deck fails", () => {
  const dir = dataDir({
    "cards.json.gz": gz(cards),
    "request.json": JSON.stringify(request),
    "guide/k1.json": JSON.stringify(guideFile("Play [[Stray Real Card]] early.")),
  });
  const r = run(dir, ["--request", join(dir, "request.json")]);
  assert.match(r.stdout, /FAIL F13/);
  assert.match(r.stdout, /not-in-deck/);
});

test("F13 FAIL when guides exist but cards.json.gz is missing", () => {
  const r = run(dataDir({ "guide/k1.json": JSON.stringify(guideFile("x")) }));
  assert.match(r.stdout, /FAIL F13/);
});

test("bad argument exits 2", () => {
  assert.equal(run(dataDir({}), ["--nope"]).status, 2);
});
