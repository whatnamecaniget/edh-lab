import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { hydrated } from "./hydrated";

const BASE = process.env.BASE_PATH ?? "/edh-lab";
const SHOTS = process.env.SHOT_DIR ?? "test-results/screens";
const pages = [
  { name: "home", path: "/" },
  { name: "kit", path: "/lab/kit/" },
];
const themes = ["dark", "light"] as const;
const widths = [390, 768, 1440] as const;

for (const p of pages) {
  for (const theme of themes) {
    test(`axe: ${p.name} has no serious or critical issues (${theme})`, async ({ page }) => {
      await page.route("https://api.scryfall.com/**", (r) => r.abort());
      await page.route("https://cards.scryfall.io/**", (r) => r.abort());
      await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
      await page.goto(`${BASE}${p.path}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });

    for (const w of widths) {
      test(`screenshot: ${p.name} ${w}px ${theme}`, async ({ page }) => {
        mkdirSync(SHOTS, { recursive: true });
        await page.route("https://api.scryfall.com/**", (r) => r.abort());
        await page.route("https://cards.scryfall.io/**", (r) => r.abort());
        await page.setViewportSize({ width: w, height: 900 });
        await page.addInitScript((t) => localStorage.setItem("edh-theme", t), theme);
        await page.goto(`${BASE}${p.path}`);
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${SHOTS}/${p.name}-${w}-${theme}.png`, fullPage: true });
      });
    }
  }
}

test("hero fan: every card title stays fully visible at 1440px", async ({ page }) => {
  await page.route("https://api.scryfall.com/**", (r) => r.abort());
  await page.route("https://cards.scryfall.io/**", (r) => r.abort());
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE}/`);
  await page.waitForTimeout(1200);
  const names = page.locator(".fan-card .placeholder-name");
  await expect(names).toHaveCount(5);
  for (let i = 0; i < 5; i++) {
    const el = names.nth(i);
    const box = await el.boundingBox();
    expect(box).not.toBeNull();
    if (!box) continue;
    // The point at the title's right edge must belong to this card, not a neighbour.
    const owner = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest(".fan-card")?.getAttribute("style") ?? "",
      { x: box.x + box.width * 0.85, y: box.y + box.height / 2 },
    );
    const own = await el.evaluate((n) => n.closest(".fan-card")?.getAttribute("style") ?? "");
    expect(owner).toBe(own);
  }
});

test("dialog opens and closes", async ({ page }) => {
  await page.goto(`${BASE}/lab/kit/`);
  await hydrated(page);
  await page.getByRole("button", { name: "Open dialog" }).click();
  await expect(page.getByRole("dialog", { name: "Delete this deck?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep deck" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
