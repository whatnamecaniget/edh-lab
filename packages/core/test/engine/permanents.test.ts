/**
 * Permanents the default runtime handles itself: Equipment (equip), Auras (attached on entry), planeswalkers
 * (loyalty), commander-identity mana, and damage marked by hand.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import { act, create, customSeat, id, ids, keepAll, passUntil, rig } from "./helpers.ts";

const err = (s: GameState, actor: number, intent: unknown) => {
  const r = engine.submit(s, intent, actor);
  if (r.ok) throw new Error("expected a refusal");
  return r.error;
};
const stackEmpty = (s: GameState) =>
  (s.turn?.stack.length ?? 0) === 0 && s.turn?.awaiting === null && s.decisions.length === 0;

function game(): GameState {
  const s = create(
    [
      customSeat(
        "Sigarda, Host of Herons",
        [
          "Swiftfoot Boots",
          "Rancor",
          "Grizzly Bears",
          "Ajani, Caller of the Pride",
          "Arcane Signet",
          "Lightning Bolt",
          "Plains",
          "Plains",
        ],
        "Forest",
        "Ana",
      ),
      customSeat("Akroma, Angel of Wrath", ["Grizzly Bears"], "Plains", "Ben"),
    ],
    { skipDeckValidation: true },
  );
  return keepAll(s);
}

describe("permanents", () => {
  it("CR 702.6a, 602.5d: Equip attaches to a creature you control, only as a sorcery", () => {
    let s = game();
    s = rig(s, 0, "battlefield", ["Forest", "Forest", "Grizzly Bears", "Swiftfoot Boots"]);
    s = passUntil(s, (x) => x.turn?.turn.step === "main");
    const boots = id(s, 0, "battlefield", "Swiftfoot Boots");
    const bear = id(s, 0, "battlefield", "Grizzly Bears");
    const theirs = id(rig(s, 1, "battlefield", ["Grizzly Bears"]), 1, "battlefield", "Grizzly Bears");
    const hint = engine.legalIntents(s, 0).abilities.find((a) => a.card === boots);
    expect(hint).toMatchObject({ kind: "activated", activatable: true });
    expect(hint?.targets[0]?.candidates).toEqual([{ card: bear }]);
    s = act(s, 0, {
      type: "activateAbility",
      card: boots,
      ability: hint?.ability ?? 0,
      targets: { [hint?.targets[0]?.id ?? "t0"]: [{ card: bear }] },
    });
    s = passUntil(s, stackEmpty);
    expect(s.table.players[0]?.zones.battlefield.find((c) => c.id === boots)?.attachedTo).toBe(bear);
    expect(theirs).toBeGreaterThan(0);
    // On another player's turn the ability is sorcery-speed.
    s = passUntil(s, (x) => x.turn?.turn.active === "p1" && x.turn.priority === "p0", 300);
    if (s.turn?.priority === "p0") {
      const e = err(s, 0, {
        type: "activateAbility",
        card: boots,
        ability: hint?.ability ?? 0,
        targets: { t0: [{ card: bear }] },
      });
      expect(e.cr).toBe("602.5d");
    }
  });

  it("CR 303.4a, 303.4f: an Aura spell targets as its enchant ability says and enters attached", () => {
    let s = game();
    s = rig(s, 0, "battlefield", ["Forest", "Grizzly Bears"]);
    s = rig(s, 0, "hand", ["Rancor"]);
    s = passUntil(s, (x) => x.turn?.turn.step === "main");
    const rancor = id(s, 0, "hand", "Rancor");
    const bear = id(s, 0, "battlefield", "Grizzly Bears");
    const hint = engine.legalIntents(s, 0).casts.find((c) => c.card === rancor);
    expect(hint?.targets[0]?.candidates).toContainEqual({ card: bear });
    s = act(s, 0, {
      type: "castSpell",
      card: rancor,
      targets: { [hint?.targets[0]?.id ?? "t0"]: [{ card: bear }] },
    });
    s = passUntil(s, stackEmpty);
    const onField = s.table.players[0]?.zones.battlefield.find((c) => c.face.name === "Rancor");
    expect(onField?.attachedTo).toBe(bear);
  });

  it("CR 306.5b, 606.3: a planeswalker enters with its loyalty; one loyalty ability per turn", () => {
    let s = game();
    s = rig(s, 0, "battlefield", ["Forest", "Plains", "Plains", "Grizzly Bears"]);
    s = rig(s, 0, "hand", ["Ajani, Caller of the Pride"]);
    s = passUntil(s, (x) => x.turn?.turn.step === "main");
    s = act(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Ajani, Caller of the Pride") });
    s = passUntil(s, stackEmpty);
    const ajani = id(s, 0, "battlefield", "Ajani, Caller of the Pride");
    expect(s.table.players[0]?.zones.battlefield.find((c) => c.id === ajani)?.counters.loyalty).toBe(4);
    const plus = engine
      .legalIntents(s, 0)
      .abilities.find((a) => a.card === ajani && a.kind === "loyalty" && a.cost === "+1");
    expect(plus?.activatable).toBe(true);
    s = act(s, 0, { type: "activateAbility", card: ajani, ability: plus?.ability ?? 0, targets: {} });
    expect(s.table.players[0]?.zones.battlefield.find((c) => c.id === ajani)?.counters.loyalty).toBe(5);
    // Its effect is resolved by hand; then the same turn a second activation is refused.
    const w = s.decisions.find((d) => d.kind === "manual");
    expect(w).toMatchObject({ seat: 0, reason: "resolve" });
    s = act(s, 0, { type: "answerDecision", decision: w?.id, answer: { done: true } });
    const again = err(s, 0, {
      type: "activateAbility",
      card: ajani,
      ability: plus?.ability ?? 0,
      targets: {},
    });
    expect(again.cr).toBe("606.3");
  });

  it("CR 903.4, 106.1: Arcane Signet makes only mana of the commander's colour identity", () => {
    let s = game();
    s = rig(s, 0, "battlefield", ["Arcane Signet"]);
    s = passUntil(s, (x) => x.turn?.turn.step === "main");
    const signet = id(s, 0, "battlefield", "Arcane Signet");
    s = act(s, 0, { type: "activateAbility", card: signet, ability: 0, mana: ["R"] });
    // Red isn't in Sigarda's identity (G/W): the engine picks a colour that is.
    expect(["{G}", "{W}"]).toContain(engine.viewForSeat(s, 0).pools[0]);
  });

  it("CR 120.3e, 704.5g: damage marked by hand (damage counters) kills a creature with lethal damage", () => {
    let s = game();
    s = rig(s, 0, "battlefield", ["Forest"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = act(s, 0, { type: "requestManual", reason: "Lightning Bolt the bear" });
    const w = s.decisions[0];
    const bear = id(s, 1, "battlefield", "Grizzly Bears");
    s = act(s, 0, {
      type: "manual",
      action: { type: "counter", target: { card: bear }, kind: "damage", delta: 3 },
    });
    expect(s.permanents[String(bear)]?.damage).toBe(3);
    s = act(s, 0, { type: "answerDecision", decision: w?.id, answer: { done: true } });
    expect(ids(s, 1, "graveyard", "Grizzly Bears").length).toBe(1);
  });
});
