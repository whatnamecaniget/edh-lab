import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { hydrated } from "./hydrated";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";
const TABLE = `${BASE}/lab/table/`;

/**
 * Stands in for the WebRTC adapter: pages of one browser context reach each other over a BroadcastChannel, so CI
 * never depends on public relays. The page only uses it when this global exists, which no link or peer can set.
 */
function fakeTransport(): void {
  Object.assign(window, {
    __podTableTransport: () => {
      const id = crypto.randomUUID();
      const messages = new Set<(message: unknown, from: string) => void>();
      const peers = new Set<(peer: string, change: "join" | "leave") => void>();
      let channel: BroadcastChannel | null = null;
      const announce = (peer: string, change: "join" | "leave") => {
        for (const handler of peers) handler(peer, change);
      };
      return {
        async join({ roomId, secret }: { roomId: string; secret: string }) {
          channel = new BroadcastChannel(`${roomId}.${secret}`);
          channel.onmessage = ({ data }) => {
            if (data.to && data.to !== id) return;
            if (data.kind === "msg") {
              for (const handler of messages) handler(data.body, data.from);
              return;
            }
            if (data.kind === "hello") channel?.postMessage({ kind: "welcome", from: id, to: data.from });
            announce(data.from, data.kind === "bye" ? "leave" : "join");
          };
          channel.postMessage({ kind: "hello", from: id });
        },
        async leave() {
          channel?.postMessage({ kind: "bye", from: id });
          channel?.close();
          channel = null;
        },
        send(body: unknown, to?: string) {
          channel?.postMessage({ kind: "msg", from: id, to, body });
        },
        onMessage(handler: (message: unknown, from: string) => void) {
          messages.add(handler);
          return () => messages.delete(handler);
        },
        onPeer(handler: (peer: string, change: "join" | "leave") => void) {
          peers.add(handler);
          return () => peers.delete(handler);
        },
      };
    },
  });
}

async function open(context: BrowserContext, url = TABLE): Promise<Page> {
  const page = await context.newPage();
  await page.goto(url);
  await hydrated(page);
  return page;
}

async function host(context: BrowserContext): Promise<{ page: Page; link: string }> {
  const page = await open(context);
  await page.getByRole("button", { name: "Create a table" }).click();
  const link = await page.getByLabel("Invite link").inputValue();
  return { page, link };
}

async function guest(context: BrowserContext, link: string): Promise<Page> {
  const page = await open(context, link);
  await page.getByRole("button", { name: "Join table" }).click();
  return page;
}

const status = (page: Page) => page.getByTestId("table-status");
const counter = (page: Page) => page.getByTestId("counter");

test.beforeEach(async ({ context }) => {
  await context.addInitScript(fakeTransport);
});

test("says who can see your IP address before anything connects", async ({ context }) => {
  const page = await open(context);
  await expect(page.getByText(/see your IP address/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Create a table" })).toBeVisible();
  await expect(page.getByTestId("table-status")).toHaveCount(0);
});

test("host and guest share a counter and chat over an invite link", async ({ context }) => {
  const a = await host(context);
  const url = new URL(a.link);
  expect(url.search).toBe("");
  expect(url.hash).toMatch(/^#r=[\w-]{22}&k=[\w-]{43}$/);
  expect(a.page.url()).toBe(a.link);

  const b = await guest(context, a.link);
  await expect(status(b)).toContainText("Connected");
  await expect(status(a.page)).toContainText("2 of 4");

  await b.getByRole("button", { name: "Add one" }).click();
  await expect(counter(a.page)).toHaveText("1");
  await a.page.getByRole("button", { name: "Add one" }).click();
  await expect(counter(b)).toHaveText("2");

  await a.page.getByRole("textbox", { name: "Message" }).fill("<img src=x> good luck");
  await a.page.getByRole("textbox", { name: "Message" }).press("Enter");
  const log = b.getByRole("log");
  await expect(log).toContainText("<img src=x> good luck");
  await expect(log.locator("img")).toHaveCount(0);

  await a.page.getByRole("button", { name: "Leave table" }).click();
  await expect(status(b)).toContainText("The host left");
});

test("the host keeps the table after a reload", async ({ context }) => {
  const a = await host(context);
  await a.page.reload();
  await hydrated(a.page);
  await expect(a.page.getByRole("button", { name: "Reopen your table" })).toBeVisible();
});

test("a fifth player is told the table is full", async ({ context }) => {
  const a = await host(context);
  for (let i = 0; i < 3; i++) await expect(status(await guest(context, a.link))).toContainText("Connected");
  await expect(status(a.page)).toContainText("4 of 4");
  await expect(status(await guest(context, a.link))).toContainText("already has 4 players");
});

test("a connection that never happens says so and offers a retry", async ({ context }) => {
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(`${TABLE}#r=${"a".repeat(22)}&k=${"b".repeat(43)}`);
  await hydrated(page);
  await page.getByRole("button", { name: "Join table" }).click();
  await expect(status(page)).toContainText("Connecting");
  await expect(page.getByRole("button", { name: "Add one" })).toHaveCount(0);
  await page.clock.fastForward(31_000);
  await expect(page.getByRole("alert")).toContainText("Could not connect");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(status(page)).toContainText("Connecting");
});

test("an incomplete invite link is reported", async ({ context }) => {
  const page = await open(context, `${TABLE}#r=abc`);
  await expect(page.getByRole("alert")).toContainText("incomplete");
});

test("the WebRTC library is only fetched once someone connects on this route", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "block" });
  // No fake here: with WebRTC removed the real adapter loads, refuses, and nothing leaves the machine.
  await context.addInitScript(() => Reflect.deleteProperty(window, "RTCPeerConnection"));
  const page = await context.newPage();
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.url().endsWith(".js")) bodies.push(r.text().catch(() => ""));
  });
  const fetched = async () => (await Promise.all(bodies)).some((body) => body.includes("pod-table-v1"));

  for (const path of ["/", "/lab/", "/pod/", "/lab/table/"]) {
    await page.goto(`${BASE}${path}`);
    await hydrated(page);
    await page.waitForLoadState("networkidle");
  }
  expect(await fetched()).toBe(false);
  await page.getByRole("button", { name: "Create a table" }).click();
  await expect(page.getByRole("alert")).toContainText("Could not start the connection");
  expect(await fetched()).toBe(true);
  await context.close();
});

for (const theme of ["dark", "light"] as const) {
  test(`table page: axe and screenshots (${theme})`, async ({ context }) => {
    mkdirSync(SHOTS, { recursive: true });
    await context.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    const check = async (page: Page, name: string) => {
      await page.waitForTimeout(400);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.screenshot({ path: `${SHOTS}/table-${name}-${width}-${theme}.png`, fullPage: true });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        const spilled = await page.evaluate(
          () =>
            [...document.querySelectorAll(".panel *")].filter((el) => {
              const panel = el.closest(".panel");
              if (!panel || el.closest("[role=log]")) return false;
              return el.getBoundingClientRect().right > panel.getBoundingClientRect().right + 0.5;
            }).length,
        );
        expect(spilled).toBe(0);
      }
    };

    const lobby = await open(context);
    await check(lobby, "lobby");
    const a = await host(context);
    await check(a.page, "waiting");
    const b = await guest(context, a.link);
    await a.page.getByRole("textbox", { name: "Message" }).fill("Can you hear me?");
    await a.page.getByRole("textbox", { name: "Message" }).press("Enter");
    await b.getByRole("textbox", { name: "Message" }).fill("Loud and clear. Kitchen table next week?");
    await b.getByRole("textbox", { name: "Message" }).press("Enter");
    await b.getByRole("button", { name: "Add one" }).click();
    await expect(counter(a.page)).toHaveText("1");
    await check(a.page, "connected");

    const lost = await context.newPage();
    await lost.clock.install();
    await lost.goto(`${TABLE}#r=${"a".repeat(22)}&k=${"b".repeat(43)}`);
    await hydrated(lost);
    await lost.getByRole("button", { name: "Join table" }).click();
    await lost.clock.fastForward(31_000);
    await expect(lost.getByRole("alert")).toBeVisible();
    await lost.clock.runFor(1000);
    await check(lost, "failed");
  });
}
