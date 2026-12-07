import { gzipSync } from "node:zlib";
import { CARD_SCHEMA_VERSION, type CompactPrint, encodeLegality, LEGALITY_FORMATS } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { buildNameIndex } from "./index-builder";
import {
  type CachedFile,
  DataError,
  type DataMeta,
  type FileCache,
  type LoadOptions,
  loadCards,
  loadPrints,
  type Parser,
} from "./loader";
import { parseCardsFile, parseFile } from "./parse";

const gz = (v: unknown): ArrayBuffer => {
  const b = gzipSync(JSON.stringify(v));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

class MemCache implements FileCache {
  files = new Map<string, CachedFile>();
  async get(name: string) {
    // Like IndexedDB: every read is a fresh copy (the parser may detach what it is given).
    const f = this.files.get(name);
    return f && { ...f, bytes: f.bytes.slice(0) };
  }
  async put(f: CachedFile) {
    this.files.set(f.name, f);
  }
  async delete(name: string) {
    this.files.delete(name);
  }
}

/** Like the worker backend: parsing detaches the bytes it is given. */
const detach = (b: ArrayBuffer) => structuredClone(b, { transfer: [b] });
const parse: Parser = {
  cards: async (b) => {
    const cards = await parseCardsFile(detach(b));
    return { cards, byName: await buildNameIndex(cards) };
  },
  prints: async (b) => ({ prints: await parseFile<CompactPrint>(detach(b)) }),
};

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
      return new Response(gz([{ id: `p-${builtAt}`, oid: "a", set: "tst", cn: "1", lang: "en" }]));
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

const opts = (
  s: ReturnType<typeof server>,
  cache: FileCache,
  extra: Partial<LoadOptions> = {},
): LoadOptions => ({
  fetch: s.fetcher,
  base: "",
  cache,
  parse,
  ...extra,
});
const meta = (builtAt: string): DataMeta => ({ schemaVersion: CARD_SCHEMA_VERSION, builtAt });
const corrupt = (name: string, builtAt = "t1"): CachedFile => ({
  name,
  builtAt,
  bytes: new Uint8Array([1, 2, 3, 4]).buffer,
});

describe("loadCards", () => {
  it("cold load fetches meta and cards only, and caches both", async () => {
    const s = server("t1");
    const cache = new MemCache();
    const r = await loadCards(opts(s, cache, { base: "/edh-lab" }));
    expect([...s.requests].sort()).toEqual(["cards.json.gz", "meta.json"]);
    expect(r.cards).toHaveLength(1);
    expect(r.meta.builtAt).toBe("t1");
    expect(r.stale).toBe(false);
    expect([...cache.files.keys()].sort()).toEqual(["cards.json.gz", "meta.json"]);
    // The cached copy is intact even though the parser detached the downloaded bytes.
    expect(cache.files.get("cards.json.gz")?.bytes.byteLength).toBeGreaterThan(0);
  });

  it("returns the name index and reports the build once meta.json is read", async () => {
    const seen: string[] = [];
    const r = await loadCards(opts(server("t1"), new MemCache(), { onMeta: (m) => seen.push(m.builtAt) }));
    expect(r.byName.get("card t1")?.oid).toBe("a");
    expect(seen).toEqual(["t1"]);
  });

  it("reports the cached build when offline", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const s = server("t2");
    s.setDown(true);
    const seen: string[] = [];
    await loadCards(opts(s, cache, { onMeta: (m) => seen.push(m.builtAt) }));
    expect(seen).toEqual(["t1"]);
  });

  it("starts on the cached cards while meta.json is still on its way", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const order: string[] = [];
    const s = server("t1");
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const fetcher = (async (url: string) => {
      await gate; // meta.json only answers once parsing has started
      order.push("meta");
      return s.fetcher(url);
    }) as unknown as typeof fetch;
    const spying: Parser = {
      ...parse,
      cards: (b) => {
        order.push("parse");
        release();
        return parse.cards(b);
      },
    };
    setTimeout(release, 500); // never hang: the order check below fails instead
    const r = await loadCards({ fetch: fetcher, base: "", cache, parse: spying });
    expect(order).toEqual(["parse", "meta"]);
    expect(r.stale).toBe(false);
  });

  it("stops parsing the cached cards once meta.json shows they are out of date", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const signals: (AbortSignal | undefined)[] = [];
    const spying: Parser = {
      ...parse,
      cards: (b, signal) => {
        signals.push(signal);
        return parse.cards(b, signal);
      },
    };
    const r = await loadCards({ ...opts(server("t2"), cache), parse: spying });
    expect(r.cards[0]?.name).toBe("Card t2");
    expect(signals).toHaveLength(2); // the speculative parse of the cache, then the download
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted ?? false).toBe(false);
  });

  it("does not record the new build when the cards could not be saved", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const put = cache.put.bind(cache);
    cache.put = async (f) => {
      if (f.name === "cards.json.gz") throw new Error("quota");
      return put(f);
    };
    await loadCards(opts(server("t2"), cache));
    expect(cache.files.get("meta.json")?.builtAt).toBe("t1");
    expect(cache.files.get("cards.json.gz")?.builtAt).toBe("t1");
  });

  it("warm load with the same builtAt only requests meta", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const s = server("t1");
    const r = await loadCards(opts(s, cache));
    expect(s.requests).toEqual(["meta.json"]);
    expect(r.cards).toHaveLength(1);
    expect(r.stale).toBe(false);
  });

  it("refetches when builtAt changes", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const s = server("t2");
    const r = await loadCards(opts(s, cache));
    expect([...s.requests].sort()).toEqual(["cards.json.gz", "meta.json"]);
    expect(r.cards[0]?.name).toBe("Card t2");
    expect(cache.files.get("meta.json")?.builtAt).toBe("t2");
  });

  it("refuses a newer schema major with a clear error, even with a cache", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const p = loadCards(opts(server("t2", CARD_SCHEMA_VERSION + 1), cache));
    await expect(p).rejects.toThrow(/newer than this app understands/);
    await expect(p).rejects.toBeInstanceOf(DataError);
  });

  it("falls back to the cache with stale: true when the network fails", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const s = server("t2");
    s.setDown(true);
    const r = await loadCards(opts(s, cache));
    expect(r.stale).toBe(true);
    expect(r.cards[0]?.name).toBe("Card t1");
    expect(r.meta.builtAt).toBe("t1");
  });

  it("falls back to the cache when meta succeeds but the cards download fails", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const s = server("t2");
    s.setBigDown(true);
    const r = await loadCards(opts(s, cache));
    expect(r.stale).toBe(true);
    expect(r.cards[0]?.name).toBe("Card t1");
  });

  it("fails clearly with no cache and no network", async () => {
    const s = server("t1");
    s.setDown(true);
    await expect(loadCards(opts(s, new MemCache()))).rejects.toThrow(/Could not download/);
  });

  it("reports progress for meta, download and parse", async () => {
    const events: string[] = [];
    await loadCards(
      opts(server("t1"), new MemCache(), { onProgress: (p) => events.push(`${p.file}:${p.phase}`) }),
    );
    expect(events).toContain("meta.json:meta");
    expect(events).toContain("cards.json.gz:download");
    expect(events).toContain("cards.json.gz:parse");
  });

  it("refuses a cached meta with a newer schema major when offline", async () => {
    const cache = new MemCache();
    cache.files.set("meta.json", {
      name: "meta.json",
      builtAt: "t1",
      bytes: new TextEncoder().encode(
        JSON.stringify({ schemaVersion: CARD_SCHEMA_VERSION + 1, builtAt: "t1" }),
      ).buffer as ArrayBuffer,
    });
    cache.files.set("cards.json.gz", { name: "cards.json.gz", builtAt: "t1", bytes: gz([]) });
    const s = server("t2");
    s.setDown(true);
    await expect(loadCards(opts(s, cache))).rejects.toThrow(/newer than this app understands/);
  });

  it("drops a corrupt cache and refetches when online", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    cache.files.set("cards.json.gz", corrupt("cards.json.gz"));
    const s = server("t1");
    const r = await loadCards(opts(s, cache));
    expect(r.stale).toBe(false);
    expect([...s.requests].sort()).toEqual(["cards.json.gz", "meta.json"]);
    expect(r.cards[0]?.name).toBe("Card t1");
  });

  it("gives a clear error for a corrupt cache when offline", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    cache.files.set("cards.json.gz", corrupt("cards.json.gz"));
    const s = server("t1");
    s.setDown(true);
    await expect(loadCards(opts(s, cache))).rejects.toThrow(/damaged/);
    expect(cache.files.has("cards.json.gz")).toBe(false);
  });

  it("still loads when the cache cannot be read or written", async () => {
    const broken: FileCache = {
      get: async () => {
        throw new Error("no IndexedDB");
      },
      put: async () => {
        throw new Error("no IndexedDB");
      },
      delete: async () => undefined,
    };
    const r = await loadCards(opts(server("t1"), broken));
    expect(r.cards).toHaveLength(1);
  });
});

describe("loadPrints", () => {
  it("downloads printings for the build and caches them", async () => {
    const s = server("t1");
    const cache = new MemCache();
    const r = await loadPrints(opts(s, cache), meta("t1"));
    expect(s.requests).toEqual(["prints.json.gz"]);
    expect(r.prints[0]?.id).toBe("p-t1");
    expect(r.stale).toBe(false);
    expect(cache.files.get("prints.json.gz")?.builtAt).toBe("t1");
  });

  it("uses the cached copy without a request when builtAt matches", async () => {
    const cache = new MemCache();
    await loadPrints(opts(server("t1"), cache), meta("t1"));
    const s = server("t1");
    const r = await loadPrints(opts(s, cache), meta("t1"));
    expect(s.requests).toEqual([]);
    expect(r.prints[0]?.id).toBe("p-t1");
  });

  it("can be started before the build is known", async () => {
    const cache = new MemCache();
    await loadPrints(opts(server("t1"), cache), meta("t1"));
    const s = server("t1");
    const r = await loadPrints(opts(s, cache), Promise.resolve(meta("t1")));
    expect(s.requests).toEqual([]);
    expect(r.prints[0]?.id).toBe("p-t1");
  });

  it("stops parsing the cached printings once they are known to be out of date", async () => {
    const cache = new MemCache();
    await loadPrints(opts(server("t1"), cache), meta("t1"));
    const signals: (AbortSignal | undefined)[] = [];
    const spying: Parser = {
      ...parse,
      prints: (b, signal) => {
        signals.push(signal);
        return parse.prints(b, signal);
      },
    };
    const r = await loadPrints({ ...opts(server("t2"), cache), parse: spying }, meta("t2"));
    expect(r.prints[0]?.id).toBe("p-t2");
    expect(signals[0]?.aborted).toBe(true);
  });

  it("refetches when the cards moved to a newer build", async () => {
    const cache = new MemCache();
    await loadPrints(opts(server("t1"), cache), meta("t1"));
    const s = server("t2");
    const r = await loadPrints(opts(s, cache), meta("t2"));
    expect(s.requests).toEqual(["prints.json.gz"]);
    expect(r.prints[0]?.id).toBe("p-t2");
  });

  it("falls back to an older cached copy with stale: true when offline", async () => {
    const cache = new MemCache();
    await loadPrints(opts(server("t1"), cache), meta("t1"));
    const s = server("t2");
    s.setDown(true);
    const r = await loadPrints(opts(s, cache), meta("t2"));
    expect(r.stale).toBe(true);
    expect(r.prints[0]?.id).toBe("p-t1");
  });

  it("fails clearly with no cache and no network", async () => {
    const s = server("t1");
    s.setDown(true);
    await expect(loadPrints(opts(s, new MemCache()), meta("t1"))).rejects.toThrow(/Could not download/);
  });

  it("drops a corrupt cached copy and refetches", async () => {
    const cache = new MemCache();
    cache.files.set("prints.json.gz", corrupt("prints.json.gz"));
    const s = server("t1");
    const r = await loadPrints(opts(s, cache), meta("t1"));
    expect(s.requests).toEqual(["prints.json.gz"]);
    expect(r.prints[0]?.id).toBe("p-t1");
  });

  it("gives a clear error for a corrupt cached copy when offline", async () => {
    const cache = new MemCache();
    cache.files.set("prints.json.gz", corrupt("prints.json.gz", "t0"));
    const s = server("t1");
    s.setDown(true);
    await expect(loadPrints(opts(s, cache), meta("t1"))).rejects.toThrow(/damaged/);
    expect(cache.files.has("prints.json.gz")).toBe(false);
  });

  it("reports download and parse progress for the printings", async () => {
    const events: string[] = [];
    await loadPrints(
      opts(server("t1"), new MemCache(), { onProgress: (p) => events.push(`${p.file}:${p.phase}`) }),
      meta("t1"),
    );
    expect(events).toContain("prints.json.gz:download");
    expect(events).toContain("prints.json.gz:parse");
  });
});

describe("parseFile (real parser)", () => {
  const cards = [{ oid: "a", name: "Sol Ring" }];
  const plain = (v: unknown): ArrayBuffer =>
    new TextEncoder().encode(JSON.stringify(v)).buffer as ArrayBuffer;

  it("parses gzipped input", async () => {
    const r = await parseFile<{ name: string }>(gz(cards));
    expect(r[0]?.name).toBe("Sol Ring");
  });

  it("parses already-decoded input (host served Content-Encoding: gzip)", async () => {
    const r = await parseFile<{ name: string }>(plain(cards));
    expect(r[0]?.name).toBe("Sol Ring");
  });
});

describe("compact cards file (cards.v2.json.gz)", () => {
  const LEG = Object.fromEntries(
    LEGALITY_FORMATS.map((f) => [f, f === "commander" ? "banned" : "legal"] as const),
  );
  const V2 = "cards.v2.json.gz";

  /** A data branch after the change: meta names the compact file; the old file is still published. */
  function newServer(builtAt: string, cardsFile: string = V2) {
    const base = server(builtAt);
    const fetcher = async (url: string) => {
      const name = url.split("/").pop();
      if (name === "meta.json") {
        await base.fetcher(url);
        return new Response(JSON.stringify({ schemaVersion: CARD_SCHEMA_VERSION, builtAt, cardsFile }));
      }
      if (name === V2) {
        base.requests.push(name);
        return new Response(gz([{ oid: "a", name: `Card ${builtAt}`, leg: encodeLegality(LEG) }]));
      }
      return base.fetcher(url);
    };
    return { ...base, fetcher: fetcher as unknown as typeof fetch };
  }

  it("downloads the file meta.json names, decodes legality and caches it under its own name", async () => {
    const cache = new MemCache();
    const s = newServer("t1");
    const r = await loadCards(opts(s, cache));
    expect([...s.requests].sort()).toEqual([V2, "meta.json"]);
    expect(r.cards[0]?.leg).toEqual(LEG);
    expect([...cache.files.keys()].sort()).toEqual([V2, "meta.json"]);
  });

  it("reads it back from the cache without downloading again", async () => {
    const cache = new MemCache();
    await loadCards(opts(newServer("t1"), cache));
    const s = newServer("t1");
    const r = await loadCards(opts(s, cache));
    expect(s.requests).toEqual(["meta.json"]);
    expect(r.cards[0]?.leg).toEqual(LEG);
    s.setDown(true);
    expect((await loadCards(opts(s, cache))).stale).toBe(true);
  });

  it("replaces the copy an older app cached, and never writes the new format into its row", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    await loadCards(opts(newServer("t2"), cache));
    expect([...cache.files.keys()].sort()).toEqual([V2, "meta.json"]);
  });

  it("keeps the old copy when the new one cannot be saved", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const put = cache.put.bind(cache);
    cache.put = async (f) => {
      if (f.name === V2) throw new Error("quota");
      await put(f);
    };
    await loadCards(opts(newServer("t2"), cache));
    expect(cache.files.get("cards.json.gz")?.builtAt).toBe("t1");
  });

  it("uses a copy cached by an older app: current build, or offline", async () => {
    const cache = new MemCache();
    await loadCards(opts(server("t1"), cache));
    const s = newServer("t1");
    const r = await loadCards(opts(s, cache));
    expect(s.requests).toEqual(["meta.json"]);
    expect(r.cards[0]?.name).toBe("Card t1");
    s.setDown(true);
    expect((await loadCards(opts(s, cache))).cards[0]?.name).toBe("Card t1");
  });

  it("goes back to cards.json.gz when meta.json no longer names the compact file", async () => {
    const cache = new MemCache();
    await loadCards(opts(newServer("t1"), cache));
    const s = server("t2");
    const r = await loadCards(opts(s, cache));
    expect([...s.requests].sort()).toEqual(["cards.json.gz", "meta.json"]);
    expect(r.cards[0]?.name).toBe("Card t2");
    expect([...cache.files.keys()].sort()).toEqual(["cards.json.gz", "meta.json"]);
  });

  it("ignores a file name it does not know and reads cards.json.gz", async () => {
    const s = newServer("t1", "cards.v9.json.gz");
    await loadCards(opts(s, new MemCache()));
    expect([...s.requests].sort()).toEqual(["cards.json.gz", "meta.json"]);
  });

  /** The compact file is missing (404) although meta.json names it. */
  function without(builtAt: string, ...missing: string[]) {
    const s = newServer(builtAt);
    const fetcher = async (url: string) => {
      const name = url.split("/").pop() as string;
      if (!missing.includes(name)) return s.fetcher(url);
      s.requests.push(name);
      return new Response("nope", { status: 404 });
    };
    return { ...s, fetcher: fetcher as unknown as typeof fetch };
  }

  it("falls back to cards.json.gz on a first visit when the compact file cannot be downloaded", async () => {
    const cache = new MemCache();
    const s = without("t1", V2);
    const r = await loadCards(opts(s, cache));
    expect([...s.requests].sort()).toEqual(["cards.json.gz", V2, "meta.json"]);
    expect(r.cards[0]?.name).toBe("Card t1");
    expect(r.stale).toBe(false);
    expect([...cache.files.keys()].sort()).toEqual(["cards.json.gz", "meta.json"]);
    const next = newServer("t1");
    await loadCards(opts(next, cache));
    expect(next.requests).toEqual(["meta.json"]);
  });

  it("falls back to cards.json.gz when the only cached copy is damaged", async () => {
    const cache = new MemCache();
    await loadCards(opts(newServer("t1"), cache));
    cache.files.set(V2, corrupt(V2));
    const r = await loadCards(opts(without("t1", V2), cache));
    expect(r.cards[0]?.name).toBe("Card t1");
    expect(r.stale).toBe(false);
  });

  it("prefers the cached copy over downloading cards.json.gz when the compact file fails", async () => {
    const cache = new MemCache();
    await loadCards(opts(newServer("t1"), cache));
    const s = without("t2", V2);
    const r = await loadCards(opts(s, cache));
    expect(r.stale).toBe(true);
    expect(s.requests).not.toContain("cards.json.gz");
  });

  it("fails clearly on a first visit when neither card file can be downloaded", async () => {
    const p = loadCards(opts(without("t1", V2, "cards.json.gz"), new MemCache()));
    await expect(p).rejects.toThrow(/Could not download/);
  });

  it("drops a damaged compact copy and downloads it again", async () => {
    const cache = new MemCache();
    await loadCards(opts(newServer("t1"), cache));
    cache.files.set(V2, { name: V2, builtAt: "t1", bytes: gz([{ oid: "a", name: "x", leg: "??" }]) });
    const s = newServer("t1");
    const r = await loadCards(opts(s, cache));
    expect([...s.requests].sort()).toEqual([V2, "meta.json"]);
    expect(r.cards[0]?.leg).toEqual(LEG);
  });
});
