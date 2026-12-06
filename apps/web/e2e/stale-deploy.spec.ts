import { mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";
const RAW = /Failed to fetch dynamically imported module/;
const MESSAGE = "The app was updated. Reload to continue.";

const card = (name: string, over: Record<string, unknown> = {}) => ({
  oid: `oid-${name}`,
  name,
  layout: "normal",
  mc: "",
  mv: 0,
  type: "Artifact",
  text: "",
  ci: "",
  colors: "",
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
  ...over,
});
const cards = [
  card("Atraxa, Praetors’ Voice", {
    mc: "{G}{W}{U}{B}",
    mv: 4,
    type: "Legendary Creature — Phyrexian Angel Horror",
    ci: "WUBG",
    colors: "WUBG",
  }),
  card("Sol Ring", { mc: "{1}", mv: 1 }),
  card("Forest", { type: "Basic Land — Forest", ci: "G" }),
];
const list = ["Commander", "1 Atraxa, Praetors' Voice", "", "Deck", "1 Sol Ring", "40 Forest"].join("\n");

test.beforeEach(async ({ page }) => {
  await page.route(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/, async (route) => {
    const name = route.request().url().split("/").pop() as string;
    if (name === "meta.json") {
      await route.fulfill({
        json: {
          schemaVersion: 1,
          builtAt: "2026-01-01T00:00:00.000Z",
          counts: { cards: cards.length, prints: 0 },
        },
      });
    } else {
      await route.fulfill({
        body: gzipSync(Buffer.from(JSON.stringify(name === "cards.json.gz" ? cards : []))),
        contentType: "application/octet-stream",
      });
    }
  });
  await page.route("https://cards.scryfall.io/**", (r) => r.abort());
});

async function prepare(page: Page): Promise<void> {
  await page.goto(`${BASE}/lab/goldfish/`);
  await page.getByLabel("Paste a decklist").fill(list);
  await page.getByLabel("Games", { exact: true }).fill("100");
  await page.evaluate(() => {
    (window as unknown as { __alive: boolean }).__alive = true;
  });
}

const alive = (page: Page) =>
  page.evaluate(() => (window as unknown as { __alive?: boolean }).__alive === true);

test("a missing chunk reloads the page once and never shows the raw error", async ({ page }) => {
  await prepare(page);
  let failed = 0;
  await page.route(/\/_app\/immutable\/.*\.js$/, (route) => {
    if (failed++ === 0) return route.fulfill({ status: 404, body: "not found" });
    return route.continue();
  });
  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await reloaded;
  await expect(page.getByRole("heading", { name: /goldfish/i }).first()).toBeVisible();
  expect(await alive(page)).toBe(false);
  await expect(page.getByText(RAW)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("edh-lab:stale-reload"))).not.toBeNull();
});

for (const theme of ["dark", "light"] as const) {
  test(`a second failure shows the reload message and does not loop (${theme})`, async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await prepare(page);
    await page.evaluate(() => sessionStorage.setItem("edh-lab:stale-reload", String(Date.now())));
    await page.route(/\/_app\/immutable\/.*\.js$/, (route) =>
      route.fulfill({ status: 404, body: "not found" }),
    );
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByTestId("update-banner")).toContainText(MESSAGE);
    await expect(page.getByRole("alert").filter({ hasText: MESSAGE })).toBeVisible();
    await expect(page.getByText(RAW)).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await alive(page)).toBe(true); // no reload happened
    await expect(page.getByTestId("update-banner").getByRole("button", { name: "Reload" })).toBeVisible();

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);

    for (const [w, h] of [
      [390, 844],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width: w as number, height: h as number });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `${SHOTS}/stale-${theme}-${w}.png` });
    }
  });
}
