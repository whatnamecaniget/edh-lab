import { mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";

/** A card-shaped placeholder (frame, art, title bar, text box), tinted per card so tiles are told apart. */
function cardSvg(url: string): string {
  const key =
    url
      .split("/")
      .pop()
      ?.replace(/\.\w+(\?.*)?$/, "") ?? "card";
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const name = ALL.find((c) => c.oid === key)?.name ?? key;
  const label = name.replace(/[<>&"]/g, "").slice(0, 30);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680" viewBox="0 0 488 680">
<rect width="488" height="680" rx="26" fill="#111"/>
<rect x="14" y="14" width="460" height="652" rx="18" fill="hsl(${h} 25% 30%)"/>
<rect x="30" y="30" width="428" height="46" rx="10" fill="hsl(${h} 30% 78%)"/>
<text x="44" y="62" font-family="sans-serif" font-size="23" fill="#222">${label}</text>
<rect x="30" y="88" width="428" height="300" fill="hsl(${h} 55% 45%)"/>
<circle cx="244" cy="238" r="90" fill="hsl(${(h + 40) % 360} 60% 62%)"/>
<rect x="30" y="400" width="428" height="36" rx="8" fill="hsl(${h} 30% 78%)"/>
<rect x="30" y="448" width="428" height="190" rx="8" fill="hsl(${h} 40% 88%)"/>
<rect x="48" y="470" width="390" height="10" fill="#8886"/><rect x="48" y="494" width="340" height="10" fill="#8886"/><rect x="48" y="518" width="372" height="10" fill="#8886"/>
</svg>`;
}

// ---- A small, fully fake world: no network, no real data -------------------------------------------------

interface Fake {
  oid: string;
  name: string;
  type: string;
  ci: string;
  eur: number;
  text?: string;
}

const pad = (i: number) => String(i).padStart(2, "0");
const spec = (oid: string, name: string, ci: string, eur: number, type = "Artifact"): Fake => ({
  oid,
  name,
  type,
  ci,
  eur,
});

const COMMANDERS = [
  spec("cmd-atraxa", "Atraxa, Praetors' Voice", "WUBG", 4.5, "Legendary Creature — Phyrexian Angel Horror"),
  spec("cmd-krenko", "Krenko, Mob Boss", "R", 3, "Legendary Creature — Goblin Warrior"),
  spec("cmd-kinnan", "Kinnan, Bonder Prodigy", "UG", 2.5, "Legendary Creature — Human Druid"),
  spec("cmd-muldrotha", "Muldrotha, the Gravetide", "UBG", 6, "Legendary Creature — Elemental Avatar"),
  spec("cmd-meren", "Meren of Clan Nel Toth", "BG", 1.5, "Legendary Creature — Human Shaman"),
  spec("cmd-talrand", "Talrand, Sky Summoner", "U", 1, "Legendary Creature — Merfolk Wizard"),
  spec("cmd-edgar", "Edgar Markov", "WBR", 12, "Legendary Creature — Vampire Knight"),
];
// A partner pair (CR 702.124): WB + GU. Only the pair page exists, so it ranks as one tile.
const PARTNERS = [
  {
    ...spec("cmd-thrasios", "Thrasios, Triton Hero", "GU", 2, "Legendary Creature — Merfolk Wizard"),
    text: "Partner",
  },
  { ...spec("cmd-tymna", "Tymna the Weaver", "WB", 3, "Legendary Creature — Human Cleric"), text: "Partner" },
];
const ART = Array.from({ length: 60 }, (_, i) =>
  spec(`art-${pad(i)}`, `Test Artifact ${pad(i)}`, "", 0.25 + (i % 10) * 0.75),
);
const mono = (letter: string, word: string, base: number) =>
  Array.from({ length: 20 }, (_, i) =>
    spec(`${letter}-${pad(i)}`, `${word} ${pad(i)}`, letter.toUpperCase(), base + (i % 5), "Creature — Test"),
  );
const GREEN = mono("g", "Verdant", 0.5);
const RED = mono("r", "Ember", 1);
const BLUE = mono("u", "Tide", 0.75);
const ALL = [...COMMANDERS, ...PARTNERS, ...ART, ...GREEN, ...RED, ...BLUE];

const cardRow = (c: Fake) => ({
  oid: c.oid,
  name: c.name,
  layout: "normal",
  mc: "{2}",
  mv: 2,
  type: c.type,
  text: c.text ?? "",
  ci: c.ci,
  colors: c.ci,
  kw: [],
  leg: { commander: "legal" },
  eur: c.eur,
  img: `https://cards.scryfall.io/normal/front/test/${c.oid}.jpg`,
  set: "tst",
});
const printRow = (c: Fake, i: number) => ({
  id: `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
  oid: c.oid,
  set: "tst",
  cn: String(i),
  lang: "en",
  eur: c.eur,
  eurFoil: null,
});

const within = (ci: string, c: Fake) => [...c.ci].every((l) => ci.includes(l));
const edhrec = {
  schemaVersion: 1,
  builtAt: "2026-12-01T00:00:00.000Z",
  commanders: Object.fromEntries(
    COMMANDERS.map((cmd, n) => [
      cmd.oid,
      {
        n: n + 1,
        deckCount: 30000 - n * 3500,
        themes: ["Counters", "Tokens", "Value"].slice(0, 1 + (n % 3)),
        cards: [
          ...ART.slice(0, 30),
          ...[...GREEN, ...RED, ...BLUE].filter((c) => c.ci !== "" && within(cmd.ci, c)),
        ]
          .map((c, i): [string, number, number] => [
            c.oid,
            Math.max(8, 85 - i * 1.6),
            i % 4 === 1 ? 0.3 : 0.05,
          ])
          .sort((a, b) => b[1] - a[1]),
      },
    ]),
  ),
};
const [pairA, pairB] = PARTNERS as [Fake, Fake];
(edhrec.commanders as Record<string, unknown>)[`${pairA.oid}+${pairB.oid}`] = {
  n: 12,
  deckCount: 4200,
  themes: ["Value", "Tokens"],
  cards: [...ART.slice(0, 30), ...[...GREEN, ...BLUE].filter((c) => c.ci !== "")].map(
    (c, i): [string, number, number] => [c.oid, Math.max(8, 70 - i * 1.4), 0.05],
  ),
};
const combos = [
  {
    id: "combo-mana",
    cards: [
      { name: "Test Artifact 01", oracleId: "art-01" },
      { name: "Test Artifact 05", oracleId: "art-05" },
    ],
    produces: ["Infinite colourless mana"],
    identity: "",
    popularity: 900,
  },
  {
    id: "combo-krenko",
    cards: [
      { name: "Krenko, Mob Boss", oracleId: "cmd-krenko", commander: true },
      { name: "Ember 01", oracleId: "r-01" },
    ],
    produces: ["Infinite goblin tokens"],
    identity: "R",
    popularity: 500,
  },
];
const roles = { ramp: ART.slice(0, 12).map((c) => c.oid), draw: GREEN.slice(0, 6).map((c) => c.oid) };

const gz = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));

type Feed = "ok" | "missing" | "fail";

async function serve(page: Page, edhrecMode: Feed | (() => Feed) = "ok") {
  await page.route(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/, async (route) => {
    const name = route.request().url().split("/").pop() as string;
    if (name === "meta.json") {
      await route.fulfill({
        json: {
          schemaVersion: 1,
          builtAt: "2026-01-01T00:00:00.000Z",
          counts: { cards: ALL.length, prints: ALL.length },
        },
      });
    } else {
      const rows = name.startsWith("cards") ? ALL.map(cardRow) : ALL.map(printRow);
      await route.fulfill({ body: gz(rows), contentType: "application/octet-stream" });
    }
  });
  await page.route(/\/data\/edhrec\.json\.gz$/, async (route) => {
    const mode = typeof edhrecMode === "function" ? edhrecMode() : edhrecMode;
    if (mode === "missing") await route.fulfill({ status: 404, body: "" });
    else if (mode === "fail") await route.fulfill({ status: 500, body: "" });
    else await route.fulfill({ body: gz(edhrec), contentType: "application/octet-stream" });
  });
  await page.route(/\/data\/combos\.json\.gz$/, (route) =>
    route.fulfill({ body: gz(combos), contentType: "application/octet-stream" }),
  );
  await page.route(/\/data\/roles\.json$/, (route) => route.fulfill({ json: roles }));
  await page.route(/cards\.scryfall\.io|api\.scryfall\.com/, (route) =>
    route.fulfill({ body: cardSvg(route.request().url()), contentType: "image/svg+xml" }),
  );
}

const OWNED = [
  "Atraxa, Praetors' Voice",
  "Krenko, Mob Boss",
  ...ART.slice(0, 50).map((c) => c.name),
  ...GREEN.slice(0, 15).map((c) => c.name),
  ...RED.slice(0, 5).map((c) => c.name),
  ...BLUE.slice(0, 5).map((c) => c.name),
]
  .map((n) => `1 ${n}`)
  .join("\n");

async function seed(page: Page) {
  await page.goto(`${BASE}/collection/import/`);
  await page.getByLabel("Paste a list or CSV").fill(OWNED);
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("import-message")).toContainText("Added");
}

const tiles = (page: Page) => page.getByTestId("commander-tile");

// ---- Behaviour ---------------------------------------------------------------------------------------------

test("with no collection it asks for an import", async ({ page }) => {
  await serve(page);
  await page.goto(`${BASE}/commanders/`);
  await expect(page.getByRole("heading", { name: "Nothing to rank yet" })).toBeVisible();
  await page.getByRole("link", { name: "Import cards" }).click();
  await expect(page).toHaveURL(/\/collection\/import\/$/);
});

test("without EDHREC data it explains instead of showing an empty grid", async ({ page }) => {
  await serve(page, "missing");
  await seed(page);
  await page.goto(`${BASE}/commanders/`);
  await expect(
    page.getByTestId("no-edhrec").getByRole("heading", { name: "No EDHREC data yet" }),
  ).toBeVisible();
  await expect(tiles(page)).toHaveCount(0);
});

test("a failed EDHREC download shows an error and Try again recovers", async ({ page }) => {
  let calls = 0;
  await serve(page, () => (++calls === 1 ? "fail" : "ok"));
  await seed(page);
  await page.goto(`${BASE}/commanders/`);
  await expect(page.getByTestId("rank-error")).toContainText("Commanders did not load");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(tiles(page)).toHaveCount(8);
});

test("ranks commanders best first and the filters narrow the grid", async ({ page }) => {
  await serve(page);
  await seed(page);
  await page.goto(`${BASE}/commanders/`);
  await expect(tiles(page)).toHaveCount(8);
  await expect(page.getByTestId("count")).toContainText("8 commanders ranked");

  const ranks = await tiles(page).evaluateAll((els) =>
    els.map((e) => Number(e.querySelector(".rank")?.textContent)),
  );
  expect(ranks).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

  // Colour identity: commanders that fit inside blue + green.
  await page.getByRole("button", { name: "Blue", exact: true }).click();
  await page.getByRole("button", { name: "Green", exact: true }).click();
  await expect(tiles(page)).toHaveCount(2);
  await expect(tiles(page).filter({ hasText: "Kinnan" })).toHaveCount(1);
  await expect(tiles(page).filter({ hasText: "Talrand" })).toHaveCount(1);
  await expect(page.getByTestId("count")).toContainText("Showing 2 of 8");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(tiles(page)).toHaveCount(8);

  // Owned commander, then budget, then search.
  await page.getByRole("button", { name: "Commander owned" }).click();
  await expect(tiles(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByLabel("Budget to finish").selectOption("25");
  const costs = await tiles(page).evaluateAll((els) =>
    els.map((e) =>
      Number((e.querySelector(".cost")?.textContent ?? "").replace(/[^\d.,]/g, "").replace(",", ".")),
    ),
  );
  expect(costs.length).toBeGreaterThan(0);
  for (const c of costs) expect(c).toBeLessThanOrEqual(25);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await page.getByLabel("Search commanders").fill("zzz");
  await expect(page.getByTestId("no-matches")).toBeVisible();
  await page.getByLabel("Search commanders").fill("krenko");
  await expect(tiles(page)).toHaveCount(1);
});

test("the breakdown shows owned staples, combos, missing cost and a working deck builder link", async ({
  page,
}) => {
  await serve(page);
  await seed(page);
  await page.goto(`${BASE}/commanders/`);
  await tiles(page).filter({ hasText: "Krenko" }).click();
  const dialog = page.getByRole("dialog", { name: "Krenko, Mob Boss" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Owned staples" })).toBeVisible();
  await expect(dialog.getByTestId("owned-list").getByRole("listitem").first()).toBeVisible();
  await expect(dialog.getByTestId("combo-list")).toContainText("Krenko, Mob Boss + Ember 01");
  await expect(dialog.getByTestId("missing-list").getByRole("listitem").first()).toContainText("€");
  await expect(dialog.getByTestId("buy-total")).toContainText("€");
  const build = dialog.getByRole("link", { name: "Build this deck" });
  await expect(build).toHaveAttribute("href", `${BASE}/decks/build/?commander=cmd-krenko`);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await tiles(page).filter({ hasText: "Krenko" }).click();
  await page
    .getByRole("dialog", { name: "Krenko, Mob Boss" })
    .getByRole("link", { name: "Build this deck" })
    .click();
  await expect(page).toHaveURL(/\/decks\/build\/\?commander=cmd-krenko/);
  await expect(page.getByText("Krenko, Mob Boss").first()).toBeVisible();
});

test("a partner pair is one tile with both cards, opens a breakdown and builds with both commanders", async ({
  page,
}) => {
  await serve(page);
  await seed(page);
  await page.goto(`${BASE}/commanders/`);
  const pair = tiles(page).filter({ hasText: "Thrasios, Triton Hero + Tymna the Weaver" });
  await expect(pair).toHaveCount(1);
  await expect(pair.locator(".art img")).toHaveCount(2);
  await pair.click();
  const dialog = page.getByRole("dialog", { name: "Thrasios, Triton Hero + Tymna the Weaver" });
  await expect(dialog.getByTestId("breakdown-art").locator("img")).toHaveCount(2);
  const build = dialog.getByRole("link", { name: "Build this deck" });
  await expect(build).toHaveAttribute(
    "href",
    `${BASE}/decks/build/?commander=cmd-thrasios&partner=cmd-tymna`,
  );
  await build.click();
  await expect(page.getByTestId("deck-view")).toBeVisible();
  await expect(page.getByTestId("commander-row")).toContainText("Thrasios, Triton Hero");
  await expect(page.getByTestId("commander-row")).toContainText("Tymna the Weaver");
  // This fixture has no basic lands, so the deck is short; the legal 100-card build is covered in deck-build.spec.ts.
  await expect(page.getByTestId("validation")).toBeVisible();
});

test("Include partner pairs turns the pair tiles off and on", async ({ page }) => {
  await serve(page);
  await seed(page);
  await page.goto(`${BASE}/commanders/`);
  const toggle = page.getByRole("button", { name: "Include partner pairs" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(tiles(page)).toHaveCount(8);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(tiles(page)).toHaveCount(7);
  await expect(tiles(page).filter({ hasText: "Tymna" })).toHaveCount(0);
  await toggle.click();
  await expect(tiles(page)).toHaveCount(8);
});

test("a commander with a colour you own no cards in is not Playable, says so, and the playable filter hides it", async ({
  page,
}) => {
  await serve(page);
  await seed(page);
  await page.goto(`${BASE}/commanders/`);
  // Atraxa is WUBG; the fixture collection has green and no white or black cards.
  const atraxa = tiles(page).filter({ hasText: "Atraxa" });
  await expect(atraxa.getByTestId("colour-gap")).toHaveText("You own no white or black cards");
  await expect(atraxa.getByText("Playable", { exact: true })).toHaveCount(0);
  // Kinnan (UG) is covered in both colours.
  const kinnan = tiles(page).filter({ hasText: "Kinnan" });
  await expect(kinnan.getByTestId("colour-gap")).toHaveCount(0);
  await expect(kinnan.getByText("Playable", { exact: true })).toHaveCount(1);
  // The pair is covered over its combined identity GUWB (Atraxa, owned, has white and black).
  await expect(tiles(page).filter({ hasText: "Tymna" }).getByTestId("colour-gap")).toHaveCount(0);

  await page.getByRole("button", { name: "Playable now" }).click();
  await expect(tiles(page).filter({ hasText: "Atraxa" })).toHaveCount(0);
  await expect(tiles(page).filter({ hasText: "Kinnan" })).toHaveCount(1);
  await page.getByRole("button", { name: "Clear filters" }).click();

  await tiles(page).filter({ hasText: "Atraxa" }).click();
  const cov = page.getByTestId("coverage");
  await expect(cov.getByRole("heading", { name: "Colour coverage" })).toBeVisible();
  await expect(cov).toContainText("You own no white or black cards");
  await expect(cov.getByRole("listitem")).toHaveCount(4);
  await expect(cov.getByRole("listitem").filter({ hasText: "White" })).toContainText("0 cards owned");
  await expect(cov.locator("i.ms-w")).toHaveCount(1);
  await expect(page.getByTestId("breakdown")).toContainText("Missing a colour");
  await page.keyboard.press("Escape");

  // Krenko owns a few red cards: a hint, not a gap.
  await tiles(page).filter({ hasText: "Krenko" }).click();
  await expect(page.getByTestId("colour-hint")).toHaveText(/^Only \d+ red cards owned/);
  await expect(page.getByTestId("coverage")).toContainText("You own cards in every colour");
});

// ---- Accessibility and screenshots -------------------------------------------------------------------------

const themes = ["dark", "light"] as const;
const widths = [390, 768, 1440] as const;

for (const theme of themes) {
  test(`axe: commanders page and breakdown have no serious or critical issues (${theme})`, async ({
    page,
  }) => {
    await serve(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await seed(page);
    await page.goto(`${BASE}/commanders/`);
    await expect(tiles(page)).toHaveCount(8);
    const scan = async () => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      return violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    };
    expect(await scan()).toEqual([]);
    await tiles(page).first().click();
    await expect(page.getByTestId("breakdown")).toBeVisible();
    expect(await scan()).toEqual([]);
  });

  test(`axe: partner pair tile and breakdown have no serious or critical issues (${theme})`, async ({
    page,
  }) => {
    await serve(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await seed(page);
    await page.goto(`${BASE}/commanders/`);
    await expect(tiles(page)).toHaveCount(8);
    await tiles(page).filter({ hasText: "Tymna" }).click();
    await expect(page.getByTestId("coverage").getByRole("listitem")).toHaveCount(4);
    await expect(page.getByTestId("breakdown-art").locator("img")).toHaveCount(2);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  test(`axe: empty state has no serious or critical issues (${theme})`, async ({ page }) => {
    await serve(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await page.goto(`${BASE}/commanders/`);
    await expect(page.getByRole("heading", { name: "Nothing to rank yet" })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => v.id)).toEqual([]);
  });

  test(`axe: uncovered-colour tile and breakdown have no serious or critical issues (${theme})`, async ({
    page,
  }) => {
    await serve(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await seed(page);
    await page.goto(`${BASE}/commanders/`);
    await expect(tiles(page).filter({ hasText: "Atraxa" }).getByTestId("colour-gap")).toBeVisible();
    const scan = async () =>
      (await new AxeBuilder({ page }).analyze()).violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    expect(await scan()).toEqual([]);
    await tiles(page).filter({ hasText: "Atraxa" }).click();
    await expect(page.getByTestId("coverage")).toBeVisible();
    expect(await scan()).toEqual([]);
  });

  for (const w of widths) {
    test(`screenshot: colour coverage ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await serve(page);
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await seed(page);
      await page.goto(`${BASE}/commanders/`);
      await expect(tiles(page)).toHaveCount(8);
      await page.waitForTimeout(500);
      const atraxa = tiles(page).filter({ hasText: "Atraxa" });
      await atraxa.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/commanders-coverage-tile-${w}-${theme}.png` });
      await atraxa.click();
      await expect(page.getByTestId("coverage")).toBeVisible();
      await page.getByTestId("coverage").scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/commanders-coverage-detail-${w}-${theme}.png` });
    });
  }

  for (const w of widths) {
    test(`screenshot: commanders empty ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await serve(page);
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await page.goto(`${BASE}/commanders/`);
      await expect(page.getByRole("heading", { name: "Nothing to rank yet" })).toBeVisible();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/commanders-empty-${w}-${theme}.png`, fullPage: true });
    });

    test(`screenshot: partner pair detail ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await serve(page);
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await seed(page);
      await page.goto(`${BASE}/commanders/`);
      await expect(tiles(page)).toHaveCount(8);
      await page.waitForTimeout(500);
      await tiles(page).filter({ hasText: "Tymna" }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/commanders-pair-tile-${w}-${theme}.png` });
      await tiles(page).filter({ hasText: "Tymna" }).click();
      await expect(page.getByTestId("breakdown")).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/commanders-pair-detail-${w}-${theme}.png` });
    });

    test(`screenshot: commanders filled and breakdown ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await serve(page);
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await seed(page);
      await page.goto(`${BASE}/commanders/`);
      await expect(tiles(page)).toHaveCount(8);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${SHOTS}/commanders-filled-${w}-${theme}.png`, fullPage: true });
      await tiles(page).first().click();
      await expect(page.getByTestId("breakdown")).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/commanders-detail-${w}-${theme}.png` });
      await page.getByRole("dialog").evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        for (const c of el.querySelectorAll("*"))
          if (c.scrollHeight > c.clientHeight + 20) c.scrollTop = c.scrollHeight;
      });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/commanders-detail-foot-${w}-${theme}.png` });
    });
  }
}
