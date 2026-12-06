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
].join("\n");

/** A policy file as scripts/tune/tune.mjs writes it (the parts the page reads). */
const policyFile = (improved: boolean) => ({
  schema: 1,
  deckKey: "test",
  improved,
  verdict: improved
    ? "Tuned policy published: on held-out games the objective improved."
    : "Default policy published: the gain is under 0.02 on held-out games.",
  policy: improved
    ? {
        mulliganMinLands: 4,
        mulliganMaxLands: 4,
        mulliganMinPlays: 0,
        mulliganMax: 2,
        mulliganBottomLandsAbove: 3,
        landTapped: 0,
        landColoursFirst: 1,
        rampFirst: 2,
        drawFirst: 0,
        cheapFirst: 0,
        holdOnceMana: 1,
        discardLandsAbove: 2,
      }
    : {},
  objective: { maxTurns: 10 },
  options: { maxTurns: 10, opponents: 1 },
  heldOut: {
    games: 10000,
    before: { objective: 6.1, keyTurn: { median: 5, mean: 5.4, byTurn: [] }, manaSpent: 31.2 },
    after: { objective: 5.6, keyTurn: { median: 4, mean: 4.9, byTurn: [] }, manaSpent: 30.1 },
    difference: { mean: -0.5, se: 0.02, lo: -0.54, hi: -0.46 },
    keyTurnDifference: { mean: -0.5, se: 0.02, lo: -0.54, hi: -0.46 },
    manaDifference: { mean: -1.1, se: 0.1, lo: -1.3, hi: -0.9 },
    tradeOff:
      "The commander or a combo is ready half a turn earlier, for about 1 mana less spent over the game.",
  },
});

async function setup(page: Page, policy: "none" | "tuned" | "default"): Promise<string[]> {
  const asked: string[] = [];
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
  await page.route(/\/data\/policy\/[^/]+\.json$/, async (route) => {
    asked.push(route.request().url());
    if (policy === "none") await route.fulfill({ status: 404, body: "no" });
    else await route.fulfill({ json: policyFile(policy === "tuned") });
  });
  return asked;
}

async function paste(page: Page, games = "5000"): Promise<void> {
  await page.getByLabel("Paste a decklist").fill(list);
  await page.getByLabel("Games", { exact: true }).fill(games);
}
const run = async (page: Page, games = "5000") => {
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByTestId("games-done")).toHaveText(Number(games).toLocaleString("en-US"), {
    timeout: 30_000,
  });
};
const keep7 = async (page: Page) => (await page.getByTestId("headlines").textContent()) ?? "";

test("a deck with a policy file shows the tuned panel, and the toggle changes the labelled results", async ({
  page,
}) => {
  const asked = await setup(page, "tuned");
  await page.goto(`${BASE}/lab/goldfish/`);
  await paste(page);
  const panel = page.getByTestId("tuned-panel");
  await expect(panel).toBeVisible();
  expect(asked.length).toBeGreaterThan(0);
  await expect(panel).toContainText("No single setting is proven on its own");
  await expect(panel.getByTestId("tuned-numbers")).toContainText("turn 5");
  await expect(panel.getByTestId("tuned-numbers")).toContainText("turn 4");
  await expect(panel.getByTestId("tuned-checked")).toContainText("Checked with 1 opponent over 10 turns");
  await expect(panel.getByTestId("tuned-tradeoff")).toContainText("half a turn earlier");
  await expect(panel.getByTestId("tuned-changes")).toContainText(
    "Ramp: first, even before the commander (default: as the spending plan says)",
  );
  const toggle = page.getByLabel("Use tuned play");
  await expect(toggle).not.toBeChecked();

  await run(page);
  await expect(page.getByTestId("played-with")).toHaveText("Default play");
  const plain = await keep7(page);

  await toggle.check();
  await run(page);
  await expect(page.getByTestId("played-with")).toHaveText("Tuned play");
  expect(await keep7(page)).not.toBe(plain);

  await toggle.uncheck();
  await run(page);
  await expect(page.getByTestId("played-with")).toHaveText("Default play");
  expect(await keep7(page)).toBe(plain); // toggle off: the same seed gives the same results as before
});

test("a policy file that kept the default offers no toggle", async ({ page }) => {
  await setup(page, "default");
  await page.goto(`${BASE}/lab/goldfish/`);
  await paste(page);
  await expect(page.getByTestId("tuned-none")).toHaveText(
    "A search found no play decisions that beat the default for this deck. Default play is used.",
  );
  await expect(page.getByLabel("Use tuned play")).toHaveCount(0);
  await run(page);
  await expect(page.getByTestId("played-with")).toHaveCount(0);
});

test("a deck without a policy file shows nothing about tuned play", async ({ page }) => {
  const asked = await setup(page, "none");
  await page.goto(`${BASE}/lab/goldfish/`);
  await paste(page);
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await expect(page.getByTestId("tuned-panel")).toHaveCount(0);
  await expect(page.getByLabel("Use tuned play")).toHaveCount(0);
  await run(page);
  await expect(page.getByTestId("played-with")).toHaveCount(0);
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: tuned panel and tuned results have no serious or critical issues (${theme})`, async ({
    page,
  }) => {
    await setup(page, "tuned");
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await page.goto(`${BASE}/lab/goldfish/`);
    await paste(page);
    await page.getByLabel("Use tuned play").check();
    await run(page);
    await expect(page.getByTestId("played-with")).toHaveText("Tuned play");
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    test(`screenshot: tuned play ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await setup(page, "tuned");
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await page.goto(`${BASE}/lab/goldfish/`);
      await paste(page, "20000");
      await expect(page.getByTestId("tuned-panel")).toBeVisible();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/policy-panel-${w}-${theme}.png`, fullPage: true });
      await page.getByLabel("Use tuned play").check();
      await run(page, "20000");
      await expect(page.locator('[data-testid="goldfish-charts"] svg')).not.toHaveCount(0, {
        timeout: 15_000,
      });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/policy-results-${w}-${theme}.png`, fullPage: true });
    });
  }
}
