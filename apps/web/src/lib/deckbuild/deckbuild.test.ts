import "fake-indexeddb/auto";
import { gzipSync } from "node:zlib";
import type { BuiltDeck, CompactCard, EdhrecInput, OwnedCard, RolesInput } from "@edh-lab/core";
import { addCard, removeCard } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { getBuildData, loadBuildData, loadCombos, loadExpensive } from "./data";
import { exportDeck, exportFileName } from "./export";
import { buildHref, cardCount } from "./library";
import { groupPicks, mainType } from "./model";
import { canHavePartner, pairsWith, partnerCandidates } from "./partners";
import { type BuildInputs, generate, restoreDeck, toSavedPicks } from "./session";
import { DeckStore, newDeckId, type SavedDeck } from "./store";
import { suggestSwaps } from "./swaps";

const card = (over: Partial<CompactCard> & { oid: string; name: string }): CompactCard => ({
  layout: "normal",
  mc: "",
  mv: 2,
  type: "Creature — Goblin",
  text: "",
  ci: "R",
  colors: "R",
  kw: [],
  leg: { commander: "legal" },
  eur: 1,
  img: "",
  set: "tst",
  ...over,
});

const cmdr = card({ oid: "cmd", name: "Alpha, the Test", type: "Legendary Creature — Goblin", mv: 3 });
const reds = Array.from({ length: 90 }, (_, i) =>
  card({
    oid: `r${i}`,
    name: `Red ${String(i).padStart(2, "0")}`,
    mv: (i % 6) + 1,
    type: i % 3 === 0 ? "Instant" : "Creature — Goblin",
    ci: i % 4 === 0 ? "" : "R",
    eur: 0.5 + (i % 4),
  }),
);
const basics = [
  card({ oid: "b-R", name: "Mountain", type: "Basic Land — Mountain", ci: "R", mv: 0, eur: 0.05 }),
  card({ oid: "b-C", name: "Wastes", type: "Basic Land", ci: "", mv: 0, eur: 0.1 }),
];
const world = [cmdr, ...reds, ...basics];
const cards = new Map(world.map((c) => [c.oid, c]));
const roles: RolesInput = {
  ramp: reds.slice(0, 12).map((c) => c.oid),
  removal: reds.slice(12, 22).map((c) => c.oid),
};
const edhrec: EdhrecInput = {
  commanders: {
    cmd: {
      n: 1,
      deckCount: 100,
      themes: [],
      cards: reds.map((c, i) => [c.oid, 80 - i * 0.8, i < 10 ? 0.5 : 0] as const),
    },
  },
};
const owned: OwnedCard[] = reds.slice(0, 60).map((c) => ({ oid: c.oid, qty: 1 }));
const inputs: BuildInputs = { cards, owned, edhrec, roles };
const params = { seed: 1, variety: 0, budgetEur: 0 };

describe("export", () => {
  const deck = generate(cmdr, params, inputs);

  it("plain text lists the commander first, then every card with its quantity", () => {
    const text = exportDeck(deck, "text");
    expect(text.startsWith("Commander\n1 Alpha, the Test\n\nDeck\n")).toBe(true);
    const total = text
      .split("\n")
      .slice(4)
      .reduce((n, l) => n + (Number.parseInt(l, 10) || 0), 0);
    expect(total).toBe(99);
    expect(text).toContain("Mountain");
  });

  it("Moxfield lines carry the set code in capitals; a blank line follows the commander", () => {
    const all = exportDeck(deck, "moxfield").split("\n");
    expect(all[0]).toBe("1 Alpha, the Test (TST)");
    expect(all[1]).toBe("");
    const lines = all.slice(2).filter((l) => l !== "");
    expect(lines.length).toBeGreaterThan(50);
    expect(lines.every((l) => /^\d+ .+ \([A-Z]+\)$/.test(l))).toBe(true);
  });

  it("Archidekt marks the commander and gives each card a category", () => {
    const lines = exportDeck(deck, "archidekt").trim().split("\n");
    expect(lines[0]).toBe("1x Alpha, the Test (tst) [Commander{top}]");
    expect(lines.slice(1).every((l) => /^\d+x .+ \(\w+\) \[[^\]]+\]$/.test(l))).toBe(true);
  });

  it("file names are slugged", () => {
    expect(exportFileName(deck, "moxfield")).toBe("alpha-the-test-moxfield.txt");
  });
});

describe("grouping", () => {
  const deck = generate(cmdr, params, inputs);
  it("by role puts ramp first and lands last, counting every copy", () => {
    const groups = groupPicks(deck, "role");
    expect(groups[0]?.key).toBe("ramp");
    expect(groups.at(-1)?.key).toBe("Lands");
    expect(groups.reduce((n, g) => n + g.count, 0)).toBe(99);
  });
  it("by type separates instants from creatures and lands", () => {
    const groups = groupPicks(deck, "type");
    expect(groups.map((g) => g.key)).toEqual(expect.arrayContaining(["Creature", "Instant", "Land"]));
    const first = deck.picks.find((p) => p.card.type === "Instant");
    expect(first && mainType(first)).toBe("Instant");
  });
});

describe("swap suggestions", () => {
  const ctx = (_deck: BuiltDeck, budget: number) => ({
    cards,
    owned: new Map(owned.map((o) => [o.oid, o.qty])),
    edhrec,
    roles,
    budgetLeftEur: budget,
  });

  it("only suggests cards outside the deck, inside the identity, and never overspends", () => {
    const deck = generate(cmdr, params, inputs);
    const inDeck = new Set(deck.picks.map((p) => p.card.oid));
    const s = suggestSwaps(deck, ctx(deck, 3));
    const spend = s.reduce((n, x) => n + (x.eur ?? 0), 0);
    expect(spend).toBeLessThanOrEqual(3);
    for (const x of s) {
      expect(inDeck.has(x.card.oid)).toBe(false);
      expect(inDeck.has(x.out.card.oid)).toBe(true);
      expect(x.reason.length).toBeGreaterThan(0);
    }
    expect(new Set(s.map((x) => x.out.card.oid)).size).toBe(s.length);
  });

  it("gives nothing when the commander has no EDHREC page", () => {
    const deck = generate(cmdr, params, inputs);
    expect(suggestSwaps(deck, { ...ctx(deck, 5), edhrec: { commanders: {} } })).toEqual([]);
  });

  it("T-152: a card Tagger tags ramp that makes no lasting mana (a ritual) never stands in for ramp at its minimum", () => {
    const ritual = card({
      oid: "ritual",
      name: "Test Ritual",
      type: "Instant",
      mc: "{R}",
      mv: 1,
      text: "Add {R}{R}{R}.",
      eur: 0.5,
    });
    const base = generate(cmdr, params, inputs);
    // Ramp sits at its minimum, and the ramp cards are the deck's weakest.
    const roles2: RolesInput = { ...roles, ramp: [...(roles.ramp ?? []), ritual.oid] };
    const deck: BuiltDeck = {
      ...base,
      picks: base.picks.map((p) => (p.roles.includes("ramp") ? { ...p, inclusion: 0, synergy: 0 } : p)),
      roles: base.roles.map((r) => (r.role === "ramp" ? { ...r, count: r.min } : r)),
    };
    const e: EdhrecInput = {
      commanders: {
        cmd: {
          ...(edhrec.commanders.cmd as EdhrecInput["commanders"][string]),
          cards: [[ritual.oid, 99, 0.5]],
        },
      },
    };
    const s = suggestSwaps(deck, {
      ...ctx(deck, 50),
      cards: new Map([...cards, [ritual.oid, ritual]]),
      edhrec: e,
      roles: roles2,
    });
    const r = s.find((x) => x.card.oid === ritual.oid);
    // It may replace a card with no role at its minimum, never a ramp card.
    expect(r?.out.roles ?? []).not.toContain("ramp");
  });

  it("T-149: never suggests cutting an upgrade, a combo piece or a power card", () => {
    const base = generate(cmdr, params, inputs);
    const ring = card({
      oid: "one-ring",
      name: "The One Ring",
      type: "Legendary Artifact",
      ci: "",
      eur: 100,
    });
    let deck = removeCard(base, base.picks.find((p) => !p.land)?.card.oid as string);
    deck = addCard(deck, ring, roles, { source: "buy", eur: 100 });
    const [first, second] = deck.picks.filter((p) => !p.land && p.card.oid !== ring.oid);
    const picks = deck.picks.map((p) =>
      p === first ? { ...p, why: "upgrade" as const } : p === second ? { ...p, why: "combo" as const } : p,
    );
    deck = { ...deck, picks };
    const s = suggestSwaps(deck, {
      ...ctx(deck, 50),
      owned: new Map(reds.map((c) => [c.oid, 1])),
      limit: 99,
    });
    expect(s.length).toBeGreaterThan(0);
    const outs = s.map((x) => x.out.card.oid);
    expect(outs).not.toContain(ring.oid);
    expect(outs).not.toContain(first?.card.oid);
    expect(outs).not.toContain(second?.card.oid);
  });
});

describe("T-149: combos", () => {
  it("generate passes the combos on: a card that completes one with the commander comes first", () => {
    const piece = reds[80] as CompactCard;
    const combos = [
      {
        id: "k",
        cards: [
          { name: cmdr.name, oracleId: cmdr.oid },
          { name: piece.name, oracleId: piece.oid },
        ],
        produces: ["Infinite damage"],
        identity: "R",
      },
    ];
    const e: EdhrecInput = {
      commanders: {
        cmd: {
          ...(edhrec.commanders.cmd as EdhrecInput["commanders"][string]),
          cards: reds.map((c, i) => [c.oid, i === 80 ? 20 : 80 - i * 0.8, 0] as const),
        },
      },
    };
    const plain = generate(cmdr, params, { ...inputs, edhrec: e, owned: [] });
    expect(plain.picks.some((p) => p.card.oid === piece.oid)).toBe(false);
    // A two-card combo needs bracket 4 or 5 (T-173); the default bracket, 3, leaves it out.
    const bracket3 = generate(
      cmdr,
      { ...params, budgetEur: 10 },
      { ...inputs, edhrec: e, owned: [], combos },
    );
    expect(bracket3.picks.some((p) => p.card.oid === piece.oid)).toBe(false);
    const withCombos = generate(
      cmdr,
      { ...params, budgetEur: 10, bracket: 4 },
      { ...inputs, edhrec: e, owned: [], combos },
    );
    const pick = withCombos.picks.find((p) => p.card.oid === piece.oid);
    expect(pick?.why).toBe("combo");
    expect(pick?.reason).toMatch(/^Combo with Alpha, the Test: Infinite damage\./);
  });
});

describe("T-154: what expensive decks play", () => {
  it("a big budget buys a card only the expensive decks play; a budget up to 100 EUR builds as without them", () => {
    const dear = { ...(reds[0] as CompactCard), oid: "dear-1", name: "Dear Test", eur: 300 };
    const pool = new Map([...inputs.cards, [dear.oid, dear]]);
    // T-157: from 500 EUR the expensive view counts at its 500 EUR weight (about 0.54), so the card needs a strong lift.
    const expensive = { commanders: { cmd: { deckCount: 5000, cards: [[dear.oid, 100, 0.3] as const] } } };
    const big = generate(cmdr, { ...params, budgetEur: 2000 }, { ...inputs, cards: pool, expensive });
    expect(big.upgrades?.some((u) => u.card.oid === dear.oid)).toBe(true);
    const small = generate(cmdr, { ...params, budgetEur: 100 }, { ...inputs, cards: pool, expensive });
    const plain = generate(cmdr, { ...params, budgetEur: 100 }, { ...inputs, cards: pool });
    expect(small.picks.map((p) => p.card.oid)).toEqual(plain.picks.map((p) => p.card.oid));
  });
});

describe("save and restore", () => {
  it("a saved deck comes back with the same cards, reasons and a valid check, after edits", () => {
    let deck = generate(cmdr, { ...params, budgetEur: 10 }, inputs);
    deck = removeCard(deck, deck.picks.find((p) => !p.land)?.card.oid ?? "");
    const extra = reds[89] as CompactCard;
    deck = addCard(deck, extra, roles);
    const saved: SavedDeck = {
      id: "x",
      name: "t",
      commander: cmdr.oid,
      ...params,
      budgetEur: 10,
      picks: toSavedPicks(deck),
      savedAt: 1,
    };
    const back = restoreDeck(JSON.parse(JSON.stringify(saved)) as SavedDeck, inputs);
    expect(back).not.toBeNull();
    const key = (d: BuiltDeck) => d.picks.map((p) => `${p.card.oid}x${p.qty}`).sort();
    expect(key(back as BuiltDeck)).toEqual(key(deck));
    expect((back as BuiltDeck).validation.ok).toBe(deck.validation.ok);
    expect((back as BuiltDeck).buys.totalEur).toBeCloseTo(deck.buys.totalEur, 5);
    expect((back as BuiltDeck).picks.find((p) => p.why === "role")?.reason).toBeTruthy();
  });

  it("restoring with a missing commander gives null", () => {
    expect(
      restoreDeck({ id: "x", name: "t", commander: "gone", ...params, picks: [], savedAt: 1 }, inputs),
    ).toBeNull();
  });

  it("the store keeps decks newest first and removes them", async () => {
    const s = new DeckStore(`t-${Math.random()}`);
    const mk = (id: string, at: number): SavedDeck => ({
      id,
      name: id,
      commander: "cmd",
      ...params,
      picks: [],
      savedAt: at,
    });
    await s.put(mk("a", 1));
    await s.put(mk("b", 2));
    expect((await s.all()).map((d) => d.id)).toEqual(["b", "a"]);
    await s.remove("b");
    expect((await s.all()).map((d) => d.id)).toEqual(["a"]);
    expect(newDeckId()).not.toBe(newDeckId());
    s.close();
  });

  it("renaming keeps the cards and the place in the list; a blank or unknown name changes nothing", async () => {
    const s = new DeckStore(`t-${Math.random()}`);
    const picks = [{ oid: "r1", qty: 2, source: "owned" as const, why: "role", reason: "x", eur: null }];
    await s.put({ id: "a", name: "Old", commander: "cmd", ...params, picks, savedAt: 1 });
    await s.put({ id: "b", name: "Newer", commander: "cmd", ...params, picks: [], savedAt: 2 });
    expect(await s.rename("a", "  Goblins  ")).toBe(true);
    expect(await s.get("a")).toMatchObject({ name: "Goblins", picks, savedAt: 1 });
    expect((await s.all()).map((d) => d.id)).toEqual(["b", "a"]);
    expect(await s.rename("a", "   ")).toBe(false);
    expect((await s.get("a"))?.name).toBe("Goblins");
    expect(await s.rename("gone", "x")).toBe(false);
    expect(await s.get("gone")).toBeUndefined();
    s.close();
  });

  it("a saved deck counts its commanders and every copy, and links to the builder", () => {
    const picks = [{ oid: "r1", qty: 98, source: "basic" as const, why: "land", reason: "", eur: null }];
    const d: SavedDeck = { id: "a b", name: "n", commander: "cmd", ...params, picks, savedAt: 1 };
    expect(cardCount(d)).toBe(99);
    expect(cardCount({ ...d, partner: "p" })).toBe(100);
    expect(buildHref("/edh-lab", d.id)).toBe("/edh-lab/decks/build/?deck=a%20b");
  });
});

describe("data loader", () => {
  const ok = (body: Uint8Array | string) =>
    ({
      ok: true,
      status: 200,
      headers: new Headers(),
      arrayBuffer: async () => (typeof body === "string" ? new TextEncoder().encode(body) : body).buffer,
    }) as Response;

  it("reads the gzipped EDHREC file and the roles file", async () => {
    const fetchFn = (async (url: string) =>
      url.endsWith("edhrec.json.gz")
        ? ok(new Uint8Array(gzipSync(JSON.stringify(edhrec))))
        : ok(JSON.stringify(roles))) as unknown as typeof fetch;
    const d = await loadBuildData(fetchFn, "/edh-lab");
    expect(d.hasEdhrec && d.hasRoles).toBe(true);
    expect(d.edhrec.commanders.cmd?.cards.length).toBe(90);
    expect(d.roles.ramp?.length).toBe(12);
    // Combos load apart (loadCombos): the page does not wait for them.
    expect("combos" in d).toBe(false);
    expect(await loadCombos(fetchFn, "/edh-lab")).toBeNull();
  });

  it("T-149: reads the gzipped combos file", async () => {
    const combos = [{ id: "k", cards: [], produces: ["Win"], identity: "R" }];
    const fetchFn = (async (url: string) =>
      url.endsWith("combos.json.gz")
        ? ok(new Uint8Array(gzipSync(JSON.stringify(combos))))
        : url.endsWith("edhrec.json.gz")
          ? ok(new Uint8Array(gzipSync(JSON.stringify(edhrec))))
          : ok(JSON.stringify(roles))) as unknown as typeof fetch;
    expect(await loadCombos(fetchFn, "/edh-lab")).toEqual(combos);
    const missing = (async () => ({ ok: false, status: 404 }) as Response) as unknown as typeof fetch;
    expect(await loadCombos(missing, "/edh-lab")).toBeNull();
  });

  it("T-154: reads the gzipped expensive view; a missing or broken one gives null", async () => {
    const view = { schemaVersion: 1, commanders: { cmd: { deckCount: 900, cards: [["red-1", 60, 0.2]] } } };
    const serveBody = (body: unknown) =>
      (async (url: string) =>
        url.endsWith("edhrec-expensive.json.gz")
          ? ok(new Uint8Array(gzipSync(JSON.stringify(body))))
          : ({ ok: false, status: 404 } as Response)) as unknown as typeof fetch;
    expect(await loadExpensive(serveBody(view), "/edh-lab")).toEqual(view);
    expect(await loadExpensive(serveBody({ commanders: [] }), "/edh-lab")).toBeNull();
    expect(await loadExpensive(serveBody("junk"), "/edh-lab")).toBeNull();
    const missing = (async () => ({ ok: false, status: 404 }) as Response) as unknown as typeof fetch;
    expect(await loadExpensive(missing, "/edh-lab")).toBeNull();
  });

  it("a missing file is reported and replaced by an empty one", async () => {
    const fetchFn = (async () => ({ ok: false, status: 404 }) as Response) as unknown as typeof fetch;
    const d = await loadBuildData(fetchFn, "");
    expect(d).toMatchObject({ hasEdhrec: false, hasRoles: false, roles: {}, edhrec: { commanders: {} } });
  });

  it("a total failure is not cached", async () => {
    let calls = 0;
    const fetchFn = (async () => {
      calls++;
      return { ok: false, status: 500 } as Response;
    }) as unknown as typeof fetch;
    await getBuildData(fetchFn, "");
    await getBuildData(fetchFn, "");
    // Two files (EDHREC and roles), fetched again on the second call; combos load apart.
    expect(calls).toBe(4);
  });
});

describe("partner pairs", () => {
  const tymna = card({
    oid: "tymna",
    name: "Tymna the Weaver",
    type: "Legendary Creature — Human Cleric",
    ci: "WB",
    text: "Partner",
  });
  const thrasios = card({
    oid: "thrasios",
    name: "Thrasios, Triton Hero",
    type: "Legendary Creature — Merfolk Wizard",
    ci: "GU",
    text: "Partner",
  });
  const plain = card({ oid: "plain", name: "Plain Legend", type: "Legendary Creature — Elf", ci: "G" });
  const pairBasics = ["W", "U", "B", "G"].map((c) =>
    card({ oid: `pb-${c}`, name: `Basic ${c}`, type: `Basic Land — ${c}`, ci: c, mv: 0, eur: 0.05 }),
  );
  const others = Array.from({ length: 80 }, (_, i) =>
    card({
      oid: `o${i}`,
      name: `Other ${String(i).padStart(2, "0")}`,
      ci: ["", "W", "U", "B", "G"][i % 5] ?? "",
      mv: (i % 5) + 1,
    }),
  );
  const pairWorld = [tymna, thrasios, plain, ...pairBasics, ...others];
  const pairCards = new Map(pairWorld.map((c) => [c.oid, c]));
  const pairEdhrec: EdhrecInput = {
    commanders: {
      "thrasios+tymna": {
        n: 1,
        deckCount: 10,
        themes: [],
        cards: others.map((c, i) => [c.oid, 10 + i * 0.5, 0.1] as const),
      },
    },
  };
  const pairInputs: BuildInputs = {
    cards: pairCards,
    owned: others.slice(0, 40).map((c) => ({ oid: c.oid, qty: 1 })),
    edhrec: pairEdhrec,
    roles: {},
  };

  it("CR 702.124c: generate builds a legal 98-card deck in the combined identity", () => {
    const deck = generate([tymna, thrasios], params, pairInputs);
    expect(deck.commanders.map((c) => c.oid)).toEqual(["tymna", "thrasios"]);
    expect(deck.colourIdentity).toBe("WUBG");
    expect(deck.validation.ok).toBe(true);
    expect(deck.picks.reduce((n, p) => n + p.qty, 0)).toBe(98);
    expect(deck.picks.find((p) => p.card.oid === "o0")?.inclusion).toBe(10);
  });

  it("CR 702.124a: a partner pair saves both commanders and restores with the same cards", () => {
    const deck = generate([tymna, thrasios], params, pairInputs);
    const saved: SavedDeck = {
      id: "p",
      name: "pair",
      commander: "tymna",
      partner: "thrasios",
      ...params,
      picks: toSavedPicks(deck),
      savedAt: 1,
    };
    const back = restoreDeck(JSON.parse(JSON.stringify(saved)) as SavedDeck, pairInputs);
    expect(back?.commanders.map((c) => c.oid)).toEqual(["tymna", "thrasios"]);
    expect(back?.validation.ok).toBe(true);
    const key = (d: BuiltDeck) => d.picks.map((p) => `${p.card.oid}x${p.qty}`).sort();
    expect(key(back as BuiltDeck)).toEqual(key(deck));
    expect(restoreDeck({ ...saved, partner: "gone" }, pairInputs)).toBeNull();
  });

  it("exports both commanders in every format", () => {
    const deck = generate([tymna, thrasios], params, pairInputs);
    const text = exportDeck(deck, "text");
    expect(text.startsWith("Commander\n1 Tymna the Weaver\n1 Thrasios, Triton Hero\n\nDeck\n")).toBe(true);
    const mox = exportDeck(deck, "moxfield").split("\n");
    expect(mox.slice(0, 3)).toEqual(["1 Tymna the Weaver (TST)", "1 Thrasios, Triton Hero (TST)", ""]);
    const arch = exportDeck(deck, "archidekt").split("\n");
    expect(arch[0]).toContain("[Commander{top}]");
    expect(arch[1]).toContain("[Commander{top}]");
    expect(exportFileName(deck, "text")).toBe("tymna-the-weaver-thrasios-triton-hero-text.txt");
  });

  it("CR 702.124c: swaps come from the pair page", () => {
    const deck = generate([tymna, thrasios], params, pairInputs);
    const s = suggestSwaps(deck, {
      cards: pairCards,
      owned: new Map(),
      edhrec: pairEdhrec,
      roles: {},
      budgetLeftEur: 20,
    });
    expect(s.length).toBeGreaterThan(0);
    expect(s[0]?.reason).toContain("Tymna the Weaver + Thrasios, Triton Hero");
  });

  it("CR 702.124h: only cards that pair with the lead are offered as its partner", () => {
    expect(canHavePartner(tymna)).toBe(true);
    expect(canHavePartner(plain)).toBe(false);
    expect(pairsWith(tymna, thrasios)).toBe(true);
    expect(pairsWith(tymna, plain)).toBe(false);
    expect(partnerCandidates(tymna, pairWorld, new Map()).map((c) => c.oid)).toEqual(["thrasios"]);
    expect(partnerCandidates(plain, pairWorld, new Map())).toEqual([]);
  });
});
