import "fake-indexeddb/auto";
import { buildIndex, type CompactCard } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { ArchidektError, fetchArchidekt } from "./archidekt";
import { evaluate, toGauntletSources } from "./evaluate";
import { decodePod, encodePod } from "./share";
import { PodStore } from "./store";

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
const cards = [
  card("Boss", { type: "Legendary Creature — Human", ci: "G", colors: "G", mc: "{G}", mv: 1 }),
  card("Forest", { type: "Basic Land — Forest", ci: "G" }),
  card("Rhystic", { gc: true, ci: "G", mv: 3 }),
];
const index = buildIndex(cards, []);
const legalText = "Commander\n1 Boss\n\nDeck\n1 Rhystic\n98 Forest";

describe("pod evaluation", () => {
  it("CR 903.5a: a 100-card list validates and gets a bracket", () => {
    const v = evaluate(
      { id: "1", name: "A", text: legalText, source: "paste", picks: [], addedAt: 1 },
      index,
    );
    expect(v.status).toBe("legal");
    expect(v.estimate?.bracket).toBe(3);
    expect(toGauntletSources([v])[0]?.legal).toBe(true);
  });
  it("a short list is illegal but still estimated", () => {
    const v = evaluate(
      {
        id: "1",
        name: "A",
        text: "Commander\n1 Boss\n\nDeck\n5 Forest",
        source: "paste",
        picks: [],
        addedAt: 1,
      },
      index,
    );
    expect(v.status).toBe("illegal");
    expect(v.estimate).toBeDefined();
  });
  it("a list without a commander waits for a pick", () => {
    const v = evaluate(
      { id: "1", name: "A", text: "1 Rhystic\n1 Forest", source: "paste", picks: [], addedAt: 1 },
      index,
    );
    expect(v.status).toBe("needs-commander");
    expect(toGauntletSources([v])).toEqual([]);
  });
});

describe("pod share", () => {
  it("round-trips decks and ignores damage", async () => {
    const hash = await encodePod([
      { n: "A", t: legalText },
      { n: "B", t: "1 Forest", c: ["x"] },
    ]);
    expect(await decodePod(`#${hash}`)).toEqual([
      { n: "A", t: legalText },
      { n: "B", t: "1 Forest", c: ["x"] },
    ]);
    expect(await decodePod("#p=garbage")).toBeUndefined();
    expect(await decodePod("")).toBeUndefined();
  });
});

describe("pod store", () => {
  it("keeps decks in the order added and removes them", async () => {
    const s = new PodStore("pod-test");
    await s.put({ id: "b", name: "B", text: "", source: "paste", picks: [], addedAt: 2 });
    await s.put({ id: "a", name: "A", text: "", source: "paste", picks: [], addedAt: 1 });
    expect((await s.all()).map((r) => r.id)).toEqual(["a", "b"]);
    await s.remove("a");
    expect((await s.all()).map((r) => r.id)).toEqual(["b"]);
    s.close();
  });
});

describe("archidekt fetch", () => {
  const ok = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
  it("reads a deck", async () => {
    const d = await fetchArchidekt(
      "https://archidekt.com/decks/5",
      ok({ name: "N", cards: [{ quantity: 1, categories: [], card: { oracleCard: { name: "Forest" } } }] }),
    );
    expect(d.name).toBe("N");
  });
  it("explains a blocked request and points to pasting", async () => {
    const blocked = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    await expect(fetchArchidekt("https://archidekt.com/decks/5", blocked)).rejects.toThrow(/paste/);
  });
  it("rejects other links and private decks", async () => {
    await expect(fetchArchidekt("https://example.com/decks/5", ok({}))).rejects.toBeInstanceOf(
      ArchidektError,
    );
    await expect(fetchArchidekt("https://archidekt.com/decks/5", ok({}, 403))).rejects.toThrow(/private/);
  });
});
