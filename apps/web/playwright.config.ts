import { defineConfig } from "@playwright/test";

const PORT = 4173;
const BASE = process.env.BASE_PATH ?? "/edh-lab";

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: true,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Locally the browser download may be blocked; PW_CHANNEL=chrome uses system Chrome.
    ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
  },
  webServer: {
    command: `BASE_PATH=${BASE} vite build && BASE_PATH=${BASE} vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
