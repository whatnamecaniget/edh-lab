// Runs scripts/gate/optimise-request.mjs end to end on a tiny fixture (node --test; the CLI imports the TypeScript
// sources, so it runs in a child process with --experimental-transform-types) and checks the output with the
// runner's own parseRequest.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, "optimise-request.mjs");
const flags = ["--experimental-transform-types", "--no-warnings"];

const card = (oid, name, type, mv, text = "", ci = "B", extra = {}) => ({
  oid,
  name,
  layout: "normal",
  mc: "",
  mv,
  type,
  text,
  ci,
  colors: ci,
  kw: [],
  leg: { commander: "legal" },
  eur: 0.1,
  img: "",
  set: "tst",
  ...extra,
});

function fixture() {
  // Mana costs only matter to the goldfish (--prefilter): the good cards are one-mana rocks.
  const commander = card("cmd", "Test Commander", "Legendary Creature — Vampire", 4, "Flying", "B", {
    mc: "{2}{B}{B}",
  });
  const goods = Array.from({ length: 10 }, (_, i) =>
    card(`good${i}`, `Good ${i}`, "Artifact", 1, "{T}: Add {C}.", "", { rank: i + 1, mc: "{1}" }),
  );
  const others = Array.from({ length: 30 }, (_, i) =>
    card(`oth${i}`, `Other ${i}`, "Sorcery", 3, "Draw.", "B", { rank: 100 + i, mc: "{2}{B}" }),
  );
  const swamp = card("swamp", "Swamp", "Basic Land — Swamp", 0, "", "B");
  const vanillas = [
    card("v0", "Zero Bear", "Creature — Bear", 0, "", "B"),
    ...Array.from({ length: 11 }, (_, i) =>
      card(`v${i + 1}`, `Vanilla ${i + 1}`, "Creature — Bear", 1 + (i % 3), "", "B"),
    ),
    card("vr", "Red Bear", "Creature — Bear", 1, "", "R"),
    card("vt", "Text Bear", "Creature — Bear", 1, "Trample", "B"),
    card("vi", "Illegal Bear", "Creature — Bear", 1, "", "B", { leg: { commander: "banned" } }),
  ];
  const deckCards = [...goods, ...others, swamp].map((c) => ({
    oid: c.oid,
    name: c.name,
    qty: c.oid === "swamp" ? 59 : 1,
  }));
  const deck = {
    id: "deck-1",
    name: "Test Commander",
    legal: true,
    bracket: 3,
    power: 5,
    commanders: [{ oid: "cmd", name: "Test Commander" }],
    cards: deckCards,
    unmatched: [],
  };
  const others3 = [2, 3, 4].map((n) => ({
    ...deck,
    id: `deck-${n}`,
    name: `Opponent ${n}`,
    commanders: [{ oid: `c${n}`, name: `Other ${n}` }],
  }));
  const archetypes = {
    app: "edh-lab",
    kind: "gauntlet",
    schema: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    decks: [deck, ...others3],
  };
  const cards = [commander, ...goods, ...others, swamp, ...vanillas];
  const roles = { ramp: goods.map((g) => g.oid), removal: [], draw: ["oth0"], "mana-rock": ["swamp"] };
  const dir = mkdtempSync(join(tmpdir(), "t118-"));
  const paths = {
    archetypes: join(dir, "arch.json"),
    cards: join(dir, "cards.json.gz"),
    roles: join(dir, "roles.json"),
    out: join(dir, "req.json"),
  };
  writeFileSync(paths.archetypes, JSON.stringify(archetypes));
  writeFileSync(paths.cards, gzipSync(JSON.stringify(cards)));
  writeFileSync(paths.roles, JSON.stringify(roles));
  return { paths, deck, cards };
}

const run = (paths, extra = []) =>
  spawnSync(
    process.execPath,
    [
      ...flags,
      cli,
      "--archetypes",
      paths.archetypes,
      "--cards",
      paths.cards,
      "--roles",
      paths.roles,
      "--out",
      paths.out,
      "--deck",
      "deck-1",
      ...extra,
    ],
    { encoding: "utf8" },
  );

const parseWithRunner = (file) =>
  spawnSync(
    process.execPath,
    [
      ...flags,
      "--input-type=module",
      "-e",
      `import {readFileSync} from "node:fs"; import {parseRequest} from ${JSON.stringify(new URL("../../packages/forge-runner/src/run/plan.ts", import.meta.url).href)};
const r = parseRequest(JSON.parse(readFileSync(${JSON.stringify(file)}, "utf8"))); console.log(JSON.stringify({purpose: r.purpose, n: r.gauntlet.decks.length}));`,
    ],
    { encoding: "utf8" },
  );

test("builds an optimise request that the runner's parseRequest accepts", () => {
  const { paths } = fixture();
  const r = run(paths, ["--swap", "4"]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(parseWithRunner(paths.out).stdout), { purpose: "optimise", n: 3 });
});

test("baseline swaps the best 4 good cards for vanilla creatures; variants restore them", () => {
  const { paths, deck } = fixture();
  const r = run(paths, ["--swap", "4"]);
  assert.equal(r.status, 0, r.stderr);
  const req = JSON.parse(readFileSync(paths.out, "utf8"));
  assert.equal(req.opponents, "archetypes");
  const [base, all, half] = req.gauntlet.decks;
  const oids = (d) => d.cards.map((c) => c.oid);
  const total = (d) => d.cards.reduce((n, c) => n + c.qty, 0);
  for (const d of [base, all, half]) {
    assert.equal(total(d), 99, "99 cards + commander = 100");
    assert.equal(new Set(oids(d)).size, oids(d).length, "no card twice");
    assert.deepEqual(d.commanders, deck.commanders);
    assert.ok(d.key && d.unmatched.length === 0);
    assert.ok(
      !oids(d).some((o) => ["vr", "vt", "vi"].includes(o)),
      "fillers are legal, vanilla and in colour identity",
    );
  }
  assert.equal(base.cards.filter((c) => c.oid.startsWith("good")).length, 6);
  assert.deepEqual(
    oids(all),
    deck.cards.map((c) => c.oid),
    "variant 1 is the original list",
  );
  // the best half (good0, good1) is back in variant 2; good2 and good3 are still swapped out
  assert.ok(oids(half).includes("good0") && oids(half).includes("good1"));
  assert.ok(!oids(half).includes("good2") && !oids(half).includes("good3"));
  assert.equal(new Set(req.gauntlet.decks.map((d) => d.key)).size, 3);
  assert.equal(new Set(req.gauntlet.decks.map((d) => d.id)).size, 3);
  assert.ok(!req.gauntlet.decks.some((d) => d.id === "deck-1"), "ids differ from every archetype deck");
});

test("--no-half leaves one variant; the request stays under the 60,000 character limit", () => {
  const { paths } = fixture();
  const r = run(paths, ["--swap", "4", "--no-half"]);
  assert.equal(r.status, 0, r.stderr);
  const text = readFileSync(paths.out, "utf8");
  assert.equal(JSON.parse(text).gauntlet.decks.length, 2);
  assert.ok(text.length < 60_000);
});

test("--games sets the budget the design plays (a whole number of seats per deck)", () => {
  const { paths } = fixture();
  const r = run(paths, ["--swap", "4", "--games", "480"]);
  assert.equal(r.status, 0, r.stderr);
  const req = JSON.parse(readFileSync(paths.out, "utf8"));
  assert.ok(req.games <= 480 && req.games % (3 * 8) === 0, `games ${req.games}`);
});

test("fails with a plain message when the deck has too few good cards or fillers", () => {
  const { paths } = fixture();
  const r = run(paths, ["--swap", "12"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /good non-land cards|vanilla filler/);
});

test("--prefilter scores more candidates in the goldfish, keeps the best and records the delta under meta", () => {
  const { paths } = fixture();
  const r = run(paths, ["--swap", "4", "--prefilter", "--prefilter-games", "300"]);
  assert.equal(r.status, 0, r.stderr);
  const summary = JSON.parse(r.stdout);
  assert.equal(summary.goldfish.candidates, 7, "all, best half, other half and 4 single restores");
  const req = JSON.parse(readFileSync(paths.out, "utf8"));
  const [base, ...variants] = req.gauntlet.decks;
  assert.equal(variants.length, 2, "keeps as many variants as without the filter");
  assert.equal(base.id, "t118-baseline");
  assert.equal(base.meta.goldfish.role, "baseline");
  assert.equal(variants[0].id, "t118-restore-all", "restoring every rock is the goldfish's best");
  variants.forEach((d, i) => {
    const g = d.meta.goldfish;
    assert.equal(g.role, "variant");
    assert.equal(g.rank, i + 1);
    assert.equal(g.games, 300);
    assert.equal(g.note, "goldfish estimate, not a result");
    assert.ok(g.lo <= g.delta && g.delta <= g.hi);
  });
  assert.ok(variants[0].meta.goldfish.delta < 0, "restoring the rocks is faster than the weakened baseline");
  // The runner accepts it: meta is ignored and the keys still match the lists.
  assert.deepEqual(JSON.parse(parseWithRunner(paths.out).stdout), { purpose: "optimise", n: 3 });
});

test("without --prefilter the request carries no meta (today's behaviour)", () => {
  const { paths } = fixture();
  const r = run(paths, ["--swap", "4"]);
  assert.equal(r.status, 0, r.stderr);
  const req = JSON.parse(readFileSync(paths.out, "utf8"));
  assert.ok(req.gauntlet.decks.every((d) => d.meta === undefined));
  assert.deepEqual(
    req.gauntlet.decks.map((d) => d.id),
    ["t118-baseline", "t118-restore-all", "t118-restore-half"],
  );
});
