import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BULK_DATA_URL, createThrottle, downloadBulk, USER_AGENT } from "../src/scryfall/bulk.ts";

const listing = (stamp: string) => ({
  object: "list",
  data: [
    { type: "all_cards", updated_at: stamp, download_uri: "https://d/all" },
    { type: "oracle_cards", updated_at: stamp, download_uri: "https://d/o" },
    { type: "default_cards", updated_at: stamp, download_uri: "https://d/d" },
  ],
});

function fakeEnv(stamp: string) {
  const calls: { url: string; headers: Record<string, string>; at: number }[] = [];
  let clock = 1000;
  const f = (async (url: string, init: { headers: Record<string, string> }) => {
    calls.push({ url, headers: init.headers, at: clock });
    if (url === BULK_DATA_URL) return Response.json(listing(stamp));
    return new Response(`[{"from":"${url}"}]`);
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
    expect(env.calls.map((c) => c.url)).toEqual([BULK_DATA_URL, "https://d/o", "https://d/d"]);
    for (const c of env.calls) {
      expect(c.headers["User-Agent"]).toBe(USER_AGENT);
      expect(c.headers.Accept).toBeTruthy();
    }
    for (let i = 1; i < env.calls.length; i++) {
      expect((env.calls[i]?.at ?? 0) - (env.calls[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(100);
    }
    expect(await readFile(res.oracle_cards.path, "utf8")).toContain("d/o");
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
