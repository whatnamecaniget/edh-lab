import { mkdirSync, readFileSync } from "node:fs";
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
  card("Demonic Tutor", {
    mc: "{1}{B}",
    mv: 2,
    type: "Sorcery",
    ci: "B",
    colors: "B",
    text: "Search your library for a card, put that card into your hand, then shuffle.",
  }),
  card("Counterspell", { mc: "{U}{U}", mv: 2, type: "Instant", ci: "U", colors: "U" }),
  card("Llanowar Elves", { mc: "{G}", mv: 1, type: "Creature — Elf Druid", ci: "G", colors: "G" }),
  card("Forest", { type: "Basic Land — Forest", ci: "G" }),
];

const body = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));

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
        body: body(name === "cards.json.gz" ? cards : []),
        contentType: "application/octet-stream",
      });
    }
  });
  await page.route("https://cards.scryfall.io/**", (r) => r.abort());
});

const head = "Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n1 Sol Ring\n1 Rhystic Study\n1 Counterspell";
const legal = `${head}\n1 Llanowar Elves\n95 Forest`;
const short = `${head.replace("1 Rhystic Study\n", "1 Demonic Tutor\n")}\n10 Forest`;

const add = async (page: Page, name: string, text: string) => {
  await page.getByLabel("Deck name (optional)").fill(name);
  await page.getByLabel("Paste a decklist").fill(text);
  await page.getByRole("button", { name: "Add to pod" }).click();
};

test("empty pod shows the empty state", async ({ page }) => {
  await page.goto(`${BASE}/pod/`);
  await expect(page.getByTestId("pod-empty")).toContainText("No pod yet");
});

test("a pasted legal deck validates and gets a bracket estimate", async ({ page }) => {
  await page.goto(`${BASE}/pod/`);
  await add(page, "Sam's Atraxa", legal);
  const deck = page.getByTestId("pod-deck").first();
  await expect(deck).toContainText("Sam's Atraxa");
  await expect(deck.getByTestId("deck-status")).toContainText("Legal");
  await expect(deck.getByTestId("deck-bracket")).toContainText("Bracket 3");
  await expect(deck.getByTestId("deck-gc")).toContainText("1");
  await expect(deck.getByTestId("deck-combos")).toContainText("n/a");
  await expect(deck.getByTestId("deck-reasons")).toContainText("1 game changer");
});

test("an illegal deck lists its problems and tutors are counted", async ({ page }) => {
  await page.goto(`${BASE}/pod/`);
  await add(page, "Short list", short);
  const deck = page.getByTestId("pod-deck").first();
  await expect(deck.getByTestId("deck-status")).toContainText("Not legal");
  await expect(deck.getByTestId("deck-tutors")).toContainText("1");
  await deck.getByText(/problems? to fix/).click();
  await expect(deck.getByTestId("deck-errors")).toContainText("CR 903.5a");
});

test("a list without a commander asks for a pick", async ({ page }) => {
  await page.goto(`${BASE}/pod/`);
  await add(page, "No header", "1 Atraxa, Praetors' Voice\n1 Sol Ring\n98 Forest");
  const deck = page.getByTestId("pod-deck").first();
  await expect(deck.getByTestId("deck-status")).toContainText("Needs a commander");
  await deck.getByLabel("Commander for No header").selectOption({ label: "Atraxa, Praetors’ Voice" });
  await expect(deck.getByTestId("deck-status")).toContainText("Legal");
});

test("the pod is kept after a reload and can be removed", async ({ page }) => {
  await page.goto(`${BASE}/pod/`);
  await add(page, "Keeper", legal);
  await expect(page.getByTestId("pod-count")).toContainText("1 deck");
  await page.reload();
  await expect(page.getByTestId("pod-deck")).toHaveCount(1);
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByTestId("pod-empty")).toBeVisible();
});

test("the share link restores the pod in a fresh browser context", async ({ page, browser }) => {
  await page.goto(`${BASE}/pod/`);
  await add(page, "Shared one", legal);
  await expect(page.getByTestId("pod-deck")).toHaveCount(1);
  await expect.poll(() => page.url()).toContain("#p=");
  const url = page.url();
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.route(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/, async (route) => {
    const name = route.request().url().split("/").pop() as string;
    if (name === "meta.json")
      await route.fulfill({
        json: {
          schemaVersion: 1,
          builtAt: "2026-01-01T00:00:00.000Z",
          counts: { cards: cards.length, prints: 0 },
        },
      });
    else
      await route.fulfill({
        body: body(name === "cards.json.gz" ? cards : []),
        contentType: "application/octet-stream",
      });
  });
  await other.goto(url);
  await expect(other.getByTestId("pod-deck").first()).toContainText("Shared one");
  await ctx.close();
});

test("a damaged share link is ignored", async ({ page }) => {
  await page.goto(`${BASE}/pod/#p=nonsense`);
  await expect(page.getByTestId("pod-empty")).toBeVisible();
});

/** Fill the form and wait until "Add to pod" can be clicked (hydrated, card data loaded). */
const readyToAdd = async (page: Page) => {
  await page.goto(`${BASE}/pod/`);
  await page.getByLabel("Paste a decklist").fill(legal);
  await expect(page.getByRole("button", { name: "Add to pod" })).toBeEnabled();
};

test("a double click on Add to pod adds the deck once", async ({ page }) => {
  await readyToAdd(page);
  // Two clicks in one task: the second lands while the first add is still saving.
  await page.getByRole("button", { name: "Add to pod" }).evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
  });
  await expect(page.getByTestId("pod-count")).toContainText("1 deck");
  await page.reload();
  await expect(page.getByTestId("pod-deck")).toHaveCount(1);
});

test("what is typed while a deck is being added is kept", async ({ page }) => {
  await readyToAdd(page);
  // Click and type in one task, so the typing is sure to happen before the add has finished.
  await page.getByRole("button", { name: "Add to pod" }).evaluate((b: HTMLButtonElement) => {
    b.click();
    for (const [selector, value] of [
      ['input[placeholder="Sam\'s Atraxa"]', "Next deck"],
      ["textarea", "1 Sol Ring"],
    ] as const) {
      const el = document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await expect(page.getByTestId("pod-deck")).toHaveCount(1);
  await expect.poll(() => page.url()).toContain("#p=");
  await expect(page.getByLabel("Deck name (optional)")).toHaveValue("Next deck");
  await expect(page.getByLabel("Paste a decklist")).toHaveValue("1 Sol Ring");
});

test("export writes the gauntlet JSON", async ({ page }) => {
  await page.goto(`${BASE}/pod/`);
  await add(page, "Export me", legal);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export for gauntlet" }).click(),
  ]);
  const path = await download.path();
  const json = JSON.parse(readFileSync(path, "utf8"));
  expect(json.kind).toBe("gauntlet");
  expect(json.decks).toHaveLength(1);
  expect(json.decks[0].commanders[0].oid).toBe("oid-Atraxa, Praetors’ Voice");
  expect(json.decks[0].legal).toBe(true);
});

test("an Archidekt link fills the list from a mocked response", async ({ page }) => {
  await page.route("https://archidekt.com/api/decks/42/", (r) =>
    r.fulfill({
      json: {
        name: "Mocked deck",
        cards: [
          {
            quantity: 1,
            categories: ["Commander"],
            card: { oracleCard: { name: "Atraxa, Praetors’ Voice" } },
          },
          { quantity: 1, categories: [], card: { oracleCard: { name: "Sol Ring" } } },
          { quantity: 98, categories: [], card: { oracleCard: { name: "Forest" } } },
        ],
      },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.goto(`${BASE}/pod/`);
  await page.getByLabel("Archidekt link (optional)").fill("https://archidekt.com/decks/42/mocked");
  await page.getByRole("button", { name: "Fetch deck" }).click();
  await expect(page.getByLabel("Paste a decklist")).toHaveValue(/98 Forest/);
  await page.getByRole("button", { name: "Add to pod" }).click();
  const deck = page.getByTestId("pod-deck").first();
  await expect(deck).toContainText("Mocked deck");
  await expect(deck.getByTestId("deck-status")).toContainText("Legal");
});

test("a blocked Archidekt fetch explains how to paste instead", async ({ page }) => {
  await page.route("https://archidekt.com/api/decks/7/", (r) => r.abort());
  await page.goto(`${BASE}/pod/`);
  await page.getByLabel("Archidekt link (optional)").fill("https://archidekt.com/decks/7");
  await page.getByRole("button", { name: "Fetch deck" }).click();
  await expect(page.getByText(/paste it below instead/)).toBeVisible();
  await expect(page.getByLabel("Paste a decklist")).toHaveValue("");
});

test("a link that is not Archidekt is rejected", async ({ page }) => {
  await page.goto(`${BASE}/pod/`);
  await page.getByLabel("Archidekt link (optional)").fill("https://example.com/decks/7");
  await page.getByRole("button", { name: "Fetch deck" }).click();
  await expect(page.getByText(/not an Archidekt deck link/)).toBeVisible();
});

const fill = async (page: Page) => {
  await add(page, "Sam's Atraxa", legal);
  await add(page, "Short list", short);
  await add(page, "No header", "1 Atraxa, Praetors' Voice\n1 Sol Ring\n98 Forest");
  await expect(page.getByTestId("pod-deck")).toHaveCount(3);
};

for (const theme of ["dark", "light"] as const) {
  test(`axe: pod has no serious or critical issues (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await page.goto(`${BASE}/pod/`);
    await fill(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    for (const state of ["empty", "filled"] as const) {
      test(`screenshot: pod ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        await page.goto(`${BASE}/pod/`);
        if (state === "filled") await fill(page);
        else await expect(page.getByTestId("pod-empty")).toBeVisible();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${SHOTS}/pod-${state}-${w}-${theme}.png`, fullPage: true });
      });
    }
  }
}
