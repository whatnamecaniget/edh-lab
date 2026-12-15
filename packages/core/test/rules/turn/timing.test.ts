import { describe, expect, it } from "vitest";
import type { TurnState } from "../../../src/rules/turn/index.ts";
import {
  activateAbility,
  canActivate,
  canCastNow,
  canPlayLand,
  castSpell,
  grantExtraLandDrop,
  passPriority,
  playLand,
  pushToStack,
  TurnRuleError,
} from "../../../src/rules/turn/index.ts";
import { castAs, game, nextTurnStep, passRound, passUntil } from "./helpers.ts";

const at = (step: TurnState["turn"]["step"], player = "A"): TurnState =>
  passUntil(game().state, step, player).state;
const sorcery = { speed: "sorcery" } as const;
const instant = { speed: "instant" } as const;

describe("casting timing", () => {
  it("CR 307.1: a sorcery-speed spell needs your own main phase, priority and an empty stack", () => {
    const main = at("main");
    expect(canCastNow(main, "A", sorcery)).toEqual({ ok: true });
    expect(canCastNow(at("upkeep", "B"), "A", sorcery)).toMatchObject({ ok: false, rule: "117.1" });
    expect(canCastNow(at("upkeep"), "A", sorcery)).toMatchObject({ ok: false, rule: "307.1" });
    expect(canCastNow(at("beginCombat"), "A", sorcery)).toMatchObject({ ok: false, rule: "307.1" });
    const withStack = castAs(main, "A", instant, {
      kind: "spell",
      controller: "A",
      source: "x",
      name: "Bolt",
      targets: [],
    }).state;
    expect(canCastNow(withStack, "A", sorcery)).toMatchObject({ ok: false, rule: "307.1" });
  });

  it("CR 307.1: a sorcery can't be cast on another player's turn even in their main phase with priority", () => {
    let s = at("main", "B");
    s = passPriority(s, "B").state;
    expect(s.priority).toBe("C");
    expect(canCastNow(s, "C", sorcery)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/your own turn/),
    });
  });

  it("CR 117.1a: an instant can be cast any time its caster has priority, on any turn and step", () => {
    let s = at("upkeep", "B");
    expect(canCastNow(s, "B", instant)).toEqual({ ok: true });
    expect(canCastNow(s, "C", instant)).toMatchObject({ ok: false, rule: "117.1" });
    s = passPriority(s, "B").state;
    expect(canCastNow(s, "C", instant)).toEqual({ ok: true });
  });

  it("CR 702.8a: flash lets a creature spell be cast any time its caster could cast an instant", () => {
    const s = passPriority(at("end", "B"), "B").state;
    expect(canCastNow(s, "C", { speed: "instant" })).toEqual({ ok: true });
  });

  it("CR 117.1: nobody casts anything while a turn-based action waits or in the untap/cleanup steps", () => {
    const s = at("declareAttackers");
    expect(canCastNow(s, "A", instant)).toMatchObject({ ok: false, rule: "508.1" });
  });

  it("CR 702.61a: with a split-second spell on the stack no spells can be cast and no non-mana abilities activated", () => {
    let s = at("main");
    s = pushToStack(s, {
      kind: "spell",
      controller: "A",
      source: "grip",
      name: "Krosan Grip",
      targets: [],
      splitSecond: true,
    }).state;
    s = passPriority(s, "A").state;
    expect(canCastNow(s, "B", instant)).toMatchObject({ ok: false, rule: "702.61a" });
    expect(canActivate(s, "B", "x", { kind: "activated", speed: "instant", name: "X" })).toMatchObject({
      ok: false,
      rule: "702.61a",
    });
    // CR 702.61b: mana abilities still work.
    expect(canActivate(s, "B", "x", { kind: "mana" })).toEqual({ ok: true });
    expect(() =>
      castAs(s, "B", instant, { kind: "spell", controller: "B", source: "y", name: "Bolt", targets: [] }),
    ).toThrow(/702.61a/);
  });
});

describe("land drops", () => {
  it("CR 305.2: one land per turn, in your own main phase with an empty stack", () => {
    const s = at("main");
    expect(canPlayLand(s, "A")).toEqual({ ok: true });
    const after = playLand(s, "A").state;
    expect(canPlayLand(after, "A")).toMatchObject({ ok: false, rule: "305.2" });
    expect(() => playLand(after, "A")).toThrow(/305.2/);
  });

  it("CR 305.1: no land on another player's turn, outside a main phase, or with a non-empty stack", () => {
    expect(canPlayLand(at("upkeep"), "A")).toMatchObject({ ok: false, rule: "305.1" });
    let s = at("main", "B");
    s = passPriority(s, "B").state;
    expect(canPlayLand(s, "C")).toMatchObject({ ok: false, rule: "305.1" });
    const withStack = castAs(at("main"), "A", instant, {
      kind: "spell",
      controller: "A",
      source: "x",
      name: "Bolt",
      targets: [],
    }).state;
    expect(canPlayLand(withStack, "A")).toMatchObject({ ok: false, rule: "305.1" });
  });

  it("CR 305.2: extra land drops (Exploration, Explore) raise the count; the count resets each turn", () => {
    let s = at("main");
    expect(canPlayLand(playLand(s, "A").state, "A", { landsPerTurn: 2 })).toEqual({ ok: true });
    s = grantExtraLandDrop(s, "A");
    s = playLand(s, "A").state;
    s = playLand(s, "A").state;
    expect(canPlayLand(s, "A")).toMatchObject({ ok: false });
    s = nextTurnStep(s, "A", "main").state;
    expect(s.turn.landsPlayed).toEqual({});
    expect(canPlayLand(s, "A")).toEqual({ ok: true });
  });

  it("CR 505.1a: lands can also be played in the postcombat main phase", () => {
    const s = passUntil(at("endCombat"), "main", "A").state;
    expect(canPlayLand(s, "A")).toEqual({ ok: true });
  });
});

describe("activated abilities", () => {
  const sorc = { kind: "activated", speed: "sorcery", name: "Equip" } as const;
  it("CR 602.5d: 'activate only as a sorcery' follows sorcery timing", () => {
    expect(canActivate(at("main"), "A", "equip", sorc)).toEqual({ ok: true });
    expect(canActivate(at("upkeep"), "A", "equip", sorc)).toMatchObject({ ok: false, rule: "602.5d" });
    expect(
      canActivate(at("upkeep"), "A", "fetch", { kind: "activated", speed: "instant", name: "Fetch" }),
    ).toEqual({
      ok: true,
    });
  });

  it("CR 606.3: one loyalty ability per planeswalker per turn, at sorcery speed", () => {
    let s = at("main");
    const loyalty = { kind: "loyalty", name: "Brainstorm" } as const;
    expect(canActivate(s, "A", "jace", loyalty)).toEqual({ ok: true });
    s = activateAbility(s, "A", { source: "jace" }, loyalty).state;
    expect(s.stack[0]).toMatchObject({
      kind: "ability",
      abilityKind: "activated",
      controller: "A",
      name: "Brainstorm",
    });
    s = passRound(s).state;
    expect(s.stack).toEqual([]);
    expect(canActivate(s, "A", "jace", loyalty)).toMatchObject({ ok: false, rule: "606.3" });
    expect(canActivate(s, "A", "teferi", loyalty)).toEqual({ ok: true });
    s = nextTurnStep(s, "A", "main").state;
    expect(canActivate(s, "A", "jace", loyalty)).toEqual({ ok: true });
  });

  it("CR 602.5b: 'activate only once each turn' is enforced per source and ability", () => {
    let s = at("upkeep");
    const once = { kind: "activated", speed: "instant", name: "Draw", key: "draw", maxPerTurn: 1 } as const;
    s = activateAbility(s, "A", { source: "bazaar" }, once).state;
    expect(canActivate(s, "A", "bazaar", once)).toMatchObject({ ok: false, rule: "602.5b" });
    expect(canActivate(s, "A", "bazaar", { ...once, key: "other" })).toEqual({ ok: true });
  });

  it("CR 605.3a, 606.3: a mana ability is never a loyalty ability and leaves no per-turn record", () => {
    let s = at("upkeep");
    expect(() => activateAbility(s, "A", { source: "pw" }, { kind: "mana", loyalty: true } as never)).toThrow(
      TurnRuleError,
    );
    s = activateAbility(s, "A", { source: "pw" }, { kind: "mana" }).state;
    expect(s.turn.activations).toEqual({});
    // B tapping something for mana in A's upkeep can't use up A's planeswalker.
    s = passUntil(s, "main", "A").state;
    expect(canActivate(s, "A", "pw", { kind: "loyalty", name: "+1" })).toEqual({ ok: true });
  });

  it("CR 305.2: land-drop facts are capped (a message can't claim a million land drops)", () => {
    expect(() => canPlayLand(at("main"), "A", { landsPerTurn: 1_000_000 })).toThrow(TurnRuleError);
  });
});
