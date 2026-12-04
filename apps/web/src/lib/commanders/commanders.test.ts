import type { RankedCommander } from "@edh-lab/core";
import { beforeEach, describe, expect, it } from "vitest";
import { FeedError, loadFeeds, resetFeedCache } from "./feeds";
import {
  applyView,
  builderHref,
  builderHrefFor,
  isFiltered,
  isPlayable,
  lowColourHints,
  noView,
  uncoveredMessage,
} from "./view";

function ranked(
  rank: number,
  name: string,
  ci: string,
  over: Partial<RankedCommander> = {},
): RankedCommander {
  const base = {
    rank,
    oid: `oid-${rank}`,
    name,
    colourIdentity: ci,
    score: 100 - rank,
    components: { staples: 0.5 - rank / 100, synergy: 0, combos: 0, cost: 0, viability: 0 },
    commander: { owned: false, eur: 1 },
    edhrec: { deckCount: 10, themes: [] },
    breakdown: { cost: { buyEur: rank * 10 }, viability: { viable: true } },
  };
  return { ...base, ...over } as unknown as RankedCommander;
}

const list = [
  ranked(1, "Atraxa, Praetors' Voice", "WUBG"),
  ranked(2, "Krenko, Mob Boss", "R", { commander: { owned: true, eur: 2 } }),
  ranked(3, "Kinnan, Bonder Prodigy", "UG"),
  ranked(4, "Karn, Legacy Reforged", ""),
];

describe("applyView", () => {
  it("returns everything, in rank order, with no filters", () => {
    expect(isFiltered(noView())).toBe(false);
    expect(applyView(list, noView()).map((r) => r.rank)).toEqual([1, 2, 3, 4]);
  });

  it("CR 903.4: a colour filter keeps commanders whose identity fits inside the chosen colours", () => {
    const v = { ...noView(), colours: ["U", "G"] };
    expect(applyView(list, v).map((r) => r.name)).toEqual([
      "Kinnan, Bonder Prodigy",
      "Karn, Legacy Reforged",
    ]);
  });

  it("filters by budget, owned commander and playable", () => {
    expect(applyView(list, { ...noView(), maxBuyEur: 20 }).map((r) => r.rank)).toEqual([1, 2]);
    expect(applyView(list, { ...noView(), ownedOnly: true }).map((r) => r.rank)).toEqual([2]);
    const unplayable = [
      ranked(1, "A", "", { breakdown: { cost: { buyEur: 0 }, viability: { viable: false } } } as never),
    ];
    expect(applyView(unplayable, { ...noView(), playableOnly: true })).toEqual([]);
  });

  it("searches names ignoring case, accents and curly apostrophes", () => {
    expect(applyView(list, { ...noView(), query: "PRAETORS’" }).map((r) => r.rank)).toEqual([1]);
    expect(applyView(list, { ...noView(), query: "  kr" }).map((r) => r.rank)).toEqual([2]);
  });

  it("sorts by cost to finish or by share owned", () => {
    const cheap = applyView([...list].reverse(), { ...noView(), sort: "cheapest" });
    expect(cheap.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    const owned = applyView(list, { ...noView(), sort: "owned" });
    expect(owned[0]?.rank).toBe(1);
  });
});

const cov = (
  uncovered: string,
  colours: [string, number][] = [],
  min = 12,
): RankedCommander["breakdown"]["coverage"] =>
  ({
    score: 0,
    factor: 1,
    minColourCards: min,
    uncovered,
    colours: colours.map(([colour, owned]) => ({ colour, owned, score: Math.min(1, owned / min) })),
  }) as never;
const withCov = (uncovered: string, viable = true): RankedCommander =>
  ranked(1, "X", "UR", {
    breakdown: { cost: { buyEur: 0 }, viability: { viable }, coverage: cov(uncovered) },
  } as never);

describe("colour coverage", () => {
  it("CR 903.4: names the identity colours with no owned card in plain words", () => {
    expect(uncoveredMessage("")).toBe("");
    expect(uncoveredMessage("R")).toBe("You own no red cards");
    expect(uncoveredMessage("UR")).toBe("You own no blue or red cards");
    expect(uncoveredMessage("WUB")).toBe("You own no white, blue or black cards");
  });

  it("hints at colours that have some cards but fewer than the minimum", () => {
    const c = cov("", [
      ["U", 12],
      ["R", 4],
      ["G", 1],
      ["B", 0],
    ]);
    expect(lowColourHints(c)).toEqual(["Only 4 red cards owned", "Only 1 green card owned"]);
  });

  it("is playable only when viable and every identity colour has an owned card", () => {
    expect(isPlayable(withCov(""))).toBe(true);
    expect(isPlayable(withCov("U"))).toBe(false);
    expect(isPlayable(withCov("", false))).toBe(false);
  });

  it("CR 702.124c: the playable-only filter hides an entry with an uncovered colour, a pair's combined identity too", () => {
    const good = withCov("");
    const pair = [
      { oid: "a", name: "A" },
      { oid: "b", name: "B" },
    ];
    const bad = { ...withCov("UR"), rank: 2, pair } as RankedCommander;
    expect(applyView([good, bad], { ...noView(), playableOnly: true })).toEqual([good]);
  });
});

describe("builderHref", () => {
  it("passes the oracle id as a query", () => {
    expect(builderHref("/edh-lab", "a b")).toBe("/edh-lab/decks/build/?commander=a%20b");
  });

  it("CR 702.124c: a partner pair carries both commanders, a single one only its own id", () => {
    const pair = ranked(1, "A + B", "WU", {
      oid: "a+b",
      pair: [
        { oid: "a", name: "A" },
        { oid: "b", name: "B" },
      ],
    });
    expect(builderHrefFor("/edh-lab", pair)).toBe("/edh-lab/decks/build/?commander=a&partner=b");
    expect(builderHrefFor("/edh-lab", ranked(2, "C", "R", { oid: "c" }))).toBe(
      "/edh-lab/decks/build/?commander=c",
    );
  });
});

const gz = async (x: unknown): Promise<ArrayBuffer> => {
  const s = new Blob([JSON.stringify(x)]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(s).arrayBuffer();
};
const ok = (body: ArrayBuffer | string, type = "application/octet-stream") =>
  new Response(body, { status: 200, headers: { "content-type": type } });

describe("loadFeeds", () => {
  beforeEach(() => resetFeedCache());

  it("reads the gzipped feeds and the plain roles file", async () => {
    const files: Record<string, () => Promise<Response>> = {
      "edhrec.json.gz": async () =>
        ok(await gz({ commanders: { a: { deckCount: 1, themes: [], cards: [] } } })),
      "combos.json.gz": async () => ok(await gz([{ id: "c" }])),
      "roles.json": async () => ok(JSON.stringify({ ramp: ["x"] }), "application/json"),
    };
    const fetcher = ((url: string) => files[url.split("/").pop() as string]?.()) as unknown as typeof fetch;
    const f = await loadFeeds({ fetch: fetcher, base: "/edh-lab" });
    expect(Object.keys(f.edhrec.commanders)).toEqual(["a"]);
    expect(f.combos).toHaveLength(1);
    expect(f.roles).toEqual({ ramp: ["x"] });
  });

  it("reports a 404 EDHREC file as missing, and an HTML fallback page the same way", async () => {
    await expect(
      loadFeeds({ fetch: (async () => new Response("", { status: 404 })) as typeof fetch, base: "" }),
    ).rejects.toMatchObject({ kind: "missing" });
    resetFeedCache();
    await expect(
      loadFeeds({ fetch: (async () => ok("<html>", "text/html")) as typeof fetch, base: "" }),
    ).rejects.toBeInstanceOf(FeedError);
  });

  it("survives missing combos and roles, and does not cache a failure", async () => {
    const edhrec = await gz({ commanders: {} });
    let calls = 0;
    const fetcher = (async (url: string) => {
      if (url.endsWith("edhrec.json.gz"))
        return ++calls === 1 ? new Response("", { status: 500 }) : ok(edhrec);
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;
    await expect(loadFeeds({ fetch: fetcher, base: "" })).rejects.toMatchObject({ kind: "failed" });
    const f = await loadFeeds({ fetch: fetcher, base: "" });
    expect(f.combos).toEqual([]);
    expect(f.roles).toEqual({});
  });
});
