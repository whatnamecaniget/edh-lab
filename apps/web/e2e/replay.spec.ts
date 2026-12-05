import { mkdirSync, readFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";
/** Optional JSON file { "<card name>": "<image url>" }: local screenshots can use real Scryfall art. */
const REAL_ART = process.env.REAL_ART_JSON
  ? JSON.parse(readFileSync(process.env.REAL_ART_JSON, "utf8"))
  : null;

const FIXTURE_GZ = readFileSync(new URL("./fixtures/fixture-game.json.gz", import.meta.url));
const FIXTURE = JSON.parse(gunzipSync(FIXTURE_GZ).toString("utf8")) as {
  seats: string[];
  turns: number;
  winner: number;
  frames: { turn: number; boardConfidence: string }[];
};
const FRAMES = FIXTURE.frames.length;
const FIRST_ESTIMATED = FIXTURE.frames.findIndex((f) => f.boardConfidence === "estimated");
const GAME = "fixture-game";

const card = (name: string, over: Record<string, unknown> = {}) => ({
  oid: `oid-${name}`,
  name,
  layout: "normal",
  mc: "",
  mv: 0,
  type: "Legendary Creature — Human",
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
const ART = (n: number) => `https://cards.scryfall.io/art_crop/front/test/${n}.jpg`;
const cards = [
  // Curly apostrophe in the card data, straight one in the replay: still matched.
  card("Y’shtola, Night’s Blessed", { img: REAL_ART?.["Y'shtola, Night's Blessed"] ?? ART(1) }),
  // This image fails to load: a letter stands in.
  card("Krenko, Mob Boss", { img: ART(2) }),
  card("Tifa Lockhart", { img: REAL_ART?.["Tifa Lockhart"] ?? ART(3) }),
  card("Edgar Markov", { img: REAL_ART?.["Edgar Markov"] ?? ART(4) }),
];
const gz = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));
const SVG = (hue: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="626" height="457"><rect width="626" height="457" fill="hsl(${hue} 45% 38%)"/><circle cx="313" cy="200" r="120" fill="hsl(${hue} 55% 60%)"/></svg>`;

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
  if (REAL_ART) await page.route("https://cards.scryfall.io/art_crop/front/test/**", (r) => r.abort());
  else
    await page.route("https://cards.scryfall.io/art_crop/front/test/**", (r) => {
      const n = Number(/(\d+)\.jpg$/.exec(r.request().url())?.[1]);
      if (n === 2) return r.abort();
      return r.fulfill({ body: SVG(n * 70), contentType: "image/svg+xml" });
    });
  await page.route(new RegExp(`/data/forge/replays/${GAME}\\.json\\.gz$`), (r) =>
    r.fulfill({ body: FIXTURE_GZ, contentType: "application/octet-stream" }),
  );
});

const open = (page: Page, id = GAME) => page.goto(`${BASE}/lab/replay/?id=${id}`);
const pos = (page: Page) => page.getByTestId("position");
const info = (page: Page) => page.getByTestId("frame-info");
const scrubTo = (page: Page, i: number) => page.getByTestId("scrub").fill(String(i));

test("with no replay open it says so and offers a file", async ({ page }) => {
  await page.goto(`${BASE}/lab/replay/`);
  await expect(page.getByRole("heading", { level: 1, name: "Replay" })).toBeVisible();
  await expect(page.getByTestId("replay-empty")).toContainText("No replay open");
  await expect(page.getByTestId("replay-viewer")).toHaveCount(0);
  await expect(page.getByTestId("replay-file")).toBeAttached();
  await expect(page.getByRole("link", { name: "Back to matchups" })).toHaveAttribute(
    "href",
    /\/lab\/matchups\/$/,
  );
});

test("a replay opened by id shows four seats with life, commanders and the first frame", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("replay-viewer")).toBeVisible();
  await expect(pos(page)).toHaveText(`1 / ${FRAMES}`);
  for (let i = 0; i < 4; i++) await expect(page.getByTestId(`seat-${i}`)).toBeVisible();
  await expect(page.getByTestId("seat-0")).toContainText("Y'shtola, Night's Blessed");
  await expect(page.getByTestId("seat-0")).toContainText("Life");
  await expect(page.getByTestId("seat-0")).toContainText("40");
  await expect(page.getByTestId("seat-0")).toContainText("Exiled");
  await expect(page.getByTestId("replay-viewer")).toContainText("rebuilt from the game log");
  await expect(page.getByTestId("log")).not.toBeEmpty();
});

test("commander art comes from the card data and falls back to a letter", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("replay-viewer")).toBeVisible();
  const loaded = async (i: number) =>
    page
      .getByTestId(`seat-art-${i}`)
      .locator("img")
      .evaluate((el) => (el as HTMLImageElement).naturalWidth > 0);
  await expect(page.getByTestId("seat-art-0").locator("img")).toHaveAttribute("src", /scryfall\.io/);
  if (!REAL_ART) {
    await expect.poll(() => loaded(0)).toBe(true);
    // Krenko's image fails: the broken image is replaced by his initial.
    await expect(page.getByTestId("seat-art-1").locator("img")).toHaveCount(0);
    await expect(page.getByTestId("seat-art-1")).toHaveText("K");
  }
});

test("plays to the end and shows the winner and the reason", async ({ page }) => {
  await page.clock.install();
  await open(page);
  await expect(page.getByTestId("replay-viewer")).toBeVisible();
  await page.getByLabel("Speed").selectOption("8");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await page.clock.runFor(2000);
  await expect.poll(async () => Number((await pos(page).textContent())?.split(" / ")[0])).toBeGreaterThan(5);
  await page.clock.runFor(90_000);
  await expect(pos(page)).toHaveText(`${FRAMES} / ${FRAMES}`);
  const result = page.getByTestId("result");
  await expect(result).toContainText("Game over");
  await expect(result).toContainText(FIXTURE.seats[FIXTURE.winner] as string);
  await expect(result).toContainText(`turn ${FIXTURE.turns}`);
  await expect(result).toContainText("life total reached 0");
  await expect(page.getByTestId(`seat-${FIXTURE.winner}`)).toContainText("Winner");
  // Playback stopped by itself on the last frame.
  await expect(page.getByRole("button", { name: "Replay", exact: true })).toBeVisible();
});

test("jumps to turn 5, then steps back and forward by one", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("replay-viewer")).toBeVisible();
  await page.getByLabel("Jump to turn").fill("5");
  await page.getByRole("button", { name: "Go" }).click();
  await expect(info(page)).toContainText("Turn 5");
  const at = Number((await pos(page).textContent())?.split(" / ")[0]);
  await page.getByRole("button", { name: "Step forward" }).click();
  await expect(pos(page)).toHaveText(`${at + 1} / ${FRAMES}`);
  await page.getByRole("button", { name: "Step back" }).click();
  await page.getByRole("button", { name: "Step back" }).click();
  await expect(pos(page)).toHaveText(`${at - 1} / ${FRAMES}`);
  await expect(info(page)).toContainText("Turn 4");
});

test("a turn outside the game is refused with a hint", async ({ page }) => {
  await open(page);
  await page.getByLabel("Jump to turn").fill("999");
  await page.getByRole("button", { name: "Go" }).click();
  await expect(page.getByText(`Enter a turn from 1 to ${FIXTURE.turns}.`)).toBeVisible();
  await expect(pos(page)).toHaveText(`1 / ${FRAMES}`);
});

test("keyboard: arrows step, end and home jump, space plays and pauses", async ({ page }) => {
  await page.clock.install();
  await open(page);
  await expect(page.getByTestId("replay-viewer")).toBeVisible();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(pos(page)).toHaveText(`3 / ${FRAMES}`);
  await page.keyboard.press("ArrowLeft");
  await expect(pos(page)).toHaveText(`2 / ${FRAMES}`);
  await page.keyboard.press("End");
  await expect(pos(page)).toHaveText(`${FRAMES} / ${FRAMES}`);
  await page.keyboard.press("Home");
  await expect(pos(page)).toHaveText(`1 / ${FRAMES}`);
  await page.keyboard.press(" ");
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await page.clock.runFor(3000);
  await page.keyboard.press(" ");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  const paused = await pos(page).textContent();
  await page.clock.runFor(5000);
  await expect(pos(page)).toHaveText(paused as string);
  expect(Number(paused?.split(" / ")[0])).toBeGreaterThan(1);
});

test("the scrub bar and the speed list work, and the board reads Estimated when it is inferred", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByTestId("confidence")).toContainText("Board from log");
  await scrubTo(page, FIRST_ESTIMATED);
  await expect(pos(page)).toHaveText(`${FIRST_ESTIMATED + 1} / ${FRAMES}`);
  await expect(page.getByTestId("confidence")).toContainText("Estimated board");
  const speeds = await page.getByLabel("Speed").locator("option").allTextContents();
  expect(speeds).toEqual(["0.5x", "1x", "2x", "4x", "8x"]);
});

test("reduced motion: nothing autoplays, stepping and the scrub bar still work", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(page.getByTestId("replay-viewer")).toBeVisible();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeDisabled();
  await expect(page.getByText("Autoplay is off")).toBeVisible();
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press(" ");
  await expect(page.getByRole("button", { name: "Pause" })).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(pos(page)).toHaveText(`2 / ${FRAMES}`);
  await scrubTo(page, 40);
  await expect(pos(page)).toHaveText(`41 / ${FRAMES}`);
});

test("a replay file chosen by hand opens, gzipped or plain", async ({ page }) => {
  await page.goto(`${BASE}/lab/replay/`);
  await expect(page.getByTestId("replay-lab")).toHaveAttribute("data-ready", "true");
  await page.getByTestId("replay-file").setInputFiles({
    name: "game.json.gz",
    mimeType: "application/gzip",
    buffer: FIXTURE_GZ,
  });
  await expect(pos(page)).toHaveText(`1 / ${FRAMES}`);
  await page.getByTestId("replay-file").setInputFiles({
    name: "game.json",
    mimeType: "application/json",
    buffer: gunzipSync(FIXTURE_GZ),
  });
  await expect(pos(page)).toHaveText(`1 / ${FRAMES}`);
  await expect(page.getByTestId("replay-error")).toHaveCount(0);
});

test("a file that is not a replay shows an error banner and keeps the picker", async ({ page }) => {
  await page.goto(`${BASE}/lab/replay/`);
  await expect(page.getByTestId("replay-lab")).toHaveAttribute("data-ready", "true");
  await page.getByTestId("replay-file").setInputFiles({
    name: "notes.json",
    mimeType: "application/json",
    buffer: Buffer.from("this is not a replay"),
  });
  const err = page.getByTestId("replay-error");
  await expect(err).toContainText("Could not open the replay");
  await expect(err).toContainText("could not be read");
  await page.getByTestId("replay-file").setInputFiles({
    name: "other.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, seats: [], frames: [] })),
  });
  await expect(err).toContainText("not a valid replay");
  await expect(page.getByTestId("replay-viewer")).toHaveCount(0);
  await expect(page.getByTestId("replay-file")).toBeAttached();
});

test("a game with no saved replay says so", async ({ page }) => {
  await page.route(/\/data\/forge\/replays\/missing\.json\.gz$/, (r) =>
    r.fulfill({ status: 404, body: "no" }),
  );
  await open(page, "missing");
  await expect(page.getByTestId("replay-error")).toContainText("No replay was saved");
  await open(page, "..%2Fsecret");
  await expect(page.getByTestId("replay-error")).toContainText("not a valid game id");
});

test("the matchups evidence links a pod to its replay", async ({ page }) => {
  await page.route(/\/data\/forge\/latest\.json$/, (r) =>
    r.fulfill({
      json: {
        schema: 1,
        date: new Date().toISOString().slice(0, 10),
        resultsFile: "results-test.json.gz",
        summary: { games: 12, msPerGame: 900, timeouts: 0, unknownCards: [] },
      },
    }),
  );
  const rec = (games: number, wins: number) => ({ games, wins, draws: 0 });
  const results = {
    schema: 1,
    date: new Date().toISOString().slice(0, 10),
    pods: Array.from({ length: 12 }, (_, i) => ({
      podId: `pod-${i}`,
      seats: ["a", "b", "c", "d"],
      winner: 0,
      turns: 8,
      endReason: "commander damage",
    })),
    stats: [
      {
        deck: "a",
        games: 12,
        wins: 12,
        draws: 0,
        bySeat: [rec(3, 3), rec(3, 3), rec(3, 3), rec(3, 3)].map(({ games, wins }) => ({ games, wins })),
        winRate: { p: 1, lo: 0.8, hi: 1 },
        meanWinTurn: 8,
        vsDeck: { b: rec(12, 12), c: rec(12, 12), d: rec(12, 12) },
      },
    ],
    decks: ["a", "b", "c", "d"].map((id) => ({ id, name: `Deck ${id}`, commanders: [`Cmd ${id}`] })),
  };
  await page.route(/\/data\/forge\/results-test\.json\.gz$/, (r) =>
    r.fulfill({ body: gz(results), contentType: "application/octet-stream" }),
  );
  await page.goto(`${BASE}/lab/matchups/?deck=a`);
  const first = page.getByTestId("claim").first();
  await expect(first).toBeVisible();
  await first.getByText("Evidence").click();
  const link = first.getByTestId("pod-links").first().getByRole("link").first();
  await expect(link).toHaveAttribute("href", new RegExp(`${BASE}/lab/replay/\\?id=pod-\\d+$`));
  await link.click();
  await expect(page).toHaveURL(/\/lab\/replay\/\?id=pod-\d+$/);
  await expect(page.getByTestId("replay-error")).toContainText("No replay was saved");
});

test("the viewer does not overflow a 390px screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByTestId("replay-viewer")).toBeVisible();
  await scrubTo(page, Math.floor(FRAMES / 2));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("390px polish: no dangling dot separators, the back link lines up with the file button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByTestId("replay-viewer")).toBeVisible();
  for (const sep of await page.locator(".sep").all()) await expect(sep).toBeHidden();
  const file = await page.locator(".btnlike").boundingBox();
  const back = page.getByRole("link", { name: "Back to matchups" });
  const box = await back.boundingBox();
  // The ghost button's padding is cancelled, so its label starts where the file button's edge is (1 px border).
  expect(Math.abs((box?.x ?? 0) + 16 - (file?.x ?? 0))).toBeLessThanOrEqual(3);
});

test("a permanent that appears several times reads 'Name ×n' with a space", async ({ page }) => {
  await open(page);
  let found = false;
  for (const at of [0.3, 0.5, 0.7, 0.9]) {
    await scrubTo(page, Math.floor(FRAMES * at));
    const texts = await page.locator("[data-testid^='seat-'] li").allInnerTexts();
    found ||= texts.some((t) => /^\S.* ×\d+$/.test(t.replace(/ /g, " ")));
  }
  expect(found).toBe(true);
});

for (const theme of ["dark", "light"] as const) {
  test(`axe: no serious or critical issues in the empty, mid-game and end states (${theme})`, async ({
    page,
  }) => {
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    const serious = async () => {
      const { violations } = await new AxeBuilder({ page }).analyze();
      return violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    };
    await page.goto(`${BASE}/lab/replay/`);
    await expect(page.getByTestId("replay-empty")).toBeVisible();
    expect(await serious()).toEqual([]);
    await open(page);
    await expect(page.getByTestId("replay-viewer")).toBeVisible();
    await scrubTo(page, FIRST_ESTIMATED);
    await page.getByTestId("replay-viewer").getByText("How to read this").click();
    expect(await serious()).toEqual([]);
    await page.keyboard.press("End");
    await page.getByTestId("scrub").focus();
    await page.keyboard.press("End");
    await expect(page.getByTestId("result")).toBeVisible();
    expect(await serious()).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    test(`screenshot: replay ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      if (w === 1440) {
        await page.goto(`${BASE}/lab/replay/`);
        await expect(page.getByTestId("replay-empty")).toBeVisible();
        await page.waitForTimeout(200);
        await page.screenshot({ path: `${SHOTS}/replay-empty-${w}-${theme}.png`, fullPage: true });
      }
      await open(page);
      await expect(page.getByTestId("replay-viewer")).toBeVisible();
      await expect(page.getByTestId("seat-art-0").locator("img")).toBeVisible();
      await scrubTo(page, Math.floor(FRAMES / 2));
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/replay-mid-${w}-${theme}.png`, fullPage: true });
      await page.getByTestId("scrub").focus();
      await page.keyboard.press("End");
      await expect(page.getByTestId("result")).toBeVisible();
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/replay-end-${w}-${theme}.png`, fullPage: true });
    });
  }
}
