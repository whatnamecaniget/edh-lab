/**
 * Review fixes: simultaneous losses, face-down secrecy, undo that can't freeze the table, auto-pass stops,
 * holdPriority, manual windows the player asked for, and commander damage with infect.
 */
import { describe, expect, it } from "vitest";
import type { GameSeatInput, GameState } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import { act, card, create, customSeat, id, keepAll, passUntil, rig, seat } from "./helpers.ts";

const err = (s: GameState, actor: number, intent: unknown, opts: engine.SubmitOptions = {}) => {
  const r = engine.submit(s, intent, actor, opts);
  if (r.ok) throw new Error("expected a refusal");
  return r.error;
};
const withLife = (s: GameState, lives: Record<number, number>): GameState => ({
  ...s,
  table: {
    ...s.table,
    players: s.table.players.map((p) => (p.seat in lives ? { ...p, life: lives[p.seat] as number } : p)),
  },
});
const four = (mode: engine.RuleMode = "strict") =>
  keepAll(create([seat(0, "Ana"), seat(1, "Ben"), seat(2, "Cy"), seat(3, "Di")], { ruleMode: mode }));

describe("simultaneous losses", () => {
  it("CR 104.4a: two players losing at the same time is a draw", () => {
    let s = keepAll(create([seat(0, "Ana"), seat(1, "Ben")]));
    s = withLife(s, { 0: -10, 1: -10 });
    s = act(s, 0, { type: "setAutoPass", on: true });
    expect(s.phase).toBe("ended");
    expect(s.result).toMatchObject({ winner: null });
    expect(s.left.map((l) => l?.reason)).toEqual(["life", "life"]);
    expect(s.log.at(-1)).toMatchObject({ kind: "gameOver", cr: "104.4a" });
  });

  it("CR 104.4a: all four players losing at once is a draw", () => {
    let s = four();
    s = withLife(s, { 0: 0, 1: 0, 2: 0, 3: 0 });
    s = act(s, 2, { type: "setAutoPass", on: true });
    expect(s.result).toMatchObject({ winner: null });
    expect(s.left.every((l) => l?.reason === "life")).toBe(true);
  });

  it("CR 104.2a: three of four losing at once leaves the fourth the winner", () => {
    let s = four();
    s = withLife(s, { 0: 0, 1: -3, 3: 0 });
    s = act(s, 2, { type: "setAutoPass", on: true });
    expect(s.result).toMatchObject({ winner: 2 });
  });
});

describe("face-down casting", () => {
  it("CR 708.5: while a face-down spell is paid for by hand no other seat learns its name or cost", () => {
    let s = keepAll(
      create(
        [
          customSeat("Ghalta, Primal Hunger", ["Colossal Dreadmaw"], "Forest", "Ana"),
          customSeat("Akroma, Angel of Wrath", [], "Plains", "Ben"),
          customSeat("Isamaru, Hound of Konda", [], "Plains", "Cy"),
        ],
        { skipDeckValidation: true, ruleMode: "assist" },
      ),
    );
    s = rig(s, 0, "hand", ["Colossal Dreadmaw"]);
    s = passUntil(s, (x) => x.turn?.turn.step === "main");
    const maw = id(s, 0, "hand", "Colossal Dreadmaw");
    expect(err(s, 0, { type: "castSpell", card: maw, faceDown: true })).toMatchObject({ confirmable: true });
    s = act(s, 0, { type: "castSpell", card: maw, faceDown: true, confirm: true });
    const window = s.decisions.find((d) => d.kind === "manual" && d.reason === "cost");
    expect(window).toBeDefined();
    for (const seatNo of [1, 2]) {
      const json = JSON.stringify(engine.viewForSeat(s, seatNo));
      expect(json).not.toContain("Dreadmaw");
      expect(json).not.toContain("{4}{G}{G}");
      expect(json).not.toContain("Trample");
    }
    expect(JSON.stringify(engine.viewForSeat(s, 0))).toContain("Dreadmaw");
  });
});

describe("undo requests can't freeze the table", () => {
  const requested = () => {
    let s = four();
    s = rig(s, 0, "hand", ["Forest"]);
    s = passUntil(s, (x) => x.turn?.turn.step === "main");
    s = act(s, 0, { type: "playLand", card: id(s, 0, "hand", "Forest") });
    return act(s, 0, { type: "requestUndo" });
  };

  it("while a request is open other actions are refused with a clear message", () => {
    const s = requested();
    const e = err(s, 0, { type: "passPriority" });
    expect(e.code).toBe("not-now");
    expect(e.message).toContain("answer the request");
    expect(engine.legalIntents(s, 0).undo).toMatchObject({ cancel: true });
    expect(engine.legalIntents(s, 1).undo).toMatchObject({ answer: true, cancel: false });
  });

  it("the requester can cancel it; nobody else can", () => {
    let s = requested();
    expect(err(s, 1, { type: "cancelUndo" }).code).toBe("not-yours");
    s = act(s, 0, { type: "cancelUndo" });
    expect(s.undoRequest).toBeNull();
    expect(s.table.players[0]?.zones.battlefield.some((c) => c.face.name === "Forest")).toBe(true);
    s = act(s, 0, { type: "passPriority" });
  });

  it("the host records an abstention for a seat that can't answer; guests can't", () => {
    let s = requested();
    expect(err(s, 0, { type: "abstainUndo", seat: 3 }).code).toBe("not-yours");
    expect(err(s, 0, { type: "abstainUndo", seat: 0 }, { host: true }).code).toBe("undo");
    const r = engine.submit(s, { type: "abstainUndo", seat: 3 }, 0, { host: true });
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
    expect(s.undoRequest).toBeNull();
    expect(s.log.at(-1)?.text).toContain("lapses");
  });
});

/** Plays on (everyone passes, no attacks, discards at random) until turn `last` ends; counts p1's stops. */
function stopsOf(start: GameState, last: number): number {
  let s = start;
  let stops = 0;
  for (let i = 0; i < 2000 && (s.turn?.turn.number ?? 0) <= last && s.phase === "playing"; i++) {
    const d = s.decisions[0];
    if (d?.kind === "discard") {
      const hand = s.table.players[d.seat]?.zones.hand.slice(0, d.count).map((c) => c.id) ?? [];
      s = act(s, d.seat, { type: "answerDecision", decision: d.id, answer: { cards: hand } });
      continue;
    }
    if (d) {
      s = act(s, d.seat, { type: "answerDecision", decision: d.id, answer: { done: true } });
      continue;
    }
    const a = s.turn?.awaiting;
    if (a?.kind === "declareAttackers") {
      s = act(s, Number(a.player.slice(1)), { type: "declareAttackers", attackers: [] });
      continue;
    }
    if (a?.kind === "declareBlockers") {
      s = act(s, Number(a.players[0]?.slice(1)), { type: "declareBlockers", blockers: [] });
      continue;
    }
    const p = s.turn?.priority;
    if (!p) break;
    if (p === "p1") stops++;
    s = act(s, Number(p.slice(1)), { type: "passPriority" });
  }
  return stops;
}

describe("auto-pass stops", () => {
  const boltInHand = (stops?: Partial<engine.AutoPassStops>) => {
    let s = create([seat(0, "Ana"), seat(1, "Ben"), seat(2, "Cy"), seat(3, "Di")]);
    if (stops) s = act(s, 1, { type: "setAutoPass", on: true, stops });
    s = keepAll(s);
    s = rig(s, 1, "battlefield", ["Mountain"]);
    return rig(s, 1, "hand", ["Lightning Bolt"]);
  };

  it("CR 117.3d: by default a Bolt in hand stops a player at a few points, not every step", () => {
    const quiet = stopsOf(boltInHand(), 4);
    const always = stopsOf(boltInHand({ always: true }), 4);
    expect(quiet).toBeGreaterThan(0);
    expect(quiet).toBeLessThanOrEqual(8);
    expect(always).toBeGreaterThan(2 * quiet);
  });

  it("holdPriority stops the next time the seat gets priority, once", () => {
    let s = four();
    s = act(s, 2, { type: "holdPriority" });
    expect(engine.legalIntents(s, 2).hold).toBe(false);
    s = passUntil(s, (x) => x.turn?.priority === "p2");
    expect(s.turn?.turn.active).toBe("p0");
    expect(s.holds?.[2]).toBe(false);
    s = act(s, 2, { type: "passPriority" });
    expect(s.turn?.priority).not.toBe("p2");
  });
});

describe("manual windows the player asked for", () => {
  it("strict: only your own things; another player's permanent is refused", () => {
    let s = four();
    s = rig(s, 1, "battlefield", ["Island"]);
    s = act(s, 0, { type: "requestManual" });
    const island = id(s, 1, "battlefield", "Island");
    const e = err(s, 0, {
      type: "manual",
      action: { type: "move", cards: [island], to: { zone: "graveyard" } },
    });
    expect(e.code).toBe("not-yours");
    s = act(s, 0, { type: "manual", action: { type: "life", delta: -2 } });
    expect(s.table.players[0]?.life).toBe(38);
  });

  it("assist: touching another player's things is a confirmable override", () => {
    let s = four("assist");
    s = rig(s, 1, "battlefield", ["Island"]);
    s = act(s, 0, { type: "requestManual" });
    const island = id(s, 1, "battlefield", "Island");
    const move = { type: "manual", action: { type: "move", cards: [island], to: { zone: "graveyard" } } };
    expect(err(s, 0, move)).toMatchObject({ code: "not-yours", confirmable: true });
    s = act(s, 0, { ...move, confirm: true });
    expect(s.table.players[1]?.zones.graveyard.some((c) => c.face.name === "Island")).toBe(true);
    expect(s.log.some((e) => e.override && e.kind === "override")).toBe(true);
  });
});

describe("commander damage with infect", () => {
  it("CR 903.10a, 702.90b: a commander's infect damage gives poison and still counts as commander damage", () => {
    const toxic = {
      ...card("Isamaru, Hound of Konda"),
      oid: "fx-infect-isamaru",
      text: "Infect",
      kw: ["Infect"],
    };
    const infectSeat: GameSeatInput = {
      name: "Ana",
      commanders: [{ card: toxic }],
      cards: Array.from({ length: 99 }, () => ({ card: card("Plains") })),
    };
    let s = keepAll(
      create([infectSeat, customSeat("Akroma, Angel of Wrath", [], "Plains", "Ben")], {
        skipDeckValidation: true,
      }),
    );
    s = rig(s, 0, "battlefield", ["Isamaru, Hound of Konda"]);
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareAttackers");
    const dog = id(s, 0, "battlefield", "Isamaru, Hound of Konda");
    s = act(s, 0, { type: "declareAttackers", attackers: [{ card: dog, target: { player: 1 } }] });
    s = passUntil(s, (x) => x.turn?.turn.step === "end" || x.turn?.turn.active !== "p0", 30);
    const ben = s.table.players[1];
    expect(ben?.counters.poison).toBe(2);
    expect(ben?.commanderDamage[0]?.[0]).toBe(2);
    expect(ben?.life).toBe(40);
  });
});
