import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";
const GUIDE = JSON.parse(readFileSync(join(process.cwd(), "e2e", "fixtures", "guide-file.json"), "utf8"));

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
const SOL_IMG = "https://cards.scryfall.io/normal/front/test/sol-ring.jpg";
const cards = [
  card(ATRAXA, {
    mc: "{G}{W}{U}{B}",
    mv: 4,
    type: "Legendary Creature — Phyrexian Angel Horror",
    ci: "WUBG",
    colors: "WUBG",
  }),
  card("Sol Ring", { mc: "{1}", mv: 1, text: "{T}: Add {C}{C}.", img: SOL_IMG }),
  card("Forest", { type: "Basic Land — Forest", ci: "G" }),
];
const gz = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));
const SUBJECT = "saved-1";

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
        body: gz(name === "cards.json.gz" ? cards : []),
        contentType: "application/octet-stream",
      });
    }
  });
  // Card images: a card-shaped stand-in, so the popover shows something offline.
  await page.route("https://cards.scryfall.io/**", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 488 680"><rect width="488" height="680" rx="24" fill="#1c1c24"/><rect x="24" y="24" width="440" height="632" rx="12" fill="#3a3550"/><text x="244" y="340" fill="#e8e4f0" font-size="40" text-anchor="middle" font-family="sans-serif">Card image</text></svg>`,
    }),
  );
  await page.route("https://api.scryfall.com/**", (r) => r.abort());
  await page.addInitScript(() => {
    (window as unknown as { __copied: string[] }).__copied = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (t: string) => {
          (window as unknown as { __copied: string[] }).__copied.push(t);
          return Promise.resolve();
        },
      },
    });
  });
});

/** Put a saved deck where the deck builder keeps it (Dexie database "edh-lab-decks", table "decks"). */
async function seedDeck(page: Page): Promise<void> {
  await page.goto(`${BASE}/decks/guide/`);
  await expect(page.getByRole("heading", { level: 1, name: "Play guide" })).toBeVisible();
  await page.evaluate(
    async ({ commander, id }) => {
      // The page opens the deck database once the card data is ready; wait for its "decks" table.
      for (let i = 0; i < 100; i++) {
        const names = await new Promise<string[]>((resolve) => {
          const probe = indexedDB.open("edh-lab-decks");
          probe.onsuccess = () => {
            const found = [...probe.result.objectStoreNames];
            probe.result.close();
            resolve(found);
          };
          probe.onerror = () => resolve([]);
        });
        if (names.includes("decks")) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("edh-lab-decks");
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("decks", "readwrite");
        tx.objectStore("decks").put({
          id,
          name: "My Atraxa",
          commander,
          seed: 1,
          variety: 0,
          budgetEur: 0,
          picks: [
            { oid: "oid-Sol Ring", qty: 1, source: "owned", why: "staple", reason: "", eur: null },
            { oid: "oid-Forest", qty: 38, source: "basic", why: "land", reason: "", eur: null },
          ],
          savedAt: 10,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { commander: `oid-${ATRAXA}`, id: SUBJECT },
  );
}

const GUIDE_URL = /\/data\/guide\/[^/?]+\.json(\?.*)?$/;
const open = (page: Page) => page.goto(`${BASE}/decks/guide/?deck=${SUBJECT}`);
async function serveGuide(page: Page, file: unknown = GUIDE): Promise<string[]> {
  const asked: string[] = [];
  await page.route(GUIDE_URL, (r) => {
    asked.push(r.request().url());
    return r.fulfill({ json: file });
  });
  return asked;
}
const serveMissing = (page: Page) =>
  page.route(GUIDE_URL, (r) => r.fulfill({ status: 404, body: "no", contentType: "text/plain" }));

test("a guide renders every section and asks for the deck's key", async ({ page }) => {
  await seedDeck(page);
  const asked = await serveGuide(page);
  await open(page);
  const guide = page.getByTestId("guide");
  await expect(guide).toBeVisible();
  await expect(guide.getByRole("heading", { level: 2, name: "My Atraxa" })).toBeVisible();
  for (const title of [
    "Plan",
    "Opening hands",
    "Mulligans",
    "Turn by turn",
    "Combos",
    "Matchup notes",
    "Common mistakes",
  ])
    await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
  await expect(page.getByTestId("guide-section-turnByTurn")).toContainText("Turn 4");
  await expect(page.getByTestId("guide-section-matchups")).toContainText("Sad Robot Stompy");
  // [[...]] markers are never shown.
  await expect(page.getByTestId("guide-viewer")).not.toContainText("[[");
  expect(asked.length).toBeGreaterThan(0);
  expect(asked[0]).toMatch(/\/data\/guide\/[0-9a-f]{16}\.json\?/);
});

test("the check status says all card names were verified", async ({ page }) => {
  await seedDeck(page);
  await serveGuide(page);
  await open(page);
  await expect(page.getByTestId("guide-check")).toContainText("Card names verified");
  await expect(page.getByTestId("guide-check")).toContainText("All 4 card names");
});

test("a guide that failed the check says so", async ({ page }) => {
  await seedDeck(page);
  await serveGuide(page, { ...GUIDE, check: { ok: false, cards: [] } });
  await open(page);
  await expect(page.getByTestId("guide-check")).toContainText("Card names not verified");
});

test("card names show the card image on hover and on tap", async ({ page }) => {
  await seedDeck(page);
  await serveGuide(page);
  await open(page);
  const sol = page.getByTestId("guide-section-planSummary").getByTestId("card-ref");
  const ring = sol.filter({ hasText: "Sol Ring" }).first();
  await expect(ring).toHaveAttribute("data-image", SOL_IMG);
  await expect(page.getByTestId("card-image")).toHaveCount(0);
  await ring.hover();
  await expect(page.getByTestId("card-image")).toHaveAttribute("src", SOL_IMG);
  await expect(page.getByTestId("card-image")).toHaveAttribute("alt", "Sol Ring");
  await page.mouse.move(0, 0);
  await expect(page.getByTestId("card-image")).toHaveCount(0);
  // A card without a stored image falls back to Scryfall by name.
  const forest = page.getByTestId("guide-section-mulligan").getByTestId("card-ref").first();
  await expect(forest).toHaveAttribute("data-image", /api\.scryfall\.com\/cards\/named\?exact=Forest/);
  // Tap (click) pins the image; Escape closes it.
  await ring.click();
  await page.mouse.move(0, 0);
  await expect(page.getByTestId("card-image")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("card-image")).toHaveCount(0);
  // A split card is looked up by its front face too.
  await expect(page.getByTestId("guide-section-matchups").getByTestId("card-ref").first()).toContainText(
    "Fire // Ice",
  );
});

test("a missing guide explains how to generate it", async ({ page }) => {
  await seedDeck(page);
  await serveMissing(page);
  await open(page);
  const missing = page.getByTestId("guide-missing");
  await expect(missing).toBeVisible();
  await expect(missing.getByRole("heading", { name: "Not generated yet" })).toBeVisible();
  await expect(page.getByTestId("guide")).toHaveCount(0);
  await expect(missing).toContainText("guide");
  await expect(page.getByRole("link", { name: "Open Run workflow" })).toHaveAttribute(
    "href",
    /github\.com\/.+\/actions\/workflows\/guide\.yml$/,
  );
  await page.getByRole("button", { name: "Copy request" }).click();
  await expect(page.getByTestId("copy-status")).toContainText("Request copied");
  const copied = await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied[0] ?? "");
  const parsed = JSON.parse(copied);
  expect(parsed.schema).toBe(1);
  expect(parsed.gauntlet.decks[0].id).toBe(SUBJECT);
});

test("checking again shows a guide published after the first look", async ({ page }) => {
  await seedDeck(page);
  // The file is missing, then the deploy lands: first a server error, then the guide itself.
  let mode: "missing" | "error" | "ready" = "missing";
  const asked: string[] = [];
  await page.route(GUIDE_URL, (r) => {
    asked.push(r.request().url());
    if (mode === "ready") return r.fulfill({ json: GUIDE });
    if (mode === "error") return r.fulfill({ status: 500, body: "boom" });
    return r.fulfill({ status: 404, body: "no", contentType: "text/plain" });
  });
  await open(page);
  await expect(page.getByTestId("guide-missing")).toBeVisible();
  const again = page.getByRole("button", { name: "Check again" });
  await again.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("check-status")).toContainText("Still not there");
  mode = "error";
  await again.click();
  await expect(page.getByTestId("check-status")).toContainText("Could not check");
  mode = "ready";
  await again.click();
  await expect(page.getByTestId("guide")).toBeVisible();
  await expect(page.getByTestId("guide-missing")).toHaveCount(0);
  expect(asked.length).toBeGreaterThanOrEqual(4);
});

test("a broken guide file shows the error state with a retry", async ({ page }) => {
  await seedDeck(page);
  await serveGuide(page, { ...GUIDE, guide: { schema: 1 } });
  await open(page);
  await expect(page.getByTestId("guide-error")).toContainText("malformed");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("a server error shows the error state", async ({ page }) => {
  await seedDeck(page);
  await page.route(GUIDE_URL, (r) => r.fulfill({ status: 500, body: "boom" }));
  await open(page);
  await expect(page.getByTestId("guide-error")).toContainText("HTTP 500");
});

test("with no saved deck it points to the deck builder", async ({ page }) => {
  await serveMissing(page);
  await page.goto(`${BASE}/decks/guide/`);
  await expect(page.getByText("Save a deck in the")).toBeVisible();
});

test("the guide does not overflow a 390px screen, even with an image open", async ({ page }) => {
  await seedDeck(page);
  await serveGuide(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByTestId("guide")).toBeVisible();
  await page.getByTestId("card-ref").last().hover();
  await expect(page.getByTestId("card-image")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: guide has no serious or critical issues (${theme})`, async ({ page }) => {
    await seedDeck(page);
    await serveGuide(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await open(page);
    await expect(page.getByTestId("guide")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  test(`axe: missing-guide state has no serious or critical issues (${theme})`, async ({ page }) => {
    await seedDeck(page);
    await serveMissing(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await open(page);
    await expect(page.getByTestId("guide-missing")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    for (const state of ["guide", "hover", "missing"] as const) {
      test(`screenshot: guide ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await seedDeck(page);
        if (state === "missing") await serveMissing(page);
        else await serveGuide(page);
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        await open(page);
        if (state === "missing") await expect(page.getByTestId("guide-missing")).toBeVisible();
        else await expect(page.getByTestId("guide")).toBeVisible();
        if (state === "hover") {
          const ref = page
            .getByTestId("guide-section-planSummary")
            .getByTestId("card-ref")
            .filter({ hasText: "Sol Ring" })
            .first();
          await ref.scrollIntoViewIfNeeded();
          await ref.hover();
          await expect(page.getByTestId("card-image")).toBeVisible();
        }
        await page.waitForTimeout(300);
        // The hover shot is the viewport, so the image sits next to its card name.
        await page.screenshot({
          path: `${SHOTS}/guide-${state}-${w}-${theme}.png`,
          fullPage: state !== "hover",
        });
      });
    }
  }
}
