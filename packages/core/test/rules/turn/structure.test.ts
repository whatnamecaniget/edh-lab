import { describe, expect, it } from "vitest";
import {
  addExtraPhases,
  addExtraTurn,
  addMana,
  addSkip,
  advanceStep,
  createTurnState,
  currentStep,
  declareAttackers,
  declareBlockers,
  finishCleanup,
  manaPool,
  markAttacking,
  passPriority,
  queueTriggers,
  setManaRetention,
  setMaxHandSize,
  spendMana,
  stackPendingTriggers,
  startGame,
} from "../../../src/rules/turn/index.ts";
import { autoGate, FOUR, game, nextTurnStep, passRound, passUntil, steps } from "./helpers.ts";

const FULL_TURN_NO_ATTACK = [
  "untap",
  "upkeep",
  "draw",
  "main",
  "beginCombat",
  "declareAttackers",
  "endCombat",
  "main",
  "end",
  "cleanup",
];

describe("turn structure", () => {
  it("CR 500.1: a turn runs beginning, precombat main, combat, postcombat main, ending, in order", () => {
    const start = game(["A", "B"]);
    const rest = passUntil(start.state, "upkeep", "B");
    const all = [...steps(start.events), ...steps(rest.events)];
    // A's whole turn 1 (the starting player skips its draw in two-player, CR 103.8a), then B's untap + upkeep.
    expect(all).toEqual([...FULL_TURN_NO_ATTACK.filter((s) => s !== "draw"), "untap", "upkeep"]);
  });

  it("CR 502.4: nobody gets priority in the untap step; the active player gets it in upkeep", () => {
    const { state, events } = game();
    const types = events.map((e) => e.type);
    expect(types.indexOf("untap")).toBeLessThan(types.indexOf("priority"));
    expect(state.turn.step).toBe("upkeep");
    expect(state.priority).toBe("A");
    expect(events.filter((e) => e.type === "priority")).toHaveLength(1);
  });

  it("CR 103.8a: in a two-player game the starting player skips the draw of their first turn only", () => {
    const { state } = game(["A", "B"]);
    const upkeepEnds = passRound(state);
    expect(upkeepEnds.events).toContainEqual({ type: "skipped", what: "draw", player: "A", rule: "103.8a" });
    expect(upkeepEnds.state.turn.step).toBe("main");
    const toB = passUntil(state, "draw", "B");
    expect(toB.events).toContainEqual({ type: "draw", player: "B" });
    const backToA = passUntil(toB.state, "draw", "A");
    expect(backToA.events).toContainEqual({ type: "draw", player: "A" });
  });

  it("CR 103.8c: in a multiplayer (Commander) game nobody skips the first draw", () => {
    const { state } = game();
    const r = passUntil(state, "main", "A");
    expect(r.events).toContainEqual({ type: "draw", player: "A" });
    expect(r.events.some((e) => e.type === "skipped")).toBe(false);
  });

  it("CR 103.8c: a pod can opt into the starting player skipping the first draw as a house rule", () => {
    const s = createTurnState({ seats: FOUR, startingPlayer: "A", firstDraw: "startingPlayerSkips" });
    const r = passRound(startGame(s).state);
    expect(r.events).toContainEqual({ type: "skipped", what: "draw", player: "A", rule: "house" });
  });

  it("CR 103.1: with no starting player given, a seeded random choice picks one, deterministically", () => {
    const a = createTurnState({ seats: FOUR, seed: 7 });
    const b = createTurnState({ seats: FOUR, seed: 7 });
    expect(a.startingPlayer).toBe(b.startingPlayer);
    expect(FOUR).toContain(a.startingPlayer);
    const picks = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((seed) => createTurnState({ seats: FOUR, seed }).startingPlayer),
    );
    expect(picks.size).toBeGreaterThan(1);
  });

  it("CR 505.1a: only the first main phase of the turn is the precombat main phase", () => {
    const { state } = game();
    const r = passUntil(state, "end", "A");
    const mains = r.events.flatMap((e) =>
      e.type === "stepStart" && e.step === "main" ? [e.precombatMain] : [],
    );
    expect(mains).toEqual([true, false]);
  });

  it("CR 500.2: a step with priority ends only when all players pass in succession with an empty stack", () => {
    const { state } = game();
    let s = state;
    for (const p of ["A", "B", "C"]) {
      const r = passPriority(s, p);
      expect(s.turn.step).toBe("upkeep");
      expect(r.events).toEqual([{ type: "priority", player: FOUR[FOUR.indexOf(p as "A") + 1] }]);
      s = r.state;
    }
    const last = passPriority(s, "D");
    expect(last.state.turn.step).toBe("draw");
    expect(last.events.map((e) => e.type)).toContain("stepEnd");
  });

  it("CR 117.3d: passing hands priority to the next player in turn order, wrapping past the last seat", () => {
    const s = createTurnState({ seats: FOUR, startingPlayer: "C" });
    const r = startGame(s);
    expect(r.state.priority).toBe("C");
    const r1 = passPriority(r.state, "C");
    expect(r1.state.priority).toBe("D");
    const r2 = passPriority(r1.state, "D");
    expect(r2.state.priority).toBe("A");
  });

  it("CR 117.1: only the player with priority may pass", () => {
    const { state } = game();
    expect(() => passPriority(state, "B")).toThrow(/priority/);
  });

  it("CR 500.5: mana pools empty as each step ends", () => {
    const { state } = game();
    const withMana = addMana(state, "B", { G: 2, C: 1 });
    const r = passRound(withMana);
    expect(r.events).toContainEqual({
      type: "manaEmptied",
      player: "B",
      lost: { W: 0, U: 0, B: 0, R: 0, G: 2, C: 1 },
    });
    expect(manaPool(r.state, "B")).toEqual({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
  });

  it("CR 106.4: mana is added to and spent from a pool; overspending is refused", () => {
    let s = addMana(game().state, "A", { U: 2 });
    s = spendMana(s, "A", { U: 1 });
    expect(manaPool(s, "A").U).toBe(1);
    expect(() => spendMana(s, "A", { U: 2 })).toThrow(/mana pool/);
  });

  it("CR 500.5: retention effects (Omnath keeps green, Upwelling keeps all) stop the matching mana emptying", () => {
    let s = game().state;
    s = addMana(s, "B", { G: 2, R: 1 });
    s = setManaRetention(s, "B", "G");
    const r = passRound(s);
    expect(manaPool(r.state, "B")).toEqual({ W: 0, U: 0, B: 0, R: 0, G: 2, C: 0 });
    expect(r.events).toContainEqual({
      type: "manaEmptied",
      player: "B",
      lost: { W: 0, U: 0, B: 0, R: 1, G: 0, C: 0 },
    });
  });
});

describe("combat steps", () => {
  const toAttack = () => passUntil(game().state, "declareAttackers", "A").state;

  it("CR 508.1: declare attackers waits for the active player's declaration before anyone gets priority", () => {
    const s = toAttack();
    expect(s.awaiting).toEqual({ kind: "declareAttackers", player: "A" });
    expect(s.priority).toBeNull();
    expect(() => passPriority(s, "A")).toThrow();
    expect(() => declareAttackers(s, "B", { defenders: [] })).toThrow(/active player/);
  });

  it("CR 508.8: with no attackers the declare blockers and combat damage steps are skipped", () => {
    const s = toAttack();
    const r = declareAttackers(s, "A", { defenders: [] });
    expect(r.state.priority).toBe("A");
    const next = passRound(r.state);
    expect(next.state.turn.step).toBe("endCombat");
  });

  it("CR 506.2: in Commander the active player may attack several opponents; each is a defending player", () => {
    const s = toAttack();
    const r = declareAttackers(s, "A", { defenders: ["C", "B"] });
    expect(r.state.turn.combat?.defenders).toEqual(["B", "C"]);
    expect(() => declareAttackers(s, "A", { defenders: ["A"] })).toThrow(/opponent/);
  });

  it("CR 509.1, 101.4: several defending players declare blockers one by one in APNAP order", () => {
    const s = toAttack();
    const atk = passRound(declareAttackers(s, "A", { defenders: ["D", "B"] }).state).state;
    expect(atk.turn.step).toBe("declareBlockers");
    expect(atk.awaiting).toEqual({ kind: "declareBlockers", players: ["B", "D"] });
    expect(() => declareBlockers(atk, "D")).toThrow(/B/);
    const b = declareBlockers(atk, "B");
    expect(b.state.awaiting).toEqual({ kind: "declareBlockers", players: ["D"] });
    const d = declareBlockers(b.state, "D");
    expect(d.state.awaiting).toBeNull();
    expect(d.state.priority).toBe("A");
    const dmg = passRound(d.state);
    expect(dmg.state.turn.step).toBe("combatDamage");
    expect(dmg.events).toContainEqual({ type: "combatDamage", firstStrike: false });
  });

  it("CR 510.4: first strike adds a first combat damage step before the regular one", () => {
    const s = toAttack();
    const atk = passRound(declareAttackers(s, "A", { defenders: ["B"] }, { firstStrike: true }).state).state;
    const blk = declareBlockers(atk, "B").state;
    const first = passRound(blk);
    expect(first.state.turn.step).toBe("firstStrikeDamage");
    expect(first.events).toContainEqual({ type: "combatDamage", firstStrike: true });
    const regular = passRound(first.state);
    expect(regular.state.turn.step).toBe("combatDamage");
    const end = passRound(regular.state);
    expect(end.state.turn.step).toBe("endCombat");
    const out = passRound(end.state);
    expect(out.events).toContainEqual({ type: "combatEnd" });
    expect(out.state.turn.combat).toBeNull();
  });

  it("CR 508.8: creatures put onto the battlefield attacking still get a combat damage step", () => {
    const s = toAttack();
    let r = declareAttackers(s, "A", { defenders: [] }).state;
    r = markAttacking(r, ["C"]);
    const next = passRound(r);
    expect(next.state.turn.step).toBe("declareBlockers");
    expect(next.state.awaiting).toEqual({ kind: "declareBlockers", players: ["C"] });
  });

  it("CR 510.4: a blocker with first strike also creates the first-strike step", () => {
    const s = toAttack();
    const atk = passRound(declareAttackers(s, "A", { defenders: ["B"] }).state).state;
    const blk = declareBlockers(atk, "B", { firstStrike: true }).state;
    expect(passRound(blk).state.turn.step).toBe("firstStrikeDamage");
  });
});

describe("cleanup", () => {
  const toCleanup = () => passUntil(game().state, "end", "A").state;

  it("CR 514.1: the active player discards down to maximum hand size seven", () => {
    const s = toCleanup();
    const r = passRound(s, { handSizes: { A: 9, B: 12 } });
    expect(r.state.turn.step).toBe("cleanup");
    expect(r.state.awaiting).toEqual({ kind: "cleanup", player: "A", maxHandSize: 7, discard: 2 });
    expect(r.state.priority).toBeNull();
  });

  it("CR 402.2: no maximum hand size (Reliquary Tower) means no cleanup discard", () => {
    const s = setMaxHandSize(toCleanup(), "A", null);
    const r = passRound(s, { handSizes: { A: 12 } });
    expect(r.state.awaiting).toEqual({ kind: "cleanup", player: "A", maxHandSize: null, discard: 0 });
  });

  it("CR 514.2, 514.3: cleanup removes damage, then the turn passes with nobody getting priority", () => {
    const s = passRound(toCleanup(), { handSizes: { A: 3 } }).state;
    const r = finishCleanup(s, {});
    expect(r.events[0]).toEqual({ type: "cleanupDamage", cleanup: 1 });
    expect(
      r.events.filter((e) => e.type === "priority").map((e) => e.type === "priority" && e.player),
    ).toEqual(["B"]);
    expect(r.state.turn.active).toBe("B");
    expect(r.state.turn.step).toBe("upkeep");
  });

  it("CR 514.3a: triggers during cleanup give priority, then another cleanup step follows", () => {
    const s = passRound(toCleanup(), { handSizes: { A: 8 } }).state;
    // Discarding to hand size triggered Waste Not-style; the engine queues it before finishing cleanup.
    const q = queueTriggers(s, [{ controller: "A", source: "waste-not", name: "Waste Not" }]).state;
    const r = finishCleanup(q, {});
    expect(r.state.turn.step).toBe("cleanup");
    expect(r.state.priority).toBe("A");
    const stacked = stackPendingTriggers(r.state).state;
    expect(stacked.stack).toHaveLength(1);
    const resolved = passRound(stacked).state;
    expect(resolved.stack).toHaveLength(0);
    const second = passRound(resolved, { handSizes: { A: 7 } });
    expect(second.state.turn.step).toBe("cleanup");
    expect(second.state.awaiting).toMatchObject({ kind: "cleanup", player: "A" });
    expect(second.events).toContainEqual({
      type: "stepStart",
      phase: "ending",
      step: "cleanup",
      player: "A",
    });
    const done = finishCleanup(second.state, {});
    expect(done.events).toContainEqual({ type: "cleanupDamage", cleanup: 2 });
    expect(done.state.turn.active).toBe("B");
  });

  it("CR 514.3a: state-based actions performed in cleanup also open a priority window", () => {
    const s = passRound(toCleanup(), { handSizes: { A: 1 } }).state;
    const r = finishCleanup(s, { stateBasedActions: true });
    expect(r.state.turn.step).toBe("cleanup");
    expect(r.state.priority).toBe("A");
  });
});

describe("extra turns, extra phases and skips", () => {
  it("CR 500.7: extra turns are taken after this one, most recently created first; then turn order resumes", () => {
    let s = game().state;
    s = addExtraTurn(s, "A", "Time Warp");
    s = addExtraTurn(s, "C", "Temporal Manipulation");
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      s = passUntil(s, "upkeep").state;
      order.push(`${s.turn.active}${s.turn.extra ? "*" : ""}`);
    }
    expect(order).toEqual(["C*", "A*", "B", "C"]);
  });

  it("CR 500.8: an additional combat phase followed by an additional main phase comes right after this main phase", () => {
    let s = passUntil(game().state, "main", "A").state;
    s = addExtraPhases(s, ["combat", "main"]);
    expect(s.turn.phases).toEqual(["beginning", "main", "combat", "main", "combat", "main", "ending"]);
    const r = passUntil(s, "end", "A");
    expect(steps(r.events).filter((x) => x === "beginCombat")).toHaveLength(2);
  });

  it("CR 500.11: skip your next untap step skips exactly one untap step", () => {
    let s = game().state;
    s = addSkip(s, { player: "B", what: "untap", uses: 1 });
    const r = passUntil(s, "upkeep", "B");
    expect(r.events).toContainEqual({ type: "skipped", what: "untap", player: "B", rule: "500.11" });
    expect(r.events.some((e) => e.type === "untap" && e.player === "B")).toBe(false);
    const r2 = passUntil(r.state, "upkeep", "B");
    expect(r2.events).toContainEqual({ type: "untap", player: "B" });
  });

  it("CR 500.11: an always-on draw skip (Necropotence) skips every draw step of that player", () => {
    let s = game().state;
    s = addSkip(s, { player: "A", what: "draw", uses: "always", source: "Necropotence" });
    const r = passUntil(s, "main", "A");
    expect(r.events.some((e) => e.type === "draw")).toBe(false);
    const r2 = nextTurnStep(r.state, "A", "main");
    expect(r2.events.some((e) => e.type === "draw" && e.player === "A")).toBe(false);
    expect(r2.events.some((e) => e.type === "draw" && e.player === "B")).toBe(true);
  });

  it("CR 500.11: a skipped turn passes straight to the next player", () => {
    let s = game().state;
    s = addSkip(s, { player: "B", what: "turn", uses: 1 });
    s = passUntil(s, "upkeep").state;
    expect(s.turn.active).toBe("C");
  });

  it("CR 500.11: skipping a combat phase skips all its steps", () => {
    let s = game().state;
    s = addSkip(s, { player: "A", what: "combat", uses: 1 });
    const r = passUntil(s, "end", "A");
    expect(steps(r.events)).not.toContain("beginCombat");
    expect(r.events).toContainEqual({ type: "skipped", what: "combat", player: "A", rule: "500.11" });
  });

  it("CR 500.7: extra turns given to several players at once are added in APNAP order, so the last added goes first", () => {
    let s = passUntil(game().state, "upkeep", "B").state;
    s = addExtraTurn(s, ["A", "C", "D"]);
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      s = passUntil(s, "upkeep").state;
      order.push(s.turn.active);
    }
    // Added in APNAP order from B: C, D, A; taken most recent first: A, D, C; then C's natural turn.
    expect(order).toEqual(["A", "D", "C", "C"]);
  });

  it("CR 500.2: advanceStep ends a step on demand, but never with objects on the stack or triggers waiting", () => {
    const s = game().state;
    const r = advanceStep(s);
    expect(currentStep(r.state).step).toBe("draw");
    const withTrigger = queueTriggers(s, [{ controller: "B", source: "x", name: "X" }]).state;
    expect(() => advanceStep(withTrigger)).toThrow(/117.5/);
  });
});

describe("serialisation", () => {
  it("CR 500.1: the state survives a JSON round trip mid-game and keeps playing identically", () => {
    let s = passUntil(game().state, "declareAttackers", "A").state;
    s = declareAttackers(s, "A", { defenders: ["B"] }).state;
    const copy = JSON.parse(JSON.stringify(s));
    expect(copy).toEqual(s);
    expect(passRound(copy)).toEqual(passRound(s));
    expect(autoGate(s)).toBeNull();
  });
});
