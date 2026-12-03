import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { BANNED_AS_COMPANION } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { createRequester, type Requester } from "../src/http.ts";
import { MIN_REQUEST_GAP_MS, USER_AGENT } from "../src/scryfall/bulk.ts";
import { DEFAULT_ROLE_TAGS, fetchRoles, parseTagList, searchOracleIds } from "../src/scryfall/roles.ts";
import { fetchCombos, normaliseIdentity, parseVariant, type SpellbookPage } from "../src/spellbook/combos.ts";
import { fixtureFetch } from "../src/weekly/fixtures.ts";
import {
  checkOverride,
  fetchOverrides,
  findStaleOverrides,
  MANUAL_OVERRIDES,
  staleLogLine,
} from "../src/weekly/overrides.ts";
import { fetchRules, parseRulesUrl } from "../src/weekly/rules.ts";
import { parseOnly, runWeekly } from "../src/weekly/run.ts";

const dir = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const gap = (c: { at: number }[]) => (c[1]?.at ?? 0) - (c[0]?.at ?? 0);
const fx = async (f: string) => JSON.parse(await readFile(join(dir, f), "utf8"));

/** Requester over the fixture fetch with a fake clock; records calls. */
function env(gap: number) {
  const calls: { url: string; headers: Record<string, string>; at: number }[] = [];
  let clock = 0;
  const inner = fixtureFetch(dir);
  const http = createRequester(gap, {
    fetch: (async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, headers: init.headers, at: clock });
      return inner(url);
    }) as unknown as typeof fetch,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
  });
  return { http, calls };
}

describe("Spellbook", () => {
  it("parses a variant: cards, produces, identity, popularity, bracket, short text", async () => {
    const page = (await fx("spellbook_page1.json")) as SpellbookPage;
    const c = parseVariant(page.results[0] as never);
    expect(c).toEqual({
      id: "1414-2730",
      cards: [
        { name: "Thassa's Oracle", oracleId: "aaaaaaaa-0000-4000-8000-000000000001", zone: "H" },
        { name: "Demonic Consultation", oracleId: "aaaaaaaa-0000-4000-8000-000000000002", zone: "H" },
      ],
      produces: ["Win the game"],
      identity: "UB",
      popularity: 90210,
      bracketTag: "R",
      prerequisites: "Your library has no cards in it other than the named ones.",
      steps: expect.stringContaining("Demonic Consultation"),
    });
  });

  it("keeps card state and commander flag; drops non-commander-legal and empty variants", async () => {
    const p1 = (await fx("spellbook_page1.json")) as SpellbookPage;
    const p2 = (await fx("spellbook_page2.json")) as SpellbookPage;
    expect(parseVariant(p1.results[1] as never)).toBeNull();
    expect(parseVariant(p2.results[1] as never)).toBeNull();
    const k = parseVariant(p2.results[0] as never);
    expect(k?.cards[0]).toMatchObject({ state: "untapped", commander: true, zone: "B" });
    expect(k?.identity).toBe("UG");
    expect(k?.popularity).toBeUndefined();
  });

  it("orders identity WUBRG and maps colourless", () => {
    expect(normaliseIdentity("GWB")).toBe("WBG");
    expect(normaliseIdentity("C")).toBe("");
    expect(normaliseIdentity("")).toBe("");
    expect(normaliseIdentity(undefined)).toBe("");
  });

  it("pages through `next`, throttles >= 200 ms, sends UA", async () => {
    const e = env(250);
    const combos = await fetchCombos({ http: e.http });
    expect(combos.map((c) => c.id)).toEqual(["1414-2730", "77-88"]);
    expect(e.calls).toHaveLength(2);
    expect(e.calls[0]?.url).toContain("https://backend.commanderspellbook.com/variants/?");
    expect(e.calls[1]?.url).toContain("offset=2");
    expect(gap(e.calls)).toBeGreaterThanOrEqual(200);
    for (const c of e.calls) expect(c.headers["User-Agent"]).toBe(USER_AGENT);
  });

  it("honours maxPages and fails on HTTP errors", async () => {
    const e = env(250);
    expect(await fetchCombos({ http: e.http, maxPages: 1 })).toHaveLength(1);
    const bad = createRequester(0, {
      fetch: (async () => new Response("no", { status: 400 })) as unknown as typeof fetch,
      sleep: async () => {},
    });
    await expect(fetchCombos({ http: bad })).rejects.toThrow(/HTTP 400/);
  });
});

describe("roles", () => {
  it("follows next_page, dedupes, falls back to card_faces oracle ids, sorts", async () => {
    const e = env(MIN_REQUEST_GAP_MS);
    const ids = await searchOracleIds("otag:ramp f:commander", e.http);
    expect(ids).toEqual([
      "bbbbbbbb-0000-4000-8000-000000000001",
      "bbbbbbbb-0000-4000-8000-000000000002",
      "bbbbbbbb-0000-4000-8000-000000000003",
    ]);
    expect(e.calls).toHaveLength(2);
    expect(decodeURIComponent(e.calls[0]?.url ?? "")).toContain("q=otag:ramp f:commander");
    expect(e.calls[0]?.url).toContain("unique=cards");
    expect(gap(e.calls)).toBeGreaterThanOrEqual(100);
  });

  it("treats 404 as an empty tag", async () => {
    const http = createRequester(0, {
      fetch: (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch,
      sleep: async () => {},
    });
    expect(await fetchRoles({ tags: ["nonsense"], http })).toEqual({ nonsense: [] });
  });

  it("uses a configurable tag list, defaulting to the documented tags", async () => {
    const e = env(0);
    const out = await fetchRoles({ tags: ["draw", "tutor"], http: e.http });
    expect(Object.keys(out)).toEqual(["draw", "tutor"]);
    expect(DEFAULT_ROLE_TAGS).toEqual(
      expect.arrayContaining([
        "ramp",
        "draw",
        "removal",
        "boardwipe",
        "tutor",
        "counterspell",
        "protects-creature",
      ]),
    );
    expect(parseTagList(" Ramp, draw ,,Boardwipe")).toEqual(["ramp", "draw", "boardwipe"]);
  });

  it("retries 429 with backoff", async () => {
    let n = 0;
    const http = createRequester(0, {
      fetch: (async () =>
        ++n === 1
          ? new Response("", { status: 429 })
          : new Response('{"data":[]}')) as unknown as typeof fetch,
      sleep: async () => {},
    });
    expect(await searchOracleIds("otag:x", http)).toEqual([]);
    expect(n).toBe(2);
  });
});

describe("overrides", () => {
  it("includes the hand-maintained Lutri companion ban and Game Changers", async () => {
    const o = await fetchOverrides({ http: env(0).http });
    expect(o.overrides).toBe(MANUAL_OVERRIDES);
    expect(o.overrides).toContainEqual(
      expect.objectContaining({ name: "Lutri, the Spellchaser", scope: "companion", since: "2026-02-09" }),
    );
    expect(o.gameChangers).toHaveLength(3);
    expect(o.staleOverrides).toEqual([]);
  });

  it("every override has the documented schema fields", () => {
    for (const o of MANUAL_OVERRIDES) {
      expect(o.name).not.toBe("");
      expect(o.format).toBe("commander");
      expect(["companion", "commander", "deck"]).toContain(o.scope);
      expect(["legal", "not_legal", "banned", "restricted"]).toContain(o.scryfallStatus);
      expect(o.since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(o.reason).not.toBe("");
      expect(o.source).not.toBe("");
    }
  });

  it("flags the override as obsolete when Scryfall now reports Lutri banned (fetch, log line)", async () => {
    const base = env(0).http;
    const banned: Requester = {
      get: async (url, accept) =>
        url.includes("/cards/named")
          ? new Response(JSON.stringify({ legalities: { commander: "banned" } }))
          : base.get(url, accept),
    };
    const lines: string[] = [];
    const o = await fetchOverrides({ http: banned, log: (m) => lines.push(m) });
    expect(o.staleOverrides).toEqual([
      expect.objectContaining({ name: "Lutri, the Spellchaser", kind: "obsolete", current: "banned" }),
    ]);
    expect(lines).toEqual([expect.stringMatching(/^OVERRIDE STALE: Lutri, the Spellchaser \(obsolete\)/)]);
  });

  /** Scryfall requester where the named lookup is replaced by `named`; everything else uses fixtures. */
  function withNamed(named: () => Promise<Response>): Requester {
    const base = env(0).http;
    return {
      get: (url, accept) => (url.includes("/cards/named") ? named() : base.get(url, accept)),
    };
  }

  it("a throwing named lookup is logged and becomes an unverified stale entry, not a failure", async () => {
    const lines: string[] = [];
    const o = await fetchOverrides({
      http: withNamed(async () => {
        throw new Error("socket hang up");
      }),
      log: (m) => lines.push(m),
    });
    expect(o.staleOverrides).toEqual([
      expect.objectContaining({ name: "Lutri, the Spellchaser", kind: "unverified" }),
    ]);
    expect(
      lines.some((l) => l.includes("OVERRIDE CHECK FAILED: Lutri, the Spellchaser: socket hang up")),
    ).toBe(true);
    expect(lines.some((l) => l.startsWith("OVERRIDE STALE: Lutri, the Spellchaser (unverified)"))).toBe(true);
  });

  it("a 500 from the named lookup becomes an unverified stale entry, not a failure", async () => {
    const o = await fetchOverrides({
      http: withNamed(async () => new Response("boom", { status: 500 })),
    });
    expect(o.staleOverrides).toEqual([
      expect.objectContaining({ name: "Lutri, the Spellchaser", kind: "unverified" }),
    ]);
    expect(o.gameChangers).toHaveLength(3);
  });

  it("runWeekly still writes overrides.json with the unverified entry when the lookup fails", async () => {
    const out = await mkdtemp(join(tmpdir(), "edh-ov-"));
    const meta = await runWeekly({
      out,
      targets: ["overrides"],
      http: { scryfall: withNamed(async () => new Response("boom", { status: 500 })) },
    });
    expect(meta.counts.staleOverrides).toBe(1);
    const written = JSON.parse(await readFile(join(out, "overrides.json"), "utf8"));
    expect(written.staleOverrides).toEqual([
      expect.objectContaining({ name: "Lutri, the Spellchaser", kind: "unverified" }),
    ]);
  });

  it("the companion-scoped overrides are exactly core's BANNED_AS_COMPANION set (cross-package guard)", () => {
    const fromData = MANUAL_OVERRIDES.filter((o) => o.scope === "companion")
      .map((o) => o.name)
      .sort();
    expect(fromData).toEqual([...BANNED_AS_COMPANION].sort());
  });
});

describe("stale override check", () => {
  const lutri = MANUAL_OVERRIDES.find((o) => o.name === "Lutri, the Spellchaser");
  if (!lutri) throw new Error("Lutri override missing");
  const name = lutri.name;

  it("returns null when Scryfall still agrees with the override", () => {
    expect(checkOverride(lutri, "legal")).toBeNull();
  });

  it("is obsolete when Scryfall reports banned", () => {
    expect(checkOverride(lutri, "banned")).toMatchObject({ name, kind: "obsolete", current: "banned" });
  });

  it("is changed for any other new value", () => {
    expect(checkOverride(lutri, "not_legal")).toMatchObject({ name, kind: "changed", current: "not_legal" });
    expect(checkOverride(lutri, "restricted")).toMatchObject({ kind: "changed", current: "restricted" });
  });

  it("is unverified when Scryfall gives no legality for the card", () => {
    expect(checkOverride(lutri, undefined)).toMatchObject({ name, kind: "unverified", expected: "legal" });
  });

  it("findStaleOverrides keeps only the overrides that no longer match, by name", () => {
    const other = { ...lutri, name: "Other Card" };
    const out = findStaleOverrides(
      [lutri, other],
      new Map([
        [name, "legal"],
        ["Other Card", "not_legal"],
      ]),
    );
    expect(out.map((s) => s.name)).toEqual(["Other Card"]);
    expect(out[0]?.kind).toBe("changed");
  });

  it("staleLogLine starts with the loud OVERRIDE STALE prefix", () => {
    const s = checkOverride(lutri, "banned");
    expect(s && staleLogLine(s)).toMatch(/^OVERRIDE STALE: Lutri, the Spellchaser \(obsolete\): /);
  });
});

describe("rules", () => {
  it("parses the .txt link and percent-encodes spaces", async () => {
    const html = await readFile(join(dir, "rules_page.sample.html"), "utf8");
    expect(parseRulesUrl(html)).toBe(
      "https://media.wizards.com/2026/downloads/MagicCompRules%2020261106.txt",
    );
    expect(
      parseRulesUrl("[TXT](<https://media.wizards.com/2026/downloads/MagicCompRules 20261106.txt>)"),
    ).toBe("https://media.wizards.com/2026/downloads/MagicCompRules%2020261106.txt");
    expect(() => parseRulesUrl("<a href='x.pdf'>")).toThrow(/no Comprehensive Rules/);
  });

  it("downloads the text", async () => {
    const r = await fetchRules({ http: env(0).http });
    expect(r.url.endsWith("20261106.txt")).toBe(true);
    expect(r.text).toContain("903. Commander");
  });
});

describe("runWeekly / --only", () => {
  it("parseOnly validates targets", () => {
    expect(parseOnly(undefined)).toEqual({ cards: true, weekly: [] });
    expect(parseOnly("combos,roles,rules")).toEqual({ cards: false, weekly: ["combos", "roles", "rules"] });
    expect(parseOnly("cards,rules")).toEqual({ cards: true, weekly: ["rules"] });
    expect(() => parseOnly("bogus")).toThrow(/unknown --only/);
  });

  it("writes only the selected files and counts them in meta-weekly.json", async () => {
    const out = await mkdtemp(join(tmpdir(), "edh-weekly-"));
    const e = env(0);
    const meta = await runWeekly({
      out,
      targets: ["combos", "roles", "overrides", "rules"],
      tags: ["ramp"],
      http: { spellbook: e.http, scryfall: e.http, wizards: e.http },
      now: () => new Date("2026-12-07T03:41:00Z"),
    });
    expect(meta.counts).toEqual({ combos: 2, roles: 1, gameChangers: 3, staleOverrides: 0 });
    const combos = JSON.parse(gunzipSync(await readFile(join(out, "combos.json.gz"))).toString());
    expect(combos).toHaveLength(2);
    const roles = JSON.parse(await readFile(join(out, "roles.json"), "utf8"));
    expect(roles.ramp).toHaveLength(3);
    expect(gunzipSync(await readFile(join(out, "rules.txt.gz"))).toString()).toContain("903.");
    expect(JSON.parse(await readFile(join(out, "overrides.json"), "utf8")).schemaVersion).toBe(1);
    expect(JSON.parse(await readFile(join(out, "meta-weekly.json"), "utf8")).builtAt).toBe(
      "2026-12-07T03:41:00.000Z",
    );

    const out2 = await mkdtemp(join(tmpdir(), "edh-weekly-"));
    await runWeekly({ out: out2, targets: ["rules"], http: { wizards: e.http } });
    await expect(readFile(join(out2, "combos.json.gz"))).rejects.toThrow();
  });
});

describe("429 handling", () => {
  const mk = (responses: Response[]) => {
    const sleeps: number[] = [];
    let i = 0;
    const http = createRequester(0, {
      fetch: (async () => responses[Math.min(i++, responses.length - 1)]) as unknown as typeof fetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    return { http, sleeps, calls: () => i };
  };

  it("backs off exponentially on repeated 429 and then succeeds", async () => {
    const e = mk([new Response("", { status: 429 }), new Response("", { status: 429 }), new Response("ok")]);
    expect((await e.http.get("u")).status).toBe(200);
    expect(e.sleeps).toEqual([1000, 2000]);
  });

  it("honours Retry-After seconds when larger than the backoff", async () => {
    const e = mk([new Response("", { status: 429, headers: { "Retry-After": "30" } }), new Response("ok")]);
    await e.http.get("u");
    expect(e.sleeps).toEqual([30_000]);
  });

  it("reports each retry through onRetry", async () => {
    const seen: { status: number; attempt: number; waitMs: number }[] = [];
    const responses = [
      new Response("", { status: 429, headers: { "Retry-After": "60" } }),
      new Response("ok"),
    ];
    let i = 0;
    const http = createRequester(
      0,
      { fetch: (async () => responses[i++]) as unknown as typeof fetch, sleep: async () => {} },
      { onRetry: (r) => seen.push(r) },
    );
    await http.get("https://x/y");
    expect(seen).toEqual([{ url: "https://x/y", status: 429, attempt: 1, waitMs: 60_000 }]);
  });

  it("caps the wait and retries at least 3 times before giving up", async () => {
    const e = mk([new Response("", { status: 429, headers: { "Retry-After": "99999" } })]);
    expect((await e.http.get("u")).status).toBe(429);
    expect(e.calls()).toBeGreaterThanOrEqual(4);
    expect(Math.max(...e.sleeps)).toBeLessThanOrEqual(120_000);
  });
});

describe("combo cap", () => {
  it("stops paging once maxCombos is reached", async () => {
    const e = env(250);
    const combos = await fetchCombos({ http: e.http, maxCombos: 1 });
    expect(combos).toHaveLength(1);
    expect(e.calls).toHaveLength(1);
  });

  it("asks for the server's page size cap of 100", async () => {
    const e = env(250);
    await fetchCombos({ http: e.http, maxPages: 1 });
    expect(e.calls[0]?.url).toContain("limit=100");
  });
});
