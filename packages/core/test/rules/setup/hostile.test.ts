import { describe, expect, it } from "vitest";
import {
  applySetupAction,
  createSetup,
  type GameSetup,
  type SetupAction,
  setupBottomCount,
  setupMaxMulligans,
} from "../../../src/rules/setup/index.ts";
import { deckOf, def, pod } from "./helpers.ts";

function make(seed: number, names?: string[], startingSeat?: number): GameSetup {
  const res = createSetup(pod(names), startingSeat === undefined ? { seed } : { seed, startingSeat });
  if (!res.ok) throw new Error(JSON.stringify(res));
  return res.state;
}
const must = (state: GameSetup, action: SetupAction): GameSetup => {
  const r = applySetupAction(state, action);
  if (!r.ok) throw new Error(r.error);
  return r.state;
};
const hostile = (v: unknown): SetupAction => v as SetupAction;

describe("garbage actions from guests (never throw, never change state)", () => {
  const s = make(5, ["A", "B"], 0);
  const before = JSON.stringify(s);
  const garbage: unknown[] = [
    null,
    undefined,
    42,
    "keep",
    [],
    {},
    { type: "dance", seat: 0 },
    { type: "mulligan" },
    { type: "mulligan", seat: "0" },
    { type: "mulligan", seat: 0.5 },
    { type: "mulligan", seat: Number.NaN },
    { type: "mulligan", seat: -1 },
    { type: "mulligan", seat: 9 },
    { type: "keep", seat: 0, bottom: "abc" },
    { type: "keep", seat: 0, bottom: [1, 2] },
    { type: "keep", seat: 0, bottom: [null] },
    { type: "pregame", seat: 0 },
    { type: "pregame", seat: 0, play: "x" },
    { type: "pregame", seat: 0, play: [null] },
    { type: "pregame", seat: 0, play: [{ cardId: 7 }] },
    { type: "pregame", seat: 0, play: [{ cardId: "x", exile: "y" }] },
    { type: "concede", seat: {} },
    { type: { toString: 1 }, seat: 0 },
  ];

  it.each(garbage.map((g, i) => [i, g] as const))("payload %i is refused", (_i, g) => {
    let res: ReturnType<typeof applySetupAction> | undefined;
    expect(() => {
      res = applySetupAction(s, hostile(g));
    }).not.toThrow();
    expect(res?.ok).toBe(false);
    expect(JSON.stringify(s)).toBe(before);
  });

  it("CR 103.5: duplicate bottom ids and ids not in hand are refused", () => {
    let t = must(s, { type: "mulligan", seat: 0 });
    t = must(t, { type: "keep", seat: 1 });
    const hand = def(t.players[0]).hand;
    const id = def(hand[0]).id;
    expect(setupBottomCount(t, 0)).toBe(1);
    expect(applySetupAction(t, { type: "keep", seat: 0, bottom: [id, id] }).ok).toBe(false);
    expect(applySetupAction(t, { type: "keep", seat: 0, bottom: ["nope"] }).ok).toBe(false);
    expect(
      applySetupAction(t, { type: "keep", seat: 0, bottom: [def(def(t.players[1]).hand[0]).id] }).ok,
    ).toBe(false);
  });
});

describe("starting player leaves during the mulligans (CR 800.4a)", () => {
  it("CR 800.4a: the next active seat in turn order becomes the starting player", () => {
    let t = make(12, undefined, 1);
    expect(t.turnOrder).toEqual([1, 2, 3, 0]);
    t = must(t, { type: "concede", seat: 1 });
    expect(t.startingSeat).toBe(2);
    expect(t.turnOrder).toEqual([2, 3, 0]);
    expect(t.phase).toBe("mulligan");
    expect(t.mulligan.queue[0]).toBe(2);
  });

  it("CR 800.4a: a non-starting player leaving keeps the starting player", () => {
    const t = must(make(12, undefined, 1), { type: "leave", seat: 3 });
    expect(t.startingSeat).toBe(1);
    expect(t.turnOrder).toEqual([1, 2, 0]);
  });
});

describe("tiny library with skipDeckValidation", () => {
  it("CR 103.5: the bottom count never exceeds the hand, so a keep is always possible", () => {
    const tiny = pod(["A", "B"]).map((p) => ({
      ...p,
      deck: { ...deckOf(p.deck.commanders), cards: p.deck.cards.slice(0, 3) },
    }));
    const res = createSetup(tiny, { seed: 1, startingSeat: 0, skipDeckValidation: true });
    if (!res.ok) throw new Error("setup");
    let t = res.state;
    expect(def(t.players[0]).hand).toHaveLength(3);
    t = must(t, { type: "mulligan", seat: 0 });
    t = must(t, { type: "keep", seat: 1 });
    for (let i = 0; i < 6; i++) t = must(t, { type: "mulligan", seat: 0 });
    expect(setupBottomCount(t, 0)).toBe(3);
    const ids = def(t.players[0]).hand.map((c) => c.id);
    t = must(t, { type: "keep", seat: 0, bottom: ids });
    expect(t.phase).toBe("ready");
    expect(def(t.players[0]).hand).toHaveLength(0);
  });

  it("CR 103.5: the mulligan limit is seven paid mulligans (7 two-player, 8 multiplayer)", () => {
    expect(setupMaxMulligans(make(1, ["A", "B"]))).toBe(7);
    expect(setupMaxMulligans(make(1))).toBe(8);
  });
});
