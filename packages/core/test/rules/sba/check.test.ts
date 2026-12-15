import { describe, expect, it } from "vitest";
import { checkStateBasedActions, type SbaAction } from "../../../src/rules/sba/index.ts";
import { card, creature, permanent, player, pod, withPlayer } from "./helpers.ts";

const kinds = (actions: readonly SbaAction[]) => actions.map((a) => `${a.kind}:${a.rule}`);

describe("player state-based actions", () => {
  it("CR 704.3: a healthy game has no state-based actions", () => {
    expect(checkStateBasedActions(pod())).toEqual([]);
  });

  it("CR 704.5a: a player with 0 life loses", () => {
    const actions = checkStateBasedActions(withPlayer(pod(), "B", { life: 0 }));
    expect(actions).toMatchObject([{ kind: "lose", rule: "704.5a", player: "B", reason: "life" }]);
  });

  it("CR 704.5a / 104.3b: a player with negative life loses", () => {
    expect(kinds(checkStateBasedActions(withPlayer(pod(), "C", { life: -7 })))).toEqual(["lose:704.5a"]);
  });

  it("CR 704.5a: a player at 1 life does not lose", () => {
    expect(checkStateBasedActions(withPlayer(pod(), "C", { life: 1 }))).toEqual([]);
  });

  it("CR 704.5b: a player who drew from an empty library since the last check loses", () => {
    const actions = checkStateBasedActions(withPlayer(pod(), "D", { drewFromEmptyLibrary: true }));
    expect(actions).toMatchObject([{ kind: "lose", rule: "704.5b", player: "D", reason: "empty-library" }]);
  });

  it("CR 704.5c: ten poison counters lose the game", () => {
    expect(checkStateBasedActions(withPlayer(pod(), "B", { poison: 10 }))).toMatchObject([
      { kind: "lose", rule: "704.5c", player: "B", reason: "poison" },
    ]);
  });

  it("CR 704.5c: nine poison counters do not", () => {
    expect(checkStateBasedActions(withPlayer(pod(), "B", { poison: 9 }))).toEqual([]);
  });

  it("CR 704.6c / 903.10a: 21 combat damage from one commander loses the game", () => {
    const actions = checkStateBasedActions(withPlayer(pod(), "C", { commanderDamage: { "cmdr-A": 21 } }));
    expect(actions).toMatchObject([
      { kind: "lose", rule: "704.6c", player: "C", reason: "commander-damage", commander: "cmdr-A" },
    ]);
  });

  it("CR 702.124d / 903.10a: damage from two partner commanders is counted separately (20 + 20 is not lethal)", () => {
    const view = withPlayer(pod(), "C", { commanderDamage: { "partner-1": 20, "partner-2": 20 } });
    expect(checkStateBasedActions(view)).toEqual([]);
  });

  it("CR 903.10a: damage from commanders of different players is counted separately", () => {
    const view = withPlayer(pod(), "A", { commanderDamage: { "cmdr-B": 15, "cmdr-C": 15, "cmdr-D": 15 } });
    expect(checkStateBasedActions(view)).toEqual([]);
  });

  it("CR 704.3: a player meeting several loss conditions gets one action per condition, all simultaneous", () => {
    const view = withPlayer(pod(), "B", { life: 0, poison: 12 });
    expect(kinds(checkStateBasedActions(view))).toEqual(["lose:704.5a", "lose:704.5c"]);
  });

  it("CR 104.3a: a player who conceded leaves even with a can't-lose effect", () => {
    const view = withPlayer(pod(), "B", { conceded: true, cantLose: true });
    expect(checkStateBasedActions(view)).toMatchObject([{ kind: "lose", rule: "104.3a", player: "B" }]);
  });

  it("CR 704.5a: a player who can't lose the game (Platinum Angel) stays at 0 life", () => {
    expect(checkStateBasedActions(withPlayer(pod(), "B", { life: -3, cantLose: true }))).toEqual([]);
  });

  it("CR 800.4: a player who has left the game is not checked again", () => {
    expect(checkStateBasedActions(withPlayer(pod(), "B", { life: -3, left: true }))).toEqual([]);
  });

  it("CR 104.2a: nothing is checked once the game has a result", () => {
    const view = { ...withPlayer(pod(), "B", { life: 0 }), result: { kind: "win", winner: "A" } as const };
    expect(checkStateBasedActions(view)).toEqual([]);
  });

  it("CR 704.5t: a venture marker on the bottommost room completes the dungeon", () => {
    const view = withPlayer(pod(), "A", { dungeon: { name: "Tomb of Annihilation", onBottomRoom: true } });
    expect(checkStateBasedActions(view)).toMatchObject([
      { kind: "complete-dungeon", rule: "704.5t", player: "A" },
    ]);
  });

  it("CR 704.5t: not while the bottom room's ability is still on the stack", () => {
    const view = withPlayer(pod(), "A", { dungeon: { onBottomRoom: true, roomAbilityPending: true } });
    expect(checkStateBasedActions(view)).toEqual([]);
  });

  it("CR 704.5aa / 702.179a: controlling a permanent with start your engines! gives a player with no speed speed 1", () => {
    const view = pod([permanent("racer", { owner: "B", controller: "B", startYourEngines: true })]);
    expect(checkStateBasedActions(view)).toMatchObject([
      { kind: "set-speed", rule: "704.5aa", player: "B", speed: 1 },
    ]);
  });

  it("CR 704.5aa: a player who already has speed keeps it", () => {
    const view = withPlayer(pod([permanent("racer", { startYourEngines: true })]), "A", { speed: 3 });
    expect(checkStateBasedActions(view)).toEqual([]);
  });
});

describe("tokens and copies", () => {
  it("CR 704.5d: a token in the graveyard ceases to exist", () => {
    expect(checkStateBasedActions(pod([], [card("t1", "graveyard", { isToken: true })]))).toMatchObject([
      { kind: "cease-to-exist", rule: "704.5d", card: "t1" },
    ]);
  });

  it("CR 704.5d: a token in exile, hand or library ceases to exist too", () => {
    const cards = (["exile", "hand", "library", "command"] as const).map((z) =>
      card(`t-${z}`, z, { isToken: true }),
    );
    expect(kinds(checkStateBasedActions(pod([], cards)))).toEqual(Array(4).fill("cease-to-exist:704.5d"));
  });

  it("CR 704.5e: a copy of a spell on the stack stays", () => {
    expect(checkStateBasedActions(pod([], [card("c1", "stack", { isCopy: true })]))).toEqual([]);
  });

  it("CR 704.5e: a copy of a card outside the stack ceases to exist", () => {
    expect(checkStateBasedActions(pod([], [card("c1", "exile", { isCopy: true })]))).toMatchObject([
      { kind: "cease-to-exist", rule: "704.5e", card: "c1" },
    ]);
  });
});

describe("creatures", () => {
  it("CR 704.5f: a creature with 0 toughness is put into its owner's graveyard", () => {
    expect(checkStateBasedActions(pod([creature("c", 0)]))).toMatchObject([
      { kind: "put-into-graveyard", rule: "704.5f", permanent: "c" },
    ]);
  });

  it("CR 704.5f: indestructible doesn't save a creature with 0 toughness", () => {
    expect(kinds(checkStateBasedActions(pod([creature("c", -1, { indestructible: true })])))).toEqual([
      "put-into-graveyard:704.5f",
    ]);
  });

  it("CR 704.5f: a creature whose toughness is unknown (e.g. */* the engine can't compute) is left alone", () => {
    expect(checkStateBasedActions(pod([permanent("goyf", { types: ["Creature"], damage: 9 })]))).toEqual([]);
  });

  it("CR 704.5g: damage equal to toughness is lethal and destroys", () => {
    expect(checkStateBasedActions(pod([creature("c", 3, { damage: 3 })]))).toMatchObject([
      { kind: "destroy", rule: "704.5g", permanent: "c" },
    ]);
  });

  it("CR 704.5g: damage below toughness is not lethal", () => {
    expect(checkStateBasedActions(pod([creature("c", 3, { damage: 2 })]))).toEqual([]);
  });

  it("CR 702.12b: an indestructible creature ignores lethal damage", () => {
    expect(checkStateBasedActions(pod([creature("c", 3, { damage: 10, indestructible: true })]))).toEqual([]);
  });

  it("CR 704.5h / 702.2b: any damage from a deathtouch source destroys", () => {
    expect(
      checkStateBasedActions(pod([creature("c", 8, { damage: 1, deathtouchDamaged: true })])),
    ).toMatchObject([{ kind: "destroy", rule: "704.5h", permanent: "c" }]);
  });

  it("CR 704.5h: deathtouch damage to an indestructible creature does nothing", () => {
    const c = creature("c", 8, { damage: 1, deathtouchDamaged: true, indestructible: true });
    expect(checkStateBasedActions(pod([c]))).toEqual([]);
  });

  it("CR 702.26b: a phased-out creature is treated as though it does not exist", () => {
    expect(checkStateBasedActions(pod([creature("c", 0, { phasedOut: true })]))).toEqual([]);
  });

  it("CR 704.5q: +1/+1 and -1/-1 counters annihilate in pairs", () => {
    const c = creature("c", 3, { counters: { "+1/+1": 3, "-1/-1": 2 } });
    expect(checkStateBasedActions(pod([c]))).toMatchObject([
      { kind: "remove-counters", rule: "704.5q", permanent: "c", counters: { "+1/+1": 2, "-1/-1": 2 } },
    ]);
  });

  it("CR 704.5r: a permanent that can't have more than N counters of a kind loses the excess (Rasputin Dreamweaver)", () => {
    const c = creature("rasputin", 1, { counters: { dream: 9 }, counterLimits: { dream: 7 } });
    expect(checkStateBasedActions(pod([c]))).toMatchObject([
      { kind: "remove-counters", rule: "704.5r", counters: { dream: 2 } },
    ]);
  });
});

describe("planeswalkers, battles and Sagas", () => {
  const walker = (loyalty: number) =>
    permanent("pw", { types: ["Planeswalker"], counters: { loyalty }, name: "Teferi, Temporal Archmage" });

  it("CR 704.5i: a planeswalker with 0 loyalty is put into its owner's graveyard", () => {
    expect(checkStateBasedActions(pod([walker(0)]))).toMatchObject([
      { kind: "put-into-graveyard", rule: "704.5i", permanent: "pw" },
    ]);
  });

  it("CR 704.5i: a planeswalker with loyalty stays", () => {
    expect(checkStateBasedActions(pod([walker(1)]))).toEqual([]);
  });

  const siege = (extra: Parameters<typeof permanent>[1] = {}) =>
    permanent("siege", {
      types: ["Battle"],
      subtypes: ["Siege"],
      counters: { defense: 3 },
      protector: "B",
      ...extra,
    });

  it("CR 704.5v / 310.7: a Siege with 0 defense is put into its owner's graveyard", () => {
    expect(checkStateBasedActions(pod([siege({ counters: { defense: 0 } })]))).toMatchObject([
      { kind: "put-into-graveyard", rule: "704.5v" },
    ]);
  });

  it("CR 704.5v: not while its defeat trigger is waiting", () => {
    expect(checkStateBasedActions(pod([siege({ counters: { defense: 0 }, abilityPending: true })]))).toEqual(
      [],
    );
  });

  it("CR 704.5w / 310.8: a non-Siege battle with 0 defense goes to the graveyard even with a trigger waiting", () => {
    const b = permanent("b", {
      types: ["Battle"],
      counters: { defense: 0 },
      protector: "A",
      abilityPending: true,
    });
    expect(kinds(checkStateBasedActions(pod([b])))).toEqual(["put-into-graveyard:704.5w"]);
  });

  it("CR 704.5x / 310.12a: a Siege whose protector left the game gets a new one chosen among the controller's opponents", () => {
    const view = withPlayer(pod([siege()]), "B", { left: true });
    expect(checkStateBasedActions(view)).toMatchObject([
      { kind: "choose-protector", rule: "704.5x", player: "A", permanent: "siege", options: ["C", "D"] },
    ]);
  });

  it("CR 704.5x: a battle being attacked keeps its missing protector until combat is over", () => {
    const view = withPlayer(pod([siege({ beingAttacked: true })]), "B", { left: true });
    expect(checkStateBasedActions(view)).toEqual([]);
  });

  it("CR 704.5x: with only one possible protector it is set without a choice", () => {
    const view = withPlayer(withPlayer(pod([siege()]), "B", { left: true }), "C", { left: true });
    expect(checkStateBasedActions(view)).toMatchObject([
      { kind: "set-protector", rule: "704.5x", permanent: "siege", protector: "D" },
    ]);
  });

  it("CR 704.5x: a battle with no battle type must be protected by its controller", () => {
    const b = permanent("b", { types: ["Battle"], counters: { defense: 2 }, protector: null });
    expect(checkStateBasedActions(pod([b]))).toMatchObject([{ kind: "set-protector", protector: "A" }]);
  });

  it("CR 704.5x: if no player can be chosen the battle is put into its owner's graveyard", () => {
    const players = [player("A"), player("B", { left: true })];
    const view = pod([siege()], [], players);
    expect(checkStateBasedActions(view)).toMatchObject([{ kind: "put-into-graveyard", rule: "704.5x" }]);
  });

  it("CR 704.5y / 310.12a: a Siege its own controller protects (after a control change) needs a new protector", () => {
    const view = pod([siege({ controller: "B", defaultController: "A", protector: "B" })]);
    expect(checkStateBasedActions(view)).toMatchObject([
      { kind: "choose-protector", rule: "704.5y", player: "B", options: ["C", "D", "A"] },
    ]);
  });

  const saga = (lore: number, extra: Parameters<typeof permanent>[1] = {}) =>
    permanent("saga", {
      types: ["Enchantment"],
      subtypes: ["Saga"],
      finalChapter: 3,
      counters: { lore },
      ...extra,
    });

  it("CR 704.5s / 715.4: a Saga with lore counters at its final chapter is sacrificed", () => {
    expect(checkStateBasedActions(pod([saga(3)]))).toMatchObject([{ kind: "sacrifice", rule: "704.5s" }]);
  });

  it("CR 704.5s: not while its final chapter ability is on the stack", () => {
    expect(checkStateBasedActions(pod([saga(3, { abilityPending: true })]))).toEqual([]);
  });

  it("CR 704.5s: a Saga with no chapter abilities (Urza's Saga under Blood Moon) is not sacrificed", () => {
    expect(checkStateBasedActions(pod([saga(3, { finalChapter: 0 })]))).toEqual([]);
  });
});

describe("legend rule and world rule", () => {
  const legend = (id: string, extra: Parameters<typeof permanent>[1] = {}) =>
    creature(id, 4, { name: "Atraxa, Praetors' Voice", supertypes: ["Legendary"], ...extra });

  it("CR 704.5j: a player controlling two legends with the same name must choose one", () => {
    expect(checkStateBasedActions(pod([legend("a1"), legend("a2")]))).toMatchObject([
      {
        kind: "choose-legend",
        rule: "704.5j",
        player: "A",
        name: "Atraxa, Praetors' Voice",
        permanents: ["a1", "a2"],
      },
    ]);
  });

  it("CR 704.5j: the same legend controlled by two different players is fine (multiplayer)", () => {
    expect(
      checkStateBasedActions(pod([legend("a1"), legend("b1", { owner: "B", controller: "B" })])),
    ).toEqual([]);
  });

  it("CR 704.5j: non-legendary permanents with the same name are fine", () => {
    expect(
      checkStateBasedActions(pod([creature("x1", 1, { name: "Bear" }), creature("x2", 1, { name: "Bear" })])),
    ).toEqual([]);
  });

  it("CR 704.5j / 708.2: face-down permanents have no name", () => {
    expect(checkStateBasedActions(pod([legend("a1", { name: "" }), legend("a2", { name: "" })]))).toEqual([]);
  });

  it("CR 704.5j: Mirror Box style exemption turns the legend rule off for its controller", () => {
    const box = permanent("box", { legendRuleExemption: { scope: "controller" } });
    expect(checkStateBasedActions(pod([legend("a1"), legend("a2"), box]))).toEqual([]);
    const theirs = permanent("box", {
      owner: "B",
      controller: "B",
      legendRuleExemption: { scope: "controller" },
    });
    expect(kinds(checkStateBasedActions(pod([legend("a1"), legend("a2"), theirs])))).toEqual([
      "choose-legend:704.5j",
    ]);
  });

  it("CR 704.5j: Mirror Gallery turns the legend rule off for everyone", () => {
    const gallery = permanent("g", {
      owner: "C",
      controller: "C",
      legendRuleExemption: { scope: "everyone" },
    });
    expect(checkStateBasedActions(pod([legend("a1"), legend("a2"), gallery]))).toEqual([]);
  });

  it("CR 704.5j: a filtered exemption (The Master, Multiplied: creature tokens) only covers matching permanents", () => {
    const master = permanent("m", {
      legendRuleExemption: { scope: "controller", tokensOnly: true, filter: { is: ["Creature"] } },
    });
    expect(
      checkStateBasedActions(pod([legend("a1", { isToken: true }), legend("a2", { isToken: true }), master])),
    ).toEqual([]);
    // A nontoken legend and an exempt token copy: only one permanent is subject to the rule, so no choice.
    expect(checkStateBasedActions(pod([legend("a1"), legend("a2", { isToken: true }), master]))).toEqual([]);
    expect(kinds(checkStateBasedActions(pod([legend("a1"), legend("a2"), master])))).toEqual([
      "choose-legend:704.5j",
    ]);
  });

  it("CR 704.5k: of two world permanents only the newest stays", () => {
    const w1 = permanent("w1", { types: ["Enchantment"], supertypes: ["World"], timestamp: 5 });
    const w2 = permanent("w2", {
      types: ["Enchantment"],
      supertypes: ["World"],
      timestamp: 9,
      owner: "B",
      controller: "B",
    });
    expect(checkStateBasedActions(pod([w1, w2]))).toMatchObject([
      { kind: "put-into-graveyard", rule: "704.5k", permanent: "w1" },
    ]);
  });

  it("CR 704.5k: world permanents tied for newest all go", () => {
    const w1 = permanent("w1", { supertypes: ["World"], timestamp: 9 });
    const w2 = permanent("w2", { supertypes: ["World"], timestamp: 9 });
    expect(kinds(checkStateBasedActions(pod([w1, w2])))).toEqual([
      "put-into-graveyard:704.5k",
      "put-into-graveyard:704.5k",
    ]);
  });
});

describe("commander zone choice", () => {
  it("CR 704.6d / 903.9a: a commander put into a graveyard since the last check may go to the command zone", () => {
    const cmdr = card("cmdr", "graveyard", { owner: "B", isCommander: true, enteredSinceLastCheck: true });
    expect(checkStateBasedActions(pod([], [cmdr]))).toMatchObject([
      { kind: "command-zone-option", rule: "704.6d", player: "B", card: "cmdr", from: "graveyard" },
    ]);
  });

  it("CR 704.6d: also from exile", () => {
    const cmdr = card("cmdr", "exile", { isCommander: true, enteredSinceLastCheck: true });
    expect(checkStateBasedActions(pod([], [cmdr]))).toMatchObject([
      { kind: "command-zone-option", from: "exile" },
    ]);
  });

  it("CR 903.9a: a commander that has sat in the graveyard since an earlier check is not offered again", () => {
    expect(checkStateBasedActions(pod([], [card("cmdr", "graveyard", { isCommander: true })]))).toEqual([]);
  });

  it("CR 903.9b: a commander in hand or library is not a state-based choice (that is a replacement effect)", () => {
    const cards = [
      card("c1", "hand", { isCommander: true, enteredSinceLastCheck: true }),
      card("c2", "library", { isCommander: true, enteredSinceLastCheck: true }),
    ];
    expect(checkStateBasedActions(pod([], cards))).toEqual([]);
  });

  it("CR 702.139a: a companion is not a commander and never goes to the command zone", () => {
    const companion = card("lurrus", "graveyard", {
      enteredSinceLastCheck: true,
      name: "Lurrus of the Dream-Den",
    });
    expect(checkStateBasedActions(pod([], [companion]))).toEqual([]);
  });
});
