import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  BLOCKED_PATTERNS,
  buildReport,
  classify,
  exitCode,
  isBlockedUrl,
  routesFromDir,
  summarise,
} from "./audit.mjs";

const clean = {
  route: "/",
  perf: 98,
  a11y: 100,
  jsBytes: 100 * 1024,
  axe: [],
  brokenLinks: [],
  consoleErrors: [],
};

test("clean route has no findings", () => {
  assert.deepEqual(classify(clean), []);
});

test("axe serious and critical are high; moderate is ignored", () => {
  const f = classify({
    ...clean,
    axe: [
      { id: "a", impact: "serious", help: "h" },
      { id: "b", impact: "critical", help: "h" },
      { id: "c", impact: "moderate", help: "h" },
    ],
  });
  assert.equal(f.length, 2);
  assert.ok(f.every((x) => x.severity === "high" && x.kind === "axe"));
});

test("a11y below 90 is high, 90 is fine", () => {
  assert.equal(classify({ ...clean, a11y: 89 })[0].severity, "high");
  assert.deepEqual(classify({ ...clean, a11y: 90 }), []);
});

test("perf: <80 high, 80-89 medium, 90 fine", () => {
  assert.equal(classify({ ...clean, perf: 79 })[0].severity, "high");
  assert.equal(classify({ ...clean, perf: 80 })[0].severity, "medium");
  assert.equal(classify({ ...clean, perf: 89 })[0].severity, "medium");
  assert.deepEqual(classify({ ...clean, perf: 90 }), []);
});

test("console errors and broken links are high", () => {
  const f = classify({ ...clean, consoleErrors: ["boom"], brokenLinks: ["/nope/"] });
  assert.deepEqual(
    f.map((x) => [x.kind, x.severity]),
    [
      ["broken-link", "high"],
      ["console-error", "high"],
    ],
  );
});

test("bundle over budget is medium", () => {
  const f = classify({ ...clean, jsBytes: 500 * 1024 });
  assert.equal(f.length, 1);
  assert.equal(f[0].severity, "medium");
  assert.equal(f[0].kind, "bundle");
});

test("exit code is non-zero only with a high finding", () => {
  assert.equal(exitCode([]), 0);
  assert.equal(exitCode(classify({ ...clean, perf: 85, jsBytes: 900 * 1024 })), 0);
  assert.equal(exitCode(classify({ ...clean, consoleErrors: ["x"] })), 1);
});

test("summary line and report", () => {
  const r = buildReport([clean, { ...clean, route: "/lab/", perf: 85, consoleErrors: ["x"] }], {
    sha: "abc",
  });
  assert.equal(r.summary, "audit: 2 routes, 1 high, 1 medium");
  assert.equal(summarise([], 3), "audit: 3 routes, 0 high, 0 medium");
  assert.deepEqual(r.counts, { high: 1, medium: 1 });
  assert.equal(r.sha, "abc");
  assert.equal(r.routes[0].jsKb, 100);
});

test("routesFromDir lists static page routes", () => {
  const d = mkdtempSync(join(tmpdir(), "routes-"));
  writeFileSync(join(d, "+page.svelte"), "");
  mkdirSync(join(d, "lab", "bench"), { recursive: true });
  writeFileSync(join(d, "lab", "+page.svelte"), "");
  writeFileSync(join(d, "lab", "bench", "+page.svelte"), "");
  mkdirSync(join(d, "x", "[id]"), { recursive: true });
  writeFileSync(join(d, "x", "[id]", "+page.svelte"), "");
  assert.deepEqual(routesFromDir(d), ["/", "/lab/", "/lab/bench/"]);
});

test("routesFromDir drops (group) segments and accepts +page@ layouts", () => {
  const d = mkdtempSync(join(tmpdir(), "routes-"));
  mkdirSync(join(d, "(app)", "pod"), { recursive: true });
  writeFileSync(join(d, "(app)", "pod", "+page.svelte"), "");
  mkdirSync(join(d, "wide"), { recursive: true });
  writeFileSync(join(d, "wide", "+page@.svelte"), "");
  assert.deepEqual(routesFromDir(d), ["/pod/", "/wide/"]);
});

test("route that failed to audit is one high audit-error finding", () => {
  const f = classify({ route: "/lab/", error: "timeout" });
  assert.deepEqual(
    f.map((x) => [x.kind, x.severity]),
    [["audit-error", "high"]],
  );
  assert.equal(exitCode(f), 1);
});

test("blocked host list is shared by console filter and Lighthouse patterns", () => {
  assert.ok(isBlockedUrl("https://cards.scryfall.io/x.jpg"));
  assert.ok(isBlockedUrl("https://api.scryfall.com/cards"));
  assert.ok(isBlockedUrl("https://svgs.scryfall.io/a.svg"));
  assert.ok(!isBlockedUrl("http://localhost:4176/edh-lab/"));
  assert.ok(!isBlockedUrl("not a url"));
  assert.ok(BLOCKED_PATTERNS.includes("*://api.scryfall.com/*"));
});
