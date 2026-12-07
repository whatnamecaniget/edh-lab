import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

// BASE_PATH is set by CI/Pages builds ('/edh-lab'); production builds default to it.
const base = process.env.BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/edh-lab" : "");

/** @type {import('@sveltejs/kit').Config} */
export default {
  preprocess: vitePreprocess(),
  kit: {
    adapter: adapter({
      pages: "build",
      assets: "build",
      fallback: "404.html",
      precompress: false,
      strict: true,
    }),
    paths: { base: base === "/" ? "" : base },
    inlineStyleThreshold: 120_000,
    version: { pollInterval: 60_000 },
    // Production builds only; the worker caches the shell and would mask dev changes.
    serviceWorker: { register: process.env.NODE_ENV === "production" },
    prerender: { handleHttpError: "warn" },
  },
};
