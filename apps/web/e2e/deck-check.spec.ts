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

const cards = [
  card("Atraxa, Praetors’ Voice", {
    mc: "{G}{W}{U}{B}",
    mv: 4,
    type: "Legendary Creature — Phyrexian Angel Horror",
    ci: "WUBG",
    colors: "WUBG",
  }),
  card("Sol Ring", { mc: "{1}", mv: 1 }),
  card("Rhystic Study", { mc: "{2}{U}", mv: 3, type: "Enchantment", ci: "U", colors: "U", gc: true }),
  card("Counterspell", { mc: "{U}{U}", mv: 2, type: "Instant", ci: "U", colors: "U" }),
  card("Llanowar Elves", { mc: "{G}", mv: 1, type: "Creature — Elf Druid", ci: "G", colors: "G" }),
  card("Lightning Bolt", { mc: "{R}", mv: 1, type: "Instant", ci: "R", colors: "R" }),
  card("Forest", { type: "Basic Land — Forest", ci: "G" }),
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

const head =
  "Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring\n1 Rhystic Study\n1 Counterspell\n1 Llanowar Elves";
const legal = `${head}\n95 Forest`;
const offIdentity = `${head.replace("1 Counterspell\n", "1 Lightning Bolt\n")}\n95 Forest`;

const check = async (page: Page, text: string) => {
  await page.getByLabel("Paste a decklist").fill(text);
  await page.getByRole("button", { name: "Check deck" }).first().click();
};

test("a legal list shows the pass banner and stats", async ({ page }) => {
  await page.goto(`${BASE}/decks/`);
  await check(page, legal);
  await expect(page.getByTestId("verdict-pass")).toContainText("Legal Commander deck");
  await expect(page.getByTestId("stat-total")).toContainText("100");
  await expect(page.getByTestId("stat-lands")).toContainText("95");
  await expect(page.getByTestId("stat-gc")).toContainText("1");
  await expect(page.getByTestId("stat-identity")).toContainText("WUBG");
  await expect(page.getByTestId("errors")).toHaveCount(0);
});

test("an off-identity card shows a colour identity error naming it, with CR numbers", async ({ page }) => {
  await page.goto(`${BASE}/decks/`);
  await check(page, offIdentity);
  await expect(page.getByTestId("verdict-fail")).toContainText("Not a legal Commander deck");
  const errors = page.getByTestId("errors");
  await expect(errors).toContainText("Lightning Bolt");
  await expect(errors).toContainText("outside the commander's colour identity");
  await expect(errors).toContainText("CR 903.5c");
  await expect(errors).toContainText("CR 903.4");
});

test("unmatched names are listed and the rest is still checked", async ({ page }) => {
  await page.goto(`${BASE}/decks/`);
  await check(page, `${legal}\n2 Imaginary Card`);
  await expect(page.getByTestId("unmatched")).toContainText("Imaginary Card");
  await expect(page.getByTestId("unmatched")).toContainText("2");
  await expect(page.getByTestId("verdict-pass")).toBeVisible();
});

test("without a Commander header the picker asks, then checks", async ({ page }) => {
  await page.goto(`${BASE}/decks/`);
  await check(page, "1 Atraxa, Praetors' Voice\n1 Sol Ring\n98 Forest");
  const picker = page.getByTestId("commander-picker");
  await expect(picker).toBeVisible();
  await picker.getByLabel("Commander", { exact: true }).selectOption({ label: "Atraxa, Praetors’ Voice" });
  await picker.getByRole("button", { name: "Check deck" }).click();
  await expect(page.getByTestId("verdict-pass")).toBeVisible();
  await expect(page.getByTestId("stat-total")).toContainText("100");
});

test("the link restores the list and the report on load", async ({ page }) => {
  await page.goto(`${BASE}/decks/`);
  await check(page, offIdentity);
  await expect(page.getByTestId("verdict-fail")).toBeVisible();
  await expect.poll(() => page.url()).toContain("#d=");
  const url = page.url();
  expect(url.length).toBeLessThan(600);

  await page.goto("about:blank");
  await page.goto(url);
  await expect(page.getByTestId("verdict-fail")).toContainText("Not a legal Commander deck");
  await expect(page.getByLabel("Paste a decklist")).toHaveValue(offIdentity);
  await expect(page.getByTestId("errors")).toContainText("Lightning Bolt");
});

test("a damaged link is ignored", async ({ page }) => {
  await page.goto(`${BASE}/decks/#d=not-a-real-payload`);
  await expect(page.getByLabel("Paste a decklist")).toBeVisible();
  await expect(page.getByTestId("report")).toHaveCount(0);
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: failing report has no serious or critical issues (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await page.goto(`${BASE}/decks/`);
    await check(page, `${offIdentity}\n1 Imaginary Card`);
    await expect(page.getByTestId("verdict-fail")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    for (const state of ["empty", "pass", "fail"] as const) {
      test(`screenshot: decks ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        await page.goto(`${BASE}/decks/`);
        if (state !== "empty") {
          await check(page, state === "pass" ? legal : `${offIdentity}\n2 Imaginary Card`);
          await expect(page.getByTestId(state === "pass" ? "verdict-pass" : "verdict-fail")).toBeVisible();
        } else await expect(page.getByLabel("Paste a decklist")).toBeVisible();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/decks-${state}-${w}-${theme}.png`, fullPage: true });
      });
    }
  }
}
