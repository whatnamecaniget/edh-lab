/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { base, build, files, prerendered, version } from "$service-worker";

declare const self: ServiceWorkerGlobalScope;

// Shell cache is versioned per build and deleted on activate. Card data lives in its own
// cache so a new deploy does not throw away the returning user's data (and stays offline-capable).
const SHELL = `edh-shell-${version}`;
const DATA = "edh-data-v1";
const FALLBACK = `${base}/404.html`;

const isData = (path: string): boolean => path.startsWith(`${base}/data/`);

/** Hashed assets and static files the shell needs offline. Card data and images are deliberately absent. */
function assetUrls(): string[] {
  return [...new Set([...build, ...files.filter((f) => !isData(f) && !f.endsWith(".gz"))])];
}

/**
 * Prerendered pages and the SPA fallback. Hosts redirect (/collection -> /collection/) and serve
 * 404.html with a 404 status, both of which cache.addAll rejects, so each page is stored by hand as a plain 200.
 */
async function precachePages(cache: Cache): Promise<void> {
  const pages = [...new Set([...prerendered, FALLBACK])];
  await Promise.all(
    pages.map(async (url) => {
      const res = await fetch(url);
      if (!res.ok && url !== FALLBACK) throw new Error(`precache ${url}: HTTP ${res.status}`);
      const headers = new Headers({ "content-type": res.headers.get("content-type") ?? "text/html" });
      await cache.put(url, new Response(await res.blob(), { status: 200, headers }));
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await Promise.all([cache.addAll(assetUrls()), precachePages(cache)]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("edh-shell-") && key !== SHELL) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

/** Only these data files are kept for offline use; replays and anything else stay network-only. */
const CACHED_DATA = new Set(
  ["meta.json", "cards.json.gz", "cards.v2.json.gz", "prints.json.gz"].map((f) => `${base}/data/${f}`),
);

/**
 * Data is network first. The loader keys its IndexedDB copy by the meta builtAt it just fetched, so a
 * stale answer here would be stored under a new version. The cache is only a fallback when the fetch fails.
 */
async function networkFirstData(event: FetchEvent): Promise<Response> {
  const { request } = event;
  const cache = await caches.open(DATA);
  try {
    const res = await fetch(request);
    if (res.ok) event.waitUntil(cache.put(request, res.clone()));
    return res;
  } catch (err) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw err;
  }
}

const NAV_TIMEOUT_MS = 4000;

function offlinePage(cache: Cache, request: Request): Promise<Response | undefined> {
  const path = new URL(request.url).pathname;
  const bare = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
  const keys = [path, bare, `${bare}/index.html`, ...(bare === base ? [`${base}/index.html`] : []), FALLBACK];
  return keys.reduce<Promise<Response | undefined>>(
    async (acc, key) => (await acc) ?? cache.match(key),
    Promise.resolve(undefined),
  );
}

/** Pages: network first (fresh deploys); on failure or after 4s, the precached page or the SPA fallback. */
async function navigate(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL);
  const network = fetch(request);
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), NAV_TIMEOUT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    return (await offlinePage(cache, request)) ?? (await network);
  } catch {
    return (await offlinePage(cache, request)) ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // card images and APIs stay on the network
  if (url.pathname === `${base}/_app/version.json`) return; // stale-deploy check must hit the network

  if (request.mode === "navigate") {
    event.respondWith(navigate(request));
  } else if (CACHED_DATA.has(url.pathname)) {
    event.respondWith(networkFirstData(event));
  } else {
    event.respondWith(
      (async () => {
        const hit = await (await caches.open(SHELL)).match(request);
        return hit ?? fetch(request);
      })(),
    );
  }
});
