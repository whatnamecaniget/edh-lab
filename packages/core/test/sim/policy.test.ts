import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import type { CommanderDeckInput } from "../../src/deck.ts";
import { syntheticBenchCombos, syntheticBenchDeck } from "../../src/sim/bench.ts";
import { compileDeck } from "../../src/sim/compile.ts";
import { createGameState, playGame } from "../../src/sim/engine.ts";
import { DEFAULT_MULLIGAN, openingHand } from "../../src/sim/mulligan.ts";
import {
  changedParams,
  DEFAULT_POLICY,
  describePolicy,
  normalisePolicy,
  POLICY_PARAMS,
  type Policy,
  parsePolicy,
  policyKey,
  policyMulligan,
  withPolicy,
} from "../../src/sim/policy.ts";
import { addGame, createAccumulator } from "../../src/sim/report.ts";
import { createRng, deriveSeed, type Rng } from "../../src/sim/rng.ts";
import { resolveOptions, runBatch } from "../../src/sim/run.ts";
import {
  createGameRecord,
  type GoldfishOptions,
  type MulliganRule,
  resetGameRecord,
} from "../../src/sim/types.ts";
import { landsAndFillers, simCard } from "./fixtures.ts";

// ----- the policy object ----------------------------------------------------------------------------------

describe("Policy", () => {
  it("has under 20 parameters, each default inside its range", () => {
    expect(POLICY_PARAMS.length).toBeLessThan(20);
    expect(new Set(POLICY_PARAMS.map((p) => p.key)).size).toBe(POLICY_PARAMS.length);
    expect(Object.keys(DEFAULT_POLICY).sort()).toEqual(POLICY_PARAMS.map((p) => p.key).sort());
    for (const { key, min, max } of POLICY_PARAMS) {
      expect(DEFAULT_POLICY[key]).toBeGreaterThanOrEqual(min);
      expect(DEFAULT_POLICY[key]).toBeLessThanOrEqual(max);
    }
  });

  it("CR 103.5: the default policy's mulligan rule is the default rule (the free first one is a rule)", () => {
    expect(policyMulligan(DEFAULT_POLICY, true)).toEqual({ ...DEFAULT_MULLIGAN, minPlays: 0 });
    expect(policyMulligan(DEFAULT_POLICY, false).freeFirst).toBe(false);
    const o = withPolicy(resolveOptions({ maxTurns: 7, opponents: 3 }), {
      ...DEFAULT_POLICY,
      mulliganMinLands: 3,
    });
    expect(o.mulligan.minLands).toBe(3);
    expect(o.maxTurns).toBe(7);
    expect(o.opponents).toBe(3);
  });

  it("parsePolicy: missing fields default; wrong, out-of-range and unknown fields are errors", () => {
    expect(parsePolicy({})).toEqual(DEFAULT_POLICY);
    expect(parsePolicy({ rampFirst: 2 })).toEqual({ ...DEFAULT_POLICY, rampFirst: 2 });
    expect(() => parsePolicy({ rampFirst: 3 })).toThrow(/rampFirst/);
    expect(() => parsePolicy({ rampFirst: 1.5 })).toThrow(/rampFirst/);
    expect(() => parsePolicy({ rampFirst: "1" })).toThrow(/rampFirst/);
    expect(() => parsePolicy({ holdMana: 1 })).toThrow(/unknown/);
    expect(() => parsePolicy({ mulliganMinLands: 4, mulliganMaxLands: 3 })).toThrow(/above/);
    expect(() => parsePolicy([])).toThrow();
    expect(parsePolicy(JSON.parse(JSON.stringify(DEFAULT_POLICY)))).toEqual(DEFAULT_POLICY);
  });

  it("normalisePolicy clamps into range and orders the land bounds", () => {
    const p = normalisePolicy({
      ...DEFAULT_POLICY,
      rampFirst: 9,
      cheapFirst: -2,
      mulliganMinLands: 4,
      mulliganMaxLands: 3,
    });
    expect(p.rampFirst).toBe(2);
    expect(p.cheapFirst).toBe(0);
    expect([p.mulliganMinLands, p.mulliganMaxLands]).toEqual([3, 4]);
  });

  it("policyKey and changedParams", () => {
    expect(changedParams(DEFAULT_POLICY)).toEqual([]);
    const p: Policy = { ...DEFAULT_POLICY, drawFirst: 1, discardLandsAbove: 3 };
    expect(changedParams(p)).toEqual(["drawFirst", "discardLandsAbove"]);
    expect(policyKey(p)).not.toBe(policyKey(DEFAULT_POLICY));
    expect(policyKey({ ...p })).toBe(policyKey(p));
  });

  it("describePolicy states the mulligan rule and the land order in plain words", () => {
    const lines = describePolicy(DEFAULT_POLICY);
    expect(lines[0]).toContain("2 to 5 lands");
    expect(lines.join(" ")).toContain("tapped land when this turn's mana is not needed");
    expect(describePolicy({ ...DEFAULT_POLICY, mulliganMinPlays: 2 })[0]).toContain(
      "at least 2 nonland cards",
    );
    expect(describePolicy({ ...DEFAULT_POLICY, holdOnceMana: 1 }).join(" ")).toContain(
      "While the commander is in the command zone (in a deck with combos: also until a combo is assembled)",
    );
  });
});

// ----- the default policy is today's engine -----------------------------------------------------------------

describe("default policy", () => {
  const deck = compileDeck(syntheticBenchDeck(), { combos: syntheticBenchCombos() });
  const cases: Partial<GoldfishOptions>[] = [
    { seed: 3 },
    { seed: 4, opponents: 3, maxTurns: 14 },
    { seed: 5, commanderRemovedOnTurns: [4, 6], firstDraw: false },
  ];

  it("runBatch with the default policy equals runBatch without one; a changed policy plays other games", () => {
    const opts = resolveOptions({ seed: 9, games: 1000 });
    const plain = runBatch(deck, opts, 0, 1000);
    expect(runBatch(deck, opts, 0, 1000, DEFAULT_POLICY)).toEqual(plain);
    const tuned = runBatch(deck, opts, 0, 1000, { ...DEFAULT_POLICY, mulliganMinLands: 4, rampFirst: 2 });
    expect(tuned).not.toEqual(plain);
  });

  it.each(cases)("plays exactly the games of the engine without a policy (%o)", (partial) => {
    const opts = resolveOptions(partial);
    const games = 1500;
    const plain = runBatch(deck, opts, 0, games);
    const o = withPolicy(opts, DEFAULT_POLICY);
    const state = createGameState(deck, o, DEFAULT_POLICY);
    const rec = createGameRecord(o.maxTurns, deck.commanders.length);
    const acc = createAccumulator(deck, o.maxTurns);
    const rng = createRng(deriveSeed(opts.seed, 0));
    for (let g = 0; g < games; g++) {
      resetGameRecord(rec);
      playGame(deck, o, rng, state, rec);
      addGame(acc, rec);
    }
    expect(acc).toEqual(plain);
  });

  it("perf: an explicit default policy keeps at least 95% of the engine's throughput", () => {
    const opts = resolveOptions({ seed: 11, maxTurns: 10 });
    const o = withPolicy(opts, DEFAULT_POLICY);
    const games = 100; // a few ms: short enough that most runs are not preempted on a loaded machine
    // One timing loop for both arms; only the policy argument differs. Two loops (this file's own against
    // runBatch's) are optimised separately by V8 and differed by up to 13% either way on CI with the same
    // engine code underneath.
    const run = (runOpts: GoldfishOptions, p?: Readonly<Policy>): number => {
      const state = createGameState(deck, runOpts, p);
      const rec = createGameRecord(runOpts.maxTurns, deck.commanders.length);
      const rng = createRng(deriveSeed(11, 1));
      const t0 = performance.now();
      for (let g = 0; g < games; g++) {
        resetGameRecord(rec);
        playGame(deck, runOpts, rng, state, rec);
      }
      return games / (performance.now() - t0);
    };
    const plainRun = (): number => run(opts);
    const withPolicyRun = (): number => run(o, { ...DEFAULT_POLICY });
    for (let i = 0; i < 25; i++) {
      plainRun();
      withPolicyRun(); // warm-up
    }
    // Each round times both arms back to back (alternating who goes first), so load hits both alike, and the
    // median of the per-round ratios ignores the rounds where only one arm was interrupted. Comparing the best
    // round of each arm instead still fell below 0.95 on a loaded machine.
    const ratios: number[] = [];
    for (let i = 0; i < 201; i++) {
      const first = i % 2 === 0 ? plainRun() : withPolicyRun();
      const second = i % 2 === 0 ? withPolicyRun() : plainRun();
      ratios.push(i % 2 === 0 ? second / first : first / second);
    }
    const ratio = ratios.sort((a, b) => a - b)[100] as number;
    console.log(`goldfish default policy: ${ratio.toFixed(3)} of the engine's throughput`);
    expect(ratio).toBeGreaterThanOrEqual(0.95);
  }, 60_000); // 450 timed runs can pass the default 5 s on a loaded machine
});

// ----- each decision ------------------------------------------------------------------------------------------

/** Shuffles leave arrays in order: the opening hand is the first seven cards, then cards are drawn in order. */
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
const tappedForest = simCard({
  oid: "tapped-forest",
  name: "Tapped Grove",
  type: "Land",
  ci: "G",
  text: "This land enters tapped.\n{T}: Add {G}.",
});
const tappedIsland = simCard({
  oid: "tapped-island",
  name: "Tapped Isle",
  type: "Land",
  ci: "U",
  text: "This land enters tapped.\n{T}: Add {U}.",
});
const waste = simCard({ oid: "waste", name: "Grey Land", type: "Land", text: "{T}: Add {C}." });
const fourLand = simCard({
  oid: "four-land",
  name: "Four Land",
  type: "Land",
  text: "{T}: Add {C}{C}{C}{C}.",
});
const slowRock = simCard({
  oid: "slow-rock",
  name: "Slow Rock",
  type: "Artifact",
  mc: "{3}",
  text: "{T}: Add {C}.",
});
const divination = simCard({
  oid: "divination",
  name: "Divination",
  type: "Sorcery",
  mc: "{2}",
  text: "Draw two cards.",
});
const freeDraw = simCard({
  oid: "free-draw",
  name: "Free Draw",
  type: "Sorcery",
  mc: "{0}",
  text: "Draw two cards.",
});
const ritual = simCard({
  oid: "ritual",
  name: "Dark Ritual",
  type: "Instant",
  ci: "B",
  mc: "{B}",
  text: "Add {B}{B}{B}.",
});
const spell = (name: string, mv: number): CompactCard =>
  simCard({ oid: name.toLowerCase().replace(/ /g, "-"), name, type: "Artifact", mv });
const filler = (i: number): CompactCard => simCard({ oid: `filler-${i}`, name: `Filler ${i}`, mv: 30 });
const commander = (mc: string, ci = "GU"): CompactCard =>
  simCard({ oid: "cmdr", name: "The Commander", type: "Legendary Creature — Human", ci, mc, pow: "3" });

function stacked(cards: CompactCard[], cmdr: CompactCard = commander("{30}")): CommanderDeckInput {
  const list = [...cards];
  for (let i = 0; list.length < 99; i++) list.push(filler(i));
  return { commanders: [cmdr], cards: list.map((card) => ({ card, qty: 1 })) };
}

/** One game with the library in deck order and no mulligans, playing `policy` (non-mulligan fields). */
function play(input: CommanderDeckInput, policy: Partial<Policy>, maxTurns = 1) {
  const deck = compileDeck(input);
  const o = resolveOptions({ mulligan: KEEP, maxTurns });
  const state = createGameState(deck, o, { ...DEFAULT_POLICY, ...policy });
  const rec = createGameRecord(o.maxTurns, deck.commanders.length);
  playGame(deck, o, inOrder, state, rec);
  const idx = (name: string): number => deck.profiles.findIndex((p) => p.name === name);
  return {
    state,
    rec,
    inHand: (name: string) => state.inHand[idx(name)],
    onField: (name: string) => state.onField[idx(name)],
  };
}

describe("policy decisions in the engine", () => {
  it("cheapFirst: two 2-drops instead of one 4-drop from four mana", () => {
    const deck = stacked([fourLand, spell("Four Drop", 4), spell("Two A", 2), spell("Two B", 2)]);
    const base = play(deck, {});
    expect([base.inHand("Four Drop"), base.inHand("Two A"), base.inHand("Two B")]).toEqual([0, 1, 1]);
    const cheap = play(deck, { cheapFirst: 1 });
    expect([cheap.inHand("Four Drop"), cheap.inHand("Two A"), cheap.inHand("Two B")]).toEqual([1, 0, 0]);
  });

  it("rampFirst 1: a rock before the spell the spending plan prefers", () => {
    const deck = stacked([fourLand, slowRock, spell("Four Drop", 4)]);
    const base = play(deck, {});
    expect([base.onField("Slow Rock"), base.inHand("Four Drop")]).toEqual([0, 0]);
    const ramp = play(deck, { rampFirst: 1 });
    expect([ramp.onField("Slow Rock"), ramp.inHand("Four Drop")]).toEqual([1, 1]);
  });

  it("rampFirst 2: ramp even before the commander (CR 903.8 cast from the command zone)", () => {
    const deck = stacked([fourLand, slowRock], commander("{4}"));
    expect(play(deck, {}, 2).rec.commanderTurn[0]).toBe(1);
    expect(play(deck, { rampFirst: 1 }, 2).rec.commanderTurn[0]).toBe(1);
    const early = play(deck, { rampFirst: 2 }, 2);
    expect(early.onField("Slow Rock")).toBe(1);
    expect(early.rec.commanderTurn[0]).toBe(2);
  });

  it("drawFirst: card draw before a bigger spell", () => {
    const deck = stacked([fourLand, divination, spell("Four Drop", 4)]);
    const base = play(deck, {});
    expect([base.inHand("Divination"), base.inHand("Four Drop")]).toEqual([1, 0]);
    const draw = play(deck, { drawFirst: 1 });
    expect([draw.inHand("Divination"), draw.inHand("Four Drop")]).toEqual([0, 1]);
  });

  it("landTapped: CR 614.1c tapped land when the mana is not needed, or always untapped / always tapped", () => {
    const idle = stacked([forest, tappedForest]);
    expect(play(idle, {}).rec.manaAvailable[0]).toBe(0);
    expect(play(idle, { landTapped: 1 }).rec.manaAvailable[0]).toBe(1);
    const busy = stacked([forest, tappedForest, spell("One Drop", 1)]);
    expect(play(busy, {}).rec.manaSpent[0]).toBe(1);
    expect(play(busy, { landTapped: 2 }).rec.manaSpent[0]).toBe(0);
  });

  it("landColoursFirst 0: an untapped land before a tapped one adding a missing colour", () => {
    const deck = stacked([waste, tappedIsland, spell("One Drop", 1)]);
    expect(play(deck, {}).rec.manaSpent[0]).toBe(0);
    expect(play(deck, { landColoursFirst: 0 }).rec.manaSpent[0]).toBe(1);
  });

  it("holdOnceMana: CR 106.4 ritual mana kept for the commander instead of a 3-drop", () => {
    const deck = stacked(
      [swamp, ritual, spell("Three Drop", 3), swamp, swamp, swamp, swamp],
      commander("{4}", "B"),
    );
    const base = play(deck, {}, 4);
    // Default: turn 1 Swamp, Dark Ritual and the 3-drop (4 mana spent); the commander waits for four lands.
    expect(base.rec.manaSpent[0]).toBe(4);
    expect(base.rec.commanderTurn[0]).toBe(4);
    // Held: nothing on turn 1; turn 2 two Swamps and the ritual cast the commander.
    const hold = play(deck, { holdOnceMana: 1 }, 4);
    expect(hold.rec.manaSpent[0]).toBe(0);
    expect(hold.rec.commanderTurn[0]).toBe(2);
  });

  it("holdOnceMana: CR 903.8 once the commander is cast (no combos), ritual mana is spent as usual", () => {
    // Turn 1: Swamp, the {1} commander. Turn 2: Swamp, Dark Ritual (BBB) and the 3-drop.
    const deck = stacked([swamp, ritual, spell("Three Drop", 3), swamp], commander("{1}", "B"));
    const hold = play(deck, { holdOnceMana: 1 }, 2);
    expect(hold.rec.commanderTurn[0]).toBe(1);
    expect(hold.inHand("Three Drop")).toBe(0);
    expect(hold.inHand("Dark Ritual")).toBe(0);
    expect(hold.rec.manaSpent[1]).toBe(4);
  });

  it("discardLandsAbove: CR 514.1 cleanup discards a land first while more than this many are in hand", () => {
    const deck = stacked([forest, forest, forest, freeDraw]);
    const base = play(deck, {});
    expect(base.state.handN).toBe(7);
    expect(base.inHand("Forest")).toBe(2);
    const lean = play(deck, { discardLandsAbove: 1 });
    expect(lean.state.handN).toBe(7);
    expect(lean.inHand("Forest")).toBe(1);
  });

  it("mulliganMinPlays: CR 103.5 a seven without cheap spells is sent back", () => {
    const rule = (minPlays: number): MulliganRule => ({
      minLands: 0,
      maxLands: 7,
      maxMulligans: 3,
      freeFirst: true,
      bottomLandsAbove: 3,
      minPlays,
    });
    const expensive = compileDeck(landsAndFillers({ lands: 40, fillerMv: 9, colours: "G" }));
    const cheap = compileDeck(landsAndFillers({ lands: 40, fillerMv: 1, colours: "G" }));
    const open = (deck: typeof cheap, r: MulliganRule) =>
      openingHand(deck, r, createRng(1), new Uint16Array(deck.library.length), new Uint16Array(7)).mulligans;
    expect(open(expensive, rule(0))).toBe(0);
    expect(open(expensive, rule(1))).toBe(3);
    expect(open(cheap, rule(1))).toBe(0);
  });
});
