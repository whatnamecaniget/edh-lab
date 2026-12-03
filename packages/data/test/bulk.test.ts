import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { BULK_DATA_URL, createThrottle, downloadBulk, USER_AGENT } from "../src/scryfall/bulk.ts";
import { streamCards } from "../src/scryfall/compact.ts";

const listing = (stamp: string) => ({
  object: "list",
  data: [
    { type: "all_cards", updated_at: stamp, jsonl_download_uri: "https://d/all.jsonl.gz" },
    {
      type: "oracle_cards",
      updated_at: stamp,
      jsonl_download_uri: "https://d/o.jsonl.gz",
      compressed_size: 1,
    },
    {
      type: "default_cards",
      updated_at: stamp,
      jsonl_download_uri: "https://d/d.jsonl.gz",
      compressed_size: 1,
    },
  ],
});

function fakeEnv(stamp: string) {
  const calls: { url: string; headers: Record<string, string>; at: number }[] = [];
  let clock = 1000;
  const f = (async (url: string, init: { headers: Record<string, string> }) => {
    calls.push({ url, headers: init.headers, at: clock });
    if (url === BULK_DATA_URL) return Response.json(listing(stamp));
    return new Response(gzipSync(`{"from":"${url}"}\n{"n":2}\n`));
  }) as unknown as typeof fetch;
  return {
    calls,
    deps: {
      fetch: f,
      now: () => clock,
      sleep: async (ms: number) => {
        clock += ms;
      },
    },
  };
}

describe("createThrottle", () => {
  it("spaces calls at least gap apart", async () => {
    let clock = 0;
    const t = createThrottle(100, {
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });
    await t();
    clock += 30;
    await t();
    expect(clock).toBe(100);
  });
});

describe("downloadBulk", () => {
  it("fetches only the listing plus oracle_cards and default_cards, with UA and Accept", async () => {
    const dir = await mkdtemp(join(tmpdir(), "edh-bulk-"));
    const env = fakeEnv("2026-01-01T00:00:00.000+00:00");
    const res = await downloadBulk(dir, env.deps);
    expect(env.calls.map((c) => c.url)).toEqual([
      BULK_DATA_URL,
      "https://d/o.jsonl.gz",
      "https://d/d.jsonl.gz",
    ]);
    for (const c of env.calls) {
      expect(c.headers["User-Agent"]).toBe(USER_AGENT);
      expect(c.headers.Accept).toBeTruthy();
    }
    for (let i = 1; i < env.calls.length; i++) {
      expect((env.calls[i]?.at ?? 0) - (env.calls[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(100);
    }
    expect(res.oracle_cards.path.endsWith(".jsonl.gz")).toBe(true);
    const cards: unknown[] = [];
    for await (const c of streamCards(res.oracle_cards.path)) cards.push(c);
    expect(cards).toEqual([{ from: "https://d/o.jsonl.gz" }, { n: 2 }]);
    expect(res.default_cards.updatedAt).toBe("2026-01-01T00:00:00.000+00:00");
  });

  it("reuses a cached file and removes stale versions", async () => {
    const dir = await mkdtemp(join(tmpdir(), "edh-bulk-"));
    await downloadBulk(dir, fakeEnv("2026-01-01T00:00:00.000+00:00").deps);
    const again = fakeEnv("2026-01-01T00:00:00.000+00:00");
    await downloadBulk(dir, again.deps);
    expect(again.calls).toHaveLength(1);

    await downloadBulk(dir, fakeEnv("2026-01-02T00:00:00.000+00:00").deps);
    const files = await readdir(dir);
    expect(files).toHaveLength(2);
    expect(files.every((f) => f.includes("20260102"))).toBe(true);
  });

  it("falls back to download_uri for the old listing shape", async () => {
    const dir = await mkdtemp(join(tmpdir(), "edh-bulk-"));
    const old = {
      data: [
        { type: "oracle_cards", updated_at: "2026-01-01", download_uri: "https://old/o" },
        { type: "default_cards", updated_at: "2026-01-01", download_uri: "https://old/d" },
      ],
    };
    const urls: string[] = [];
    const deps = {
      fetch: (async (url: string) => {
        urls.push(url);
        return url === BULK_DATA_URL ? Response.json(old) : new Response(gzipSync('{"a":1}\n'));
      }) as unknown as typeof fetch,
      now: () => 0,
      sleep: async () => {},
    };
    await downloadBulk(dir, deps);
    expect(urls).toEqual([BULK_DATA_URL, "https://old/o", "https://old/d"]);
  });

  it("fails when an entry is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "edh-bulk-"));
    const deps = {
      fetch: (async () => Response.json({ data: [] })) as typeof fetch,
      now: () => 0,
      sleep: async () => {},
    };
    await expect(downloadBulk(dir, deps)).rejects.toThrow(/oracle_cards/);
  });
});

describe("streamCards", () => {
  const write = async (name: string, data: Buffer | string) => {
    const dir = await mkdtemp(join(tmpdir(), "edh-stream-"));
    const p = join(dir, name);
    await writeFile(p, data);
    return p;
  };
  const collect = async (p: string) => {
    const out: unknown[] = [];
    for await (const c of streamCards(p)) out.push(c);
    return out;
  };

  it("throws on a truncated gzip file", async () => {
    const full = gzipSync('{"n":1}\n'.repeat(5000));
    const p = await write("t.jsonl.gz", full.subarray(0, Math.floor(full.length / 2)));
    await expect(collect(p)).rejects.toThrow();
  });

  it("reads CRLF line endings", async () => {
    const p = await write("c.jsonl", '{"n":1}\r\n{"n":2}\r\n');
    expect(await collect(p)).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it("skips blank and whitespace-only lines", async () => {
    const p = await write("b.jsonl.gz", gzipSync('\n{"n":1}\n\n  \n{"n":2}\n\n'));
    expect(await collect(p)).toEqual([{ n: 1 }, { n: 2 }]);
  });
});

describe("downloadBulk self-heal", () => {
  it("re-downloads a corrupt cached file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "edh-bulk-"));
    const stamp = "2026-01-01T00:00:00.000+00:00";
    const first = await downloadBulk(dir, fakeEnv(stamp).deps);
    const good = await readFile(first.oracle_cards.path);
    await writeFile(first.oracle_cards.path, good.subarray(0, good.length - 6));
    const again = fakeEnv(stamp);
    const res = await downloadBulk(dir, again.deps);
    expect(again.calls.map((c) => c.url)).toEqual([BULK_DATA_URL, "https://d/o.jsonl.gz"]);
    expect(await readFile(res.oracle_cards.path)).toEqual(good);
  });
});
