/**
 * T-180 corpus: copy and control effects, multiplayer leaving (CR 800.4), undo and hidden information.
 * Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  answer,
  answerEffect,
  attack,
  bf,
  board,
  cast,
  decision,
  gy,
  hand,
  life,
  manuals,
  perm,
  resolveAll,
  stackNames,
  submit,
  toPriority,
  toStep,
  tryIntent,
} from "./helpers.ts";

const U = (extra: object = {}) => ({ commander: "Thrasios, Triton Hero", basic: "Island", ...extra });
const R = (extra: object = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });
const W = (extra: object = {}) => ({ commander: "Sigarda, Host of Herons", basic: "Plains", ...extra });
const B = (extra: object = {}) => ({ commander: "Meren of Clan Nel Toth", basic: "Swamp", ...extra });

/** Closes every open manual window as done (the players did it by hand). */
function closeManuals(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 5 && manuals(s).length; i++) s = answer(s, decision(s, "manual"), { done: true });
  return s;
}

describe("corpus: copy and control", () => {
  it("CR 707.2: Clone never enters as a silent 0/0: a choice or a manual window opens", () => {
    let s = board([
      U({ hand: ["Clone"], battlefield: ["Island", "Island", "Island", "Island"] }),
      W({ battlefield: ["Serra Angel"] }),
    ]);
    s = cast(s, 0, "Clone");
    s = resolveAll(s);
    const open = s.decisions.length > 0;
    expect(open || bf(s, 0).includes("Clone")).toBe(true);
    expect(gy(s, 0)).not.toContain("Clone");
  });

  it("CR 303.4, 613.1b: Control Magic opens a manual window; its controller takes the creature by hand", () => {
    let s = board([
      U({ hand: ["Control Magic"], battlefield: ["Island", "Island", "Island", "Island"] }),
      W({ battlefield: ["Serra Angel"] }),
    ]);
    const angel = perm(s, 1, "Serra Angel");
    s = cast(s, 0, "Control Magic", { targets: { t0: [{ card: angel }] } });
    s = resolveAll(s);
    const w = decision(s, "manual");
    expect(w).toMatchObject({ seat: 0, reason: "enter" });
    expect(w.kind === "manual" && w.text).toMatch(/You control enchanted creature/);
    s = submit(s, 0, {
      type: "manual",
      action: { type: "move", cards: [angel], to: { zone: "battlefield", player: 0 } },
    });
    s = closeManuals(s);
    expect(bf(s, 0)).toContain("Serra Angel");
    expect(bf(s, 1)).not.toContain("Serra Angel");
  });

  it("CR 611.2a, 514.2: Act of Treason's control ends with the turn: the creature goes back", () => {
    let s = board([
      R({ hand: ["Act of Treason"], battlefield: ["Mountain", "Mountain", "Mountain"] }),
      W({ battlefield: ["Serra Angel"] }),
    ]);
    s = cast(s, 0, "Act of Treason", { targets: { t0: [{ card: perm(s, 1, "Serra Angel") }] } });
    s = resolveAll(s);
    s = closeManuals(s);
    expect(bf(s, 0)).toContain("Serra Angel");
    s = attack(s, 0, [["Serra Angel", 1]]);
    s = toStep(s, "upkeep", 1);
    expect(life(s, 1)).toBe(36);
    expect(bf(s, 1)).toContain("Serra Angel");
    expect(bf(s, 0)).not.toContain("Serra Angel");
  });

  it("CR 707.10: Fork (copy a spell) is left to a manual window that names the copy", () => {
    let s = board([
      R({
        hand: ["Lightning Bolt", "Fork"],
        battlefield: ["Mountain", "Mountain", "Mountain"],
        autoPass: false,
      }),
      W(),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    const boltId = s.turn?.stack[0]?.id as string;
    s = cast(s, 0, "Fork", { targets: { t0: [{ stack: boltId }] } });
    s = submit(s, 0, { type: "passPriority" });
    s = resolveAll(s);
    const w = decision(s, "manual");
    expect(w.kind === "manual" && /cop/i.test(w.text)).toBe(true);
  });
});

describe("corpus: multiplayer", () => {
  it("CR 613.7, 514.2: a lasting steal after Act of Treason (Agent of Treachery) keeps the permanent at cleanup", () => {
    let s = board([
      R({
        hand: ["Act of Treason", "Agent of Treachery"],
        battlefield: [
          "Mountain",
          "Mountain",
          "Mountain",
          "Island",
          "Island",
          "Island",
          "Island",
          "Island",
          "Island",
          "Island",
        ],
        autoPass: false,
      }),
      W({ battlefield: ["Serra Angel"] }),
    ]);
    const angel = perm(s, 1, "Serra Angel");
    s = cast(s, 0, "Act of Treason", { targets: { t0: [{ card: angel }] } });
    s = resolveAll(s);
    expect(bf(s, 0)).toContain("Serra Angel");
    s = cast(s, 0, "Agent of Treachery");
    s = resolveAll(s);
    for (let i = 0; i < 4 && s.decisions.length; i++) {
      const d = s.decisions[0];
      if (d?.kind === "triggerTargets")
        s = answer(s, d, { targets: { t0: [{ card: perm(s, 0, "Serra Angel") }] } });
      else if (d) s = answer(s, d, { done: true });
      s = resolveAll(s);
    }
    expect(
      (s.runtimeData as { objects?: Record<string, { controlRevertsTo?: number }> }).objects?.[
        String(perm(s, 0, "Serra Angel"))
      ]?.controlRevertsTo,
    ).toBeUndefined();
    // On through cleanup (Agent's own end-step check is answered "no").
    for (let i = 0; i < 6 && s.turn?.turn.active !== "p1"; i++) {
      s = toStep(s, "upkeep", 1);
      const d = s.decisions[0];
      if (d?.kind === "effect") s = answerEffect(s, d, { yes: false });
    }
    expect(s.turn?.turn.active).toBe("p1");
    expect(bf(s, 0)).toContain("Serra Angel");
    expect(bf(s, 1)).not.toContain("Serra Angel");
  });

  it("CR 701.6a, 903.9a: Tale's End counters a commander spell (a legendary spell); its owner may move it to the command zone", () => {
    let s = board([
      { commander: "Isamaru, Hound of Konda", basic: "Plains", battlefield: ["Plains"] },
      U({ hand: ["Tale's End"], battlefield: ["Island", "Island"], autoPass: false }),
    ]);
    s = cast(s, 0, "Isamaru, Hound of Konda", { from: "command" });
    s = toPriority(s, 1);
    const spell = s.turn?.stack[0]?.id as string;
    s = cast(s, 1, "Tale's End", { targets: { t0: [{ stack: spell }] } });
    s = resolveAll(s);
    expect(stackNames(s)).toEqual([]);
    expect(bf(s, 0)).not.toContain("Isamaru, Hound of Konda");
    const d = s.decisions.find((x) => x.kind === "commanderZone");
    expect(d?.seat).toBe(0);
  });

  it("CR 611.3a, 613.1b: when Control Magic leaves, a reminder says the stolen creature goes back", () => {
    let s = board([
      U({ hand: ["Control Magic"], battlefield: ["Island", "Island", "Island", "Island"], autoPass: false }),
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        hand: ["Krosan Grip"],
        battlefield: ["Serra Angel", "Forest", "Forest", "Forest"],
      },
    ]);
    const angel = perm(s, 1, "Serra Angel");
    s = cast(s, 0, "Control Magic", { targets: { t0: [{ card: angel }] } });
    s = resolveAll(s);
    s = submit(s, 0, {
      type: "manual",
      action: { type: "move", cards: [angel], to: { zone: "battlefield", player: 0 } },
    });
    s = closeManuals(s);
    s = submit(s, 0, { type: "passPriority" });
    s = toStep(s, "main", 1);
    s = cast(s, 1, "Krosan Grip", { targets: { t0: [{ card: perm(s, 0, "Control Magic") }] } });
    s = resolveAll(s);
    const ok = s.decisions.some((d) => d.kind === "manual" && /control effect ends/.test(d.text));
    expect(ok).toBe(true);
  });

  it("CR 800.4a: a player who loses with a spell on the stack: the spell leaves the stack", () => {
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"], autoPass: false }),
      W(),
      U({ hand: ["Opt"], battlefield: ["Island"], life: 3, autoPass: false }),
    ]);
    s = submit(s, 0, { type: "passPriority" });
    s = toPriority(s, 2);
    s = cast(s, 2, "Opt");
    s = toPriority(s, 0);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 2 }] } });
    s = resolveAll(s);
    expect(s.left[2]).toMatchObject({ reason: "life" });
    expect(stackNames(s)).toEqual([]);
    expect(s.decisions.filter((d) => d.seat === 2)).toEqual([]);
  });

  it("CR 800.4a: when a player leaves, control effects they own end: a stolen creature returns to its owner", () => {
    let s = board([
      W({ battlefield: ["Serra Angel"] }),
      U({ hand: ["Control Magic"], battlefield: ["Island", "Island", "Island", "Island"], autoPass: false }),
      R(),
    ]);
    s = toStep(s, "main", 1);
    const angel = perm(s, 0, "Serra Angel");
    s = cast(s, 1, "Control Magic", { targets: { t0: [{ card: angel }] } });
    s = resolveAll(s);
    // The control change is done by hand in the Aura's entering window.
    s = submit(s, 1, {
      type: "manual",
      action: { type: "move", cards: [angel], to: { zone: "battlefield", player: 1 } },
    });
    s = closeManuals(s);
    expect(bf(s, 1)).toContain("Serra Angel");
    s = submit(s, 1, { type: "concede" });
    expect(bf(s, 0)).toContain("Serra Angel");
    expect(bf(s, 1)).toEqual([]);
  });

  it("CR 800.4a: a creature a leaving player stole from someone else's ownership leaves with... its owner keeps it", () => {
    let s = board([
      R({ hand: ["Act of Treason"], battlefield: ["Mountain", "Mountain", "Mountain"] }),
      W({ battlefield: ["Serra Angel"] }),
      U(),
    ]);
    s = cast(s, 0, "Act of Treason", { targets: { t0: [{ card: perm(s, 1, "Serra Angel") }] } });
    s = resolveAll(s);
    s = closeManuals(s);
    s = submit(s, 0, { type: "concede" });
    expect(bf(s, 1)).toContain("Serra Angel");
  });

  it("CR 800.4a, 104.3a: a player who concedes on another's turn is skipped in turn order", () => {
    let s = board([R(), W(), U({ autoPass: false })]);
    const n = s.turn?.turn.number ?? 0;
    expect(s.turn?.turn.active).toBe("p0");
    s = submit(s, 1, { type: "concede" });
    s = toStep(s, "main", 2);
    expect(s.turn?.turn.active).toBe("p2");
    expect(s.turn?.turn.number).toBe(n + 1);
  });

  it("CR 608.2b, 800.4a: a spell targeting only a player who left doesn't resolve", () => {
    let s = board([R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"], autoPass: false }), W(), U()]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = submit(s, 1, { type: "concede" });
    s = resolveAll(s);
    expect(stackNames(s)).toEqual([]);
    expect(gy(s, 0)).toContain("Lightning Bolt");
    expect(life(s, 2)).toBe(40);
  });

  it("CR 726.1: Palace Jailer makes its controller the monarch (stored), its exile is automated or by hand", () => {
    let s = board([
      W({ hand: ["Palace Jailer"], battlefield: ["Plains", "Plains", "Plains", "Plains"] }),
      R({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Palace Jailer");
    s = resolveAll(s);
    for (let i = 0; i < 6 && s.decisions.length; i++) {
      const d = s.decisions[0];
      if (!d) break;
      if (d.kind === "triggerTargets")
        s = answer(s, d, { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
      else if (d.kind === "orderTriggers") s = answer(s, d, { order: d.triggers.map((t) => t.id) });
      else if (d.kind === "manual") s = answer(s, d, { done: true });
      else s = answerEffect(s, d, { yes: true });
      s = resolveAll(s);
    }
    expect((s.runtimeData as { monarch?: string } | undefined)?.monarch).toBe("p0");
  });

  it("CR 726.2: the monarch's end-step draw is put on the stack as a reminder resolved by hand", () => {
    let s = board([
      W({ hand: ["Palace Jailer"], battlefield: ["Plains", "Plains", "Plains", "Plains"], autoPass: false }),
      R(),
    ]);
    s = cast(s, 0, "Palace Jailer");
    for (let i = 0; i < 8; i++) {
      s = resolveAll(s);
      const d = s.decisions[0];
      if (!d) break;
      if (d.kind === "manual") s = answer(s, d, { done: true });
      else if (d.kind === "effect") s = answerEffect(s, d, { yes: true });
      else if (d.kind === "orderTriggers") s = answer(s, d, { order: d.triggers.map((t) => t.id) });
      else break;
    }
    const before = hand(s, 0).length;
    s = toStep(s, "end", 0);
    s = resolveAll(s);
    const drew = hand(s, 0).length === before + 1;
    const reminded = manuals(s).some((d) => d.kind === "manual" && /726\.2/.test(d.text));
    expect(drew || reminded).toBe(true);
  });
});

describe("corpus: undo and hidden information", () => {
  it("undo (a table house rule, no CR): every player agrees and a resolved Bolt is taken back", () => {
    let s = board([R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"], autoPass: false }), W(), U()]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(37);
    let n = 0;
    while (hand(s, 0).length === 0 && n++ < 6) {
      s = submit(s, 0, { type: "requestUndo" });
      for (const p of [1, 2]) s = submit(s, p, { type: "answerUndo", accept: true });
    }
    expect(hand(s, 0)).toEqual(["Lightning Bolt"]);
    expect(life(s, 1)).toBe(40);
  });

  it("undo: one player declining keeps the game as it is; the open request blocks other intents", () => {
    let s = board([R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"], autoPass: false }), W(), U()]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = submit(s, 0, { type: "requestUndo" });
    const r = tryIntent(s, 1, { type: "passPriority" });
    expect(r.ok).toBe(false);
    s = submit(s, 1, { type: "answerUndo", accept: true });
    s = submit(s, 2, { type: "answerUndo", accept: false });
    expect(s.undoRequest).toBeNull();
    expect(stackNames(s)).toEqual(["Lightning Bolt"]);
  });

  it("CR 400.2, 401.2: a tutor's search is shown only to the searcher; the log never names the card", () => {
    let s = board([B({ hand: ["Demonic Tutor"], battlefield: ["Swamp", "Swamp"] }), U()]);
    s = cast(s, 0, "Demonic Tutor");
    s = resolveAll(s);
    const d = decision(s, "effect");
    expect(d.seat).toBe(0);
    const mine = engine.viewForSeat(s, 0).decisions.find((x) => x.id === d.id);
    const theirs = engine.viewForSeat(s, 1).decisions.find((x) => x.id === d.id);
    expect(mine?.detail).not.toBeNull();
    expect(theirs?.detail ?? null).toBeNull();
    const cands = d.kind === "effect" ? (d.prompt.candidates ?? []) : [];
    const pick =
      s.table.players[0]?.zones.library.find((c) => c.face.name === "Swamp")?.id ?? (cands[0] as number);
    s = answerEffect(s, d, { chosen: [pick] });
    expect(hand(s, 0)).toContain("Swamp");
    const v1 = engine.viewForSeat(s, 1);
    expect(v1.table.players[0]?.hand.cards).toBeNull();
    expect(v1.log.some((e) => /Swamp/.test(e.text) && /hand/.test(e.text))).toBe(false);
  });

  it("CR 400.2: each seat sees only its own hand; other hands are counts", () => {
    const s = board([R({ hand: ["Lightning Bolt", "Shock"] }), W({ hand: ["Swords to Plowshares"] })]);
    const v = engine.viewForSeat(s, 1);
    expect(v.table.players[0]?.hand.cards).toBeNull();
    expect(v.table.players[0]?.hand.count).toBe(s.table.players[0]?.zones.hand.length);
    expect(v.table.players[1]?.hand.cards?.length).toBe(s.table.players[1]?.zones.hand.length);
    expect(JSON.stringify(v)).not.toContain("Shock");
  });

  it("CR 401.2: Vampiric Tutor puts a card on top: the other seats don't learn which", () => {
    let s = board([B({ hand: ["Vampiric Tutor"], battlefield: ["Swamp"] }), U()]);
    s = cast(s, 0, "Vampiric Tutor");
    s = resolveAll(s);
    for (let i = 0; i < 4 && s.decisions.length; i++) {
      const d = s.decisions[0];
      if (!d) break;
      if (d.kind === "effect") {
        const c = d.prompt.candidates?.[0];
        s = answerEffect(s, d, c !== undefined ? { chosen: [c] } : { yes: true });
      } else s = answer(s, d, { done: true });
    }
    const v = engine.viewForSeat(s, 1);
    expect(v.table.players[0]?.library.seen ?? []).toEqual([]);
    expect(life(s, 0)).toBe(38);
  });
});
