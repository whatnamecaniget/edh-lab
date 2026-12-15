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

const alive = (page: Page) =>
  page.evaluate(() => (window as unknown as { __alive?: boolean }).__alive === true);

/**
 * The goldfish lab's own chunk: imported on demand once the page shell is up (routes/LazyPart), so a stale
 * deploy shows up there as a failed dynamic import. Found by its content, not its hash, so the test breaks
 * (instead of passing vacuously) if that chunk is ever folded into the page's initial scripts or renamed.
 */
const MARKER = "Run simulation";

async function failLabChunk(page: Page, times: number, failWhile: () => boolean = () => true) {
  const seen = { requested: 0, failed: 0 };
  await page.route(/\/_app\/immutable\/chunks\/.*\.js$/, async (route) => {
    const res = await route.fetch();
    const body = await res.text();
    if (!body.includes(MARKER)) return route.fulfill({ response: res, body });
    seen.requested++;
    if (seen.failed >= times || !failWhile()) return route.fulfill({ response: res, body });
    seen.failed++;
    return route.fulfill({ status: 404, body: "not found" });
  });
  return seen;
}

/** Page loads: document requests of the main frame (the first visit plus any reload). */
const countLoads = (page: Page) => {
  const n = { loads: 0 };
  page.on("request", (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) n.loads++;
  });
  return n;
};

test("a missing chunk reloads the page once and never shows the raw error", async ({ page }) => {
  const n = countLoads(page);
  // The chunk is fetched more than once per page (a preload hint and the import itself) and in no fixed order, so
  // "fail the first request" can hit only the hint and leave the import working. Fail every request until the
  // reload has started, then serve it: the reload is then the only way through, whatever the request order.
  const lab = await failLabChunk(page, Number.POSITIVE_INFINITY, () => n.loads < 2);
  await page.goto(`${BASE}/lab/goldfish/`);
  // The first load fails the lab's chunk; the page reloads once and then the lab works.
  await expect(page.getByLabel("Paste a decklist")).toBeVisible();
  await expect(page.getByRole("heading", { name: /goldfish/i }).first()).toBeVisible();
  await expect.poll(() => n.loads).toBe(2);
  expect(lab.failed).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(n.loads).toBe(2); // exactly one reload
  await expect(page.getByText(RAW)).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("edh-lab:stale-reload"))).not.toBeNull();
});

for (const theme of ["dark", "light"] as const) {
  test(`a second failure shows the reload message and does not loop (${theme})`, async ({ page }) => {
    mkdirSync(SHOTS, { recursive: true });
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    // A reload already happened moments ago: the guard must stop a second one.
    await page.addInitScript(() => sessionStorage.setItem("edh-lab:stale-reload", String(Date.now())));
    const lab = await failLabChunk(page, Number.POSITIVE_INFINITY);
    const n = countLoads(page);
    await page.goto(`${BASE}/lab/goldfish/`);
    await expect(page.getByTestId("update-banner")).toContainText(MESSAGE);
    await expect(page.getByRole("alert").filter({ hasText: MESSAGE })).toBeVisible();
    await expect(page.getByText(RAW)).toHaveCount(0);
    expect(lab.failed).toBeGreaterThan(0);
    await page.evaluate(() => {
      (window as unknown as { __alive: boolean }).__alive = true;
    });
    await page.waitForTimeout(500);
    expect(await alive(page)).toBe(true); // no reload happened
    expect(n.loads).toBe(1);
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
