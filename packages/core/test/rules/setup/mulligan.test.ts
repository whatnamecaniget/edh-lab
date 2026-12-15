import { describe, expect, it } from "vitest";
import {
  applySetupAction,
  createSetup,
  type GameSetup,
  replaySetup,
  type SetupAction,
  setupActor,
  setupBottomCount,
} from "../../../src/rules/setup/index.ts";
import { def, pod } from "./helpers.ts";

function make(seed: number, names?: string[], startingSeat?: number): GameSetup {
  const res = createSetup(pod(names), startingSeat === undefined ? { seed } : { seed, startingSeat });
  if (!res.ok) throw new Error(JSON.stringify(res));
  return res.state;
}

function must(state: GameSetup, action: SetupAction): GameSetup {
  const r = applySetupAction(state, action);
  if (!r.ok) throw new Error(r.error);
  return r.state;
}

const keepAll = (s: GameSetup, seats: number[]): GameSetup =>
  seats.reduce((cur, seat) => {
    const p = def(cur.players[seat]);
    const bottom = p.hand.slice(0, setupBottomCount(cur, seat)).map((c) => c.id);
    return must(cur, { type: "keep", seat, bottom });
  }, s);

describe("mulligan flow (CR 103.5)", () => {
  it("CR 103.5: decisions go in turn order starting with the starting player", () => {
    const s = make(3, undefined, 1);
    expect(s.turnOrder).toEqual([1, 2, 3, 0]);
    expect(setupActor(s)).toBe(1);
    expect(applySetupAction(s, { type: "keep", seat: 2 }).ok).toBe(false);
    const s1 = must(s, { type: "keep", seat: 1 });
    expect(setupActor(s1)).toBe(2);
  });

  it("CR 103.5: a 4-player mulligan sequence ends with every player kept before play begins", () => {
    let s = make(21, undefined, 1);
    s = must(s, { type: "keep", seat: 1 });
    s = must(s, { type: "mulligan", seat: 2 });
    s = must(s, { type: "mulligan", seat: 3 });
    s = must(s, { type: "keep", seat: 0 });
    // Round 1 closed: seats 2 and 3 redrew, everyone else untouched.
    expect(s.phase).toBe("mulligan");
    expect(s.mulligan.round).toBe(2);
    expect(s.mulligan.queue).toEqual([2, 3]);
    expect(s.players[2]?.hand).toHaveLength(7);
    expect(s.players[3]?.hand).toHaveLength(7);
    expect(setupActor(s)).toBe(2);
    // Round 2: 2 mulligans again, 3 keeps. The first mulligan was free, so 3 bottoms nothing.
    s = must(s, { type: "mulligan", seat: 2 });
    s = must(s, { type: "keep", seat: 3 });
    expect(s.players[3]?.hand).toHaveLength(7);
    expect(s.mulligan.queue).toEqual([2]);
    // Round 3: seat 2 has taken two mulligans: bottoms one.
    expect(setupBottomCount(s, 2)).toBe(1);
    expect(applySetupAction(s, { type: "keep", seat: 2 }).ok).toBe(false);
    const hand = def(s.players[2]).hand;
    const lib = def(s.players[2]).library.length;
    s = must(s, { type: "keep", seat: 2, bottom: [def(hand[3]).id] });
    expect(s.players[2]?.hand).toHaveLength(6);
    expect(s.players[2]?.library).toHaveLength(lib + 1);
    expect(s.players[2]?.library.at(-1)?.id).toBe(def(hand[3]).id);
    expect(s.phase).toBe("ready");
    expect(s.players.map((p) => p.kept)).toEqual([true, true, true, true]);
    expect(s.players.map((p) => p.mulligans)).toEqual([0, 0, 2, 1]);
    expect(setupActor(s)).toBeNull();
  });

  it("CR 103.5c: the first mulligan in a multiplayer game is free (nothing to bottom)", () => {
    let s = make(4, undefined, 0);
    s = must(s, { type: "mulligan", seat: 0 });
    s = keepAll(s, [1, 2, 3]);
    expect(setupBottomCount(s, 0)).toBe(0);
    s = must(s, { type: "keep", seat: 0 });
    expect(s.players[0]?.hand).toHaveLength(7);
  });

  it("CR 103.5: in a two-player game there is no free mulligan, so one mulligan bottoms one card", () => {
    let s = make(4, ["A", "B"], 0);
    expect(s.freeMulligans).toBe(0);
    s = must(s, { type: "mulligan", seat: 0 });
    s = must(s, { type: "keep", seat: 1 });
    expect(setupBottomCount(s, 0)).toBe(1);
    s = must(s, { type: "keep", seat: 0, bottom: [def(def(s.players[0]).hand[0]).id] });
    expect(s.players[0]?.hand).toHaveLength(6);
  });

  it("CR 103.5: a mulligan shuffles the hand into the library and draws a new seven", () => {
    let s = make(8, undefined, 0);
    const before = def(s.players[0]);
    const all = [...before.hand, ...before.library].map((c) => c.id).sort();
    s = must(s, { type: "mulligan", seat: 0 });
    s = keepAll(s, [1, 2, 3]);
    const after = def(s.players[0]);
    expect([...after.hand, ...after.library].map((c) => c.id).sort()).toEqual(all);
    expect(after.hand.map((c) => c.id)).not.toEqual(before.hand.map((c) => c.id));
    expect(after.shuffles).toBe(2);
  });

  it("CR 103.5: a player cannot take another mulligan after keeping, and cannot keep out of turn", () => {
    let s = make(8, undefined, 0);
    s = must(s, { type: "keep", seat: 0 });
    expect(applySetupAction(s, { type: "mulligan", seat: 0 }).ok).toBe(false);
    expect(applySetupAction(s, { type: "keep", seat: 3 }).ok).toBe(false);
  });

  it("CR 103.5: bottomed cards must be in hand, distinct and exactly the right number", () => {
    let s = make(8, ["A", "B"], 0);
    s = must(s, { type: "mulligan", seat: 0 });
    s = must(s, { type: "keep", seat: 1 });
    const other = def(def(s.players[1]).hand[0]).id;
    expect(applySetupAction(s, { type: "keep", seat: 0 }).ok).toBe(false);
    expect(applySetupAction(s, { type: "keep", seat: 0, bottom: [other] }).ok).toBe(false);
    const [a, b] = def(s.players[0]).hand;
    expect(applySetupAction(s, { type: "keep", seat: 0, bottom: [def(a).id, def(b).id] }).ok).toBe(false);
  });

  it("CR 103.5: mulligans stop when no cards would be left to keep", () => {
    let s = make(2, ["A", "B"], 0);
    for (let i = 0; i < 7; i++) {
      s = must(s, { type: "mulligan", seat: 0 });
      s = i === 0 ? must(s, { type: "keep", seat: 1 }) : s;
    }
    expect(s.players[0]?.mulligans).toBe(7);
    expect(applySetupAction(s, { type: "mulligan", seat: 0 }).ok).toBe(false);
    const ids = def(s.players[0]).hand.map((c) => c.id);
    s = must(s, { type: "keep", seat: 0, bottom: ids });
    expect(s.players[0]?.hand).toHaveLength(0);
  });

  it("does not change the input state", () => {
    const s = make(5);
    const copy = JSON.parse(JSON.stringify(s));
    applySetupAction(s, { type: "mulligan", seat: s.startingSeat });
    expect(s).toEqual(copy);
  });
});

describe("deterministic replay", () => {
  const actions: SetupAction[] = [
    { type: "keep", seat: 2 },
    { type: "mulligan", seat: 3 },
    { type: "mulligan", seat: 0 },
    { type: "keep", seat: 1 },
    { type: "mulligan", seat: 3 },
    { type: "keep", seat: 0 },
  ];

  it("a game replays identically from its seed and actions", () => {
    const run = (seed: number) => {
      const r = replaySetup(make(seed, undefined, 2), actions);
      if (!r.ok) throw new Error(r.error);
      return r.state;
    };
    const a = run(77);
    const b = run(77);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.players[3]?.mulligans).toBe(2);
    expect(run(78).players[3]?.hand).not.toEqual(a.players[3]?.hand);
  });

  it("restoring from JSON mid-mulligan and continuing gives the same result as continuing live", () => {
    const first = replaySetup(make(9, undefined, 2), actions.slice(0, 3));
    if (!first.ok) throw new Error(first.error);
    const restored = JSON.parse(JSON.stringify(first.state)) as GameSetup;
    const live = replaySetup(first.state, actions.slice(3));
    const resumed = replaySetup(restored, actions.slice(3));
    expect(live.ok && resumed.ok).toBe(true);
    expect(JSON.stringify(live.state)).toBe(JSON.stringify(resumed.state));
  });

  it("replay stops at the first illegal action and says where", () => {
    const r = replaySetup(make(9, undefined, 2), [
      { type: "keep", seat: 2 },
      { type: "keep", seat: 2 },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.index).toBe(1);
  });
});
