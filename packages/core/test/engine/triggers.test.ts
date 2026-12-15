/**
 * The runtime seam: a test runtime that triggers on events and resolves effects, plugged into submit.
 */
import { describe, expect, it } from "vitest";
import type { AbilityRuntime, GameState, TriggerInstance } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import * as targeting from "../../src/rules/targeting/index.ts";
import { customSeat, id, ids, keepAll, must, rig, seat } from "./helpers.ts";

const nameOf = (s: GameState, card: number): string =>
  s.table.players.flatMap((p) => p.zones.battlefield).find((c) => c.id === card)?.face.name ?? "";

/** Llanowar Elves gets two "draw a card" ETB triggers; Typhoid Rats gets "destroy target creature". */
const runtime: AbilityRuntime = {
  ...engine.defaultRuntime,
  triggersFor: (state, e): TriggerInstance[] => {
    if (e.kind !== "enters") return [];
    const name = nameOf(state, e.card);
    if (name === "Llanowar Elves")
      return [
        { controller: e.controller, source: e.card, name: "Elves A", text: "Draw a card." },
        { controller: e.controller, source: e.card, name: "Elves B", text: "Draw a card." },
      ];
    if (name === "Typhoid Rats") {
      const specs =
        targeting.parseOracleTargets("When this creature enters, destroy target creature.").abilities[0]
          ?.targets ?? [];
      return [
        {
          controller: e.controller,
          source: e.card,
          name: "Rats",
          text: "Destroy target creature.",
          targets: specs,
        },
      ];
    }
    return [];
  },
  resolve: (state, object, kit) => {
    if (object.abilityKind !== "triggered") return kit.defaultResolve(state, object);
    if (object.text === "Draw a card.") {
      return {
        state: kit.table(state, { type: "draw", player: object.controller }, object.controller),
        decisions: [],
        events: [{ kind: "effect", text: `${object.name}: draw a card.` }],
      };
    }
    const target = Object.values(object.targets)[0]?.[0];
    if (target && "card" in target && kit.targetLegal(state, object, target)) {
      return {
        state: kit.table(
          state,
          { type: "move", cards: [target.card], to: { zone: "graveyard" } },
          object.controller,
        ),
        decisions: [],
        events: [],
      };
    }
    return { state, decisions: [], events: [] };
  },
};

const submit = (s: GameState, actor: number, intent: unknown) =>
  must(engine.submit(s, intent, actor, { runtime }));

function start(): GameState {
  const mine = customSeat(
    "Meren of Clan Nel Toth",
    ["Llanowar Elves", "Typhoid Rats", ...Array(30).fill("Swamp")],
    "Forest",
    "Ana",
  );
  const r = engine.createGame([mine, seat(1), seat(2), seat(3)], {
    seed: 11,
    startingSeat: 0,
    skipDeckValidation: true,
  });
  if (!r.ok) throw new Error();
  let s = keepAll(r.state);
  s = rig(s, 0, "battlefield", ["Forest", "Swamp"]);
  return s;
}

describe("triggered abilities through the runtime", () => {
  it("CR 603.3b: a player with two triggers orders them; they resolve through the runtime", () => {
    let s = start();
    s = rig(s, 0, "hand", ["Llanowar Elves"]);
    const hand = s.table.players[0]?.zones.hand.length ?? 0;
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Llanowar Elves") });
    const d = s.decisions.find((x) => x.kind === "orderTriggers");
    expect(d).toMatchObject({ seat: 0, cr: "603.3b" });
    if (d?.kind !== "orderTriggers") throw new Error();
    const order = d.triggers.map((t) => t.id).reverse();
    s = submit(s, 0, { type: "answerDecision", decision: d.id, answer: { order } });
    // Both resolve (nobody can respond): two cards drawn, the last-ordered resolving first.
    expect(s.table.players[0]?.zones.hand.length).toBe(hand - 1 + 2);
    const effects = s.log.filter((e) => e.kind === "effect").map((e) => e.text);
    expect(effects).toEqual(["Elves A: draw a card.", "Elves B: draw a card."]);
  });

  it("CR 603.3d, 608.2b: trigger targets are chosen on the stack and checked on resolution", () => {
    let s = start();
    s = rig(s, 0, "hand", ["Typhoid Rats"]);
    s = rig(s, 1, "battlefield", ["Mountain"]);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Typhoid Rats") });
    const d = s.decisions.find((x) => x.kind === "triggerTargets");
    expect(d).toMatchObject({ seat: 0, cr: "603.3d" });
    if (d?.kind !== "triggerTargets") throw new Error();
    const rats = id(s, 0, "battlefield", "Typhoid Rats");
    expect(d.specs[0]?.candidates).toContainEqual({ card: rats });
    const mountain = id(s, 1, "battlefield", "Mountain");
    expect(
      engine.submit(
        s,
        { type: "answerDecision", decision: d.id, answer: { targets: { t0: [{ card: mountain }] } } },
        0,
        { runtime },
      ),
    ).toMatchObject({ ok: false, error: { code: "target" } });
    s = submit(s, 0, {
      type: "answerDecision",
      decision: d.id,
      answer: { targets: { t0: [{ card: rats }] } },
    });
    expect(ids(s, 0, "graveyard", "Typhoid Rats").length).toBe(1);
  });
});
