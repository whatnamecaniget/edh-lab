// Lighthouse (performance + accessibility) on the built home page. Writes <out>/lighthouse.json.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BASE, outDir, startPreview, webRequire } from "./lib.mjs";

const lighthouse = (await import(pathToFileURL(webRequire.resolve("lighthouse")).href)).default;
const chromeLauncher = await import(pathToFileURL(webRequire.resolve("chrome-launcher")).href);

await mkdir(outDir, { recursive: true });
const { origin, stop } = await startPreview(4175);
const chrome = await chromeLauncher.launch({
  chromePath: process.env.CHROME_PATH,
  chromeFlags: ["--headless=new", "--no-sandbox", "--disable-gpu"],
});
try {
  // Lighthouse scores are noisy on shared runners: take the median of three runs.
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const result = await lighthouse(`${origin}${BASE}/`, {
      port: chrome.port,
      output: "json",
      logLevel: "error",
      onlyCategories: ["performance", "accessibility"],
    });
    const cats = result?.lhr.categories;
    const score = (c) => (c?.score == null ? null : Math.round(c.score * 100));
    runs.push({
      perf: score(cats?.performance),
      a11y: score(cats?.accessibility),
    });
  }
  const median = (key) => {
    const v = runs
      .map((r) => r[key])
      .filter((n) => n !== null)
      .sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  };
  const out = { perf: median("perf"), a11y: median("a11y"), runs };
  await writeFile(resolve(outDir, "lighthouse.json"), `${JSON.stringify(out)}\n`);
  console.log(`lighthouse perf=${out.perf} a11y=${out.a11y}`);
} finally {
  await chrome.kill();
  stop();
}
