// Weekly audit of every route: Lighthouse, axe, JS bundle size, broken internal links, console errors.
// Pure helpers (classify, summarise, exitCode) are exported and unit-tested; the runner only executes
// when this file is run directly. Writes <out>/audit.json.
// Exit codes: 0 = no high finding, 1 = at least one high finding, 2 = runner failure (no usable report).
import { readdirSync, statSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Reading the perf scores (T-133, see docs/perf-notes.md):
// - Lighthouse clears the HTTP cache, service workers and Cache Storage before each run, but not IndexedDB.
//   So only the first card-data route downloads cards.json.gz; later runs read the cached copy. The median
//   of 3 runs is a cold-network, warm-IndexedDB load.
// - vite preview speaks HTTP/1.1: with devtools throttling (~560 ms per request, 6 connections) the count
//   of JS chunks a page needs before it hydrates drives most of its LCP. Production (Pages) is HTTP/2.
export const THRESHOLDS = {
  perfHigh: 80, // perf below this is high
  perfMedium: 90, // perf below this (and >= perfHigh) is medium
  a11yHigh: 90, // a11y below this is high
  bundleBudgetKb: 400, // JS transferred on first load, per route (uncompressed bytes / 1024)
};

// External hosts blocked during the audit (Playwright and Lighthouse both use this one list), so scores
// measure our own HTML/JS/CSS and failed loads from these hosts are not reported as console errors.
export const BLOCKED_HOSTS = ["cards.scryfall.io", "svgs.scryfall.io", "api.scryfall.com", "api.scryfall.io"];
export const BLOCKED_PATTERNS = BLOCKED_HOSTS.map((h) => `*://${h}/*`);
export function isBlockedUrl(url) {
  try {
    return BLOCKED_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

const LH_RUN_TIMEOUT_MS = Number(process.env.AUDIT_LH_TIMEOUT_MS ?? 120_000);

/** @typedef {{severity: "high" | "medium", kind: string, route: string, message: string}} Finding */

const high = (kind, route, message) => ({ severity: "high", kind, route, message });
const medium = (kind, route, message) => ({ severity: "medium", kind, route, message });

/**
 * Turn one route's raw measurements into findings.
 * m: { route, perf, a11y, bestPractices, seo, axe: [{id, impact, help}], jsBytes,
 *      brokenLinks: [href], consoleErrors: [text] }
 */
export function classify(m, t = THRESHOLDS) {
  const out = [];
  if (m.error) {
    out.push(high("audit-error", m.route, `audit failed for route: ${m.error}`));
    return out;
  }
  for (const v of m.axe ?? []) {
    if (v.impact === "serious" || v.impact === "critical") {
      out.push(high("axe", m.route, `axe ${v.impact}: ${v.id} (${v.help ?? ""})`));
    }
  }
  if (typeof m.a11y === "number" && m.a11y < t.a11yHigh) {
    out.push(high("a11y", m.route, `Lighthouse accessibility ${m.a11y} < ${t.a11yHigh}`));
  }
  if (typeof m.perf === "number") {
    if (m.perf < t.perfHigh)
      out.push(high("perf", m.route, `Lighthouse performance ${m.perf} < ${t.perfHigh}`));
    else if (m.perf < t.perfMedium) {
      out.push(medium("perf", m.route, `Lighthouse performance ${m.perf} < ${t.perfMedium}`));
    }
  }
  for (const href of m.brokenLinks ?? []) out.push(high("broken-link", m.route, `broken link ${href}`));
  for (const text of m.consoleErrors ?? [])
    out.push(high("console-error", m.route, `console error: ${text}`));
  if (typeof m.jsBytes === "number" && m.jsBytes / 1024 > t.bundleBudgetKb) {
    out.push(
      medium("bundle", m.route, `JS ${Math.round(m.jsBytes / 1024)} KB > budget ${t.bundleBudgetKb} KB`),
    );
  }
  return out;
}

export function countBySeverity(findings) {
  return {
    high: findings.filter((f) => f.severity === "high").length,
    medium: findings.filter((f) => f.severity === "medium").length,
  };
}

export function summarise(findings, routeCount) {
  const { high: h, medium: m } = countBySeverity(findings);
  return `audit: ${routeCount} routes, ${h} high, ${m} medium`;
}

/** Non-zero only when a high finding exists. */
export function exitCode(findings) {
  return findings.some((f) => f.severity === "high") ? 1 : 0;
}

export function buildReport(measurements, meta = {}, t = THRESHOLDS) {
  const findings = measurements.flatMap((m) => classify(m, t));
  return {
    ...meta,
    routes: measurements.map((m) => ({
      route: m.route,
      perf: m.perf ?? null,
      a11y: m.a11y ?? null,
      bestPractices: m.bestPractices ?? null,
      seo: m.seo ?? null,
      jsKb: typeof m.jsBytes === "number" ? Math.round(m.jsBytes / 1024) : null,
    })),
    findings,
    counts: countBySeverity(findings),
    summary: summarise(findings, measurements.length),
  };
}

/** Route paths ("/", "/lab/goldfish/") from the SvelteKit routes directory (static routes only). */
export function routesFromDir(routesDir) {
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/^\+page(@.*)?\.svelte$/.test(name)) {
        // Route groups "(name)" are not part of the URL; dynamic "[param]" routes can't be visited.
        const rel = relative(routesDir, dir)
          .split(sep)
          .filter((s) => s && !(s.startsWith("(") && s.endsWith(")")));
        if (rel.some((s) => s.includes("["))) continue;
        found.push(rel.length ? `/${rel.join("/")}/` : "/");
      }
    }
  };
  walk(routesDir);
  return [...new Set(found)].sort();
}

// ---------------------------------------------------------------- runner

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Lighthouse run timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function run() {
  const { BASE, launchOptions, outDir, repoRoot, startPreview, webRequire } = await import("./lib.mjs");
  const { median } = await import("./stats.mjs");
  const lighthouse = (await import(pathToFileURL(webRequire.resolve("lighthouse")).href)).default;
  const chromeLauncher = await import(pathToFileURL(webRequire.resolve("chrome-launcher")).href);
  const { chromium } = webRequire("@playwright/test");
  const { AxeBuilder } = webRequire("@axe-core/playwright");

  const routePaths = routesFromDir(resolve(repoRoot, "apps/web/src/routes"));
  const isExternal = (url, origin) => !url.startsWith(origin);
  await mkdir(outDir, { recursive: true });

  const { origin, stop } = await startPreview(Number(process.env.AUDIT_PORT ?? 4176));
  const browser = await chromium.launch(launchOptions());
  const chrome = await chromeLauncher.launch({
    chromePath: process.env.CHROME_PATH,
    chromeFlags: ["--headless=new", "--no-sandbox", "--disable-gpu"],
  });
  const linkStatus = new Map();
  const measurements = [];
  try {
    for (const path of routePaths) {
      const url = `${origin}${BASE}${path === "/" ? "/" : path}`;
      const m = { route: path, axe: [], brokenLinks: [], consoleErrors: [], jsBytes: 0 };

      // Playwright pass: console errors, JS bytes, axe, internal links.
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      try {
        const page = await context.newPage();
        await page.route("**/*", (r) => (isBlockedUrl(r.request().url()) ? r.abort() : r.continue()));
        page.on("console", (msg) => {
          if (msg.type() !== "error") return;
          // Failed loads from hosts we block ourselves are not site errors.
          if (isBlockedUrl(msg.location().url)) return;
          // Name the failing resource: "Failed to load resource" alone does not say which one.
          const url = msg.location().url;
          const text = url ? `${msg.text()} (${url})` : msg.text();
          m.consoleErrors.push(text.slice(0, 300));
        });
        page.on("pageerror", (err) => m.consoleErrors.push(String(err.message).slice(0, 200)));
        page.on("response", async (res) => {
          if (!res.url().endsWith(".js") || isExternal(res.url(), origin)) return;
          const len = Number(res.headers()["content-length"]);
          m.jsBytes +=
            Number.isFinite(len) && len > 0 ? len : (await res.body().catch(() => Buffer.alloc(0))).length;
        });
        await page.goto(url, { waitUntil: "load" });
        await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
        m.axe = (await new AxeBuilder({ page }).analyze()).violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
        }));
        const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
        const internal = new Set();
        for (const h of hrefs) {
          if (!h || h.startsWith("#") || /^(mailto:|tel:|javascript:)/.test(h)) continue;
          const abs = new URL(h, url);
          if (abs.origin !== origin) continue;
          abs.hash = "";
          internal.add(abs.href);
        }
        for (const href of internal) {
          if (!linkStatus.has(href)) {
            const res = await fetch(href).catch(() => null);
            linkStatus.set(href, res?.ok ?? false);
          }
          if (!linkStatus.get(href)) m.brokenLinks.push(href.replace(origin, ""));
        }

        // Lighthouse pass: median of 3 runs to damp runner noise.
        const runs = [];
        for (let i = 0; i < 3; i++) {
          const { lhr } = await withTimeout(
            lighthouse(url, {
              port: chrome.port,
              output: "json",
              logLevel: "error",
              onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
              blockedUrlPatterns: BLOCKED_PATTERNS,
              throttlingMethod: "devtools",
            }),
            LH_RUN_TIMEOUT_MS,
          );
          const pct = (c) => (c?.score == null ? null : Math.round(c.score * 100));
          runs.push({
            perf: pct(lhr.categories.performance),
            a11y: pct(lhr.categories.accessibility),
            bestPractices: pct(lhr.categories["best-practices"]),
            seo: pct(lhr.categories.seo),
          });
        }
        for (const k of ["perf", "a11y", "bestPractices", "seo"]) m[k] = median(runs.map((r) => r[k]));
        console.log(`  ${path} perf=${m.perf} a11y=${m.a11y} js=${Math.round(m.jsBytes / 1024)}KB`);
      } catch (err) {
        m.error = String(err?.message ?? err).slice(0, 300);
        console.log(`  ${path} FAILED: ${m.error}`);
      } finally {
        await context.close().catch(() => {});
      }
      measurements.push(m);
    }
  } finally {
    await chrome.kill();
    await browser.close();
    stop();
  }
  const report = buildReport(measurements, {
    generatedAt: new Date().toISOString(),
    sha: process.env.CI_SHA ?? null,
  });
  await writeFile(resolve(outDir, "audit.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(report.summary);
  for (const f of report.findings) console.log(`  [${f.severity}] ${f.route} ${f.message}`);
  return exitCode(report.findings);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  run().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err);
      process.exit(2);
    },
  );
}
