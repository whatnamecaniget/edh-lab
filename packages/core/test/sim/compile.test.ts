import { describe, expect, it } from "vitest";
import type { ComboInput, RolesInput } from "../../src/rank/types.ts";
import { compileDeck } from "../../src/sim/compile.ts";
import { resolveOptions, runGoldfish } from "../../src/sim/run.ts";
import { MANA } from "../../src/sim/types.ts";
import { landsAndFillers, simCard } from "./fixtures.ts";

const { G, U } = MANA;

/** Green deck: commander "Test Commander 1" (oid cmdr-1), 37 Forests, fillers "Filler 1".. (oid filler-1..). */
const greenDeck = () => landsAndFillers({ lands: 37, fillerMv: 3, colours: "G" });

function combo(id: string, pieces: ComboInput["cards"], produces: string[] = ["Win the game"]): ComboInput {
  return { id, cards: pieces, produces, identity: "G" };
}

describe("compileDeck: deck shape", () => {
  it("one profile per distinct card, commanders first; the library repeats basics and leaves the commander out (CR 903.6)", () => {
    const deck = compileDeck(greenDeck());
    expect(deck.commanders).toEqual([0]);
    expect(deck.profiles[0]?.name).toBe("Test Commander 1");
    expect(deck.library.length).toBe(99);
    expect(deck.library.includes(0)).toBe(false);
    const forest = deck.profiles.findIndex((p) => p.name === "Forest");
    expect(deck.library.filter((i) => i === forest).length).toBe(37);
    expect(deck.profiles.length).toBe(1 + 1 + 62);
    expect(deck.identity).toBe(G);
    expect(deck.warnings).toEqual([]);
  });

  it("keeps the deck order in the library (entries in order, each repeated by quantity)", () => {
    const deck = compileDeck(greenDeck());
    const names = [...deck.library.slice(36, 39)].map((i) => deck.profiles[i]?.name);
    expect(names).toEqual(["Forest", "Filler 1", "Filler 2"]);
  });

  it("two partners: both in the command zone, 98-card library, combined identity", () => {
    const deck = compileDeck(landsAndFillers({ lands: 36, fillerMv: 3, colours: "GU", commanders: 2 }));
    expect(deck.commanders).toEqual([0, 1]);
    expect(deck.library.length).toBe(98);
    expect(deck.identity).toBe(G | U);
  });

  it("compileDeck runs a 93-card deck and reports a size warning", () => {
    const deck = compileDeck(landsAndFillers({ lands: 35, fillerMv: 3, colours: "G", librarySize: 92 }));
    expect(deck.library.length).toBe(92);
    expect(deck.warnings.some((w) => /93 cards/.test(w))).toBe(true);
    const acc = runGoldfish(deck, resolveOptions({ games: 50, seed: 3 }));
    expect(acc.games).toBe(50);
  });

  it("fills basic land types and the basic supertype for the engine's searches", () => {
    const pool = simCard({
      name: "Breeding Pool",
      type: "Land — Forest Island",
      ci: "GU",
      text: "As this land enters, you may pay 2 life. If you don't, it enters tapped.",
    });
    const input = greenDeck();
    input.cards.push({ card: pool, qty: 1 });
    const deck = compileDeck(input);
    const forest = deck.profiles.find((p) => p.name === "Forest");
    const dual = deck.profiles.find((p) => p.name === "Breeding Pool");
    expect(forest?.land?.basic).toBe(true);
    expect(forest?.land?.types).toBe(G);
    expect(dual?.land?.basic).toBeUndefined();
    expect(dual?.land?.types).toBe(G | U);
  });

  it("CR 118.6: a nonland card with no mana cost is flagged no-mana-cost, even under a hand model", () => {
    const bloom = simCard({ oid: "bloom", name: "Lotus Bloom", type: "Artifact", mc: "" });
    bloom.mc = "";
    const input = greenDeck();
    input.cards.push({ card: bloom, qty: 1 });
    const deck = compileDeck(input, {
      models: { bloom: { note: "test", mana: { amount: 3, colours: G, sick: false, once: true } } },
    });
    const p = deck.profiles.find((x) => x.name === "Lotus Bloom");
    expect(p?.unmodelled).toContain("no-mana-cost");
  });
});

describe("compileDeck: roles and coverage", () => {
  it("tags come from roles.json; coverage lists cards with non-empty unmodelled", () => {
    const roles: RolesInput = { removal: ["filler-1"], ramp: ["filler-2"], draw: ["nobody"] };
    const deck = compileDeck(greenDeck(), { roles });
    expect(deck.profiles.find((p) => p.name === "Filler 1")?.unmodelled).toEqual(["removal"]);
    const listed = deck.coverage.unmodelled.map((u) => u.name);
    expect(listed).toEqual(["Filler 1", "Filler 2"]);
    expect(deck.coverage.unmodelled[1]?.roles).toEqual(["ramp"]);
    // Forest is profiled from its type line ("text"); fillers have no behaviour ("none").
    expect(deck.coverage.textOnly).toBe(1);
    expect(deck.coverage.modelled).toBe(0);
  });

  it("counts hand-modelled cards", () => {
    const deck = compileDeck(greenDeck(), {
      models: { "filler-1": { note: "test", draw: { onCast: 1, perTurn: 0 } } },
    });
    expect(deck.coverage.modelled).toBe(1);
  });
});

describe("compileDeck: combos", () => {
  it("keeps a combo only when every piece's oid is in the deck", () => {
    const deck = compileDeck(greenDeck(), {
      combos: [
        combo("in", [
          { name: "Filler 1", oracleId: "filler-1" },
          { name: "Filler 2", oracleId: "filler-2" },
        ]),
        combo("out", [
          { name: "Filler 1", oracleId: "filler-1" },
          { name: "Not In Deck", oracleId: "zzz" },
        ]),
      ],
    });
    expect(deck.combos.map((c) => c.id)).toEqual(["in"]);
    const f1 = deck.profiles.findIndex((p) => p.oid === "filler-1");
    const f2 = deck.profiles.findIndex((p) => p.oid === "filler-2");
    expect(deck.combos[0]?.pieces).toEqual([f1, f2]);
  });

  it("resolves a piece without an oracle id by name", () => {
    const deck = compileDeck(greenDeck(), {
      combos: [combo("named", [{ name: "Filler 1" }, { name: "filler 2" }])],
    });
    expect(deck.combos.map((c) => c.id)).toEqual(["named"]);
  });

  it("a piece that must be the commander counts only when it is a commander", () => {
    const deck = compileDeck(greenDeck(), {
      combos: [
        combo("cmdr", [
          { name: "Test Commander 1", oracleId: "cmdr-1", commander: true },
          { name: "Filler 1", oracleId: "filler-1" },
        ]),
        combo("not-cmdr", [
          { name: "Filler 2", oracleId: "filler-2", commander: true },
          { name: "Filler 1", oracleId: "filler-1" },
        ]),
      ],
    });
    expect(deck.combos.map((c) => c.id)).toEqual(["cmdr"]);
    expect(deck.combos[0]?.pieces[0]).toBe(0);
  });

  it("drops combos with a piece in the graveyard, exile, library or command zone and counts them in a warning", () => {
    const piece = (oid: string, zone?: string) => ({ name: oid, oracleId: oid, ...(zone ? { zone } : {}) });
    const deck = compileDeck(greenDeck(), {
      combos: [
        combo("b", [piece("filler-1", "B"), piece("filler-2", "H")]),
        combo("g", [piece("filler-1", "B"), piece("filler-2", "G")]),
        combo("e", [piece("filler-1", "E"), piece("filler-2")]),
        combo("l", [piece("filler-1", "L"), piece("filler-3")]),
        combo("c", [piece("filler-1", "C"), piece("filler-4")]),
        // A piece that may be in the hand or the graveyard is reachable.
        combo("hg", [piece("filler-1", "HG"), piece("filler-5")]),
      ],
    });
    expect(deck.combos.map((c) => c.id)).toEqual(["b", "hg"]);
    expect(deck.warnings.some((w) => /^4 combos/.test(w))).toBe(true);
  });

  it("classifies the win: table, one opponent, or none", () => {
    const pieces = (a: number, b: number) => [
      { name: `Filler ${a}`, oracleId: `filler-${a}` },
      { name: `Filler ${b}`, oracleId: `filler-${b}` },
    ];
    const deck = compileDeck(greenDeck(), {
      combos: [
        combo("win", pieces(1, 2), ["Infinite mana", "Win the game"]),
        combo("each", pieces(1, 3), ["Each opponent loses the game"]),
        combo("dmg", pieces(1, 4), ["Infinite damage"]),
        combo("near", pieces(1, 5), ["Near-infinite lifeloss"]),
        combo("combat", pieces(1, 6), ["Infinite combat damage"]),
        combo("target", pieces(1, 7), ["Target opponent loses the game"]),
        combo("one", pieces(1, 8), ["Infinite damage to one opponent"]),
        combo("player", pieces(1, 9), ["Near-infinite damage to target player"]),
        combo("none", pieces(1, 10), ["Infinite creature ETB", "Infinite mana"]),
      ],
    });
    expect(Object.fromEntries(deck.combos.map((c) => [c.id, c.win]))).toEqual({
      win: "table",
      each: "table",
      dmg: "table",
      near: "table",
      combat: "table",
      target: "one",
      one: "one",
      player: "one",
      none: null,
    });
  });

  it("merges Spellbook variants of one piece set, keeping the first id and the strongest win", () => {
    const pieces = [
      { name: "Filler 1", oracleId: "filler-1" },
      { name: "Filler 2", oracleId: "filler-2" },
    ];
    const deck = compileDeck(greenDeck(), {
      combos: [
        combo("first", pieces, ["Infinite mana"]),
        combo("second", [...pieces].reverse(), ["Win the game"]),
      ],
    });
    expect(deck.combos).toHaveLength(1);
    expect(deck.combos[0]?.id).toBe("first");
    expect(deck.combos[0]?.win).toBe("table");
  });

  it("the compiled deck is structured-cloneable", () => {
    const deck = compileDeck(greenDeck(), {
      combos: [
        combo("in", [
          { name: "Filler 1", oracleId: "filler-1" },
          { name: "Filler 2", oracleId: "filler-2" },
        ]),
      ],
    });
    expect(structuredClone(deck)).toEqual(deck);
  });
});
