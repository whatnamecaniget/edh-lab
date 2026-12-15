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
        body: gz(name === "cards.json.gz" ? fixture.cards : []),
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

/** Screenshots at the three widths in both themes, and axe in both themes. */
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
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 1000 });
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${SHOTS}/table-${name}-${w}-${theme}.png`, fullPage: true });
    }
  }
  await setTheme(page, "dark");
  await page.setViewportSize({ width: 1440, height: 1000 });
}

async function openTable(page: Page): Promise<void> {
  await page.goto(TABLE);
  await hydrated(page);
  await page.getByLabel("Your name").fill("Kami");
  await expect(page.getByRole("button", { name: "Create a table" })).toBeEnabled({ timeout: 15_000 });
  await page.getByRole("button", { name: "Create a table" }).click();
  await expect(page.getByTestId("lobby")).toBeVisible({ timeout: 15_000 });
}

async function setUpGame(page: Page): Promise<void> {
  await openTable(page);
  await page.locator("#mine-text").fill(deckText(0));
  await expect(page.getByTestId("mine-verdict")).toContainText("Legal");
  await page.getByRole("button", { name: "Use this deck" }).click();
  await expect(page.getByTestId("lobby-seat-0")).toContainText("Sigarda");
  const levels = ["basic", "threat-aware", "random"];
  for (let i = 1; i <= 3; i++) {
    await page.locator("#bot-level").selectOption(levels[i - 1] as string);
    await page.locator("#bot-text").fill(deckText(i));
    await page.getByRole("button", { name: "Add bot" }).click();
    await expect(page.getByTestId(`lobby-seat-${i}`)).toContainText("Legal");
  }
}

/** Plays whatever the screen asks of the person, the simple way, until `done` says stop. */
async function play(page: Page, done: () => Promise<boolean>, budgetMs = 150_000): Promise<void> {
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
    if (await click("No attacks")) continue;
    if (await click("No blocks")) continue;
    if (await click("Decide")) continue;
    if (await click(/^Pass/)) continue;
    await page.waitForTimeout(100);
  }
}

const turnNumber = async (page: Page): Promise<number> => {
  const text =
    (await page
      .locator(".turn .n")
      .first()
      .textContent()
      .catch(() => "")) ?? "";
  return Number(/Turn (\d+)/.exec(text)?.[1] ?? 0);
};

test("one person and three bots play several turns; the host reloads and the game comes back", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setUpGame(page);
  await review(page, "lobby");

  await page.getByRole("button", { name: "Start the game" }).click();
  await expect(page.getByTestId("setup")).toBeVisible({ timeout: 15_000 });
  await review(page, "mulligan");

  // Play a land and a spell when the screen offers them; review the states the game passes through.
  let landPlayed = false;
  let cast = false;
  const seen = new Set<string>();
  const once = async (name: string, visible: Promise<boolean>) => {
    if (seen.has(name) || !(await visible.catch(() => false))) return;
    seen.add(name);
    await review(page, name);
  };
  await play(page, async () => {
    await once("manual", page.getByTestId("manual-window").isVisible());
    await once("attack", page.getByTestId("attacking").isVisible());
    await once("stack", page.getByTestId("stack").isVisible());
    if (
      await page
        .getByRole("button", { name: /^Pass priority$/ })
        .isVisible()
        .catch(() => false)
    ) {
      const castable = page.getByTestId("hand").locator(".tile.castable");
      for (let i = 0; i < (await castable.count()) && !(landPlayed && cast); i++) {
        await castable.nth(i).click();
        const playBtn = page.getByRole("button", { name: /^Play / });
        const castBtn = page.getByRole("button", { name: /^Cast / }).first();
        if (!landPlayed && (await playBtn.isVisible({ timeout: 1_000 }).catch(() => false))) {
          await playBtn.click();
          landPlayed = true;
          break;
        }
        if (landPlayed && !cast && (await castBtn.isEnabled({ timeout: 500 }).catch(() => false))) {
          await castBtn.click();
          const building = page.getByTestId("building");
          if (await building.isVisible({ timeout: 1_000 }).catch(() => false)) {
            for (const chip of await building.locator("fieldset .chip").all()) {
              if (!(await building.getByRole("button", { name: /^Cast$/ }).isEnabled())) await chip.click();
            }
            await review(page, "cast");
            const go = building.getByRole("button", { name: /^Cast$/ });
            if (await go.isEnabled()) await go.click();
            else await building.getByRole("button", { name: "Cancel" }).click();
          }
          cast = true;
          break;
        }
        await page.keyboard.press("Escape");
      }
    }
    return (await turnNumber(page)) >= 8;
  });
  expect(landPlayed).toBe(true);
  await expect(page.getByTestId("my-battlefield")).not.toContainText("Your battlefield is empty");
  await expect(page.getByTestId("game-log")).toContainText(/Kami|Bot|plays|casts/);
  const before = await turnNumber(page);
  await review(page, "board");

  // The host reloads: the tab reopens its table and restores the game from IndexedDB; bots carry on.
  await page.reload();
  await hydrated(page);
  await expect(page.locator(".turn .n").first()).toBeVisible({ timeout: 20_000 });
  expect(await turnNumber(page)).toBeGreaterThanOrEqual(before);
  await play(page, async () => (await turnNumber(page)) >= before + 2);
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
  await page.getByRole("tab", { name: /Chat/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("textbox", { name: "Message" }).fill("gl hf");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-lines")).toContainText("gl hf");
});

test("states: a broken invite link says so, and the start screen explains the privacy", async ({ page }) => {
  await page.goto(`${TABLE}#r=abc`);
  await hydrated(page);
  await expect(page.getByText("This invite link is incomplete")).toBeVisible();
  await expect(page.getByText(/see\s+your IP address/)).toBeVisible();
  await review(page, "start");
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
