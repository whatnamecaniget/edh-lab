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
const world = [cmdr, ...reds, ...basics];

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
}

async function serve(page: Page, o: Opts = {}) {
  await page.route(
    /\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz|edhrec\.json\.gz|roles\.json)$/,
    async (route) => {
      const name = route.request().url().split("/").pop() as string;
      if (name === "meta.json") {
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

// --- optimiser (T-095) -------------------------------------------------------------------------------
const gz = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));
const today = new Date().toISOString().slice(0, 10);
const OPEN = `${BASE}/lab/optimise/`;

test.beforeEach(async ({ page }) => {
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

async function ready(page: Page) {
  await serve(page);
  await importOwned(page);
  await saveDeck(page);
  await page.goto(OPEN);
  await expect(page.getByTestId("variants")).toBeVisible();
}

const noTotals = (page: Page) =>
  page.route(/\/data\/forge\/optimise-totals\.json\.gz$/, (r) => r.fulfill({ status: 404, body: "no" }));

async function copiedRequest(page: Page) {
  await page.getByRole("button", { name: "Copy request" }).click();
  await expect(page.getByTestId("copy-status")).toContainText("Request copied");
  const text = await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied.at(-1) ?? "");
  return JSON.parse(text) as {
    schema: number;
    games: number;
    opponents: string;
    purpose: string;
    gauntlet: { decks: { id: string; key: string }[] };
  };
}

interface Fixture {
  /** Games per arm: the baseline's, then each variant's. */
  games: [number, number];
  wins: [number, ...number[]];
  timeouts?: number[];
  groups?: { planned: number; complete: number };
  /** Per arm, games in 1st..4th place (T-121b); absent: a file from before placements. */
  places?: [number, number, number, number][];
}

const SCORES = [1, 0.5, 0.2, 0];
/** Placement sums of one arm as the runner writes them (core PLACEMENT_SCORES). */
const placeSums = (p: [number, number, number, number] | undefined) =>
  p
    ? {
        placeGames: p.reduce((a, b) => a + b, 0),
        placeSum: p.reduce((s, n, i) => s + n * (SCORES[i] as number), 0),
        placeSumSq: p.reduce((s, n, i) => s + n * (SCORES[i] as number) ** 2, 0),
      }
    : {};

/** Serves the optimiser files for the keys the page put in its request. Reload the page afterwards. */
async function serveResults(page: Page, keys: string[], experiment: string, fx: Fixture) {
  const arms = keys.map((key, i) => ({
    key,
    games: i === 0 ? fx.games[0] : fx.games[1],
    wins: fx.wins[i] ?? 0,
    nights: 2,
    ...placeSums(fx.places?.[i]),
    opponents: {
      "arch-aggro": { games: 100, wins: Math.round((fx.wins[i] ?? 0) / 30) },
      "arch-control": { games: 100, wins: Math.round((fx.wins[i] ?? 0) / 40) },
    },
  }));
  await page.route(/\/data\/forge\/optimise-totals\.json\.gz$/, (r) =>
    r.fulfill({
      body: gz({
        schema: 1,
        updated: today,
        nights: [`${today}/${experiment}`],
        counts: arms,
        timeouts: Object.fromEntries(keys.map((k, i) => [k, fx.timeouts?.[i] ?? 0])),
      }),
      contentType: "application/octet-stream",
    }),
  );
  await page.route(/\/data\/forge\/optimise-\d{4}-\d\d-\d\d-[0-9a-f]+\.json\.gz$/, (r) =>
    r.fulfill({
      body: gz({
        schema: 1,
        date: today,
        experiment,
        baseline: keys[0],
        arms: keys.map((key, i) => ({
          key,
          id: `d${i}`,
          name: `d${i}`,
          role: i === 0 ? "baseline" : "variant",
        })),
        gamesPerPod: 2,
        groups: fx.groups ?? { planned: 40, complete: 38 },
        counts: arms,
        timeouts: keys.map((_, i) => fx.timeouts?.[i] ?? 0),
        inTotals: true,
      }),
      contentType: "application/octet-stream",
    }),
  );
}

/** Opens the plan with no results, copies the request, then serves results for its keys and reloads. */
async function withResults(page: Page, fx: Fixture) {
  await ready(page);
  const req = await copiedRequest(page);
  const experiment = (await page.getByTestId("results").getAttribute("data-experiment")) ?? "";
  expect(experiment).not.toBe("");
  await serveResults(
    page,
    req.gauntlet.decks.map((d) => d.key),
    experiment,
    fx,
  );
  await page.reload();
  await expect(page.getByTestId("variants")).toBeVisible();
  return req;
}

const better: Fixture = {
  games: [3000, 3000],
  wins: [750, 900, 758],
  timeouts: [4, 6, 3],
  places: [
    [750, 750, 750, 750],
    [900, 960, 540, 600],
    [758, 742, 750, 750],
  ],
};

test("empty: no saved decks points to the builder", async ({ page }) => {
  await serve(page);
  await page.goto(OPEN);
  await expect(page.getByRole("heading", { level: 1, name: "Optimise" })).toBeVisible();
  await expect(page.getByTestId("optimise-empty")).toContainText("No saved decks yet");
});

test("the lab hub links to the optimiser", async ({ page }) => {
  await serve(page);
  await page.goto(`${BASE}/lab/`);
  await page.getByRole("link", { name: /Optimise/ }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/lab/optimise/$`));
});

test("variants are listed with swaps, owned or priced, and the design explains the games", async ({
  page,
}) => {
  await noTotals(page);
  await ready(page);
  const list = page.getByTestId("variant");
  await expect(list).toHaveCount(2);
  const first = list.first();
  await expect(first.getByTestId("swap").first()).toContainText("In");
  expect(await first.getByTestId("swap").count()).toBeLessThanOrEqual(5);
  await expect(first.getByTestId("price").first()).toHaveText(/Owned|€\d/);
  const exp = page.getByTestId("experiment");
  await expect(exp).toContainText("Games per deck");
  await expect(exp).toContainText("Smallest gain it can see");
  await expect(page.getByTestId("design-warning")).toContainText("games");
  await page.getByLabel("Variants to test").selectOption("1");
  await expect(list).toHaveCount(1);
});

test("goldfish filter: candidates are played first, each kept variant shows a labelled estimate", async ({
  page,
}) => {
  await noTotals(page);
  await ready(page);
  await expect(page.getByTestId("filter-note")).toContainText("kept the 2 with the best goldfish score");
  const hints = page.getByTestId("goldfish-hint");
  await expect(hints).toHaveCount(2);
  await expect(hints.first()).toContainText("Goldfish estimate, not a result");
  const req = await copiedRequest(page);
  const decks = req.gauntlet.decks as unknown as { meta?: { goldfish?: { role: string; rank?: number } } }[];
  expect(decks.map((d) => d.meta?.goldfish?.role)).toEqual(["baseline", "variant", "variant"]);
  expect(decks.slice(1).map((d) => d.meta?.goldfish?.rank)).toEqual([1, 2]);
});

test("goldfish filter: while it plays, a progress bar and its label show", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("edh-theme", "dark"));
  await noTotals(page);
  await serve(page);
  // A fake clock (this test only, no axe here): paused, the filter's first yield never fires, so the
  // progress state stays on screen; resuming lets it finish.
  await page.clock.install();
  await importOwned(page);
  await saveDeck(page);
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.goto(OPEN);
  const panel = page.getByTestId("goldfish-filter");
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Picking variants to test" })).toBeVisible();
  const bar = panel.getByRole("progressbar", { name: "Goldfish games played" });
  await expect(bar).toHaveAttribute("aria-valuenow", "0");
  await expect(panel).toContainText("best goldfish score");
  await expect(panel).toContainText("% played");
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/optimise-filtering-390-dark.png`, fullPage: true });
  await page.clock.resume();
  await expect(page.getByTestId("variants")).toBeVisible();
  await expect(page.getByTestId("goldfish-filter")).toHaveCount(0);
  await expect(page.getByTestId("filter-status")).toContainText("Goldfish done: kept 2 of");
});

test("skip goldfish filter: the upgrader's picks go as before, with no estimate", async ({ page }) => {
  await noTotals(page);
  await ready(page);
  await page.getByLabel("Skip goldfish filter").check();
  await expect(page.getByTestId("variant")).toHaveCount(2);
  await expect(page.getByTestId("goldfish-hint")).toHaveCount(0);
  await expect(page.getByTestId("filter-note")).toHaveCount(0);
  const req = await copiedRequest(page);
  expect(req.gauntlet.decks.every((d) => !("meta" in d))).toBe(true);
});

test("copying the request puts an optimise request with keyed decks on the clipboard", async ({ page }) => {
  await noTotals(page);
  await ready(page);
  const req = await copiedRequest(page);
  expect(req.schema).toBe(1);
  expect(req.purpose).toBe("optimise");
  expect(req.opponents).toBe("archetypes");
  expect(req.games).toBeLessThanOrEqual(2192);
  expect(req.games % 8).toBe(0);
  expect(req.gauntlet.decks).toHaveLength(3);
  for (const d of req.gauntlet.decks) expect(d.key).toMatch(/^[0-9a-f]{16}$/);
  expect(new Set(req.gauntlet.decks.map((d) => d.key)).size).toBe(3);
  await expect(page.getByRole("link", { name: "Open Run workflow" })).toHaveAttribute(
    "href",
    /github\.com\/.+\/actions\/workflows\/forge-nightly\.yml$/,
  );
});

test("results: a clear gain is better, a flat variant inconclusive, each with its counts", async ({
  page,
}) => {
  await withResults(page, better);
  const verdicts = page.getByTestId("verdict");
  await expect(verdicts).toHaveCount(2);
  await expect(verdicts.nth(0)).toHaveAttribute("data-state", "better");
  await expect(verdicts.nth(0)).toContainText("Better");
  await expect(verdicts.nth(0)).toContainText("+5 points");
  // T-121b: the placement score and its difference sit next to the win rate.
  await expect(verdicts.nth(0).getByTestId("score")).toHaveText(
    "Placement score 0.50 against 0.43, a difference of +0.07 (1st 1, 2nd 0.5, 3rd 0.2, 4th 0).",
  );
  await expect(verdicts.nth(1)).toHaveAttribute("data-state", "inconclusive");
  await expect(verdicts.nth(1)).toContainText("Inconclusive");
  // Timeouts and dropped groups sit next to each verdict.
  await expect(verdicts.nth(0).getByTestId("health")).toContainText("6 timeouts");
  await expect(verdicts.nth(0).getByTestId("health")).toContainText("2 of 40 opponent groups dropped");
  // Each verdict links to its counts.
  await verdicts.nth(0).getByTestId("counts-link").click();
  const counts = page.getByTestId("counts-v1");
  await expect(counts).toBeInViewport();
  await expect(counts).toContainText("3,000");
  await expect(counts).toContainText("900");
  await expect(page.getByTestId("counts-v2")).toContainText("758");
  await expect(page.getByTestId("counts-base")).toContainText("750");
});

test("results: a variant proven on placement score alone says so and shows the score range", async ({
  page,
}) => {
  await withResults(page, {
    games: [3000, 3000],
    wins: [750, 760, 750],
    places: [
      [750, 750, 750, 750],
      [760, 1100, 640, 500],
      [750, 750, 750, 750],
    ],
  });
  const v = page.getByTestId("verdict").first();
  await expect(v).toHaveAttribute("data-state", "better");
  await expect(v.getByTestId("score")).toContainText("a difference of +0.05");
  await expect(v.getByTestId("range")).toContainText("Proven on placement score: range +0.");
  await expect(v.getByTestId("range")).toContainText("Win rate range -");
});

test("results: arms short of the planned games show progress and no verdict", async ({ page }) => {
  await withResults(page, { games: [3000, 300], wins: [750, 90, 80] });
  const v = page.getByTestId("verdict").first();
  await expect(v).toHaveAttribute("data-state", "collecting");
  await expect(v.getByTestId("collecting")).toContainText("Still collecting games (300 of");
  await expect(v).not.toContainText("Better");
  await expect(v).not.toContainText("Inconclusive");
  await expect(v).not.toContainText("p-value");
});

test("results: before any run there is an honest empty state", async ({ page }) => {
  await noTotals(page);
  await ready(page);
  await expect(page.getByTestId("no-results")).toContainText("No experiment has run yet");
});

test("results: a damaged file shows the error state with a retry", async ({ page }) => {
  await page.route(/\/data\/forge\/optimise-totals\.json\.gz$/, (r) =>
    r.fulfill({
      body: gz({ schema: 1, updated: "x", nights: [], counts: [{ key: "k", games: 1, wins: 5 }] }),
    }),
  );
  await ready(page);
  await expect(page.getByTestId("results-error")).toContainText("malformed");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

test("the page does not overflow a 390px screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withResults(page, better);
  await expect(page.getByTestId("verdict").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: optimiser has no serious or critical issues (${theme})`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await withResults(page, better);
    await expect(page.getByTestId("verdict").first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    for (const state of ["plan", "results"] as const) {
      test(`screenshot: optimise ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        if (state === "results") await withResults(page, better);
        else {
          await noTotals(page);
          await ready(page);
        }
        await expect(page.getByTestId("results")).toBeVisible();
        if (state === "results") await expect(page.getByTestId("verdict").first()).toBeVisible();
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/optimise-${state}-${w}-${theme}.png`, fullPage: true });
      });
    }
  }
}
