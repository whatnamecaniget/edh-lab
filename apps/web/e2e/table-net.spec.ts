import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { hydrated } from "./hydrated";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";
/** The T-140 connection test; the table itself (T-142) is one level up, see table.spec.ts. */
const TABLE = `${BASE}/lab/table/check/`;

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
        async join({ roomId, secret, turn }: { roomId: string; secret: string; turn?: unknown }) {
          // What the page asked the transport to use as a relay.
          Object.assign(window, { __podTableTurn: turn });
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

// Made-up relay and login, shaped like what the dashboard copies. No real login belongs in the repo.
const paste = (host: string, user = "test-user") => `iceServers: [
      { urls: "stun:stun.${host}:80" },
      { urls: "turn:${host}:80", username: "${user}", credential: "test-pass" },
      { urls: "turns:${host}:443?transport=tcp", username: "${user}", credential: "test-pass" },
  ],`;
const relay = (host: string, user = "test-user") => [
  { urls: [`turn:${host}:80`, `turns:${host}:443?transport=tcp`], username: user, credential: "test-pass" },
];
const joinedWith = (page: Page) =>
  page.evaluate(() => (window as Window & { __podTableTurn?: unknown }).__podTableTurn);
const relayState = (page: Page) => page.getByTestId("relay-state");
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("pod-table-turn"));

async function saveRelay(page: Page, text = paste("relay.example.test")): Promise<void> {
  await page.getByText(/^(Add your relay|Replace the relay)$/).click();
  await page.getByLabel("Relay ICE servers").fill(text);
  await page.getByRole("button", { name: "Save relay" }).click();
}

/** Stands in for the browser's connection during "Check relay", so no test talks to a relay. */
function fakeGathering(types: string[]): void {
  window.RTCPeerConnection = class {
    onicecandidate: ((event: unknown) => void) | null = null;
    createDataChannel() {}
    async createOffer() {
      return {};
    }
    async setLocalDescription() {
      for (const type of types)
        this.onicecandidate?.({ candidate: { candidate: `candidate:1 typ ${type}` } });
      this.onicecandidate?.({ candidate: null });
    }
    close() {}
  } as unknown as typeof RTCPeerConnection;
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

test("a saved relay stays in this browser, travels in the invite link and can be removed", async ({
  context,
  browser,
}) => {
  const page = await open(context);
  await expect(relayState(page)).toContainText("No relay set");
  await saveRelay(page, "not a relay");
  await expect(page.getByRole("alert")).toContainText("Could not read that");
  await page.getByLabel("Relay ICE servers").fill(paste("relay.example.test"));
  await page.getByRole("button", { name: "Save relay" }).click();
  await expect(relayState(page)).toContainText("Relay set: relay.example.test");
  expect(await page.content()).not.toContain("test-pass");
  await page.reload();
  await hydrated(page);
  await expect(relayState(page)).toContainText("Relay set");
  await expect(page.getByText(/may pass through the relay provider/)).toBeVisible();
  await expect(page.getByText(/use the relay's quota/)).toBeVisible();

  await page.getByRole("button", { name: "Create a table" }).click();
  const link = await page.getByLabel("Invite link").inputValue();
  expect(new URL(link).search).toBe("");
  expect(new URL(link).hash).toMatch(/^#r=[\w-]{22}&k=[\w-]{43}&t=[\w-]+$/);
  expect(await joinedWith(page)).toEqual(relay("relay.example.test"));

  // A friend on another machine: nothing saved, nothing to set up.
  const away = await browser.newContext();
  await away.addInitScript(fakeTransport);
  const friend = await open(away, link);
  await expect(relayState(friend)).toContainText("This invite brings the host's relay");
  await expect(friend.getByText(/may pass through the relay provider/)).toBeVisible();
  await friend.getByRole("button", { name: "Join table" }).click();
  expect(await joinedWith(friend)).toEqual(relay("relay.example.test"));
  expect(await stored(friend)).toBeNull();
  await away.close();

  await page.getByRole("button", { name: "Leave table" }).click();
  await page.getByRole("button", { name: "Remove relay" }).click();
  await expect(relayState(page)).toContainText("No relay set");
  expect(await stored(page)).toBeNull();
  await page.getByRole("button", { name: "Reopen your table" }).click();
  await expect(page.getByLabel("Invite link")).toHaveValue(link.split("&t=")[0] ?? "");
  expect(await joinedWith(page)).toBeUndefined();
});

test("a guest's own relay is neither overwritten nor shared", async ({ context, browser }) => {
  const away = await browser.newContext();
  await away.addInitScript(fakeTransport);
  const owner = await open(away);
  await saveRelay(owner, paste("host.example.test", "host-user"));
  await owner.getByRole("button", { name: "Create a table" }).click();
  const link = await owner.getByLabel("Invite link").inputValue();
  await away.close();

  const own = await open(context);
  await saveRelay(own, paste("mine.example.test", "my-user"));
  const before = await stored(own);

  // A link with the host's relay: use it, keep ours.
  await own.goto(link);
  await hydrated(own);
  await own.getByRole("button", { name: "Join table" }).click();
  await expect(status(own)).toContainText("Connecting");
  expect(await joinedWith(own)).toEqual(relay("host.example.test", "host-user"));
  expect(await stored(own)).toBe(before);

  // A link without one: ours helps us connect, and stays out of the link.
  const plain = link.split("&t=")[0] ?? "";
  const hostPage = await open(context, plain);
  await hostPage.evaluate(() => localStorage.removeItem("pod-table-turn"));
  await hostPage.evaluate((value) => localStorage.setItem("pod-table-turn", value ?? ""), before);
  await hostPage.getByRole("button", { name: "Join table" }).click();
  expect(await joinedWith(hostPage)).toEqual(relay("mine.example.test", "my-user"));
  expect(hostPage.url()).toBe(plain);
});

test("a damaged relay part is ignored and the table still joins", async ({ context }) => {
  const a = await host(context);
  for (const extra of ["&t=%%%", `&t=${"A".repeat(20_000)}`]) {
    const b = await open(context, `${a.link}${extra}`);
    await expect(relayState(b)).toContainText("No relay set");
    await b.getByRole("button", { name: "Join table" }).click();
    await expect(status(b)).toContainText("Connected");
    expect(await joinedWith(b)).toBeUndefined();
    await b.close();
  }
});

test("check relay says in plain words whether the relay answered", async ({ context }) => {
  for (const [types, words] of [
    [["relay"], "The relay works"],
    [["host", "srflx"], "gave no relay address"],
  ] as const) {
    const page = await context.newPage();
    await page.addInitScript(fakeGathering, [...types]);
    await page.goto(TABLE);
    await hydrated(page);
    await page.evaluate(() => localStorage.removeItem("pod-table-turn"));
    await page.reload();
    await hydrated(page);
    await expect(page.getByRole("button", { name: "Check relay" })).toHaveCount(0);
    await saveRelay(page);
    await page.getByRole("button", { name: "Check relay" }).click();
    await expect(page.getByTestId("relay-check")).toContainText(words);
    await page.close();
  }
});

test("a relay the browser refuses is shown as not used", async ({ context }) => {
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.RTCPeerConnection = class {
      constructor() {
        throw new SyntaxError("bad ICE server");
      }
    } as unknown as typeof RTCPeerConnection;
  });
  await page.clock.install();
  await page.goto(`${TABLE}#r=${"a".repeat(22)}&k=${"b".repeat(43)}`);
  await hydrated(page);
  await saveRelay(page);
  await expect(relayState(page)).toContainText("is not used");
  await expect(relayState(page)).not.toContainText("Relay set");
  await expect(page.getByRole("button", { name: "Check relay" })).toHaveCount(0);
  await expect(page.getByText(/may pass through the relay provider/)).toHaveCount(0);
  await page.getByRole("button", { name: "Join table" }).click();
  expect(await joinedWith(page)).toBeUndefined();
  await page.clock.fastForward(31_000);
  await expect(page.getByRole("alert")).toContainText("refuses the relay");
});

test("a failed connection suggests a relay only when none is set", async ({ context }) => {
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(`${TABLE}#r=${"a".repeat(22)}&k=${"b".repeat(43)}`);
  await hydrated(page);
  await page.getByRole("button", { name: "Join table" }).click();
  await page.clock.fastForward(31_000);
  await expect(page.getByRole("alert")).toContainText("No relay is set");
  await page.getByRole("button", { name: "Leave table" }).click();
  await saveRelay(page);
  await page.getByRole("button", { name: "Join table" }).click();
  await page.clock.fastForward(31_000);
  await expect(page.getByRole("alert")).toContainText("Could not connect");
  await expect(page.getByRole("alert")).not.toContainText("No relay is set");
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

  for (const path of ["/", "/lab/", "/pod/", "/lab/table/", "/lab/table/check/"]) {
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
      // A scrolled page would put the sticky header in the middle of a full-page shot.
      await page.evaluate(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        scrollTo(0, 0);
      });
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
    await lobby.getByText("Add your relay").click();
    await lobby.getByLabel("Relay ICE servers").fill("hello");
    await lobby.getByRole("button", { name: "Save relay" }).click();
    await check(lobby, "relay-bad-paste");
    await lobby.getByLabel("Relay ICE servers").fill(paste("global.relay.example.test"));
    await lobby.getByRole("button", { name: "Save relay" }).click();
    await expect(relayState(lobby)).toContainText("Relay set");
    await check(lobby, "relay-set");
    await lobby.getByRole("button", { name: "Create a table" }).click();
    const withRelay = await lobby.getByLabel("Invite link").inputValue();
    await check(lobby, "relay-waiting");
    await lobby.getByRole("button", { name: "Leave table" }).click();
    await lobby.getByRole("button", { name: "Remove relay" }).click();
    const invited = await open(context, withRelay);
    await check(invited, "relay-invited");
    await invited.close();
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
