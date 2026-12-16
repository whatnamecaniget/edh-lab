/**
 * T-172: triggered and activated abilities through the oracle-text runtime, real cards from the data branch.
 */
import { describe, expect, it } from "vitest";
import {
  answer,
  decision,
  expectJson,
  game,
  id,
  ids,
  life,
  noManual,
  passUntil,
  resolveStack,
  rig,
  seat,
  submit,
  toMain,
} from "./helpers.ts";

const red = (cards: string[], name = "Ann") => seat(name, "Krenko, Mob Boss", cards, "Mountain");
const white = (cards: string[], name = "Ben") => seat(name, "Thalia, Guardian of Thraben", cards, "Plains");

describe("effect runtime: triggers", () => {
  it("CR 603.2, 118.12: Rhystic Study triggers on an opponent's spell; the caster may pay {1}, else its controller may draw", () => {
    let s = game([red(["Lightning Bolt"]), white(["Rhystic Study"])]);
    s = rig(s, 0, "hand", ["Lightning Bolt"]);
    s = rig(s, 0, "battlefield", ["Mountain", "Mountain"]);
    s = rig(s, 1, "battlefield", ["Rhystic Study"]);
    s = toMain(s);
    s = submit(s, 0, {
      type: "castSpell",
      card: id(s, 0, "hand", "Lightning Bolt"),
      targets: { t0: [{ player: 1 }] },
    });
    // The trigger goes on the stack above the Bolt and resolves first.
    s = passUntil(s, (x) => x.decisions.length > 0);
    const unless = decision(s, "effect");
    expect(unless.seat).toBe(0);
    expect(unless.kind === "effect" && unless.prompt.type).toBe("unless");
    // Paying {1} taps the second Mountain; no card is drawn.
    const hand = s.table.players[1]?.zones.hand.length ?? 0;
    const paid = answer(s, unless, { yes: true });
    expect(paid.table.players[0]?.zones.battlefield.filter((c) => c.tapped)).toHaveLength(2);
    expect(paid.decisions).toEqual([]);
    // Declining: Rhystic Study's controller may draw.
    s = answer(s, unless, { yes: false });
    const may = decision(s, "effect");
    expect(may.seat).toBe(1);
    expect(may.kind === "effect" && may.prompt.type).toBe("optional");
    s = answer(s, may, { yes: true });
    expect(s.table.players[1]?.zones.hand.length).toBe(hand + 1);
    s = resolveStack(s);
    expect(life(s, 1)).toBe(37);
    expectJson(s);
  });

  it("CR 603.10a, 700.4: Blood Artist triggers for each creature that dies, itself included (Wrath of God)", () => {
    let s = game([
      white(["Wrath of God", "Grizzly Bears"], "Ann"),
      red(["Blood Artist", "Grizzly Bears"], "Ben"),
    ]);
    s = rig(s, 0, "hand", ["Wrath of God"]);
    s = rig(s, 0, "battlefield", ["Plains", "Plains", "Plains", "Plains", "Grizzly Bears"]);
    s = rig(s, 1, "battlefield", ["Blood Artist", "Grizzly Bears"]);
    s = toMain(s);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Wrath of God") });
    s = passUntil(s, (x) => x.decisions.length > 0);
    // Three creatures died: three triggers, each asks Blood Artist's controller for a target player (CR 603.3d).
    let n = 0;
    for (let i = 0; i < 20 && s.decisions.length > 0; i++) {
      const d = s.decisions[0];
      if (!d) break;
      if (d.kind === "orderTriggers")
        s = submit(s, d.seat, {
          type: "answerDecision",
          decision: d.id,
          answer: { order: d.triggers.map((t) => t.id) },
        });
      else if (d.kind === "triggerTargets") {
        n++;
        s = submit(s, d.seat, {
          type: "answerDecision",
          decision: d.id,
          answer: { targets: { t0: [{ player: 0 }] } },
        });
      } else throw new Error(`unexpected ${d.kind}`);
      s = passUntil(s, (x) => x.decisions.length > 0 || (x.turn?.stack.length ?? 0) === 0);
    }
    s = resolveStack(s);
    expect(n).toBe(3);
    expect(life(s, 0)).toBe(37);
    expect(life(s, 1)).toBe(43);
    noManual(s);
  });

  it("CR 700.5, 119.3: Gray Merchant of Asphodel drains each of three opponents by its controller's devotion to black", () => {
    const black = (name: string) => seat(name, "Krenko, Mob Boss", ["Gray Merchant of Asphodel"], "Swamp");
    let s = game([black("Ann"), white([], "Ben"), white([], "Cat"), white([], "Dan")]);
    s = rig(s, 0, "hand", ["Gray Merchant of Asphodel"]);
    s = rig(s, 0, "battlefield", ["Swamp", "Swamp", "Swamp", "Swamp", "Swamp"]);
    s = toMain(s);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Gray Merchant of Asphodel") });
    s = resolveStack(s);
    s = resolveStack(s);
    // Devotion to black: {3}{B}{B} → 2. Each opponent loses 2; Ann gains 6.
    expect([life(s, 0), life(s, 1), life(s, 2), life(s, 3)]).toEqual([46, 38, 38, 38]);
    noManual(s);
  });

  it("CR 603.2, 118.12: Smothering Tithe triggers on an opponent's draw; the unparsed clause is confirmed by hand", () => {
    let s = game([white(["Smothering Tithe"], "Ann"), red([], "Ben")]);
    s = rig(s, 0, "battlefield", ["Smothering Tithe"]);
    s = toMain(s);
    // To Ben's draw step.
    s = passUntil(
      s,
      (x) => x.decisions.length > 0 || (x.turn?.turn.active === "p1" && x.turn.turn.step === "main"),
    );
    // T-198, CR 118.12: "that player may pay {2}" is one choice: pay or not
    const may = decision(s, "effect");
    expect(may.seat).toBe(1);
    expect(may.kind === "effect" && may.prompt.type).toBe("pay");
    s = answer(s, may, { yes: false });
    // "If the player doesn't" is Manual in the parser: its controller confirms it.
    const confirm = decision(s, "effect");
    expect(confirm.seat).toBe(0);
    expect(confirm.kind === "effect" && confirm.prompt.type).toBe("confirm");
    s = answer(s, confirm, { yes: true });
    expect(ids(s, 0, "battlefield", "Treasure")).toHaveLength(1);
  });

  it("CR 603.6a, 608.2d: Solemn Simulacrum's ETB 'you may search' asks, searches and puts the land tapped", () => {
    let s = game([seat("Ann", "Krenko, Mob Boss", ["Solemn Simulacrum"], "Forest"), white([])]);
    s = rig(s, 0, "hand", ["Solemn Simulacrum"]);
    s = rig(s, 0, "battlefield", ["Forest", "Forest", "Forest", "Forest"]);
    s = toMain(s);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Solemn Simulacrum") });
    s = passUntil(s, (x) => x.decisions.length > 0);
    const may = decision(s, "effect");
    expect(may.kind === "effect" && may.prompt.type).toBe("optional");
    s = answer(s, may, { yes: true });
    const search = decision(s, "effect");
    expect(search.kind === "effect" && search.prompt.type).toBe("search");
    const cands = search.kind === "effect" ? (search.prompt.candidates ?? []) : [];
    s = answer(s, search, { chosen: [cands[0]] });
    expect(ids(s, 0, "battlefield", "Forest")).toHaveLength(5);
    noManual(s);
  });
});

describe("effect runtime: activated abilities and statics", () => {
  it("CR 602.2, 111.1: Krenko, Mob Boss creates a Goblin token for each Goblin you control", () => {
    let s = game([red([]), white([])]);
    s = rig(s, 0, "command", []);
    s = rig(s, 0, "battlefield", ["Krenko, Mob Boss"]);
    s = toMain(s);
    const krenko = id(s, 0, "battlefield", "Krenko, Mob Boss");
    s = submit(s, 0, { type: "activateAbility", card: krenko, ability: 0 });
    s = resolveStack(s);
    expect(ids(s, 0, "battlefield", "Goblin")).toHaveLength(1);
    noManual(s);
  });

  it("CR 614.1a: Doubling Season doubles Krenko's tokens", () => {
    let s = game([red(["Doubling Season"]), white([])]);
    s = rig(s, 0, "battlefield", ["Krenko, Mob Boss", "Doubling Season"]);
    s = toMain(s);
    s = submit(s, 0, {
      type: "activateAbility",
      card: id(s, 0, "battlefield", "Krenko, Mob Boss"),
      ability: 0,
    });
    s = resolveStack(s);
    expect(ids(s, 0, "battlefield", "Goblin")).toHaveLength(2);
    // The tokens are 1/1 red Goblin creatures the engine reads (they can attack next turn).
    const goblin = s.table.players[0]?.zones.battlefield.find((c) => c.face.name === "Goblin");
    expect(goblin?.token).toBe(true);
    expect(s.cards[goblin?.face.oracleId ?? ""]?.type).toBe("Token Creature — Goblin");
  });

  it("CR 605.3b: Sol Ring is a mana ability: it adds {C}{C} at once, no stack", () => {
    let s = game([red(["Sol Ring"]), white([])]);
    s = rig(s, 0, "battlefield", ["Sol Ring"]);
    s = toMain(s);
    s = submit(s, 0, { type: "activateAbility", card: id(s, 0, "battlefield", "Sol Ring"), ability: 0 });
    expect(s.pools[0]?.units.map((u) => u.type)).toEqual(["C", "C"]);
    expect(s.turn?.stack).toEqual([]);
  });

  it("CR 613.4c: Glorious Anthem gives creatures you control +1/+1 in combat and for state-based actions", () => {
    let s = game([white(["Glorious Anthem", "Grizzly Bears"], "Ann"), red([], "Ben")]);
    s = rig(s, 0, "battlefield", ["Glorious Anthem", "Grizzly Bears"]);
    s = toMain(s);
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    expect(s.mods?.pt[String(bears)]).toEqual({ power: 1, toughness: 1 });
    s = passUntil(
      s,
      (x) => x.turn?.turn.step === "declareAttackers" || x.turn?.awaiting?.kind === "declareAttackers",
    );
    s = submit(s, 0, { type: "declareAttackers", attackers: [{ card: bears, target: { player: 1 } }] });
    s = passUntil(s, (x) => x.turn?.turn.step === "end" || x.turn?.turn.active === "p1");
    expect(life(s, 1)).toBe(37);
  });
});
