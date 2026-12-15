import { describe, expect, it } from "vitest";
import {
  applySbaActions,
  checkStateBasedActions,
  leaveGame,
  runStateBasedActions,
  type SbaView,
} from "../../../src/rules/sba/index.ts";
import { card, creature, permanent, player, pod, withPlayer } from "./helpers.ts";

const bestowed = (extra: Parameters<typeof permanent>[1] = {}) =>
  permanent("nyx", {
    name: "Boon Satyr",
    types: ["Enchantment"],
    subtypes: ["Aura", "Satyr"],
    enchant: [{ target: "permanent", alternatives: [{ is: ["Creature"] }] }],
    bestowed: true,
    ...extra,
  });

describe("bestow (CR 702.103f)", () => {
  it("CR 702.103f: a bestowed Aura whose creature left becomes unattached instead of going to the graveyard", () => {
    const view = pod([bestowed({ attachedTo: { kind: "permanent", id: "gone" } })]);
    const actions = checkStateBasedActions(view);
    expect(actions).toMatchObject([{ kind: "unattach", rule: "702.103f", permanent: "nyx" }]);
    const { view: next, events } = applySbaActions(view, actions);
    const nyx = next.permanents.find((p) => p.id === "nyx");
    expect(nyx).toMatchObject({ attachedTo: null, types: ["Enchantment", "Creature"], subtypes: ["Satyr"] });
    expect(nyx).not.toHaveProperty("bestowed");
    expect(nyx).not.toHaveProperty("enchant");
    expect(next.cards).toEqual([]);
    expect(events).toContainEqual({ type: "unattached", permanent: "nyx", rule: "702.103f" });
  });

  it("CR 702.103f: a bestowed Aura on an illegal object (its host stopped being a creature) becomes unattached", () => {
    const land = permanent("land", { types: ["Land"] });
    const view = pod([land, bestowed({ attachedTo: { kind: "permanent", id: "land" } })]);
    expect(checkStateBasedActions(view)).toMatchObject([{ kind: "unattach", rule: "702.103f" }]);
  });

  it("CR 702.103f: a bestowed Aura on a legal creature stays attached", () => {
    const view = pod([creature("bear", 2), bestowed({ attachedTo: { kind: "permanent", id: "bear" } })]);
    expect(checkStateBasedActions(view)).toEqual([]);
  });

  it("CR 702.103f / 704.3: after the host dies the bestow creature stays on the battlefield to a fixpoint", () => {
    const view = pod([
      creature("bear", 2, { damage: 2 }),
      bestowed({ attachedTo: { kind: "permanent", id: "bear" } }),
    ]);
    const run = runStateBasedActions(view);
    expect(run.view.permanents.map((p) => p.id)).toEqual(["nyx"]);
  });
});

describe("unknown values are left to the players", () => {
  it("CR 704.5i / 306.5b: a planeswalker with no loyalty entry has unknown loyalty and stays", () => {
    expect(checkStateBasedActions(pod([permanent("pw", { types: ["Planeswalker"] })]))).toEqual([]);
    expect(checkStateBasedActions(pod([permanent("pw", { types: ["Planeswalker"], counters: {} })]))).toEqual(
      [],
    );
  });

  it("CR 704.5v / 310.4c: a battle with no defense entry has unknown defense and stays", () => {
    const siege = permanent("s", { types: ["Battle"], subtypes: ["Siege"], protector: "B" });
    expect(checkStateBasedActions(pod([siege]))).toEqual([]);
  });

  it("CR 704.5m: an Aura whose attachment the engine doesn't track (attachedTo undefined) is not checked", () => {
    const aura = permanent("a", { types: ["Enchantment"], subtypes: ["Aura"] });
    expect(checkStateBasedActions(pod([aura]))).toEqual([]);
    expect(checkStateBasedActions(pod([{ ...aura, attachedTo: null }]))).toMatchObject([{ rule: "704.5m" }]);
  });

  it("CR 704.5a: NaN life is treated as unknown, not as a loss", () => {
    expect(checkStateBasedActions(withPlayer(pod(), "B", { life: Number.NaN }))).toEqual([]);
  });

  it("CR 704.5a: -Infinity life loses; +Infinity doesn't", () => {
    expect(checkStateBasedActions(withPlayer(pod(), "B", { life: Number.NEGATIVE_INFINITY }))).toMatchObject([
      { kind: "lose", rule: "704.5a", player: "B" },
    ]);
    expect(checkStateBasedActions(withPlayer(pod(), "B", { life: Number.POSITIVE_INFINITY }))).toEqual([]);
  });
});

describe("leaving the game details", () => {
  it("CR 726.4 / 800.4j: with no active player the monarch passes to the next player after the turn's owner", () => {
    const base: SbaView = {
      ...withPlayer(pod(), "C", { left: true }),
      activePlayer: null,
      turnOwner: "C",
      monarch: "A",
      initiative: "A",
    };
    const { view } = leaveGame(base, ["A"]);
    expect(view.monarch).toBe("D");
    expect(view.initiative).toBe("D");
  });

  it("CR 800.4a: the table gets a per-zone summary of the leaver's cards that left the game", () => {
    const view = pod(
      [],
      [
        card("h1", "hand", { owner: "B" }),
        card("h2", "hand", { owner: "B" }),
        card("l1", "library", { owner: "B" }),
        card("g1", "graveyard", { owner: "B" }),
        card("x1", "exile", { owner: "B" }),
        card("a1", "hand", { owner: "A" }),
      ],
      ["A", "B", "C"].map((p) => player(p)),
    );
    const { events } = leaveGame(view, ["B"]);
    const summary = events.filter((e) => e.type === "cards-left-game");
    expect(summary).toEqual([
      { type: "cards-left-game", player: "B", zone: "hand", count: 2, objects: ["h1", "h2"] },
      { type: "cards-left-game", player: "B", zone: "library", count: 1, objects: ["l1"] },
      { type: "cards-left-game", player: "B", zone: "graveyard", count: 1, objects: ["g1"] },
      { type: "cards-left-game", player: "B", zone: "exile", count: 1, objects: ["x1"] },
    ]);
  });
});
