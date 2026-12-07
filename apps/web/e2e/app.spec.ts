import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";

const BASE = process.env.BASE_PATH ?? "/edh-lab";

// stub: true while the page is still a "Coming soon" placeholder; flip to false when it ships.
const routes = [
  { name: "Collection", path: "/collection/", heading: "Collection", stub: false },
  { name: "Commanders", path: "/commanders/", heading: "Commanders", stub: false },
  { name: "Pod", path: "/pod/", heading: "Pod", stub: false },
  { name: "Lab", path: "/lab/", heading: "Lab", stub: false },
];

test("home renders hero, five cards and quick-start steps", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Commander decks");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.locator(".fan-card")).toHaveCount(5);
  await expect(page.getByRole("heading", { name: "Import collection" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Test in pod lab" })).toBeVisible();
});

test("card images that fail to load degrade to named placeholders", async ({ page }) => {
  await page.route("https://api.scryfall.com/**", (r) => r.abort());
  await page.route("https://cards.scryfall.io/**", (r) => r.abort());
  await page.goto(`${BASE}/`);
  const ph = page.getByTestId("card-placeholder");
  await expect(ph).toHaveCount(5);
  await expect(ph.first()).toContainText("Edgar Markov");
  await expect(page.locator(".fan-card img")).toHaveCount(0);
});

for (const r of routes) {
  test(`nav link ${r.name} opens its page`, async ({ page }) => {
    await page.goto(`${BASE}/`);
    await hydrated(page);
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: r.name }).click();
    await expect(page).toHaveURL(new RegExp(`${BASE}${r.path}$`));
    await expect(page.getByRole("heading", { level: 1, name: r.heading })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: r.name }),
    ).toHaveAttribute("aria-current", "page");
    if (r.stub) await expect(page.getByText("Coming soon")).toBeVisible();
  });
}

test("theme toggle switches and persists across reloads", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await hydrated(page);
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => localStorage.getItem("edh-theme"))).toBe("light");
  await page.reload();
  await hydrated(page);
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("theme toggle works when localStorage throws", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/`);
  await hydrated(page);
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByTestId("onboarding").getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByTestId("onboarding")).toHaveCount(0);
  expect(errors).toEqual([]);
});
