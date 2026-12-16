/**
 * T-190 four-player table: the Arena-style board with four seats and a busy battlefield, and its motion.
 * A real game is started through the host session (a friend joins by link, two bots fill the table); the page
 * then draws a prepared board on top of it through the test-only `__podTableView` hook, so 8+ permanents per
 * seat, an attack, a block, a target and a seat that is out are on screen in seconds instead of forty turns.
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

type SceneCard = { oid: string; name: string };
type SceneDeck = {
  basics: SceneCard[];
  lands: SceneCard[];
  creatures: SceneCard[];
  rocks: SceneCard[];
  spells: SceneCard[];
};

/** What each fixture deck puts on the prepared board. */
const sceneDecks: SceneDeck[] = fixture.decks.map((d) => {
  const cards = [...new Set(d.cards)]
    .map((n) => (fixture.cards as unknown as (SceneCard & { type: string })[]).find((c) => c.name === n))
    .filter((c): c is SceneCard & { type: string } => !!c);
  const pick = (test: (type: string) => boolean) =>
    cards.filter((c) => test(c.type)).map(({ oid, name }) => ({ oid, name }));
  return {
    basics: pick((t) => /^Basic Land/.test(t)),
    lands: pick((t) => /Land/.test(t) && !/Basic|Creature/.test(t)),
    creatures: pick((t) => /Creature/.test(t)),
    rocks: pick((t) => /^Artifact(?! Creature)/.test(t)),
    spells: pick((t) => /Instant|Sorcery/.test(t)),
  };
});

/** An Aura of the fixtures, to enchant a token with. */
const sceneAura = (() => {
  const c = (fixture.cards as unknown as (SceneCard & { type: string })[]).find((x) => /Aura/.test(x.type));
  if (!c) throw new Error("no Aura in the fixtures");
  return { oid: c.oid, name: c.name };
})();

/**
 * Defines `__podTableView`: while `__scene.on` is set, every view is replaced by the same started game with a
 * busy battlefield for every seat. The other fields of `__scene` stage what the tests look at.
 */
function sceneInit({ decks, aura }: { decks: SceneDeck[]; aura: SceneCard }): void {
  // biome-ignore lint/suspicious/noExplicitAny: the view is rebuilt as plain data in the page
  type V = any;
  const w = window as V;
  w.__scene = { on: false };
  let frozen: V = null;
  w.__podTableView = (view: V): V => {
    const s = w.__scene;
    if (!s.on) return view;
    if (!frozen) frozen = structuredClone(view);
    const v = structuredClone(frozen);
    const n = v.table.players.length;
    const you = v.you;
    const attacker = (you + 1) % n;
    const other = n > 2 ? (you + 2) % n : attacker;
    const ids: Record<number, { creatures: number[] }> = {};
    for (const p of v.table.players) {
      const d = decks[p.seat % decks.length] as SceneDeck;
      const base = 90000 + p.seat * 1000;
      const mk = (id: number, c: SceneCard, over: Record<string, unknown> = {}) => ({
        id,
        owner: p.seat,
        controller: p.seat,
        face: { oracleId: c.oid, name: c.name },
        token: false,
        commander: null,
        tapped: false,
        faceDown: false,
        counters: {},
        attachedTo: null,
        ...over,
      });
      const [a, b] = [d.basics[0] as SceneCard, (d.basics[1] ?? d.basics[0]) as SceneCard];
      const lands = [
        ...[0, 1, 2, 3, 4].map((i) => mk(base + i, a)),
        ...[5, 6].map((i) => mk(base + i, a, { tapped: true })),
        ...[7, 8, 9].map((i) => mk(base + i, b)),
        mk(base + 10, d.lands[0] as SceneCard),
        mk(base + 11, d.lands[1] as SceneCard, { tapped: true }),
      ];
      const dead: number[] = s.dead?.[p.seat] ?? [];
      const creatures = d.creatures
        .slice(0, 4 + (s.extra?.[p.seat] ?? 0))
        .map((c, i) =>
          mk(base + 100 + i, c, {
            ...(i === 1 ? { counters: { "+1/+1": 2 } } : {}),
            ...(i === 3 ? { tapped: true } : {}),
            ...(s.damage?.[p.seat]?.[i] ? { counters: { damage: s.damage[p.seat][i] } } : {}),
          }),
        )
        .filter((_, i) => !dead.includes(i));
      const soldier = { oid: "token:Soldier", name: "Soldier" };
      const tokens = [0, 1, 2].map((i) => mk(base + 200 + i, soldier, { token: true }));
      // `mix`: the first opponent's tokens are not all alike: one is enchanted, one has a counter, one is yours.
      const mixed =
        s.mix && p.seat === attacker
          ? [
              mk(base + 700, aura, { attachedTo: base + 200 }),
              mk(base + 203, soldier, { token: true, counters: { "+1/+1": 1 } }),
              mk(base + 204, soldier, { token: true, controller: you }),
            ]
          : [];
      const rocks = [
        mk(base + 300, d.rocks[0] as SceneCard, { tapped: true }),
        mk(base + 301, d.rocks[1] as SceneCard),
      ];
      const out = (s.out ?? []).includes(p.seat);
      p.battlefield = out ? [] : [...lands, ...creatures, ...tokens, ...mixed, ...rocks];
      if (s.spectator) p.hand = { count: p.hand.count, cards: null };
      p.graveyard = [
        ...d.spells.slice(0, 3).map((c, i) => mk(base + 400 + i, c)),
        // A creature that died is a new object in the graveyard (CR 400.7).
        ...dead.map((i) => mk(base + 500 + i, d.creatures[i] as SceneCard)),
      ];
      p.exile = [];
      p.life = (s.life ?? [34, 40, 12, 27])[p.seat] ?? 40;
      p.counters = p.seat === other ? { poison: 3 } : {};
      p.commanderDamage = v.table.players.map((_: V, from: number) =>
        p.seat === you && from === attacker ? [16] : p.seat === other && from === you ? [5] : [0],
      );
      ids[p.seat] = { creatures: creatures.map((c) => c.id) };
    }
    const mine = ids[you]?.creatures ?? [];
    const theirs = ids[attacker]?.creatures ?? [];
    v.turn = {
      number: s.turn ?? 12,
      active: s.active ?? attacker,
      phase: "combat",
      step: s.attack === false ? "main" : "declareBlockers",
      priority: s.priority ?? you,
      landsPlayed: 1,
      extra: false,
    };
    v.combat =
      s.attack === false || (s.out ?? []).includes(attacker)
        ? null
        : {
            attacks: [
              { card: theirs[0], target: { player: you } },
              { card: theirs[1], target: { player: you } },
              ...(n > 3 ? [{ card: theirs[2], target: { player: (you + 3) % n } }] : []),
            ],
            blocks: [{ card: mine[0], attackers: [theirs[0]] }],
            firstStrikeDealers: [],
            pendingStep: null,
          };
    // The stack: one spell with a target (or `stackTall` of them, the newest on top with the target).
    const spells = (decks[other % decks.length] as SceneDeck).spells;
    const count = s.stack === false ? 0 : (s.stackTall ?? 1);
    const onStack = Array.from({ length: count }, (_, i) => {
      const spell = spells[i % spells.length] as SceneCard;
      return {
        id: 90000 + other * 1000 + 600 + i,
        owner: other,
        controller: other,
        face: { oracleId: spell.oid, name: spell.name },
        token: false,
        commander: null,
        tapped: false,
        faceDown: false,
        counters: {},
        attachedTo: null,
      };
    });
    v.table.stack = onStack;
    v.stack = onStack.map((card, i) => ({
      id: `s${900 + i}`,
      resolving: false,
      kind: "spell",
      controller: other,
      name: card.face.name,
      text: "",
      card,
      source: card.id,
      targets: i === onStack.length - 1 ? { t0: [{ card: mine[1] }] } : {},
      x: 0,
    }));
    v.decisions = [];
    v.left = v.table.players.map((p: V) =>
      (s.out ?? []).includes(p.seat) ? { reason: "life", turn: 11, cr: "104.3b" } : null,
    );
    if (s.over) {
      v.phase = "ended";
      v.result = { winner: you, reason: "The last player left in the game wins (CR 104.2a)." };
      v.legal = null;
    }
    // No rules: the table's actions are open for the whole game (CR does not apply; cards move by hand).
    if (s.manual) v.ruleMode = "off";
    // Someone who only watches: no seat, no hand, nothing to do.
    if (s.spectator) {
      v.you = -1;
      v.table.you = -1;
      v.legal = null;
    }
    return v;
  };
}

async function setTheme(page: Page, theme: "dark" | "light"): Promise<void> {
  await page.evaluate((t) => {
    localStorage.setItem("edh-theme", t);
    document.documentElement.dataset.theme = t;
  }, theme);
  // Colours transition for 0.15 s after a theme change.
  await page.waitForTimeout(350);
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

/** The outermost elements whose right edge is past the screen's (none when the page fits). */
const sticksOut = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    if (document.documentElement.scrollWidth <= innerWidth) return [];
    const out: string[] = [];
    const walk = (el: Element): void => {
      for (const child of el.children) {
        const before = out.length;
        walk(child);
        const r = child.getBoundingClientRect();
        if (out.length === before && r.width > 0 && r.right > innerWidth + 1)
          out.push(
            `${child.tagName.toLowerCase()}.${[...child.classList].join(".")} right ${Math.round(r.right)}`,
          );
      }
    };
    walk(document.body);
    return out.slice(0, 6);
  });

/** A picture of the screen as it is, for the visual review. */
async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(SHOTS, { recursive: true });
  await imagesIn(page);
  await page.screenshot({ path: `${SHOTS}/table-4p-${name}.png` });
}

/** Changes what the prepared board shows and draws it. */
async function scene(page: Page, change: Record<string, unknown>): Promise<void> {
  await page.evaluate((c) => {
    // biome-ignore lint/suspicious/noExplicitAny: test globals
    const w = window as any;
    Object.assign(w.__scene, c);
    w.__podTableRedraw();
  }, change);
}

async function openTable(page: Page): Promise<void> {
  await page.goto(TABLE);
  await hydrated(page);
  await page.getByLabel("Your name").fill("Kami");
  await expect(page.getByRole("button", { name: "Create a table" })).toBeEnabled({ timeout: 15_000 });
  await page.getByRole("button", { name: "Create a table" }).click();
  await expect(page.getByTestId("lobby")).toBeVisible({ timeout: 15_000 });
}

/** Whoever is asked keeps (CR 103.5), until every page shows its actions. */
async function keepAll(pages: Page[]): Promise<void> {
  for (const end = Date.now() + 60_000; Date.now() < end; ) {
    const done = await Promise.all(pages.map((p) => p.getByTestId("action-bar").isVisible()));
    if (done.every(Boolean)) return;
    for (const p of pages) {
      const keep = p.getByRole("button", { name: "Keep this hand" });
      if ((await keep.isVisible()) && (await keep.isEnabled()))
        await keep.click({ timeout: 2_000 }).catch(() => undefined);
    }
    await pages[0]?.waitForTimeout(200);
  }
  throw new Error("the game did not start in time");
}

/** You and bots (three unless told otherwise), started, with the prepared board drawn. */
async function botTable(page: Page, bots = 3): Promise<void> {
  await openTable(page);
  await page.locator("#mine-text").fill(deckText(0));
  await expect(page.getByTestId("mine-verdict")).toContainText("Legal");
  await page.getByRole("button", { name: "Use this deck" }).click();
  for (const [i, level] of ["basic", "threat-aware", "random"].slice(0, bots).entries()) {
    await page.locator("#bot-level").selectOption(level);
    await page.locator("#bot-text").fill(deckText(i + 1));
    await page.getByRole("button", { name: "Add bot" }).click();
    await expect(page.getByTestId(`lobby-seat-${i + 1}`)).toContainText("Legal");
  }
  await page.getByRole("button", { name: "Start the game" }).click();
  await keepAll([page]);
  await scene(page, { on: true });
  await expect(page.getByTestId("my-battlefield").getByTestId("card").first()).toBeVisible();
}

const WIDTHS = [
  [390, 844],
  [768, 1024],
  [1100, 900],
  [1440, 900],
] as const;

test.beforeEach(async ({ context }) => {
  await context.addInitScript(sceneInit, { decks: sceneDecks, aura: sceneAura });
});

/**
 * Watches what moves on the page from now on: every property an animation or one of the board's transitions
 * touches, the cards that flew in, the permanents whose tile animated out, how far a watched card moved, how a
 * line was drawn, and how many animations ran at all.
 */
async function watchMotion(page: Page): Promise<void> {
  await page.evaluate(() => {
    const m = {
      moved: new Set<string>(),
      flown: new Set<string>(),
      left: new Set<string>(),
      lunge: 0,
      line: 1,
      ghost: 999,
      started: 0,
      running: 0,
      watch: "",
    };
    Object.assign(window, { __m: m });
    const real = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, frames, options) {
      const duration = typeof options === "number" ? options : Number(options?.duration ?? 0);
      if (duration > 0) m.started += 1;
      return real.call(this, frames, options);
    } as typeof real;
    new MutationObserver((records) => {
      for (const r of records)
        for (const n of r.addedNodes)
          if (n instanceof HTMLElement && n.dataset.testid === "fx-ghost") {
            m.flown.add(n.dataset.fly ?? "");
            m.ghost = Math.min(m.ghost, n.offsetWidth);
          }
    }).observe(document.body, { childList: true });
    const board = ".mat, .mat *, [data-testid=fx-lines] *, .otabs *, [data-testid=stack] *";
    const note = () => {
      const all = document.getAnimations();
      m.running = Math.max(m.running, all.length);
      for (const a of all) {
        const effect = a.effect as KeyframeEffect | null;
        const target = effect?.target;
        if (!effect || !target) continue;
        if (a instanceof CSSTransition) {
          // The board's own transitions (a shared button's hover colours are not the table's motion).
          if (target.matches(board) && !target.closest(".btn")) m.moved.add(a.transitionProperty);
          continue;
        }
        for (const k of effect.getKeyframes()) for (const p of Object.keys(k)) m.moved.add(p);
        // A permanent's place in its row, on its way out.
        if (target.matches("li"))
          for (const c of target.querySelectorAll("[data-card]"))
            m.left.add(c.getAttribute("data-card") ?? "");
      }
      const watched = m.watch ? document.querySelector(`[data-card="${m.watch}"]`) : null;
      if (watched)
        m.lunge = Math.max(m.lunge, Math.abs(new DOMMatrix(getComputedStyle(watched).transform).m42));
      for (const g of document.querySelectorAll("[data-testid=fx-lines] g[data-tone=attack]"))
        m.line = Math.min(m.line, new DOMMatrix(getComputedStyle(g).transform).a);
      requestAnimationFrame(note);
    };
    note();
  });
}

type Motion = {
  moved: string[];
  flown: string[];
  left: string[];
  lunge: number;
  line: number;
  ghost: number;
  started: number;
  running: number;
};
const motion = (page: Page): Promise<Motion> =>
  page.evaluate(() => {
    const m = (window as unknown as { __m: Record<string, unknown> }).__m;
    return {
      ...m,
      moved: [...(m.moved as Set<string>)],
      flown: [...(m.flown as Set<string>)],
      left: [...(m.left as Set<string>)],
    } as unknown as Motion;
  });

/** axe: nothing serious or critical. */
async function axeClean(page: Page, where: string): Promise<void> {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect
    .soft(
      bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      `axe ${where}`,
    )
    .toEqual([]);
}

test("four seats with a busy board: everyone is on one screen, piles count, a friend is told from the bots", async ({
  context,
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTable(page);
  const link = await page.getByLabel("Invite link").inputValue();
  await page.locator("#mine-text").fill(deckText(0));
  await page.getByRole("button", { name: "Use this deck" }).click();
  // A friend joins by link and takes seat 2; two bots fill the table.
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
  for (const [i, level] of ["basic", "threat-aware"].entries()) {
    await page.locator("#bot-level").selectOption(level);
    await page.locator("#bot-text").fill(deckText(i + 2));
    await page.getByRole("button", { name: "Add bot" }).click();
    await expect(page.getByTestId(`lobby-seat-${i + 2}`)).toContainText("Legal");
  }
  await page.getByRole("button", { name: "Start the game" }).click();
  await keepAll([page, guest]);
  await scene(page, { on: true });
  await expect(page.getByTestId("my-battlefield").getByTestId("card").first()).toBeVisible();

  // A person's medallion is round and says how they are connected; a bot's is an octagon and says its level.
  await expect(page.getByTestId("medallion-1")).toHaveClass(/human/);
  await expect(page.getByTestId("seat-1")).toContainText("Connected");
  await expect(page.getByTestId("medallion-2")).toHaveClass(/bot/);
  await expect(page.getByTestId("seat-2")).toContainText("Bot, medium");
  await expect(page.getByTestId("seat-3")).toContainText("Bot, hard");
  // The numbers on a nameplate: hand, library, poison, commander damage received per commander (CR 903.10a).
  await expect(page.getByTestId("seat-1")).toContainText(/Hand\s*7/);
  await expect(page.getByTestId("seat-2")).toContainText(/Poison\s*3/);
  await expect(page.getByTestId("seat-2")).toContainText(/From Sigarda\s*5/);
  await expect(page.locator(".mine .plate")).toContainText(/From Niv-Mizzet\s*16/);
  // The piles of a seat are buttons that say what they are and how many cards they hold.
  await expect(page.getByTestId("seat-1").getByRole("button", { name: "Graveyard 3" })).toBeVisible();
  await expect(page.getByTestId("seat-1").getByRole("button", { name: "Exile 0" })).toBeVisible();
  await expect(page.getByTestId("seat-1").getByRole("button", { name: "Command zone no tax" })).toBeVisible();
  for (const seat of [1, 2, 3]) {
    const field = page.getByTestId(`battlefield-${seat}`);
    // Behind: four land piles (seven of one basic, two of them tapped) and two artifacts; in front: four
    // creatures and the pile of tokens.
    await expect(field.locator(".back .count").first()).toHaveText(/^x7/);
    await expect(field.locator(".back .some").first()).toHaveText("2");
    await expect(field.locator(".back").getByTestId("opp-card")).toHaveCount(6);
    await expect(field.locator(".front").getByTestId("opp-card")).toHaveCount(5);
    await expect(field.locator(".front .count")).toHaveText("x3");
  }
  await expect(page.getByTestId("my-battlefield").locator(".lands .count").first()).toHaveText("x5");
  // The active player is lit, the player with priority (you) is marked and named in the middle of the table,
  // attackers and targets have their lines.
  await expect(page.getByTestId("medallion-1")).toHaveClass(/active/);
  await expect(page.getByTestId("medallion-0")).toHaveClass(/priority/);
  await expect(page.getByTestId("medallion-0")).toHaveClass(/waiting/);
  await expect(page.getByTestId("waiting-on")).toHaveText("Your move");
  const lines = page.getByTestId("fx-lines");
  await expect(lines.locator("g[data-tone=attack]")).toHaveCount(3);
  await expect(lines.locator("g[data-tone=block]")).toHaveCount(1);
  await expect(lines.locator("g[data-tone=target]")).toHaveCount(1);

  mkdirSync(SHOTS, { recursive: true });
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    for (const [width, height] of WIDTHS) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(700);
      // Nothing sticks out sideways (the message names what does).
      expect.soft(await sticksOut(page), `sideways at ${width} px`).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `sideways at ${width} px`,
      ).toBeLessThanOrEqual(width);
      if (width >= 1100) {
        // All four boards on one screen: every medallion, your battlefield and your whole hand, no scrolling.
        for (const seat of [0, 1, 2, 3])
          await expect
            .soft(page.getByTestId(`medallion-${seat}`), `seat ${seat} at ${width}`)
            .toBeInViewport({ ratio: 1 });
        for (const seat of [1, 2, 3])
          await expect
            .soft(page.getByTestId(`battlefield-${seat}`), `board ${seat} at ${width}`)
            .toBeInViewport({ ratio: 1 });
        await expect.soft(page.getByTestId("my-battlefield")).toBeInViewport({ ratio: 1 });
        const hand = await page.getByTestId("hand").evaluate((e) => e.getBoundingClientRect());
        expect.soft(hand.top, `hand top at ${width}`).toBeLessThan(height - 150);
        expect.soft(hand.bottom, `hand bottom at ${width}`).toBeLessThanOrEqual(height);
        expect
          .soft(await page.evaluate(() => document.documentElement.scrollHeight), `no scroll at ${width}`)
          .toBeLessThanOrEqual(height);
        await expect.soft(page.getByTestId("action-bar")).toBeInViewport({ ratio: 1 });
        // A mouse picks from a fan of overlapping cards.
        await expect(page.getByTestId("hand")).toHaveAttribute("data-hand", "fan");
        // An opponent's permanent grows with its column (about 64 px at 1100, 84 px at 1440), and no pile's
        // button cuts its words.
        // Every opponent permanent, lands included, is at least 64 px wide at 1100 and 80 px at 1440.
        const narrowest = await page.evaluate(() =>
          Math.min(
            ...[...document.querySelectorAll("[data-testid=opp-card]")].map(
              (e) => e.getBoundingClientRect().width,
            ),
          ),
        );
        expect
          .soft(narrowest, `narrowest opponent tile at ${width}`)
          .toBeGreaterThanOrEqual(width >= 1440 ? 80 : 64);
        // The piles say what they are: in words where there is room (1440), otherwise above the pile under
        // the pointer or the keyboard focus (1100).
        const pile = page.getByTestId("seat-1").getByRole("button", { name: "Graveyard 3" });
        if (width >= 1440) await expect.soft(pile.locator(".w")).toBeInViewport();
        else {
          await pile.hover();
          await expect
            .poll(() =>
              pile.evaluate((e) => {
                const tip = getComputedStyle(e, "::after");
                return `${tip.content} ${tip.opacity}`;
              }),
            )
            .toBe('"Graveyard" 1');
          await page.mouse.move(0, 0);
        }
        expect
          .soft(
            await page.evaluate(() =>
              [...document.querySelectorAll(".opp .zones button")]
                .filter((b) => {
                  // Its sign, its name where it is written out, its count: all inside the pill.
                  const box = b.getBoundingClientRect();
                  return [...b.querySelectorAll("svg, .c, .roomy .w")].some((part) => {
                    const r = part.getBoundingClientRect();
                    return r.width > 2 && (r.left < box.left - 1 || r.right > box.right + 1);
                  });
                })
                .map((b) => b.textContent),
            ),
            `cut pile buttons at ${width}`,
          )
          .toEqual([]);
      } else {
        // Opponents fold to a summary row that says who is a person and who a bot; your side and your hand
        // are on the first screen.
        const chips = page.locator(".otabs button");
        await expect(chips).toHaveCount(3);
        await expect(chips.nth(0)).toContainText("Connected");
        await expect(chips.nth(1)).toContainText("Bot, medium");
        await expect(page.getByTestId("seat-1")).toHaveCount(0);
        const top = await page.getByTestId("my-battlefield").evaluate((e) => e.getBoundingClientRect().top);
        if (width === 768) {
          expect.soft(top, `your side at ${width}`).toBeLessThan(height * 0.6);
          const hand = await page.getByTestId("hand").evaluate((e) => e.getBoundingClientRect().top);
          expect.soft(hand, "hand at 768").toBeLessThan(height - 120);
        } else {
          // Phone: a row of whole cards to swipe, docked right above the actions whatever the board holds.
          await expect(page.getByTestId("hand")).toHaveAttribute("data-hand", "row");
          // The strip shows the top of each card (its name and art); the rest runs off its lower edge.
          await expect
            .soft(page.getByTestId("hand").getByTestId("card").first())
            .toBeInViewport({ ratio: 0.5 });
          const hand = await page.getByTestId("hand").boundingBox();
          const bar = await page.getByTestId("action-bar").boundingBox();
          expect
            .soft((hand?.y ?? 0) + (hand?.height ?? 0), "hand above the actions")
            .toBeLessThanOrEqual((bar?.y ?? 0) + 1);
          await page.getByTestId("hand").getByTestId("card").first().click({ trial: true, timeout: 3_000 });
          await page.evaluate(() => window.scrollTo(0, 0));
          // The hand is a thin strip, the stack one line: your lands (right under your nameplate) and a row
          // of your creatures show above the hand, with a spell on the stack.
          expect.soft(hand?.height ?? 999, "docked hand height").toBeLessThanOrEqual(76);
          const stackBox = await page.getByTestId("stack").boundingBox();
          expect.soft(stackBox?.height ?? 999, "stack height on a phone").toBeLessThanOrEqual(70);
          const dock = await page.getByTestId("hand").boundingBox();
          const lands = await page.getByTestId("my-battlefield").locator(".lands").boundingBox();
          expect
            .soft((lands?.y ?? 999) + (lands?.height ?? 0), "your lands above the docked hand")
            .toBeLessThanOrEqual((dock?.y ?? 0) + 1);
          expect
            .soft(
              (dock?.y ?? 0) - ((lands?.y ?? 0) + (lands?.height ?? 0)),
              "room for creatures above the hand",
            )
            .toBeGreaterThanOrEqual(90);
        }
      }
      await axeClean(page, `at ${width} ${theme}`);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await imagesIn(page);
      await page.screenshot({ path: `${SHOTS}/table-4p-busy-${width}-${theme}.png` });
      if (width < 1100) {
        // An opponent's side opens under the row.
        await page.locator(".otabs button").first().click();
        await expect(page.getByTestId("seat-1")).toBeVisible();
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${SHOTS}/table-4p-busy-open-${width}-${theme}.png`, fullPage: true });
        await page.locator(".otabs button").first().click();
      }
    }
  }

  // A tall stack scrolls inside the side column, takes the keyboard, and leaves the actions on the screen.
  await page.setViewportSize({ width: 1440, height: 900 });
  await scene(page, { stackTall: 6 });
  const stack = page.getByTestId("stack").locator("ol");
  await expect(stack.locator("> li")).toHaveCount(6);
  expect(await stack.evaluate((e) => e.scrollHeight > e.clientHeight + 4)).toBe(true);
  await expect(stack).toHaveAttribute("tabindex", "0");
  await expect(page.getByTestId("action-bar")).toBeInViewport({ ratio: 1 });
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    await axeClean(page, `with a tall stack, ${theme}`);
  }
  // The log keeps about three lines beside a tall stack, also on a shorter screen.
  for (const [width, height] of [
    [1440, 900],
    [1100, 900],
    [1100, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const log = await page.getByTestId("game-log").evaluate((e) => e.clientHeight);
    expect
      .soft(log, `log list height with six on the stack at ${width} x ${height}`)
      .toBeGreaterThanOrEqual(60);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await shot(page, "tall-stack-1440-dark");

  // Piles hold only what is alike: an enchanted token stands alone next to its Aura (CR 303.4), one with a
  // counter and one that another player controls (CR 108.4) stand alone, the two plain ones are a pile.
  await scene(page, { stackTall: 1, mix: true });
  const front = page.getByTestId("battlefield-1").locator(".front");
  await expect(front.getByTestId("opp-card")).toHaveCount(9);
  await expect(front.locator(".count")).toHaveText("x2");
  for (const id of [91200, 91700, 91203, 91204]) {
    await expect(front.locator(`[data-card="${id}"]`)).toBeVisible();
    await expect(front.locator(`[data-card="${id}"] .count`)).toHaveCount(0);
  }
  await expect(front.locator('[data-card="91201"] .count')).toHaveText("x2");
  // The enchanted token and its Aura are in one row, also where the rows wrap.
  for (const [width, height] of [
    [1440, 900],
    [1100, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    await expect(
      page
        .getByTestId("battlefield-1")
        .locator("ul.front")
        .filter({ has: page.locator('[data-card="91200"]') })
        .locator('[data-card="91700"]'),
      `the Aura beside its token at ${width}`,
    ).toHaveCount(1);
  }
  // A shorter screen (1100 x 800) still shows the whole table without a scroll.
  await scene(page, { mix: false });
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.waitForTimeout(400);
  expect
    .soft(await page.evaluate(() => document.documentElement.scrollHeight), "no scroll at 1100 x 800")
    .toBeLessThanOrEqual(800);
  await page.setViewportSize({ width: 1440, height: 900 });
  await scene(page, { mix: true });
  await page.waitForTimeout(900);
  await shot(page, "mixed-piles-1440-dark");
  await guest.close();
});

for (const bots of [1, 2])
  test(`${bots + 1} seats: the opponents share the top of the mat and everything is on one screen`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await botTable(page, bots);
    const seats = Array.from({ length: bots }, (_, i) => i + 1);
    await expect(page.locator(".opps > li")).toHaveCount(bots);
    for (const [width, height] of [
      [1440, 900],
      [1100, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      expect(await sticksOut(page), `sideways at ${width}`).toEqual([]);
      for (const seat of [0, ...seats])
        await expect(page.getByTestId(`medallion-${seat}`), `seat ${seat} at ${width}`).toBeInViewport({
          ratio: 1,
        });
      for (const seat of seats)
        await expect(page.getByTestId(`battlefield-${seat}`)).toBeInViewport({ ratio: 1 });
      const hand = await page.getByTestId("hand").evaluate((e) => e.getBoundingClientRect());
      expect(hand.bottom, `hand bottom at ${width}`).toBeLessThanOrEqual(height);
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height);
    }
    await axeClean(page, `${bots + 1} seats`);
    await shot(page, `${bots + 1}-seats-1100-dark`);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".otabs button")).toHaveCount(bots);
    expect(await sticksOut(page), "sideways at 390").toEqual([]);
  });

test("someone who only watches sees every seat across the table and no nameplate of their own", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await botTable(page);
  await scene(page, { spectator: true });
  await expect(page.locator(".opps > li")).toHaveCount(4);
  for (const seat of [0, 1, 2, 3]) {
    await expect(page.getByTestId(`seat-${seat}`)).toBeVisible();
    await expect(page.getByTestId(`battlefield-${seat}`).getByTestId("opp-card").first()).toBeVisible();
  }
  await expect(page.locator(".mine")).toHaveCount(0);
  await expect(page.getByTestId("hand")).toHaveCount(0);
  await expect(page.getByTestId("waiting-on")).toHaveText("Waiting for Kami");
  expect(await sticksOut(page), "sideways at 1440").toEqual([]);
  await axeClean(page, "watching at 1440");
  await shot(page, "watching-1440-dark");
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(page.locator(".otabs button")).toHaveCount(4);
  expect(await sticksOut(page), "sideways at 768").toEqual([]);
  await axeClean(page, "watching at 768");
});

test("phone and tablet: resolving by hand is a strip at the bottom; the table and your hand stay in view", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await botTable(page);
  await scene(page, { manual: true, attack: false, stack: false });
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    const win = page.getByTestId("manual-window");
    await expect(win).toBeVisible();
    const strip = await win.boundingBox();
    expect(strip?.height ?? 999, `strip height at ${width}`).toBeLessThan(90);
    expect(strip?.y ?? 0, `strip at the bottom at ${width}`).toBeGreaterThan(height * 0.75);
    // Your battlefield and a row of your hand are on the first screen, and nothing lies over the hand.
    await expect(page.getByTestId("my-battlefield").getByTestId("card").first()).toBeInViewport();
    const first = page.getByTestId("hand").getByTestId("card").first();
    // (On a phone the docked hand is a strip that shows the top of each card.)
    await expect(first).toBeInViewport({ ratio: width < 768 ? 0.5 : 1 });
    const tray = await page.getByTestId("hand").boundingBox();
    expect((tray?.y ?? 0) + (tray?.height ?? 0), `hand above the strip at ${width}`).toBeLessThanOrEqual(
      (strip?.y ?? 0) + 1,
    );
    await first.click({ trial: true, timeout: 3_000 });
    await axeClean(page, `manual strip at ${width}`);
    await shot(page, `manual-strip-${width}-dark`);
    // Opened, it is a sheet over the lower part of the screen that scrolls inside; it folds back to the strip.
    await win.getByRole("button", { name: "Show actions" }).click();
    await expect(win.getByRole("button", { name: "Life −1" })).toBeVisible();
    const sheet = await page.locator(".s-manual").boundingBox();
    expect(sheet?.height ?? 999, `sheet height at ${width}`).toBeLessThanOrEqual(height * 0.5);
    await axeClean(page, `manual sheet at ${width}`);
    await shot(page, `manual-sheet-${width}-dark`);
    await win.getByRole("button", { name: "Hide actions" }).click();
    await expect(win.getByRole("button", { name: "Life −1" })).toBeHidden();
  }
});

test("motion: life ticks and floats, the turn sweeps by, cards fly in and leave, attackers lunge, and only transform and opacity move", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await botTable(page);
  await watchMotion(page);

  // CR 119.3: a life change counts to the new total and floats the difference, red or green.
  await scene(page, { life: [34, 33, 12, 30] });
  await expect(page.getByTestId("seat-1").getByTestId("life-delta")).toHaveText("−7");
  await expect(page.getByTestId("seat-3").getByTestId("life-delta")).toHaveText("+3");
  await expect(page.getByTestId("life-1")).toHaveText("33");
  await expect(page.getByTestId("life-3")).toHaveText("30");
  // The difference floats once: it is gone afterwards, also from a medallion that is drawn anew (another width).
  await expect(page.getByTestId("life-delta")).toHaveCount(0, { timeout: 5_000 });
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(page.locator(".otabs button")).toHaveCount(3);
  await expect(page.getByTestId("life-delta")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByTestId("seat-1")).toBeVisible();

  // CR 500.1: a new turn sweeps across the middle of the mat on a plate, then goes.
  await scene(page, { turn: 13, active: 2, attack: false });
  await expect(page.getByTestId("turn-banner")).toHaveText("Bot 3's turn");
  await expect(page.getByTestId("turn-banner")).toHaveCount(0, { timeout: 6_000 });
  await scene(page, { turn: 14, active: 0 });
  await expect(page.getByTestId("turn-banner")).toHaveText("Your turn");
  await page.waitForTimeout(350);
  await shot(page, "your-turn-1440-dark");

  // CR 508.1: attackers lunge toward the middle of the table (well past where they then stand), and the line
  // to the defender is drawn from the attacker outward, not just shown.
  await page.evaluate(() =>
    Object.assign((window as unknown as { __m: object }).__m, { watch: "91100", line: 1 }),
  );
  await scene(page, { turn: 15, active: 1, attack: true });
  await expect(page.getByTestId("fx-lines").locator("g[data-tone=attack]")).toHaveCount(3);
  await page.waitForTimeout(900);
  const attack = await motion(page);
  expect(attack.lunge, "how far an attacker lunged, px").toBeGreaterThanOrEqual(16);
  expect(attack.line, "the smallest scale an attack line was drawn at").toBeLessThan(0.5);
  await scene(page, { turn: 16, active: 0, attack: false });

  // CR 120.3e: damage marked on a creature floats up from it.
  await scene(page, { damage: { 0: { 0: 2 } } });
  await expect(page.getByTestId("my-battlefield").locator(".hit")).toHaveText("−2");

  // A new permanent flies in from its player's medallion (a card on its way, then the permanent in place), and
  // a creature that dies leaves its row with a motion of its own.
  await scene(page, { extra: { 0: 1 } });
  await expect(page.locator('[data-card="90104"]')).toBeVisible();
  await expect.poll(async () => (await motion(page)).flown, "cards that flew in").toContain("90104");
  await expect(page.locator('[data-card="91101"]')).toBeVisible();
  await scene(page, { dead: { 1: [1] } });
  await expect(page.locator('[data-card="91101"]')).toHaveCount(0, { timeout: 5_000 });
  expect((await motion(page)).left, "permanents whose tile animated out").toContain("91101");
  await expect(page.getByTestId("seat-1")).toContainText(/Graveyard\s*4/);

  // CR 608.2n: what has resolved leaves the stack (the last item slides out with its panel). CR 601.2a: a
  // spell that is cast flies from its player's seat to the stack.
  await expect(page.getByTestId("stack")).toBeVisible();
  await scene(page, { stack: false });
  await expect(page.getByTestId("stack")).toHaveCount(0, { timeout: 5_000 });
  await expect(page.getByTestId("fx-lines").locator("g[data-tone=target]")).toHaveCount(0);
  await scene(page, { stack: true });
  await expect(page.getByTestId("stack")).toBeVisible();
  await expect
    .poll(async () => (await motion(page)).flown, "the spell that flew to the stack")
    .toContain("92600");
  // What flies is a card at the size of a tile on the table, never a speck.
  expect((await motion(page)).ghost, "the narrowest flying card, px").toBeGreaterThanOrEqual(84);
  await expect(page.getByTestId("fx-ghost")).toHaveCount(0, { timeout: 5_000 });

  // CR 104.3b: a seat that is out shakes once, turns grey and shows a skull; the words say why.
  await scene(page, { out: [3] });
  await expect(page.getByTestId("medallion-3")).toHaveClass(/out/);
  await expect(page.getByTestId("medallion-3")).toHaveClass(/shake/);
  await expect(page.getByTestId("medallion-3").locator(".skull")).toBeVisible();
  await expect(page.getByTestId("seat-3")).toContainText("Out: lost at 0 life.");
  await expect(page.getByTestId("medallion-3")).not.toHaveClass(/shake/, { timeout: 5_000 });

  // Everything that moved so far: the animations and the board's own transitions touch transform and opacity
  // only (read before the theme changes, which fades colours all over the site).
  const all = await motion(page);
  const allowed = new Set(["transform", "opacity", "offset", "computedOffset", "easing", "composite"]);
  expect(all.moved.filter((p) => !allowed.has(p))).toEqual([]);
  expect(all.moved).toEqual(expect.arrayContaining(["transform", "opacity"]));

  await shot(page, "seat-out-1440-dark");
  await setTheme(page, "light");
  await shot(page, "seat-out-1440-light");
  await setTheme(page, "dark");

  // CR 104.2a: the dialog says who won; the plate on the mat shows once the dialog is closed (not behind it).
  await scene(page, { over: true });
  await expect(page.getByTestId("game-over")).toBeVisible();
  await expect(page.getByTestId("over-banner")).toHaveCount(0);
  await page.waitForTimeout(700);
  await shot(page, "game-over-dialog-1440-dark");
  await page.getByRole("button", { name: "Look at the table" }).click();
  await expect(page.getByTestId("over-banner")).toHaveText("Game over. You won.");
  await shot(page, "game-over-1440-dark");
});

test("reduced motion: the same changes show at once and nothing animates", async ({ page }) => {
  test.setTimeout(180_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await botTable(page);
  // Let the first draw settle, then watch every frame from before the change on.
  await page.waitForTimeout(400);
  await watchMotion(page);
  await scene(page, {
    life: [34, 33, 12, 30],
    turn: 13,
    active: 2,
    damage: { 0: { 0: 2 } },
    dead: { 1: [1] },
    extra: { 0: 1 },
    out: [3],
  });
  // No floating numbers, no banner, no shake: the state itself says everything.
  await expect(page.getByTestId("life-1")).toHaveText("33");
  await expect(page.getByTestId("life-delta")).toHaveCount(0);
  await expect(page.getByTestId("turn-banner")).toHaveCount(0);
  await expect(page.locator(".hit")).toHaveCount(0);
  await expect(page.getByTestId("medallion-3")).not.toHaveClass(/shake/);
  await expect(page.locator('[data-card="91101"]')).toHaveCount(0);
  await expect(page.locator('[data-card="90104"]')).toBeVisible();
  await expect(page.locator(".turn strong")).toHaveText("Bot 3's turn");
  await expect(page.getByTestId("medallion-2")).toHaveClass(/active/);
  await expect(page.getByTestId("my-battlefield")).toContainText("2 dmg");
  await expect(page.getByTestId("medallion-3").locator(".skull")).toBeVisible();
  await expect(page.getByTestId("seat-3")).toContainText("Out: lost at 0 life.");
  // The lines for the attack and the target are drawn, still.
  await expect(page.getByTestId("fx-lines").locator("g[data-tone=attack]")).not.toHaveCount(0);
  await expect(page.getByTestId("fx-lines").locator("g[data-tone=target]")).toHaveCount(1);
  // The game waits on you: the ring around your medallion is there, and it does not move.
  await expect(page.getByTestId("medallion-0")).toHaveClass(/waiting/);
  await page.waitForTimeout(900);
  const seen = await motion(page);
  expect(seen.running, "animations seen running in any frame since the change").toBe(0);
  expect(seen.started, "animations started by script since the change").toBe(0);
  expect(seen.flown).toEqual([]);
  expect(seen.moved).toEqual([]);
});

test("hover zoom: a large card beside the one under the pointer, off your command zone and the actions", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1100, height: 900 });
  await botTable(page);
  await scene(page, { attack: false, stack: false });
  const overlap = (a: { x: number; y: number; width: number; height: number } | null, b: typeof a) =>
    !a || !b
      ? 0
      : Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
        Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  for (const [width, height] of [
    [1100, 900],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    // The first card of your hand (next to the command zone), then an opponent's creature.
    for (const [name, target] of [
      ["hand", page.getByTestId("hand").getByTestId("card").first()],
      ["opponent", page.getByTestId("battlefield-2").locator(".front").getByTestId("opp-card").first()],
    ] as const) {
      await page.mouse.move(0, 0);
      await target.hover();
      const peek = page.locator(".peek.placed");
      await expect(peek, `zoom over ${name} at ${width}`).toBeVisible();
      const box = await peek.boundingBox();
      expect(box?.width ?? 0, `zoom width at ${width}`).toBeGreaterThanOrEqual(250);
      expect(overlap(box, await target.boundingBox()), `zoom over the ${name} card at ${width}`).toBe(0);
      expect(
        overlap(box, await page.locator(".cz").boundingBox()),
        `zoom over the command zone at ${width}`,
      ).toBe(0);
      expect(
        overlap(box, await page.getByTestId("action-bar").boundingBox()),
        `zoom over the actions at ${width}`,
      ).toBe(0);
      await shot(page, `zoom-${name}-${width}-dark`);
    }
  }
});
