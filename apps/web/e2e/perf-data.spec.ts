import { mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Route, test } from "@playwright/test";

// T-133: pages that need card data show their shell (heading + loading state) before the data arrives,
// and only pages that show per-printing prices download prints.json.gz.

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const DELAY_MS = 3000;
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";

const card = (name: string) => ({
  oid: `oid-${name}`,
  name,
  layout: "normal",
  mc: "{1}",
  mv: 1,
  type: "Artifact",
  text: "",
  ci: "",
  colors: "",
  kw: [],
  leg: { commander: "legal" },
  eur: 1,
  img: "",
  set: "tst",
});
const cards = [card("Sol Ring"), card("Arcane Signet")];
const prints = [{ id: "p-sol", oid: "oid-Sol Ring", set: "tst", cn: "1", lang: "en", eur: 1, eurFoil: 2 }];
const gz = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));

/** Serve meta/cards/prints after DELAY_MS; returns what was requested and whether anything was served yet. */
async function slowData(page: Page) {
  const seen = { requested: new Set<string>(), served: 0 };
  await page.route(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/, async (route: Route) => {
    const name = route.request().url().split("/").pop() as string;
    seen.requested.add(name);
    await new Promise((r) => setTimeout(r, DELAY_MS));
    seen.served++;
    // The page may have navigated on meanwhile (screenshot loop); a late answer is then moot.
    const reply =
      name === "meta.json"
        ? { json: { schemaVersion: 1, builtAt: "2026-01-01T00:00:00.000Z", counts: { cards: 2, prints: 1 } } }
        : { body: gz(name === "cards.json.gz" ? cards : prints), contentType: "application/octet-stream" };
    await route.fulfill(reply).catch(() => undefined);
  });
  await page.route("https://cards.scryfall.io/**", (r) => r.abort());
  return seen;
}

test("shell and loading state render before card data arrives, and prints are not fetched (pod)", async ({
  page,
}) => {
  const seen = await slowData(page);
  await page.goto(`${BASE}/pod/`);
  await expect(page.getByRole("heading", { level: 1, name: "Pod" })).toBeVisible();
  const loading = page.getByTestId("data-loading");
  await expect(loading).toBeVisible();
  await expect(loading.getByRole("heading", { name: "Loading card data" })).toBeVisible();
  expect(seen.served).toBe(0);

  // Then the page itself, once the cards are in.
  await expect(page.getByRole("button", { name: "Add to pod" })).toBeVisible({ timeout: 15_000 });
  await expect(loading).toHaveCount(0);
  expect([...seen.requested].sort()).toEqual(["cards.json.gz", "meta.json"]);
});

test("the collection waits for the printings too and then shows its content", async ({ page }) => {
  const seen = await slowData(page);
  await page.goto(`${BASE}/collection/`);
  await expect(page.getByRole("heading", { level: 1, name: "Collection" })).toBeVisible();
  await expect(page.getByTestId("data-loading")).toBeVisible();
  expect(seen.served).toBe(0);

  await expect(page.getByText("No cards yet")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("data-loading")).toHaveCount(0);
  expect([...seen.requested].sort()).toEqual(["cards.json.gz", "meta.json", "prints.json.gz"]);
});

test("the import form works before the card data arrives; Preview waits for it", async ({ page }) => {
  const seen = await slowData(page);
  await page.goto(`${BASE}/collection/import/`);
  await expect(page.getByRole("heading", { level: 1, name: "Import collection" })).toBeVisible();
  await expect(page.getByTestId("data-note")).toHaveText("Loading card data…");
  await page.getByLabel("Paste a list or CSV").fill("1 Sol Ring\n1 Arcane Signet");
  await page.getByRole("button", { name: "Preview" }).click();
  expect(seen.served).toBe(0);

  await expect(page.getByTestId("matched-count")).toContainText("2", { timeout: 20_000 });
  await expect(page.getByTestId("data-note")).toHaveText("");
  expect([...seen.requested].sort()).toEqual(["cards.json.gz", "meta.json", "prints.json.gz"]);
});

// Screenshots and axe of the loading states (shell + gate, and the import note), both themes.
const loadingStates = [
  { name: "pod-loading", path: "/pod/", ready: (p: Page) => p.getByTestId("data-loading") },
  { name: "import-loading", path: "/collection/import/", ready: (p: Page) => p.getByTestId("data-note") },
];
for (const s of loadingStates) {
  for (const theme of ["dark", "light"] as const) {
    test(`loading state: ${s.name} (${theme}) has no serious axe issues and is captured at 390/768/1440`, async ({
      page,
    }) => {
      await slowData(page);
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      mkdirSync(SHOTS, { recursive: true });
      for (const w of [390, 768, 1440]) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.goto(`${BASE}${s.path}`);
        await expect(s.ready(page)).toBeVisible();
        await page.screenshot({ path: `${SHOTS}/${s.name}-${w}-${theme}.png`, fullPage: true });
      }
      const axe = await new AxeBuilder({ page }).analyze();
      const bad = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => v.id)).toEqual([]);
    });
  }
}
