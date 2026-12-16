/**
 * T-142 table screen: one person and three bots play several turns through the real host session and rules
 * engine, over a stand-in transport (no relay), then the host reloads and the game comes back from IndexedDB.
 * Card data: the engine's real fixture decks (core's test/engine/fixtures/decks.json).
 */
import { mkdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { hydrated } from "./hydrated";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";
const TABLE = `${BASE}/lab/table/`;

const fixture = JSON.parse(
  readFileSync(new URL("../../../packages/core/test/engine/fixtures/decks.json", import.meta.url), "utf8"),
) as { cards: { name: string }[]; decks: { commander: string; cards: string[] }[] };

/** Deck i of the fixtures as a pasted list. */
function deckText(i: number): string {
  const d = fixture.decks[i];
  if (!d) throw new Error("no deck");
  const counts = new Map<string, number>();
  for (const n of d.cards) counts.set(n, (counts.get(n) ?? 0) + 1);
  return `Commander\n1 ${d.commander}\n\nDeck\n${[...counts].map(([n, q]) => `${q} ${n}`).join("\n")}`;
}

/**
 * The page reaches peers through this global when it exists (only a test can define it): a BroadcastChannel per
 * room, so CI never needs a relay. It knows its own id, as the session needs. Bots think 20 times faster.
 */
function fakeTransport(): void {
  // The host draws the game's seed with four random bytes at "Start the game" (nothing else asks for four):
  // fixing them makes the shuffles, hands and bot choices the same every run, so what the person is dealt
  // (and so whether a targeted spell turns up at phone width) does not depend on luck.
  const real = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = ((a: ArrayBufferView) => {
    if (a instanceof Uint8Array && a.length === 4) {
      a.set([0x2a, 0x11, 0x5e, 0x07]);
      return a;
    }
    return real(a as Uint8Array);
  }) as typeof crypto.getRandomValues;
  Object.assign(window, {
    __podTableBotSpeed: 0.05,
    __podTableTransport: () => {
      let id = "";
      const messages = new Set<(message: unknown, from: string) => void>();
      const peers = new Set<(peer: string, change: "join" | "leave") => void>();
      let channel: BroadcastChannel | null = null;
      return {
        get selfId() {
          return id;
        },
        async join({ roomId, secret }: { roomId: string; secret: string }) {
          id = crypto.randomUUID();
          channel = new BroadcastChannel(`${roomId}.${secret}`);
          channel.onmessage = ({ data }) => {
            if (data.to && data.to !== id) return;
            if (data.kind === "msg") {
              for (const h of messages) h(data.body, data.from);
              return;
            }
            if (data.kind === "hello") channel?.postMessage({ kind: "welcome", from: id, to: data.from });
            for (const h of peers) h(data.from, data.kind === "bye" ? "leave" : "join");
          };
          channel.postMessage({ kind: "hello", from: id });
          // A closed tab drops its connections, as WebRTC peers notice.
          addEventListener("pagehide", () => channel?.postMessage({ kind: "bye", from: id }));
        },
        async leave() {
          channel?.postMessage({ kind: "bye", from: id });
          channel?.close();
          channel = null;
          id = "";
        },
        send(body: unknown, to?: string) {
          channel?.postMessage({ kind: "msg", from: id, to, body });
        },
        onMessage(h: (message: unknown, from: string) => void) {
          messages.add(h);
          return () => messages.delete(h);
        },
        onPeer(h: (peer: string, change: "join" | "leave") => void) {
          peers.add(h);
          return () => peers.delete(h);
        },
      };
    },
  });
}

const gz = (x: unknown) => gzipSync(Buffer.from(JSON.stringify(x)));

/** Card data as served: the fixtures, with real Scryfall image URLs when screenshots want art (SHOT_IMAGES=1). */
let served: unknown[] = fixture.cards;

test.beforeAll(async () => {
  if (!process.env.SHOT_IMAGES) return;
  const names = fixture.cards.map((c) => c.name);
  const img = new Map<string, string>();
  for (let i = 0; i < names.length; i += 75) {
    const r = await fetch("https://api.scryfall.com/cards/collection", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "edh-lab-e2e/1.0",
      },
      body: JSON.stringify({ identifiers: names.slice(i, i + 75).map((name) => ({ name })) }),
    }).catch(() => null);
    const body = (await r?.json().catch(() => null)) as {
      data?: {
        name: string;
        image_uris?: { normal: string };
        card_faces?: { image_uris?: { normal: string } }[];
      }[];
    } | null;
    for (const c of body?.data ?? []) {
      const url = c.image_uris?.normal ?? c.card_faces?.[0]?.image_uris?.normal;
      if (url) img.set(c.name, url);
    }
    await new Promise((res) => setTimeout(res, 120));
  }
  served = fixture.cards.map((c) => ({ ...c, img: img.get(c.name) ?? "" }));
});

test.beforeEach(async ({ context }) => {
  await context.addInitScript(fakeTransport);
  await context.route(/\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz)$/, async (route) => {
    const name = route.request().url().split("/").pop() as string;
    if (name === "meta.json")
      await route.fulfill({
        json: {
          schemaVersion: 1,
          builtAt: "2026-01-01T00:00:00.000Z",
          counts: { cards: fixture.cards.length, prints: 0 },
        },
      });
    else
      await route.fulfill({
        body: gz(name === "cards.json.gz" ? served : []),
        contentType: "application/octet-stream",
      });
  });
  // Card images come from the Scryfall CDN; tests never depend on it (SHOT_IMAGES=1 lets screenshots load them).
  if (!process.env.SHOT_IMAGES) {
    await context.route("https://cards.scryfall.io/**", (r) => r.abort());
    await context.route("https://api.scryfall.com/**", (r) => r.abort());
  }
});

async function setTheme(page: Page, theme: "dark" | "light"): Promise<void> {
  await page.evaluate((t) => {
    localStorage.setItem("edh-theme", t);
    document.documentElement.dataset.theme = t;
  }, theme);
}

/** Waits (briefly) for the card images in view to finish loading. */
const imagesIn = (page: Page) =>
  page
    .waitForFunction(
      () =>
        Array.from(document.images)
          .filter((i) => i.getBoundingClientRect().top < innerHeight * 2)
          .every((i) => i.complete),
      undefined,
      { timeout: 8_000 },
    )
    .catch(() => undefined);

/**
 * axe in both themes; screenshots at 390 and 768 as the screen really shows them (the top, and scrolled to the
 * end, with the bottom sheet over the page), and the whole page at 1440.
 */
async function review(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    // Colours transition for 0.15 s after a theme change; axe must see the settled ones.
    await page.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    for (const w of [390, 768, 1440]) {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : w === 768 ? 1024 : 1000 });
      await page.waitForTimeout(200);
      // Nothing sticks out sideways: the page is never wider than the screen.
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${name} at ${w} px`,
      ).toBeLessThanOrEqual(w);
      const base = `${SHOTS}/table-${name}-${w}-${theme}`;
      // No stray focus ring (the skip link) in the pictures.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      if (w === 1440) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(100);
        await imagesIn(page);
        await page.screenshot({ path: `${base}.png`, fullPage: true });
        continue;
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await imagesIn(page);
      await page.screenshot({ path: `${base}.png` });
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(150);
      await imagesIn(page);
      await page.screenshot({ path: `${base}-end.png` });
    }
  }
  // The widths between the pictures' (where the layout changes) get the same sideways check, once.
  for (const w of [600, 1100, 1250]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(150);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `${name} at ${w} px`,
    ).toBeLessThanOrEqual(w);
  }
  await setTheme(page, "dark");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function openTable(page: Page): Promise<void> {
  await page.goto(TABLE);
  await hydrated(page);
  await page.getByLabel("Your name").fill("Kami");
  await expect(page.getByRole("button", { name: "Create a table" })).toBeEnabled({ timeout: 15_000 });
  await page.getByRole("button", { name: "Create a table" }).click();
  await expect(page.getByTestId("lobby")).toBeVisible({ timeout: 15_000 });
}

const COMMANDERS = ["Sigarda", "Niv-Mizzet", "Meren", "Edgar"];

/** You play fixture deck `mine`; one bot per entry of `bots` (deck index, level). */
async function setUpGame(
  page: Page,
  mine = 0,
  bots: [number, string][] = [
    [1, "basic"],
    [2, "threat-aware"],
    [3, "random"],
  ],
): Promise<void> {
  await openTable(page);
  await page.locator("#mine-text").fill(deckText(mine));
  await expect(page.getByTestId("mine-verdict")).toContainText("Legal");
  await page.getByRole("button", { name: "Use this deck" }).click();
  await expect(page.getByTestId("lobby-seat-0")).toContainText(COMMANDERS[mine] as string);
  for (const [i, [deck, level]] of bots.entries()) {
    await page.locator("#bot-level").selectOption(level);
    await page.locator("#bot-text").fill(deckText(deck));
    await page.getByRole("button", { name: "Add bot" }).click();
    await expect(page.getByTestId(`lobby-seat-${i + 1}`)).toContainText("Legal");
  }
}

/**
 * Answers an effect decision screen (T-184: scry, search, "you may", modes, mana) the simple way: keep every
 * card on top, find nothing, say no, take the first mode, the first mana.
 */
async function answerEffect(page: Page): Promise<void> {
  const screen = page.getByTestId("effect-decision");
  const press = async (name: string | RegExp) => {
    const b = screen.getByRole("button", { name }).first();
    if (!(await b.isVisible().catch(() => false)) || !(await b.isEnabled().catch(() => false))) return false;
    await b.click({ timeout: 2_000 }).catch(() => undefined);
    return true;
  };
  if (
    await screen
      .getByTestId("look-top")
      .isVisible()
      .catch(() => false)
  ) {
    await press(/^Confirm:/);
  } else if (
    await screen
      .getByTestId("card-pick")
      .isVisible()
      .catch(() => false)
  ) {
    if (await press(/^(Find nothing|Take nothing)$/)) return;
    const need = Number(
      /\((\d+)(?: to \d+)?\)/.exec((await screen.getByTestId("chosen").textContent()) ?? "")?.[1] ?? 1,
    );
    const rows = screen.getByTestId("pick-list").getByRole("button");
    for (let i = 0; i < need; i++)
      await rows
        .nth(i)
        .click({ timeout: 2_000 })
        .catch(() => undefined);
    await screen
      .getByRole("button")
      .last()
      .click({ timeout: 2_000 })
      .catch(() => undefined);
  } else if (
    await screen
      .getByTestId("may-choice")
      .isVisible()
      .catch(() => false)
  ) {
    await screen
      .getByTestId("answer-no")
      .click({ timeout: 2_000 })
      .catch(() => undefined);
  } else if (
    await screen
      .getByTestId("mode-choice")
      .isVisible()
      .catch(() => false)
  ) {
    await screen
      .getByRole("checkbox")
      .or(screen.getByRole("radio"))
      .first()
      .check({ timeout: 2_000 })
      .catch(() => undefined);
    await press(/^Use /);
  } else if (
    await screen
      .getByTestId("mana-choice")
      .isVisible()
      .catch(() => false)
  ) {
    const syms = screen.getByRole("group").first().getByRole("button");
    const count = Number(/of (\d+) chosen/.exec((await screen.textContent()) ?? "")?.[1] ?? 1);
    for (let i = 0; i < count; i++)
      await syms
        .first()
        .click({ timeout: 2_000 })
        .catch(() => undefined);
    await press("Add the mana");
  }
}

/** Plays whatever the screen asks of the person, the simple way, until `done` says stop. */
async function play(
  page: Page,
  done: () => Promise<boolean>,
  budgetMs = 150_000,
  /** `done` declares attackers itself (the loop leaves the attack bar alone). */
  ownAttacks = false,
): Promise<void> {
  const end = Date.now() + budgetMs;
  const click = async (name: string | RegExp) => {
    const b = page.getByRole("button", { name }).first();
    if (await b.isVisible().catch(() => false)) {
      if (await b.isEnabled().catch(() => false)) {
        await b.click({ timeout: 2_000 }).catch(() => undefined);
        return true;
      }
    }
    return false;
  };
  while (!(await done())) {
    if (Date.now() > end) throw new Error("the game did not get there in time");
    if (
      await page
        .getByTestId("effect-decision")
        .isVisible()
        .catch(() => false)
    ) {
      await answerEffect(page);
      continue;
    }
    const dialog = page.getByRole("dialog");
    if (await dialog.isVisible().catch(() => false)) {
      const discard = dialog.getByRole("button", { name: /^Discard \d+ of (\d+)$/ });
      if (await discard.isVisible().catch(() => false)) {
        const need = Number(/of (\d+)/.exec((await discard.textContent()) ?? "")?.[1] ?? 1);
        const boxes = dialog.getByRole("checkbox");
        for (let i = 0; i < need; i++) await boxes.nth(i).check();
        await discard.click();
        continue;
      }
      for (const name of ["Use the suggestion", "Move to command zone", "Put on the stack", "Done", "Close"])
        if (await click(new RegExp(`^${name}$`))) break;
      continue;
    }
    if (await click("Keep this hand")) continue;
    if (await click("Continue")) continue;
    // A manual window: carry out nothing, just finish it.
    const manual = page.getByTestId("manual-window");
    if (await manual.isVisible().catch(() => false)) {
      await manual
        .getByRole("button", { name: "Done" })
        .click({ timeout: 2_000 })
        .catch(() => undefined);
      continue;
    }
    if (!ownAttacks && (await click(/^(No attacks|Attack with \d+)$/))) continue;
    if (await click("No blocks")) continue;
    if (await click("Decide")) continue;
    if (await click(/^Pass/)) continue;
    await page.waitForTimeout(100);
  }
}

const turnNumber = async (page: Page): Promise<number> => {
  const text = (await page.locator(".turn .n").allTextContents()).join(" ");
  return Number(/Turn (\d+)/.exec(text)?.[1] ?? 0);
};

test("one person and three bots play several turns; the host reloads and the game comes back", async ({
  page,
}) => {
  test.setTimeout(420_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Sigarda's list has creatures and Equipment: equipping (CR 702.6a) targets a creature on your side.
  await setUpGame(page);
  await review(page, "lobby");

  await page.getByRole("button", { name: "Start the game" }).click();
  await expect(page.getByTestId("setup")).toBeVisible({ timeout: 15_000 });
  await review(page, "mulligan");

  /*
   * The person first lets a hand grow past seven (a discard decision, CR 514.1), then asks to resolve something
   * by hand once, then plays greedily: a land and whatever can be cast, attacking with everything it can.
   */
  const seen = new Set<string>();
  const once = async (name: string, visible: Promise<boolean>) => {
    if (seen.has(name) || !(await visible.catch(() => false))) return false;
    seen.add(name);
    await review(page, name);
    return true;
  };
  let landTurn = -1;
  let targetTapped = false;
  /** A spell or ability being put together: targets on the table (once at phone width), then Cast or Cancel. */
  const finishBuilding = async () => {
    const building = page.getByTestId("building");
    if (await building.isVisible({ timeout: 800 }).catch(() => false)) {
      const go = building.getByRole("button", { name: /^(Cast|Activate)$/ });
      if (
        !targetTapped &&
        (await page
          .getByTestId("target-cue")
          .isVisible()
          .catch(() => false))
      ) {
        // On a phone, with the bottom sheet open: open an opponent that has targets, tap one on the table.
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.locator(".otabs")).toBeVisible();
        const strip = page.locator(".otabs button.target").first();
        if ((await strip.count()) > 0 && (await strip.getAttribute("aria-expanded")) !== "true")
          await strip.click();
        const target = page
          .locator(".tile.target, .perm.target, button.tgt:not([aria-pressed=true])")
          .filter({ visible: true })
          .first();
        if (await target.isVisible({ timeout: 2_000 }).catch(() => false)) {
          await target.click(); // fails if the sheet covers it
          await expect(page.getByTestId("target-cue")).toContainText("(1 chosen)");
          targetTapped = true;
        }
        await page.setViewportSize({ width: 1440, height: 1000 });
      }
      // Targets are tapped on the table, as a person would.
      const targets = page.locator(".tile.target, .perm.target");
      for (let t = 0; t < 4 && !(await go.isEnabled()) && (await targets.count()) > 0; t++)
        await targets.first().click();
      if (targetTapped) await once("cast", Promise.resolve(true));
      if (await go.isEnabled()) await go.click();
      else await building.getByRole("button", { name: "Cancel" }).click();
    }
  };
  await play(
    page,
    async () => {
      await once("decision", page.getByTestId("decision").isVisible());
      await once("manual", page.getByTestId("manual-window").isVisible());
      await once("stack", page.getByTestId("stack").isVisible());
      await once("blockers", page.getByTestId("blocking").isVisible());
      if (
        await page
          .getByTestId("attacking")
          .isVisible()
          .catch(() => false)
      ) {
        const able = page.getByTestId("my-battlefield").locator(".tile.can-attack");
        for (let i = 0; i < (await able.count()); i++) await able.nth(i).click();
        await once("attack", Promise.resolve(true));
        await page.getByRole("button", { name: /^(Attack with \d+|No attacks)$/ }).click();
      }
      const pass = page.getByRole("button", { name: /^Pass priority$/ });
      const yourMain = (await page.getByTestId("step").allTextContents()).some((t) => t.startsWith("Main"));
      const yourTurn = (await page.locator(".turn strong").allTextContents()).includes("Your turn");
      if (seen.has("decision") && yourTurn && yourMain && (await pass.isVisible().catch(() => false))) {
        if (
          !seen.has("manual") &&
          (await page.getByRole("button", { name: "Resolve manually" }).isVisible())
        ) {
          await page.getByRole("button", { name: "Resolve manually" }).click();
          await page.getByTestId("manual-window").waitFor({ timeout: 10_000 });
          await once("manual", Promise.resolve(true));
          return false;
        }
        const turn = await turnNumber(page);
        // The commander from the command zone first (CR 903.8), then the hand.
        const castable = page.locator(".cz .tile.castable, [data-testid=hand] .tile.castable");
        // Several plays in one main phase: a land, then spells while any can be cast.
        for (let k = 0; k < 4; k++) {
          let acted = false;
          if (!targetTapped) {
            // Abilities with targets on your permanents (Equip and the like, CR 602.2b).
            const mine = page.getByTestId("my-battlefield").getByTestId("card");
            for (let i = 0; i < (await mine.count()) && !acted; i++) {
              // A permanent may leave while the loop runs (a land sacrificed by the ability just used): its
              // place in the row is then gone, and the loop goes on instead of waiting for it.
              const opened = await mine
                .nth(i)
                .click({ timeout: 3_000 })
                .then(() => true)
                .catch(() => false);
              if (!opened) continue;
              const sheet = page.getByTestId("card-sheet");
              const ability = sheet
                .getByRole("button")
                .filter({ hasNotText: /Add|mana|Close|Choose what to tap/ })
                .filter({ hasText: /:/ });
              if ((await ability.count()) > 0 && (await ability.first().isEnabled())) {
                await ability.first().click();
                if (
                  await page
                    .getByTestId("building")
                    .isVisible({ timeout: 800 })
                    .catch(() => false)
                ) {
                  await finishBuilding();
                  acted = true;
                }
              } else await page.keyboard.press("Escape");
            }
          }
          for (let i = 0; i < (await castable.count()) && !acted; i++) {
            await castable.nth(i).click();
            const playBtn = page.getByRole("button", { name: /^Play / });
            const castBtn = page
              .getByTestId("card-sheet")
              .getByRole("button", { name: /^Cast / })
              .first();
            if (landTurn !== turn && (await playBtn.isVisible({ timeout: 800 }).catch(() => false))) {
              await playBtn.click();
              landTurn = turn;
              acted = true;
              break;
            }
            if (await castBtn.isEnabled({ timeout: 300 }).catch(() => false)) {
              await castBtn.click();
              await finishBuilding();
              acted = true;
              break;
            }
            await page.keyboard.press("Escape");
          }

          if (!acted) break;
          await page.waitForTimeout(300);
          if (!(await pass.isVisible().catch(() => false))) break;
        }
      }
      return (
        ((seen.has("attack") && targetTapped) || (await turnNumber(page)) >= 44) &&
        (await turnNumber(page)) >= 8
      );
    },
    300_000,
    true,
  );
  expect([...seen]).toEqual(expect.arrayContaining(["decision", "manual"]));
  // A spell's target was tapped on the table at phone width, with the bottom sheet open (CR 601.2c).
  expect(targetTapped).toBe(true);
  // The person played at least one land on the way (CR 305.1).
  expect(landTurn).toBeGreaterThan(0);
  // At 1440 x 900 your own side is on the screen: the opponents' boards are capped, not as tall as their permanents.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId("my-battlefield")).toBeInViewport();
  await expect(page.getByTestId("hand").getByRole("heading")).toBeInViewport();
  await page.setViewportSize({ width: 1440, height: 1000 });
  const before = await turnNumber(page);
  await review(page, "board");

  // The host reloads: the tab reopens its table and restores the game from IndexedDB; bots carry on.
  await page.reload();
  await hydrated(page);
  await expect(page.locator(".turn .n").first()).toBeVisible({ timeout: 20_000 });
  expect(await turnNumber(page)).toBeGreaterThanOrEqual(before);
  await play(page, async () => (await turnNumber(page)) >= before + 2);
});

test("conceding a two-player game ends it with a result for everyone", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setUpGame(page, 3, [[1, "basic"]]);
  await page.getByRole("button", { name: "Start the game" }).click();
  await play(page, async () => page.getByTestId("action-bar").isVisible());
  await page.getByText("More actions").click();
  await page.getByRole("button", { name: "Concede" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Concede" }).click();
  await expect(page.getByTestId("game-over")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("game-over")).toContainText(/Bot 2 \(basic\) won/);
  await review(page, "gameover");
});

test("phone and tablet: More actions opens over the table and the main button keeps its width", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await setUpGame(page, 3, [[1, "basic"]]);
  const start = page.getByRole("button", { name: "Start the game" });
  await start.scrollIntoViewIfNeeded();
  await start.click();
  const bar = page.getByTestId("action-bar");
  const pass = bar.getByRole("button", { name: /^Pass/ });
  // The game waits on you while your Pass button shows.
  await play(page, async () => pass.isVisible());
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
  ] as const) {
    await page.setViewportSize({ width, height });
    const summary = bar.locator("details.more > summary");
    await summary.click();
    const concede = bar.getByRole("button", { name: "Concede" });
    await expect(concede).toBeInViewport();
    expect((await pass.boundingBox())?.width ?? 0, `main button at ${width} px`).toBeGreaterThanOrEqual(120);
    // Still pressable: nothing covers it (a trial click checks what is under the pointer).
    await pass.click({ trial: true, timeout: 3_000 });
    await summary.click();
    await expect(concede).toBeHidden();
  }
});

test("1100 to 1440 px on a 900 px high screen: your hand is on the first screen", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1250, height: 900 });
  await setUpGame(page);
  await page.getByRole("button", { name: "Start the game" }).click();
  const hand = page.getByTestId("hand");
  await play(page, async () => hand.getByTestId("card").first().isVisible());
  for (const width of [1100, 1250, 1380, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    // The whole hand is on the first screen (a fan of full cards at the bottom edge of the table).
    const box = await hand.evaluate((e) => e.getBoundingClientRect());
    expect(box.top, `hand top at ${width} px`).toBeLessThan(900 - 150);
    expect(box.bottom, `hand bottom at ${width} px`).toBeLessThanOrEqual(900);
  }
});

test("a seat that conceded stays readable on everyone else's table (axe, both themes)", async ({
  context,
  page,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openTable(page);
  const link = await page.getByLabel("Invite link").inputValue();
  await page.locator("#mine-text").fill(deckText(0));
  await page.getByRole("button", { name: "Use this deck" }).click();
  const guest = await context.newPage();
  await guest.goto(link);
  await hydrated(guest);
  await guest.getByLabel("Your name").fill("Robin");
  await expect(guest.getByRole("button", { name: "Join the table" })).toBeEnabled({ timeout: 15_000 });
  await guest.getByRole("button", { name: "Join the table" }).click();
  await expect(guest.getByTestId("lobby")).toBeVisible({ timeout: 15_000 });
  await guest.locator("#mine-text").fill(deckText(1));
  await guest.getByRole("button", { name: "Use this deck" }).click();
  await expect(guest.getByTestId("lobby-seat-1")).toContainText("Legal");
  await guest.getByRole("button", { name: "I'm ready" }).click();
  await expect(page.getByTestId("lobby-seat-1")).toContainText("Ready");
  await page.locator("#bot-text").fill(deckText(2));
  await page.getByRole("button", { name: "Add bot" }).click();
  await page.getByRole("button", { name: "Start the game" }).click();
  // Whoever is asked keeps (the first player is not always the host, CR 103.5): the order does not matter.
  for (const end = Date.now() + 60_000; Date.now() < end; ) {
    const done = await Promise.all([page, guest].map((p) => p.getByTestId("action-bar").isVisible()));
    if (done.every(Boolean)) break;
    for (const p of [page, guest]) {
      const keep = p.getByRole("button", { name: "Keep this hand" });
      if ((await keep.isVisible()) && (await keep.isEnabled()))
        await keep.click({ timeout: 2_000 }).catch(() => undefined);
    }
    await page.waitForTimeout(250);
  }
  // The guest leaves the game (CR 104.3a); the host's table shows that seat as out.
  await expect(guest.getByTestId("action-bar")).toBeVisible({ timeout: 60_000 });
  await guest.getByText("More actions").click();
  await guest.getByRole("button", { name: "Concede" }).click();
  await guest.getByRole("dialog").getByRole("button", { name: "Concede" }).click();
  await expect(page.getByTestId("seat-1")).toContainText("conceded", { timeout: 15_000 });
  await review(page, "eliminated-seat");
});

test("keyboard: the hand, a card's actions and the log are reachable without a pointer", async ({ page }) => {
  test.setTimeout(120_000);
  await setUpGame(page);
  await page.getByRole("button", { name: "Start the game" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("setup")).toBeVisible({ timeout: 15_000 });
  const keep = page.getByRole("button", { name: "Keep this hand" });
  await keep.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("action-bar")).toBeVisible({ timeout: 60_000 });
  const first = page.getByTestId("hand").getByTestId("card").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("card-sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("card-sheet")).toHaveCount(0);
  // The dialog gives focus back to the card that opened it.
  await expect(first).toBeFocused();
  await page.getByRole("tab", { name: /Chat/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("textbox", { name: "Message" }).fill("gl hf");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-lines")).toContainText("gl hf");
});
test("states: the start screen explains the privacy, and a broken invite link says so", async ({ page }) => {
  await page.goto(TABLE);
  await hydrated(page);
  await expect(page.getByText(/see\s+your IP address/)).toBeVisible();
  await expect(page.getByText("This invite link is incomplete")).toHaveCount(0);
  await review(page, "start");
  await page.goto(`${TABLE}#r=abc`);
  await page.reload();
  await hydrated(page);
  await expect(page.getByText("This invite link is incomplete")).toBeVisible();
});

test("phone: after Start the opening hand is at the top, with Keep on screen and focused", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await setUpGame(page, 0, [[1, "basic"]]);
  const start = page.getByRole("button", { name: "Start the game" });
  await start.scrollIntoViewIfNeeded();
  await start.click();
  const keep = page.getByRole("button", { name: "Keep this hand" });
  await expect(keep).toBeInViewport({ timeout: 15_000 });
  await expect(keep).toBeFocused();
  // The whole hand fits on the screen.
  await expect(page.getByTestId("setup").getByTestId("card").last()).toBeInViewport();
});

test("a guest joins by link, plays from their own seat, reloads into it, and sees when the host is gone", async ({
  context,
  page,
}) => {
  test.setTimeout(120_000);
  await openTable(page);
  const link = await page.getByLabel("Invite link").inputValue();
  expect(new URL(link).hash).toMatch(/&h=[\w-]{87}$/);
  await page.locator("#mine-text").fill(deckText(0));
  await page.getByRole("button", { name: "Use this deck" }).click();

  const guest = await context.newPage();
  await guest.goto(link);
  await hydrated(guest);
  await guest.getByLabel("Your name").fill("Robin");
  await expect(guest.getByRole("button", { name: "Join the table" })).toBeEnabled({ timeout: 15_000 });
  await guest.getByRole("button", { name: "Join the table" }).click();
  await expect(guest.getByTestId("lobby")).toBeVisible({ timeout: 15_000 });
  await guest.locator("#mine-text").fill(deckText(1));
  await guest.getByRole("button", { name: "Use this deck" }).click();
  await expect(guest.getByTestId("lobby-seat-1")).toContainText("Legal");
  await guest.getByRole("button", { name: "I'm ready" }).click();
  await expect(page.getByTestId("lobby-seat-1")).toContainText("Ready");

  await page.locator("#bot-text").fill(deckText(2));
  await page.getByRole("button", { name: "Add bot" }).click();
  await page.getByRole("button", { name: "Start the game" }).click();
  await expect(guest.getByTestId("setup")).toBeVisible({ timeout: 15_000 });
  // CR 400.2: the guest sees seven cards of its own and only a count of the host's hand.
  await expect(guest.getByTestId("setup").getByTestId("card")).toHaveCount(7);
  await expect(guest.getByTestId("seat-0")).toContainText(/Hand\s*7/);

  // A reload keeps the seat: the stored token takes it back without asking.
  await guest.reload();
  await hydrated(guest);
  await expect(guest.getByTestId("setup")).toBeVisible({ timeout: 20_000 });
  await expect(guest.getByTestId("setup").getByTestId("card")).toHaveCount(7);

  // The host leaves: the guest is told, and nobody takes over.
  await page.close({ runBeforeUnload: true });
  await expect(guest.getByText("The host is gone")).toBeVisible({ timeout: 20_000 });
});
