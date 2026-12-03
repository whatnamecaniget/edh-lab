import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const FIX = join(process.cwd(), "dev-fixtures");
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";

const ART = [
  "https://cards.scryfall.io/normal/front/a/5/a577ba08-0aa8-45be-aa83-d5078770127c.jpg?1783908078",
  "https://cards.scryfall.io/normal/front/7/0/705b4d97-2f50-47f7-9053-d748f4337553.jpg?1783904538",
  "https://cards.scryfall.io/normal/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.jpg?1783930136",
  "https://cards.scryfall.io/normal/front/6/0/607c1793-8e5a-4ebf-87c6-7f9c99bbd29a.jpg?1783906027",
  "https://cards.scryfall.io/normal/front/8/2/824b2d73-2151-4e5e-9f05-8f63e2bdcaa9.jpg?1783909065",
];
const CIS = ["", "G", "U", "WU", "BR", "WUBRG", "R", "B", "W"];
const TYPES = [
  "Creature — Elf",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Land",
  "Legendary Creature — Dragon",
];
const MC = ["", "{G}", "{1}{U}", "{W}{U}", "{2}{B}{R}", "{W}{U}{B}{R}{G}", "{3}{R}", "{B}", "{W}"];

/** A generated catalogue of n cards, for lists too big to ship as fixtures. */
function generated(n: number, realArt: boolean) {
  const cards = [];
  const prints = [];
  for (let i = 0; i < n; i++) {
    const oid = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    const ci = CIS[i % CIS.length] as string;
    cards.push({
      oid,
      name: `Test Card ${String(i).padStart(4, "0")}`,
      layout: "normal",
      mc: MC[i % MC.length],
      mv: i % 8,
      type: TYPES[i % TYPES.length],
      text: "Draw a card.\nWhenever this creature attacks, gain 1 life.",
      ci,
      colors: ci,
      kw: [],
      leg: { commander: i % 11 === 0 ? "banned" : "legal", modern: "legal", legacy: "legal" },
      eur: ((i % 40) + 1) / 4,
      img: realArt ? (ART[i % ART.length] as string) : `https://cards.scryfall.io/normal/front/test/${i}.jpg`,
      set: ["tst", "dom", "mh2", "cmm"][i % 4],
      rank: i + 1,
    });
    prints.push({
      id: `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      oid,
      set: "tst",
      cn: String(i),
      lang: "en",
      eur: ((i % 40) + 1) / 4,
      eurFoil: null,
    });
  }
  return { cards, prints };
}

type Dataset = "fixture" | { n: number; realArt: boolean };

const TINY = `<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="488" height="680" fill="#456"/></svg>`;

async function serve(page: Page, data: Dataset, realImages = false) {
  const gen = data === "fixture" ? null : generated(data.n, data.realArt);
  await page.route(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/, async (route) => {
    const name = route.request().url().split("/").pop() as string;
    if (!gen) {
      await route.fulfill({
        body: readFileSync(join(FIX, name)),
        contentType: name.endsWith(".json") ? "application/json" : "application/octet-stream",
      });
      return;
    }
    if (name === "meta.json") {
      await route.fulfill({
        json: {
          schemaVersion: 1,
          builtAt: "2026-01-01T00:00:00.000Z",
          counts: { cards: gen.cards.length, prints: gen.prints.length },
        },
      });
    } else {
      const rows = name.startsWith("cards") ? gen.cards : gen.prints;
      await route.fulfill({ body: gzipSync(JSON.stringify(rows)), contentType: "application/octet-stream" });
    }
  });
  if (!realImages) {
    await page.route(/cards\.scryfall\.io|api\.scryfall\.com/, (route) =>
      route.fulfill({ body: TINY, contentType: "image/svg+xml" }),
    );
  }
}

async function importList(page: Page, text: string) {
  await page.goto(`${BASE}/collection/import/`);
  await page.getByLabel("Paste a list or CSV").fill(text);
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("import-message")).toContainText("Added");
}

const FIXTURE_LIST = "1 Sol Ring\n4 Llanowar Elves\n1 Counterspell\n1 Atraxa, Praetors' Voice";
const generatedList = (n: number) =>
  Array.from({ length: n }, (_, i) => `${1 + (i % 3)} Test Card ${String(i).padStart(4, "0")}`).join("\n");

test("empty state links to the importer", async ({ page }) => {
  await serve(page, "fixture");
  await page.goto(`${BASE}/collection/`);
  await expect(page.getByRole("heading", { name: "No cards yet" })).toBeVisible();
  await page.getByRole("link", { name: "Import cards" }).click();
  await expect(page).toHaveURL(/\/collection\/import\/$/);
});

test("`t:creature c:g` narrows the grid and the EUR total follows", async ({ page }) => {
  await serve(page, "fixture");
  await importList(page, FIXTURE_LIST);
  await page.goto(`${BASE}/collection/`);

  const results = page.getByTestId("results");
  await expect(results.getByRole("button")).toHaveCount(4);
  await expect(page.getByTestId("stat-cards")).toContainText("7");
  await expect(page.getByTestId("stat-value")).toContainText("16.70");

  await page.getByRole("searchbox", { name: "Search" }).fill("t:creature c:g");
  await expect(results.getByRole("button")).toHaveCount(2);
  await expect(results.getByRole("button", { name: /Llanowar Elves/ })).toBeVisible();
  await expect(results.getByRole("button", { name: /Sol Ring/ })).toHaveCount(0);
  await expect(page.getByTestId("stat-value").locator(".value")).toHaveText(/13[.,]20/);
  await expect(page.getByTestId("stat-value")).toContainText("of");

  // A structured filter narrows too, and clearing brings everything back.
  await page.getByRole("searchbox", { name: "Search" }).fill("");
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("button", { name: "Instant", exact: true }).click();
  await expect(results.getByRole("button")).toHaveCount(1);
  await expect(page.getByTestId("stat-value")).toContainText("2.00");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(results.getByRole("button")).toHaveCount(4);
  await expect(page.getByTestId("stat-value")).toContainText("16.70");
});

test("colour, MV and price filters combine; sort and list view work", async ({ page }) => {
  await serve(page, "fixture");
  await importList(page, FIXTURE_LIST);
  await page.goto(`${BASE}/collection/`);
  const results = page.getByTestId("results");

  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("button", { name: "Green", exact: true }).click();
  await expect(results.getByRole("button")).toHaveCount(2); // Llanowar Elves, Atraxa
  await page.getByRole("button", { name: "Mana value 1", exact: true }).click();
  await expect(results.getByRole("button")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear filters" }).click();

  await page.getByLabel("Min EUR").fill("1.6");
  await expect(results.getByRole("button")).toHaveCount(2); // Counterspell, Atraxa
  await page.getByLabel("Max EUR").fill("5");
  await expect(results.getByRole("button")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(results.getByRole("button")).toHaveCount(4);

  await page.getByLabel("Sort by").selectOption("price");
  await page
    .getByRole("button", { name: "Descending" })
    .or(page.getByRole("button", { name: "Ascending" }))
    .click();
  await page.getByRole("button", { name: "Grid", exact: true }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(results).toHaveAttribute("data-mode", "list");
  await results.scrollIntoViewIfNeeded();
  await expect(results.getByRole("button")).toHaveCount(4);
});

test("clicking a card opens the detail panel with text, price and legality", async ({ page }) => {
  await serve(page, "fixture");
  await importList(page, FIXTURE_LIST);
  await page.goto(`${BASE}/collection/`);
  await page
    .getByTestId("results")
    .getByRole("button", { name: /Counterspell/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "Counterspell" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("detail-price")).toContainText("2.00");
  await expect(dialog.getByTestId("detail-qty")).toContainText("×1");
  await expect(dialog.getByTestId("detail-legality")).toContainText("Commander: Legal");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});

test("a 3000-card collection renders only a window of cards and follows the scroll", async ({ page }) => {
  await serve(page, { n: 3000, realArt: false });
  await importList(page, generatedList(3000));
  await page.goto(`${BASE}/collection/`);
  const results = page.getByTestId("results");
  await expect(results).toHaveAttribute("data-total", "3000");
  const first = Number(await results.getAttribute("data-rendered"));
  expect(first).toBeGreaterThan(0);
  expect(first).toBeLessThan(120);
  await expect(results.getByRole("button", { name: /Test Card 0000/ })).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
  await expect(results.getByRole("button", { name: /Test Card 0000/ })).toHaveCount(0);
  expect(Number(await results.getAttribute("data-rendered"))).toBeLessThan(120);

  await page.getByRole("button", { name: "List", exact: true }).click();
  expect(Number(await results.getAttribute("data-rendered"))).toBeLessThan(120);
});

const themes = ["dark", "light"] as const;
const widths = [390, 768, 1440] as const;
const states = ["grid", "list", "filters", "detail", "empty"] as const;

async function reach(page: Page, state: (typeof states)[number]) {
  if (state === "empty") {
    await serve(page, "fixture");
    await page.goto(`${BASE}/collection/`);
    await expect(page.getByRole("heading", { name: "No cards yet" })).toBeVisible();
    return;
  }
  await serve(page, { n: 40, realArt: true }, state === "grid" || state === "detail" || state === "filters");
  await importList(page, generatedList(40));
  await page.goto(`${BASE}/collection/`);
  await expect(page.getByTestId("results")).toBeVisible({ timeout: 15_000 });
  if (state === "filters") await page.getByRole("button", { name: "Filters" }).click();
  if (state === "list") await page.getByRole("button", { name: "List", exact: true }).click();
  if (state === "detail") await page.getByTestId("results").getByRole("button").nth(2).click();
}

/** Wait for card art (real CDN images in the grid and detail shots) before taking a picture. */
async function settle(page: Page, art: boolean) {
  if (art) {
    await page
      .waitForFunction(() => [...document.images].every((i) => i.complete), undefined, { timeout: 15_000 })
      .catch(() => undefined);
  }
  await page.waitForTimeout(500);
}

for (const theme of themes) {
  for (const state of states) {
    test(`axe: collection ${state} has no serious or critical issues (${theme})`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await reach(page, state);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });

    for (const w of widths) {
      test(`screenshot: collection ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        await reach(page, state);
        await settle(page, state !== "list" && state !== "empty");
        await page.screenshot({ path: `${SHOTS}/collection-${state}-${w}-${theme}.png`, fullPage: false });
      });
    }
  }
}
