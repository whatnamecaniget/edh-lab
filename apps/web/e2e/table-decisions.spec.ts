/**
 * T-184 decision screens: scry, surveil, "you may", library search and modes, reached in a real game.
 *
 * The game is real until the decision: one person and a bot start a table through the lobby, keep their
 * hands, and the host's save (IndexedDB) is then replaced by the same game rigged to the spot (the engine's own
 * moves, `rig.ts`): the cards in hand and on the battlefield, the top of the library, the spell cast and
 * resolved up to its first question. The tab reloads, the host restores that game, and the screen under test
 * asks. Everything after that goes through the screen and the engine: answers are checked in the host's save.
 * Card data: the engine's real fixture decks (core's test/engine/fixtures/decks.json).
 */
import { mkdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { engine } from "@edh-lab/core";
import { expect, type Page, test } from "@playwright/test";
import { atDecision, passUntil, setText } from "../src/lib/table/engine/rig";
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
    .waitForFunction(() => Array.from(document.images).every((i) => i.complete), undefined, {
      timeout: 8_000,
    })
    .catch(() => undefined);

/**
 * axe in both themes; screenshots at 390, 768 and 1440 (the open screen over the table, as a player sees it).
 * With nothing to look at but the screen itself, the pictures are the viewport.
 */
async function review(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    await page.waitForTimeout(400);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    for (const w of [390, 768, 1440]) {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : w === 768 ? 1024 : 900 });
      await page.waitForTimeout(200);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await imagesIn(page);
      await page.screenshot({ path: `${SHOTS}/decision-${name}-${w}-${theme}.png` });
    }
  }
  await setTheme(page, "dark");
  await page.setViewportSize({ width: 1440, height: 900 });
}

type Json = Record<string, unknown>;
interface Save {
  roomId: string;
  game: Json;
  savedAt: number;
  [k: string]: unknown;
}

/** The host's saved games (IndexedDB `edh-lab-table`, the host store's own database). */
const readSaves = (page: Page): Promise<Save[]> =>
  page.evaluate(
    () =>
      new Promise<Save[]>((resolve, reject) => {
        const open = indexedDB.open("edh-lab-table");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const all = db.transaction("games", "readonly").objectStore("games").getAll();
          all.onsuccess = () => {
            db.close();
            resolve(all.result as Save[]);
          };
          all.onerror = () => reject(all.error);
        };
      }),
  );

const writeSave = (page: Page, save: Save): Promise<void> =>
  page.evaluate(
    (s) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("edh-lab-table");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("games", "readwrite");
          tx.objectStore("games").put(s);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    save,
  );

/** The engine state in the host's latest save. */
const stateOf = async (page: Page): Promise<engine.GameState> =>
  ((await readSaves(page))[0] as Save).game as unknown as engine.GameState;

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

/** Starts a game against one bot (Sigarda's deck: no triggers on your spells) and keeps the opening hands. */
async function startGame(page: Page, mine: number): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setUpGame(page, mine, [[0, "basic"]]);
  await page.getByRole("button", { name: "Start the game" }).click();
  await page.getByRole("button", { name: "Keep this hand" }).click({ timeout: 20_000 });
  await expect(page.getByTestId("action-bar")).toBeVisible({ timeout: 60_000 });
}

/** Replaces the host's save with the game rigged by `rigged`, reloads, and waits for the decision screen. */
async function reachDecision(page: Page, mine: number, rigged: (s: engine.GameState) => engine.GameState) {
  await startGame(page, mine);
  const url = page.url();
  const [save] = await readSaves(page);
  if (!save) throw new Error("the host saved nothing");
  const next = rigged(save.game as unknown as engine.GameState);
  // Away from the app, so the running host cannot save over it.
  await page.goto(`${BASE}/favicon.svg`);
  await writeSave(page, { ...save, game: JSON.parse(JSON.stringify(next)) as Json, savedAt: Date.now() });
  await page.goto(url);
  await hydrated(page);
  await expect(page.getByTestId("effect-decision")).toBeVisible({ timeout: 30_000 });
}

/** Waits until the host has saved a state that `ok` accepts (the answer went through the engine). */
async function savedWhere(page: Page, ok: (s: engine.GameState) => boolean): Promise<engine.GameState> {
  let last: engine.GameState | undefined;
  await expect
    .poll(
      async () => {
        last = await stateOf(page);
        return ok(last);
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  return last as engine.GameState;
}

type Obj = { face: { name: string }; tapped?: boolean };
const zone = (s: engine.GameState, name: string, seat = 0): Obj[] => {
  const zones = (s.table.players[seat]?.zones ?? {}) as unknown as Record<string, Obj[]>;
  return zones[name] ?? [];
};
const names = (s: engine.GameState, z: string) => zone(s, z).map((c) => c.face.name);
const dialog = (page: Page) => page.getByTestId("effect-decision");

test("CR 701.22a: scry 2 lists both cards, reorders with buttons and sends one to the bottom", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await reachDecision(page, 1, (s) =>
    atDecision(s, {
      hand: ["Preordain"],
      battlefield: ["Island"],
      top: ["Opt", "Ponder"],
      cast: "Preordain",
    }),
  );
  const look = page.getByTestId("look-top");
  await expect(dialog(page).getByRole("heading", { name: "Scry 2" })).toBeVisible();
  await expect(dialog(page).getByTestId("decision-cr")).toHaveText("Rule 701.22a");
  const top = page.getByTestId("pile-top").getByRole("listitem");
  await expect(top).toHaveCount(2);
  await expect(top.nth(0)).toContainText("Opt");
  await expect(top.nth(1)).toContainText("Ponder");
  await review(page, "scry");

  // By keyboard: the focus stays on the card that moved.
  await look.getByRole("button", { name: "Move Opt later" }).focus();
  await page.keyboard.press("Enter");
  await expect(top.nth(0)).toContainText("Ponder");
  await expect(page.getByTestId("look-said")).toHaveText(/Opt is now 2nd of 2/);
  await expect(look.getByRole("button", { name: "Move Opt earlier" })).toBeFocused();

  await look.getByRole("button", { name: "To bottom: Ponder" }).click();
  await expect(page.getByTestId("pile-out")).toContainText("Ponder");
  await expect(top).toHaveCount(1);
  await review(page, "scry-moved");
  await dialog(page).getByRole("button", { name: "Confirm: 1 on top, 1 to the bottom" }).click();
  await expect(dialog(page)).toBeHidden();

  // Opt stayed on top and was drawn; Ponder is the bottom card of the library.
  const s = await savedWhere(page, (x) => names(x, "hand").includes("Opt"));
  expect(zone(s, "library").at(-1)?.face.name).toBe("Ponder");
});

test("CR 701.25a: surveil puts a card into the graveyard and keeps the other on top", async ({ page }) => {
  test.setTimeout(180_000);
  await reachDecision(page, 1, (s) =>
    atDecision(setText(s, "Opt", "Scry 1", "Surveil 4"), {
      hand: ["Opt"],
      battlefield: ["Island"],
      top: ["Ponder", "Preordain", "Rhystic Study", "Mystical Tutor"],
      cast: "Opt",
    }),
  );
  await expect(dialog(page).getByRole("heading", { name: "Surveil 4" })).toBeVisible();
  await expect(dialog(page).getByTestId("decision-cr")).toHaveText("Rule 701.25a");
  await review(page, "surveil");
  await page.getByRole("button", { name: "To graveyard: Ponder" }).click();
  await expect(page.getByTestId("pile-out")).toContainText("Ponder");
  await dialog(page).getByRole("button", { name: "Confirm: 3 on top, 1 to the graveyard" }).click();
  await expect(dialog(page)).toBeHidden();
  const s = await savedWhere(page, (x) => names(x, "graveyard").includes("Ponder"));
  // Preordain stayed on top and was drawn by Opt.
  expect(names(s, "hand")).toContain("Preordain");
});

test("CR 608.2d, 701.23b: a you-may search asks first, then lists the basic lands and puts one onto the battlefield", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await reachDecision(page, 2, (s) =>
    atDecision(s, {
      hand: ["Solemn Simulacrum"],
      battlefield: ["Forest", "Forest", "Forest", "Forest", "Forest"],
      cast: "Solemn Simulacrum",
    }),
  );
  const may = page.getByTestId("may-choice");
  await expect(dialog(page).getByRole("heading", { name: "Solemn Simulacrum: you may" })).toBeVisible();
  await expect(dialog(page).getByTestId("decision-cr")).toHaveText("Rule 608.2d");
  // The card's own words, with its name for "~" and the choice marked.
  await expect(may.getByTestId("decision-quote")).toContainText(
    "When Solemn Simulacrum enters, you may search your library",
  );
  await expect(may.locator(".may").first()).toContainText("you may search your library");
  await review(page, "may");
  await may.getByTestId("answer-yes").click();
  const pick = page.getByTestId("card-pick");
  await expect(dialog(page).getByRole("heading", { name: "Search your library" })).toBeVisible();
  await expect(dialog(page).getByTestId("decision-cr")).toHaveText("Rule 701.23a");
  await expect(pick.getByTestId("match-count")).toContainText(/\d+ cards in your library match/);
  await expect(page.getByText("You may find no card, even if some match (CR 701.23b).")).toBeVisible();
  await review(page, "search-basic");
  await pick.getByTestId("pick-list").locator("li", { hasText: "Swamp" }).getByRole("button").first().click();
  await dialog(page).getByRole("button", { name: "Put Swamp onto the battlefield" }).click();
  await expect(dialog(page)).toBeHidden();
  const s = await savedWhere(page, (x) => names(x, "battlefield").includes("Swamp"));
  expect(zone(s, "battlefield").find((c) => c.face.name === "Swamp")?.tapped).toBe(true);
});

test("CR 701.23d: Demonic Tutor lists the whole library, counts and filters it, must find a card, and takes the chosen one", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await reachDecision(page, 2, (s) =>
    atDecision(s, { hand: ["Demonic Tutor"], battlefield: ["Swamp", "Swamp"], cast: "Demonic Tutor" }),
  );
  const pick = page.getByTestId("card-pick");
  const count = pick.getByTestId("match-count");
  await expect(count).toContainText(/\d+ cards in your library match/);
  const library = zone(await stateOf(page), "library").length;
  await expect(count).toContainText(`${library} cards in your library match`);
  await expect(pick.getByText("Only you can see your library.")).toBeVisible();
  // A search for "a card" names no quality: it must find one (CR 701.23d), so there is no way to find nothing.
  await expect(pick.getByTestId("find-note")).toContainText(
    "must find a card, as long as the library has them (CR 701.23d)",
  );
  await expect(dialog(page).getByRole("button", { name: "Find nothing" })).toHaveCount(0);
  await expect(dialog(page).getByRole("button", { name: "Choose a card" })).toBeDisabled();
  await review(page, "search-all");

  await pick.getByTestId("pick-filter").fill("sol ring");
  await expect(count).toContainText("1 shown");
  await expect(pick.getByTestId("pick-list").getByRole("listitem")).toHaveCount(1);
  await pick.getByTestId("pick-filter").fill("zzzz");
  await expect(pick.getByTestId("no-match")).toBeVisible();
  await pick.getByTestId("pick-filter").fill("");
  await pick.getByRole("button", { name: /^Land \d+$/ }).click();
  await expect(count).toContainText(/\d+ shown/);
  await pick.getByRole("button", { name: /^Land \d+$/ }).click();
  await pick.getByTestId("pick-filter").fill("sol ring");
  await pick.getByTestId("pick-list").getByRole("button").first().click();
  await expect(pick.getByTestId("chosen")).toContainText("Sol Ring");
  await review(page, "search-chosen");
  await dialog(page).getByRole("button", { name: "Take Sol Ring" }).click();
  await expect(dialog(page)).toBeHidden();
  const s = await savedWhere(page, (x) => names(x, "hand").includes("Sol Ring"));
  expect(zone(s, "library").length).toBe(library - 1);
});

test("CR 701.23b: a search for a stated quality may find nothing, even when cards match", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await reachDecision(page, 2, (s) =>
    atDecision(s, {
      hand: ["Solemn Simulacrum"],
      battlefield: ["Forest", "Forest", "Forest", "Forest", "Forest"],
      cast: "Solemn Simulacrum",
    }),
  );
  await page.getByTestId("answer-yes").click();
  await expect(page.getByTestId("find-note")).toContainText(
    "You may find no card, even if some match (CR 701.23b).",
  );
  const before = await stateOf(page);
  await dialog(page).getByRole("button", { name: "Find nothing" }).click();
  await expect(dialog(page)).toBeHidden();
  const s = await savedWhere(
    page,
    (x) => x.decisions.length === 0 && names(x, "battlefield").includes("Solemn Simulacrum"),
  );
  expect(names(s, "battlefield").filter((n) => n === "Forest" || n === "Swamp").length).toBe(
    names(before, "battlefield").filter((n) => n === "Forest" || n === "Swamp").length,
  );
});

const OPT =
  "Scry 1. (Look at the top card of your library. You may put that card on the bottom.)\nDraw a card.";
/** Opt with other words, for the screens the fixtures have no card for. */
const opt = (text: string) => (s: engine.GameState) => setText(s, "Opt", OPT, text);

test("CR 608.2d: look at the top three and take one: the cards lie in library order, the rest go to the bottom", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await reachDecision(page, 1, (s) =>
    atDecision(
      opt(
        "Look at the top three cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order.",
      )(s),
      {
        hand: ["Opt"],
        battlefield: ["Island"],
        top: ["Rhystic Study", "Ponder", "Preordain"],
        cast: "Opt",
      },
    ),
  );
  const pick = page.getByTestId("card-pick");
  await expect(
    dialog(page).getByRole("heading", { name: "Look at the top 3 cards of your library" }),
  ).toBeVisible();
  await expect(dialog(page).getByTestId("decision-cr")).toHaveText("Rule 608.2d");
  // Library order (top first), not alphabetical.
  const rows = pick.getByTestId("pick-list").getByRole("listitem");
  await expect(rows.nth(0)).toContainText("Rhystic Study");
  await expect(rows.nth(1)).toContainText("Ponder");
  await expect(rows.nth(2)).toContainText("Preordain");
  await expect(pick.getByTestId("rest-note")).toContainText(
    "to the bottom of your library, in the order shown",
  );
  await expect(pick.getByTestId("chosen")).toContainText("(1)");
  await expect(dialog(page).getByRole("button", { name: /^(Find|Take) nothing$/ })).toHaveCount(0);
  await review(page, "dig");
  await rows.nth(2).getByRole("button").first().click();
  await dialog(page).getByRole("button", { name: "Take Preordain" }).click();
  await expect(dialog(page)).toBeHidden();
  const s = await savedWhere(page, (x) => names(x, "hand").includes("Preordain"));
  expect(
    zone(s, "library")
      .slice(-2)
      .map((c) => c.face.name),
  ).toEqual(["Rhystic Study", "Ponder"]);
});

test("CR 118.12a: an unless-you-pay screen starts on the safe answer, Escape returns to Decide, paying taps the lands", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await reachDecision(page, 1, (s) =>
    atDecision(opt("Draw two cards unless you pay {1}.")(s), {
      hand: ["Opt"],
      battlefield: ["Island", "Island"],
      cast: "Opt",
    }),
  );
  const may = page.getByTestId("may-choice");
  await expect(may).toHaveAttribute("data-type", "unless");
  await expect(dialog(page).getByTestId("decision-cr")).toHaveText("Rule 118.12a");
  // A stray Enter must not pay: the keyboard starts on "Don't pay".
  await expect(page.getByTestId("answer-no")).toBeFocused();
  await review(page, "unless");
  // Escape: the screen closes, the decision stays, and the focus goes to the Decide button.
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByTestId("decision-pending").getByRole("button", { name: "Decide" })).toBeFocused();
  await page.getByRole("button", { name: "Decide" }).click();
  await may.getByTestId("answer-yes").click();
  await expect(dialog(page)).toBeHidden();
  const s = await savedWhere(
    page,
    (x) => x.decisions.length === 0 && zone(x, "battlefield").every((c) => c.tapped),
  );
  expect(zone(s, "battlefield").length).toBe(2);
});

test("CR 118.12a: when the cost can't be paid the screen says so and only declining is possible", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await reachDecision(page, 1, (s) =>
    atDecision(opt("Draw two cards unless you pay {1}.")(s), {
      hand: ["Opt"],
      battlefield: ["Island"],
      cast: "Opt",
    }),
  );
  await expect(page.getByTestId("cant-pay")).toBeVisible();
  await expect(page.getByTestId("answer-yes")).toBeDisabled();
  await review(page, "unless-cant");
  const before = names(await stateOf(page), "hand").length;
  await page.getByTestId("answer-no").click();
  const s = await savedWhere(page, (x) => names(x, "hand").length === before + 2);
  expect(s.decisions).toEqual([]);
});

test("CR 106.1: a mana choice takes one tap per mana and adds it to the pool", async ({ page }) => {
  test.setTimeout(180_000);
  await reachDecision(page, 1, (s) =>
    atDecision(opt("Add two mana in any combination of colors.")(s), {
      hand: ["Opt"],
      battlefield: ["Island"],
      cast: "Opt",
    }),
  );
  const mana = page.getByTestId("mana-choice");
  await expect(dialog(page).getByTestId("decision-cr")).toHaveText("Rule 106.1");
  const add = dialog(page).getByRole("button", { name: "Add the mana" });
  await expect(add).toBeDisabled();
  await review(page, "mana");
  await mana.getByRole("button", { name: "Add G" }).click();
  await mana.getByRole("button", { name: "Add G" }).click();
  await expect(mana.getByRole("button", { name: "Add U" })).toBeDisabled();
  await expect(mana.getByTestId("mana-picked")).toBeVisible();
  await add.click();
  await expect(dialog(page)).toBeHidden();
  const s = await savedWhere(page, (x) => x.decisions.length === 0);
  expect(engine.viewForSeat(s, 0).pools[0]).toBe("{G}{G}");
});

test("CR 700.2a: a modal trigger asks for one or more modes, each with its own text", async ({ page }) => {
  test.setTimeout(180_000);
  await reachDecision(page, 2, (s) =>
    passUntil(
      atDecision(
        setText(
          s,
          "Black Market Connections",
          "At the beginning of your first main phase",
          "At the beginning of your end step",
        ),
        { hand: [], battlefield: ["Black Market Connections", "Forest"] },
      ),
      (x) => x.decisions.some((d) => d.seat === 0),
    ),
  );
  const modes = page.getByTestId("mode-choice");
  await expect(
    dialog(page).getByRole("heading", { name: "Black Market Connections: choose 1-3" }),
  ).toBeVisible();
  await expect(dialog(page).getByTestId("decision-cr")).toHaveText("Rule 700.2a");
  await expect(modes.getByRole("checkbox")).toHaveCount(3);
  const use = dialog(page).getByRole("button", { name: /^(Choose a mode|Use (this mode|\d modes))$/ });
  await expect(use).toBeDisabled();
  await review(page, "modes");
  await modes.getByRole("checkbox", { name: /Sell Contraband/ }).check();
  await modes.getByRole("checkbox", { name: /Buy Information/ }).check();
  await expect(use).toHaveText("Use 2 modes");
  await use.click();
  await expect(dialog(page)).toBeHidden();
  // The engine took the modes: the first chosen one is now carried out by hand (its ability-word prefix isn't automated yet).
  const s = await savedWhere(page, (x) =>
    x.decisions.some(
      (d) => d.kind === "manual" && d.text.includes("Sell Contraband — Create a Treasure token"),
    ),
  );
  expect(s.decisions.some((d) => d.kind === "effect")).toBe(false);
});
