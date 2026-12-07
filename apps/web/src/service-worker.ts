/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

import { base, build, files, prerendered, version } from "$service-worker";

declare const self: ServiceWorkerGlobalScope;

// Shell cache is versioned per build and deleted on activate. Card data lives in its own
// cache so a new deploy does not throw away the returning user's data.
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

/** Cached copy, answering immediately; refreshed from the network in the background. */
async function staleWhileRevalidate(request: Request): Promise<Response> {
  const cache = await caches.open(DATA);
  const cached = await cache.match(request);
  const refresh = fetch(request).then((res) => {
    if (res.ok) void cache.put(request, res.clone());
    return res;
  });
  if (cached) {
    refresh.catch(() => undefined);
    return cached;
  }
  return refresh;
}

/** Pages: network first (fresh deploys), then the precached page, then the SPA fallback. */
async function navigate(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL);
  try {
    return await fetch(request);
  } catch {
    const path = new URL(request.url).pathname;
    const bare = path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
    const hit =
      (await cache.match(path)) ??
      (await cache.match(bare)) ??
      (await cache.match(`${bare}/index.html`)) ??
      (bare === base ? await cache.match(`${base}/index.html`) : undefined) ??
      (await cache.match(FALLBACK));
    return hit ?? Response.error();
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
  } else if (isData(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  } else {
    event.respondWith(
      (async () => {
        const hit = await (await caches.open(SHELL)).match(request);
        return hit ?? fetch(request);
      })(),
    );
  }
});
