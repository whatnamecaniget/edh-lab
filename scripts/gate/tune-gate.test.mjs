// Tests scripts/gate/tune-gate.mjs: pure checks plus the CLI on synthetic data directories.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { checkAI1, checkAI2, parseArgv } from "./tune-gate.mjs";

const cli = join(dirname(fileURLToPath(import.meta.url)), "tune-gate.mjs");
const ok = (over = {}, held = {}) => ({
  deckKey: "k1",
  deck: { name: "D" },
  improved: true,
  objective: { minEffect: 0.02, maxTurns: 10 },
  heldOut: {
    games: 2000,
    before: { objective: 3 },
    after: { objective: 2.8 },
    difference: { mean: -0.2, lo: -0.3, hi: -0.1 },
    keyTurnDifference: { mean: -0.2, lo: -0.3, hi: -0.1 },
    manaDifference: { mean: -1, lo: -2, hi: 0 },
    tradeOff: "trade-off sentence",
    ...held,
  },
  ...over,
});
const notesStop = "# Notes\n\n## Decision\n\n**STOP** recorded.\n\n## Other\nGO\n";
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
const dataDir = (files) => {
  const d = mkdtempSync(join(tmpdir(), "tg-"));
  mkdirSync(join(d, "policy"));
  for (const [i, f] of files.entries()) writeFileSync(join(d, "policy", `f${i}.json`), JSON.stringify(f));
  return d;
};
const notesFile = (t) => {
  const f = join(mkdtempSync(join(tmpdir(), "tn-")), "n.md");
  writeFileSync(f, t);
  return f;
};

test("AI1 passes only when the Decision section says STOP", () => {
  assert.equal(checkAI1(notesStop).status, "PASS");
  assert.equal(checkAI1("## Decision\n\nGO\n\n## Other\nSTOP\n").status, "PENDING");
  assert.equal(checkAI1("no decision, STOP somewhere").status, "PENDING");
  assert.equal(checkAI1(null).status, "PENDING");
});

test("AI2 passes on a real held-out improvement", () => {
  const r = checkAI2([ok()]);
  assert.equal(r.status, "PASS");
  assert.match(r.lines[0], /trade-off sentence/);
});

test("AI2 is PENDING without policy files", () => assert.equal(checkAI2([]).status, "PENDING"));

test("AI2 does not count an improved file whose interval includes zero", () => {
  const r = checkAI2([ok({}, { difference: { mean: -0.2, lo: -0.5, hi: 0.1 } })]);
  assert.equal(r.status, "FAIL");
  assert.match(r.lines[0], /includes zero/);
});

test("AI2 does not count a later key turn, too few games, or improved:false", () => {
  assert.equal(checkAI2([ok({}, { keyTurnDifference: { mean: 0.1, lo: 0, hi: 0.2 } })]).status, "FAIL");
  assert.equal(checkAI2([ok({}, { games: 999 })]).status, "FAIL");
  assert.equal(checkAI2([ok({ improved: false })]).status, "FAIL");
  assert.equal(checkAI2([ok({}, { after: { objective: 3.1 } })]).status, "FAIL");
});

test("AI2 passes when one of several files counts", () => {
  assert.equal(checkAI2([ok({ improved: false }), ok({ deckKey: "k2" })]).status, "PASS");
});

const small = { difference: { mean: -0.0135, lo: -0.017, hi: -0.01 } };

test("AI2 does not count improved:true when the gain is under minEffect, and flags the disagreement", () => {
  const r = checkAI2([ok({}, small)]);
  assert.equal(r.status, "FAIL");
  assert.match(r.lines[0], /gain under minEffect/);
  assert.match(r.lines[0], /disagreement/);
});

test("AI2 Shorikai shape: improved:false, interval below zero, gain 0.0135 names minEffect", () => {
  const r = checkAI2([ok({ improved: false }, small)]);
  assert.equal(r.status, "FAIL");
  assert.match(r.lines[0], /gain under minEffect/);
  assert.doesNotMatch(r.lines[0], /disagreement/);
});

test("AI2 flags improved:false when claimImprovement would say true", () => {
  const r = checkAI2([ok({ improved: false })]);
  assert.equal(r.status, "FAIL");
  assert.match(r.lines[0], /disagreement/);
});

test("AI2 reports a missing objective.minEffect without crashing", () => {
  const r = checkAI2([ok({ objective: undefined })]);
  assert.equal(r.status, "FAIL");
  assert.match(r.lines[0], /minEffect is missing/);
});

test("AI2 reports an unreadable file and still evaluates the others", () => {
  const r = checkAI2([{ unreadable: "policy/x.json (bad)" }, ok({ deckKey: "k2" })]);
  assert.equal(r.status, "PASS");
  assert.match(r.lines[0], /does not count: unreadable/);
  assert.match(r.lines[1], /COUNTS/);
});

test("parseArgv rejects --ref with --data", () =>
  assert.throws(() => parseArgv(["--ref", "origin/data", "--data", "x"]), /together/));

test("CLI: one broken policy file is reported, --ref with --data exits 2", () => {
  const notes = notesFile(notesStop);
  const d = dataDir([ok()]);
  writeFileSync(join(d, "policy", "broken.json"), "{nope");
  const r = run(["--data", d, "--notes", notes]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /does not count: unreadable/);
  assert.equal(run(["--data", d, "--ref", "origin/data"]).status, 2);
});

test("parseArgv rejects unknown options", () => assert.throws(() => parseArgv(["--nope"])));

test("CLI: PASS exits 0, FAIL exits 1 only with --strict, unreadable data exits 2", () => {
  const notes = notesFile(notesStop);
  const good = run(["--data", dataDir([ok()]), "--notes", notes, "--strict"]);
  assert.equal(good.status, 0);
  assert.match(good.stdout, /PASS AI1 \(closed by documented STOP, docs\/forge-ai-notes.md\)/);
  assert.match(good.stdout, /PASS AI2/);
  const bad = dataDir([ok({}, { difference: { mean: -0.2, lo: -0.5, hi: 0.1 } })]);
  assert.equal(run(["--data", bad, "--notes", notes]).status, 0);
  assert.equal(run(["--data", bad, "--notes", notes, "--strict"]).status, 1);
  assert.equal(run(["--data", join(tmpdir(), "does-not-exist-tg")]).status, 2);
  const pend = run(["--data", dataDir([]), "--notes", notes, "--strict"]);
  assert.equal(pend.status, 0);
  assert.match(pend.stdout, /PENDING AI2/);
});
