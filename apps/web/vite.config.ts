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
        return `@font-face{font-family:"${family}";src:url("${woff2}.woff2") format("woff2");font-weight:normal;font-style:normal;font-display:swap}`;
      });
      return { code: out, map: null };
    },
  };
}

const config: UserConfig = {
  plugins: [woff2Only(), tailwindcss(), sveltekit()],
  test: { include: ["src/**/*.test.ts"], environment: "node" },
};

export default defineConfig(config);
