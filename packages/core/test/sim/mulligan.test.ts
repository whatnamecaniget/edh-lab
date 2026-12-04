import { describe, expect, it } from "vitest";
import { DEFAULT_MULLIGAN, openingHand } from "../../src/sim/mulligan.ts";
import { createRng, shuffle } from "../../src/sim/rng.ts";
import type { CompiledDeck, MulliganRule } from "../../src/sim/types.ts";
import { createGameRecord, resetGameRecord } from "../../src/sim/types.ts";
import { basic, compileForTest, compileLibrary, landsAndFillers, simCard } from "./fixtures.ts";

const NEVER_KEEP: MulliganRule = {
  minLands: 8,
  maxLands: 8,
  maxMulligans: 0,
  freeFirst: false,
  bottomLandsAbove: 3,
};
const ALWAYS_KEEP: MulliganRule = {
  minLands: 0,
  maxLands: 7,
  maxMulligans: 3,
  freeFirst: true,
  bottomLandsAbove: 3,
};

const sorted = (xs: ArrayLike<number>): number[] => Array.from(xs).sort((a, b) => a - b);

function buffers(deck: CompiledDeck): { lib: Uint16Array; hand: Uint16Array } {
  return { lib: new Uint16Array(deck.library.length), hand: new Uint16Array(7) };
}

const isLandAt = (deck: CompiledDeck, i: number): boolean => deck.profiles[i]?.kind === "land";
const mvAt = (deck: CompiledDeck, i: number): number => deck.profiles[i]?.cost.mv ?? -1;

/** Lands in the top seven after each shuffle, replaying the same RNG stream as openingHand. */
function landsPerAttempt(deck: CompiledDeck, seed: number, attempts: number): number[] {
  const rng = createRng(seed);
  const lib = Uint16Array.from(deck.library);
  const out: number[] = [];
  for (let a = 0; a < attempts; a++) {
    shuffle(lib, rng);
    let lands = 0;
    for (let i = 0; i < 7; i++) if (isLandAt(deck, lib[i] ?? 0)) lands++;
    out.push(lands);
  }
  return out;
}

describe("openingHand: game setup", () => {
  it("CR 903.6: the commander starts in the command zone and the library has 99 cards", () => {
    const deck = compileForTest(landsAndFillers({ lands: 37, fillerMv: 3, colours: "G" }));
    expect(deck.commanders).toEqual([0]);
    expect(deck.library.length).toBe(99);
    const { lib, hand } = buffers(deck);
    const r = openingHand(deck, ALWAYS_KEEP, createRng(1), lib, hand);
    const zones = [...hand.subarray(0, r.handSize), ...lib.subarray(r.libraryTop)];
    expect(zones.length).toBe(99);
    expect(sorted(zones)).toEqual(sorted(deck.library));
    expect(zones).not.toContain(0);
  });

  it("CR 702.124b: with two partners both start in the command zone and the library has 98 cards", () => {
    const deck = compileForTest(landsAndFillers({ lands: 36, fillerMv: 3, colours: "UR", commanders: 2 }));
    expect(deck.commanders).toEqual([0, 1]);
    expect(deck.library.length).toBe(98);
    const { lib, hand } = buffers(deck);
    const r = openingHand(deck, DEFAULT_MULLIGAN, createRng(2), lib, hand);
    const zones = [...hand.subarray(0, r.handSize), ...lib.subarray(r.libraryTop)];
    expect(sorted(zones)).toEqual(sorted(deck.library));
    expect(zones).not.toContain(0);
    expect(zones).not.toContain(1);
  });

  it("CR 903.7: each player draws a hand of seven", () => {
    const deck = compileForTest(landsAndFillers({ lands: 37, fillerMv: 2, colours: "WB" }));
    const { lib, hand } = buffers(deck);
    const r = openingHand(deck, ALWAYS_KEEP, createRng(3), lib, hand);
    expect(r).toEqual({ handSize: 7, mulligans: 0, libraryTop: 7, libraryEnd: 99 });
    const expected = Uint16Array.from(deck.library);
    shuffle(expected, createRng(3));
    expect([...hand]).toEqual([...expected.subarray(0, 7)]);
    expect([...lib]).toEqual([...expected]);
  });

  it("is deterministic: same deck, rule and seed give the same hand and library", () => {
    const deck = compileForTest(landsAndFillers({ lands: 36, fillerMv: 4, colours: "BG" }));
    const a = buffers(deck);
    const b = buffers(deck);
    const ra = openingHand(deck, DEFAULT_MULLIGAN, createRng(77), a.lib, a.hand);
    const rb = openingHand(deck, DEFAULT_MULLIGAN, createRng(77), b.lib, b.hand);
    expect(ra).toEqual(rb);
    expect([...a.lib]).toEqual([...b.lib]);
    expect([...a.hand]).toEqual([...b.hand]);
  });

  it("refills the library from the deck, whatever the buffer held before", () => {
    const deck = compileForTest(landsAndFillers({ lands: 37, fillerMv: 3, colours: "R" }));
    const { lib, hand } = buffers(deck);
    lib.fill(9999);
    const r = openingHand(deck, DEFAULT_MULLIGAN, createRng(5), lib, hand);
    expect(sorted([...hand.subarray(0, r.handSize), ...lib.subarray(r.libraryTop)])).toEqual(
      sorted(deck.library),
    );
  });
});

describe("openingHand: London mulligan (CR 103.5)", () => {
  const deck = compileForTest(landsAndFillers({ lands: 37, fillerMv: 3, colours: "G" }));

  it("CR 103.5: a mulligan shuffles the hand into the library and draws seven again", () => {
    const { lib, hand } = buffers(deck);
    const rule: MulliganRule = { ...NEVER_KEEP, maxMulligans: 1 };
    const r = openingHand(deck, rule, createRng(8), lib, hand);
    expect(r.mulligans).toBe(1);
    const replay = Uint16Array.from(deck.library);
    const rng = createRng(8);
    shuffle(replay, rng);
    shuffle(replay, rng);
    const kept = [...hand.subarray(0, r.handSize)];
    const bottomed = [...lib.subarray(r.libraryEnd)];
    expect(sorted([...kept, ...bottomed])).toEqual(sorted(replay.subarray(0, 7)));
    expect([...lib.subarray(r.libraryTop, r.libraryEnd)]).toEqual([...replay.subarray(7)]);
  });

  it("CR 103.5: after keeping, the player bottoms one card per counted mulligan", () => {
    const { lib, hand } = buffers(deck);
    const r = openingHand(deck, { ...NEVER_KEEP, maxMulligans: 2 }, createRng(9), lib, hand);
    expect(r).toEqual({ handSize: 5, mulligans: 2, libraryTop: 5, libraryEnd: 97 });
    expect(sorted([...hand.subarray(0, 5), ...lib.subarray(5)])).toEqual(sorted(deck.library));
    expect([...lib.subarray(0, 5)]).toEqual([...hand.subarray(0, 5)]);
  });

  it("CR 103.5c: in multiplayer the first mulligan is free (nothing bottomed)", () => {
    const { lib, hand } = buffers(deck);
    const one = openingHand(
      deck,
      { ...NEVER_KEEP, maxMulligans: 1, freeFirst: true },
      createRng(10),
      lib,
      hand,
    );
    expect(one).toEqual({ handSize: 7, mulligans: 1, libraryTop: 7, libraryEnd: 99 });
    const two = openingHand(
      deck,
      { ...NEVER_KEEP, maxMulligans: 2, freeFirst: true },
      createRng(10),
      lib,
      hand,
    );
    expect(two).toEqual({ handSize: 6, mulligans: 2, libraryTop: 6, libraryEnd: 98 });
  });

  it("CR 103.5: no further mulligan once the opening hand would be zero cards", () => {
    const { lib, hand } = buffers(deck);
    const counted = openingHand(deck, { ...NEVER_KEEP, maxMulligans: 20 }, createRng(11), lib, hand);
    expect(counted).toEqual({ handSize: 0, mulligans: 7, libraryTop: 0, libraryEnd: 92 });
    expect(sorted(lib)).toEqual(sorted(deck.library));
    const free = openingHand(
      deck,
      { ...NEVER_KEEP, maxMulligans: 20, freeFirst: true },
      createRng(11),
      lib,
      hand,
    );
    expect(free).toEqual({ handSize: 0, mulligans: 8, libraryTop: 0, libraryEnd: 92 });
  });

  it("a negative or fractional maxMulligans is treated as a whole number of at least zero", () => {
    const { lib, hand } = buffers(deck);
    expect(openingHand(deck, { ...NEVER_KEEP, maxMulligans: -3 }, createRng(1), lib, hand).mulligans).toBe(0);
    expect(openingHand(deck, { ...NEVER_KEEP, maxMulligans: 1.7 }, createRng(1), lib, hand).mulligans).toBe(
      1,
    );
  });
});

describe("openingHand: keep policy", () => {
  it("keeps iff the lands in the drawn seven are within [minLands, maxLands]", () => {
    const deck = compileForTest(landsAndFillers({ lands: 37, fillerMv: 3, colours: "UB" }));
    const { lib, hand } = buffers(deck);
    const rule = DEFAULT_MULLIGAN;
    const seen = new Set<number>();
    for (let seed = 0; seed < 400; seed++) {
      const r = openingHand(deck, rule, createRng(seed), lib, hand);
      const lands = landsPerAttempt(deck, seed, r.mulligans + 1);
      for (let a = 0; a < r.mulligans; a++) {
        const l = lands[a] ?? -1;
        expect(l < rule.minLands || l > rule.maxLands).toBe(true);
      }
      const last = lands[r.mulligans] ?? -1;
      if (r.mulligans < rule.maxMulligans) expect(last >= rule.minLands && last <= rule.maxLands).toBe(true);
      seen.add(r.mulligans);
    }
    expect(seen.has(0) && seen.has(1)).toBe(true);
  });

  it("the last allowed attempt is always kept", () => {
    const deck = compileForTest(landsAndFillers({ lands: 99, fillerMv: 3, colours: "G" }));
    const { lib, hand } = buffers(deck);
    const r = openingHand(deck, DEFAULT_MULLIGAN, createRng(12), lib, hand);
    expect(r).toEqual({ handSize: 5, mulligans: 3, libraryTop: 5, libraryEnd: 97 });
  });

  it("DEFAULT_MULLIGAN is { minLands 2, maxLands 5, maxMulligans 3, freeFirst, bottomLandsAbove 3 }", () => {
    expect(DEFAULT_MULLIGAN).toEqual({
      minLands: 2,
      maxLands: 5,
      maxMulligans: 3,
      freeFirst: true,
      bottomLandsAbove: 3,
    });
  });
});

describe("openingHand: bottoming policy", () => {
  // A seven-card library: every attempt draws all seven, so the hand is known.
  const lands = [1, 2, 3, 4, 5].map((i) =>
    simCard({ oid: `land-${i}`, name: `Land ${i}`, type: "Land", mv: 0 }),
  );
  const two = simCard({ oid: "mv2", name: "Two Drop", mv: 2 });
  const six = simCard({ oid: "mv6", name: "Six Drop", mv: 6 });
  const deck = compileLibrary([...lands, two, six]);
  const keepNothing = (bottoms: number, bottomLandsAbove: number): MulliganRule => ({
    minLands: 6,
    maxLands: 7,
    maxMulligans: bottoms,
    freeFirst: false,
    bottomLandsAbove,
  });
  const bottomed = (bottoms: number, above: number): string[] => {
    const { lib, hand } = buffers(deck);
    const r = openingHand(deck, keepNothing(bottoms, above), createRng(bottoms * 10 + above), lib, hand);
    expect(r.libraryEnd).toBe(7 - bottoms);
    return [...lib.subarray(r.libraryEnd)].map((i) => (isLandAt(deck, i) ? "land" : `mv${mvAt(deck, i)}`));
  };

  it("bottoms lands while lands in hand exceed bottomLandsAbove", () => {
    expect(bottomed(2, 3)).toEqual(["land", "land"]);
  });

  it("then bottoms the highest mana value nonland first", () => {
    expect(bottomed(2, 4)).toEqual(["land", "mv6"]);
    expect(bottomed(2, 5)).toEqual(["mv6", "mv2"]);
  });

  it("then bottoms lands when no nonland is left, in the order chosen", () => {
    expect(bottomed(3, 5)).toEqual(["mv6", "mv2", "land"]);
    expect(bottomed(7, 5)).toEqual(["mv6", "mv2", "land", "land", "land", "land", "land"]);
  });

  it("the kept hand holds exactly the cards not bottomed", () => {
    const { lib, hand } = buffers(deck);
    const r = openingHand(deck, keepNothing(2, 4), createRng(1), lib, hand);
    expect(r.handSize).toBe(5);
    expect(sorted([...hand.subarray(0, r.handSize), ...lib.subarray(r.libraryEnd)])).toEqual(
      sorted(deck.library),
    );
    const keptKinds = [...hand.subarray(0, 5)].map((i) =>
      isLandAt(deck, i) ? "land" : `mv${mvAt(deck, i)}`,
    );
    expect(sorted(keptKinds.map((k) => (k === "land" ? 0 : 1)))).toEqual([0, 0, 0, 0, 1]);
    expect(keptKinds).toContain("mv2");
  });
});

describe("openingHand: short libraries", () => {
  it("draws the whole library when it has fewer than seven cards, and never throws", () => {
    const deck = compileLibrary([basic("G"), basic("G"), simCard({ name: "Spell", mv: 1 })]);
    const { lib, hand } = buffers(deck);
    const r = openingHand(deck, DEFAULT_MULLIGAN, createRng(1), lib, hand);
    expect(r.handSize + (deck.library.length - r.libraryEnd)).toBe(3);
    expect(r.libraryTop).toBe(r.handSize);
    expect(r.libraryEnd).toBe(r.handSize);
  });

  it("an empty library gives an empty hand", () => {
    const deck = compileLibrary([]);
    const r = openingHand(deck, DEFAULT_MULLIGAN, createRng(1), new Uint16Array(0), new Uint16Array(7));
    expect(r).toEqual({ handSize: 0, mulligans: 0, libraryTop: 0, libraryEnd: 0 });
  });
});

describe("createGameRecord", () => {
  it("preallocates per-turn arrays for maxTurns and one commander turn per commander", () => {
    const rec = createGameRecord(10, 2);
    expect(rec.landsInPlay.length).toBe(10);
    expect(rec.manaAvailable.length).toBe(10);
    expect(rec.manaSpent.length).toBe(10);
    expect(rec.colours.length).toBe(10);
    expect(rec.commanderTurn.length).toBe(2);
    expect(rec.comboIndex).toBe(-1);
    expect(rec.killCause).toBe(0);
    expect(rec.decked).toBe(false);
    expect(structuredClone(rec)).toEqual(rec);
  });

  it("resetGameRecord clears a used record in place", () => {
    const rec = createGameRecord(5, 1);
    const fresh = createGameRecord(5, 1);
    const turns = rec.landsInPlay;
    rec.mulligans = 2;
    rec.handSize = 6;
    rec.openingLands = 3;
    rec.landsInPlay[2] = 3;
    rec.manaAvailable[1] = 4;
    rec.manaSpent[0] = 1;
    rec.colours[4] = 31;
    rec.firstMissedDrop = 4;
    rec.cardsSeen = 12;
    rec.landsSeen = 5;
    rec.commanderTurn[0] = 3;
    rec.comboTurn = 6;
    rec.comboIndex = 1;
    rec.killTurn = 7;
    rec.killCause = 3;
    rec.decked = true;
    resetGameRecord(rec);
    expect(rec).toEqual(fresh);
    expect(rec.landsInPlay).toBe(turns);
  });
});
