/**
 * T-184: a refusal carries the Comprehensive Rules number of the rule it breaks (the table screen shows it), for
 * the common ones: priority, timing, mana, attackers, blockers.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import { act, create, customSeat, id, keepAll, passUntil, rig, seat } from "./helpers.ts";

const four = () => create([seat(0, "Ana"), seat(1, "Ben"), seat(2, "Cy"), seat(3, "Di")]);
const err = (s: GameState, actor: number, intent: unknown) => {
  const r = engine.submit(s, intent, actor);
  if (r.ok) throw new Error("expected a refusal");
  return r.error;
};
const mainPhase = (s: GameState) => s.turn?.turn.step === "main";
const RULE = /^\d{3}\.\d+[a-z]?$/;

/** Taps one permanent by editing the state (a test set-up, not a move). */
function tapped(s: GameState, seatNo: number, cardId: number): GameState {
  const players = s.table.players.map((p) =>
    p.seat === seatNo
      ? {
          ...p,
          zones: {
            ...p.zones,
            battlefield: p.zones.battlefield.map((c) => (c.id === cardId ? { ...c, tapped: true } : c)),
          },
        }
      : p,
  );
  return { ...s, table: { ...s.table, players } };
}

describe("CR 701.23b, 701.23d: what a search must find", () => {
  const effects = { runtime: engine.effectsRuntime };
  const withRuntime = (s: GameState, actor: number, intent: unknown): GameState => {
    const r = engine.submit(s, intent, actor, effects);
    if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
    return r.state;
  };
  const search = (card: string, basics: string) => {
    let s = keepAll(create([customSeat("Meren of Clan Nel Toth", [card], basics, "Ana"), seat(1, "Ben")]));
    s = rig(s, 0, "hand", [card]);
    s = rig(s, 0, "battlefield", [basics, basics]);
    s = passUntil(s, mainPhase);
    s = withRuntime(s, 0, { type: "castSpell", card: id(s, 0, "hand", card) });
    // Everyone passes (with the effect runtime) until the spell asks something.
    for (let i = 0; i < 50 && s.decisions.length === 0 && s.turn?.priority; i++)
      s = withRuntime(s, Number(s.turn.priority.slice(1)), { type: "passPriority" });
    return s;
  };
  const prompt = (s: GameState) => {
    const d = s.decisions.find((x) => x.kind === "effect");
    if (d?.kind !== "effect") throw new Error("no effect decision");
    return d;
  };

  it('CR 701.23d: a search for "a card" (Demonic Tutor) must find one, so finding nothing is refused', () => {
    const s = search("Demonic Tutor", "Swamp");
    const d = prompt(s);
    expect(d.prompt.type).toBe("search");
    expect(d.prompt.min).toBe(1);
    expect(d.prompt.text).not.toMatch(/may find nothing/);
    const none = engine.submit(
      s,
      { type: "answerDecision", decision: d.id, answer: { effect: { chosen: [] } } },
      0,
      effects,
    );
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.error).toMatchObject({ code: "decision", cr: "701.23d" });
    const pick = (d.prompt.candidates as number[])[0] as number;
    const ok = engine.submit(
      s,
      { type: "answerDecision", decision: d.id, answer: { effect: { chosen: [pick] } } },
      0,
      effects,
    );
    expect(ok.ok).toBe(true);
  });

  it("CR 701.23b: a search for a stated quality (a basic land) may find nothing", () => {
    const s = search("Rampant Growth", "Forest");
    const d = prompt(s);
    expect(d.prompt.type).toBe("search");
    expect(d.prompt.min).toBe(0);
    const none = engine.submit(
      s,
      { type: "answerDecision", decision: d.id, answer: { effect: { chosen: [] } } },
      0,
      effects,
    );
    expect(none.ok).toBe(true);
  });
});

describe("refusals name their rule", () => {
  it("CR 117.1: acting without priority", () => {
    const s = passUntil(keepAll(four()), mainPhase);
    const e = err(s, 1, { type: "passPriority" });
    expect(e.code).toBe("no-priority");
    expect(e.cr).toMatch(RULE);
  });

  it("CR 117.1a: a sorcery cast outside your own main phase", () => {
    let s = keepAll(four());
    s = rig(s, 1, "battlefield", ["Island"]);
    s = rig(s, 1, "hand", ["Ponder"]);
    s = act(s, 1, { type: "holdPriority" });
    s = passUntil(s, (x) => x.turn?.priority === "p1");
    const e = err(s, 1, { type: "castSpell", card: id(s, 1, "hand", "Ponder") });
    expect(e.code).toBe("timing");
    expect(e.cr).toMatch(RULE);
  });

  it("CR 601.2h: a spell whose mana can't be paid", () => {
    let s = keepAll(four());
    s = rig(s, 0, "hand", ["Sol Ring"]);
    s = passUntil(s, mainPhase);
    const e = err(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Sol Ring") });
    expect(e).toMatchObject({ code: "cost", cr: "601.2h" });
  });

  const fight = () => {
    let s = keepAll(
      create(
        [
          customSeat("Ghalta, Primal Hunger", ["Grizzly Bears"], "Forest", "Ana"),
          customSeat("Akroma, Angel of Wrath", ["Grizzly Bears"], "Plains", "Ben"),
          customSeat("Meren of Clan Nel Toth", ["Typhoid Rats"], "Swamp", "Cy"),
          customSeat("Isamaru, Hound of Konda", ["White Knight"], "Plains", "Di"),
        ],
        { skipDeckValidation: true },
      ),
    );
    s = rig(s, 0, "battlefield", ["Grizzly Bears"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    return s;
  };

  it("CR 508.1a: a tapped creature can't be declared as an attacker", () => {
    let s = fight();
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareAttackers");
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    s = tapped(s, 0, bears);
    const e = err(s, 0, { type: "declareAttackers", attackers: [{ card: bears, target: { player: 1 } }] });
    expect(e.code).toBe("attack");
    expect(e.cr).toMatch(RULE);
  });

  it("CR 509.1a: a tapped creature can't be declared as a blocker", () => {
    let s = fight();
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareAttackers");
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    s = act(s, 0, { type: "declareAttackers", attackers: [{ card: bears, target: { player: 1 } }] });
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareBlockers");
    const blocker = id(s, 1, "battlefield", "Grizzly Bears");
    s = tapped(s, 1, blocker);
    const e = err(s, 1, { type: "declareBlockers", blockers: [{ card: blocker, attackers: [bears] }] });
    expect(e.code).toBe("block");
    expect(e.cr).toMatch(RULE);
  });
});
