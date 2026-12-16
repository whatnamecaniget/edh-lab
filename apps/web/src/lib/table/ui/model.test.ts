import type { CompactCard } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import {
  type CardView,
  changedPT,
  chunkPiles,
  commanderDamageTaken,
  errorText,
  type GameView,
  groupBattlefield,
  isSick,
  logPages,
  needsConfirm,
  opponentRows,
  pileLands,
  pileLandsByName,
  pileTokens,
  poolCounts,
  rowOf,
  shortName,
  targetsComplete,
  textParts,
  toggleTarget,
  trackerStep,
  trackSickness,
} from "./model";

const info = (oid: string, type: string, kw: string[] = []): CompactCard =>
  ({
    oid,
    name: oid,
    layout: "normal",
    mc: "",
    mv: 0,
    type,
    text: "",
    ci: "",
    colors: "",
    kw,
    leg: {},
    eur: null,
    img: "",
    set: "x",
  }) as CompactCard;

const lookup = new Map([
  ["forest", info("forest", "Basic Land — Forest")],
  ["arbor", info("arbor", "Land Creature — Forest Dryad")],
  ["bear", info("bear", "Creature — Bear")],
  ["goblin", info("goblin", "Creature — Goblin", ["Haste"])],
  ["rancor", info("rancor", "Enchantment — Aura")],
  ["ring", info("ring", "Artifact")],
]);

const card = (id: number, oid: string, over: Partial<CardView> = {}): CardView => ({
  id,
  owner: 0,
  controller: 0,
  face: { oracleId: oid, name: oid },
  token: false,
  commander: null,
  tapped: false,
  faceDown: false,
  counters: {},
  attachedTo: null,
  ...over,
});

describe("battlefield rows", () => {
  it("CR 205.2a: a land creature sits with the creatures", () => {
    expect(rowOf(lookup.get("arbor"))).toBe("creatures");
    expect(rowOf(lookup.get("forest"))).toBe("lands");
    expect(rowOf(lookup.get("ring"))).toBe("other");
  });

  it("CR 303.4: an Aura goes under the permanent it enchants", () => {
    const rows = groupBattlefield(
      [card(1, "bear"), card(2, "rancor", { attachedTo: 1 }), card(3, "forest")],
      lookup,
    );
    expect(rows.creatures.map((p) => p.card.id)).toEqual([1]);
    expect(rows.creatures[0]?.attached.map((c) => c.id)).toEqual([2]);
    expect(rows.lands.map((p) => p.card.id)).toEqual([3]);
    expect(rows.other).toEqual([]);
  });

  it("an Aura on another player's permanent stays in its own row", () => {
    const rows = groupBattlefield([card(2, "rancor", { attachedTo: 99 })], lookup);
    expect(rows.other.map((p) => p.card.id)).toEqual([2]);
  });

  it("CR 708.2: a face-down permanent has no type to sort by", () => {
    const rows = groupBattlefield([card(5, "bear", { face: null, faceDown: true })], lookup);
    expect(rows.other.map((p) => p.card.id)).toEqual([5]);
  });

  it("piles plain lands of one name and tapped state", () => {
    const lands = groupBattlefield(
      [
        card(1, "forest"),
        card(2, "forest"),
        card(3, "forest", { tapped: true }),
        card(4, "forest", { counters: { x: 1 } }),
      ],
      lookup,
    ).lands;
    expect(pileLands(lands).map((p) => p.items.map((i) => i.card.id))).toEqual([[1, 2], [3], [4]]);
    // A land chosen to pay with (or targeted) stands apart from its pile.
    expect(pileLands(lands, (c) => c.id === 2).map((p) => p.items.map((i) => i.card.id))).toEqual([
      [1],
      [2],
      [3],
      [4],
    ]);
  });

  it("someone else's lands: one pile per name, with how many of them are tapped, untapped ones on top", () => {
    const lands = groupBattlefield(
      [
        card(1, "forest", { tapped: true }),
        card(2, "forest"),
        card(3, "forest", { tapped: true }),
        card(4, "forest", { counters: { x: 1 } }),
        card(5, "forest"),
      ],
      lookup,
    ).lands;
    const piles = pileLandsByName(lands, (c) => c.id === 5);
    expect(piles.map((p) => [p.items.map((i) => i.card.id), p.tapped])).toEqual([
      [[2, 1, 3], 2],
      [[4], 0],
      [[5], 0],
    ]);
  });

  it("CR 111.1: identical tokens share a pile with a count; cards and anything set apart stay single", () => {
    const row = groupBattlefield(
      [
        card(1, "goblin", { token: true }),
        card(2, "bear"),
        card(3, "goblin", { token: true }),
        card(4, "goblin", { token: true, tapped: true }),
        card(5, "goblin", { token: true }),
        card(6, "bear"),
        card(7, "goblin", { token: true, counters: { "+1/+1": 1 } }),
      ],
      lookup,
    ).creatures;
    // Token 5 attacks: it stands apart from the pile.
    const piles = pileTokens(row, (c) => c.id === 5);
    expect(piles.map((p) => p.items.map((i) => i.card.id))).toEqual([[1, 3], [2], [4], [5], [6], [7]]);
    expect(
      pileTokens(row)
        .find((p) => p.items.length === 3)
        ?.items.map((i) => i.card.id),
    ).toEqual([1, 3, 5]);
  });

  it("CR 108.4: a permanent someone else controls never shares a pile with its neighbours", () => {
    const stolen = { controller: 1 };
    const rows = groupBattlefield(
      [
        card(1, "forest"),
        card(2, "forest", stolen),
        card(3, "forest"),
        card(4, "goblin", { token: true }),
        card(5, "goblin", { token: true, ...stolen }),
        card(6, "goblin", { token: true }),
      ],
      lookup,
    );
    const ids = (piles: { items: { card: CardView }[] }[]) => piles.map((p) => p.items.map((i) => i.card.id));
    expect(ids(pileLands(rows.lands))).toEqual([[1, 3], [2]]);
    expect(ids(pileLandsByName(rows.lands))).toEqual([[1, 3], [2]]);
    expect(ids(pileTokens(rows.creatures))).toEqual([[4, 6], [5]]);
  });

  it("CR 303.4: across the table an enchanted token stands alone next to its Aura; only the plain ones pile", () => {
    // Soldier tokens made by hand: the card data does not know them, so they are not in the creature row.
    const soldier = (id: number, over: Partial<CardView> = {}) =>
      card(id, "token:Soldier", { token: true, ...over });
    const rows = groupBattlefield(
      [
        card(1, "forest"),
        soldier(2),
        card(3, "rancor", { attachedTo: 2 }),
        soldier(4),
        soldier(5),
        soldier(6, { counters: { "+1/+1": 1 } }),
        soldier(7, { controller: 1 }),
        card(8, "ring"),
        card(9, "bear"),
        card(10, "forest", { tapped: true }),
      ],
      lookup,
    );
    const loose = (c: CardView) => c.token && !c.face?.oracleId.startsWith("goblin");
    const { front, back } = opponentRows(rows, { loose, apart: () => false });
    expect(front.map((p) => p.items.map((i) => i.card.id))).toEqual([[9], [2], [3], [4, 5], [6], [7]]);
    expect(back.map((p) => [p.items.map((i) => i.card.id), p.tapped])).toEqual([
      [[1, 10], 1],
      [[8], -1],
    ]);
    // What attacks (or can be chosen) comes first, with what is attached to it.
    const marked = opponentRows(rows, { loose, apart: (c) => c.id === 2 });
    expect(marked.front.map((p) => p.items.map((i) => i.card.id))).toEqual([[2], [3], [9], [4, 5], [6], [7]]);
  });

  it("CR 303.4: rows keep a permanent and what is attached to it together", () => {
    const pile = (key: string, host?: string) => ({ key, items: [], tapped: -1, ...(host ? { host } : {}) });
    const keys = (rows: { key: string }[][]) => rows.map((r) => r.map((p) => p.key));
    // Six tiles at four a row would be three and three: the Aura "x" stays with its host "c".
    const six = [pile("a"), pile("b"), pile("c"), pile("x", "c"), pile("d"), pile("e")];
    expect(keys(chunkPiles(six, 4))).toEqual([
      ["a", "b", "c", "x"],
      ["d", "e"],
    ]);
    // Without attachments it is the balanced cut.
    expect(keys(chunkPiles([pile("a"), pile("b"), pile("c"), pile("d"), pile("e")], 4))).toEqual([
      ["a", "b", "c"],
      ["d", "e"],
    ]);
    // A host with more attachments than a row holds still stays in one row.
    const loaded = [pile("a"), pile("h"), pile("1", "h"), pile("2", "h"), pile("3", "h"), pile("b")];
    expect(keys(chunkPiles(loaded, 3))).toEqual([["a"], ["h", "1", "2", "3"], ["b"]]);
    expect(chunkPiles([], 4)).toEqual([]);
    expect(keys(chunkPiles(six, 9))).toEqual([["a", "b", "c", "x", "d", "e"]]);
  });
});

describe("turn tracker", () => {
  it("CR 505.1a: the main phase after combat is the second one", () => {
    expect(trackerStep("main", 3, null)).toBe("main1");
    expect(trackerStep("main", 3, 2)).toBe("main1");
    expect(trackerStep("main", 3, 3)).toBe("main2");
    expect(trackerStep("upkeep", 3, 3)).toBe("upkeep");
  });
});

const view = (turn: { number: number; active: number }, battlefield: CardView[][]): GameView =>
  ({
    you: 0,
    turn: { ...turn, phase: "main", step: "main", priority: 0, landsPlayed: 0, extra: false },
    table: {
      players: battlefield.map((b, seat) => ({ seat, battlefield: b, commanderDamage: [], commanders: [] })),
    },
  }) as unknown as GameView;

describe("summoning sickness", () => {
  it("CR 302.6: a creature that came in since its controller's turn began is sick", () => {
    let t = trackSickness(null, view({ number: 1, active: 1 }, [[], []]));
    t = trackSickness(t, view({ number: 2, active: 0 }, [[card(1, "bear")], []]));
    const bear = card(1, "bear");
    const newBear = card(7, "bear");
    expect(isSick(t, bear, lookup.get("bear"))).toBe(false);
    expect(isSick(t, newBear, lookup.get("bear"))).toBe(true);
  });

  it("CR 702.10b: haste and non-creatures are never marked", () => {
    let t = trackSickness(null, view({ number: 1, active: 1 }, [[], []]));
    t = trackSickness(t, view({ number: 2, active: 0 }, [[], []]));
    expect(isSick(t, card(3, "goblin"), lookup.get("goblin"))).toBe(false);
    expect(isSick(t, card(4, "ring"), lookup.get("ring"))).toBe(false);
  });

  it("marks nothing for a seat whose turn start the screen did not see", () => {
    const t = trackSickness(null, view({ number: 5, active: 0 }, [[card(1, "bear")], []]));
    expect(isSick(t, card(9, "bear"), lookup.get("bear"))).toBe(false);
  });
});

describe("targets", () => {
  const spec = { id: "t0", text: "target creature", min: 1, max: 1, candidates: [{ card: 1 }, { card: 2 }] };
  it("CR 115.1: a target spec is complete between its minimum and maximum", () => {
    expect(targetsComplete([spec], {})).toBe(false);
    expect(targetsComplete([spec], { t0: [{ card: 1 }] })).toBe(true);
  });
  it("a second pick replaces the first when only one target is allowed", () => {
    const one = toggleTarget({}, spec, { card: 1 });
    expect(toggleTarget(one, spec, { card: 2 }).t0).toEqual([{ card: 2 }]);
    expect(toggleTarget(one, spec, { card: 1 }).t0).toEqual([]);
  });
});

describe("words", () => {
  it("maps refusal codes and assist confirmations", () => {
    expect(errorText("land-drop")).toMatch(/already played a land/);
    expect(errorText("timing:confirm")).toMatch(/Wrong time/);
    expect(needsConfirm("timing:confirm")).toBe(true);
    expect(errorText("whatever")).toBe("That move was refused.");
  });

  it("CR 106.4: counts the mana in a pool", () => {
    expect(poolCounts("{G}{G}{C}{W}")).toEqual([
      { symbol: "W", count: 1 },
      { symbol: "G", count: 2 },
      { symbol: "C", count: 1 },
    ]);
  });

  it("CR 903.10a: lists commander damage taken per commander", () => {
    const v = {
      table: {
        players: [
          { commanderDamage: [[0], [12]], commanders: [{ name: "A" }] },
          { commanderDamage: [[0], [0]], commanders: [{ name: "Meren" }] },
        ],
      },
    } as unknown as GameView;
    expect(commanderDamageTaken(v, 0)).toEqual([{ from: 1, name: "Meren", amount: 12 }]);
  });

  it("pages the log newest first", () => {
    expect(logPages([1, 2, 3, 4, 5], 2)).toEqual([[4, 5], [2, 3], [1]]);
  });

  it("CR 122.1b: a +1/+1 or -1/-1 counter changes the shown power and toughness, otherwise nothing is shown", () => {
    const bear = { ...info("bear", "Creature — Bear"), pow: "2", tou: "2" } as CompactCard;
    const card = (counters: Record<string, number>) => ({ counters }) as unknown as CardView;
    expect(changedPT(card({}), bear)).toBe("");
    expect(changedPT(card({ "+1/+1": 2 }), bear)).toBe("4/4");
    expect(changedPT(card({ "+1/+1": 1, "-1/-1": 3 }), bear)).toBe("0/0");
    expect(changedPT(card({ "+1/+1": 1 }), { ...bear, pow: "*" } as CompactCard)).toBe("");
  });

  it("cuts rules text into plain text and mana symbols", () => {
    expect(textParts("{T}: Add {W/U}. Pay {2}.")).toEqual([
      { text: "{T}", symbol: { cls: "tap", name: "tap" } },
      { text: ": Add ", symbol: null },
      { text: "{W/U}", symbol: { cls: "wu", name: "W/U" } },
      { text: ". Pay ", symbol: null },
      { text: "{2}", symbol: { cls: "2", name: "2" } },
      { text: ".", symbol: null },
    ]);
  });

  it("drops a bot's level from its name", () => {
    expect(shortName("Bot 3 (threat-aware)")).toBe("Bot 3");
    expect(shortName("Kami")).toBe("Kami");
  });
});
