import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const FIX = join(process.cwd(), "dev-fixtures");
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";

test.beforeEach(async ({ page }) => {
  await page.route("https://api.scryfall.com/**", (r) => r.abort());
  await page.route("https://cards.scryfall.io/**", (r) => r.abort());
  // The preview build does not ship fixtures; serve them in place of the data branch.
  await page.route(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/, async (route) => {
    const name = route.request().url().split("/").pop() as string;
    await route.fulfill({
      body: readFileSync(join(FIX, name)),
      contentType: name.endsWith(".json") ? "application/json" : "application/octet-stream",
    });
  });
});

const steps = (page: Page) => page.getByTestId("onboarding");
const done = (page: Page, id: string) => page.getByTestId(`onboarding-step-${id}`);

test("empty profile shows three steps, each linking to its page", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await expect(steps(page)).toBeVisible();
  await expect(page.getByTestId("onboarding-count")).toHaveText("0 of 3 done");
  await expect(steps(page).locator("li")).toHaveCount(3);
  const hrefs = await steps(page)
    .locator("li a")
    .evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(hrefs).toEqual([`${BASE}/collection/import/`, `${BASE}/commanders/`, `${BASE}/decks/`]);
});

test("following the commander step's link ticks that step", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await expect(done(page, "commander")).toHaveAttribute("data-done", "false");
  await done(page, "commander").getByRole("link").click();
  await expect(page).toHaveURL(`${BASE}/commanders/`);
  await page.goto(`${BASE}/`);
  await expect(done(page, "commander")).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("onboarding-count")).toHaveText("1 of 3 done");
});

test("demo collection ticks step 1, is marked as demo, and clears", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Try a demo collection" }).click();
  await expect(page.getByTestId("demo-banner")).toBeVisible();
  await expect(done(page, "import")).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("onboarding-count")).toHaveText("1 of 3 done");

  await page.reload();
  await expect(page.getByTestId("demo-banner")).toBeVisible();
  await expect(done(page, "import")).toHaveAttribute("data-done", "true");

  await page.getByRole("button", { name: "Clear demo" }).click();
  await expect(page.getByTestId("demo-banner")).toHaveCount(0);
  await expect(done(page, "import")).toHaveAttribute("data-done", "false");
  await expect(page.getByTestId("onboarding-count")).toHaveText("0 of 3 done");
});

test("the demo never loads over, or clears, a real collection", async ({ page }) => {
  await page.goto(`${BASE}/collection/import/`);
  await page.getByLabel("Paste a list or CSV").fill("2 Sol Ring");
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("totals")).toContainText("1 unique");

  await page.goto(`${BASE}/`);
  await expect(done(page, "import")).toHaveAttribute("data-done", "true");
  // No demo button once step 1 is done.
  await expect(page.getByRole("button", { name: "Try a demo collection" })).toHaveCount(0);
  await expect(page.getByTestId("demo-banner")).toHaveCount(0);
});

test("dismiss hides the steps and stays hidden after reload", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(steps(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(steps(page)).toHaveCount(0);
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: onboarding with demo loaded has no serious issues (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await page.goto(`${BASE}/`);
    await page.getByRole("button", { name: "Try a demo collection" }).click();
    await expect(page.getByTestId("demo-banner")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    test(`screenshot: onboarding ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await page.goto(`${BASE}/`);
      await expect(steps(page)).toBeVisible();
      await steps(page).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/onboarding-${w}-${theme}.png`, fullPage: true });
      await page.getByRole("button", { name: "Try a demo collection" }).click();
      await expect(page.getByTestId("demo-banner")).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/onboarding-demo-${w}-${theme}.png`, fullPage: true });
    });
  }
}
