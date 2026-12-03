import { gzipSync } from "node:zlib";
import { CARD_SCHEMA_VERSION } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { type CachedFile, DataError, type FileCache, loadCardData, type Parser } from "./loader";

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
}

const parse: Parser = async ({ cards, prints }) => {
  const dec = async (b: ArrayBuffer) =>
    JSON.parse(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).text(),
    );
  return { cards: await dec(cards), prints: await dec(prints), index: {} as never };
};

function server(builtAt: string, schemaVersion = CARD_SCHEMA_VERSION) {
  const requests: string[] = [];
  let down = false;
  const fetcher = async (url: string) => {
    const name = url.split("/").pop();
    requests.push(name as string);
    if (down) throw new TypeError("offline");
    if (name === "meta.json")
      return new Response(JSON.stringify({ schemaVersion, builtAt, counts: { cards: 1, prints: 1 } }));
    if (name === "cards.json.gz") return new Response(gz([{ oid: "a", name: `Card ${builtAt}` }]));
    if (name === "prints.json.gz") return new Response(gz([{ id: "p1", oid: "a" }]));
    return new Response("nope", { status: 404 });
  };
  return {
    requests,
    fetcher: fetcher as unknown as typeof fetch,
    setDown: (d: boolean) => {
      down = d;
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
});
