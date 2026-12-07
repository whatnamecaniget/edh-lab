import { defineConfig } from "@playwright/test";

// PW_PORT (or PORT) lets parallel agents run e2e against different preview ports.
const PORT = Number(process.env.PW_PORT ?? process.env.PORT ?? 4173);
const BASE = process.env.BASE_PATH ?? "/edh-lab";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: true,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // The service worker (T-130) would answer requests that tests mock with page.route; pwa.spec.ts turns it back on.
    serviceWorkers: "block",
    // Locally the browser download may be blocked; PW_CHANNEL=chrome uses system Chrome.
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
    // CHROME_PATH points at a system Chrome binary (same convention as scripts/ci/lib.mjs).
    ...(process.env.CHROME_PATH ? { launchOptions: { executablePath: process.env.CHROME_PATH } } : {}),
  },
  webServer: {
    command: `BASE_PATH=${BASE} vite build && BASE_PATH=${BASE} vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
