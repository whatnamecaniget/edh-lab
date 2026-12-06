/**
 * Goldfish engine follow-ups (T-089): tutor type masks, Treasure-making spells, the second pass over the
 * hand, and draw spells that would empty the library. Profiles come from `compileDeck` and are then patched
 * by hand with the new optional fields (`tutor.mask`, `cardTypes`, `mana.treasure`), which the profile and
 * model code does not fill yet.
 */
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import type { CommanderDeckInput } from "../../src/deck.ts";
import { compileDeck } from "../../src/sim/compile.ts";
import { createGameState, type GameState, playGame } from "../../src/sim/engine.ts";
import type { Rng } from "../../src/sim/rng.ts";
import { resolveOptions } from "../../src/sim/run.ts";
import {
  CARD_TYPE,
  type CardProfile,
  type CompiledDeck,
  createGameRecord,
  type GameRecord,
  type GoldfishOptions,
  MANA,
  type MulliganRule,
} from "../../src/sim/types.ts";
import { simCard } from "./fixtures.ts";

/** Shuffles leave arrays in order: the library is the deck in input order (see engine.test.ts). */
const inOrder: Rng = { next: () => 0.999999999, int: (n: number) => n - 1 };

const KEEP: MulliganRule = {
  minLands: 0,
  maxLands: 7,
  maxMulligans: 0,
  freeFirst: false,
  bottomLandsAbove: 3,
};

const forest = simCard({ oid: "forest", name: "Forest", type: "Basic Land — Forest", ci: "G" });
const swamp = simCard({ oid: "swamp", name: "Swamp", type: "Basic Land — Swamp", ci: "B" });
/** Five colourless mana from turn 1. */
const bigLand = simCard({
  oid: "big-land",
  name: "Five Land",
  type: "Land",
  text: "{T}: Add {C}{C}{C}{C}{C}.",
});
const demonicTutor = simCard({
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
/** A spell that makes two Treasures (CR 111.10a). */
const treasureMaker = simCard({
  oid: "treasure-maker",
  name: "Treasure Maker",
  type: "Sorcery",
  ci: "G",
  mc: "{G}",
  text: "Create two Treasure tokens.",
});

const artifact = (name: string, mv: number): CompactCard =>
  simCard({ oid: name.toLowerCase(), name, type: "Artifact", mv });
const creature = (name: string, mv: number, type = "Creature — Beast"): CompactCard =>
  simCard({ oid: name.toLowerCase(), name, type, mv, pow: "1" });
const filler = (i: number): CompactCard => simCard({ oid: `filler-${i}`, name: `Filler ${i}`, mv: 30 });
const commander = (ci: string): CompactCard =>
  simCard({
    oid: "cmdr",
    name: "The Commander",
    type: "Legendary Creature — Human",
    ci,
    mc: "{30}",
    pow: "3",
  });

/** A library of exactly `cards` in order, padded to `size` with uncastable fillers. */
function stacked(cards: CompactCard[], ci = "G", size = 99): CommanderDeckInput {
  const list = [...cards];
  for (let i = 0; list.length < size; i++) list.push(filler(i));
  return { commanders: [commander(ci)], cards: list.map((card) => ({ card, qty: 1 })) };
}

/** Seven cards for the hand: `first` then fillers. */
function handOf(...first: CompactCard[]): CompactCard[] {
  const out = [...first];
  for (let i = 0; out.length < 7; i++) out.push(filler(200 + i));
  return out;
}

interface Played {
  deck: CompiledDeck;
  state: GameState;
  rec: GameRecord;
  idx: (name: string) => number;
}

/** Compiles, lets `patch` edit the profiles by name, then plays one game in deck order with no mulligans. */
function play(
  input: CommanderDeckInput,
  opts: Partial<GoldfishOptions>,
  patch: (profile: (name: string) => CardProfile) => void = () => {},
): Played {
  const deck = compileDeck(input);
  const idx = (name: string): number => {
    const i = deck.profiles.findIndex((p) => p.name === name);
    if (i < 0) throw new Error(`not in deck: ${name}`);
    return i;
  };
  patch((name) => deck.profiles[idx(name)] as CardProfile);
  const o = resolveOptions({ mulligan: KEEP, ...opts });
  const state = createGameState(deck, o);
  const rec = createGameRecord(o.maxTurns, deck.commanders.length);
  playGame(deck, o, inOrder, state, rec);
  return { deck, state, rec, idx };
}

const turns = (a: Uint8Array): number[] => [...a];
const owned = (s: GameState, p: number): number => (s.inHand[p] ?? 0) + (s.onField[p] ?? 0);

// ----- (1) tutor type mask ----------------------------------------------------------------------------------

describe("tutor type mask", () => {
  // Hand: Five Land, Demonic Tutor, fillers. The library holds an artifact (MV 4), a creature (MV 3) and an
  // artifact creature (MV 2). Without a mask the tutor takes the highest MV castable next turn: the artifact.
  const library = [
    filler(100),
    artifact("Rock Four", 4),
    creature("Beast Three", 3),
    creature("Golem Two", 2, "Artifact Creature — Golem"),
  ];
  const input = (): CommanderDeckInput => stacked([...handOf(bigLand, demonicTutor), ...library]);
  const types = (profile: (name: string) => CardProfile): void => {
    profile("Rock Four").cardTypes = CARD_TYPE.artifact;
    profile("Beast Three").cardTypes = CARD_TYPE.creature;
    profile("Golem Two").cardTypes = CARD_TYPE.artifact | CARD_TYPE.creature;
  };

  it("without a mask a tutor finds any card, as before", () => {
    const { state, idx } = play(input(), { maxTurns: 1 }, types);
    expect(owned(state, idx("Rock Four"))).toBe(1);
  });

  it("CR 205.2a: a creature-only mask never fetches a noncreature card", () => {
    const { state, idx } = play(input(), { maxTurns: 1 }, (profile) => {
      types(profile);
      const tutor = profile("Demonic Tutor").tutor;
      if (tutor) tutor.mask = CARD_TYPE.creature;
    });
    expect(owned(state, idx("Rock Four"))).toBe(0);
    expect(owned(state, idx("Beast Three"))).toBe(1);

    // Only noncreature cards left to find: the tutor finds nothing.
    const none = play(
      stacked([...handOf(bigLand, demonicTutor), filler(100), artifact("Rock Four", 4)]),
      {
        maxTurns: 1,
      },
      (profile) => {
        profile("Rock Four").cardTypes = CARD_TYPE.artifact;
        const tutor = profile("Demonic Tutor").tutor;
        if (tutor) tutor.mask = CARD_TYPE.creature;
      },
    );
    expect(owned(none.state, none.idx("Rock Four"))).toBe(0);
    expect(none.state.onField[none.idx("Demonic Tutor")] ?? 0).toBe(0);
  });

  it("CR 205.2a: an artifact creature mask (all types) fetches neither the artifact-only nor the creature-only card", () => {
    const { state, idx } = play(input(), { maxTurns: 1 }, (profile) => {
      types(profile);
      const tutor = profile("Demonic Tutor").tutor;
      if (tutor) {
        tutor.mask = CARD_TYPE.artifact | CARD_TYPE.creature;
        tutor.maskAll = true;
      }
    });
    expect(owned(state, idx("Rock Four"))).toBe(0);
    expect(owned(state, idx("Beast Three"))).toBe(0);
    expect(owned(state, idx("Golem Two"))).toBe(1);
  });

  it("CR 205.2a: an artifact mask finds artifact creatures too, but no creature-only card", () => {
    // Rock Four is gone from this library: the best artifact is the artifact creature.
    const lib = [
      filler(100),
      creature("Beast Three", 3),
      creature("Golem Two", 2, "Artifact Creature — Golem"),
    ];
    const { state, idx } = play(
      stacked([...handOf(bigLand, demonicTutor), ...lib]),
      { maxTurns: 1 },
      (profile) => {
        profile("Beast Three").cardTypes = CARD_TYPE.creature;
        profile("Golem Two").cardTypes = CARD_TYPE.artifact | CARD_TYPE.creature;
        const tutor = profile("Demonic Tutor").tutor;
        if (tutor) tutor.mask = CARD_TYPE.artifact;
      },
    );
    expect(owned(state, idx("Beast Three"))).toBe(0);
    expect(owned(state, idx("Golem Two"))).toBe(1);
  });

  it("without card types on the target, the mask reads the profile kind", () => {
    // No cardTypes: Rock Four is a noncreature permanent, Beast Three a creature.
    const { state, idx } = play(input(), { maxTurns: 1 }, (profile) => {
      for (const name of ["Rock Four", "Beast Three"]) delete profile(name).cardTypes;
      const tutor = profile("Demonic Tutor").tutor;
      if (tutor) tutor.mask = CARD_TYPE.creature;
    });
    expect(owned(state, idx("Rock Four"))).toBe(0);
    expect(owned(state, idx("Beast Three"))).toBe(1);
  });
});

// ----- (2) Treasure-making spells --------------------------------------------------------------------------

describe("Treasure-making spells", () => {
  const four = artifact("Four", 4);
  // Hand: two Forests, Treasure Maker, Four, fillers.
  const input = (): CommanderDeckInput => stacked(handOf(forest, forest, treasureMaker, four));
  const asTreasure = (profile: (name: string) => CardProfile): void => {
    const mana = profile("Treasure Maker").mana;
    if (mana) mana.treasure = true;
  };

  it("CR 111.10a: a spell that makes Treasure leaves single-use mana for the next turn", () => {
    const one = play(input(), { maxTurns: 1 }, asTreasure);
    // Turn 1: Forest pays for the Treasure Maker; its two Treasures stay on the battlefield unused.
    expect(one.state.inHand[one.idx("Treasure Maker")]).toBe(0);
    expect(turns(one.rec.manaSpent)).toEqual([1]);
    expect(one.state.tokenN).toBe(1);
    expect(one.state.tokenLeft[0]).toBe(2);

    // Turn 2: two Forests and the two Treasures cast the four-drop.
    const two = play(input(), { maxTurns: 2 }, asTreasure);
    expect(two.state.onField[two.idx("Four")]).toBe(1);
    expect(turns(two.rec.manaSpent)).toEqual([1, 4]);
    expect(two.state.tokenLeft[0] ?? 0).toBe(0);
    // Unused single-use mana is not "mana available".
    expect(turns(two.rec.manaAvailable)).toEqual([1, 4]);
  });

  it("without the Treasure flag the same spell is still a one-phase ritual", () => {
    // The text profile now sets the flag (T-092); clear it to get the ritual reading.
    const { state, rec, idx } = play(input(), { maxTurns: 2 }, (profile) => {
      const mana = profile("Treasure Maker").mana;
      if (mana) delete mana.treasure;
    });
    // A ritual is cast only when it enables a spell: turn 2 gives 2 - 1 + 2 = 3 mana, not enough for Four.
    expect(state.onField[idx("Four")]).toBe(0);
    expect(state.inHand[idx("Treasure Maker")]).toBe(1);
    expect(turns(rec.manaSpent)).toEqual([0, 0]);
  });

  it("Treasure mana pays any identity colour and counts towards the turn's colours", () => {
    const greenThree = simCard({
      oid: "g3",
      name: "Green Three",
      type: "Artifact",
      ci: "G",
      mc: "{G}{G}{G}",
    });
    const { state, rec, idx } = play(
      stacked(handOf(forest, swamp, treasureMaker, greenThree), "BG"),
      {
        maxTurns: 2,
      },
      (profile) => {
        const mana = profile("Treasure Maker").mana;
        if (mana) {
          mana.treasure = true;
          mana.colours = MANA.B | MANA.G;
        }
      },
    );
    // Turn 2: Forest + two Treasures pay {G}{G}{G}.
    expect(state.onField[idx("Green Three")]).toBe(1);
    expect(rec.colours[0]).toBe(MANA.G | MANA.B);
  });
});

// ----- (3) second pass over the hand --------------------------------------------------------------------------

describe("second pass", () => {
  it("casts a ramp spell first when its mana then pays for a four-drop in the same turn", () => {
    // Five mana: the rock ({3}, taps for two) then the four-drop spends 7; the four-drop alone spends 4.
    const rock = simCard({
      oid: "rock3",
      name: "Big Rock",
      type: "Artifact",
      mc: "{3}",
      text: "{T}: Add {C}{C}.",
    });
    const { state, rec, idx } = play(stacked(handOf(bigLand, rock, artifact("Four", 4))), { maxTurns: 1 });
    expect(state.onField[idx("Big Rock")]).toBe(1);
    expect(state.onField[idx("Four")]).toBe(1);
    expect(turns(rec.manaSpent)).toEqual([7]);
  });

  it("keeps the plan when the ramp spell's mana does not let more be spent", () => {
    // Four mana: rock then nothing (2 left) spends 3; the four-drop spends 4.
    const rock = simCard({
      oid: "rock3",
      name: "Big Rock",
      type: "Artifact",
      mc: "{3}",
      text: "{T}: Add {C}.",
    });
    const fourLand = simCard({
      oid: "four-land",
      name: "Four Land",
      type: "Land",
      text: "{T}: Add {C}{C}{C}{C}.",
    });
    const { state, rec, idx } = play(stacked(handOf(fourLand, rock, artifact("Four", 4))), { maxTurns: 1 });
    expect(state.onField[idx("Four")]).toBe(1);
    expect(state.onField[idx("Big Rock")]).toBe(0);
    expect(turns(rec.manaSpent)).toEqual([4]);
  });

  it("a card skipped earlier in the main phase is reconsidered after a later cast", () => {
    // A land for {B}{B}. The X spell ({X}{X}{B}) has X = 0 at first: skipped. Dark Ritual enables the rock
    // ({3}, taps for three), which then leaves B + CCC: the X spell is reconsidered and cast with X = 1.
    const doubleSwamp = simCard({
      oid: "bb",
      name: "Double Swamp",
      type: "Land",
      ci: "B",
      text: "{T}: Add {B}{B}.",
    });
    const ritual = simCard({
      oid: "ritual",
      name: "Dark Ritual",
      type: "Instant",
      ci: "B",
      mc: "{B}",
      text: "Add {B}{B}{B}.",
    });
    const rock = simCard({
      oid: "rock",
      name: "Three Rock",
      type: "Artifact",
      mc: "{3}",
      text: "{T}: Add {C}{C}{C}.",
    });
    const xSpell = simCard({
      oid: "x",
      name: "X Drain",
      type: "Sorcery",
      ci: "B",
      mc: "{X}{X}{B}",
      text: "Drain X.",
    });
    const { state, rec, idx } = play(stacked(handOf(doubleSwamp, xSpell, ritual, rock), "B"), {
      maxTurns: 1,
    });
    expect(state.inHand[idx("Dark Ritual")]).toBe(0);
    expect(state.onField[idx("Three Rock")]).toBe(1);
    expect(state.inHand[idx("X Drain")]).toBe(0);
    // Ritual {B}, rock {3}, X spell {1}{1}{B}.
    expect(turns(rec.manaSpent)).toEqual([1 + 3 + 3]);
  });
});

// ----- (4) draw spells and an empty library ---------------------------------------------------------------------

describe("draw spells near the end of the library", () => {
  // Library sizes: after the hand of seven and the turn-1 draw, `size - 8` cards are left.
  const input = (size: number): CommanderDeckInput => stacked(handOf(bigLand, divination), "G", size);

  it("CR 704.5b: draw spell is not cast with a nearly empty library", () => {
    // Three cards left after the turn-1 draw: Divination (draw two) is cast only if the library has more
    // than 2 + 1 cards, so it waits; cast, it would leave one card and the turn-3 draw would lose the game.
    const { state, rec, idx } = play(input(11), { maxTurns: 3 });
    expect(state.inHand[idx("Divination")]).toBe(1);
    expect(rec.decked).toBe(false);
  });

  it("is cast when the library has more than the cards drawn plus one", () => {
    const { state, rec, idx } = play(input(12), { maxTurns: 1 });
    expect(state.inHand[idx("Divination")]).toBe(0);
    expect(rec.cardsSeen).toBe(7 + 1 + 2);
    expect(rec.decked).toBe(false);
  });

  it("CR 704.5b: the natural draw from an empty library still loses the game", () => {
    // Three cards after turn 1: draws on turns 2, 3, 4 empty it; the turn 5 draw fails.
    const { state, rec, idx } = play(input(11), { maxTurns: 6 });
    expect(state.inHand[idx("Divination")]).toBe(1);
    expect(rec.decked).toBe(true);
    expect(turns(rec.landsInPlay)).toEqual([1, 1, 1, 1, 1, 0]);
  });
});
