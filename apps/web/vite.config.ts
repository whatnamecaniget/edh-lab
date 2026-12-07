import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import type { UserConfig } from "vitest/config";

/**
 * mana-font and keyrune ship eot/ttf/woff/svg next to woff2. Every browser we support reads
 * woff2, so keep only that (saves ~4 MB of build output) and drop the unused MPlantin face.
 */
function woff2Only(): Plugin {
  return {
    name: "woff2-only-icon-fonts",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("?")[0] ?? "";
      if (!/node_modules\/(mana-font|keyrune)\/css\/[a-z]+\.css$/.test(file)) return null;
      const out = code.replace(/@font-face\s*\{[^}]*\}/g, (block) => {
        const family = /font-family:\s*["']([^"']+)["']/.exec(block)?.[1];
        const woff2 = /url\(["'](\.\.\/fonts\/[^"'?]+)\.[a-z0-9]+(?:\?[^"']*)?["']\)/.exec(block)?.[1];
        if (!family || !woff2 || family === "MPlantin") return "";
        // Mana (183 KB) is registered after load by lib/mana-font.ts so it stays off the critical path.
        if (family === "Mana" && /mana-font/.test(file)) return "";
        return `@font-face{font-family:"${family}";src:url("${woff2}.woff2") format("woff2");font-weight:normal;font-style:normal;font-display:swap}`;
      });
      return { code: out, map: null };
    },
  };
}

/**
 * Dev only: serve dev-fixtures at /data/ and /edh-lab/data/ (where production serves the
 * `data` branch). Not part of the build, so fixtures never replace real data.
 */
function devDataFixtures(): Plugin {
  const root = fileURLToPath(new URL("./dev-fixtures/", import.meta.url));
  return {
    name: "dev-data-fixtures",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = /^(?:\/edh-lab)?\/data\/([\w.-]+)$/.exec((req.url ?? "").split("?")[0] ?? "");
        const file = m?.[1] ? join(root, m[1]) : null;
        if (!file || !existsSync(file)) return next();
        res.setHeader(
          "Content-Type",
          file.endsWith(".json") ? "application/json" : "application/octet-stream",
        );
        res.setHeader("Cache-Control", "no-cache");
        res.end(readFileSync(file));
      });
    },
  };
}

const config: UserConfig = {
  plugins: [woff2Only(), devDataFixtures(), tailwindcss(), sveltekit()],
  // Merge chunks under 20 kB into others (86 -> 41 client chunks): pages hydrate after far fewer
  // requests, which on HTTP/1.1 or a slow link is most of their load time (T-133, docs/perf-notes.md).
  build: { rollupOptions: { output: { experimentalMinChunkSize: 20_000 } } },
  test: { include: ["src/**/*.test.ts"], environment: "node" },
};

export default defineConfig(config);
