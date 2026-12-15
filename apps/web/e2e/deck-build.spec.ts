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
const tower = card({
  oid: "land-tower",
  name: "Utility Tower",
  type: "Land",
  mc: "",
  mv: 0,
  ci: "",
  colors: "",
  eur: 0.5,
  rank: 50,
});
// A partner pair (CR 702.124): red and green, so the pair identity is RG.
const partnerA = card({
  oid: "cmd-pa",
  name: "Ruby Partner, Firewright",
  mc: "{1}{R}",
  mv: 2,
  type: "Legendary Creature — Human Wizard",
  text: "Partner",
  ci: "R",
  colors: "R",
  rank: 20,
  img: "https://cards.scryfall.io/normal/front/test/pa.jpg",
});
const partnerB = card({
  oid: "cmd-pb",
  name: "Verdant Partner, Wildcaller",
  mc: "{1}{G}",
  mv: 2,
  type: "Legendary Creature — Elf Druid",
  text: "Partner",
  ci: "G",
  colors: "G",
  rank: 21,
  img: "https://cards.scryfall.io/normal/front/test/pb.jpg",
});
const forest = card({ oid: "basic-G", name: "Forest", type: "Basic Land — Forest", ci: "G", eur: 0.05 });
// T-149: two power cards that the commander's page does not list. T-152: fast mana (Mana Vault) is no power card
// any more (T-157's Forge games), so the Game Changer here is an engine.
const ring = card({
  oid: "power-ring",
  name: "The One Ring",
  mc: "{4}",
  mv: 4,
  type: "Legendary Artifact",
  eur: 61.85,
  gc: true,
  rank: 150,
  img: "https://cards.scryfall.io/normal/front/test/ring.jpg",
});
const swat = card({
  oid: "power-swat",
  name: "Deflecting Swat",
  mc: "{2}{R}",
  mv: 3,
  type: "Instant",
  ci: "R",
  colors: "R",
  eur: 16.61,
  rank: 400,
  img: "https://cards.scryfall.io/normal/front/test/swat.jpg",
});
const world = [cmdr, partnerA, partnerB, ...reds, tower, ...basics, forest, ring, swat];

const roles = {
  ramp: [...reds.slice(0, 14).map((c) => c.oid), tower.oid],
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
      cards: [...reds.map((c, i) => [c.oid, Math.max(2, 85 - i), i < 12 ? 0.4 : 0]), [tower.oid, 60, 0.1]],
    },
    // Pair key: the two oracle ids sorted and joined by "+" (see packages/core/src/rank/pair.ts).
    [`${partnerA.oid}+${partnerB.oid}`]: {
      n: 9,
      deckCount: 900,
      themes: ["Value"],
      cards: [...reds.map((c, i) => [c.oid, Math.max(2, 80 - i), i < 12 ? 0.4 : 0])],
    },
  },
};

// T-154: what the most expensive Krenko decks play (served on request): Red Card 80 is in 5 % of decks, 75 % of these.
const expensiveView = {
  schemaVersion: 1,
  builtAt: "2026-01-01T00:00:00.000Z",
  commanders: { [cmdr.oid]: { deckCount: 4000, cards: [[`red-80`, 75, 0.3]] } },
};

const SVG = (url: string) => {
  const h = [...url].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 360, 7);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="488" height="680" fill="hsl(${h} 45% 38%)"/><rect x="24" y="24" width="440" height="632" rx="18" fill="none" stroke="#e6c068" stroke-width="6"/></svg>`;
};

interface Opts {
  edhrec?: boolean;
  /** Spellbook combos to serve (combos.json.gz); none by default. */
  combos?: unknown[];
  /** Serve edhrec-expensive.json.gz (T-154); a 404 otherwise. */
  expensive?: boolean;
}

async function serve(page: Page, o: Opts = {}) {
  await page.route(
    /\/data\/(meta\.json|cards\.json\.gz|prints\.json\.gz|edhrec\.json\.gz|edhrec-expensive\.json\.gz|roles\.json|combos\.json\.gz)$/,
    async (route) => {
      const name = route.request().url().split("/").pop() as string;
      if (name === "combos.json.gz") {
        await route.fulfill({
          body: gzipSync(JSON.stringify(o.combos ?? [])),
          contentType: "application/octet-stream",
        });
      } else if (name === "edhrec-expensive.json.gz") {
        if (!o.expensive) await route.fulfill({ status: 404, body: "" });
        else
          await route.fulfill({
            body: gzipSync(JSON.stringify(expensiveView)),
            contentType: "application/octet-stream",
          });
      } else if (name === "meta.json") {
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

const ownedList = reds
  .slice(0, 60)
  .map((c) => `1 ${c.name}`)
  .concat(["1 Krenko Test, Goblin Boss", "1 Utility Tower"])
  .join("\n");

async function importOwned(page: Page) {
  await page.goto(`${BASE}/collection/import/`);
  await page.getByLabel("Paste a list or CSV").fill(ownedList);
  await page.getByRole("button", { name: "Preview" }).click();
  await page.getByRole("button", { name: "Add to collection" }).click();
  await expect(page.getByTestId("import-message")).toContainText("Added");
}

async function build(page: Page, budget = 10) {
  await page.goto(`${BASE}/decks/build/`);
  await page.getByLabel("Search commanders").fill("Krenko");
  await page.getByRole("button", { name: "Build with Krenko Test, Goblin Boss" }).click();
  await page.getByLabel("Budget for buys (EUR)").fill(String(budget));
  await page.getByRole("button", { name: "Build deck" }).click();
  await expect(page.getByTestId("deck-view")).toBeVisible();
}

test("empty: shows the commander search and no saved decks", async ({ page }) => {
  await serve(page);
  await page.goto(`${BASE}/decks/build/`);
  await expect(page.getByRole("heading", { level: 1, name: "Deck builder" })).toBeVisible();
  await expect(page.getByLabel("Search commanders")).toBeVisible();
  await expect(page.getByTestId("saved-empty")).toContainText("No saved decks yet");
});

test("the decks page links to the builder", async ({ page }) => {
  await serve(page);
  await page.goto(`${BASE}/decks/`);
  await page.getByRole("link", { name: "Build a deck from your collection" }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/decks/build/$`));
});

test("generate: a legal 100-card deck with charts, roles and a buy list", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await build(page);
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
  await expect(page.getByTestId("stat-total")).toContainText("100/100");
  await expect(page.getByTestId("charts").locator("svg")).toHaveCount(2);
  await expect(page.getByTestId("roles")).toContainText("Ramp");
  // A utility land that taps for mana is listed beside the spell count, not counted against the ramp maximum.
  await expect(page.getByTestId("role-count-ramp")).toContainText(/\d+ \+ 1 land/);
  await expect(page.getByTestId("roles")).not.toContainText("over");
  const buys = page.getByTestId("buys-total");
  if (await buys.count()) await expect(buys).toContainText("€");
  await expect(page.getByTestId("stat-buys")).toContainText("€");
  await expect(page.getByTestId("pick").first()).toBeVisible();
});

test("T-149: a big budget lists its upgrades with what each replaces, the price and why; the bracket rises", async ({
  page,
}) => {
  await serve(page);
  await importOwned(page);
  await build(page, 0);
  await expect(page.getByTestId("stat-bracket")).toContainText("2");
  await expect(page.getByTestId("stat-bracket")).toContainText("0 Game Changers");
  await expect(page.getByTestId("upgrades")).toHaveCount(0);
  await page.getByLabel("Budget for buys (EUR)").fill("2000");
  await page.getByRole("button", { name: "Build again" }).click();
  const rows = page.getByTestId("upgrade-row");
  await expect(rows.first()).toBeVisible();
  await expect(page.getByTestId("upgrades")).toContainText("The One Ring");
  await expect(page.getByTestId("upgrades")).toContainText("Deflecting Swat");
  await expect(rows.filter({ hasText: "The One Ring" })).toContainText(/replaces Red Card \d\d €61\.85/);
  // A power card says what it is in a few words.
  await expect(rows.filter({ hasText: "The One Ring" })).toContainText("Card engine. Game Changer.");
  await expect(rows.filter({ hasText: "Deflecting Swat" })).toContainText("Cheap interaction.");
  await expect(page.getByTestId("upgrades")).toContainText("Price only decides what fits the budget.");
  await expect(page.getByTestId("upgrades")).not.toContainText("left out on purpose");
  await expect(page.getByTestId("upgrade-stop")).toContainText("clearly better");
  // T-152: The One Ring is a Game Changer but no Permanent Fast Mana, so one keeps the deck in bracket 3
  // (2026-12-14 update; Mana Vault, which would start bracket 4, is no power card now).
  await expect(page.getByTestId("stat-bracket")).toContainText("3");
  await expect(page.getByTestId("stat-bracket")).toContainText("1 Game Changer");
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
});

test("T-149: a card that completes a combo with the commander comes first, and says so", async ({ page }) => {
  const piece = reds[70] as (typeof reds)[number];
  await serve(page, {
    combos: [
      {
        id: "krenko-piece",
        cards: [
          { name: cmdr.name, oracleId: cmdr.oid },
          { name: piece.name, oracleId: piece.oid },
        ],
        produces: ["Infinite tokens"],
        identity: "R",
      },
    ],
  });
  await importOwned(page);
  await page.goto(`${BASE}/decks/build/`);
  // Combos load after the page is ready; wait for them before building.
  await expect(page.locator("[data-combos='1']")).toBeAttached();
  await page.getByLabel("Search commanders").fill("Krenko");
  await page.getByRole("button", { name: "Build with Krenko Test, Goblin Boss" }).click();
  await page.getByLabel("Budget for buys (EUR)").fill("10");
  // T-173: the builder defaults to bracket 3, which leaves two-card combos out on purpose (docs/bracket-model.md).
  await page.getByLabel("Bracket").selectOption("4");
  await page.getByRole("button", { name: "Build deck" }).click();
  await expect(page.getByTestId("deck-view")).toContainText(
    "Combo with Krenko Test, Goblin Boss: Infinite tokens.",
  );
  await expect(page.getByTestId("stat-bracket")).toContainText("1 combo");
});

test("edit: removing a card breaks the size rule and adding one back fixes it", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await build(page);
  const first = page.getByTestId("group-ramp").getByTestId("pick").first();
  const name = ((await first.locator(".tname").textContent()) ?? "").trim();
  await first.getByRole("button", { name: `Remove ${name}` }).click();
  await expect(page.getByTestId("validation")).toContainText("Not legal yet");
  await expect(page.getByTestId("validation-errors")).toContainText("CR 903.5a");
  await expect(page.getByTestId("stat-total")).toContainText("99/100");
  await page.getByLabel("Add a card").fill(name);
  await page.getByRole("button", { name: `Add ${name}` }).click();
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
  await expect(page.getByTestId("stat-total")).toContainText("100/100");
});

test("swap suggestions bring back a strong card that was removed", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await build(page, 0);
  const top = page.getByTestId("pick").filter({ hasText: "Red Card 00" });
  await top.getByRole("button", { name: "Remove Red Card 00" }).click();
  await expect(top).toHaveCount(0);
  const swaps = page.getByTestId("swaps");
  await expect(swaps).toContainText("Red Card 00");
  await swaps.getByRole("button", { name: /^Swap .+ for Red Card 00$/ }).click();
  await expect(top).toHaveCount(1);
  await expect(page.getByTestId("stat-total")).toContainText("99/100");
});

test("a saved deck survives a reload and its edits are kept", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await build(page);
  await page.getByLabel("Deck name").fill("Goblin pile");
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByTestId("save-state")).toContainText("Saved on this device");
  const first = page.getByTestId("group-ramp").getByTestId("pick").first();
  const name = ((await first.locator(".tname").textContent()) ?? "").trim();
  await first.getByRole("button", { name: `Remove ${name}` }).click();
  await expect(page.getByTestId("stat-total")).toContainText("99/100");
  await expect(page.getByTestId("save-state")).toContainText("Saved on this device");

  await page.reload();
  await expect(page.getByTestId("deck-view")).toBeVisible();
  await expect(page.getByLabel("Deck name")).toHaveValue("Goblin pile");
  await expect(page.getByTestId("stat-total")).toContainText("99/100");
  await expect(page.getByTestId("pick").filter({ hasText: name })).toHaveCount(0);

  await page.getByRole("button", { name: "New deck" }).click();
  await expect(page.getByTestId("saved-deck")).toHaveCount(1);
  await page.getByRole("button", { name: "Delete Goblin pile" }).click();
  await page.getByRole("button", { name: "Delete deck" }).click();
  await expect(page.getByTestId("saved-empty")).toBeVisible();
});

test("?commander= from the commanders page builds straight away", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await page.goto(`${BASE}/decks/build/?commander=${cmdr.oid}`);
  await expect(page.getByTestId("deck-view")).toBeVisible();
  await expect(page.getByTestId("selected-commander")).toContainText("Krenko Test");
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
});

const pairDeck = async (page: Page) => {
  await page.goto(`${BASE}/decks/build/`);
  await page.getByLabel("Search commanders").fill("Ruby Partner");
  await page.getByRole("button", { name: "Build with Ruby Partner, Firewright" }).click();
  await page.getByRole("button", { name: "Add a partner" }).click();
  await page.getByLabel("Search partners").fill("Verdant");
  await page.getByRole("button", { name: "Pair with Verdant Partner, Wildcaller" }).click();
  await page.getByLabel("Budget for buys (EUR)").fill("10");
  await page.getByRole("button", { name: "Build deck" }).click();
  await expect(page.getByTestId("deck-view")).toBeVisible();
};

test("partner pair: pick a partner, get a legal 100-card deck, export both, save and reopen", async ({
  page,
}) => {
  await serve(page);
  await importOwned(page);
  await page.goto(`${BASE}/decks/build/`);
  await page.getByLabel("Search commanders").fill("Krenko");
  await page.getByRole("button", { name: "Build with Krenko Test, Goblin Boss" }).click();
  // Krenko has no partner ability, so no partner section.
  await expect(page.getByTestId("partner-section")).toHaveCount(0);
  await page.getByRole("button", { name: "Pick another commander" }).click();
  await pairDeck(page);
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
  await expect(page.getByTestId("stat-total")).toContainText("100/100");
  await expect(page.getByTestId("commander-row")).toContainText("Ruby Partner, Firewright");
  await expect(page.getByTestId("commander-row")).toContainText("Verdant Partner, Wildcaller");
  await page.getByRole("button", { name: "Export" }).click();
  const exported = page.getByTestId("export-text");
  const head = async (n: number) => (await exported.inputValue()).split("\n").slice(0, n);
  expect(await head(5)).toEqual([
    "Commander",
    "1 Ruby Partner, Firewright",
    "1 Verdant Partner, Wildcaller",
    "",
    "Deck",
  ]);
  await page.getByLabel("Format").selectOption("moxfield");
  expect(await head(3)).toEqual([
    "1 Ruby Partner, Firewright (TST)",
    "1 Verdant Partner, Wildcaller (TST)",
    "",
  ]);
  await page.getByLabel("Format").selectOption("archidekt");
  expect(await head(2)).toEqual([
    "1x Ruby Partner, Firewright (tst) [Commander{top}]",
    "1x Verdant Partner, Wildcaller (tst) [Commander{top}]",
  ]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByTestId("save-state")).toContainText("Saved on this device");
  await page.reload();
  await expect(page.getByTestId("deck-view")).toBeVisible();
  await expect(page.getByTestId("commander-row")).toContainText("Verdant Partner, Wildcaller");
  await expect(page.getByTestId("stat-total")).toContainText("100/100");
  await page.getByRole("button", { name: "New deck" }).click();
  await expect(page.getByTestId("saved-deck")).toContainText(
    "Ruby Partner, Firewright + Verdant Partner, Wildcaller",
  );
});

test("?commander=&partner= builds the pair; a partner that does not pair is ignored with a note", async ({
  page,
}) => {
  await serve(page);
  await importOwned(page);
  await page.goto(`${BASE}/decks/build/?commander=cmd-pa&partner=cmd-pb`);
  await expect(page.getByTestId("deck-view")).toBeVisible();
  await expect(page.getByTestId("commander-row")).toContainText("Verdant Partner, Wildcaller");
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
  await page.goto(`${BASE}/decks/build/?commander=cmd-pa&partner=cmd-krenko`);
  await expect(page.getByTestId("deck-view")).toBeVisible();
  await expect(page.getByText("cannot be paired")).toBeVisible();
  await expect(page.getByTestId("commander-row")).not.toContainText("Verdant");
});

test("export offers text, Moxfield and Archidekt lists", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await build(page);
  await page.getByRole("button", { name: "Export" }).click();
  const text = page.getByTestId("export-text");
  await expect(text).toHaveValue(/^Commander\n1 Krenko Test, Goblin Boss\n\nDeck\n/);
  await page.getByLabel("Format").selectOption("moxfield");
  await expect(text).toHaveValue(/^1 Krenko Test, Goblin Boss \(TST\)\n\n/);
  await page.getByLabel("Format").selectOption("archidekt");
  await expect(text).toHaveValue(/\[Commander\{top\}\]/);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download .txt" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("krenko-test-goblin-boss-archidekt.txt");
});

test("the card list switches between tiles and a compact list", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await build(page);
  const picks = page.getByTestId("pick");
  await expect(page.getByRole("button", { name: "Tiles" })).toHaveAttribute("aria-pressed", "true");
  const tileH = (await picks.first().boundingBox())?.height ?? 0;
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(picks.first().locator(".lname")).toBeVisible();
  expect((await picks.first().boundingBox())?.height ?? 999).toBeLessThan(tileH / 2);
  await expect(page.getByTestId("stat-total")).toContainText("100/100");
});

test("a group can be collapsed and opened again", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await build(page);
  const group = page.getByTestId("group-ramp");
  await expect(group.getByTestId("pick").first()).toBeVisible();
  await group.locator("summary").click();
  await expect(group.getByTestId("pick").first()).toBeHidden();
  await group.locator("summary").click();
  await expect(group.getByTestId("pick").first()).toBeVisible();
});

test("on a phone the list is compact and Roles come before the card list", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await build(page);
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const roles = await page.getByTestId("roles").boundingBox();
  const list = await page.getByTestId("group-ramp").boundingBox();
  expect(roles?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(list?.y ?? 0);
  // One line per card, at most 44px tall, and only the first group starts open.
  const row = await page.getByTestId("pick").first().boundingBox();
  expect(row?.height ?? 999).toBeLessThanOrEqual(44);
  await expect(page.getByTestId("group-ramp")).toHaveJSProperty("open", true);
  await expect(page.locator("details.group").nth(1)).toHaveJSProperty("open", false);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  console.log(`builder filled page height at 390px: ${height}`);
  // Roles still come first (asserted above). The T-173 Bracket select adds a few px to the tall list: 5016 on CI.
  expect(height).toBeLessThan(5400);
  const wide = await page.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5)
      .slice(0, 5)
      .map((e) => `${e.tagName}.${e.className}`),
  );
  expect(wide).toEqual([]);
});

test("the reports come before the card list in the DOM, so tab order matches the page", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await build(page);
  const before = await page.evaluate(() => {
    const side = document.querySelector(".side") as Node;
    const main = document.querySelector(".main") as Node;
    return Boolean(side.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(before).toBe(true);
  // Group summaries are named by their text, not by the arrow glyph.
  await expect(page.locator("details.group").first().locator("summary")).toHaveAccessibleName(/^Ramp \d+$/);
});

test("without EDHREC data the builder says so and still builds", async ({ page }) => {
  await serve(page, { edhrec: false });
  await importOwned(page);
  await build(page, 0);
  await expect(page.getByTestId("data-notice")).toContainText("EDHREC data did not load");
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
});

const fill = async (page: Page) => {
  await importOwned(page);
  await build(page);
  await page.getByLabel("Deck name").fill("Goblin pile");
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByTestId("save-state")).toContainText("Saved on this device");
};

test("?partner= equal to ?commander= is ignored with a note", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  await page.goto(`${BASE}/decks/build/?commander=cmd-pa&partner=cmd-pa`);
  await expect(page.getByTestId("deck-view")).toBeVisible();
  await expect(page.getByText("cannot be paired")).toBeVisible();
  await expect(page.getByTestId("commander-row")).not.toContainText("+");
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
});

const seriousAxe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
};

// --- your decks (T-145) ------------------------------------------------------------------------------
const rows = (page: Page) => page.getByTestId("saved-deck");

test("decks page: an empty state, above the paste checker", async ({ page }) => {
  await serve(page);
  await page.goto(`${BASE}/decks/`);
  await expect(page.getByRole("heading", { name: "Your decks" })).toBeVisible();
  await expect(page.getByTestId("saved-empty")).toContainText("No saved decks yet");
  const yours = await page.getByTestId("saved-decks").boundingBox();
  const paste = await page.getByLabel("Paste a decklist").boundingBox();
  expect(yours?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(paste?.y ?? 0);
});

test("decks page: open a saved deck to see its cards and legality check", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.goto(`${BASE}/decks/`);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Krenko Test, Goblin Boss");
  await expect(rows(page)).toContainText("100 cards");
  await page.getByRole("link", { name: "Open Goblin pile" }).click();
  await expect(page).toHaveURL(/\/decks\/build\/\?deck=.+/);
  await expect(page.getByTestId("validation")).toContainText("Legal Commander deck");
  await expect(page.getByTestId("pick").first()).toBeVisible();
  await expect(page.getByLabel("Deck name")).toHaveValue("Goblin pile");
  // The verdict comes first; the build options stay one press away.
  await expect(page.getByLabel("Budget for buys (EUR)")).toHaveCount(0);
  await page.getByRole("button", { name: "Build options" }).click();
  await expect(page.getByLabel("Budget for buys (EUR)")).toHaveValue("10");
});

test("decks page: rename keeps the new name; delete asks first", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.goto(`${BASE}/decks/`);
  await page.getByRole("button", { name: "Rename Goblin pile" }).click();
  await page.getByLabel("New name").fill("  ");
  await expect(page.getByRole("button", { name: "Save name" })).toBeDisabled();
  await page.getByLabel("New name").fill("Goblin horde");
  await page.getByLabel("New name").press("Enter");
  await expect(rows(page)).toContainText("Goblin horde");
  await page.reload();
  await expect(rows(page)).toContainText("Goblin horde");

  await page.getByRole("button", { name: "Delete Goblin horde" }).click();
  await expect(page.getByRole("dialog")).toContainText("cannot be undone");
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Delete Goblin horde" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Delete Goblin horde" }).click();
  await page.getByRole("button", { name: "Delete deck" }).click();
  await expect(page.getByTestId("saved-empty")).toBeVisible();
});

test("builder: the saved list stays reachable while a deck is open", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.getByRole("button", { name: "New deck" }).click();
  await pairDeck(page);
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Open now");
  await page.getByRole("button", { name: "Open Goblin pile" }).click();
  await expect(page.getByLabel("Deck name")).toHaveValue("Goblin pile");
  await page.reload();
  await expect(page.getByLabel("Deck name")).toHaveValue("Goblin pile");

  // Renaming the open deck from the list survives the automatic save of the next edit.
  await page.getByRole("button", { name: "Rename Goblin pile" }).click();
  await page.getByLabel("New name").fill("Goblin horde");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByLabel("Deck name")).toHaveValue("Goblin horde");
  const first = page.getByTestId("group-ramp").getByTestId("pick").first();
  await first.getByRole("button", { name: /^Remove / }).click();
  await expect(rows(page).filter({ hasText: "Goblin horde" })).toContainText("99 cards");

  await page.getByRole("link", { name: "Your decks (2)" }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/decks/$`));
  await expect(rows(page)).toHaveCount(2);
});

test("builder: without ?deck= nothing opens by itself; an unknown id says so", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.goto(`${BASE}/decks/build/`);
  await expect(page.getByLabel("Search commanders")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByTestId("deck-view")).toHaveCount(0);
  await page.goto(`${BASE}/decks/build/?deck=nope`);
  await expect(page.getByText("That deck is not saved on this device.")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
});

test("builder: an unsaved deck is not thrown away without asking", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.getByRole("button", { name: "New deck" }).click();
  await pairDeck(page);
  const dialog = page.getByRole("dialog");
  for (const name of ["Open Goblin pile", "New deck", "Pick another commander"]) {
    await page.getByRole("button", { name }).click();
    await expect(dialog).toContainText("not saved");
    await page.getByRole("button", { name: "Keep editing" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("commander-row")).toContainText("Ruby Partner");
  }
  await page.getByRole("button", { name: "Open Goblin pile" }).click();
  await page.getByRole("button", { name: "Discard deck" }).click();
  await expect(page.getByLabel("Deck name")).toHaveValue("Goblin pile");
  // A saved deck has nothing to lose, so nothing is asked.
  await page.getByRole("button", { name: "New deck" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Search commanders")).toBeVisible();
});

test("builder: leaving through a link asks while the deck is unsaved", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.getByRole("button", { name: "New deck" }).click();
  await pairDeck(page);
  const dialog = page.getByRole("dialog");
  await page.getByRole("link", { name: "Your decks (1)" }).click();
  await expect(dialog).toContainText("not saved");
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByTestId("commander-row")).toContainText("Ruby Partner");
  await page.getByRole("link", { name: "Your decks (1)" }).click();
  await page.getByRole("button", { name: "Discard deck" }).click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/decks/$`));
});

test("builder: closing the tab or going back with an unsaved deck prompts", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.getByRole("button", { name: "New deck" }).click();
  await pairDeck(page);
  const prompted = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await prompted;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
});

test("builder: browser back with an unsaved deck asks first", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.getByRole("link", { name: "Your decks (1)" }).click();
  await page.getByRole("link", { name: "Open Goblin pile" }).click();
  await page.getByRole("button", { name: "New deck" }).click();
  await pairDeck(page);
  await page.goBack();
  await expect(page.getByRole("dialog")).toContainText("not saved");
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByTestId("commander-row")).toContainText("Ruby Partner");
});

test("builder: deleting the open deck, then leaving, asks", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.getByRole("button", { name: "Delete Goblin pile" }).click();
  await page.getByRole("button", { name: "Delete deck" }).click();
  await page.getByRole("link", { name: /Your decks/ }).click();
  await expect(page.getByRole("dialog")).toContainText("not saved");
});

test("builder: a name typed on a saved deck is kept without pressing save", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.getByLabel("Deck name").fill("Goblin horde");
  await page.getByRole("link", { name: "Your decks (1)" }).click();
  await expect(rows(page)).toContainText("Goblin horde");
  await page.getByRole("link", { name: "Open Goblin horde" }).click();
  // A blank name is not stored; the field goes back to the saved one.
  await page.getByLabel("Deck name").fill(" ");
  await page.getByLabel("Deck name").blur();
  await expect(page.getByLabel("Deck name")).toHaveValue("Goblin horde");
});

test("builder: deleting the only saved deck while it is open keeps focus on the deck", async ({ page }) => {
  await serve(page);
  await fill(page);
  await page.getByRole("button", { name: "Delete Goblin pile" }).click();
  await page.getByRole("button", { name: "Delete deck" }).click();
  await expect(page.getByRole("heading", { name: "This deck" })).toBeFocused();
});

test("builder: New deck drops ?commander= and ?partner= from the address", async ({ page }) => {
  await serve(page);
  await importOwned(page);
  for (const name of ["New deck", "Pick another commander"]) {
    await page.goto(`${BASE}/decks/build/?commander=cmd-pa&partner=cmd-pb`);
    await expect(page.getByTestId("deck-view")).toBeVisible();
    await page.getByRole("button", { name }).click();
    await page.getByRole("button", { name: "Discard deck" }).click();
    await expect(page).toHaveURL(new RegExp(`${BASE}/decks/build/$`));
  }
});

test("decks page: the build links are there when card data fails", async ({ page }) => {
  await page.route(/\/data\//, (r) => r.fulfill({ status: 500, body: "" }));
  await page.goto(`${BASE}/decks/`);
  await expect(page.getByTestId("data-error")).toBeVisible();
  for (const name of ["Build a deck from your collection", "Upgrade a saved deck", "Play guide"])
    await expect(page.getByRole("link", { name })).toBeVisible();
});

const twoDecks = async (page: Page) => {
  await fill(page);
  await page.getByRole("button", { name: "New deck" }).click();
  await pairDeck(page);
  await page.getByRole("button", { name: "Save deck" }).click();
  await expect(page.getByTestId("save-state")).toContainText("Saved on this device");
};

for (const theme of ["dark", "light"] as const) {
  const themed = async (page: Page) => {
    await serve(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
  };

  test(`axe: your decks list, dialogs, empty state and opened deck (${theme})`, async ({ page }) => {
    await themed(page);
    await page.goto(`${BASE}/decks/`);
    await expect(page.getByTestId("saved-empty")).toBeVisible();
    expect(await seriousAxe(page)).toEqual([]);
    await twoDecks(page);
    await page.goto(`${BASE}/decks/`);
    await expect(rows(page)).toHaveCount(2);
    expect(await seriousAxe(page)).toEqual([]);
    await page.getByRole("button", { name: "Rename Goblin pile" }).click();
    expect(await seriousAxe(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Delete Goblin pile" }).click();
    expect(await seriousAxe(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "Open Goblin pile" }).click();
    await expect(page.getByTestId("charts").locator("svg")).toHaveCount(2);
    expect(await seriousAxe(page)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    test(`screenshot: your decks ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await themed(page);
      await page.setViewportSize({ width: w, height: 900 });
      const shot = async (name: string, fullPage = true) => {
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${SHOTS}/yours-${name}-${w}-${theme}.png`, fullPage });
      };
      await page.goto(`${BASE}/decks/`);
      await expect(page.getByTestId("saved-empty")).toBeVisible();
      await shot("empty");
      await twoDecks(page);
      await page.goto(`${BASE}/decks/`);
      await expect(rows(page)).toHaveCount(2);
      await shot("list");
      await page.getByRole("button", { name: "Delete Goblin pile" }).click();
      await shot("confirm", false);
      await page.keyboard.press("Escape");
      await page.getByRole("link", { name: "Open Goblin pile" }).click();
      await expect(page.getByTestId("charts").locator("svg")).toHaveCount(2);
      await shot("opened-top", false);
      await shot("opened");
    });
  }
}

for (const theme of ["dark", "light"] as const) {
  for (const w of [390, 768, 1440] as const) {
    test(`screenshot: builder partner pair ${w}px ${theme}`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true });
      await serve(page);
      await page.setViewportSize({ width: w, height: 900 });
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await importOwned(page);
      await pairDeck(page);
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 700) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 40));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${SHOTS}/build-pair-${w}-${theme}-top.png`, fullPage: false });
      await page.screenshot({ path: `${SHOTS}/build-pair-${w}-${theme}.png`, fullPage: true });
    });
  }

  test(`axe: partner picker, paired setup and generated pair deck (${theme})`, async ({ page }) => {
    await serve(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await importOwned(page);
    await page.goto(`${BASE}/decks/build/`);
    await page.getByLabel("Search commanders").fill("Ruby Partner");
    await expect(page.getByTestId("picker-results")).toBeVisible();
    expect(await seriousAxe(page)).toEqual([]);
    await page.getByRole("button", { name: "Build with Ruby Partner, Firewright" }).click();
    await page.getByRole("button", { name: "Add a partner" }).click();
    await expect(page.getByTestId("picker-results")).toContainText("Verdant Partner");
    expect(await seriousAxe(page)).toEqual([]);
    await page.getByRole("button", { name: "Pair with Verdant Partner, Wildcaller" }).click();
    await expect(page.getByTestId("selected-commander")).toContainText("Verdant Partner");
    expect(await seriousAxe(page)).toEqual([]);
    await page.getByRole("button", { name: "Build deck" }).click();
    await expect(page.getByTestId("deck-view")).toBeVisible();
    await expect(page.getByTestId("charts").locator("svg")).toHaveCount(2);
    expect(await seriousAxe(page)).toEqual([]);
  });

  test(`axe: builder has no serious or critical issues (${theme})`, async ({ page }) => {
    await serve(page);
    await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
    await fill(page);
    await page.reload(); // ?deck= opens the saved deck
    await expect(page.getByTestId("deck-view")).toBeVisible();
    await expect(page.getByTestId("charts").locator("svg")).toHaveCount(2);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });

  for (const w of [390, 768, 1440] as const) {
    for (const state of ["empty", "filled", "upgraded"] as const) {
      test(`screenshot: builder ${state} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        // The upgraded deck also gets what the expensive decks play (T-154), so a reason names them.
        await serve(page, { expensive: state === "upgraded" });
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        if (state === "upgraded") {
          await importOwned(page);
          await build(page, 2000);
          await expect(page.getByTestId("upgrade-row").filter({ hasText: "of expensive ones" })).toHaveCount(
            1,
          );
        } else if (state === "filled") {
          await fill(page);
          await page.getByRole("button", { name: "Pick another commander" }).click();
          await page.getByRole("button", { name: "Open Goblin pile" }).click();
          await expect(page.getByTestId("charts").locator("svg")).toHaveCount(2);
        } else {
          await page.goto(`${BASE}/decks/build/`);
          await expect(page.getByTestId("saved-empty")).toBeVisible();
        }
        // Card images are lazy: walk down the page so every tile has its art, then back to the top.
        await page.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 700) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 40));
          }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${SHOTS}/build-${state}-${w}-${theme}.png`, fullPage: true });
        await page.screenshot({ path: `${SHOTS}/build-${state}-${w}-${theme}-top.png`, fullPage: false });
      });
    }
  }
}

test("T-154: a big budget names the money left once, as the buy list counts it", async ({ page }) => {
  await serve(page, { expensive: true });
  await importOwned(page);
  await build(page, 2000);
  const row = page.getByTestId("upgrade-row").filter({ hasText: "Red Card 80" });
  await expect(row).toContainText("In 5% of decks, 75% of expensive ones");
  const total = Number(
    ((await page.getByTestId("buys-total").textContent()) ?? "").split(" ")[0]?.replace(/[^0-9.]/g, ""),
  );
  const left = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(2000 - total);
  await expect(page.getByTestId("upgrade-stop")).toHaveText(
    `Nothing else is clearly better than a card in the deck, at any price, so ${left} stays unspent.`,
  );
});

test("T-154: the expensive view is fetched only for a budget above 100 EUR", async ({ page }) => {
  await serve(page, { expensive: true });
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("edhrec-expensive.json.gz")) asked.push(r.url());
  });
  await build(page, 100);
  await expect(page.getByTestId("upgrade-row")).toHaveCount(0);
  expect(asked).toEqual([]);
  await page.getByLabel("Budget for buys (EUR)").fill("2000");
  await page.getByRole("button", { name: "Build again" }).click();
  await expect(page.getByTestId("upgrade-row").filter({ hasText: "Red Card 80" })).toHaveCount(1);
  expect(asked.length).toBe(1);
});
