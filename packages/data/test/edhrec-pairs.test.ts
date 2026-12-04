import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type CompactCard, pairKey } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { buildNameIndex, fetchEdhrec } from "../src/edhrec/edhrec.ts";
import { pairSlug, selectPairs } from "../src/edhrec/pairs.ts";
import { createRequester } from "../src/http.ts";

const dir = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fx = async (f: string) => JSON.parse(await readFile(join(dir, f), "utf8"));

function card(oid: string, name: string, text = "", type = "Legendary Creature — Human"): CompactCard {
  return {
    oid,
    name,
    layout: "normal",
    mc: "",
    mv: 2,
    type,
    text,
    ci: "",
    colors: "",
    kw: [],
    leg: { commander: "legal" },
    eur: 1,
    img: "",
    set: "tst",
    pow: "2",
  };
}

const thrasios = card("00-thrasios", "Thrasios, Triton Hero", "Partner");
const tymna = card("01-tymna", "Tymna the Weaver", "Partner");
const kraum = card("02-kraum", "Kraum, Ludevic's Opus", "Partner");
const plain = card("03-plain", "Plain Commander");
const pir = card("04-pir", "Pir, Imaginative Rascal", "Partner with Toothy, Imaginary Friend");
const toothy = card("05-toothy", "Toothy, Imaginary Friend", "Partner with Pir, Imaginative Rascal");
const atraxa = card("oid-atraxa", "Atraxa, Praetors' Voice");
const tekuthal = card("oid-tekuthal", "Tekuthal, Inquiry Dominus", "", "Legendary Creature — Phyrexian");
const ALL = [thrasios, tymna, kraum, plain, pir, toothy, atraxa, tekuthal];
const fetched = (...cs: CompactCard[]) => new Map(cs.map((c, i) => [c.oid, { n: i + 1 }]));

describe("pair keys and slugs", () => {
  it("pair key is the sorted oracle ids joined by +, in either order", () => {
    expect(pairKey(tymna.oid, thrasios.oid)).toBe("00-thrasios+01-tymna");
    expect(pairKey(thrasios.oid, tymna.oid)).toBe("00-thrasios+01-tymna");
  });

  it("pair slug: both commander slugs sorted alphabetically, joined with -", () => {
    expect(pairSlug("Tymna the Weaver", "Thrasios, Triton Hero")).toBe(
      "thrasios-triton-hero-tymna-the-weaver",
    );
    expect(pairSlug("Thrasios, Triton Hero", "Tymna the Weaver")).toBe(
      "thrasios-triton-hero-tymna-the-weaver",
    );
  });
});

describe("selectPairs", () => {
  it("CR 702.124h/j: pairs two Partner commanders and a Partner-with couple, never a partnerless card", () => {
    const keys = selectPairs(ALL, fetched(thrasios, tymna, kraum, plain, pir, toothy)).map((p) => p.key);
    expect(keys).toContain(pairKey(thrasios.oid, tymna.oid));
    expect(keys).toContain(pairKey(thrasios.oid, kraum.oid));
    expect(keys).toContain(pairKey(pir.oid, toothy.oid));
    expect(keys.some((k) => k.includes(plain.oid))).toBe(false);
    // CR 702.124f: Partner and Partner with never combine
    expect(keys).not.toContain(pairKey(thrasios.oid, pir.oid));
    expect(keys).toHaveLength(4);
  });

  it("only pairs among already fetched commanders", () => {
    const keys = selectPairs(ALL, fetched(thrasios, tymna)).map((p) => p.key);
    expect(keys).toEqual([pairKey(thrasios.oid, tymna.oid)]);
  });

  it("is bounded, most popular (lowest rank sum) first, and deterministic", () => {
    const f = fetched(kraum, thrasios, tymna); // ranks 1, 2, 3
    const two = selectPairs(ALL, f, 2).map((p) => p.key);
    expect(two).toEqual([pairKey(kraum.oid, thrasios.oid), pairKey(kraum.oid, tymna.oid)]);
    expect(selectPairs(ALL, f, 2)).toEqual(selectPairs([...ALL].reverse(), f, 2));
    expect(selectPairs(ALL, f, 0)).toEqual([]);
  });

  it("carries the pair-key order of the cards and the slug", () => {
    const [p] = selectPairs(ALL, fetched(tymna, thrasios));
    expect(p?.cards.map((c) => c.oid)).toEqual([thrasios.oid, tymna.oid]);
    expect(p?.slug).toBe("thrasios-triton-hero-tymna-the-weaver");
  });
});

describe("fetchEdhrec partner pairs", () => {
  const listing = (names: [string, string, number][]) => ({
    container: {
      json_dict: {
        cardlists: [{ cardviews: names.map(([name, slug, rank]) => ({ name, slug, rank, num_decks: 10 })) }],
      },
    },
  });

  async function run(opts: { pairRoute: boolean; maxPairs?: number; with403?: boolean }) {
    const page = await fx("edhrec_commander.sample.json");
    const calls: string[] = [];
    let clock = 0;
    const solo = (name: string) => ({
      ...page,
      container: {
        ...page.container,
        json_dict: { ...page.container.json_dict, card: { ...page.container.json_dict.card, name } },
      },
    });
    const routes: Record<string, () => Response> = {
      "commanders/year.json": () =>
        new Response(
          JSON.stringify(
            listing([
              [thrasios.name, "thrasios-triton-hero", 1],
              [tymna.name, "tymna-the-weaver", 2],
            ]),
          ),
        ),
      "commanders/thrasios-triton-hero.json": () => new Response(JSON.stringify(solo(thrasios.name))),
      "commanders/tymna-the-weaver.json": () => new Response(JSON.stringify(solo(tymna.name))),
    };
    if (opts.pairRoute)
      routes["commanders/thrasios-triton-hero-tymna-the-weaver.json"] = () =>
        opts.with403 ? new Response("no", { status: 403 }) : new Response(JSON.stringify(page));
    const http = createRequester(
      1000,
      {
        fetch: (async (url: string) => {
          calls.push(url.replace("https://json.edhrec.com/pages/", ""));
          const r = routes[calls[calls.length - 1] as string];
          return r ? r() : new Response("nope", { status: 404 });
        }) as unknown as typeof fetch,
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
      },
      { retries: 1, baseMs: 10 },
    );
    const r = await fetchEdhrec({
      http,
      index: buildNameIndex(ALL),
      top: 2,
      pairCards: ALL,
      maxPairs: opts.maxPairs,
    });
    return { r, calls };
  }

  it("fetches the pair page and stores it under the pair key, without the commanders' own cards", async () => {
    const { r, calls } = await run({ pairRoute: true });
    expect(calls).toContain("commanders/thrasios-triton-hero-tymna-the-weaver.json");
    const key = pairKey(thrasios.oid, tymna.oid);
    const entry = r.file.commanders[key];
    expect(entry?.cards.map((c) => c[0])).toContain("oid-tekuthal");
    expect(entry?.cards.map((c) => c[0])).not.toContain(thrasios.oid);
    expect(entry?.deckCount).toBe(46888);
    expect(r.stats).toMatchObject({ written: 2, pairsRequested: 1, pairsWritten: 1, pairsMissing: 0 });
  });

  it("a 404 pair page is counted as missing, not as a failure, and keeps the singles", async () => {
    const { r } = await run({ pairRoute: false });
    expect(r.stats).toMatchObject({ written: 2, pairsRequested: 1, pairsWritten: 0, pairsMissing: 1 });
    expect(r.stats.aborted).toBeUndefined();
    expect(Object.keys(r.file.commanders)).not.toContain(pairKey(thrasios.oid, tymna.oid));
  });

  it("maxPairs 0 makes no pair request", async () => {
    const { calls } = await run({ pairRoute: true, maxPairs: 0 });
    expect(calls.some((c) => c.includes("tymna-the-weaver-") || c.includes("hero-tymna"))).toBe(false);
  });

  it("a 403 on a pair page stops pair fetching but keeps the written commanders", async () => {
    const { r } = await run({ pairRoute: true, with403: true });
    expect(r.stats.written).toBe(2);
    expect(r.stats.pairsWritten).toBe(0);
  });
});

describe("selectPairs: other pair routes", () => {
  const ff1 = card("10-ff1", "Friend One", "Partner—Friends forever");
  const ff2 = card("11-ff2", "Friend Two", "Partner—Friends forever");
  const ct1 = card("12-ct1", "Charter One", "Partner—Character select");
  const ct2 = card("13-ct2", "Charter Two", "Partner—Character select");
  const chooser = card("14-chooser", "Chooser", "Choose a Background");
  const bg = card(
    "15-bg",
    "Some Background",
    "Commander creatures you own have haste.",
    "Legendary Enchantment — Background",
  );
  const doctor = card("16-doctor", "A Doctor", "", "Legendary Creature — Time Lord Doctor");
  const companion = card("17-comp", "A Companion", "Doctor's companion");
  const pool = [ff1, ff2, ct1, ct2, chooser, bg, doctor, companion];

  it("CR 702.124i: pairs two Friends forever cards and two with the same Partner—[text]", () => {
    const keys = selectPairs(pool, fetched(...pool)).map((p) => p.key);
    expect(keys).toContain(pairKey(ff1.oid, ff2.oid));
    expect(keys).toContain(pairKey(ct1.oid, ct2.oid));
    expect(keys).not.toContain(pairKey(ff1.oid, ct1.oid));
  });

  it("CR 702.124k / 702.124m: Background and Doctor's companion pairs are left out on purpose", () => {
    const keys = selectPairs(pool, fetched(...pool)).map((p) => p.key);
    expect(keys.some((k) => k.includes(chooser.oid) || k.includes(bg.oid))).toBe(false);
    expect(keys.some((k) => k.includes(doctor.oid) || k.includes(companion.oid))).toBe(false);
  });

  it("does not select keys passed in exclude", () => {
    const keys = selectPairs(pool, fetched(...pool), 10, new Set([pairKey(ff1.oid, ff2.oid)])).map(
      (p) => p.key,
    );
    expect(keys).toEqual([pairKey(ct1.oid, ct2.oid)]);
  });
});

describe("fetchEdhrec: pairs from the popularity listing", () => {
  const dfc = card("06-esika", "Esika, God of the Tree // The Prismatic Bridge");
  const pool = [...ALL, dfc];

  async function run(
    entries: [string, string][],
    pairCards: readonly CompactCard[] | undefined,
    extraRoutes: Record<string, () => Response> = {},
  ) {
    const page = await fx("edhrec_commander.sample.json");
    const named = (name: string) => ({
      ...page,
      container: {
        ...page.container,
        json_dict: { ...page.container.json_dict, card: { ...page.container.json_dict.card, name } },
      },
    });
    const calls: string[] = [];
    let clock = 0;
    const routes: Record<string, () => Response> = {
      "commanders/year.json": () =>
        new Response(
          JSON.stringify({
            container: {
              json_dict: {
                cardlists: [
                  {
                    cardviews: entries.map(([name, slug], i) => ({ name, slug, rank: i + 1, num_decks: 10 })),
                  },
                ],
              },
            },
          }),
        ),
      ...Object.fromEntries(
        entries.map(([name, slug]) => [
          `commanders/${slug}.json`,
          () => new Response(JSON.stringify(named(name))),
        ]),
      ),
      ...extraRoutes,
    };
    const http = createRequester(
      1000,
      {
        fetch: (async (url: string) => {
          calls.push(url.replace("https://json.edhrec.com/pages/", ""));
          const r = routes[calls[calls.length - 1] as string];
          return r ? r() : new Response("nope", { status: 404 });
        }) as unknown as typeof fetch,
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
      },
      { retries: 1, baseMs: 10 },
    );
    const r = await fetchEdhrec({
      http,
      index: buildNameIndex(pool),
      top: entries.length,
      pairCards,
      maxPairs: 0,
    });
    return { r, calls };
  }

  it('CR 702.124a: an "A // B" listing entry of two partners is stored under the pair key, no extra request', async () => {
    const { r, calls } = await run([["Thrasios, Triton Hero // Tymna the Weaver", "thrasios-tymna"]], pool);
    expect(Object.keys(r.file.commanders)).toEqual([pairKey(thrasios.oid, tymna.oid)]);
    expect(r.stats).toMatchObject({ written: 1, pairsFromListing: 1, skippedUnmapped: 0 });
    expect(calls).toEqual(["commanders/year.json", "commanders/thrasios-tymna.json"]);
    const cards = r.file.commanders[pairKey(thrasios.oid, tymna.oid)]?.cards.map((c) => c[0]) ?? [];
    expect(cards).not.toContain(thrasios.oid);
  });

  it("a double-faced commander (full name contains //) stays a single", async () => {
    const { r } = await run([[dfc.name, "esika-god-of-the-tree"]], pool);
    expect(Object.keys(r.file.commanders)).toEqual([dfc.oid]);
    expect(r.stats.pairsFromListing).toBe(0);
  });

  it("CR 702.124f: a // entry of cards that cannot pair, or of unknown cards, stays skipped", async () => {
    const { r } = await run(
      [
        ["Thrasios, Triton Hero // Plain Commander", "a"],
        ["Thrasios, Triton Hero // Nobody", "b"],
        ["Tymna the Weaver", "tymna-the-weaver"],
      ],
      pool,
    );
    expect(r.stats).toMatchObject({ written: 1, skippedUnmapped: 2 });
  });

  it("without card data the pair entry cannot be checked and is skipped", async () => {
    const { r } = await run(
      [
        ["Thrasios, Triton Hero // Tymna the Weaver", "thrasios-tymna"],
        ["Tymna the Weaver", "tymna-the-weaver"],
      ],
      undefined,
    );
    expect(r.stats).toMatchObject({ written: 1, skippedUnmapped: 1, pairsFromListing: 0 });
  });

  it("the pair fallback stops after 8 misses in a row and skips pairs the listing already gave", async () => {
    const many = Array.from({ length: 6 }, (_, i) => card(`2${i}-p${i}`, `Partner ${i}`, "Partner"));
    const all = [...pool, ...many];
    const entries: [string, string][] = many.map((c) => [c.name, `partner-${c.oid}`]);
    const page = await fx("edhrec_commander.sample.json");
    const calls: string[] = [];
    const named = (name: string) => ({
      ...page,
      container: {
        ...page.container,
        json_dict: { ...page.container.json_dict, card: { ...page.container.json_dict.card, name } },
      },
    });
    let clock = 0;
    const http = createRequester(
      1000,
      {
        fetch: (async (url: string) => {
          const u = url.replace("https://json.edhrec.com/pages/", "");
          calls.push(u);
          if (u === "commanders/year.json")
            return new Response(
              JSON.stringify({
                container: {
                  json_dict: {
                    cardlists: [
                      {
                        cardviews: entries.map(([name, slug], i) => ({
                          name,
                          slug,
                          rank: i + 1,
                          num_decks: 10,
                        })),
                      },
                    ],
                  },
                },
              }),
            );
          const hit = entries.find(([, slug]) => u === `commanders/${slug}.json`);
          return hit ? new Response(JSON.stringify(named(hit[0]))) : new Response("nope", { status: 404 });
        }) as unknown as typeof fetch,
        now: () => clock,
        sleep: async (ms) => {
          clock += ms;
        },
      },
      { retries: 1, baseMs: 10 },
    );
    const r = await fetchEdhrec({
      http,
      index: buildNameIndex(all),
      top: 6,
      pairCards: all,
      maxConsecutiveFailures: 8,
    });
    // 15 pairs among 6 partners, all 404: stops after 8
    expect(r.stats.pairsRequested).toBe(8);
    expect(r.stats.pairsMissing).toBe(8);
    expect(r.stats.written).toBe(6);
  });
});
