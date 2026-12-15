import { describe, expect, it } from "vitest";
import type { NewStackObject, PlayerId, TurnEvent, TurnState } from "../../../src/rules/turn/index.ts";
import {
  activateAbility,
  addExtraTurn,
  apnapOrder,
  castSpell,
  declareAttackers,
  eliminatePlayer,
  livingPlayers,
  passPriority,
  queueTriggers,
  whoActs,
} from "../../../src/rules/turn/index.ts";
import { game, passRound, passUntil } from "./helpers.ts";

const spell = (controller: PlayerId, name: string): NewStackObject => ({
  kind: "spell",
  controller,
  source: `${controller}-${name}`,
  name,
  targets: [],
});
const turnStarts = (events: readonly TurnEvent[]) =>
  events.flatMap((e) => (e.type === "turnStart" ? [e.player] : []));

describe("four-player pod", () => {
  it("CR 101.4: a full round goes clockwise A, B, C, D and back to A with every step in each turn", () => {
    const start = game();
    const r = passUntil(start.state, "upkeep", "A");
    expect([...turnStarts(start.events), ...turnStarts(r.events)]).toEqual(["A", "B", "C", "D", "A"]);
    expect(r.state.turn.number).toBe(5);
    expect(r.state.turnsTaken).toEqual({ A: 2, B: 1, C: 1, D: 1 });
    // Each of B, C, D drew in their first turn (CR 103.8c), as did A on turn 1.
    expect(r.events.filter((e) => e.type === "draw").map((e) => e.type === "draw" && e.player)).toEqual([
      "A",
      "B",
      "C",
      "D",
    ]);
  });

  it("CR 101.4: APNAP order starts at the active player and goes clockwise", () => {
    const s = passUntil(game().state, "upkeep", "C").state;
    expect(apnapOrder(s)).toEqual(["C", "D", "A", "B"]);
  });

  it("CR 800.4a: a player eliminated mid-turn loses their spells on the stack and is skipped from then on", () => {
    // B's turn, B casts a sorcery; C responds with an instant; then C loses (say, to commander damage).
    let s = passUntil(game().state, "main", "B").state;
    s = castSpell(s, "B", { speed: "sorcery" }, spell("B", "Blasphemous Act")).state;
    s = passPriority(s, "B").state;
    s = castSpell(s, "C", { speed: "instant" }, spell("C", "Swan Song")).state;
    s = addExtraTurn(s, "C");
    s = queueTriggers(s, [{ controller: "C", source: "c", name: "C trigger" }]).state;
    const r = eliminatePlayer(s, "C");
    expect(r.events).toContainEqual({ type: "playerLeft", player: "C" });
    expect(r.events).toContainEqual({
      type: "removedFromStack",
      object: expect.objectContaining({ name: "Swan Song" }),
      reason: "playerLeft",
      fate: "leftGame",
    });
    expect(r.state.stack.map((o) => o.name)).toEqual(["Blasphemous Act"]);
    expect(r.state.pendingTriggers).toEqual([]);
    expect(r.state.extraTurns).toEqual([]);
    expect(r.state.priority).toBe("D");
    expect(livingPlayers(r.state)).toEqual(["A", "B", "D"]);
    // Priority now skips C: D, A, B pass and the sorcery resolves.
    let t = passPriority(r.state, "D").state;
    expect(t.priority).toBe("A");
    t = passPriority(t, "A").state;
    expect(t.priority).toBe("B");
    const res = passPriority(t, "B");
    expect(res.events.some((e) => e.type === "resolve")).toBe(true);
    // The turn after B's is D's.
    const next = passUntil(res.state, "upkeep");
    expect(next.state.turn.active).toBe("D");
    expect(turnStarts(next.events)).toEqual(["D"]);
  });

  it("CR 800.4a: when the player holding priority leaves, the next player gets it and the passes start over", () => {
    let s = passUntil(game().state, "main", "B").state;
    s = castSpell(s, "B", { speed: "sorcery" }, spell("B", "Cultivate")).state;
    for (const p of ["B", "C", "D"]) s = passPriority(s, p).state;
    expect(s.priority).toBe("A");
    const r = eliminatePlayer(s, "A");
    expect(r.events.some((e) => e.type === "resolve")).toBe(false);
    expect(r.events).toContainEqual({ type: "priority", player: "B" });
    expect(r.state.priority).toBe("B");
    expect(r.state.passed).toEqual([]);
    expect(r.state.stack.map((o) => o.name)).toEqual(["Cultivate"]);
    // B, C and D must pass again before Cultivate resolves.
    let t = passPriority(r.state, "B").state;
    t = passPriority(t, "C").state;
    expect(passPriority(t, "D").events.some((e) => e.type === "resolve")).toBe(true);
  });

  it("CR 800.4a: a leaving player's abilities cease to exist and spells they control but don't own are exiled", () => {
    let s = passUntil(game().state, "main", "A").state;
    s = castSpell(s, "A", { speed: "instant" }, spell("A", "Stolen Bolt"), { owner: "B" }).state;
    s = activateAbility(
      s,
      "A",
      { speed: "instant", source: "jace" },
      {
        kind: "ability",
        controller: "A",
        source: "jace",
        name: "Unsummon ability",
        targets: [],
      },
    ).state;
    s = castSpell(s, "A", { speed: "instant" }, spell("A", "Own Bolt")).state;
    const fates = eliminatePlayer(s, "A").events.flatMap((e) =>
      e.type === "removedFromStack" ? [[e.object.name, e.fate]] : [],
    );
    expect(fates).toEqual([
      ["Stolen Bolt", "exiled"],
      ["Unsummon ability", "ceasedToExist"],
      ["Own Bolt", "leftGame"],
    ]);
  });

  it("CR 800.4j: when the active player leaves during their own turn the turn finishes without them", () => {
    let s = passUntil(game().state, "main", "B").state;
    const r = eliminatePlayer(s, "B");
    s = r.state;
    expect(s.turn.active).toBe("B");
    expect(s.priority).toBe("C");
    expect(apnapOrder(s)).toEqual(["C", "D", "A"]);
    const rest = passUntil(s, "upkeep");
    expect(rest.state.turn.active).toBe("C");
    // No combat declaration is awaited from a player who left: the attack step passes with no attackers.
    expect(rest.events.some((e) => e.type === "attackersDeclared")).toBe(false);
    expect(whoActs(rest.state)).toEqual({ kind: "priority", player: "C" });
  });

  it("CR 800.4a: a defending player who leaves mid-combat is no longer asked to block", () => {
    let s = passUntil(game().state, "declareAttackers", "A").state;
    s = declareAttackers(s, "A", { defenders: ["B", "C"] }).state;
    s = passRound(s).state;
    expect(s.awaiting).toEqual({ kind: "declareBlockers", players: ["B", "C"] });
    const r = eliminatePlayer(s, "B");
    expect(r.state.awaiting).toEqual({ kind: "declareBlockers", players: ["C"] });
    expect(r.state.turn.combat?.defenders).toEqual(["C"]);
  });

  it("CR 800.4d: a trigger controlled by a player who has left is never put on the stack", () => {
    let s = passUntil(game().state, "main", "A").state;
    s = eliminatePlayer(s, "C").state;
    s = queueTriggers(s, [
      { controller: "C", source: "c", name: "Gone" },
      { controller: "B", source: "b", name: "Here" },
    ]).state;
    expect(s.pendingTriggers.map((t) => t.name)).toEqual(["Here"]);
    // A single trigger needs no ordering: the engine just stacks it.
    expect(whoActs(s)).toEqual({ kind: "stackTriggers" });
  });

  it("CR 800.4k: an extra turn of a player who left doesn't begin", () => {
    let s = game().state;
    s = addExtraTurn(s, "C");
    s = eliminatePlayer(s, "C").state;
    s = passUntil(s, "upkeep").state;
    expect(s.turn.active).toBe("B");
    expect(s.turn.extra).toBe(false);
  });

  it("CR 104.2a: the last player left in the game wins", () => {
    let s: TurnState = game().state;
    s = eliminatePlayer(s, "B").state;
    s = eliminatePlayer(s, "C").state;
    const r = eliminatePlayer(s, "A");
    expect(r.state.gameOver).toBe(true);
    expect(r.state.winner).toBe("D");
    expect(r.events).toContainEqual({ type: "gameOver", winner: "D" });
    expect(r.state.priority).toBeNull();
    expect(whoActs(r.state)).toEqual({ kind: "gameOver", winner: "D" });
    expect(() => passPriority(r.state, "D")).toThrow(/over/);
  });
});
