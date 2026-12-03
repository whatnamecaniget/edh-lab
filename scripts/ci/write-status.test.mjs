import assert from "node:assert/strict";
import { test } from "node:test";
import { buildStatus, normaliseOutcome } from "./write-status.mjs";

const base = {
  sha: "abc123",
  ref: "refs/heads/main",
  startedAt: "2026-01-01T00:00:00Z",
  finishedAt: "2026-01-01T00:05:00Z",
  outcomes: {
    check: "success",
    test: "success",
    build: "success",
    e2e: "success",
    screens: "success",
    lighthouse: "success",
  },
  lighthouse: { perf: 97, a11y: 100 },
  axe: { serious: 0, critical: 0 },
  screens: ["screens/home-390-dark.png"],
};

test("produces the documented shape", () => {
  const s = buildStatus(base);
  assert.deepEqual(Object.keys(s).sort(), [
    "audits",
    "axe",
    "finishedAt",
    "lighthouse",
    "ok",
    "ref",
    "screens",
    "sha",
    "startedAt",
    "steps",
  ]);
  assert.deepEqual(Object.keys(s.steps), ["check", "test", "build", "e2e"]);
  assert.deepEqual(s.lighthouse, { perf: 97, a11y: 100 });
  assert.deepEqual(s.axe, { serious: 0, critical: 0 });
  assert.deepEqual(s.screens, ["screens/home-390-dark.png"]);
  assert.equal(s.sha, "abc123");
  assert.equal(s.ok, true);
});

test("records each step outcome even when an earlier step failed", () => {
  const s = buildStatus({
    ...base,
    outcomes: {
      check: "failure",
      test: "success",
      build: "skipped",
      e2e: "cancelled",
    },
  });
  assert.deepEqual(s.steps, {
    check: "failure",
    test: "success",
    build: "skipped",
    e2e: "cancelled",
  });
  assert.equal(s.ok, false);
});

test("missing outcomes count as skipped and not ok", () => {
  const s = buildStatus({ sha: "x", ref: "y" });
  assert.deepEqual(s.steps, {
    check: "skipped",
    test: "skipped",
    build: "skipped",
    e2e: "skipped",
  });
  assert.deepEqual(s.lighthouse, { perf: null, a11y: null });
  assert.deepEqual(s.axe, { serious: null, critical: null });
  assert.deepEqual(s.screens, []);
  assert.equal(s.ok, false);
});

test("serious or critical axe findings make ok false", () => {
  assert.equal(buildStatus({ ...base, axe: { serious: 1, critical: 0 } }).ok, false);
  assert.equal(buildStatus({ ...base, axe: { serious: 0, critical: 2 } }).ok, false);
});

test("lighthouse thresholds gate ok (perf 90, a11y 95)", () => {
  assert.equal(buildStatus({ ...base, lighthouse: { perf: 90, a11y: 95 } }).ok, true);
  assert.equal(buildStatus({ ...base, lighthouse: { perf: 89, a11y: 100 } }).ok, false);
  assert.equal(buildStatus({ ...base, lighthouse: { perf: 100, a11y: 94 } }).ok, false);
  assert.equal(buildStatus({ ...base, lighthouse: undefined }).ok, false);
});

test("normaliseOutcome handles junk", () => {
  assert.equal(normaliseOutcome("Success"), "success");
  assert.equal(normaliseOutcome(undefined), "skipped");
  assert.equal(normaliseOutcome("weird"), "skipped");
});
