import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const FIX = join(process.cwd(), "dev-fixtures");
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";

test.beforeEach(async ({ page }) => {
  // The preview build does not ship fixtures; serve them in place of the data branch.
  await page.route(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/, async (route) => {
    const name = route.request().url().split("/").pop() as string;
    await route.fulfill({
      body: readFileSync(join(FIX, name)),
      contentType: name.endsWith(".json") ? "application/json" : "application/octet-stream",
    });
  });
});

const list = [
  "1 Sol Ring",
  "4 Llanowar Elves",
  "1 Counterspell",
  "1 Atraxa, Praetors' Voice",
  ...Array.from({ length: 16 }, (_, i) => `1 Imaginary Card ${i + 1}`),
].join("\n");

const preview = async (page: Page, text: string) => {
  await page.getByLabel("Paste a list or CSV").fill(text);
  await page.getByRole("button", { name: "Preview" }).click();
};

test("paste a 20-line list, preview, commit, reload, cards persist", async ({ page }) => {
  await page.goto(`${BASE}/collection/import/`);
  await expect(page.getByTestId("totals")).toContainText("0");
  await preview(page, list);

  await expect(page.getByTestId("matched-count")).toContainText("4");
  await expect(page.getByTestId("matched-count")).toContainText("7 copies");
  await expect(page.getByTestId("unmatched-count")).toContainText("16");
  const unmatched = page.getByTestId("unmatched-list").locator("li");
  await expect(unmatched).toHaveCount(16);
  await expect(unmatched.first()).toContainText("Imaginary Card 1");
  await expect(unmatched.first()).toContainText("no card named");

  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("import-message")).toContainText("Added 7 cards");
  await expect(page.getByTestId("totals")).toContainText("7");
  await expect(page.getByTestId("totals")).toContainText("4 unique");

  await page.reload();
  await expect(page.getByTestId("totals")).toContainText("4 unique");
});

test("backup downloads, replace asks for confirmation, restore brings it back", async ({ page }) => {
  await page.goto(`${BASE}/collection/import/`);
  await preview(page, "2 Sol Ring");
  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("totals")).toContainText("2");

  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download backup" }).click(),
  ]);
  const path = await dl.path();
  expect(JSON.parse(readFileSync(path, "utf8")).schema).toBe(1);

  await preview(page, "3 Counterspell");
  await page.getByRole("radio", { name: /Replace/ }).check();
  await expect(page.getByText("Replace deletes your current collection")).toBeVisible();
  await page.getByRole("button", { name: "Replace collection" }).click();
  const dialog = page.getByRole("dialog", { name: "Replace your collection?" });
  await expect(dialog).toBeVisible();
  // Cancel leaves the collection alone.
  await dialog.getByRole("button", { name: "Keep my collection" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("totals")).toContainText("2");
  await page.getByRole("button", { name: "Replace collection" }).click();
  await dialog.getByRole("button", { name: "Replace collection" }).click();
  await expect(page.getByTestId("totals")).toContainText("3");

  await page.getByLabel("Restore from backup").setInputFiles(path);
  await expect(page.getByTestId("import-message")).toContainText("Restored");
  await expect(page.getByTestId("totals")).toContainText("2");
});

const themes = ["dark", "light"] as const;
const widths = [390, 768, 1440] as const;
const states = ["empty", "preview", "after"] as const;

const reach = async (page: Page, state: (typeof states)[number]) => {
  await page.goto(`${BASE}/collection/import/`);
  if (state === "empty") {
    await expect(page.getByLabel("Paste a list or CSV")).toBeVisible();
    return;
  }
  await preview(page, list);
  await expect(page.getByTestId("unmatched-list")).toBeVisible();
  if (state === "after") {
    await page.getByRole("button", { name: "Add to collection" }).click();
    await expect(page.getByTestId("import-message")).toBeVisible();
  }
};

for (const theme of themes) {
  for (const state of states) {
    test(`axe: import ${state} has no serious or critical issues (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await reach(page, state);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });

    for (const w of widths) {
      test(`screenshot: import ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        await reach(page, state);
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/import-${state}-${w}-${theme}.png`, fullPage: true });
      });
    }
  }
}
