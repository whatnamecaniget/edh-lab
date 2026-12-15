import { describe, expect, it } from "vitest";
import {
  applySbaActions,
  autoDecide,
  checkStateBasedActions,
  concede,
  leaveGame,
  runStateBasedActions,
  type SbaView,
} from "../../../src/rules/sba/index.ts";
import { card, creature, permanent, player, pod, withPlayer } from "./helpers.ts";

const step = (view: SbaView, decisions = {}) =>
  applySbaActions(view, checkStateBasedActions(view), decisions);
const perm = (view: SbaView, id: string) => view.permanents.find((p) => p.id === id);
const cardOf = (view: SbaView, id: string) => view.cards.find((c) => c.id === id);

describe("applySbaActions: moving permanents", () => {
  it("CR 704.5g: a destroyed creature goes to its owner's graveyard and the event says it died", () => {
    const view = pod([
      creature("bear", 2, { damage: 2, owner: "B", controller: "C", defaultController: "B" }),
    ]);
    const { view: next, events } = step(view);
    expect(perm(next, "bear")).toBeUndefined();
    expect(cardOf(next, "bear")).toMatchObject({
      zone: "graveyard",
      owner: "B",
      enteredSinceLastCheck: true,
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "zone-change",
        object: "bear",
        from: "battlefield",
        to: "graveyard",
        dies: true,
        controller: "C",
      }),
    );
  });

  it("CR 704.5d: a token that died is in the graveyard briefly, then ceases to exist on the next check", () => {
    const view = pod([creature("spirit", 1, { damage: 1, isToken: true })]);
    const first = step(view);
    expect(cardOf(first.view, "spirit")).toMatchObject({ zone: "graveyard", isToken: true });
    const second = step(first.view);
    expect(cardOf(second.view, "spirit")).toBeUndefined();
    expect(second.events).toContainEqual({ type: "ceased-to-exist", object: "spirit", rule: "704.5d" });
  });

  it("CR 701.19a: a regeneration shield replaces lethal-damage destruction: damage removed, tapped, out of combat", () => {
    const view = pod([creature("troll", 2, { damage: 5, regenerationShields: 1, inCombat: true })]);
    const { view: next, events } = step(view);
    expect(perm(next, "troll")).toMatchObject({
      damage: 0,
      tapped: true,
      inCombat: false,
      regenerationShields: 0,
    });
    expect(events).toContainEqual({ type: "destruction-replaced", permanent: "troll", by: "regeneration" });
  });

  it("CR 704.5f: regeneration can't replace 0 toughness", () => {
    const { view: next } = step(pod([creature("troll", 0, { regenerationShields: 2 })]));
    expect(perm(next, "troll")).toBeUndefined();
  });

  it("CR 701.19c: a creature that can't be regenerated is destroyed despite a shield", () => {
    const { view: next } = step(
      pod([creature("troll", 2, { damage: 2, regenerationShields: 1, cantBeRegenerated: true })]),
    );
    expect(perm(next, "troll")).toBeUndefined();
  });

  it("CR 704.7: lethal damage and deathtouch together are one destruction, replaced by a single shield", () => {
    const view = pod([creature("troll", 2, { damage: 3, deathtouchDamaged: true, regenerationShields: 2 })]);
    expect(checkStateBasedActions(view)).toHaveLength(2);
    const { view: next } = step(view);
    expect(perm(next, "troll")).toMatchObject({
      regenerationShields: 1,
      damage: 0,
      deathtouchDamaged: false,
    });
  });

  it("CR 702.89a: umbra armor destroys the Aura instead of the creature and removes its damage", () => {
    const bear = creature("bear", 2, { damage: 4 });
    const umbra = permanent("umbra", {
      types: ["Enchantment"],
      subtypes: ["Aura"],
      umbraArmor: true,
      attachedTo: { kind: "permanent", id: "bear" },
    });
    const { view: next, events } = step(pod([bear, umbra]));
    expect(perm(next, "bear")).toMatchObject({ damage: 0 });
    expect(perm(next, "umbra")).toBeUndefined();
    expect(cardOf(next, "umbra")).toMatchObject({ zone: "graveyard" });
    expect(events).toContainEqual({
      type: "destruction-replaced",
      permanent: "bear",
      by: "umbra-armor",
      aura: "umbra",
    });
  });

  it("CR 704.5i: a planeswalker with 0 loyalty is put into the graveyard (not destroyed: indestructible doesn't help)", () => {
    const pw = permanent("pw", { types: ["Planeswalker"], counters: { loyalty: 0 }, indestructible: true });
    expect(perm(step(pod([pw])).view, "pw")).toBeUndefined();
  });

  it("CR 704.5s: a finished Saga is sacrificed", () => {
    const saga = permanent("saga", {
      types: ["Enchantment"],
      subtypes: ["Saga"],
      finalChapter: 3,
      counters: { lore: 3 },
    });
    expect(cardOf(step(pod([saga])).view, "saga")).toMatchObject({ zone: "graveyard" });
  });

  it("CR 704.5q: counter annihilation leaves only the surplus", () => {
    const c = creature("c", 3, { counters: { "+1/+1": 3, "-1/-1": 2, charge: 1 } });
    expect(perm(step(pod([c])).view, "c")?.counters).toEqual({ "+1/+1": 1, charge: 1 });
  });

  it("CR 704.5n: unattached Equipment stays on the battlefield", () => {
    const sword = permanent("sword", {
      subtypes: ["Equipment"],
      attachedTo: { kind: "permanent", id: "gone" },
    });
    expect(perm(step(pod([sword])).view, "sword")).toMatchObject({ attachedTo: null });
  });

  it("CR 704.5t: completing a dungeon removes it", () => {
    const view = withPlayer(pod(), "A", { dungeon: { onBottomRoom: true } });
    const { view: next, events } = step(view);
    expect(next.players[0]?.dungeon).toBeNull();
    expect(events).toContainEqual({ type: "dungeon-completed", player: "A" });
  });

  it("CR 704.5aa: speed becomes 1", () => {
    const view = pod([permanent("racer", { startYourEngines: true })]);
    expect(step(view).view.players[0]?.speed).toBe(1);
  });
});

describe("applySbaActions: choices", () => {
  const legend = (id: string, ts: number) =>
    creature(id, 4, { name: "Krenko, Mob Boss", supertypes: ["Legendary"], timestamp: ts });

  it("CR 704.5j: without a decision nothing happens and the choice is returned as pending", () => {
    const view = pod([legend("k1", 1), legend("k2", 2)]);
    const result = step(view);
    expect(result.view).toBe(view);
    expect(result.events).toEqual([]);
    expect(result.pending).toMatchObject([{ kind: "choose-legend", player: "A" }]);
  });

  it("CR 704.5j: the controller keeps the chosen legend and the rest go to their owners' graveyards", () => {
    const view = pod([legend("k1", 1), legend("k2", 2)]);
    const [action] = checkStateBasedActions(view);
    const { view: next, events } = applySbaActions(view, checkStateBasedActions(view), {
      [action?.id ?? ""]: { kind: "keep", permanent: "k1" },
    });
    expect(next.permanents.map((p) => p.id)).toEqual(["k1"]);
    expect(events).toContainEqual({ type: "legend-kept", player: "A", name: "Krenko, Mob Boss", kept: "k1" });
  });

  it("CR 704.5j: a decision naming a permanent outside the group is rejected", () => {
    const view = pod([legend("k1", 1), legend("k2", 2)]);
    const [action] = checkStateBasedActions(view);
    const result = applySbaActions(view, checkStateBasedActions(view), {
      [action?.id ?? ""]: { kind: "keep", permanent: "nope" },
    });
    expect(result.pending).toHaveLength(1);
  });

  it("CR 704.5j: autoDecide keeps the newest legend", () => {
    const view = pod([legend("k1", 1), legend("k2", 2)]);
    const [action] = checkStateBasedActions(view);
    if (action?.kind !== "choose-legend") throw new Error("expected a legend choice");
    expect(autoDecide(action, view)).toEqual({ kind: "keep", permanent: "k2" });
  });

  it("CR 704.6d / 903.9a: the owner moves the commander to the command zone", () => {
    const view = pod([creature("cmdr", 3, { damage: 3, isCommander: true, owner: "B", controller: "B" })]);
    const run = runStateBasedActions(view);
    expect(cardOf(run.view, "cmdr")).toMatchObject({ zone: "command", owner: "B" });
    expect(run.events).toContainEqual(
      expect.objectContaining({ object: "cmdr", from: "graveyard", to: "command", rule: "704.6d" }),
    );
  });

  it("CR 903.9a: an owner who declines leaves it in the graveyard and is not asked again", () => {
    const view = pod([], [card("cmdr", "graveyard", { isCommander: true, enteredSinceLastCheck: true })]);
    const [action] = checkStateBasedActions(view);
    const { view: next } = applySbaActions(view, checkStateBasedActions(view), {
      [action?.id ?? ""]: { kind: "command-zone", move: false },
    });
    expect(cardOf(next, "cmdr")).toMatchObject({ zone: "graveyard", enteredSinceLastCheck: false });
    expect(checkStateBasedActions(next)).toEqual([]);
  });

  it("CR 704.5x: the battle's controller picks the new protector", () => {
    const siege = permanent("s", {
      types: ["Battle"],
      subtypes: ["Siege"],
      counters: { defense: 4 },
      protector: "B",
    });
    const view = withPlayer(pod([siege]), "B", { left: true });
    const [action] = checkStateBasedActions(view);
    const { view: next } = applySbaActions(view, checkStateBasedActions(view), {
      [action?.id ?? ""]: { kind: "protector", player: "D" },
    });
    expect(perm(next, "s")?.protector).toBe("D");
  });

  it("CR 704.5x: autoDecide picks the next opponent in turn order", () => {
    const siege = permanent("s", {
      types: ["Battle"],
      subtypes: ["Siege"],
      counters: { defense: 4 },
      protector: "B",
    });
    const view = withPlayer(pod([siege]), "B", { left: true });
    expect(perm(runStateBasedActions(view).view, "s")?.protector).toBe("C");
  });

  it("CR 800.4a: a choice belonging to a player who loses in the same check is not required", () => {
    const legends = [legend("k1", 1), legend("k2", 2)].map((p) => ({ ...p, owner: "B", controller: "B" }));
    const view = withPlayer(pod(legends), "B", { life: 0 });
    const result = step(view);
    expect(result.pending).toEqual([]);
    expect(result.view.permanents).toEqual([]);
  });
});

describe("flags that last until the next check", () => {
  it("CR 704.5b: the empty-library flag is cleared by the check, even when Platinum Angel stops the loss", () => {
    const view = withPlayer(pod(), "A", { drewFromEmptyLibrary: true, cantLose: true });
    expect(step(view).view.players[0]?.drewFromEmptyLibrary).toBe(false);
  });

  it("CR 704.5h: the deathtouch flag is cleared on survivors (an indestructible creature)", () => {
    const view = pod([creature("c", 4, { damage: 1, deathtouchDamaged: true, indestructible: true })]);
    expect(perm(step(view).view, "c")?.deathtouchDamaged).toBe(false);
  });
});

describe("leaving the game (CR 800.4a)", () => {
  function eliminationPod(): SbaView {
    return {
      ...pod(
        [
          creature("b-bear", 2, { owner: "B", controller: "B" }),
          creature("c-stolen", 3, { owner: "C", controller: "B", defaultController: "C" }),
          creature("d-reanimated", 5, { owner: "D", controller: "B", isCommander: true }),
          creature("a-bear", 2),
          permanent("a-aura", {
            types: ["Enchantment"],
            subtypes: ["Aura"],
            attachedTo: { kind: "permanent", id: "b-bear" },
          }),
          permanent("a-curse", {
            types: ["Enchantment"],
            subtypes: ["Aura", "Curse"],
            enchant: [{ target: "player" }],
            attachedTo: { kind: "player", id: "B" },
          }),
        ],
        [
          card("b-hand", "hand", { owner: "B" }),
          card("b-cmdr", "command", { owner: "B", isCommander: true }),
          card("b-ability", "stack", { owner: "B", controller: "B", isAbility: true }),
          card("c-spell", "stack", { owner: "C", controller: "B" }),
          card("a-spell", "stack", { owner: "A", controller: "A" }),
        ],
      ),
      monarch: "B",
      initiative: "B",
    };
  }

  it("CR 800.4a: everything the leaving player owns leaves; stolen permanents return; the rest is exiled", () => {
    const { view, events } = leaveGame(eliminationPod(), ["B"]);
    expect(view.players.find((p) => p.id === "B")?.left).toBe(true);
    expect(perm(view, "b-bear")).toBeUndefined();
    expect(cardOf(view, "b-hand")).toBeUndefined();
    expect(cardOf(view, "b-cmdr")).toBeUndefined();
    expect(perm(view, "c-stolen")?.controller).toBe("C");
    expect(perm(view, "c-stolen")).not.toHaveProperty("defaultController");
    expect(perm(view, "d-reanimated")).toBeUndefined();
    expect(cardOf(view, "d-reanimated")).toMatchObject({
      zone: "exile",
      owner: "D",
      enteredSinceLastCheck: true,
    });
    expect(cardOf(view, "b-ability")).toBeUndefined();
    expect(cardOf(view, "c-spell")).toMatchObject({ zone: "exile", owner: "C" });
    expect(cardOf(view, "a-spell")).toMatchObject({ zone: "stack" });
    expect(events).toContainEqual({ type: "control-reverted", permanent: "c-stolen", from: "B", to: "C" });
    expect(events).toContainEqual({ type: "player-left", player: "B" });
  });

  it("CR 726.4 / 727.4: the active player becomes the monarch and takes the initiative", () => {
    const { view, events } = leaveGame(eliminationPod(), ["B"]);
    expect(view.monarch).toBe("A");
    expect(view.initiative).toBe("A");
    expect(events).toContainEqual({ type: "monarch-changed", from: "B", to: "A" });
  });

  it("CR 726.4: if the active player is the one leaving, the next player in turn order becomes the monarch", () => {
    const base = { ...eliminationPod(), activePlayer: "B" };
    expect(leaveGame(base, ["B"]).view.monarch).toBe("C");
  });

  it("CR 800.4a then 704.5m / 704.6d: the next checks clear Auras left behind and offer D's commander back", () => {
    const { view } = leaveGame(eliminationPod(), ["B"]);
    const actions = checkStateBasedActions(view);
    expect(actions.map((a) => `${a.kind}:${a.rule}`).sort()).toEqual([
      "command-zone-option:704.6d",
      "put-into-graveyard:704.5m",
      "put-into-graveyard:704.5m",
    ]);
    const done = runStateBasedActions(view);
    expect(cardOf(done.view, "d-reanimated")).toMatchObject({ zone: "command" });
    expect(cardOf(done.view, "a-aura")).toMatchObject({ zone: "graveyard" });
    expect(cardOf(done.view, "a-curse")).toMatchObject({ zone: "graveyard" });
  });

  it("CR 104.3a: concede removes the player at once", () => {
    const { view, events } = concede(eliminationPod(), "B");
    expect(view.players.find((p) => p.id === "B")).toMatchObject({ left: true, conceded: true });
    expect(events).toContainEqual({
      type: "player-lost",
      player: "B",
      reasons: ["conceded"],
      rules: ["104.3a"],
    });
  });
});

describe("ending the game", () => {
  it("CR 800.4: a four-player game goes on after one player loses", () => {
    const run = runStateBasedActions(withPlayer(pod(), "B", { life: 0 }));
    expect(run.view.result).toBeUndefined();
    expect(run.view.players.filter((p) => !p.left).map((p) => p.id)).toEqual(["A", "C", "D"]);
  });

  it("CR 704.3: two players losing at once in a four-player game leave together; the game goes on", () => {
    let view = withPlayer(pod(), "B", { life: 0 });
    view = withPlayer(view, "D", { poison: 10 });
    const run = runStateBasedActions(view);
    expect(
      run.events.filter((e) => e.type === "player-lost").map((e) => ("player" in e ? e.player : "")),
    ).toEqual(["B", "D"]);
    expect(run.view.result).toBeUndefined();
  });

  it("CR 104.2a: the last player standing wins", () => {
    let view = withPlayer(pod(), "B", { left: true });
    view = withPlayer(view, "C", { left: true });
    view = withPlayer(view, "D", { commanderDamage: { "cmdr-A": 22 } });
    const run = runStateBasedActions(view);
    expect(run.view.result).toEqual({ kind: "win", winner: "A" });
    expect(run.events).toContainEqual({ type: "game-over", result: { kind: "win", winner: "A" } });
  });

  it("CR 104.4a: if all remaining players lose simultaneously the game is a draw", () => {
    let view = withPlayer(pod(), "C", { left: true });
    view = withPlayer(view, "D", { left: true });
    view = withPlayer(view, "A", { life: 0 });
    view = withPlayer(view, "B", { life: -2 });
    const run = runStateBasedActions(view);
    expect(run.view.result).toEqual({ kind: "draw" });
  });

  it("CR 104.4a: a whole four-player pod dying at once (e.g. to a shared damage sweep) is a draw", () => {
    const view = pod(
      [],
      [],
      ["A", "B", "C", "D"].map((p) => player(p, { life: 0 })),
    );
    expect(runStateBasedActions(view).view.result).toEqual({ kind: "draw" });
  });

  it("CR 104.2a: a can't-lose effect keeps a player in, so the game goes on", () => {
    const view = pod([], [], [player("A", { life: 0, cantLose: true }), player("B", { life: 0 })]);
    expect(runStateBasedActions(view).view.result).toEqual({ kind: "win", winner: "A" });
  });
});

describe("runStateBasedActions: repeating to a fixpoint (CR 704.3)", () => {
  it("CR 704.3 / 704.5j: Sakashima dying turns the legend rule back on for the copies", () => {
    const legendCopy = (id: string, ts: number) =>
      creature(id, 3, { name: "Sakashima of a Thousand Faces", supertypes: ["Legendary"], timestamp: ts });
    const view = pod([
      { ...legendCopy("saka", 1), damage: 3, legendRuleExemption: { scope: "controller" } },
      legendCopy("copy1", 2),
      legendCopy("copy2", 3),
    ]);
    const run = runStateBasedActions(view);
    expect(run.iterations).toBe(2);
    expect(run.view.permanents.map((p) => p.id)).toEqual(["copy2"]);
    expect(cardOf(run.view, "copy1")).toMatchObject({ zone: "graveyard" });
  });

  it("CR 704.3: a creature dying drops its Aura and unattaches its Equipment on the next check", () => {
    const view = pod([
      creature("bear", 2, { damage: 2 }),
      permanent("aura", {
        types: ["Enchantment"],
        subtypes: ["Aura"],
        attachedTo: { kind: "permanent", id: "bear" },
      }),
      permanent("sword", { subtypes: ["Equipment"], attachedTo: { kind: "permanent", id: "bear" } }),
    ]);
    const run = runStateBasedActions(view);
    expect(run.iterations).toBe(2);
    expect(perm(run.view, "sword")).toMatchObject({ attachedTo: null });
    expect(cardOf(run.view, "aura")).toMatchObject({ zone: "graveyard" });
  });

  it("CR 704.3: the recompute hook lets the engine update characteristics between checks (anthem lord dies)", () => {
    const view = pod([creature("lord", 2, { damage: 2 }), creature("elf", 2, { damage: 1 })]);
    const run = runStateBasedActions(view, {
      recompute: (v) => ({
        ...v,
        permanents: v.permanents.map((p) =>
          p.id === "elf" && !v.permanents.some((q) => q.id === "lord") ? { ...p, toughness: 1 } : p,
        ),
      }),
    });
    expect(run.view.permanents).toEqual([]);
  });

  it("CR 704.3: a decide hook that returns nothing stops the loop with the pending choice", () => {
    const legend = (id: string) => creature(id, 1, { name: "Krenko", supertypes: ["Legendary"] });
    const run = runStateBasedActions(pod([legend("k1"), legend("k2"), creature("dead", 1, { damage: 1 })]), {
      decide: () => undefined,
    });
    expect(run.pending).toHaveLength(1);
    expect(run.view.permanents).toHaveLength(3);
  });

  it("CR 704.3: the loop stops after maxIterations", () => {
    let n = 0;
    const run = runStateBasedActions(pod([creature("x", 1, { damage: 1 })]), {
      maxIterations: 3,
      recompute: (v) => ({ ...v, permanents: [creature(`x${n++}`, 1, { damage: 1 })] }),
    });
    expect(run.iterations).toBe(3);
    expect(run.exhausted).toBe(true);
  });

  it("CR 704.3: the view stays plain JSON after a full run", () => {
    const view = withPlayer(pod([creature("bear", 2, { damage: 2, isToken: true })]), "B", { life: 0 });
    const run = runStateBasedActions(view);
    expect(JSON.parse(JSON.stringify(run.view))).toEqual(run.view);
  });
});
