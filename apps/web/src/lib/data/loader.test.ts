import { gzipSync } from "node:zlib";
import { CARD_SCHEMA_VERSION } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { type CachedFile, DataError, type FileCache, loadCardData, type Parser } from "./loader";
import { parseFiles } from "./parse";

const gz = (v: unknown): ArrayBuffer => {
  const b = gzipSync(JSON.stringify(v));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

class MemCache implements FileCache {
  files = new Map<string, CachedFile>();
  async get(name: string) {
    return this.files.get(name);
  }
  async put(f: CachedFile) {
    this.files.set(f.name, f);
  }
  async delete(name: string) {
    this.files.delete(name);
  }
}

const parse: Parser = parseFiles;

function server(builtAt: string, schemaVersion = CARD_SCHEMA_VERSION) {
  const requests: string[] = [];
  let down = false;
  let bigDown = false;
  const fetcher = async (url: string) => {
    const name = url.split("/").pop();
    requests.push(name as string);
    if (down || (bigDown && name !== "meta.json")) throw new TypeError("offline");
    if (name === "meta.json")
      return new Response(JSON.stringify({ schemaVersion, builtAt, counts: { cards: 1, prints: 1 } }));
    if (name === "cards.json.gz") return new Response(gz([{ oid: "a", name: `Card ${builtAt}` }]));
    if (name === "prints.json.gz")
      return new Response(gz([{ id: "p1", oid: "a", set: "tst", cn: "1", lang: "en" }]));
    return new Response("nope", { status: 404 });
  };
  return {
    requests,
    fetcher: fetcher as unknown as typeof fetch,
    setDown: (d: boolean) => {
      down = d;
    },
    setBigDown: (d: boolean) => {
      bigDown = d;
    },
  };
}

const ALL = ["cards.json.gz", "meta.json", "prints.json.gz"];

describe("loadCardData", () => {
  it("cold load fetches all three files and caches them", async () => {
    const s = server("t1");
    const cache = new MemCache();
    const r = await loadCardData({ fetch: s.fetcher, base: "/edh-lab", cache, parse });
    expect([...s.requests].sort()).toEqual(ALL);
    expect(r.cards).toHaveLength(1);
    expect(r.stale).toBe(false);
    expect(cache.files.size).toBe(3);
  });

  it("warm load with the same builtAt only requests meta", async () => {
    const cache = new MemCache();
    await loadCardData({ fetch: server("t1").fetcher, base: "", cache, parse });
    const s = server("t1");
    const r = await loadCardData({ fetch: s.fetcher, base: "", cache, parse });
    expect(s.requests).toEqual(["meta.json"]);
    expect(r.cards).toHaveLength(1);
    expect(r.stale).toBe(false);
  });

  it("refetches when builtAt changes", async () => {
    const cache = new MemCache();
    await loadCardData({ fetch: server("t1").fetcher, base: "", cache, parse });
    const s = server("t2");
    const r = await loadCardData({ fetch: s.fetcher, base: "", cache, parse });
    expect([...s.requests].sort()).toEqual(ALL);
    expect(r.cards[0]?.name).toBe("Card t2");
  });

  it("refuses a newer schema major with a clear error, even with a cache", async () => {
    const cache = new MemCache();
    await loadCardData({ fetch: server("t1").fetcher, base: "", cache, parse });
    const s = server("t2", CARD_SCHEMA_VERSION + 1);
    const p = loadCardData({ fetch: s.fetcher, base: "", cache, parse });
    await expect(p).rejects.toThrow(/newer than this app understands/);
    await expect(p).rejects.toBeInstanceOf(DataError);
  });

  it("falls back to the cache with stale: true when the network fails", async () => {
    const cache = new MemCache();
    await loadCardData({ fetch: server("t1").fetcher, base: "", cache, parse });
    const s = server("t2");
    s.setDown(true);
    const r = await loadCardData({ fetch: s.fetcher, base: "", cache, parse });
    expect(r.stale).toBe(true);
    expect(r.cards[0]?.name).toBe("Card t1");
  });

  it("fails clearly with no cache and no network", async () => {
    const s = server("t1");
    s.setDown(true);
    await expect(loadCardData({ fetch: s.fetcher, base: "", cache: new MemCache(), parse })).rejects.toThrow(
      /Could not download/,
    );
  });

  it("reports progress per file", async () => {
    const events: string[] = [];
    await loadCardData({
      fetch: server("t1").fetcher,
      base: "",
      cache: new MemCache(),
      parse,
      onProgress: (p) => events.push(`${p.file}:${p.phase}`),
    });
    expect(events).toContain("cards.json.gz:download");
    expect(events).toContain("prints.json.gz:download");
    expect(events).toContain("cards.json.gz:parse");
  });

  it("falls back to the cache when meta succeeds but a big download fails", async () => {
    const cache = new MemCache();
    await loadCardData({ fetch: server("t1").fetcher, base: "", cache, parse });
    const s = server("t2");
    s.setBigDown(true);
    const r = await loadCardData({ fetch: s.fetcher, base: "", cache, parse });
    expect(r.stale).toBe(true);
    expect(r.cards[0]?.name).toBe("Card t1");
  });

  it("refuses a cached meta with a newer schema major when offline", async () => {
    const cache = new MemCache();
    await loadCardData({
      fetch: server("t1", CARD_SCHEMA_VERSION + 1).fetcher,
      base: "",
      cache,
      parse,
    }).catch(() => undefined);
    cache.files.set("meta.json", {
      name: "meta.json",
      builtAt: "t1",
      bytes: new TextEncoder().encode(
        JSON.stringify({ schemaVersion: CARD_SCHEMA_VERSION + 1, builtAt: "t1" }),
      ).buffer as ArrayBuffer,
    });
    for (const n of ["cards.json.gz", "prints.json.gz"])
      cache.files.set(n, { name: n, builtAt: "t1", bytes: gz([]) });
    const s = server("t2");
    s.setDown(true);
    await expect(loadCardData({ fetch: s.fetcher, base: "", cache, parse })).rejects.toThrow(
      /newer than this app understands/,
    );
  });

  it("drops a corrupt cache and refetches when online", async () => {
    const cache = new MemCache();
    await loadCardData({ fetch: server("t1").fetcher, base: "", cache, parse });
    cache.files.set("cards.json.gz", {
      name: "cards.json.gz",
      builtAt: "t1",
      bytes: new Uint8Array([1, 2, 3, 4]).buffer,
    });
    const s = server("t1");
    const r = await loadCardData({ fetch: s.fetcher, base: "", cache, parse });
    expect(r.stale).toBe(false);
    expect([...s.requests].sort()).toEqual(ALL);
    expect(r.cards[0]?.name).toBe("Card t1");
  });

  it("gives a clear error for a corrupt cache when offline", async () => {
    const cache = new MemCache();
    await loadCardData({ fetch: server("t1").fetcher, base: "", cache, parse });
    cache.files.set("cards.json.gz", {
      name: "cards.json.gz",
      builtAt: "t1",
      bytes: new Uint8Array([1, 2, 3, 4]).buffer,
    });
    const s = server("t1");
    s.setDown(true);
    await expect(loadCardData({ fetch: s.fetcher, base: "", cache, parse })).rejects.toThrow(/damaged/);
    expect(cache.files.size).toBe(0);
  });
});

describe("parseFiles (real parser)", () => {
  const cards = [{ oid: "a", name: "Sol Ring" }];
  const prints = [{ id: "p1", oid: "a", set: "tst", cn: "1", lang: "en", eur: 1, eurFoil: null }];
  const plain = (v: unknown): ArrayBuffer =>
    new TextEncoder().encode(JSON.stringify(v)).buffer as ArrayBuffer;

  it("parses gzipped input", async () => {
    const r = await parseFiles({ cards: gz(cards), prints: gz(prints) });
    expect(r.cards[0]?.name).toBe("Sol Ring");
    expect(r.index.byName.size).toBe(1);
  });

  it("parses already-decoded input (host served Content-Encoding: gzip)", async () => {
    const r = await parseFiles({ cards: plain(cards), prints: plain(prints) });
    expect(r.cards[0]?.name).toBe("Sol Ring");
    expect(r.prints).toHaveLength(1);
  });
});
