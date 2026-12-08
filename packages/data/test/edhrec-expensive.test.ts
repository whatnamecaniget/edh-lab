import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { type CompactCard, pairKey } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { buildNameIndex, type EdhrecExpensiveFile, fetchEdhrec } from "../src/edhrec/edhrec.ts";
import { createRequester } from "../src/http.ts";
import { runWeekly } from "../src/weekly/run.ts";

const BASE = "https://json.edhrec.com/pages/";

function card(oid: string, name: string, text = ""): CompactCard {
  return {
    oid,
    name,
    layout: "normal",
    mc: "",
    mv: 2,
    type: "Legendary Creature — Human",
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
const study = card("oid-study", "Rhystic Study");
const sage = card("oid-sage", "Evolution Sage");
const CARDS = [thrasios, tymna, study, sage];

/** A commander page as EDHREC serves it: cards are [name, decks playing it, synergy]. */
const page = (name: string, decks: number, cards: [string, number, number][]) => ({
  container: {
    json_dict: {
      card: { name, num_decks: decks },
      cardlists: [
        {
          cardviews: cards.map(([n, num, synergy]) => ({
            name: n,
            num_decks: num,
            potential_decks: decks,
            synergy,
          })),
        },
      ],
    },
  },
});

const listing = (names: [string, string][]) => ({
  container: {
    json_dict: {
      cardlists: [{ cardviews: names.map(([name, slug], i) => ({ name, slug, rank: i + 1 })) }],
    },
  },
});

const ok = (o: unknown) => () => new Response(JSON.stringify(o));
/** What json.edhrec.com answers for a page that does not exist (confirmed by probe, T-153). */
const absent = () =>
  new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>',
    { status: 403, headers: { "content-type": "application/xml" } },
  );
const blocked = () => new Response("<html>Request blocked</html>", { status: 403 });

function env(routes: Record<string, () => Response>) {
  const calls: { url: string; at: number }[] = [];
  let clock = 0;
  const http = createRequester(
    1000,
    {
      fetch: (async (url: string) => {
        const path = url.replace(BASE, "");
        calls.push({ url: path, at: clock });
        return (routes[path] ?? absent)();
      }) as unknown as typeof fetch,
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    },
    { retries: 1, baseMs: 10 },
  );
  return { http, calls, urls: () => calls.map((c) => c.url) };
}

const two: [string, string][] = [
  [thrasios.name, "thrasios"],
  [tymna.name, "tymna"],
];
const normalRoutes = (): Record<string, () => Response> => ({
  "commanders/year.json": ok(listing(two)),
  "commanders/thrasios.json": ok(page(thrasios.name, 100, [["Evolution Sage", 50, 0.1]])),
  "commanders/tymna.json": ok(page(tymna.name, 200, [["Evolution Sage", 20, 0]])),
});

const run = (e: ReturnType<typeof env>, more: Partial<Parameters<typeof fetchEdhrec>[0]> = {}) =>
  fetchEdhrec({ http: e.http, index: buildNameIndex(CARDS), top: 2, expensive: true, ...more });

describe("expensive view", () => {
  it("stores deck count, inclusion and synergy under the same key, from commanders/<slug>/expensive.json", async () => {
    const e = env({
      ...normalRoutes(),
      "commanders/thrasios/expensive.json": ok(
        page(thrasios.name, 10, [
          ["Rhystic Study", 9, 0.5951],
          ["Not A Card", 8, 0],
          [thrasios.name, 10, 0],
        ]),
      ),
      "commanders/tymna/expensive.json": ok(page(tymna.name, 20, [["Rhystic Study", 5, -0.1]])),
    });
    const r = await run(e);
    expect(r.expensive?.file.commanders).toEqual({
      [thrasios.oid]: { deckCount: 10, cards: [[study.oid, 90, 0.595]] },
      [tymna.oid]: { deckCount: 20, cards: [[study.oid, 25, -0.1]] },
    });
    expect(r.file.commanders[thrasios.oid]?.cards).toEqual([[sage.oid, 50, 0.1]]);
    expect(JSON.parse(gunzipSync(r.expensive?.gz as Buffer).toString())).toEqual(r.expensive?.file);
    expect(r.stats).toMatchObject({ expensiveRequested: 2, expensiveWritten: 2, expensiveMissing: 0 });
  });

  it("asks only after all normal pages, still at most one request per second", async () => {
    const e = env(normalRoutes());
    await run(e);
    expect(e.urls().slice(3)).toEqual([
      "commanders/thrasios/expensive.json",
      "commanders/tymna/expensive.json",
    ]);
    for (let i = 1; i < e.calls.length; i++)
      expect((e.calls[i]?.at ?? 0) - (e.calls[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(1000);
  });

  it("makes no expensive request unless asked", async () => {
    const e = env(normalRoutes());
    const r = await run(e, { expensive: false });
    expect(e.calls).toHaveLength(3);
    expect(r.expensive).toBeNull();
  });

  it("a missing page (S3 AccessDenied 403) is skipped, not treated as blocking", async () => {
    const e = env({
      ...normalRoutes(),
      "commanders/tymna/expensive.json": ok(page(tymna.name, 20, [["Rhystic Study", 5, 0]])),
    });
    const r = await run(e);
    expect(Object.keys(r.expensive?.file.commanders ?? {})).toEqual([tymna.oid]);
    expect(r.stats).toMatchObject({ expensiveRequested: 2, expensiveWritten: 1, expensiveMissing: 1 });
    expect(r.stats.aborted).toBeUndefined();
  });

  it("stops on a real block, keeping the normal data", async () => {
    const e = env({ ...normalRoutes(), "commanders/thrasios/expensive.json": blocked });
    const r = await run(e);
    expect(e.calls).toHaveLength(4);
    expect(r.expensive).toBeNull();
    expect(Object.keys(r.file.commanders)).toHaveLength(2);
  });

  it("stops after consecutive misses", async () => {
    const e = env(normalRoutes());
    const r = await run(e, { maxConsecutiveFailures: 1 });
    expect(r.stats.expensiveRequested).toBe(1);
    expect(r.expensive).toBeNull();
  });

  it("has its own deadline", async () => {
    const e = env(normalRoutes());
    const r = await run(e, { expensiveDeadlineMs: -1 });
    expect(r.stats.expensiveRequested).toBe(0);
    expect(r.stats.written).toBe(2);
  });

  it("is not fetched when the normal pages hit a block", async () => {
    const e = env({ ...normalRoutes(), "commanders/tymna.json": blocked });
    const r = await run(e);
    expect(r.stats.aborted).toBe("HTTP 403");
    expect(e.urls().some((u) => u.includes("expensive"))).toBe(false);
  });

  it("is not fetched when a partner pair page hit a block", async () => {
    const e = env({
      ...normalRoutes(),
      "commanders/thrasios-triton-hero-tymna-the-weaver.json": blocked,
    });
    await run(e, { pairCards: CARDS });
    expect(e.urls().some((u) => u.includes("expensive"))).toBe(false);
  });

  it("CR 702.124h: a partner pair has its expensive view under the pair key and pair slug", async () => {
    const slug = "thrasios-triton-hero-tymna-the-weaver";
    const name = `${thrasios.name} // ${tymna.name}`;
    const e = env({
      ...normalRoutes(),
      [`commanders/${slug}.json`]: ok(page(name, 50, [["Evolution Sage", 5, 0]])),
      [`commanders/${slug}/expensive.json`]: ok(
        page(name, 5, [
          ["Rhystic Study", 5, 0.6],
          [tymna.name, 5, 0],
        ]),
      ),
    });
    const r = await run(e, { pairCards: CARDS });
    expect(r.expensive?.file.commanders[pairKey(thrasios.oid, tymna.oid)]).toEqual({
      deckCount: 5,
      cards: [[study.oid, 100, 0.6]],
    });
  });

  it("a missing partner pair page (AccessDenied) does not stop the other steps", async () => {
    const e = env(normalRoutes());
    const r = await run(e, { pairCards: CARDS });
    expect(r.stats).toMatchObject({ pairsMissing: 1, expensiveRequested: 2 });
  });
});

describe("weekly step: edhrec-expensive.json.gz", () => {
  async function weekly(routes: Record<string, () => Response>) {
    const out = await mkdtemp(join(tmpdir(), "edhrec-exp-"));
    const cardsPath = join(out, "cards.json.gz");
    await writeFile(cardsPath, gzipSync(JSON.stringify(CARDS)));
    const meta = await runWeekly({
      out,
      targets: ["edhrec"],
      cardsPath,
      edhrecTop: 2,
      http: { edhrec: env(routes).http },
    });
    return { out, meta };
  }

  it("writes the lazy file and its count", async () => {
    const { out, meta } = await weekly({
      ...normalRoutes(),
      "commanders/tymna/expensive.json": ok(page(tymna.name, 20, [["Rhystic Study", 5, 0]])),
    });
    const file = JSON.parse(
      gunzipSync(await readFile(join(out, "edhrec-expensive.json.gz"))).toString(),
    ) as EdhrecExpensiveFile;
    expect(file.schemaVersion).toBe(1);
    expect(file.commanders[tymna.oid]?.cards).toEqual([[study.oid, 25, 0]]);
    expect(meta.counts.edhrecExpensive).toBe(1);
  });

  it("writes no file when there are no expensive pages, so last week's stays on data", async () => {
    const { out, meta } = await weekly(normalRoutes());
    await expect(readFile(join(out, "edhrec-expensive.json.gz"))).rejects.toThrow();
    await expect(readFile(join(out, "edhrec.json.gz"))).resolves.toBeDefined();
    expect(meta.counts.edhrecExpensive).toBeUndefined();
  });
});
