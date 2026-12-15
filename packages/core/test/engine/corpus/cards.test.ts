/**
 * T-180 corpus: popular Commander cards resolved end to end (CR 608, 613, 614, 701). Real cards, the effects
 * runtime. Each scenario either automates the card correctly or leaves it to a manual window: never silently
 * wrong.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  answer,
  answerEffect,
  bf,
  board,
  cast,
  castIntent,
  decision,
  exile,
  gy,
  hand,
  life,
  manuals,
  perm,
  resolveAll,
  runtime,
  settleTriggers,
  submit,
  tryIntent,
} from "./helpers.ts";

const B = (extra: object = {}) => ({ commander: "Meren of Clan Nel Toth", basic: "Swamp", ...extra });
const G = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });
const W = (extra: object = {}) => ({ commander: "Sigarda, Host of Herons", basic: "Plains", ...extra });
const R = (extra: object = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });
const U = (extra: object = {}) => ({ commander: "Thrasios, Triton Hero", basic: "Island", ...extra });

/** Resolves everything, picking the first candidates / "yes" and the first targets. */
function play(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 30; i++) {
    s = resolveAll(s);
    const d = s.decisions[0];
    if (!d) break;
    if (d.kind === "orderTriggers" || d.kind === "triggerTargets") s = settleTriggers(s);
    else if (d.kind === "effect") {
      const c = d.prompt.candidates ?? [];
      s = answerEffect(
        s,
        d,
        c.length > 0 ? { chosen: c.slice(0, Math.max(1, d.prompt.min ?? 1)) } : { yes: true },
      );
    } else break;
  }
  return s;
}

describe("corpus: popular cards", () => {
  it("CR 603.10a, 111.1: Wurmcoil Engine's dies trigger (two different tokens) opens a window for its controller", () => {
    let s = board([
      R({ hand: ["Murder"], battlefield: ["Swamp", "Swamp", "Swamp"] }),
      U({ battlefield: ["Wurmcoil Engine"] }),
    ]);
    s = cast(s, 0, "Murder", { targets: { t0: [{ card: perm(s, 1, "Wurmcoil Engine") }] } });
    s = play(s);
    expect(gy(s, 1)).toContain("Wurmcoil Engine");
    const w = decision(s, "manual");
    expect(w).toMatchObject({ seat: 1, reason: "resolve" });
    expect(w.kind === "manual" && w.text).toContain("Phyrexian Wurm");
  });

  it("CR 104.3b, 101.2: Platinum Angel: its controller doesn't lose at 0 life", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      U({ battlefield: ["Platinum Angel"], life: 2 }),
      R(),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = play(s);
    expect(life(s, 1)).toBe(-1);
    expect(s.left[1]).toBeNull();
  });

  it("CR 613.4c: Elesh Norn: opponents' 2/2s die, its controller's creatures get +2/+2", () => {
    let s = board([
      W({
        hand: ["Elesh Norn, Grand Cenobite"],
        battlefield: ["Plains", "Plains", "Plains", "Plains", "Plains", "Plains", "Plains", "Grizzly Bears"],
      }),
      G({ battlefield: ["Grizzly Bears", "Kalonian Tusker"] }),
    ]);
    s = cast(s, 0, "Elesh Norn, Grand Cenobite");
    s = play(s);
    expect(gy(s, 1)).toContain("Grizzly Bears");
    expect(bf(s, 1)).toContain("Kalonian Tusker");
    expect(s.mods?.pt[String(perm(s, 0, "Grizzly Bears"))]).toEqual({ power: 2, toughness: 2 });
  });

  it("CR 613.4c: Intangible Virtue gives creature tokens +1/+1 (Raise the Alarm)", () => {
    let s = board([
      W({ hand: ["Raise the Alarm"], battlefield: ["Plains", "Plains", "Intangible Virtue"] }),
      R(),
    ]);
    s = cast(s, 0, "Raise the Alarm");
    s = play(s);
    expect(s.mods?.pt[String(perm(s, 0, "Soldier"))]).toEqual({ power: 1, toughness: 1 });
  });

  it("CR 701.8a, 702.12b: Damnation destroys every creature but an indestructible one survives", () => {
    let s = board([
      B({ hand: ["Damnation"], battlefield: ["Swamp", "Swamp", "Swamp", "Swamp", "Grizzly Bears"] }),
      R({ battlefield: ["Darksteel Myr", "Savannah Lions"] }),
    ]);
    s = cast(s, 0, "Damnation");
    s = play(s);
    expect(gy(s, 0)).toContain("Grizzly Bears");
    expect(gy(s, 1)).toContain("Savannah Lions");
    expect(bf(s, 1)).toContain("Darksteel Myr");
  });

  it("CR 608.2, 119.3: Reanimate returns a creature from any graveyard; its caster loses life equal to its mana value", () => {
    let s = board([
      B({ hand: ["Reanimate"], battlefield: ["Swamp"] }),
      G({ graveyard: ["Colossal Dreadmaw"] }),
    ]);
    s = cast(s, 0, "Reanimate", {
      targets: { t0: [{ card: s.table.players[1]?.zones.graveyard[0]?.id as number }] },
    });
    s = play(s);
    expect(bf(s, 0)).toContain("Colossal Dreadmaw");
    expect(life(s, 0)).toBe(34);
  });

  it("CR 603.3d: Eternal Witness returns a card from its controller's graveyard to hand", () => {
    let s = board([
      G({ hand: ["Eternal Witness"], battlefield: ["Forest", "Forest", "Forest"], graveyard: ["Cultivate"] }),
      R(),
    ]);
    s = cast(s, 0, "Eternal Witness");
    s = play(s);
    expect(hand(s, 0)).toContain("Cultivate");
  });

  it("CR 701.23a: Wood Elves puts a Forest from the library onto the battlefield", () => {
    let s = board([G({ hand: ["Wood Elves"], battlefield: ["Forest", "Forest", "Forest"] }), R()]);
    s = cast(s, 0, "Wood Elves");
    s = play(s);
    expect(bf(s, 0).filter((n) => n === "Forest")).toHaveLength(4);
  });

  it("CR 615.1: Spore Frog sacrificed prevents all combat damage this turn", () => {
    let s = board([
      R({ battlefield: ["Colossal Dreadmaw"] }),
      G({ battlefield: ["Spore Frog"], autoPass: false }),
    ]);
    s = engineAttack(s);
    s = submit(s, 1, { type: "activateAbility", card: perm(s, 1, "Spore Frog"), ability: 0 });
    s = play(s);
    for (let i = 0; i < 3 && manuals(s).length; i++) s = answer(s, decision(s, "manual"), { done: true });
    s = play(s);
    s = toEnd(s);
    expect(life(s, 1)).toBe(40);
  });

  it("CR 701.21a, 603.10a: Viscera Seer sacrifices a creature; Blood Artist sees it die", () => {
    let s = board([B({ battlefield: ["Viscera Seer", "Blood Artist", "Grizzly Bears"] }), R()]);
    const r = tryIntent(s, 0, { type: "activateAbility", card: perm(s, 0, "Viscera Seer"), ability: 0 });
    // The sacrifice is chosen by hand (a cost window) or by the engine; either way Blood Artist must trigger.
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    s = r.state;
    for (let i = 0; i < 4 && manuals(s).some((d) => d.kind === "manual" && d.reason === "cost"); i++) {
      s = submit(s, 0, {
        type: "manual",
        action: { type: "move", cards: [perm(s, 0, "Grizzly Bears")], to: { zone: "graveyard" } },
      });
      s = answer(s, decision(s, "manual"), { done: true });
    }
    s = settleTriggers(s, () => ({ t0: [{ player: 1 }] }));
    s = play(s);
    for (let i = 0; i < 3 && manuals(s).length; i++) s = answer(s, decision(s, "manual"), { done: true });
    s = play(s);
    expect(gy(s, 0)).toContain("Grizzly Bears");
    expect(life(s, 1)).toBe(39);
    expect(life(s, 0)).toBe(41);
  });

  it("CR 702.96b: Cyclonic Rift unkicked returns one nonland permanent to its owner's hand", () => {
    let s = board([
      U({ hand: ["Cyclonic Rift"], battlefield: ["Island", "Island"] }),
      R({ battlefield: ["Sol Ring"] }),
    ]);
    s = cast(s, 0, "Cyclonic Rift", { targets: { t0: [{ card: perm(s, 1, "Sol Ring") }] } });
    s = play(s);
    expect(hand(s, 1)).toContain("Sol Ring");
  });

  it("CR 702.96a: Cyclonic Rift overloaded (an alternative cost) is never resolved as the single-target spell", () => {
    const s = board([
      U({
        hand: ["Cyclonic Rift"],
        battlefield: ["Island", "Island", "Island", "Island", "Island", "Island", "Island"],
      }),
      R({ battlefield: ["Sol Ring"] }),
    ]);
    const r = tryIntent(s, 0, castIntent(s, 0, "Cyclonic Rift", { alternativeCost: true }));
    if (r.ok) expect(manuals(r.state).length + (r.state.turn?.stack.length ?? 0)).toBeGreaterThan(0);
    else expect(["not-automated", "cost", "target"]).toContain(r.error.code);
  });

  it("CR 702.26a, 702.16a: Teferi's Protection (phasing, protection) is left to a manual window", () => {
    let s = board([W({ hand: ["Teferi's Protection"], battlefield: ["Plains", "Plains", "Plains"] }), R()]);
    s = cast(s, 0, "Teferi's Protection");
    s = resolveAll(s);
    expect(manuals(s).length).toBeGreaterThan(0);
    expect(exile(s, 0)).not.toContain("Teferi's Protection");
  });

  it("CR 121.1, 119.3: Night's Whisper: draw two, lose 2 life", () => {
    let s = board([B({ hand: ["Night's Whisper"], battlefield: ["Swamp", "Swamp"] }), R()]);
    s = cast(s, 0, "Night's Whisper");
    s = play(s);
    expect(hand(s, 0)).toHaveLength(2);
    expect(life(s, 0)).toBe(38);
  });

  it("CR 702.74a: Mulldrifter's evoke (an alternative cost) isn't paid silently", () => {
    const s = board([U({ hand: ["Mulldrifter"], battlefield: ["Island", "Island", "Island"] }), R()]);
    const r = tryIntent(s, 0, castIntent(s, 0, "Mulldrifter", { alternativeCost: true }));
    if (r.ok) expect(manuals(r.state).some((d) => d.kind === "manual")).toBe(true);
    else expect(r.error.code).toBe("not-automated");
    expect(engine.legalIntents(s, 0, runtime).requestManual).toBe(true);
  });

  it("CR 701.23a, 602.2: Sakura-Tribe Elder: sacrificed as the cost, its controller fetches a basic land tapped", () => {
    let s = board([G({ battlefield: ["Sakura-Tribe Elder"] }), R()]);
    s = submit(s, 0, { type: "activateAbility", card: perm(s, 0, "Sakura-Tribe Elder"), ability: 0 });
    expect(gy(s, 0)).toContain("Sakura-Tribe Elder");
    s = play(s);
    for (let i = 0; i < 3 && manuals(s).length; i++) s = answer(s, decision(s, "manual"), { done: true });
    expect(bf(s, 0)).toContain("Forest");
  });
});

import { attack as atk, toStep } from "./helpers.ts";

function engineAttack(s: GameState): GameState {
  return atk(s, 0, [["Colossal Dreadmaw", 1]]);
}
function toEnd(s: GameState): GameState {
  let x = s;
  for (let i = 0; i < 5; i++) {
    x = toStep(x, "end");
    const d = x.decisions.find((y) => y.kind === "combatDamage");
    if (!d) break;
    x = answer(x, d, { auto: true });
  }
  return x;
}
