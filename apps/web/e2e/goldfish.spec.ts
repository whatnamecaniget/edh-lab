import { mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";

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

const ATRAXA = "Atraxa, Praetors’ Voice";
const cards = [
  card(ATRAXA, {
    mc: "{G}{W}{U}{B}",
    mv: 4,
    type: "Legendary Creature — Phyrexian Angel Horror",
    ci: "WUBG",
    colors: "WUBG",
  }),
  card("Sol Ring", { mc: "{1}", mv: 1, text: "{T}: Add {C}{C}." }),
  card("Rhystic Study", { mc: "{2}{U}", mv: 3, type: "Enchantment", ci: "U", colors: "U" }),
  card("Counterspell", { mc: "{U}{U}", mv: 2, type: "Instant", ci: "U", colors: "U" }),
  card("Llanowar Elves", {
    mc: "{G}",
    mv: 1,
    type: "Creature — Elf Druid",
    ci: "G",
    colors: "G",
    text: "{T}: Add {G}.",
  }),
  card("Forest", { type: "Basic Land — Forest", ci: "G" }),
  card("Plains", { type: "Basic Land — Plains", ci: "W" }),
  card("Island", { type: "Basic Land — Island", ci: "U" }),
  card("Swamp", { type: "Basic Land — Swamp", ci: "B" }),
];

const body = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));

test.beforeEach(async ({ page }) => {
  // The preview build does not ship card data; serve a small set in place of the data branch.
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
        body: body(name === "cards.json.gz" ? cards : []),
        contentType: "application/octet-stream",
      });
    }
  });
  await page.route("https://cards.scryfall.io/**", (r) => r.abort());
});

/** Serve EDHREC, combos and roles so the page can show a combo line. */
async function withFeeds(page: Page): Promise<void> {
  await page.route(/\/data\/edhrec\.json\.gz$/, (r) =>
    r.fulfill({ body: body({ commanders: {} }), contentType: "application/octet-stream" }),
  );
  await page.route(/\/data\/combos\.json\.gz$/, (r) =>
    r.fulfill({
      body: body([
        {
          id: "c1",
          cards: [{ name: "Sol Ring" }, { name: "Llanowar Elves" }],
          produces: ["Win the game"],
          identity: "G",
          popularity: 10,
        },
      ]),
      contentType: "application/octet-stream",
    }),
  );
  await page.route(/\/data\/roles\.json$/, (r) => r.fulfill({ json: {} }));
}

const list = [
  "Commander",
  "1 Atraxa, Praetors' Voice",
  "",
  "Deck",
  "1 Sol Ring",
  "1 Rhystic Study",
  "1 Counterspell",
  "1 Llanowar Elves",
  "20 Forest",
  "6 Plains",
  "6 Island",
  "6 Swamp",
  "2 Imaginary Card",
].join("\n");

async function runList(page: Page, games = "5000"): Promise<void> {
  await page.getByLabel("Paste a decklist").fill(list);
  await page.getByLabel("Games", { exact: true }).fill(games);
  await page.getByRole("button", { name: "Run simulation" }).click();
}

test("empty state asks for a deck and offers no results", async ({ page }) => {
  await page.goto(`${BASE}/lab/goldfish/`);
  await expect(page.getByRole("heading", { level: 1, name: "Goldfish" })).toBeVisible();
  await expect(page.getByText("Pick a deck and run it")).toBeVisible();
  await expect(page.getByRole("button", { name: "Run simulation" })).toBeDisabled();
  await expect(page.getByTestId("goldfish-results")).toHaveCount(0);
});

test("without card data the data gate shows its error instead of the form", async ({ page }) => {
  await page.unroute(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/);
  await page.route(/\/data\//, (r) => r.fulfill({ status: 500, body: "no" }));
  await page.goto(`${BASE}/lab/goldfish/`);
  await expect(page.getByTestId("data-error")).toBeVisible();
  await expect(page.getByRole("button", { name: "Run simulation" })).toHaveCount(0);
});

test("pasting a list and running 5,000 games shows headlines and charts", async ({ page }) => {
  await page.goto(`${BASE}/lab/goldfish/`);
  await runList(page);
  await expect(page.getByTestId("goldfish-results")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("games-done")).toHaveText("5,000", { timeout: 30_000 });
  const heads = page.getByTestId("headlines");
  await expect(heads).toContainText("Opening seven kept as drawn in");
  await expect(heads).toContainText("Commander out by turn");
  await expect(page.getByTestId("unmatched")).toContainText("Imaginary Card");
  // Plot loads lazily; every chart ends up with an svg.
  await expect(page.locator('[data-testid="goldfish-charts"] svg')).toHaveCount(8, { timeout: 15_000 });
  // No feeds in this preview build: say so and show no combo line.
  await expect(page.getByTestId("feed-note")).toContainText("Combos not loaded: combo turn not shown.");
  await expect(page.getByTestId("chart-combo")).toHaveCount(0);
  await expect(page.getByTestId("unmodelled")).toContainText("What this does not model");
});

test("with combo data the combo line and the top combos appear", async ({ page }) => {
  await withFeeds(page);
  await page.goto(`${BASE}/lab/goldfish/`);
  await runList(page);
  await expect(page.getByTestId("games-done")).toHaveText("5,000", { timeout: 30_000 });
  await expect(page.getByTestId("chart-combo")).toBeVisible();
  await expect(page.getByTestId("feed-note")).toHaveCount(0);
  await expect(page.getByTestId("headlines")).toContainText("A combo assembled by turn");
  await expect(page.getByTestId("top-combos")).toContainText("Sol Ring + Llanowar Elves");
});

test("a probability shows its 95% interval on focus, and a chart reads out points with the keyboard", async ({
  page,
}) => {
  await page.goto(`${BASE}/lab/goldfish/`);
  await runList(page);
  await expect(page.getByTestId("games-done")).toHaveText("5,000", { timeout: 30_000 });
  const est = page.getByTestId("headlines").locator(".est").first();
  await est.focus();
  await expect(est.locator(".tip")).toContainText("95% interval");
  await expect(est.locator(".tip")).toHaveCSS("opacity", "1");

  const chart = page.getByTestId("chart-commander");
  await expect(chart.locator("svg")).toHaveCount(1, { timeout: 15_000 });
  await chart.getByRole("group").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("readout-commander")).toContainText("Turn 2:");
  await expect(page.getByTestId("readout-commander")).toContainText("95% interval");
  await page.keyboard.press("End");
  await expect(page.getByTestId("readout-commander")).toContainText("Turn 10:");
});

test("hovering a chart reads the nearest point", async ({ page }) => {
  await page.goto(`${BASE}/lab/goldfish/`);
  await runList(page);
  await expect(page.getByTestId("games-done")).toHaveText("5,000", { timeout: 30_000 });
  const plot = page.getByTestId("chart-on-curve").getByRole("group");
  await expect(plot.locator("svg")).toHaveCount(1, { timeout: 15_000 });
  const box = (await plot.boundingBox()) as { x: number; y: number; width: number; height: number };
  await page.mouse.move(box.x + box.width * 0.5, box.y + 80);
  await expect(page.getByTestId("readout-on-curve")).toContainText("95% interval");
});

test("cancel stops a long run and keeps the games played so far", async ({ page }) => {
  await page.goto(`${BASE}/lab/goldfish/`);
  await runList(page, "1000000");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  await expect(page.getByTestId("goldfish-results")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("run-status")).toContainText("Run stopped at", { timeout: 10_000 });
  await expect(page.getByRole("button", { name: "Run simulation" })).toBeEnabled();
  const done = Number(((await page.getByTestId("games-done").textContent()) ?? "0").replace(/,/g, ""));
  expect(done).toBeLessThan(1_000_000);
  // It stays stopped.
  await page.waitForTimeout(500);
  expect(Number(((await page.getByTestId("games-done").textContent()) ?? "0").replace(/,/g, ""))).toBe(done);
});

test("?deck= restores a saved deck", async ({ page }) => {
  await page.goto(`${BASE}/lab/goldfish/`);
  await expect(page.getByLabel("Paste a decklist")).toBeVisible();
  // Put a deck where the deck builder keeps them (Dexie database "edh-lab-decks", table "decks").
  await page.evaluate(
    async ({ commander }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("edh-lab-decks");
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("decks", "readwrite");
        tx.objectStore("decks").put({
          id: "saved-1",
          name: "My Atraxa",
          commander,
          seed: 1,
          variety: 0,
          budgetEur: 0,
          picks: [
            { oid: "oid-Sol Ring", qty: 1, source: "owned", why: "staple", reason: "", eur: null },
            { oid: "oid-Forest", qty: 38, source: "basic", why: "land", reason: "", eur: null },
          ],
          savedAt: 1,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { commander: `oid-${ATRAXA}` },
  );
  await page.goto(`${BASE}/lab/goldfish/?deck=saved-1`);
  await expect(page.getByTestId("saved-deck")).toContainText("40 cards");
  await expect(page.getByLabel("Choose a deck")).toHaveValue("saved-1");
  await page.getByLabel("Games", { exact: true }).fill("2000");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByTestId("games-done")).toHaveText("2,000", { timeout: 30_000 });
  await expect(page.getByTestId("headlines")).toContainText("Commander out by turn");
  // A deck that is not there says so.
  await page.goto(`${BASE}/lab/goldfish/?deck=nope`);
  await expect(page.getByText("That saved deck was not found")).toBeVisible();
});

test("results do not overflow a 390px screen", async ({ page }) => {
  await withFeeds(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}/lab/goldfish/`);
  await runList(page);
  await expect(page.getByTestId("games-done")).toHaveText("5,000", { timeout: 30_000 });
  await expect(page.locator('[data-testid="goldfish-charts"] svg')).toHaveCount(9, { timeout: 15_000 });
  const fits = async () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await fits()).toBe(true);
  // A shown tooltip stays inside the screen too.
  await page.getByTestId("headlines").locator(".est").last().focus();
  expect(await fits()).toBe(true);
});

test("the lab hub links to goldfish and matchups", async ({ page }) => {
  await page.goto(`${BASE}/lab/`);
  await page.getByRole("link", { name: /Goldfish/ }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/lab/goldfish/$`));
  await page.goto(`${BASE}/lab/`);
  await page.getByRole("link", { name: /Matchups/ }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/lab/matchups/$`));
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: results have no serious or critical issues (${theme})`, async ({ page }) => {
    await withFeeds(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await page.goto(`${BASE}/lab/goldfish/`);
    await runList(page);
    await expect(page.getByTestId("games-done")).toHaveText("5,000", { timeout: 30_000 });
    await expect(page.locator('[data-testid="goldfish-charts"] svg')).toHaveCount(9, { timeout: 15_000 });
    await page.getByTestId("unmodelled").locator("summary").click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    for (const state of ["empty", "results"] as const) {
      test(`screenshot: goldfish ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await withFeeds(page);
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        await page.goto(`${BASE}/lab/goldfish/`);
        if (state === "results") {
          await runList(page, "20000");
          await expect(page.getByTestId("games-done")).toHaveText("20,000", { timeout: 30_000 });
          await expect(page.locator('[data-testid="goldfish-charts"] svg')).toHaveCount(9, {
            timeout: 15_000,
          });
          await page.getByTestId("headlines").locator(".est").first().focus();
          await page.getByTestId("chart-commander").getByRole("group").focus();
          await page.keyboard.press("ArrowRight");
          await page.keyboard.press("ArrowRight");
          await page.keyboard.press("ArrowRight");
        } else await expect(page.getByText("Pick a deck and run it")).toBeVisible();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/goldfish-${state}-${w}-${theme}.png`, fullPage: true });
      });
    }
  }
}
