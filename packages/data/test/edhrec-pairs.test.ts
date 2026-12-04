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
  it("CR 702.124h: pair key is the sorted oracle ids joined by +, in either order", () => {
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
