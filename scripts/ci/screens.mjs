// Captures every route at 390/768/1440 in dark and light, and runs axe on each capture.
// Writes <out>/screens/*.png and <out>/axe.json.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { BASE, launchOptions, outDir, routes, startPreview, themes, webRequire, widths } from "./lib.mjs";

const { chromium } = webRequire("@playwright/test");
const { AxeBuilder } = webRequire("@axe-core/playwright");

const screensDir = resolve(outDir, "screens");
await rm(screensDir, { recursive: true, force: true });
await mkdir(screensDir, { recursive: true });

const { origin, stop } = await startPreview();
const browser = await chromium.launch(launchOptions());
const violations = [];
const screens = [];

try {
  for (const theme of themes) {
    for (const width of widths) {
      const context = await browser.newContext({
        viewport: { width, height: width < 700 ? 844 : 900 },
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
      });
      await context.addInitScript((t) => {
        try {
          localStorage.setItem("edh-theme", t);
        } catch {}
      }, theme);
      for (const route of routes) {
        const page = await context.newPage();
        await page.goto(`${origin}${BASE}${route.path}`, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
        const file = `${route.name}-${width}-${theme}.png`;
        await page.screenshot({
          path: resolve(screensDir, file),
          fullPage: true,
        });
        screens.push(`screens/${file}`);

        const result = await new AxeBuilder({ page }).analyze();
        for (const v of result.violations) {
          if (v.impact === "serious" || v.impact === "critical") {
            violations.push({
              route: route.path,
              width,
              theme,
              id: v.id,
              impact: v.impact,
              help: v.help,
              nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
            });
          }
        }
        await page.close();
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  stop();
}

const axe = {
  serious: violations.filter((v) => v.impact === "serious").length,
  critical: violations.filter((v) => v.impact === "critical").length,
  violations,
};
await writeFile(resolve(outDir, "axe.json"), `${JSON.stringify(axe, null, 2)}\n`);
await writeFile(resolve(outDir, "screens.json"), `${JSON.stringify(screens, null, 2)}\n`);
console.log(`screens: ${screens.length} captured; axe serious=${axe.serious} critical=${axe.critical}`);
for (const v of violations)
  console.log(`  [${v.impact}] ${v.id} ${v.route} ${v.width} ${v.theme}: ${v.nodes.join(" | ")}`);
// Counting is the gate (write-status); only fail the step if nothing was captured.
if (screens.length === 0) process.exit(1);
