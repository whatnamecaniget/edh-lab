// Shared helpers for the CI audit scripts (screens, axe, lighthouse).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const repoRoot = resolve(here, "../..");
export const webDir = resolve(repoRoot, "apps/web");
export const outDir = resolve(process.env.CI_OUT_DIR ?? resolve(webDir, "ci-out"));
export const BASE = process.env.BASE_PATH ?? "/edh-lab";

// Dependencies live in apps/web; resolve them from there so the root needs none.
export const webRequire = createRequire(resolve(webDir, "package.json"));

export const routes = [
  { name: "home", path: "/" },
  { name: "collection", path: "/collection/" },
  { name: "commanders", path: "/commanders/" },
  { name: "decks", path: "/decks/" },
  { name: "pod", path: "/pod/" },
  { name: "lab", path: "/lab/" },
  { name: "goldfish", path: "/lab/goldfish/" },
  { name: "matchups", path: "/lab/matchups/" },
  { name: "replay", path: "/lab/replay/" },
  { name: "table", path: "/lab/table/" },
];
export const widths = [390, 768, 1440];
export const themes = ["dark", "light"];

/** Launch options: PW_CHANNEL=chrome (or CHROME_PATH) lets us use a system Chrome. */
export function launchOptions() {
  const opts = { headless: true };
  if (process.env.CHROME_PATH) opts.executablePath = process.env.CHROME_PATH;
  else if (process.env.PW_CHANNEL) opts.channel = process.env.PW_CHANNEL;
  return opts;
}

async function waitFor(url, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

/**
 * Serve the existing apps/web build with vite preview unless PREVIEW_URL is given.
 * Returns the origin plus a stop() function.
 */
export async function startPreview(port = 4174) {
  if (process.env.PREVIEW_URL) return { origin: process.env.PREVIEW_URL, stop: () => {} };
  const child = spawn("pnpm", ["exec", "vite", "preview", "--port", String(port), "--strictPort"], {
    cwd: webDir,
    env: { ...process.env, BASE_PATH: BASE },
    stdio: "ignore",
    shell: process.platform === "win32",
  });
  const origin = `http://localhost:${port}`;
  try {
    await waitFor(`${origin}${BASE}/`);
  } catch (err) {
    child.kill();
    throw err;
  }
  return { origin, stop: () => child.kill() };
}
