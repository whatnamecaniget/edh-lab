/**
 * T-183a: the parser's entering replacements and the conditions they check (CR 614.1c-d, 614.12), with real
 * cards from the data branch (the engine corpus fixture).
 */
import { describe, expect, it } from "vitest";
import * as fx from "../../../src/rules/effects/index.ts";
import { card } from "../../engine/corpus/helpers.ts";

function replacements(name: string, face = 0): fx.Replacement[] {
  const p = fx.parseCard(card(name));
  return (p.faces[face]?.abilities ?? []).flatMap((a) => (a.kind === "Replacement" ? [a.replacement] : []));
}

const world = (extra: Partial<fx.EffectWorld> = {}): fx.EffectWorld => ({
  players: [0, 1, 2].map((i) => ({
    id: `p${i}`,
    life: 40,
    counters: {},
    library: [],
    hand: [],
    graveyard: [],
    exile: [],
    manaPool: "",
  })),
  objects: {},
  battlefield: [],
  stack: [],
  activePlayer: "p0",
  nextId: 1,
  ...extra,
});
const ctx: fx.EffectContext = { controller: "p0", source: "1" };

describe("parser: entering replacements (T-183a)", () => {
  it("CR 614.1d: Hall of Storm Giants enters tapped if you control two or more other lands", () => {
    expect(replacements("Hall of Storm Giants")).toContainEqual({
      kind: "EntersTapped",
      when: {
        kind: "YouControl",
        filter: { zone: "battlefield", text: "other lands", types: ["Land"], other: true },
        count: { op: ">=", value: 2 },
      },
    });
  });

  it("CR 614.1d, 103.1: Rising Chicane enters tapped if you were the starting player", () => {
    expect(replacements("Rising Chicane")).toContainEqual({
      kind: "EntersTapped",
      when: { kind: "StartingPlayer" },
    });
  });

  it("CR 614.1d: Captivating Crossroads: the starting player's first three turns", () => {
    expect(replacements("Captivating Crossroads")).toContainEqual({
      kind: "EntersTapped",
      when: { kind: "All", all: [{ kind: "StartingPlayer" }, { kind: "YourTurnNumberAtMost", value: 3 }] },
    });
  });

  it("CR 614.1d: Starting Town enters tapped unless it's your first, second, or third turn of the game", () => {
    expect(replacements("Starting Town")).toContainEqual({
      kind: "EntersTapped",
      unless: { kind: "YourTurnNumberAtMost", value: 3 },
    });
  });

  it("CR 614.1d: Abandoned Campground enters tapped unless a player has 13 or less life", () => {
    expect(replacements("Abandoned Campground")).toContainEqual({
      kind: "EntersTapped",
      unless: { kind: "AnyPlayerLifeAtMost", value: 13 },
    });
  });

  it("CR 614.1c: Vivid Marsh enters tapped with two charge counters (two replacements)", () => {
    expect(replacements("Vivid Marsh")).toEqual([
      { kind: "EntersTapped" },
      { kind: "EntersWithCounters", counter: "charge", amount: 2 },
    ]);
  });

  it("CR 614.1c, 614.12: Temple of the Dragon Queen: reveal a Dragon card, or control a Dragon", () => {
    expect(replacements("Temple of the Dragon Queen")).toContainEqual({
      kind: "EntersTappedUnlessReveal",
      reveal: { zone: "hand", text: "Dragon card", subtypes: ["Dragon"] },
      orControl: { zone: "battlefield", text: "Dragon", subtypes: ["Dragon"] },
    });
  });

  it("CR 614.12, 701.4a: Theorist's Sanctum: behold a Jace (reveal one or choose one you control)", () => {
    const r = replacements("Theorist's Sanctum").find((x) => x.kind === "EntersTappedUnlessReveal");
    expect(r).toMatchObject({
      reveal: { zone: "hand", subtypes: ["Jace"] },
      orControl: { subtypes: ["Jace"] },
    });
  });

  it("CR 614.12: Multiversal Passage chooses a basic land type, then may pay 2 life", () => {
    const r = replacements("Multiversal Passage");
    expect(r[0]).toEqual({ kind: "ChooseAsEnters", choice: "basicLandType" });
    expect(r[1]).toMatchObject({
      kind: "EntersTapped",
      unlessPay: { parts: [{ kind: "PayLife", amount: 2 }] },
    });
  });

  it("CR 614.1d: Thalia, Heretic Cathar: creatures and nonbasic lands your opponents control enter tapped", () => {
    const r = replacements("Thalia, Heretic Cathar").find((x) => x.kind === "OthersEnterTapped");
    expect(r).toMatchObject({
      filter: { types: ["Creature"], controller: "opponent" },
      or: [{ types: ["Land"], notSupertypes: ["Basic"], controller: "opponent" }],
    });
    expect(replacements("Frozen Aether").find((x) => x.kind === "OthersEnterTapped")).toMatchObject({
      or: [{ types: ["Creature"] }, { types: ["Land"] }],
    });
  });

  it("CR 614.1d, 603.2: Amulet of Vigor triggers when a permanent you control enters tapped", () => {
    const a = fx.parseCard(card("Amulet of Vigor")).faces[0]?.abilities[0];
    expect(a?.kind === "Triggered" && a.trigger).toMatchObject({ kind: "EntersBattlefield", tapped: true });
  });
});

describe("conditions of entering replacements (T-183a)", () => {
  it("CR 614.12, 800.4a: 'a player has 13 or less life' counts any player still in the game, you included", () => {
    const c: fx.Condition = { kind: "AnyPlayerLifeAtMost", value: 13 };
    expect(fx.conditionHolds(world(), c, ctx)).toBe(false);
    const w = world();
    const low = (i: number, lost = false) => ({
      ...w,
      players: w.players.map((p, j) => (j === i ? { ...p, life: 13, ...(lost ? { lost: true } : {}) } : p)),
    });
    expect(fx.conditionHolds(low(0), c, ctx)).toBe(true);
    expect(fx.conditionHolds(low(2), c, ctx)).toBe(true);
    expect(fx.conditionHolds(low(2, true), c, ctx)).toBe(false);
  });

  it("CR 103.1: 'you were the starting player' is unknown without the game's record", () => {
    const c: fx.Condition = { kind: "StartingPlayer" };
    expect(fx.conditionHolds(world(), c, ctx)).toBeNull();
    expect(fx.conditionHolds(world({ startingPlayer: "p0" }), c, ctx)).toBe(true);
    expect(fx.conditionHolds(world({ startingPlayer: "p1" }), c, ctx)).toBe(false);
  });

  it("CR 614.12: 'your first, second, or third turn of the game' is your turn and at most your third", () => {
    const c: fx.Condition = { kind: "YourTurnNumberAtMost", value: 3 };
    expect(fx.conditionHolds(world({ turnsTaken: { p0: 3 } }), c, ctx)).toBe(true);
    expect(fx.conditionHolds(world({ turnsTaken: { p0: 4 } }), c, ctx)).toBe(false);
    expect(fx.conditionHolds(world({ turnsTaken: { p0: 1 }, activePlayer: "p1" }), c, ctx)).toBe(false);
    expect(fx.conditionHolds(world(), c, ctx)).toBeNull();
  });
});
