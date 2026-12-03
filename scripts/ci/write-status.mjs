// Builds latest.json for the ci-status branch.
// Usage (env): CI_SHA CI_REF CI_STARTED_AT CI_OUTCOME_{CHECK,TEST,BUILD,E2E,SCREENS,LIGHTHOUSE}
// Reads <out>/axe.json, <out>/lighthouse.json, <out>/screens.json when present; writes <out>/latest.json.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const PERF_MIN = 90;
export const A11Y_MIN = 95;
const STEPS = ["check", "test", "build", "e2e"];
const AUDITS = ["screens", "lighthouse"];
const KNOWN = new Set(["success", "failure", "cancelled", "skipped"]);

/** Normalise a GitHub step outcome; anything missing or odd counts as skipped. */
export function normaliseOutcome(value) {
  const v = String(value ?? "")
    .trim()
    .toLowerCase();
  return KNOWN.has(v) ? v : "skipped";
}

function num(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Pure: assemble the status document.
 * `ok` is true only when all four steps and the audits succeeded, axe found no
 * serious/critical issues, and Lighthouse met its thresholds.
 */
export function buildStatus({ sha, ref, startedAt, finishedAt, outcomes = {}, lighthouse, axe, screens }) {
  const steps = Object.fromEntries(STEPS.map((s) => [s, normaliseOutcome(outcomes[s])]));
  const audits = Object.fromEntries(AUDITS.map((s) => [s, normaliseOutcome(outcomes[s])]));
  const lh = { perf: num(lighthouse?.perf), a11y: num(lighthouse?.a11y) };
  // Extra detail (median LCP/TBT/CLS and per-run scores) when the audit reported it.
  if (lighthouse && lighthouse.lcp !== undefined) {
    Object.assign(lh, {
      lcp: num(lighthouse.lcp),
      tbt: num(lighthouse.tbt),
      cls: num(lighthouse.cls),
      runs: Array.isArray(lighthouse.runs) ? lighthouse.runs.map((r) => num(r?.perf)) : [],
    });
  }
  const ax = { serious: num(axe?.serious), critical: num(axe?.critical) };
  const axeClean = ax.serious === 0 && ax.critical === 0;
  const lhOk = lh.perf !== null && lh.a11y !== null && lh.perf >= PERF_MIN && lh.a11y >= A11Y_MIN;
  const ok =
    STEPS.every((s) => steps[s] === "success") &&
    AUDITS.every((s) => audits[s] === "success") &&
    axeClean &&
    lhOk;
  return {
    sha: String(sha ?? ""),
    ref: String(ref ?? ""),
    startedAt: String(startedAt ?? ""),
    finishedAt: String(finishedAt ?? ""),
    ok,
    steps,
    audits,
    lighthouse: lh,
    axe: ax,
    screens: Array.isArray(screens) ? screens.map(String) : [],
  };
}

async function readJson(path) {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch {
    return undefined;
  }
}

async function main(env = process.env) {
  const out = resolve(env.CI_OUT_DIR ?? "apps/web/ci-out");
  const status = buildStatus({
    sha: env.CI_SHA,
    ref: env.CI_REF,
    startedAt: env.CI_STARTED_AT,
    finishedAt: new Date().toISOString(),
    outcomes: {
      check: env.CI_OUTCOME_CHECK,
      test: env.CI_OUTCOME_TEST,
      build: env.CI_OUTCOME_BUILD,
      e2e: env.CI_OUTCOME_E2E,
      screens: env.CI_OUTCOME_SCREENS,
      lighthouse: env.CI_OUTCOME_LIGHTHOUSE,
    },
    lighthouse: await readJson(resolve(out, "lighthouse.json")),
    axe: await readJson(resolve(out, "axe.json")),
    screens: await readJson(resolve(out, "screens.json")),
  });
  await writeFile(resolve(out, "latest.json"), `${JSON.stringify(status, null, 2)}\n`);
  console.log(`latest.json written: ok=${status.ok}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
