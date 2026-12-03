import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  buildNameIndex,
  type EdhrecFile,
  fetchEdhrec,
  packWithCap,
  parseCommanderPage,
  parsePopularity,
  slugify,
} from "../src/edhrec/edhrec.ts";
import { createRequester } from "../src/http.ts";
import { runWeekly } from "../src/weekly/run.ts";

const dir = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fx = async (f: string) => JSON.parse(await readFile(join(dir, f), "utf8"));

const ATRAXA = "Atraxa, Praetors' Voice";
const CARDS = [
  { oid: "oid-atraxa", name: ATRAXA },
  { oid: "oid-edgar", name: "Edgar Markov" },
  { oid: "oid-tekuthal", name: "Tekuthal, Inquiry Dominus" },
  { oid: "oid-sage", name: "Evolution Sage" },
];

/** Fake clock + scripted responses by URL; records call times. */
function env(routes: Record<string, () => Response>, gap = 1000, retries = 3) {
  const calls: { url: string; at: number }[] = [];
  const waits: number[] = [];
  let clock = 0;
  const http = createRequester(
    gap,
    {
      fetch: (async (url: string) => {
        calls.push({ url, at: clock });
        const r = routes[url.replace("https://json.edhrec.com/pages/", "")];
        return r ? r() : new Response("nope", { status: 404 });
      }) as unknown as typeof fetch,
      now: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    },
    { retries, baseMs: 100 },
  );
  return { http, calls, waits };
}

const json = (o: unknown) => () => new Response(JSON.stringify(o));

describe("EDHREC parsing", () => {
  it("parses the popularity listing", async () => {
    const list = parsePopularity(await fx("edhrec_popular.sample.json"));
    expect(list).toHaveLength(3);
    expect(list[0]).toMatchObject({
      name: "Y'shtola, Night's Blessed",
      slug: "yshtola-nights-blessed",
      rank: 1,
    });
    expect(list[1]?.slug).toBe("edgar-markov");
    expect(parsePopularity({})).toEqual([]);
  });

  it("parses a commander page: deck count, themes by count, inclusion percent, synergy, sorted", async () => {
    const p = parseCommanderPage(await fx("edhrec_commander.sample.json"));
    expect(p).not.toBeNull();
    expect(p?.name).toBe(ATRAXA);
    expect(p?.numDecks).toBe(46888);
    expect(p?.rank).toBe(4);
    expect(p?.themes.slice(0, 3)).toEqual(["infect", "plus-1-plus-1-counters", "planeswalkers"]);
    const t = p?.cards.find((c) => c.name === "Tekuthal, Inquiry Dominus");
    expect(t).toEqual({ name: "Tekuthal, Inquiry Dominus", inclusion: 67.1, synergy: 0.27 });
    const incl = (p?.cards ?? []).map((c) => c.inclusion);
    expect(incl).toEqual([...incl].sort((a, b) => b - a));
    expect(parseCommanderPage({ container: {} })).toBeNull();
  });

  it("slugifies like EDHREC", () => {
    expect(slugify(ATRAXA)).toBe("atraxa-praetors-voice");
    expect(slugify("Y'shtola, Night's Blessed")).toBe("yshtola-nights-blessed");
    expect(slugify("Esika, God of the Tree // The Prismatic Bridge")).toBe("esika-god-of-the-tree");
    expect(slugify("Jörn, Bjørn")).toBe("jorn-bjorn");
  });
});

describe("name index", () => {
  it("maps full names, face names and ignores case; full names beat face names", () => {
    const idx = buildNameIndex([
      { oid: "a", name: "Fire // Ice" },
      { oid: "b", name: "Fire" },
      { oid: "c", name: "Esika, God of the Tree // The Prismatic Bridge" },
    ]);
    expect(idx.byName("fire // ice")).toBe("a");
    expect(idx.byName("Fire")).toBe("b");
    expect(idx.byName("Ice")).toBe("a");
    expect(idx.byName("Esika, God of the Tree")).toBe("c");
    expect(idx.byName("Nope")).toBeUndefined();
    expect(idx.nameOf("c")).toContain("Prismatic");
  });
});

describe("fetchEdhrec", () => {
  const listing = async () => await fx("edhrec_popular.sample.json");
  const cmdr = async () => await fx("edhrec_commander.sample.json");

  it("maps to oracle ids, skips unmapped commanders and failed pages, drops unknown cards", async () => {
    const e = env({
      "commanders/year.json": json(await listing()),
      "commanders/edgar-markov.json": json(await cmdr()), // page name is Atraxa: mapped via page name
      "commanders/yshtola-nights-blessed.json": json(await cmdr()), // same page again; fine, id dedupes
    });
    const logs: string[] = [];
    const idx = buildNameIndex(CARDS.filter((c) => c.oid !== "oid-sage")); // Evolution Sage unknown
    const r = await fetchEdhrec({ http: e.http, index: idx, top: 3, log: (m) => logs.push(m) });
    // 3 listed: yshtola (page ok), edgar (page ok), third slug has no route -> 404 failed
    expect(r.stats).toMatchObject({ requested: 3, written: 2, failed: 1, skippedUnmapped: 0 });
    const c = r.file.commanders["oid-atraxa"];
    expect(c?.deckCount).toBe(46888);
    expect(c?.cards.map((x) => x[0])).toContain("oid-tekuthal");
    expect(c?.cards.map((x) => x[0])).not.toContain("oid-sage");
    expect(r.stats.droppedCards).toBeGreaterThan(0);
    expect(logs.some((l) => l.includes("skipped"))).toBe(true);
  });

  it("counts a commander missing from cards.json.gz as skipped", async () => {
    const e = env({
      "commanders/year.json": json(await listing()),
      "commanders/yshtola-nights-blessed.json": json(await cmdr()),
      "commanders/edgar-markov.json": json(await cmdr()),
    });
    const r = await fetchEdhrec({
      http: e.http,
      index: buildNameIndex([{ oid: "x", name: "Something Else" }]),
      top: 2,
    });
    expect(r.stats.skippedUnmapped).toBe(2);
    expect(r.stats.written).toBe(0);
  });

  it("keeps >= 1000 ms between requests and sets rank from the listing", async () => {
    const e = env({
      "commanders/year.json": json(await listing()),
      "commanders/yshtola-nights-blessed.json": json(await cmdr()),
      "commanders/edgar-markov.json": json(await cmdr()),
    });
    const r = await fetchEdhrec({ http: e.http, index: buildNameIndex(CARDS), top: 2 });
    expect(e.calls.length).toBe(3);
    for (let i = 1; i < e.calls.length; i++)
      expect((e.calls[i]?.at ?? 0) - (e.calls[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(1000);
    expect(r.file.commanders["oid-atraxa"]?.n).toBe(2); // last write wins; both pages are Atraxa
  });

  it("retries a 429 with backoff and then succeeds", async () => {
    let n = 0;
    const e = env({
      "commanders/year.json": json(await listing()),
      "commanders/yshtola-nights-blessed.json": () => {
        n++;
        return n < 3
          ? new Response("slow down", { status: 429, headers: { "retry-after": "2" } })
          : new Response(JSON.stringify(commanderJson));
      },
    });
    const commanderJson = await cmdr();
    const r = await fetchEdhrec({ http: e.http, index: buildNameIndex(CARDS), top: 1 });
    expect(n).toBe(3);
    expect(r.stats.written).toBe(1);
    expect(e.waits.some((w) => w >= 2000)).toBe(true);
  });

  it("throws when the popularity listing is down so the step can be skipped", async () => {
    const e = env({ "commanders/year.json": () => new Response("x", { status: 503 }) }, 1000, 1);
    await expect(fetchEdhrec({ http: e.http, index: buildNameIndex(CARDS) })).rejects.toThrow(/listing/);
  });

  it("fetches extra commanders by oracle id, name or slug, once each", async () => {
    const e = env({
      "commanders/year.json": json(await listing()),
      "commanders/yshtola-nights-blessed.json": json(await cmdr()),
      "commanders/edgar-markov.json": json(await cmdr()),
      "commanders/atraxa-praetors-voice.json": json(await cmdr()),
      "commanders/some-slug.json": json(await cmdr()),
    });
    await fetchEdhrec({
      http: e.http,
      index: buildNameIndex(CARDS),
      top: 2,
      extra: ["oid-atraxa", ATRAXA, "some-slug", "oid-edgar"],
    });
    const urls = e.calls.map((c) => c.url.split("/").pop());
    expect(urls.filter((u) => u === "atraxa-praetors-voice.json")).toHaveLength(1);
    expect(urls).toContain("some-slug.json");
    expect(urls.filter((u) => u === "edgar-markov.json")).toHaveLength(1);
  });

  it("caps cards per commander", async () => {
    const e = env({
      "commanders/year.json": json(await listing()),
      "commanders/yshtola-nights-blessed.json": json(await cmdr()),
    });
    const r = await fetchEdhrec({ http: e.http, index: buildNameIndex(CARDS), top: 1, maxCards: 1 });
    expect(Object.values(r.file.commanders)[0]?.cards).toHaveLength(1);
  });
});

describe("fetchEdhrec abort rules", () => {
  const manyListing = () => ({
    container: {
      json_dict: {
        cardlists: [
          {
            cardviews: Array.from({ length: 30 }, (_, i) => ({
              name: `Cmd ${i}`,
              slug: `cmd-${i}`,
              rank: i + 1,
              num_decks: 10,
            })),
          },
        ],
      },
    },
  });

  it("aborts after 8 consecutive failures, keeping earlier commanders", async () => {
    const page = await fx("edhrec_commander.sample.json");
    const e = env({
      "commanders/year.json": json(manyListing()),
      "commanders/cmd-0.json": json(page),
    });
    const logs: string[] = [];
    const r = await fetchEdhrec({
      http: e.http,
      index: buildNameIndex(CARDS),
      top: 30,
      log: (m) => logs.push(m),
    });
    expect(r.stats.written).toBe(1);
    expect(r.stats.failed).toBe(8);
    expect(r.stats.aborted).toMatch(/consecutive/);
    expect(e.calls.length).toBe(1 + 1 + 8);
    expect(logs.some((l) => l.startsWith("EDHREC ABORTED"))).toBe(true);
  });

  it("throws (step skipped) when it aborts with nothing written", async () => {
    const e = env({ "commanders/year.json": json(manyListing()) });
    await expect(fetchEdhrec({ http: e.http, index: buildNameIndex(CARDS), top: 30 })).rejects.toThrow(
      /aborted/,
    );
  });

  it("stops at once on HTTP 403 with no further requests", async () => {
    const page = await fx("edhrec_commander.sample.json");
    const e = env({
      "commanders/year.json": json(manyListing()),
      "commanders/cmd-0.json": json(page),
      "commanders/cmd-1.json": () => new Response("blocked", { status: 403 }),
    });
    const r = await fetchEdhrec({ http: e.http, index: buildNameIndex(CARDS), top: 30 });
    expect(r.stats.aborted).toBe("HTTP 403");
    expect(r.stats.written).toBe(1);
    expect(e.calls.length).toBe(3);
  });

  it("stops on a 429 that persists after retries", async () => {
    const e = env(
      {
        "commanders/year.json": json(manyListing()),
        "commanders/cmd-0.json": () => new Response("x", { status: 429 }),
      },
      1000,
      1,
    );
    await expect(fetchEdhrec({ http: e.http, index: buildNameIndex(CARDS), top: 30 })).rejects.toThrow(
      /HTTP 429/,
    );
  });

  it("aborts when the deadline passes, keeping partial results", async () => {
    const page = await fx("edhrec_commander.sample.json");
    const routes: Record<string, () => Response> = { "commanders/year.json": json(manyListing()) };
    for (let i = 0; i < 30; i++) routes[`commanders/cmd-${i}.json`] = json(page);
    const e = env(routes);
    let t = 0;
    const r = await fetchEdhrec({
      http: e.http,
      index: buildNameIndex(CARDS),
      top: 30,
      deadlineMs: 2500,
      clockMs: () => (t += 1000),
    });
    expect(r.stats.aborted).toBe("deadline reached");
    expect(r.stats.written).toBeGreaterThanOrEqual(1);
    expect(r.stats.written).toBeLessThan(30);
  });
});

describe("size cap", () => {
  it("trims card lists until the gz fits", () => {
    let seed = 1;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed.toString(16).padStart(8, "0");
    };
    const file: EdhrecFile = { schemaVersion: 1, builtAt: "x", commanders: {} };
    for (let i = 0; i < 20; i++)
      file.commanders[`c${i}`] = {
        deckCount: 1,
        themes: [],
        cards: Array.from(
          { length: 250 },
          () => [rnd() + rnd() + rnd(), 12.3, 0.1] as [string, number, number],
        ),
      };
    const full = gzipSync(JSON.stringify(file)).length;
    const { gz, trimmedTo } = packWithCap(file, Math.floor(full / 2));
    expect(trimmedTo).not.toBeNull();
    expect(gz.length).toBeLessThanOrEqual(Math.floor(full / 2));
    expect(file.commanders.c0?.cards.length).toBeLessThan(250);
  });
});

describe("weekly edhrec step", () => {
  it("writes edhrec.json.gz and meta counts", async () => {
    const out = await mkdtemp(join(tmpdir(), "edhrec-"));
    const cardsPath = join(out, "cards.json.gz");
    await writeFile(cardsPath, gzipSync(JSON.stringify(CARDS)));
    const e = env({
      "commanders/year.json": json(await fx("edhrec_popular.sample.json")),
      "commanders/yshtola-nights-blessed.json": json(await fx("edhrec_commander.sample.json")),
    });
    const meta = await runWeekly({
      out,
      targets: ["edhrec"],
      cardsPath,
      edhrecTop: 1,
      http: { edhrec: e.http },
      log: () => {},
    });
    expect(meta.counts.edhrecCommanders).toBe(1);
    const file = JSON.parse(gunzipSync(await readFile(join(out, "edhrec.json.gz"))).toString()) as EdhrecFile;
    expect(file.commanders["oid-atraxa"]?.cards[0]).toHaveLength(3);
  });

  it("a total EDHREC outage is logged and skipped without throwing or writing the file", async () => {
    const out = await mkdtemp(join(tmpdir(), "edhrec-"));
    const cardsPath = join(out, "cards.json.gz");
    await writeFile(cardsPath, gzipSync(JSON.stringify(CARDS)));
    const e = env({}, 1000, 1);
    const logs: string[] = [];
    const meta = await runWeekly({
      out,
      targets: ["edhrec"],
      cardsPath,
      http: { edhrec: e.http },
      log: (m) => logs.push(m),
    });
    expect(meta.counts.edhrecCommanders).toBeUndefined();
    expect(logs.some((l) => l.startsWith("EDHREC SKIPPED"))).toBe(true);
    await expect(readFile(join(out, "edhrec.json.gz"))).rejects.toThrow();
    await expect(readFile(join(out, "meta-weekly.json"), "utf8")).resolves.toContain("schemaVersion");
  });
});
