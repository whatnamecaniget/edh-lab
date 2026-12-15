import { describe, expect, it } from "vitest";
import { checkStateBasedActions, type EnchantSpec, type SbaAction } from "../../../src/rules/sba/index.ts";
import { creature, permanent, pod, withPlayer } from "./helpers.ts";

const kinds = (actions: readonly SbaAction[]) =>
  actions.map((a) => `${a.kind}:${a.rule}:${"permanent" in a ? a.permanent : ""}`);

const enchantCreature: EnchantSpec = { target: "permanent", alternatives: [{ is: ["Creature"] }] };
const aura = (id: string, extra: Parameters<typeof permanent>[1] = {}) =>
  permanent(id, { types: ["Enchantment"], subtypes: ["Aura"], enchant: [enchantCreature], ...extra });
const equipment = (id: string, extra: Parameters<typeof permanent>[1] = {}) =>
  permanent(id, { types: ["Artifact"], subtypes: ["Equipment"], ...extra });
const on = (id: string) => ({ kind: "permanent", id }) as const;
const onPlayer = (id: string) => ({ kind: "player", id }) as const;

describe("Auras (CR 704.5m, 303.4c)", () => {
  it("CR 704.5m: an Aura attached to a legal creature stays", () => {
    expect(
      checkStateBasedActions(pod([creature("bear", 2), aura("rancor", { attachedTo: on("bear") })])),
    ).toEqual([]);
  });

  it("CR 704.5m: an Aura attached to nothing goes to the graveyard", () => {
    expect(kinds(checkStateBasedActions(pod([aura("rancor", { attachedTo: null })])))).toEqual([
      "put-into-graveyard:704.5m:rancor",
    ]);
  });

  it("CR 704.5m / 303.4c: an Aura whose creature left the battlefield goes to the graveyard", () => {
    expect(kinds(checkStateBasedActions(pod([aura("rancor", { attachedTo: on("gone") })])))).toEqual([
      "put-into-graveyard:704.5m:rancor",
    ]);
  });

  it("CR 704.5m: an enchant-creature Aura on a creature that stopped being a creature goes", () => {
    const vehicle = permanent("vehicle", { types: ["Artifact"], subtypes: ["Vehicle"] });
    expect(kinds(checkStateBasedActions(pod([vehicle, aura("a", { attachedTo: on("vehicle") })])))).toEqual([
      "put-into-graveyard:704.5m:a",
    ]);
  });

  it("CR 702.5c: 'Enchant creature or Vehicle' accepts an uncrewed Vehicle", () => {
    const spec: EnchantSpec = {
      target: "permanent",
      alternatives: [{ is: ["Creature"] }, { is: ["Vehicle"] }],
    };
    const vehicle = permanent("vehicle", { types: ["Artifact"], subtypes: ["Vehicle"] });
    expect(
      checkStateBasedActions(pod([vehicle, aura("a", { enchant: [spec], attachedTo: on("vehicle") })])),
    ).toEqual([]);
  });

  it("CR 303.4c: 'Enchant creature you control' falls off when control of the creature changes", () => {
    const spec: EnchantSpec = {
      target: "permanent",
      alternatives: [{ is: ["Creature"] }],
      controller: "you",
    };
    const stolen = creature("bear", 2, { controller: "B", defaultController: "A" });
    expect(
      kinds(checkStateBasedActions(pod([stolen, aura("a", { enchant: [spec], attachedTo: on("bear") })]))),
    ).toEqual(["put-into-graveyard:704.5m:a"]);
  });

  it("CR 303.4c: 'Enchant creature an opponent controls' is legal on any opponent's creature in multiplayer", () => {
    const spec: EnchantSpec = {
      target: "permanent",
      alternatives: [{ is: ["Creature"] }],
      controller: "opponent",
    };
    const theirs = creature("bear", 2, { owner: "C", controller: "C" });
    expect(
      checkStateBasedActions(pod([theirs, aura("a", { enchant: [spec], attachedTo: on("bear") })])),
    ).toEqual([]);
  });

  it("CR 303.4c: a nonblack-creature Aura falls off a creature that turned black", () => {
    const spec: EnchantSpec = {
      target: "permanent",
      alternatives: [{ is: ["Creature"], colorsNoneOf: "B" }],
    };
    const bear = creature("bear", 2, { colors: "B" });
    expect(
      kinds(checkStateBasedActions(pod([bear, aura("a", { enchant: [spec], attachedTo: on("bear") })]))),
    ).toEqual(["put-into-graveyard:704.5m:a"]);
  });

  it("CR 303.4d: an Aura attached to itself goes to the graveyard", () => {
    const spec: EnchantSpec = { target: "permanent", alternatives: [{ is: [] }] };
    expect(kinds(checkStateBasedActions(pod([aura("a", { enchant: [spec], attachedTo: on("a") })])))).toEqual(
      ["put-into-graveyard:704.5m:a"],
    );
  });

  it("CR 303.4d / 704.5p: an Aura that became a creature is unattached first (and goes on the next check)", () => {
    const bear = creature("bear", 2);
    const animated = aura("a", { types: ["Enchantment", "Creature"], toughness: 4, attachedTo: on("bear") });
    expect(kinds(checkStateBasedActions(pod([bear, animated])))).toEqual(["unattach:704.5p:a"]);
  });

  it("CR 702.16c: an Aura with a quality the creature has protection from goes to the graveyard", () => {
    const bear = creature("bear", 2, { protectionFrom: ["R"] });
    const red = aura("a", { colors: "R", attachedTo: on("bear") });
    expect(kinds(checkStateBasedActions(pod([bear, red])))).toEqual(["put-into-graveyard:704.5m:a"]);
    const green = aura("a", { colors: "G", attachedTo: on("bear") });
    expect(checkStateBasedActions(pod([bear, green]))).toEqual([]);
  });

  it("CR 702.16j: protection from everything sheds every Aura", () => {
    const bear = creature("bear", 2, { protectionFrom: ["everything"] });
    expect(kinds(checkStateBasedActions(pod([bear, aura("a", { attachedTo: on("bear") })])))).toEqual([
      "put-into-graveyard:704.5m:a",
    ]);
  });

  it("CR 702.16a: protection from a player (True-Name Nemesis) sheds that player's Auras only", () => {
    const tnn = creature("tnn", 1, { protectionFrom: ["player:B"] });
    const fromB = aura("a", { owner: "B", controller: "B", attachedTo: on("tnn") });
    const fromC = aura("c", { owner: "C", controller: "C", attachedTo: on("tnn") });
    expect(kinds(checkStateBasedActions(pod([tnn, fromB, fromC])))).toEqual(["put-into-graveyard:704.5m:a"]);
  });

  it("CR 702.16a: protection from multicolored / a card type matches the Aura", () => {
    const bear = creature("bear", 2, { protectionFrom: ["multicolored", "Enchantment"] });
    expect(
      kinds(checkStateBasedActions(pod([bear, aura("a", { colors: "W", attachedTo: on("bear") })]))),
    ).toEqual(["put-into-graveyard:704.5m:a"]);
  });

  it("CR 702.26b: an Aura on a phased-out permanent is not checked", () => {
    const bear = creature("bear", 2, { phasedOut: true });
    expect(
      checkStateBasedActions(pod([bear, aura("a", { attachedTo: on("bear"), phasedOut: true })])),
    ).toEqual([]);
  });

  describe("Curses and other player Auras", () => {
    const curse = (extra: Parameters<typeof permanent>[1] = {}) =>
      aura("curse", { enchant: [{ target: "player" }], attachedTo: onPlayer("B"), ...extra });

    it("CR 702.5d: an enchant-player Aura on a player stays", () => {
      expect(checkStateBasedActions(pod([curse()]))).toEqual([]);
    });

    it("CR 303.4c: an Aura on a player who left the game goes to the graveyard", () => {
      expect(kinds(checkStateBasedActions(withPlayer(pod([curse()]), "B", { left: true })))).toEqual([
        "put-into-graveyard:704.5m:curse",
      ]);
    });

    it("CR 702.5d: an enchant-player Aura can't be attached to a permanent", () => {
      expect(
        kinds(checkStateBasedActions(pod([creature("bear", 2), curse({ attachedTo: on("bear") })]))),
      ).toEqual(["put-into-graveyard:704.5m:curse"]);
    });

    it("CR 303.4c: an enchant-creature Aura can't be attached to a player", () => {
      expect(kinds(checkStateBasedActions(pod([aura("a", { attachedTo: onPlayer("B") })])))).toEqual([
        "put-into-graveyard:704.5m:a",
      ]);
    });

    it("CR 303.4c: 'Enchant opponent' falls off when its controller becomes the enchanted player", () => {
      const spec: EnchantSpec = { target: "player", controller: "opponent" };
      const stolen = curse({ enchant: [spec], controller: "B", defaultController: "A" });
      expect(kinds(checkStateBasedActions(pod([stolen])))).toEqual(["put-into-graveyard:704.5m:curse"]);
    });

    it("CR 702.16c / 702.16j: a player with protection from everything (Teferi's Protection) sheds Curses", () => {
      expect(
        kinds(checkStateBasedActions(withPlayer(pod([curse()]), "B", { protectionFrom: ["everything"] }))),
      ).toEqual(["put-into-graveyard:704.5m:curse"]);
    });
  });

  it("CR 704.5z / 303.7a: only the newest Role a player controls on one permanent stays", () => {
    const bear = creature("bear", 2);
    const role = (id: string, ts: number, controller = "A") =>
      aura(id, {
        subtypes: ["Aura", "Role"],
        attachedTo: on("bear"),
        timestamp: ts,
        owner: controller,
        controller,
      });
    const view = pod([bear, role("r1", 3), role("r2", 7), role("r3", 5), role("theirs", 1, "B")]);
    expect(kinds(checkStateBasedActions(view)).sort()).toEqual([
      "put-into-graveyard:704.5z:r1",
      "put-into-graveyard:704.5z:r3",
    ]);
  });
});

describe("Equipment and Fortifications (CR 704.5n)", () => {
  it("CR 301.5c: Equipment on a creature stays", () => {
    expect(
      checkStateBasedActions(pod([creature("bear", 2), equipment("sword", { attachedTo: on("bear") })])),
    ).toEqual([]);
  });

  it("CR 704.5n: Equipment on a permanent that stopped being a creature becomes unattached", () => {
    const land = permanent("manland", { types: ["Land"] });
    expect(
      kinds(checkStateBasedActions(pod([land, equipment("sword", { attachedTo: on("manland") })]))),
    ).toEqual(["unattach:704.5n:sword"]);
  });

  it("CR 704.5n / 301.5c: Equipment pointing at a creature that left the battlefield becomes unattached", () => {
    expect(kinds(checkStateBasedActions(pod([equipment("sword", { attachedTo: on("gone") })])))).toEqual([
      "unattach:704.5n:sword",
    ]);
  });

  it("CR 704.5n: Equipment attached to a player becomes unattached", () => {
    expect(kinds(checkStateBasedActions(pod([equipment("sword", { attachedTo: onPlayer("B") })])))).toEqual([
      "unattach:704.5n:sword",
    ]);
  });

  it("CR 704.5n / 702.16d: Equipment with a quality the creature has protection from becomes unattached", () => {
    const bear = creature("bear", 2, { protectionFrom: ["Artifact"] });
    expect(
      kinds(checkStateBasedActions(pod([bear, equipment("sword", { attachedTo: on("bear") })]))),
    ).toEqual(["unattach:704.5n:sword"]);
  });

  it("CR 704.5p / 301.5c: an Equipment that is also a creature becomes unattached", () => {
    const animated = equipment("sword", {
      types: ["Artifact", "Creature"],
      toughness: 2,
      attachedTo: on("bear"),
    });
    expect(kinds(checkStateBasedActions(pod([creature("bear", 2), animated])))).toEqual([
      "unattach:704.5p:sword",
    ]);
  });

  it("CR 301.6: a Fortification must be attached to a land", () => {
    const fort = permanent("fort", { subtypes: ["Fortification"], attachedTo: on("bear") });
    expect(kinds(checkStateBasedActions(pod([creature("bear", 2), fort])))).toEqual(["unattach:704.5n:fort"]);
    const land = permanent("land", { types: ["Land"] });
    expect(checkStateBasedActions(pod([land, { ...fort, attachedTo: on("land") }]))).toEqual([]);
  });

  it("CR 704.5p / 310.10: a battle attached to something becomes unattached", () => {
    const b = permanent("b", {
      types: ["Battle"],
      subtypes: ["Siege"],
      counters: { defense: 3 },
      protector: "B",
      attachedTo: on("bear"),
    });
    expect(kinds(checkStateBasedActions(pod([creature("bear", 2), b])))).toEqual(["unattach:704.5p:b"]);
  });

  it("CR 704.5p: a noncreature permanent that is not an Aura, Equipment or Fortification becomes unattached", () => {
    const thing = permanent("thing", { types: ["Artifact"], attachedTo: on("bear") });
    expect(kinds(checkStateBasedActions(pod([creature("bear", 2), thing])))).toEqual([
      "unattach:704.5p:thing",
    ]);
  });
});
