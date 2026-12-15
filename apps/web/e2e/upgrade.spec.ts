import { mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";

// A small red world: one commander, 90 red or colourless cards (60 get imported), basics and Wastes.
const card = (over: Record<string, unknown> & { oid: string; name: string }) => ({
  layout: "normal",
  mc: "",
  mv: 0,
  type: "Artifact",
  text: "",
  ci: "",
  colors: "",
  kw: [],
  leg: { commander: "legal" },
  eur: 1,
  img: "",
  set: "tst",
  ...over,
});

const TYPES = ["Creature — Goblin", "Instant", "Sorcery", "Artifact", "Enchantment", "Creature — Elf"];
const cmdr = card({
  oid: "cmd-krenko",
  name: "Krenko Test, Goblin Boss",
  mc: "{2}{R}{R}",
  mv: 4,
  type: "Legendary Creature — Goblin Warrior",
  ci: "R",
  colors: "R",
  rank: 3,
  img: "https://cards.scryfall.io/normal/front/test/cmd.jpg",
});
const reds = Array.from({ length: 90 }, (_, i) =>
  card({
    oid: `red-${i}`,
    name: `Red Card ${String(i).padStart(2, "0")}`,
    mc: i % 4 === 0 ? `{${(i % 5) + 1}}` : `{${(i % 4) + 1}}{R}`,
    mv: (i % 6) + 1,
    type: TYPES[i % TYPES.length],
    ci: i % 4 === 0 ? "" : "R",
    colors: i % 4 === 0 ? "" : "R",
    eur: 0.4 + (i % 5) * 0.8,
    rank: 100 + i,
    img: `https://cards.scryfall.io/normal/front/test/${i}.jpg`,
  }),
);
const basics = [
  card({ oid: "basic-R", name: "Mountain", type: "Basic Land — Mountain", ci: "R", eur: 0.05, set: "tst" }),
  card({ oid: "basic-C", name: "Wastes", type: "Basic Land", eur: 0.1 }),
];
// T-149: a power card (a Game Changer) the commander's page does not list.
const vault = card({
  oid: "power-vault",
  name: "Mana Vault",
  mc: "{1}",
  mv: 1,
  eur: 61.85,
  gc: true,
  rank: 150,
});
// T-154: a dear card only the commander's expensive decks play (edhrec-expensive.json.gz, served on request).
// T-157: from 500 EUR the view counts at its 500 EUR weight (about 0.54), so the card is in 95 % of those decks.
const wheel = card({
  oid: "dear-wheel",
  name: "Wheel Test",
  mc: "{2}{R}",
  mv: 3,
  type: "Sorcery",
  ci: "R",
  colors: "R",
  eur: 267.87,
  rank: 160,
});
const world = [cmdr, ...reds, ...basics, vault, wheel];
const expensiveView = {
  schemaVersion: 1,
  builtAt: "2026-01-01T00:00:00.000Z",
  commanders: { [cmdr.oid]: { deckCount: 4000, cards: [[wheel.oid, 95, 0.3]] } },
};

const roles = {
  ramp: reds.slice(0, 14).map((c) => c.oid),
  draw: reds.slice(14, 26).map((c) => c.oid),
  removal: reds.slice(26, 38).map((c) => c.oid),
  boardwipe: reds.slice(38, 42).map((c) => c.oid),
  tutor: reds.slice(42, 45).map((c) => c.oid),
  "protects-creature": reds.slice(45, 50).map((c) => c.oid),
};
const edhrec = {
  commanders: {
    [cmdr.oid]: {
      n: 3,
      deckCount: 5000,
      themes: ["Goblins"],
      cards: reds.map((c, i) => [c.oid, Math.max(2, 85 - i), i < 12 ? 0.4 : 0.05]),
    },
  },
};

const SVG = (url: string) => {
  const h = [...url].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 360, 7);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="488" height="680" fill="hsl(${h} 45% 38%)"/><rect x="24" y="24" width="440" height="632" rx="18" fill="none" stroke="#e6c068" stroke-width="6"/></svg>`;
};

interface Opts {
  edhrec?: boolean;
  /** Serve edhrec-expensive.json.gz (T-154); a 404 otherwise. */
  expensive?: boolean;
}

async function serve(page: Page, o: Opts = {}) {
  await page.route(
    /\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz|edhrec\.json\.gz|edhrec-expensive\.json\.gz|roles\.json|combos\.json\.gz)$/,
    async (route) => {
      const name = route.request().url().split("/").pop() as string;
      if (name === "combos.json.gz") {
        await route.fulfill({ body: gzipSync("[]"), contentType: "application/octet-stream" });
      } else if (name === "edhrec-expensive.json.gz") {
        if (!o.expensive) await route.fulfill({ status: 404, body: "" });
        else
          await route.fulfill({
            body: gzipSync(JSON.stringify(expensiveView)),
            contentType: "application/octet-stream",
          });
      } else if (name === "meta.json") {
        await route.fulfill({
          json: {
            schemaVersion: 1,
            builtAt: "2026-01-01T00:00:00.000Z",
            counts: { cards: world.length, prints: 0 },
          },
        });
      } else if (name === "cards.json.gz") {
        await route.fulfill({
          body: gzipSync(JSON.stringify(world)),
          contentType: "application/octet-stream",
        });
      } else if (name === "prints.json.gz") {
        await route.fulfill({ body: gzipSync("[]"), contentType: "application/octet-stream" });
      } else if (name === "edhrec.json.gz") {
        if (o.edhrec === false) await route.fulfill({ status: 404, body: "" });
        else
          await route.fulfill({
            body: gzipSync(JSON.stringify(edhrec)),
            contentType: "application/octet-stream",
          });
      } else {
        await route.fulfill({ json: roles });
      }
    },
  );
  await page.route(/cards\.scryfall\.io|api\.scryfall\.com/, (route) =>
    route.fulfill({ body: SVG(route.request().url()), contentType: "image/svg+xml" }),
  );
}

// Own the weaker half: the strong cards (low index) are the ones worth buying.
const ownedList = reds
  .slice(30, 90)
  .map((c) => `1 ${c.name}`)
  .concat(["1 Krenko Test, Goblin Boss"])
  .join("\n");

async function importOwned(page: Page) {
  await page.goto(`${BASE}/collection/import/`);
  await page.getByLabel("Paste a list or CSV").fill(ownedList);
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("import-message")).toContainText("Added");
}

async function saveDeck(page: Page) {
  await page.goto(`${BASE}/decks/build/`);
  await page.getByLabel("Search commanders").fill("Krenko");
  await page.getByRole("button", { name: "Build with Krenko Test, Goblin Boss" }).click();
  await page.getByLabel("Budget for buys (EUR)").fill("0");
  await page.getByRole("button", { name: "Build deck" }).click();
  await expect(page.getByTestId("deck-view")).toBeVisible();
  await page.getByLabel("Deck name").fill("Goblin pile");
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByTestId("save-state")).toContainText("Saved on this device");
}

async function ready(page: Page, o: Opts = {}) {
  await serve(page, o);
  await importOwned(page);
  await saveDeck(page);
  await page.goto(`${BASE}/decks/upgrade/`);
  await expect(page.getByTestId("spend")).toBeVisible();
}

const spentOf = async (page: Page): Promise<number> =>
  Number(((await page.getByTestId("total").textContent()) ?? "").replace(/[^0-9.]/g, ""));

test("empty: no saved decks points to the builder", async ({ page }) => {
  await serve(page);
  await page.goto(`${BASE}/decks/upgrade/`);
  await expect(page.getByRole("heading", { level: 1, name: "Upgrade a deck" })).toBeVisible();
  await expect(page.getByTestId("upgrade-empty")).toContainText("No saved decks yet");
  await page.getByRole("link", { name: "Open the deck builder" }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/decks/build/$`));
});

test("the decks page links to the upgrader", async ({ page }) => {
  await serve(page);
  await page.goto(`${BASE}/decks/`);
  await page.getByRole("link", { name: "Upgrade a saved deck" }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/decks/upgrade/$`));
});

test("budget: buys stay under the budget; rows have images, prices and the caveat", async ({ page }) => {
  await ready(page);
  await page.getByLabel("Budget in euros").fill("4");
  await expect(page.getByTestId("buy-row").first()).toBeVisible();
  const spent = await spentOf(page);
  expect(spent).toBeGreaterThan(0);
  expect(spent).toBeLessThanOrEqual(4);
  const row = page.getByTestId("buy-row").first();
  await expect(row.locator("img")).toBeVisible();
  await expect(row.getByTestId("price")).toContainText("€");
  await expect(page.getByTestId("wants-caveat")).toContainText("Cardmarket Wants format is unverified");
  await page.getByLabel("Budget in euros").fill("40");
  await expect.poll(() => spentOf(page)).toBeGreaterThanOrEqual(spent);
  await page.getByLabel("Budget in euros").fill("0");
  await expect(page.getByTestId("buys-empty")).toHaveText("Set a budget to see cards to buy.");
});

test("a big budget: 5000 is taken, more cards than the old 15, and the page says why it stops", async ({
  page,
}) => {
  await ready(page);
  await page.getByLabel("Budget in euros").fill("4");
  await expect(page.getByTestId("stop-reason")).toContainText("€");
  const small = await spentOf(page);
  await page.getByLabel("Budget in euros").fill("5000");
  await expect(page.getByTestId("total")).not.toHaveText(/€4\.00|€[0-3]\./);
  await expect(page.getByLabel("Budget in euros")).toHaveValue("5000");
  // T-154: unspent money is fine when nothing is clearly better; the page says how much, as the total counts it.
  const left = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(
    5000 - (await spentOf(page)),
  );
  await expect(page.getByTestId("stop-reason")).toHaveText(
    `Nothing else is clearly better than a card in the deck, at any price, so ${left} stays unspent.`,
  );
  expect(await spentOf(page)).toBeGreaterThan(small);
  expect(await page.getByTestId("buy-row").count()).toBeGreaterThan(15);
  // Two spare Mountains (39 lands for a 37 land target) made room for spells.
  await expect(page.getByText("Takes the slot of a spare Mountain").first()).toBeVisible();
  // T-149: a power card off the commander's page is bought, and the bracket shows the jump.
  await expect(page.getByTestId("buy-row").filter({ hasText: "Mana Vault" })).toContainText("€61.85");
  await expect(page.getByTestId("bracket")).toContainText("Bracket 2 (Battlecruiser)");
  // T-170: Mana Vault is a Permanent Fast Mana Game Changer, which starts at bracket 4 (2026-12-14 update).
  await expect(page.getByTestId("bracket")).toContainText("4 (High-Power), 1 Game Changer");
  await expect(page.getByTestId("buy-row").filter({ hasText: "Mana Vault" })).toContainText("Fast mana");
  // T-154: no card is left out for its price alone.
  await expect(page.getByTestId("price-note")).toHaveCount(0);
  await page.getByLabel("Budget in euros").fill("4");
  await expect(page.getByTestId("bracket")).toContainText("the same after these swaps");
});

test("T-154: a big budget buys what the expensive decks play, and says so; a small one does not", async ({
  page,
}) => {
  await ready(page, { expensive: true });
  await page.getByLabel("Budget in euros").fill("5000");
  const row = page.getByTestId("buy-row").filter({ hasText: "Wheel Test" });
  await expect(row).toContainText("In 95% of expensive decks");
  await expect(row).toContainText("€267.87");
  await page.getByLabel("Budget in euros").fill("90");
  await expect(page.getByTestId("buy-row").first()).toBeVisible();
  await expect(page.getByTestId("buy-row").filter({ hasText: "Wheel Test" })).toHaveCount(0);
});

test("the per-card limit applies once typing stops", async ({ page }) => {
  await ready(page);
  await page.getByLabel("Budget in euros").fill("20");
  await expect(page.getByTestId("buy-row").first()).toBeVisible();
  await page.getByLabel("Most for one card (EUR, optional)").pressSequentially("1", { delay: 30 });
  await expect
    .poll(async () =>
      (await page.getByTestId("buy-row").getByTestId("price").allTextContents()).every(
        (t) => Number(t.replace(/[^0-9.]/g, "")) <= 1,
      ),
    )
    .toBe(true);
  await expect(page.getByTestId("buy-row").first()).toBeVisible();
});

test("the budget slider steps from 0 to 5000", async ({ page }) => {
  await ready(page);
  const slider = page.getByLabel("Budget (EUR)");
  await slider.focus();
  await page.keyboard.press("End");
  await expect(page.getByLabel("Budget in euros")).toHaveValue("5000");
  await expect(slider).toHaveAttribute("aria-valuetext", "€5,000.00");
  await page.keyboard.press("Home");
  await expect(page.getByLabel("Budget in euros")).toHaveValue("0");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByLabel("Budget in euros")).toHaveValue("1");
});

test("wants: copy and downloads", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await ready(page);
  await page.getByLabel("Budget in euros").fill("20");
  const text = page.getByTestId("wants-text");
  await expect(text).toHaveValue(/^1 Red Card \d\d\n/);
  await page.getByRole("button", { name: "Copy Wants" }).click();
  await expect(page.getByText("Copied to the clipboard.")).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip.replace(/\r/g, "")).toBe(await text.inputValue());
  const [txt] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download .txt" }).click(),
  ]);
  expect(txt.suggestedFilename()).toBe("goblin-pile-wants.txt");
  const [csv] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(csv.suggestedFilename()).toBe("goblin-pile-buys.csv");
});

test("the budget is remembered after a reload", async ({ page }) => {
  await ready(page);
  await page.getByLabel("Budget in euros").fill("12");
  await page.reload();
  await expect(page.getByLabel("Budget in euros")).toHaveValue("12");
});

test("error: a failed data load says so", async ({ page }) => {
  await serve(page);
  await page.route(/\/data\/cards\.json\.gz$/, (r) => r.fulfill({ status: 500, body: "" }));
  await page.goto(`${BASE}/decks/upgrade/`);
  await expect(page.getByTestId("data-error")).toBeVisible();
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: upgrader has no serious or critical issues (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await ready(page);
    await page.getByLabel("Budget in euros").fill("20");
    await expect(page.getByTestId("buy-row").first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 1440] as const) {
    test(`screenshot: upgrader 5000 EUR ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await ready(page, { expensive: true });
      await page.getByLabel("Budget in euros").fill("5000");
      await expect(page.getByTestId("buy-row").filter({ hasText: "Wheel Test" })).toBeVisible();
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 700) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 40));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/upgrade-5000-${w}-${theme}.png`, fullPage: true });
      await page.screenshot({ path: `${SHOTS}/upgrade-5000-${w}-${theme}-top.png`, fullPage: false });
    });
  }

  for (const w of [390, 768, 1440] as const) {
    test(`screenshot: upgrader ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await ready(page);
      // A budget that buys the power card, so the bracket line shows a jump (T-149).
      await page.getByLabel("Budget in euros").fill("200");
      await expect(page.getByTestId("buy-row").first()).toBeVisible();
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 700) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 40));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/upgrade-${w}-${theme}.png`, fullPage: true });
      await page.screenshot({ path: `${SHOTS}/upgrade-${w}-${theme}-top.png`, fullPage: false });
    });
  }
}
