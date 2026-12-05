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
  card("Forest", { type: "Basic Land — Forest", ci: "G" }),
];
const gz = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));
const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

const SUBJECT = "saved-1";
const rec = (games: number, wins: number, draws = 0) => ({ games, wins, draws });
const stat = (over: Record<string, unknown> = {}) => ({
  deck: SUBJECT,
  games: 120,
  wins: 60,
  draws: 6,
  bySeat: [rec(30, 15), rec(30, 15), rec(30, 15), rec(30, 15)].map(({ games, wins }) => ({ games, wins })),
  winRate: { p: 0.5, lo: 0.41, hi: 0.59 },
  meanWinTurn: 8.2,
  vsDeck: { "opp-b": rec(60, 45), "opp-c": rec(60, 2), "opp-d": rec(60, 14) },
  ...over,
});
const pod = (i: number, winner: number | null) => ({
  podId: `pod-${i}`,
  seats: [SUBJECT, "opp-b", "opp-c", "opp-d"],
  winner,
  turns: 7 + (i % 5),
  endReason: winner === null ? "turn limit" : "commander damage",
});
const pods = Array.from({ length: 24 }, (_, i) => pod(i, i % 4 === 3 ? 2 : i % 8 === 0 ? 1 : 0));
const results = (over: Record<string, unknown> = {}) => ({
  schema: 1,
  date: today,
  pods,
  stats: [stat()],
  decks: [
    { id: SUBJECT, name: "My Atraxa", commanders: [ATRAXA] },
    { id: "opp-b", name: "Sad Robot Stompy", commanders: ["Sad Robot"] },
    { id: "opp-c", name: "Muldrotha Value", commanders: ["Muldrotha, the Gravetide"] },
    { id: "opp-d", name: "Edgar Aggro", commanders: ["Edgar Markov"] },
  ],
  ...over,
});

async function serveResults(page: Page, file: unknown, date = today): Promise<void> {
  await page.route(/\/data\/forge\/latest\.json$/, (r) =>
    r.fulfill({
      json: {
        schema: 1,
        date,
        resultsFile: "results-test.json.gz",
        summary: { games: 120, msPerGame: 900, timeouts: 0, unknownCards: [] },
      },
    }),
  );
  await page.route(/\/data\/forge\/results-test\.json\.gz$/, (r) =>
    r.fulfill({ body: gz(file), contentType: "application/octet-stream" }),
  );
}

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
  await page.route(/\/data\/roles\.json$/, (r) => r.fulfill({ json: {} }));
  await page.route("https://cards.scryfall.io/**", (r) => r.abort());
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

/** Put saved decks where the deck builder keeps them (Dexie database "edh-lab-decks", table "decks"). */
async function seedDecks(page: Page, ids: string[]): Promise<void> {
  await page.goto(`${BASE}/lab/matchups/`);
  await expect(page.getByTestId("matchups-lab")).toBeVisible();
  await page.waitForTimeout(300);
  await page.evaluate(
    async ({ commander, ids: deckIds }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open("edh-lab-decks");
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("decks", "readwrite");
        for (const [i, id] of deckIds.entries())
          tx.objectStore("decks").put({
            id,
            name: id === "saved-1" ? "My Atraxa" : "Other deck",
            commander,
            seed: 1,
            variety: 0,
            budgetEur: 0,
            picks: [
              { oid: "oid-Sol Ring", qty: 1, source: "owned", why: "staple", reason: "", eur: null },
              { oid: "oid-Forest", qty: 38, source: "basic", why: "land", reason: "", eur: null },
            ],
            savedAt: 10 - i,
          });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { commander: `oid-${ATRAXA}`, ids },
  );
}

const open = (page: Page) => page.goto(`${BASE}/lab/matchups/?deck=${SUBJECT}`);

test("with no results yet it explains the nightly and offers a request", async ({ page }) => {
  await seedDecks(page, [SUBJECT]);
  await page.route(/\/data\/forge\/latest\.json$/, (r) => r.fulfill({ status: 404, body: "no" }));
  await open(page);
  await expect(page.getByRole("heading", { level: 1, name: "Matchups" })).toBeVisible();
  await expect(page.getByTestId("no-results")).toContainText("every night");
  await expect(page.getByTestId("matchup-report")).toHaveCount(0);
  await expect(page.getByTestId("request-builder")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Run workflow" })).toHaveAttribute(
    "href",
    /github\.com\/.+\/actions\/workflows\/forge-nightly\.yml$/,
  );
});

test("a report shows header, lists, threats, and an evidence expander", async ({ page }) => {
  await seedDecks(page, [SUBJECT]);
  await serveResults(page, results());
  await open(page);
  const report = page.getByTestId("matchup-report");
  await expect(report).toBeVisible();
  await expect(report.getByRole("heading", { level: 2, name: "My Atraxa" })).toBeVisible();
  await expect(report).toContainText("50%");
  await expect(report.getByRole("heading", { name: "Beats" })).toBeVisible();
  await expect(report.getByRole("heading", { name: "Loses to" })).toBeVisible();
  await expect(report.getByRole("heading", { name: "Threats" })).toBeVisible();
  // Names, not ids, in the lists.
  await expect(report).toContainText("Sad Robot Stompy");
  await expect(report).toContainText("Muldrotha Value");
  await expect(report).not.toContainText("opp-b");
  await expect(page.getByTestId("sample-note")).toContainText("24 of 120 games");
  // Model weights are always flagged as not calibrated.
  await expect(page.getByTestId("model-note")).toContainText("Model not calibrated");
  // Evidence is closed until opened, then shows the numbers.
  const beats = page.getByRole("region", { name: "Beats" });
  const first = beats.getByTestId("claim").first();
  await expect(first.getByText("95% interval")).toBeHidden();
  await first.getByText("Evidence").click();
  await expect(first.getByText("95% interval").first()).toBeVisible();
  await expect(first).toContainText("45 wins");
});

test("copying the request puts a schema-1 request on the clipboard", async ({ page }) => {
  await seedDecks(page, [SUBJECT]);
  await page.route(/\/data\/forge\/latest\.json$/, (r) => r.fulfill({ status: 404, body: "no" }));
  await open(page);
  await expect(page.getByTestId("request-builder")).toBeVisible();
  await page.getByRole("button", { name: "Copy request" }).click();
  await expect(page.getByTestId("copy-status")).toContainText("Request copied");
  const copied = await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied[0] ?? "");
  const parsed = JSON.parse(copied);
  expect(parsed.schema).toBe(1);
  expect(parsed.gauntlet.decks.length).toBeGreaterThan(0);
});

test("a deck with no games gets a model-only view and the request builder", async ({ page }) => {
  await seedDecks(page, [SUBJECT, "saved-2"]);
  await serveResults(page, results());
  await page.goto(`${BASE}/lab/matchups/?deck=saved-2`);
  await expect(page.getByTestId("deck-no-results")).toContainText("No games for this deck yet");
  await expect(page.getByTestId("request-builder")).toBeVisible();
});

test("results older than a week show a stale banner", async ({ page }) => {
  await seedDecks(page, [SUBJECT]);
  await serveResults(page, results({ date: daysAgo(12) }), daysAgo(12));
  await open(page);
  await expect(page.getByTestId("stale")).toContainText("old");
  await expect(page.getByTestId("matchup-report")).toBeVisible();
});

test("a broken results file shows the error state with a retry", async ({ page }) => {
  await seedDecks(page, [SUBJECT]);
  const bad = results();
  (bad.stats[0] as { vsDeck: Record<string, unknown> }).vsDeck["opp-b"] = rec(60, 45, 99);
  await serveResults(page, bad);
  await open(page);
  await expect(page.getByTestId("results-error")).toContainText("malformed");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("results the report builder rejects show the report error, not a crash", async ({ page }) => {
  await seedDecks(page, [SUBJECT]);
  await serveResults(page, results({ stats: [stat(), stat()] }));
  await open(page);
  await expect(page.getByTestId("report-error")).toContainText("could not be built");
});

test("the report does not overflow a 390px screen", async ({ page }) => {
  await seedDecks(page, [SUBJECT]);
  await serveResults(page, results());
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByTestId("matchup-report")).toBeVisible();
  await page.getByTestId("claim").first().getByText("Evidence").click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: report has no serious or critical issues (${theme})`, async ({ page }) => {
    await seedDecks(page, [SUBJECT]);
    await serveResults(page, results());
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await open(page);
    await expect(page.getByTestId("matchup-report")).toBeVisible();
    await page.getByTestId("claim").first().getByText("Evidence").click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    for (const state of ["empty", "report"] as const) {
      test(`screenshot: matchups ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await seedDecks(page, [SUBJECT]);
        if (state === "report") await serveResults(page, results());
        else await page.route(/\/data\/forge\/latest\.json$/, (r) => r.fulfill({ status: 404, body: "no" }));
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        await open(page);
        if (state === "report") {
          await expect(page.getByTestId("matchup-report")).toBeVisible();
          await page
            .getByRole("region", { name: "Beats" })
            .getByTestId("claim")
            .first()
            .getByText("Evidence")
            .click();
        } else await expect(page.getByTestId("no-results")).toBeVisible();
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/matchups-${state}-${w}-${theme}.png`, fullPage: true });
      });
    }
  }
}
