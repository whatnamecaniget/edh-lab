// Lighthouse (performance + accessibility) on the built home page and the /lab/table start screen.
// Writes <out>/lighthouse.json: the home page numbers at the top level (what latest.json gates on) and the
// table route under `table`; the step fails when the table route is below the thresholds.
//
// Determinism: the page's hero images come from the Scryfall CDN. Their download time depends on the
// runner's network and Scryfall's CDN, not on our code, and made perf swing 98 -> 85 between runs.
// We block cards.scryfall.io during the audit so the score measures our own HTML/JS/CSS.
// Variance: median of 5 runs; if that median is < 90, one more batch of 5 is taken and the (lower)
// median of all 10 is used.
//
// Caveats (by design):
// - External image hosts are blocked, so hero-image load time is NOT part of the gate.
// - The retry is one-sided: it only gives borderline results one extra batch, it never re-rolls a pass.
//   A real regression stays low in both batches and still fails; a noisy runner usually does not.
// - Each run has a hard timeout; Chrome and the preview server are always closed in `finally`.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BASE, outDir, startPreview, webRequire } from "./lib.mjs";
import { median } from "./stats.mjs";

const lighthouse = (await import(pathToFileURL(webRequire.resolve("lighthouse")).href)).default;
const chromeLauncher = await import(pathToFileURL(webRequire.resolve("chrome-launcher")).href);

const THRESHOLD = 90;
const A11Y_THRESHOLD = 95;
const ROUTES = [
  { name: "home", path: "/" },
  { name: "table", path: "/lab/table/" },
];
const BATCH = 5;
const BLOCKED = ["*://cards.scryfall.io/*", "*://api.scryfall.com/*", "*://svgs.scryfall.io/*"];

await mkdir(outDir, { recursive: true });
const { origin, stop } = await startPreview(Number(process.env.LH_PORT ?? 4175));
const chrome = await chromeLauncher.launch({
  chromePath: process.env.CHROME_PATH,
  chromeFlags: ["--headless=new", "--no-sandbox", "--disable-gpu"],
});

const pct = (c) => (c?.score == null ? null : Math.round(c.score * 100));
const num = (a, k) => (a?.[k]?.numericValue == null ? null : Math.round(a[k].numericValue * 1000) / 1000);

const RUN_TIMEOUT_MS = Number(process.env.LH_RUN_TIMEOUT_MS ?? 120_000);
const medianOf = (runs, key) => median(runs.map((r) => r[key]));

async function once(path) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Lighthouse run timed out after ${RUN_TIMEOUT_MS}ms`)),
      RUN_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([measure(path), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function measure(path) {
  const result = await lighthouse(`${origin}${BASE}${path}`, {
    port: chrome.port,
    output: "json",
    logLevel: "error",
    onlyCategories: ["performance", "accessibility"],
    blockedUrlPatterns: BLOCKED,
    // Applied (not simulated) throttling: the Lantern simulation on a localhost server flipped LCP
    // between 2.3s and 3.4s (perf 98 <-> 87) for identical runs; applied throttling is stable.
    throttlingMethod: "devtools",
  });
  const { categories, audits } = result.lhr;
  const run = {
    perf: pct(categories.performance),
    a11y: pct(categories.accessibility),
    lcp: Math.round(num(audits, "largest-contentful-paint") ?? 0),
    tbt: Math.round(num(audits, "total-blocking-time") ?? 0),
    cls: num(audits, "cumulative-layout-shift"),
  };
  console.log(`  run perf=${run.perf} a11y=${run.a11y} lcp=${run.lcp}ms tbt=${run.tbt}ms cls=${run.cls}`);
  return run;
}

try {
  const summaries = {};
  // The file is written after each route, so a failing table run keeps the home numbers (and the other way round).
  const save = () =>
    writeFile(
      resolve(outDir, "lighthouse.json"),
      `${JSON.stringify({ ...summaries.home, ...(summaries.table ? { table: summaries.table } : {}) })}\n`,
    );
  for (const route of ROUTES) {
    try {
      console.log(`${route.name} (${route.path})`);
      const runs = [];
      for (let i = 0; i < BATCH; i++) runs.push(await once(route.path));
      let retried = false;
      if (medianOf(runs, "perf") < THRESHOLD) {
        retried = true;
        console.log(`median perf ${medianOf(runs, "perf")} < ${THRESHOLD}: taking ${BATCH} more runs`);
        for (let i = 0; i < BATCH; i++) runs.push(await once(route.path));
      }
      summaries[route.name] = {
        perf: medianOf(runs, "perf"),
        a11y: medianOf(runs, "a11y"),
        lcp: medianOf(runs, "lcp"),
        tbt: medianOf(runs, "tbt"),
        cls: medianOf(runs, "cls"),
        retried,
        runs,
      };
      const s = summaries[route.name];
      console.log(
        `lighthouse ${route.name} perf=${s.perf} a11y=${s.a11y} lcp=${s.lcp} tbt=${s.tbt} cls=${s.cls} runs=${runs.length}`,
      );
      await save();
    } catch (error) {
      console.error(`${route.name} route failed: ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    }
  }
  const { table } = summaries;
  if (table && (table.perf < THRESHOLD || table.a11y < A11Y_THRESHOLD)) {
    console.error(`table route below the bar (perf >= ${THRESHOLD}, a11y >= ${A11Y_THRESHOLD})`);
    process.exitCode = 1;
  }
} finally {
  await chrome.kill();
  stop();
}
