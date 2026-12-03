import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const FIX = join(process.cwd(), "dev-fixtures");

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

test("paste a 20-line list, preview, commit, reload, cards persist", async ({ page }) => {
  await page.goto(`${BASE}/collection/import/`);
  await expect(page.getByTestId("totals")).toContainText("0 cards");
  await page.getByLabel("Paste a list or CSV").fill(list);
  await page.getByRole("button", { name: "Preview" }).click();

  await expect(page.getByTestId("matched-count")).toContainText("4 cards matched (7 copies)");
  await expect(page.getByTestId("unmatched-count")).toContainText("16 not matched");
  const unmatched = page.getByTestId("unmatched-list").locator("li");
  await expect(unmatched).toHaveCount(16);
  await expect(unmatched.first()).toContainText("Imaginary Card 1");
  await expect(unmatched.first()).toContainText("no card named");

  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("import-message")).toContainText("Added 7 cards");
  await expect(page.getByTestId("totals")).toContainText("7 cards, 4 unique");

  await page.reload();
  await expect(page.getByTestId("totals")).toContainText("7 cards, 4 unique");
});

test("backup downloads and restore replaces the collection", async ({ page }) => {
  await page.goto(`${BASE}/collection/import/`);
  await page.getByLabel("Paste a list or CSV").fill("2 Sol Ring");
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("totals")).toContainText("2 cards, 1 unique");

  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download backup" }).click(),
  ]);
  const path = await dl.path();
  const backup = JSON.parse(readFileSync(path, "utf8"));
  expect(backup.schema).toBe(1);

  await page.getByLabel("Paste a list or CSV").fill("3 Counterspell");
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByLabel(/Replace/).check();
  await page.getByRole("button", { name: "Replace collection" }).click();
  await expect(page.getByTestId("totals")).toContainText("3 cards, 1 unique");

  await page.getByLabel("Restore from backup").setInputFiles(path);
  await expect(page.getByTestId("totals")).toContainText("2 cards, 1 unique");
});
