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
  // Upgrades for --groups: cards on the commander's EDHREC page that the deck lacks, three per role and two
  // with no role, plus an off-colour removal spell the upgrader must never suggest.
  const ups = [
    ...[0, 1, 2].map((i) =>
      card(`rock${i}`, `New Rock ${i}`, "Artifact", 2, "{T}: Add {C}.", "", { mc: "{2}" }),
    ),
    ...[0, 1, 2].map((i) =>
      card(`kill${i}`, `Kill ${i}`, "Instant", 2, "Destroy target creature.", "B", { mc: "{1}{B}" }),
    ),
    ...[0, 1, 2].map((i) =>
      card(`think${i}`, `Think ${i}`, "Sorcery", 2, "Draw two cards.", "B", { mc: "{1}{B}" }),
    ),
    ...[0, 1].map((i) =>
      card(`beast${i}`, `Beast ${i}`, "Creature — Beast", 3, "Lifelink", "B", { mc: "{2}{B}" }),
    ),
    card("redkill", "Red Kill", "Instant", 1, "Deal 3 damage.", "R", { mc: "{R}" }),
  ];
  const edhrec = {
    commanders: {
      cmd: { deckCount: 100, themes: [], cards: ups.map((c, i) => [c.oid, 80 - i, 0.2]) },
    },
  };
  const cards = [commander, ...goods, ...others, swamp, ...vanillas, ...ups];
  const roles = {
    ramp: [...goods.map((g) => g.oid), "rock0", "rock1", "rock2"],
    removal: ["kill0", "kill1", "kill2", "redkill"],
    draw: ["oth0", "think0", "think1", "think2"],
    "mana-rock": ["swamp"],
  };
  const dir = mkdtempSync(join(tmpdir(), "t118-"));
  const paths = {
    archetypes: join(dir, "arch.json"),
    cards: join(dir, "cards.json.gz"),
    roles: join(dir, "roles.json"),
    edhrec: join(dir, "edhrec.json.gz"),
    collection: join(dir, "collection.json"),
    out: join(dir, "req.json"),
  };
  writeFileSync(paths.edhrec, gzipSync(JSON.stringify(edhrec)));
  // Owned: one removal spell and one draw spell (the best value of each is a buy, so owned-first shows).
  writeFileSync(
    paths.collection,
    JSON.stringify([
      { oid: "kill2", qty: 1 },
      { oid: "think2", qty: 1 },
    ]),
  );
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

const runGroups = (paths, extra = []) =>
  run(paths, [
    "--groups",
    "--edhrec",
    paths.edhrec,
    "--collection",
    paths.collection,
    "--prefilter-games",
    "100",
    ...extra,
  ]);

test("--groups: the real list is the baseline and each role group is one variant, ordered by the goldfish", () => {
  const { paths, deck } = fixture();
  const r = runGroups(paths);
  assert.equal(r.status, 0, r.stderr);
  const req = JSON.parse(readFileSync(paths.out, "utf8"));
  assert.equal(req.purpose, "optimise");
  const [base, ...variants] = req.gauntlet.decks;
  const oids = (d) => d.cards.map((c) => c.oid);
  // No weakening: the baseline is the deck as listed.
  assert.equal(base.id, "t121c-baseline");
  assert.deepEqual(base.cards, deck.cards);
  assert.equal(base.meta.goldfish.role, "baseline");
  assert.deepEqual(
    variants.map((d) => d.meta.group).sort(),
    ["all", "draw", "other", "ramp", "removal"],
    "four role groups and all of them",
  );
  variants.forEach((d, i) => {
    assert.equal(d.id, `t121c-${d.meta.group}`);
    assert.equal(d.meta.goldfish.rank, i + 1, "ordered by the goldfish");
    assert.equal(d.meta.goldfish.games, 100);
    assert.match(d.meta.label, /\d swaps?/);
    assert.ok(d.meta.swaps.length > 0);
    for (const s of d.meta.swaps) {
      assert.ok(typeof s.in === "string" && typeof s.out === "string", JSON.stringify(s));
      // Reasons ride on the role groups; "all" repeats only the names.
      if (d.meta.group === "all") assert.equal(s.reasons, undefined);
      else assert.ok(Array.isArray(s.reasons) && s.reasons.length > 0, JSON.stringify(s));
    }
    assert.equal(
      d.cards.reduce((n, c) => n + c.qty, 0),
      99,
    );
    assert.equal(new Set(oids(d)).size, oids(d).length, "singleton");
    assert.deepEqual(d.commanders, deck.commanders, "commanders untouched");
    assert.ok(!oids(d).includes("redkill"), "colour identity");
    // The list is the baseline with exactly the variant's swaps made.
    const names = (a, b) => a.cards.filter((c) => !oids(b).includes(c.oid)).map((c) => c.name);
    assert.deepEqual(names(d, base).sort(), d.meta.swaps.map((s) => s.in).sort());
    assert.deepEqual(names(base, d).sort(), d.meta.swaps.map((s) => s.out).sort());
  });
  const byGroup = Object.fromEntries(variants.map((d) => [d.meta.group, d.meta.swaps]));
  assert.deepEqual(byGroup.ramp.map((s) => s.in).sort(), ["New Rock 0", "New Rock 1", "New Rock 2"]);
  assert.deepEqual(byGroup.other.map((s) => s.in).sort(), ["Beast 0", "Beast 1"]);
  assert.equal(byGroup.removal[0].in, "Kill 2", "owned cards first");
  assert.equal(byGroup.removal[0].owned, true);
  assert.ok(byGroup.removal[0].reasons.includes("You own it."));
  assert.equal(byGroup.draw[0].in, "Think 2");
  const roleSwaps = ["ramp", "removal", "draw", "other"].flatMap((g) => byGroup[g].map((s) => s.in));
  assert.equal(new Set(roleSwaps).size, roleSwaps.length, "groups never share a swap");
  const outs = ["ramp", "removal", "draw", "other"].flatMap((g) => byGroup[g].map((s) => s.out));
  assert.equal(new Set(outs).size, outs.length, "no card is cut by two groups");
  assert.deepEqual(byGroup.all.map((s) => s.in).sort(), [...roleSwaps].sort());
  assert.equal(new Set(req.gauntlet.decks.map((d) => d.key)).size, req.gauntlet.decks.length);
  assert.deepEqual(JSON.parse(parseWithRunner(paths.out).stdout), { purpose: "optimise", n: 6 });
  const summary = JSON.parse(r.stdout);
  assert.equal(summary.groups.length, 5);
  assert.ok(summary.groups.every((g) => g.group && g.label && g.swaps.length > 0));
  assert.match(summary.groupWarning, /ramp has 3.*under 6 swaps/);
});

test("--groups is deterministic and --keep sends only the goldfish's best", () => {
  const { paths } = fixture();
  assert.equal(runGroups(paths).status, 0);
  const first = JSON.parse(readFileSync(paths.out, "utf8")).gauntlet.decks.map((d) => [d.key, d.meta]);
  assert.equal(runGroups(paths).status, 0);
  const again = JSON.parse(readFileSync(paths.out, "utf8")).gauntlet.decks.map((d) => [d.key, d.meta]);
  assert.deepEqual(again, first);
  const r = runGroups(paths, ["--keep", "2"]);
  assert.equal(r.status, 0, r.stderr);
  const decks = JSON.parse(readFileSync(paths.out, "utf8")).gauntlet.decks;
  assert.equal(decks.length, 3);
  assert.deepEqual(
    decks.slice(1).map((d) => d.key),
    first.slice(1, 3).map(([k]) => k),
  );
});

test("--groups without a collection buys every card; fails plainly when the upgrader finds nothing", () => {
  const { paths } = fixture();
  const r = run(paths, ["--groups", "--edhrec", paths.edhrec, "--prefilter-games", "50"]);
  assert.equal(r.status, 0, r.stderr);
  const decks = JSON.parse(readFileSync(paths.out, "utf8")).gauntlet.decks;
  assert.ok(decks.slice(1).every((d) => d.meta.swaps.every((s) => !s.owned)));
  writeFileSync(paths.edhrec, gzipSync(JSON.stringify({ commanders: {} })));
  const none = run(paths, ["--groups", "--edhrec", paths.edhrec, "--prefilter-games", "50"]);
  assert.notEqual(none.status, 0);
  assert.match(none.stderr, /no swaps/);
});

const runStructural = (paths, extra = []) =>
  run(paths, ["--structural", "--edhrec", paths.edhrec, "--prefilter-games", "100", ...extra]);

test("--structural: the real list is the baseline; land and role-count variants ordered by the goldfish", () => {
  const { paths, deck } = fixture();
  const r = runStructural(paths, ["--collection", paths.collection]);
  assert.equal(r.status, 0, r.stderr);
  const req = JSON.parse(readFileSync(paths.out, "utf8"));
  assert.equal(req.purpose, "optimise");
  const [base, ...variants] = req.gauntlet.decks;
  const qty = (d, oid) => d.cards.filter((c) => c.oid === oid).reduce((n, c) => n + c.qty, 0);
  const oids = (d) => d.cards.map((c) => c.oid);
  // No weakening: the baseline is the deck as listed.
  assert.equal(base.id, "t121d-baseline");
  assert.deepEqual(base.cards, deck.cards);
  assert.equal(base.meta.goldfish.role, "baseline");
  // The deck has no removal and one draw spell, so removal-3 and draw-3 cannot be made.
  assert.deepEqual(variants.map((d) => d.meta.group).sort(), [
    "draw+3",
    "lands+2",
    "lands-2",
    "ramp+3",
    "ramp-3",
    "removal+3",
  ]);
  variants.forEach((d, i) => {
    assert.equal(d.id, `t121d-${d.meta.group}`);
    assert.equal(d.meta.goldfish.rank, i + 1, "ordered by the goldfish");
    assert.equal(d.meta.goldfish.games, 100);
    assert.match(d.meta.label, /^(Lands|Ramp|Removal|Card draw) [+-]\d \(\d+ to \d+\)$/);
    assert.equal(d.meta.swaps.length, d.meta.group.startsWith("lands") ? 2 : 3);
    for (const s of d.meta.swaps)
      assert.ok(Array.isArray(s.reasons) && s.reasons.length > 0, JSON.stringify(s));
    assert.equal(
      d.cards.reduce((n, c) => n + c.qty, 0),
      99,
      "99 cards + commander = 100",
    );
    assert.equal(new Set(oids(d)).size, oids(d).length, "one entry per card");
    for (const c of d.cards) if (c.oid !== "swamp") assert.equal(c.qty, 1, `singleton: ${c.name}`);
    assert.deepEqual(d.commanders, deck.commanders, "commanders untouched");
    assert.ok(!oids(d).some((o) => ["redkill", "vr", "vi"].includes(o)), "colour identity and legality");
  });
  const by = Object.fromEntries(variants.map((d) => [d.meta.group, d]));
  const names = (g, side) => by[g].meta.swaps.map((s) => s[side]).sort();
  // Land count: two Swamps more or fewer (the only basic; the deck's costs are black).
  assert.equal(qty(by["lands+2"], "swamp"), 61);
  assert.equal(qty(by["lands-2"], "swamp"), 57);
  assert.deepEqual(names("lands+2", "in"), ["Swamp", "Swamp"]);
  assert.deepEqual(names("lands+2", "out"), ["Other 28", "Other 29"], "the weakest spells with no role");
  assert.deepEqual(names("lands-2", "in"), ["Beast 0", "Beast 1"], "the best cards with no role");
  // Role counts: the fixture's roles move by three.
  assert.deepEqual(names("ramp+3", "in"), ["New Rock 0", "New Rock 1", "New Rock 2"]);
  assert.deepEqual(names("ramp+3", "out"), ["Other 27", "Other 28", "Other 29"]);
  assert.deepEqual(names("ramp-3", "out"), ["Good 7", "Good 8", "Good 9"], "the least played rocks");
  assert.deepEqual(by["ramp-3"].meta.label, "Ramp -3 (10 to 7)");
  assert.equal(by["removal+3"].meta.swaps[0].in, "Kill 2", "owned cards first");
  assert.equal(by["removal+3"].meta.swaps[0].owned, true);
  assert.deepEqual(names("draw+3", "in"), ["Think 0", "Think 1", "Think 2"]);
  assert.equal(new Set(req.gauntlet.decks.map((d) => d.key)).size, req.gauntlet.decks.length);
  assert.deepEqual(JSON.parse(parseWithRunner(paths.out).stdout), { purpose: "optimise", n: 7 });
  const summary = JSON.parse(r.stdout);
  assert.equal(summary.structural.length, 6);
  assert.ok(summary.structural.every((g) => g.group && g.label && g.swaps.length > 0));
  assert.equal(summary.goldfish.candidates, 6);
});

test("--structural is deterministic and --keep sends only the goldfish's best", () => {
  const { paths } = fixture();
  assert.equal(runStructural(paths).status, 0);
  const first = JSON.parse(readFileSync(paths.out, "utf8")).gauntlet.decks.map((d) => [d.key, d.meta]);
  assert.equal(runStructural(paths).status, 0);
  const again = JSON.parse(readFileSync(paths.out, "utf8")).gauntlet.decks.map((d) => [d.key, d.meta]);
  assert.deepEqual(again, first);
  const r = runStructural(paths, ["--keep", "3"]);
  assert.equal(r.status, 0, r.stderr);
  const decks = JSON.parse(readFileSync(paths.out, "utf8")).gauntlet.decks;
  assert.equal(decks.length, 4);
  assert.deepEqual(
    decks.slice(1).map((d) => d.key),
    first.slice(1, 4).map(([k]) => k),
  );
});

test("--structural and --groups cannot be used together", () => {
  const { paths } = fixture();
  const r = runStructural(paths, ["--groups"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--structural or --groups/);
});

test("--structural --only limits the groups; without --keep it sends as many as fit under the request limit", () => {
  const { paths } = fixture();
  const r = runStructural(paths, ["--only", "lands-2,lands+2"]);
  assert.equal(r.status, 0, r.stderr);
  const decks = JSON.parse(readFileSync(paths.out, "utf8")).gauntlet.decks;
  assert.deepEqual(
    decks
      .slice(1)
      .map((d) => d.meta.group)
      .sort(),
    ["lands+2", "lands-2"],
  );
  assert.deepEqual(JSON.parse(r.stdout).notSent, []);
  const bad = runStructural(paths, ["--only", "lands+3"]);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /--only: unknown group lands\+3/);
});

test("fitRequest drops the goldfish's last variants until the request fits", () => {
  // A fake builder: each list adds 100 characters; the limit allows the baseline and two variants.
  const code = `import { fitRequest } from ${JSON.stringify(new URL("./optimise-request.mjs", import.meta.url).href)};
const build = (lists) => ({ request: { text: "x".repeat(100 * lists.length) }, design: {} });
const fit = fitRequest({ baseline: "base", kept: ["a", "b", "c"], build, maxChars: 330 });
let error = null;
try { fitRequest({ baseline: "base", kept: ["a"], build, maxChars: 150 }); } catch (e) { error = e.message; }
console.log(JSON.stringify({ notSent: fit.notSent, chars: fit.request.text.length, error }));`;
  const r = spawnSync(process.execPath, [...flags, "--input-type=module", "-e", code], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out.notSent, ["c"]);
  assert.equal(out.chars, 300);
  assert.match(out.error, /over 150/);
});
