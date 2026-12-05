import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import type { CommanderDeckInput } from "../../src/deck.ts";
import type { ComboInput } from "../../src/rank/types.ts";
import { compileDeck, type SimData } from "../../src/sim/compile.ts";
import { createGameState, type GameState, playGame } from "../../src/sim/engine.ts";
import { addGame, createAccumulator, mergeAccumulators } from "../../src/sim/report.ts";
import type { Rng } from "../../src/sim/rng.ts";
import { deriveSeed } from "../../src/sim/rng.ts";
import { BATCH_SIZE, resolveOptions, runBatch, runGoldfish } from "../../src/sim/run.ts";
import {
  type CompiledDeck,
  createGameRecord,
  type GameRecord,
  type GoldfishOptions,
  MANA,
  type MulliganRule,
} from "../../src/sim/types.ts";
import { landsAndFillers, simCard } from "./fixtures.ts";

const { G, U, B } = MANA;

/**
 * An Rng whose shuffles leave arrays in order (Fisher–Yates picks j = i every step), so the library is the
 * deck in input order: the opening hand is the first seven cards, then cards are drawn in order.
 */
const inOrder: Rng = { next: () => 0.999999999, int: (n: number) => n - 1 };

/** Keep any seven (no mulligans), so the opening hand is exactly the first seven cards. */
const KEEP: MulliganRule = {
  minLands: 0,
  maxLands: 7,
  maxMulligans: 0,
  freeFirst: false,
  bottomLandsAbove: 3,
};

// ----- cards ----------------------------------------------------------------------------------------------

const forest = simCard({ oid: "forest", name: "Forest", type: "Basic Land — Forest", ci: "G" });
const island = simCard({ oid: "island", name: "Island", type: "Basic Land — Island", ci: "U" });
const swamp = simCard({ oid: "swamp", name: "Swamp", type: "Basic Land — Swamp", ci: "B" });
const tappedForest = simCard({
  oid: "tapped-forest",
  name: "Tapped Grove",
  type: "Land",
  ci: "G",
  text: "This land enters tapped.\n{T}: Add {G}.",
});
/** A land that taps for five colourless: lets a test start turn 1 with five mana. */
const bigLand = simCard({
  oid: "big-land",
  name: "Five Land",
  type: "Land",
  text: "{T}: Add {C}{C}{C}{C}{C}.",
});
const wilds = simCard({
  oid: "wilds",
  name: "Evolving Wilds",
  type: "Land",
  text: "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
});
const delta = simCard({
  oid: "delta",
  name: "Misty Rainforest",
  type: "Land",
  ci: "",
  text: "{T}, Pay 1 life, Sacrifice this land: Search your library for a Forest or Island card, put it onto the battlefield, then shuffle.",
});
const breedingPool = simCard({
  oid: "pool",
  name: "Breeding Pool",
  type: "Land — Forest Island",
  ci: "GU",
  text: "As this land enters, you may pay 2 life. If you don't, it enters tapped.",
});
const commandTower = simCard({
  oid: "tower",
  name: "Command Tower",
  type: "Land",
  text: "{T}: Add one mana of any color in your commander's color identity.",
});
const elves = simCard({
  oid: "elves",
  name: "Llanowar Elves",
  type: "Creature — Elf Druid",
  ci: "G",
  mc: "{G}",
  pow: "1",
  text: "{T}: Add {G}.",
});
const hastyDork = simCard({
  oid: "hasty-dork",
  name: "Hasty Dork",
  type: "Creature — Goblin",
  ci: "G",
  mc: "{G}",
  pow: "1",
  kw: ["Haste"],
  text: "Haste\n{T}: Add {G}.",
});
const signet = simCard({
  oid: "rock",
  name: "Green Rock",
  type: "Artifact",
  ci: "G",
  mc: "{2}",
  text: "{T}: Add {G}.",
});
const bear = simCard({ oid: "bear", name: "Bear", type: "Creature — Bear", ci: "G", mc: "{1}{G}", pow: "2" });
const exploration = simCard({
  oid: "exploration",
  name: "Exploring",
  type: "Enchantment",
  ci: "G",
  mc: "{G}",
  text: "You may play an additional land on each of your turns.",
});
const ritual = simCard({
  oid: "ritual",
  name: "Dark Ritual",
  type: "Instant",
  ci: "B",
  mc: "{B}",
  text: "Add {B}{B}{B}.",
});
const rampantGrowth = simCard({
  oid: "rampant",
  name: "Rampant Growth",
  type: "Sorcery",
  ci: "G",
  mc: "{1}{G}",
  text: "Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.",
});
const cultivate = simCard({
  oid: "cultivate",
  name: "Cultivate",
  type: "Sorcery",
  ci: "G",
  mc: "{2}{G}",
  text: "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
});
const tutor = simCard({
  oid: "tutor",
  name: "Demonic Tutor",
  type: "Sorcery",
  mc: "{2}",
  text: "Search your library for a card, put that card into your hand, then shuffle.",
});
const divination = simCard({
  oid: "divination",
  name: "Divination",
  type: "Sorcery",
  mc: "{2}",
  text: "Draw two cards.",
});

/** A generic-cost spell (an artifact with no behaviour) of mana value `mv`. */
const spell = (name: string, mv: number): CompactCard =>
  simCard({ oid: name.toLowerCase(), name, type: "Artifact", mv });
/** Uncastable filler (mana value 30). */
const filler = (i: number): CompactCard => simCard({ oid: `filler-${i}`, name: `Filler ${i}`, mv: 30 });
/** A creature with power and optional haste. */
const creature = (name: string, mc: string, pow: number, haste = false): CompactCard =>
  simCard({
    oid: name.toLowerCase(),
    name,
    type: "Creature — Beast",
    ci: "G",
    mc,
    pow: String(pow),
    ...(haste ? { kw: ["Haste"], text: "Haste" } : {}),
  });

function commanderCard(
  mc: string,
  pow = 3,
  extra: { name?: string; oid?: string; haste?: boolean; ci?: string } = {},
): CompactCard {
  return simCard({
    oid: extra.oid ?? "cmdr",
    name: extra.name ?? "The Commander",
    type: "Legendary Creature — Human",
    ci: extra.ci ?? "GU",
    mc,
    pow: String(pow),
    ...(extra.haste ? { kw: ["Haste"], text: "Haste" } : {}),
  });
}

/**
 * A deck whose library is exactly `cards` in order, padded to `size` with uncastable fillers. Cards may
 * repeat (each occurrence is one copy).
 */
function stacked(
  cards: CompactCard[],
  commanders: CompactCard[] = [commanderCard("{30}")],
  size = 99,
): CommanderDeckInput {
  const list = [...cards];
  for (let i = 0; list.length < size; i++) list.push(filler(i));
  return { commanders, cards: list.map((card) => ({ card, qty: 1 })) };
}

interface Played {
  deck: CompiledDeck;
  state: GameState;
  rec: GameRecord;
  opts: GoldfishOptions;
  idx: (name: string) => number;
}

/** Plays one game with the library in deck order and no mulligans. */
function play(input: CommanderDeckInput, opts: Partial<GoldfishOptions> = {}, data?: SimData): Played {
  const deck = compileDeck(input, data);
  const o = resolveOptions({ mulligan: KEEP, ...opts });
  const state = createGameState(deck, o);
  const rec = createGameRecord(o.maxTurns, deck.commanders.length);
  playGame(deck, o, inOrder, state, rec);
  const idx = (name: string): number => {
    const i = deck.profiles.findIndex((p) => p.name === name);
    if (i < 0) throw new Error(`not in deck: ${name}`);
    return i;
  };
  return { deck, state, rec, opts: o, idx };
}

const forests = (n: number): CompactCard[] => Array.from({ length: n }, () => forest);
const turns = (a: Uint8Array): number[] => [...a];

// ----- turn structure ----------------------------------------------------------------------------------------

describe("turn structure", () => {
  it("CR 502.3: permanents untap at the start of each turn", () => {
    const { rec } = play(stacked(forests(12)), { maxTurns: 5 });
    expect(turns(rec.landsInPlay)).toEqual([1, 2, 3, 4, 5]);
    expect(turns(rec.manaAvailable)).toEqual([1, 2, 3, 4, 5]);
  });

  it("CR 103.8c: no player skips the first draw in multiplayer", () => {
    const { rec } = play(stacked([]), { maxTurns: 1, firstDraw: true });
    expect(rec.cardsSeen).toBe(8);
  });

  it("CR 103.8a: with firstDraw false the first draw step is skipped", () => {
    const { rec } = play(stacked([]), { maxTurns: 1, firstDraw: false });
    expect(rec.cardsSeen).toBe(7);
  });

  it("CR 504.1: one card drawn in the draw step", () => {
    const { rec } = play(stacked([]), { maxTurns: 4, firstDraw: true });
    expect(rec.cardsSeen).toBe(11);
  });

  it("cards seen stop counting after turn 8", () => {
    const { rec } = play(stacked([]), { maxTurns: 12, firstDraw: true });
    expect(rec.cardsSeen).toBe(15);
  });

  it("CR 305.2: one land per turn", () => {
    const { rec } = play(stacked(forests(20)), { maxTurns: 4 });
    expect(turns(rec.landsInPlay)).toEqual([1, 2, 3, 4]);
    expect(rec.firstMissedDrop).toBe(0);
  });

  it("CR 305.2: extraLandDrops raises the number of land drops", () => {
    const { rec } = play(stacked([exploration, ...forests(20)]), { maxTurns: 3 });
    // Turn 1: Forest, Exploring, then a second Forest.
    expect(turns(rec.landsInPlay)).toEqual([2, 4, 6]);
  });

  it("records the first turn without a land drop", () => {
    const { rec } = play(stacked([forest, forest]), { maxTurns: 4, firstDraw: false });
    expect(turns(rec.landsInPlay)).toEqual([1, 2, 2, 2]);
    expect(rec.firstMissedDrop).toBe(3);
  });

  it("CR 614.1d: a tapped land gives no mana the turn it enters", () => {
    const { rec } = play(stacked([tappedForest, tappedForest, ...forests(0)]), { maxTurns: 2 });
    expect(turns(rec.landsInPlay)).toEqual([1, 2]);
    expect(turns(rec.manaAvailable)).toEqual([0, 1]);
  });

  it("CR 302.6: a mana creature cannot tap for mana the turn it enters", () => {
    const { rec } = play(stacked([forest, elves, forest, forest]), { maxTurns: 2 });
    // Turn 1: Forest pays for the Elves; the Elves give nothing. Turn 2: two Forests and the Elves.
    expect(turns(rec.manaSpent)).toEqual([1, 0]);
    expect(turns(rec.manaAvailable)).toEqual([1, 3]);
  });

  it("CR 702.10c: unless it has haste", () => {
    const { rec } = play(stacked([forest, hastyDork, forest]), { maxTurns: 1 });
    expect(turns(rec.manaSpent)).toEqual([1]);
    expect(turns(rec.manaAvailable)).toEqual([2]);
  });

  it("CR 903.8: the commander costs {2} more for each previous cast from the command zone", () => {
    const { rec } = play(stacked(forests(20), [commanderCard("{2}")]), {
      maxTurns: 5,
      commanderRemovedOnTurns: [3],
    });
    // Cast on turn 2 for {2}; removed on turn 3, when it costs {4} (3 lands): recast on turn 4.
    expect(turns(rec.manaSpent)).toEqual([0, 2, 0, 4, 0]);
    expect(turns(rec.commanderTurn)).toEqual([2]);
  });

  it("CR 903.9a: a removed commander returns to the command zone", () => {
    const { state, rec } = play(stacked(forests(20), [commanderCard("{2}")]), {
      maxTurns: 3,
      commanderRemovedOnTurns: [3],
    });
    expect(state.commandZone[0]).toBe(1);
    expect(state.onField[0]).toBe(0);
    expect(state.casts[0]).toBe(1);
    expect(rec.commanderTurn[0]).toBe(2);
  });

  it("CR 903.8: each partner has its own commander tax", () => {
    const a = commanderCard("{1}", 1, { name: "Partner A", oid: "pa" });
    const b = commanderCard("{1}", 1, { name: "Partner B", oid: "pb" });
    const { rec } = play(stacked(forests(20), [a, b], 98), { maxTurns: 4, commanderRemovedOnTurns: [3] });
    // Turn 1 A for {1}, turn 2 B for {1}; both removed on turn 3, each now costs {3}: one per turn.
    expect(turns(rec.manaSpent)).toEqual([1, 1, 3, 3]);
    expect(turns(rec.commanderTurn)).toEqual([1, 2]);
  });

  it("CR 514.1: discard down to seven in cleanup", () => {
    const { state } = play(stacked([]), { maxTurns: 2 });
    expect(state.handN).toBe(7);
  });

  it("CR 704.5b: drawing from an empty library ends the game, recorded as decked", () => {
    const { rec } = play(stacked(forests(10), [commanderCard("{30}")], 10), { maxTurns: 6 });
    // Seven in hand, draws on turns 1-3 empty the library; the turn 4 draw fails and the game ends there
    // (turn 4 is recorded as it stood, later turns stay empty).
    expect(rec.decked).toBe(true);
    expect(turns(rec.landsInPlay)).toEqual([1, 2, 3, 3, 0, 0]);
    expect(rec.firstMissedDrop).toBe(4);
    expect(rec.killTurn).toBe(0);
  });

  it("CR 103.4c: the opponent starts at 40 life", () => {
    // A hasty 10-power creature attacks from turn 1: 10, 20, 30, 40.
    const { rec } = play(stacked([forest, creature("Raider", "{G}", 10, true), ...forests(10)]), {
      maxTurns: 6,
    });
    expect(rec.killTurn).toBe(4);
    expect(rec.killCause).toBe(1);
  });

  it("CR 704.5a: the kill turn is the turn the opponent reaches 0 life", () => {
    const { rec } = play(stacked([forest, creature("Giant", "{G}", 13, true), ...forests(10)]), {
      maxTurns: 6,
    });
    // 13, 26, 39, 52: the opponent reaches 0 on turn 4.
    expect(rec.killTurn).toBe(4);
  });

  it("CR 903.10a: 21 combat damage from one commander is a kill", () => {
    const { rec } = play(stacked(forests(12), [commanderCard("{1}", 7, { haste: true })]), { maxTurns: 6 });
    // 7 commander damage on turns 1, 2, 3: 21 on turn 3 (only 21 of the 40 life).
    expect(rec.killTurn).toBe(3);
    expect(rec.killCause).toBe(2);
  });

  it("CR 508.1a: creatures attack only if they have haste or were controlled since the turn began", () => {
    const slow = play(stacked([forest, creature("Slow", "{G}", 20), ...forests(10)]), { maxTurns: 4 });
    const fast = play(stacked([forest, creature("Fast", "{G}", 20, true), ...forests(10)]), { maxTurns: 4 });
    expect(slow.rec.killTurn).toBe(3);
    expect(fast.rec.killTurn).toBe(2);
  });

  it("CR 508.1a: a mana creature that tapped for mana does not attack", () => {
    // Turn 1: Forest, Llanowar Elves. Turn 2: two Forests and the Elves.
    const tapped = play(stacked([forest, elves, forest, spell("Three", 3), ...forests(3)]), { maxTurns: 2 });
    // The three-drop needs the Elves' mana: the Elves tap and stay home.
    expect(tapped.state.onField[tapped.idx("Three")]).toBe(1);
    expect(tapped.state.damage).toBe(0);
    const unused = play(stacked([forest, elves, forest, spell("Two", 2), ...forests(3)]), { maxTurns: 2 });
    // The two-drop is paid with the Forests first: the Elves stay untapped and attack for 1.
    expect(unused.state.onField[unused.idx("Two")]).toBe(1);
    expect(unused.state.damage).toBe(1);
  });

  it("with three opponents a damage kill needs 120 damage", () => {
    const { rec } = play(stacked([forest, creature("Raider", "{G}", 10, true), ...forests(10)]), {
      maxTurns: 14,
      opponents: 3,
    });
    expect(rec.killTurn).toBe(12);
    expect(rec.killCause).toBe(1);
  });

  it("with three opponents commander damage kills one of them, the rest need 40 life each", () => {
    // 7 commander damage per turn from turn 1: 21 kills the first opponent on turn 3, the other 80 life take
    // 21 + 80 = 101 damage in all: turn 15 (105).
    const { rec } = play(stacked(forests(20), [commanderCard("{1}", 7, { haste: true })]), {
      maxTurns: 16,
      opponents: 3,
    });
    expect(rec.killTurn).toBe(15);
    expect(rec.killCause).toBe(2);
  });

  it("keeps playing after a kill, so per-turn statistics are not cut short", () => {
    const { rec } = play(stacked([forest, creature("Raider", "{G}", 40, true), ...forests(10)]), {
      maxTurns: 4,
    });
    expect(rec.killTurn).toBe(1);
    expect(turns(rec.landsInPlay)).toEqual([1, 2, 3, 4]);
  });
});

// ----- policy -------------------------------------------------------------------------------------------------

describe("policy", () => {
  it("plays a land that adds a missing identity colour first", () => {
    const { rec } = play(stacked([forest, forest, island, ...forests(4)]), { maxTurns: 2 });
    expect(rec.colours[0]).toBe(G);
    expect(rec.colours[1]).toBe(G | U);
  });

  it("plays a tapped land on a turn its mana is not needed", () => {
    const { rec } = play(stacked([forest, tappedForest, ...forests(5)]), { maxTurns: 2 });
    // Nothing to cast on turn 1: the tapped land goes first, the Forest on turn 2.
    expect(turns(rec.manaAvailable)).toEqual([0, 2]);
  });

  it("plays an untapped land when its mana is needed this turn", () => {
    const { rec } = play(stacked([tappedForest, forest, elves, ...forests(4)]), { maxTurns: 1 });
    expect(turns(rec.manaSpent)).toEqual([1]);
  });

  it("casts the commander as soon as castable", () => {
    const { rec, state, idx } = play(
      stacked([forest, forest, bear, forest, forest], [commanderCard("{1}{G}")]),
      {
        maxTurns: 2,
      },
    );
    expect(turns(rec.commanderTurn)).toEqual([2]);
    expect(state.onField[idx("Bear")]).toBe(0);
  });

  it("casts ramp before other spells of equal cost", () => {
    const { state, rec, idx } = play(stacked([forest, forest, bear, signet, ...forests(3)]), { maxTurns: 2 });
    expect(state.onField[idx("Green Rock")]).toBe(1);
    expect(state.onField[idx("Bear")]).toBe(0);
    expect(turns(rec.manaAvailable)).toEqual([1, 3]);
  });

  it("casts a mana source that pays for itself before planning the rest", () => {
    const solRing = simCard({
      oid: "sol",
      name: "Sol Ring",
      type: "Artifact",
      mc: "{1}",
      text: "{T}: Add {C}{C}.",
    });
    const { state, rec, idx } = play(stacked([bigLand, solRing, spell("Five", 5), spell("One", 1)]), {
      maxTurns: 1,
    });
    // Sol Ring first (5 - 1 + 2 = 6 mana), then the five and the one. Planning first would cast only the five.
    expect(state.onField[idx("Sol Ring")]).toBe(1);
    expect(state.onField[idx("Five")]).toBe(1);
    expect(state.onField[idx("One")]).toBe(1);
    expect(rec.manaSpent[0]).toBe(7);
  });

  it("then spends the most mana possible (highest MV first)", () => {
    const most = play(stacked([bigLand, spell("Four", 4), spell("Three", 3), spell("Two", 2)]), {
      maxTurns: 1,
    });
    expect(most.state.onField[most.idx("Three")]).toBe(1);
    expect(most.state.onField[most.idx("Two")]).toBe(1);
    expect(most.state.onField[most.idx("Four")]).toBe(0);
    expect(most.rec.manaSpent[0]).toBe(5);
    const highest = play(stacked([bigLand, spell("Five", 5), spell("Three", 3), spell("Two", 2)]), {
      maxTurns: 1,
    });
    expect(highest.state.onField[highest.idx("Five")]).toBe(1);
    expect(highest.state.onField[highest.idx("Three")]).toBe(0);
  });

  it("casts rituals only when they enable a spell this turn", () => {
    const black = [commanderCard("{30}", 3, { ci: "B" })];
    const enabled = play(stacked([swamp, ritual, spell("Three", 3), ...forests(4)], black), { maxTurns: 1 });
    expect(enabled.state.onField[enabled.idx("Three")]).toBe(1);
    expect(enabled.state.inHand[enabled.idx("Dark Ritual")]).toBe(0);
    expect(enabled.rec.manaSpent[0]).toBe(4);
    const idle = play(stacked([swamp, ritual, ...forests(5)], black), { maxTurns: 1 });
    expect(idle.state.inHand[idle.idx("Dark Ritual")]).toBe(1);
    const tooFar = play(stacked([swamp, ritual, spell("Five", 5), ...forests(4)], black), { maxTurns: 1 });
    expect(tooFar.state.inHand[tooFar.idx("Dark Ritual")]).toBe(1);
  });

  /** Seven cards for the hand: `first` then fillers. */
  const handOf = (...first: CompactCard[]): CompactCard[] => {
    const out = [...first];
    for (let i = 0; out.length < 7; i++) out.push(filler(200 + i));
    return out;
  };

  it("fetch lands search the library (thinning it) and keep the fetched land's tapped state", () => {
    // Hand: Evolving Wilds and fillers; the turn-1 draw is a filler; the Forest is deeper in the library.
    const { state, rec, idx } = play(stacked([...handOf(wilds), filler(100), forest]), { maxTurns: 1 });
    // Evolving Wilds fetches the Forest tapped; the library lost the Forest and the turn-1 draw.
    expect(state.onField[idx("Forest")]).toBe(1);
    expect(state.onField[idx("Evolving Wilds")]).toBe(0);
    expect(state.libSize - state.libTop).toBe(99 - 7 - 1 - 1);
    expect(turns(rec.landsInPlay)).toEqual([1]);
    expect(turns(rec.manaAvailable)).toEqual([0]);

    const fetchDual = play(stacked([...handOf(delta), filler(100), commandTower, forest, breedingPool]), {
      maxTurns: 1,
    });
    // The fetch finds the Forest-Island dual (both colours, untapped), never Command Tower (no land types).
    expect(fetchDual.state.onField[fetchDual.idx("Breeding Pool")]).toBe(1);
    expect(fetchDual.state.onField[fetchDual.idx("Command Tower")]).toBe(0);
    expect(turns(fetchDual.rec.manaAvailable)).toEqual([1]);
    expect(fetchDual.rec.colours[0]).toBe(G | U);
  });

  it("rampLands takes basics of the right types from the library", () => {
    const fillers = [filler(100), filler(101), filler(102)];
    const { state, rec, idx } = play(
      stacked([...handOf(forest, forest, forest, cultivate), ...fillers, swamp, island, forest]),
      { maxTurns: 3 },
    );
    // Turn 3: Cultivate puts the Island (missing colour) onto the battlefield tapped and a basic into hand.
    expect(state.onField[idx("Island")]).toBe(1);
    expect(state.onField[idx("Swamp")]).toBe(0);
    expect(state.inHand[idx("Forest")]).toBe(1);
    expect(rec.landsInPlay[2]).toBe(4);
    expect(rec.manaAvailable[2]).toBe(3);
    expect(rec.colours[2]).toBe(G | U);
    const growth = play(
      stacked([...handOf(forest, forest, rampantGrowth), filler(100), filler(101), forest]),
      {
        maxTurns: 2,
      },
    );
    expect(turns(growth.rec.landsInPlay)).toEqual([1, 3]);
    expect(turns(growth.rec.manaAvailable)).toEqual([1, 2]);
  });

  it("draw spells draw on resolution", () => {
    const { rec } = play(stacked([forest, forest, divination, ...forests(4)]), { maxTurns: 2 });
    expect(rec.cardsSeen).toBe(7 + 2 + 2);
  });

  it("tutors take a missing combo piece first", () => {
    const a = spell("Piece A", 1);
    const b = spell("Piece B", 2);
    const combos: ComboInput[] = [
      {
        id: "ab",
        cards: [
          { name: "Piece A", oracleId: "piece a" },
          { name: "Piece B", oracleId: "piece b" },
        ],
        produces: ["Win the game"],
        identity: "",
      },
    ];
    // Hand: big land, the tutor, piece A; piece B is the last card of the library.
    const input = stacked([bigLand, tutor, a], [commanderCard("{30}")], 98);
    input.cards.push({ card: b, qty: 1 });
    const { state, rec, idx } = play(input, { maxTurns: 1 }, { combos });
    const pieceB = idx("Piece B");
    expect((state.inHand[pieceB] ?? 0) + (state.onField[pieceB] ?? 0)).toBe(1);
    expect(rec.comboTurn).toBe(1);
    expect(rec.comboIndex).toBe(0);
    expect(rec.killTurn).toBe(1);
    expect(rec.killCause).toBe(3);
  });

  it("a combo counts as assembled when every piece is on the battlefield or in hand with enough unspent mana to cast the rest", () => {
    const combos = (b: string): ComboInput[] => [
      {
        id: "ab",
        cards: [
          { name: "Piece A", oracleId: "piece a" },
          { name: b, oracleId: b.toLowerCase() },
        ],
        produces: ["Win the game"],
        identity: "",
      },
    ];
    // Five mana: A {1} and B {2} in hand cost 3, so the combo is assembled on turn 1 even though the
    // spending policy prefers the five-drop.
    const yes = play(
      stacked([bigLand, spell("Piece A", 1), spell("Piece B", 2), spell("Five", 5)]),
      { maxTurns: 1 },
      {
        combos: combos("Piece B"),
      },
    );
    expect(yes.rec.comboTurn).toBe(1);
    // A {1} + B {6} = 7 > 5: never assembled.
    const no = play(
      stacked([bigLand, spell("Piece A", 1), spell("Piece Big", 6), spell("Five", 5)]),
      { maxTurns: 3 },
      {
        combos: combos("Piece Big"),
      },
    );
    expect(no.rec.comboTurn).toBe(0);
    expect(no.rec.killTurn).toBe(0);
  });

  it('a "one"-kill combo ends the game only with one opponent', () => {
    const combos: ComboInput[] = [
      {
        id: "ab",
        cards: [
          { name: "Piece A", oracleId: "piece a" },
          { name: "Piece B", oracleId: "piece b" },
        ],
        produces: ["Target opponent loses the game"],
        identity: "",
      },
    ];
    const cards = [bigLand, spell("Piece A", 1), spell("Piece B", 2)];
    const one = play(stacked(cards), { maxTurns: 2 }, { combos });
    expect(one.rec.killTurn).toBe(1);
    const three = play(stacked(cards), { maxTurns: 2, opponents: 3 }, { combos });
    expect(three.rec.comboTurn).toBe(1);
    expect(three.rec.killTurn).toBe(0);
  });

  it("CR 107.4f: Phyrexian symbols are paid with life first", () => {
    const mite = simCard({ oid: "mite", name: "Phyrexian Thing", type: "Artifact", mc: "{1}{G/P}" });
    const { state, rec, idx } = play(stacked([forest, mite, ...forests(5)]), { maxTurns: 1 });
    expect(state.onField[idx("Phyrexian Thing")]).toBe(1);
    expect(rec.manaSpent[0]).toBe(1);
  });

  it("CR 118.6: a nonland card with no mana cost is never cast", () => {
    const free = simCard({ oid: "free", name: "No Cost", type: "Artifact", mc: "" });
    free.mc = "";
    const { state, idx } = play(stacked([forest, free, ...forests(5)]), { maxTurns: 2 });
    expect(state.onField[idx("No Cost")]).toBe(0);
  });

  it("enters-tapped-unless lands follow the other-lands and opponents conditions", () => {
    const check = simCard({
      oid: "check",
      name: "Hinterland Harbor",
      type: "Land",
      ci: "GU",
      text: "This land enters tapped unless you control a Forest or an Island.\n{T}: Add {G} or {U}.",
    });
    const crowd = simCard({
      oid: "crowd",
      name: "Crowd Land",
      type: "Land",
      ci: "GU",
      text: "This land enters tapped unless you have two or more opponents.\n{T}: Add {G} or {U}.",
    });
    // Turn 1 the check land has no other land: tapped. Turn 2 with a Forest out it would be untapped.
    const first = play(stacked([check, ...forests(6)]), { maxTurns: 1 });
    expect(turns(first.rec.manaAvailable)).toEqual([0]);
    const one = play(stacked([crowd, ...forests(6)]), { maxTurns: 1, opponents: 1 });
    expect(turns(one.rec.manaAvailable)).toEqual([0]);
    const three = play(stacked([crowd, ...forests(6)]), { maxTurns: 1, opponents: 3 });
    expect(turns(three.rec.manaAvailable)).toEqual([1]);
  });

  it("per-turn draw engines draw in the upkeep", () => {
    const arena = simCard({
      oid: "arena",
      name: "Phyrexian Arena",
      type: "Enchantment",
      ci: "B",
      mc: "{B}",
      text: "At the beginning of your upkeep, you draw a card and you lose 1 life.",
    });
    const { rec } = play(stacked([swamp, arena, ...forests(5)], [commanderCard("{30}", 3, { ci: "B" })]), {
      maxTurns: 3,
    });
    // 7 + 3 draw steps + 2 upkeeps.
    expect(rec.cardsSeen).toBe(12);
  });

  it("a land-kind hand model (MDFC land back) is a land drop and never pays its front-face cost", () => {
    const mdfc = simCard({
      oid: "mdfc",
      name: "Spell // Springs",
      type: "Instant",
      ci: "B",
      mc: "{1}{U}{B}",
      text: "Return target spell to its owner's hand.",
    });
    const models = {
      mdfc: {
        kind: "land" as const,
        land: { colours: B, amount: 1, tapped: "always" as const },
        note: "Played as its land back face, tapped.",
      },
      // A note-only model: no behaviour, cast as a plain spell.
      "plain-model": { note: "not modelled: test" },
    };
    const plain = simCard({ oid: "plain-model", name: "Plain Model", type: "Artifact", mc: "{1}" });
    const { state, rec, idx } = play(
      stacked([...[mdfc, forest, plain], ...forests(4)], [commanderCard("{30}", 3, { ci: "B" })]),
      { maxTurns: 2 },
      { models },
    );
    // Turn 1: the MDFC adds the missing black (tapped), turn 2: Forest + MDFC pay for the plain model.
    expect(state.onField[idx("Spell // Springs")]).toBe(1);
    expect(turns(rec.landsInPlay)).toEqual([1, 2]);
    expect(turns(rec.manaAvailable)).toEqual([0, 2]);
    expect(state.onField[idx("Plain Model")]).toBe(1);
  });
});

// ----- determinism and batching ----------------------------------------------------------------------------------

describe("runGoldfish", () => {
  const deck = compileDeck(
    landsAndFillers({ lands: 37, fillerMv: 3, colours: "G", commanderCost: "{2}{G}{G}" }),
  );

  it("same seed gives an identical accumulator", () => {
    const opts = resolveOptions({ games: 3000, seed: 42 });
    expect(runGoldfish(deck, opts)).toEqual(runGoldfish(deck, opts));
    expect(runGoldfish(deck, resolveOptions({ games: 3000, seed: 43 }))).not.toEqual(runGoldfish(deck, opts));
  });

  it("batch i uses deriveSeed(seed, i): a batch equals the same games played on that seed", () => {
    const opts = resolveOptions({ games: 500, seed: 9 });
    const acc = runBatch(deck, opts, 3, 500);
    expect(acc.games).toBe(500);
    expect(deriveSeed(9, 3)).not.toBe(deriveSeed(9, 2));
    expect(runBatch(deck, opts, 3, 500)).toEqual(acc);
    expect(runBatch(deck, opts, 2, 500)).not.toEqual(acc);
  });

  it("10,000 games run as 2,000-game deriveSeed batches spread over 4 workers equal 1 x 10,000 games in one thread", () => {
    const opts = resolveOptions({ games: 10_000, seed: 7 });
    const single = runGoldfish(deck, opts);
    expect(single.games).toBe(10_000);
    // The same layout (BATCH_SIZE games per batch) spread over 4 workers, merged in completion order.
    const batches = Math.ceil(10_000 / BATCH_SIZE);
    const workers = [0, 1, 2, 3].map(() => createAccumulator(deck, opts.maxTurns));
    for (let i = batches - 1; i >= 0; i--) {
      const w = i % 4;
      const games = Math.min(BATCH_SIZE, 10_000 - i * BATCH_SIZE);
      workers[w] = mergeAccumulators(
        workers[w] ?? createAccumulator(deck, opts.maxTurns),
        runBatch(deck, opts, i, games),
      );
    }
    const merged = workers.reduceRight((a, b) => mergeAccumulators(a, b));
    expect(merged).toEqual(single);
  });

  it("an accumulator folds every game", () => {
    const opts = resolveOptions({ games: 10, seed: 1 });
    const state = createGameState(deck, opts);
    const rec = createGameRecord(opts.maxTurns, 1);
    const acc = createAccumulator(deck, opts.maxTurns);
    const rng = inOrder;
    playGame(deck, opts, rng, state, rec);
    addGame(acc, rec);
    expect(acc.games).toBe(1);
  });
});

describe("resolveOptions", () => {
  it("fills defaults and clamps maxTurns to 1..20 and games to at least 1", () => {
    const o = resolveOptions({});
    expect(o.maxTurns).toBe(10);
    expect(o.firstDraw).toBe(true);
    expect(o.opponents).toBe(1);
    expect(o.commanderRemovedOnTurns).toEqual([]);
    expect(o.mulligan).toEqual({
      minLands: 2,
      maxLands: 5,
      maxMulligans: 3,
      freeFirst: true,
      bottomLandsAbove: 3,
    });
    expect(resolveOptions({ maxTurns: 0 }).maxTurns).toBe(1);
    expect(resolveOptions({ maxTurns: 99 }).maxTurns).toBe(20);
    expect(resolveOptions({ games: 0 }).games).toBe(1);
    expect(resolveOptions({ games: -5 }).games).toBe(1);
  });
});
