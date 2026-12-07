import { expect, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";

test("manifest is linked and scoped under the base path", async ({ page, request }) => {
  await page.goto(`${BASE}/`);
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toContain("manifest.webmanifest");
  const res = await request.get(`${BASE}/manifest.webmanifest`);
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m.display).toBe("standalone");
  expect(m.start_url.startsWith(`${BASE}/`)).toBe(true);
  expect(m.scope).toBe(`${BASE}/`);
  expect(m.name).toBeTruthy();
  expect(m.short_name).toBeTruthy();
  expect(m.theme_color).toMatch(/^#/);
  expect(m.background_color).toMatch(/^#/);
  const purposes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
  expect(purposes).toEqual(expect.arrayContaining(["192x192:any", "512x512:any", "512x512:maskable"]));
  for (const icon of m.icons) {
    const r = await request.get(`${BASE}/${icon.src}`);
    expect(r.ok(), icon.src).toBe(true);
    expect(r.headers()["content-type"]).toContain("image/png");
  }
});

test("shell loads offline after one visit", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${BASE}/`);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The worker claims this page on activate; wait until it controls it so reloads are served by it.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  // Visit a second route online so its client chunks are requested (and cached by the install precache).
  await page.goto(`${BASE}/collection/`);
  await expect(page.getByRole("heading", { name: "Collection", level: 1 })).toBeVisible();

  await context.setOffline(true);
  for (const path of ["/", "/collection/"]) {
    await page.goto(`${BASE}${path}`);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByRole("main")).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test("cache names are versioned and data is not precached", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const keys = await page.evaluate(() => caches.keys());
  expect(keys.some((k) => k.startsWith("edh-shell-"))).toBe(true);
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) {
      if (!k.startsWith("edh-shell-")) continue;
      for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    }
    return out;
  });
  expect(cached.some((p) => p.includes("/data/"))).toBe(false);
  expect(cached.some((p) => p.endsWith(".gz"))).toBe(false);
});
