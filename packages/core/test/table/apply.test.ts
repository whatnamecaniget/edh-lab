import { describe, expect, it } from "vitest";
import { createRng, type Rng } from "../../src/sim/rng.ts";
import { apply } from "../../src/table/apply.ts";
import { UNDO_LIMIT } from "../../src/table/state.ts";
import { TABLE_ERRORS, type TableAction, type TableState } from "../../src/table/types.ts";
import { cardOf, deepFreeze, first, nth, ok, refused, table } from "./fixtures.ts";

const names = (cards: readonly { face: { name: string } }[]) => cards.map((c) => c.face.name);

describe("apply: determinism", () => {
  it("the same seed and actions give the same state", () => {
    const script: [TableAction, number][] = [
      [{ type: "mulligan" }, 0],
      [{ type: "shuffle" }, 1],
      [{ type: "passTurn" }, 0],
      [{ type: "draw", count: 3 }, 0],
    ];
    const run = (seed: number) => script.reduce((s, [a, actor]) => ok(s, a, actor), table(2, seed));
    expect(run(42)).toEqual(run(42));
    expect(names(nth(run(42).players, 0).zones.library)).not.toEqual(
      names(nth(run(43).players, 0).zones.library),
    );
  });

  it("never changes the state it is given", () => {
    const s = deepFreeze(table(2));
    const copy = structuredClone(s);
    const hand = nth(s.players, 0).zones.hand;
    const s2 = ok(
      s,
      { type: "move", cards: [nth(hand, 0).id, nth(hand, 1).id], to: { zone: "battlefield" } },
      0,
    );
    deepFreeze(s2);
    const bf = nth(s2.players, 0).zones.battlefield;
    ok(s2, { type: "tap", cards: [nth(bf, 0).id], tapped: true }, 0);
    ok(s2, { type: "attach", card: nth(bf, 1).id, to: nth(bf, 0).id }, 0);
    ok(s2, { type: "counter", target: { card: nth(bf, 0).id }, kind: "charge", delta: 1 }, 0);
    ok(s2, { type: "commanderDamage", from: 1, commander: 0, delta: 3 }, 0);
    ok(s2, { type: "mulligan" }, 1);
    ok(s2, { type: "move", cards: [nth(bf, 0).id], to: { zone: "graveyard" } }, 0);
    ok(s2, { type: "undo" }, 0);
    expect(s).toEqual(copy);
  });

  it("a shuffle changes the order, and undoing then shuffling again gives the same order", () => {
    const s = table(2, 7);
    const once = ok(s, { type: "shuffle" }, 0);
    expect(names(nth(once.players, 0).zones.library)).not.toEqual(names(nth(s.players, 0).zones.library));
    const back = ok(once, { type: "undo" }, 0, true);
    // Undo restores everything but nextId (ids only grow); a shuffle again gives the same order, new ids.
    expect({ ...back, nextId: 0 }).toEqual({ ...s, nextId: 0 });
    const again = ok(back, { type: "shuffle" }, 0);
    expect(names(nth(again.players, 0).zones.library)).toEqual(names(nth(once.players, 0).zones.library));
  });
});

describe("apply: who may act", () => {
  const s0 = table(3);
  // Seat 1 has one permanent out, so other seats can see it.
  const s = ok(
    s0,
    { type: "move", cards: [nth(nth(s0.players, 1).zones.hand, 0).id], to: { zone: "battlefield" } },
    1,
  );
  const theirs = nth(nth(s.players, 1).zones.battlefield, 0).id;
  const cases: TableAction[] = [
    { type: "move", cards: [theirs], to: { zone: "graveyard" } },
    { type: "draw", player: 1 },
    { type: "shuffle", player: 1 },
    { type: "look", player: 1, count: "all" },
    { type: "mulligan", player: 1 },
    { type: "life", player: 1, delta: -3 },
    { type: "commanderDamage", player: 1, from: 0, commander: 0, delta: 5 },
    { type: "tax", player: 1, commander: 0, delta: 1 },
    { type: "counter", target: { player: 1 }, kind: "poison", delta: 1 },
    { type: "token", player: 1, face: { oracleId: "x", name: "Soldier" } },
    { type: "move", cards: { library: 1, count: 2 }, to: { zone: "exile" } },
  ];
  it.each(cases.map((a) => [a.type, a] as const))("%s on another player needs allowed", (_t, a) => {
    expect(refused(s, a, 0)).toBe("not-yours");
    expect(apply(s, a, 0, { allowed: true }).ok).toBe(true);
  });

  it("tap, counters, attach and face on another player's permanents need allowed", () => {
    const s1 = ok(s, { type: "move", cards: [theirs], to: { zone: "battlefield" } }, 1);
    const perm = nth(nth(s1.players, 1).zones.battlefield, 0).id;
    const mine = nth(nth(s1.players, 0).zones.hand, 0).id;
    const s2 = ok(s1, { type: "move", cards: [mine], to: { zone: "battlefield" } }, 0);
    const own = nth(nth(s2.players, 0).zones.battlefield, 0).id;
    for (const a of [
      { type: "tap", cards: [perm], tapped: true },
      { type: "face", cards: [perm], faceDown: true },
      { type: "counter", target: { card: perm }, kind: "-1/-1", delta: 1 },
      { type: "attach", card: perm, to: own },
      { type: "move", cards: [perm], to: { zone: "battlefield", player: 0 } },
    ] as TableAction[]) {
      expect(refused(s2, a, 0)).toBe("not-yours");
      expect(apply(s2, a, 0, { allowed: true }).ok).toBe(true);
    }
    // Attaching your own Aura to their creature only touches your card.
    expect(apply(s2, { type: "attach", card: own, to: perm }, 0).ok).toBe(true);
  });

  it("control decides on the battlefield, ownership elsewhere", () => {
    let s1 = ok(s, { type: "move", cards: [theirs], to: { zone: "battlefield", player: 0 } }, 1);
    const stolen = nth(nth(s1.players, 0).zones.battlefield, 0);
    expect(stolen).toMatchObject({ owner: 1, controller: 0 });
    s1 = ok(s1, { type: "tap", cards: [stolen.id], tapped: true }, 0);
    expect(refused(s1, { type: "tap", cards: [stolen.id], tapped: false }, 1)).toBe("not-yours");
  });

  it("only the active player passes the turn; spectators cannot act", () => {
    expect(refused(s, { type: "passTurn" }, 1)).toBe("not-your-turn");
    expect(refused(s, { type: "passTurn" }, 3)).toBe("not-seated");
    expect(refused(s, { type: "passTurn" }, -1)).toBe("not-seated");
    expect(apply(s, { type: "passTurn" }, 1, { allowed: true }).ok).toBe(true);
  });

  it("a library card moves by id only while its owner is looking at it; otherwise it does not exist", () => {
    const top = nth(nth(s.players, 0).zones.library, 0).id;
    expect(refused(s, { type: "move", cards: [top], to: { zone: "hand" } }, 0)).toBe("no-card");
    const looking = ok(s, { type: "look", count: "all" }, 0);
    // The look handed out fresh ids: the old one is gone, the card is found under its new id.
    expect(refused(looking, { type: "move", cards: [top], to: { zone: "hand" } }, 0)).toBe("no-card");
    const topNow = nth(nth(looking.players, 0).zones.library, 0).id;
    const moved = ok(looking, { type: "move", cards: [topNow], to: { zone: "hand" } }, 0);
    expect(nth(nth(moved.players, 0).zones.hand, -1).face).toEqual(
      nth(nth(s.players, 0).zones.library, 0).face,
    );
    // A shuffle ends the look.
    const shuffled = ok(looking, { type: "shuffle" }, 0);
    expect(shuffled.looks).toEqual([]);
    expect(refused(shuffled, { type: "move", cards: [topNow], to: { zone: "hand" } }, 0)).toBe("no-card");
  });
});

describe("apply: actions", () => {
  it("draw takes the top card; move places blocks at the top, at a position or at the bottom", () => {
    let s = table(2);
    const lib = nth(s.players, 0).zones.library;
    s = ok(s, { type: "draw" }, 0);
    expect(nth(nth(s.players, 0).zones.hand, -1).face).toEqual(nth(lib, 0).face);
    const [a, b, c] = first(nth(s.players, 0).zones.hand, 3);
    s = ok(s, { type: "move", cards: [a.id, b.id], to: { zone: "library" } }, 0);
    expect(names(nth(s.players, 0).zones.library.slice(0, 2))).toEqual(names([a, b]));
    s = ok(s, { type: "move", cards: [c.id], to: { zone: "library", at: "last" } }, 0);
    expect(nth(nth(s.players, 0).zones.library, -1).face).toEqual(c.face);
    s = ok(s, { type: "move", cards: { library: 0, count: 3 }, to: { zone: "graveyard" } }, 0);
    expect(names(nth(s.players, 0).zones.graveyard)).toEqual([
      a.face.name,
      b.face.name,
      nth(lib, 1).face.name,
    ]);
    const g = nth(s.players, 0).zones.graveyard;
    s = ok(s, { type: "move", cards: [nth(g, 2).id], to: { zone: "graveyard", at: 0 } }, 0);
    expect(nth(nth(s.players, 0).zones.graveyard, 0).id).toBe(nth(g, 2).id);
  });

  it("reordering within a zone keeps the object", () => {
    let s = table(2);
    const hand = nth(s.players, 0).zones.hand;
    s = ok(s, { type: "move", cards: [nth(hand, 6).id], to: { zone: "hand", at: 0 } }, 0);
    expect(nth(s.players, 0).zones.hand.map((c) => c.id)).toEqual([
      nth(hand, 6).id,
      ...hand.slice(0, 6).map((c) => c.id),
    ]);
  });

  it("face-down cards, counters on players, tokens tapped", () => {
    let s = table(2);
    const c = nth(nth(s.players, 0).zones.hand, 0);
    s = ok(s, { type: "move", cards: [c.id], to: { zone: "battlefield" }, faceDown: true }, 0);
    const down = nth(nth(s.players, 0).zones.battlefield, 0);
    expect(down.faceDown).toBe(true);
    s = ok(s, { type: "face", cards: [down.id], faceDown: false }, 0);
    expect(cardOf(s, down.id).faceDown).toBe(false);
    s = ok(s, { type: "move", cards: [down.id], to: { zone: "hand" }, faceDown: true }, 0);
    expect(nth(nth(s.players, 0).zones.hand, -1).faceDown).toBe(false);
    s = ok(s, { type: "counter", target: { player: 0 }, kind: "energy", delta: 3 }, 0);
    s = ok(s, { type: "counter", target: { player: 0 }, kind: "energy", delta: -5 }, 0);
    expect(nth(s.players, 0).counters).toEqual({});
    s = ok(s, { type: "token", face: { oracleId: "z", name: "Zombie" }, tapped: true }, 0);
    expect(nth(s.players, 0).zones.battlefield.at(-1)).toMatchObject({ tapped: true, token: true });
  });

  it("attachments may not loop, and stay when the host only changes control", () => {
    let s = table(2);
    const [a, b] = first(nth(s.players, 0).zones.hand, 2);
    s = ok(s, { type: "move", cards: [a.id, b.id], to: { zone: "battlefield" } }, 0);
    const [x, y] = first(nth(s.players, 0).zones.battlefield, 2);
    s = ok(s, { type: "attach", card: x.id, to: y.id }, 0);
    expect(refused(s, { type: "attach", card: y.id, to: x.id }, 0)).toBe("attach-loop");
    expect(refused(s, { type: "attach", card: y.id, to: y.id }, 0)).toBe("attach-loop");
    s = ok(s, { type: "move", cards: [y.id], to: { zone: "battlefield", player: 1 } }, 0);
    expect(cardOf(s, x.id).attachedTo).toBe(y.id);
    s = ok(s, { type: "attach", card: x.id, to: null }, 0);
    expect(cardOf(s, x.id).attachedTo).toBeNull();
  });

  it("pass turn: turn 0 starts the first player's turn, then seats go round skipping those who lost", () => {
    let s = table(3);
    s = ok(s, { type: "passTurn" }, 0);
    expect([s.turn, s.active]).toEqual([1, 0]);
    s = ok(s, { type: "life", delta: -40 }, 1);
    s = ok(s, { type: "passTurn" }, 0);
    expect([s.turn, s.active]).toEqual([2, 2]);
    s = ok(s, { type: "passTurn" }, 2);
    expect(s.active).toBe(0);
  });

  it("refuses bad input without throwing", () => {
    const s = table(2);
    const h = nth(nth(s.players, 0).zones.hand, 0).id;
    const bad = [
      { type: "life", delta: 1.5 },
      { type: "life", delta: Number.NaN },
      { type: "draw", count: 0 },
      { type: "move", cards: [], to: { zone: "hand" } },
      { type: "move", cards: [999999], to: { zone: "hand" } },
      { type: "move", cards: [h], to: { zone: "sideboard" } },
      { type: "move", cards: [h], to: null },
      { type: "move", cards: [h, h], to: { zone: "exile" } },
      { type: "move", cards: { library: 0, count: -1 }, to: { zone: "exile" } },
      { type: "tap", cards: [h], tapped: true },
      { type: "counter", target: { player: 0 }, kind: "", delta: 1 },
      { type: "counter", target: { player: 0 }, kind: "a\x07b", delta: 1 },
      { type: "counter", target: null, kind: "x", delta: 1 },
      { type: "token", face: { name: "" } },
      { type: "commanderDamage", from: 5, commander: 0, delta: 1 },
      { type: "look", count: -1 },
      { type: "nonsense" },
      null,
    ] as unknown as TableAction[];
    for (const a of bad) {
      const r = apply(s, a, 0);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(TABLE_ERRORS).toContain(r.error);
    }
    expect(refused(s, { type: "move", cards: [999999], to: { zone: "hand" } }, 0)).toBe("no-card");
    expect(refused(s, { type: "draw", player: 7 }, 0)).toBe("no-player");
    expect(refused(s, { type: "tap", cards: [h], tapped: true }, 0)).toBe("wrong-zone");
    expect(refused(s, { type: "tax", commander: 3, delta: 1 }, 0)).toBe("no-commander");
    expect(refused(s, { type: "nonsense" } as unknown as TableAction, 0)).toBe("bad-action");
  });
});

describe("apply: where a moved card goes", () => {
  it("CR 110.2: a card put onto the battlefield from elsewhere enters under the actor's control", () => {
    let s = table(2);
    const c = nth(nth(s.players, 1).zones.hand, 0).id;
    s = ok(s, { type: "move", cards: [c], to: { zone: "graveyard" } }, 1);
    const dead = nth(nth(s.players, 1).zones.graveyard, 0).id;
    // Reanimating another player's creature (with their say-so) puts it under the actor's control.
    s = ok(s, { type: "move", cards: [dead], to: { zone: "battlefield" } }, 0, true);
    expect(nth(nth(s.players, 0).zones.battlefield, 0)).toMatchObject({ owner: 1, controller: 0 });
  });

  it("CR 110.2: a resolving spell and a permanent moved on the battlefield keep their controller", () => {
    let s = table(2);
    s = ok(s, { type: "move", cards: [nth(nth(s.players, 1).zones.hand, 0).id], to: { zone: "stack" } }, 1);
    const spell = nth(s.stack, 0).id;
    s = ok(s, { type: "move", cards: [spell], to: { zone: "battlefield" } }, 0, true);
    const perm = nth(nth(s.players, 1).zones.battlefield, 0);
    expect(perm).toMatchObject({ owner: 1, controller: 1 });
    s = ok(s, { type: "move", cards: [perm.id], to: { zone: "battlefield", at: 0 } }, 0, true);
    expect(nth(nth(s.players, 1).zones.battlefield, 0)).toMatchObject({ id: perm.id, controller: 1 });
  });

  it("CR 400.3: hand, library, graveyard and exile are always the owner's, whatever player is named", () => {
    let s = table(2);
    s = ok(
      s,
      { type: "move", cards: [nth(nth(s.players, 1).zones.hand, 0).id], to: { zone: "battlefield" } },
      1,
    );
    const perm = nth(nth(s.players, 1).zones.battlefield, 0).id;
    s = ok(s, { type: "move", cards: [perm], to: { zone: "exile", player: 0 } }, 0, true);
    expect(nth(s.players, 1).zones.exile).toHaveLength(1);
    expect(nth(s.players, 0).zones.exile).toHaveLength(0);
  });

  it("CR 708.4: a face-down spell resolves to a face-down permanent unless told otherwise", () => {
    let s = table(2);
    const [x, y] = nth(s.players, 0).zones.hand;
    if (!x || !y) throw new Error("no hand");
    s = ok(s, { type: "move", cards: [x.id, y.id], to: { zone: "stack" }, faceDown: true }, 0);
    const [sx, sy] = s.stack;
    if (!sx || !sy) throw new Error("no stack");
    s = ok(s, { type: "move", cards: [sx.id], to: { zone: "battlefield" } }, 0);
    expect(nth(nth(s.players, 0).zones.battlefield, 0).faceDown).toBe(true);
    s = ok(s, { type: "move", cards: [sy.id], to: { zone: "battlefield" }, faceDown: false }, 0);
    expect(nth(nth(s.players, 0).zones.battlefield, 1).faceDown).toBe(false);
  });
});

describe("apply: undo", () => {
  it("takes back the last action, only for the player who did it", () => {
    const s = table(2);
    const s1 = ok(s, { type: "life", delta: -5 }, 0);
    expect(refused(s1, { type: "undo" }, 1)).toBe("not-your-undo");
    expect(ok(s1, { type: "undo" }, 0)).toEqual(s);
    expect(refused(s, { type: "undo" }, 0)).toBe("nothing-to-undo");
  });

  it("an action that showed hidden cards needs allowed to undo", () => {
    const s1 = ok(table(2), { type: "draw" }, 0);
    expect(refused(s1, { type: "undo" }, 0)).toBe("undo-reveals");
    expect(apply(s1, { type: "undo" }, 0, { allowed: true }).ok).toBe(true);
  });

  it("history stays small: under 600 kB for 4 players with 99 cards after 50 actions", () => {
    const start = table(4);
    let s = start;
    for (let i = 0; i < 50; i++) {
      const p = s.active;
      const me = nth(s.players, p);
      const step = i % 7;
      if (step === 0) s = ok(s, { type: "draw" }, p);
      else if (step === 1 && me.zones.hand.length > 0)
        s = ok(s, { type: "move", cards: [nth(me.zones.hand, 0).id], to: { zone: "battlefield" } }, p);
      else if (step === 2 && me.zones.battlefield.length > 0)
        s = ok(s, { type: "tap", cards: [nth(me.zones.battlefield, 0).id], tapped: true }, p);
      else if (step === 3) s = ok(s, { type: "life", player: (p + 1) % 4, delta: -2 }, p, true);
      else if (step === 4) s = ok(s, { type: i < 7 ? "mulligan" : "shuffle" }, p);
      else if (step === 5) s = ok(s, { type: "counter", target: { player: p }, kind: "energy", delta: 1 }, p);
      else s = ok(s, { type: "passTurn" }, p);
    }
    expect(s.undo).toHaveLength(50);
    expect(JSON.stringify(s.undo).length).toBeLessThan(600_000);
    // And every step still undoes, back to the start (ids keep growing).
    let u = s;
    for (let i = 0; i < 50; i++) u = ok(u, { type: "undo" }, 0, true);
    expect({ ...u, nextId: 0 }).toEqual({ ...start, nextId: 0 });
  });

  it(`keeps at most ${UNDO_LIMIT} steps`, () => {
    let s = table(2);
    for (let i = 0; i < UNDO_LIMIT + 10; i++) s = ok(s, { type: "life", delta: 1 }, 0);
    expect(s.undo).toHaveLength(UNDO_LIMIT);
    for (let i = 0; i < UNDO_LIMIT; i++) s = ok(s, { type: "undo" }, 0);
    expect(nth(s.players, 0).life).toBe(50);
    expect(apply(s, { type: "undo" }, 0).ok).toBe(false);
  });
});

describe("apply: hostile input", () => {
  const JUNK: unknown[] = [
    null,
    undefined,
    true,
    -1,
    0,
    1,
    2.5,
    1e300,
    Number.NaN,
    "",
    "x",
    "__proto__",
    "constructor",
    "toString",
    "hand",
    "last",
    [],
    [1, 2],
    [-1],
    {},
    { zone: "hand" },
    { zone: "battlefield", player: "__proto__" },
    { library: 0, count: 1 },
    { card: "constructor" },
    { player: 0 },
  ];
  const TYPES = ["draw", "mulligan", "shuffle", "look", "move", "tap", "face", "attach", "counter", "token"];
  const MORE = ["life", "commanderDamage", "tax", "passTurn", "undo", "constructor", "__proto__", 7];
  const FIELDS = ["player", "count", "cards", "to", "faceDown", "tapped", "card", "target", "kind", "delta"];
  const FIELDS2 = ["face", "from", "commander", "allowed", "__proto__", "constructor"];

  function junk(rng: Rng, s: TableState): Record<string, unknown> {
    const ids = s.players.flatMap((p) => Object.values(p.zones).flat()).map((c) => c.id);
    const value = (): unknown => {
      const r = rng.next();
      if (r < 0.3 && ids.length > 0) return [nth(ids, rng.int(ids.length))];
      if (r < 0.4 && ids.length > 0) return nth(ids, rng.int(ids.length));
      return JUNK[rng.int(JUNK.length)];
    };
    const types = [...TYPES, ...MORE];
    const fields = [...FIELDS, ...FIELDS2];
    const action: Record<string, unknown> = { type: types[rng.int(types.length)] };
    for (let i = rng.int(5); i > 0; i--) action[nth(fields, rng.int(fields.length))] = value();
    return action;
  }

  it("never throws and keeps the state plain JSON (2000 seeded junk actions)", () => {
    const rng = createRng(20261215);
    let s = table(3);
    let applied = 0;
    for (let i = 0; i < 2000; i++) {
      const actor = rng.int(5) - 1;
      const r = apply(s, junk(rng, s) as unknown as TableAction, actor);
      if (r.ok) {
        s = r.state;
        applied++;
      } else {
        expect(TABLE_ERRORS).toContain(r.error);
      }
    }
    expect(applied).toBeGreaterThan(50);
    const { undo: _undo, ...rest } = s;
    expect(JSON.parse(JSON.stringify(rest))).toEqual(rest);
  });

  it("counter names that are also Object.prototype keys are plain names", () => {
    let s = ok(table(2), { type: "counter", target: { player: 0 }, kind: "constructor", delta: 2 }, 0);
    s = ok(s, { type: "counter", target: { player: 0 }, kind: "toString", delta: 1 }, 0);
    expect(nth(s.players, 0).counters).toEqual({ constructor: 2, toString: 1 });
    expect(refused(s, { type: "counter", target: { player: 0 }, kind: "__proto__", delta: 1 }, 0)).toBe(
      "bad-action",
    );
  });

  it("an action that throws when read is refused, not thrown", () => {
    const evil = {
      type: "draw",
      get count(): number {
        throw new Error("boom");
      },
    } as unknown as TableAction;
    expect(apply(table(2), evil, 0)).toEqual({ ok: false, error: "bad-action" });
  });
});

describe("apply: ids", () => {
  it("undo never hands out an id again (ids only grow)", () => {
    const s = table(2);
    const c = nth(nth(s.players, 0).zones.hand, 0);
    const moved = ok(s, { type: "move", cards: [c.id], to: { zone: "battlefield" } }, 0);
    const used = nth(nth(moved.players, 0).zones.battlefield, 0).id;
    const back = ok(moved, { type: "undo" }, 0);
    const again = ok(back, { type: "move", cards: [c.id], to: { zone: "battlefield" } }, 0);
    expect(nth(nth(again.players, 0).zones.battlefield, 0).id).toBeGreaterThan(used);
  });
});
