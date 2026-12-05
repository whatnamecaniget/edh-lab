import { gzipSync } from "node:zlib";
import type { CompactCard, GauntletSource } from "@edh-lab/core";
import { get } from "svelte/store";
import { describe, expect, it, vi } from "vitest";
import type { SavedDeck } from "$lib/deckbuild/store";
import { actionsDispatchUrl, buildRequest, REQUEST_MAX_CHARS } from "./request";
import { loadForgeResults, parseLatest, parseResultsFile } from "./results";

vi.mock("$app/paths", () => ({ base: "/edh-lab" }));
const { createForgeStore } = await import("./store");

const card = (name: string, over: Partial<CompactCard> = {}): CompactCard => ({
  oid: `oid-${name}`,
  name,
  layout: "normal",
  mc: "",
  mv: 0,
  type: "Artifact",
  text: "",
  ci: "",
  colors: "",
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
  ...over,
});
const boss = card("Boss", { type: "Legendary Creature — Human", ci: "G", colors: "G", mc: "{G}", mv: 1 });
const forest = card("Forest", { type: "Basic Land — Forest", ci: "G" });
const many = Array.from({ length: 99 }, (_, i) => card(`Filler card number ${i}`));
const cards = new Map([boss, forest, ...many].map((c) => [c.oid, c]));

const saved = (id: string, over: Partial<SavedDeck> = {}): SavedDeck => ({
  id,
  name: `Deck ${id}`,
  commander: boss.oid,
  seed: 1,
  variety: 0,
  budgetEur: 50,
  picks: [{ oid: forest.oid, qty: 99, source: "basic", why: "", reason: "", eur: null }],
  savedAt: 1,
  ...over,
});

describe("buildRequest", () => {
  it("makes a schema-1 request with the gauntlet and options", () => {
    const r = buildRequest([saved("a")], { cards, games: 200, opponents: "both", now: new Date(0) });
    const parsed = JSON.parse(r.json);
    expect(parsed.schema).toBe(1);
    expect(parsed.games).toBe(200);
    expect(parsed.opponents).toBe("both");
    expect(parsed.gauntlet.kind).toBe("gauntlet");
    expect(parsed.gauntlet.decks[0].commanders[0].name).toBe("Boss");
    expect(parsed.gauntlet.decks[0].legal).toBe(true);
    expect(r.tooLong).toBe(false);
    expect(r.message).toBeNull();
    expect(r.byteLength).toBe(new TextEncoder().encode(r.json).length);
    expect(r.included).toEqual(["a"]);
  });

  it("includes pod decks and does not duplicate ids", () => {
    const pod: GauntletSource = {
      id: "p1",
      name: "Friend",
      commanders: [boss],
      cards: [{ card: forest, qty: 99 }],
      unmatched: [],
      legal: true,
      bracket: 2,
      power: 4,
    };
    const r = buildRequest([saved("a")], { cards, games: 10, opponents: "pod", pod: [pod, pod] });
    expect(r.included).toEqual(["a", "p1"]);
  });

  it("skips saved decks whose commander is gone and says so", () => {
    const r = buildRequest([saved("a"), saved("b", { commander: "nope", name: "Lost" })], {
      cards,
      games: 10,
      opponents: "archetypes",
    });
    expect(r.included).toEqual(["a"]);
    expect(r.skipped).toEqual(["Lost"]);
  });

  it("rejects an empty request", () => {
    const r = buildRequest([], { cards, games: 10, opponents: "pod" });
    expect(r.tooLong).toBe(true);
    expect(r.message).toMatch(/No deck/);
  });

  it("rejects a request over the 60,000 character limit and asks for fewer decks", () => {
    const picks = many.map((c) => ({
      oid: c.oid,
      qty: 1,
      source: "owned" as const,
      why: "",
      reason: "",
      eur: null,
    }));
    const decks = Array.from({ length: 12 }, (_, i) => saved(`d${i}`, { picks }));
    const r = buildRequest(decks, { cards, games: 10, opponents: "pod" });
    expect(r.json.length).toBeGreaterThan(REQUEST_MAX_CHARS);
    expect(r.tooLong).toBe(true);
    expect(r.message).toMatch(/fewer decks/);
  });

  it("clamps games to a sane whole number", () => {
    const r = buildRequest([saved("a")], { cards, games: -5.7, opponents: "pod" });
    expect(JSON.parse(r.json).games).toBe(1);
  });
});

describe("actionsDispatchUrl", () => {
  it("points at the workflow page", () => {
    expect(actionsDispatchUrl("me/edh-lab")).toBe(
      "https://github.com/me/edh-lab/actions/workflows/forge-nightly.yml",
    );
  });
});

const latest = {
  schema: 1,
  date: "2026-12-04",
  resultsFile: "results-2026-12-04.json.gz",
  summary: { games: 40, msPerGame: 900, timeouts: 1, unknownCards: ["Foo"] },
};
const seat = { games: 4, wins: 1 };
const results = {
  schema: 1,
  date: "2026-12-04",
  pods: [{ podId: "pod-0", seats: ["a", "b", "c", "d"], winner: 2, turns: 9, endReason: "commander damage" }],
  stats: [
    {
      deck: "a",
      games: 4,
      wins: 1,
      draws: 0,
      bySeat: [seat, seat, seat, seat],
      winRate: { p: 0.25, lo: 0.05, hi: 0.7 },
      meanWinTurn: 9,
      vsDeck: { b: seat },
    },
  ],
  decks: [{ id: "a", name: "Deck a", commanders: ["Boss"] }],
};

const bytes = (v: unknown, gz: boolean): Response => {
  const raw = Buffer.from(JSON.stringify(v));
  return new Response(gz ? gzipSync(raw) : raw);
};

function fakeFetch(map: Record<string, () => Response>): typeof fetch {
  return (async (url: string) => {
    const make = map[String(url)];
    return make ? make() : new Response("missing", { status: 404 });
  }) as unknown as typeof fetch;
}

describe("loadForgeResults", () => {
  it("returns none when nothing has run yet (404)", async () => {
    const r = await loadForgeResults({ base: "/edh-lab", fetch: fakeFetch({}) });
    expect(r).toEqual({ status: "none" });
  });

  it("returns none when the host answers with a non-JSON fallback page", async () => {
    const f = fakeFetch({ "/edh-lab/data/forge/latest.json": () => new Response("<html>") });
    expect(await loadForgeResults({ base: "/edh-lab", fetch: f })).toEqual({ status: "none" });
  });

  it("loads latest.json and the gzipped results file under the base path", async () => {
    const f = fakeFetch({
      "/edh-lab/data/forge/latest.json": () => bytes(latest, false),
      "/edh-lab/data/forge/results-2026-12-04.json.gz": () => bytes(results, true),
    });
    const r = await loadForgeResults({ base: "/edh-lab", fetch: f });
    expect(r.status).toBe("ready");
    if (r.status !== "ready") return;
    expect(r.date).toBe("2026-12-04");
    expect(r.summary.unknownCards).toEqual(["Foo"]);
    expect(r.stats[0]?.winRate.p).toBe(0.25);
    expect(r.pods).toHaveLength(1);
    expect(r.decks[0]?.name).toBe("Deck a");
  });

  it("accepts a results file the host already decoded", async () => {
    const f = fakeFetch({
      "/edh-lab/data/forge/latest.json": () => bytes(latest, false),
      "/edh-lab/data/forge/results-2026-12-04.json.gz": () => bytes(results, false),
    });
    expect((await loadForgeResults({ base: "/edh-lab", fetch: f })).status).toBe("ready");
  });

  it("errors when the results file is missing", async () => {
    const f = fakeFetch({ "/edh-lab/data/forge/latest.json": () => bytes(latest, false) });
    const r = await loadForgeResults({ base: "/edh-lab", fetch: f });
    expect(r.status).toBe("error");
  });

  it("errors on a newer schema", async () => {
    const f = fakeFetch({ "/edh-lab/data/forge/latest.json": () => bytes({ ...latest, schema: 2 }, false) });
    const r = await loadForgeResults({ base: "/edh-lab", fetch: f });
    expect(r).toMatchObject({ status: "error" });
    expect((r as { message: string }).message).toMatch(/newer/);
  });

  it("errors on malformed stats", async () => {
    const f = fakeFetch({
      "/edh-lab/data/forge/latest.json": () => bytes(latest, false),
      "/edh-lab/data/forge/results-2026-12-04.json.gz": () =>
        bytes({ ...results, stats: [{ deck: "a" }] }, true),
    });
    const r = await loadForgeResults({ base: "/edh-lab", fetch: f });
    expect(r.status).toBe("error");
  });

  it("accepts vsDeck.draws that is a whole number within the games, and rejects anything else", () => {
    const withDraws = (draws: unknown) => ({
      ...results,
      stats: [{ ...results.stats[0], vsDeck: { b: { games: 4, wins: 1, draws } } }],
    });
    expect(parseResultsFile(withDraws(0)).stats).toHaveLength(1);
    expect(parseResultsFile(withDraws(4)).stats).toHaveLength(1);
    for (const bad of [-1, 5, 1.5, "1", null, Number.NaN]) {
      expect(() => parseResultsFile(withDraws(bad)), String(bad)).toThrow(/malformed/);
    }
    expect(parseResultsFile(results).stats).toHaveLength(1);
  });

  it("rejects a results file name that could leave the folder", () => {
    expect(() => parseLatest({ ...latest, resultsFile: "../x.json.gz" })).toThrow();
  });
});

describe("forge store", () => {
  it("loads once, shares the promise, and reload fetches again", async () => {
    const loader = vi.fn(async () => ({ status: "none" }) as const);
    const s = createForgeStore(loader);
    expect(get(s).status).toBe("idle");
    await Promise.all([s.load(), s.load()]);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(get(s).status).toBe("none");
    await s.reload();
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
