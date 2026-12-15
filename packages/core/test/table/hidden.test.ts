import { describe, expect, it } from "vitest";
import { apply } from "../../src/table/apply.ts";
import type { TableAction, TableState, TableView } from "../../src/table/types.ts";
import { viewFor } from "../../src/table/view.ts";
import { nth, ok, table } from "./fixtures.ts";

/** Every card id the seat can see in its view. */
function visibleIds(v: TableView): Set<number> {
  const cards = [
    ...v.stack,
    ...v.players.flatMap((p) => [
      ...p.library.seen,
      ...(p.hand.cards ?? []),
      ...p.battlefield,
      ...p.graveyard,
      ...p.exile,
      ...p.command,
    ]),
  ];
  return new Set(cards.map((c) => c.id));
}

/** Every action that names a card by id, aimed at `id` (`host` is a permanent the prober can see). */
const probes = (id: number, host: number): TableAction[] => [
  { type: "tap", cards: [id], tapped: true },
  { type: "face", cards: [id], faceDown: true },
  { type: "move", cards: [id], to: { zone: "graveyard" } },
  { type: "move", cards: [id], to: { zone: "battlefield" } },
  { type: "counter", target: { card: id }, kind: "x", delta: 1 },
  { type: "attach", card: id, to: null },
  { type: "attach", card: host, to: id },
];

const NOWHERE = 999_999;

/** A 4-player table mid-game: permanents out, a spell on the stack, a face-down card, looks and a search. */
function midGame(): TableState {
  let s = table(4, 3);
  for (let seat = 0; seat < 4; seat++) {
    const hand = nth(s.players, seat).zones.hand;
    s = ok(s, { type: "move", cards: [nth(hand, 0).id], to: { zone: "battlefield" } }, seat);
  }
  s = ok(s, { type: "move", cards: [nth(nth(s.players, 1).zones.hand, 0).id], to: { zone: "stack" } }, 1);
  s = ok(
    s,
    {
      type: "move",
      cards: [nth(nth(s.players, 3).zones.hand, 0).id],
      to: { zone: "battlefield" },
      faceDown: true,
    },
    3,
  );
  s = ok(s, { type: "look", count: 3 }, 1);
  s = ok(s, { type: "look", count: "all" }, 2);
  return s;
}

describe("hidden cards and error codes", () => {
  it("an id in a hidden zone gets the same refusal as an id that does not exist (every id, every seat)", () => {
    const s = midGame();
    const mismatches: string[] = [];
    let hiddenProbed = 0;
    for (const allowed of [false, true]) {
      for (let seat = 0; seat < 4; seat++) {
        const seen = visibleIds(viewFor(s, seat));
        const host = nth(nth(s.players, seat).zones.battlefield, 0).id;
        for (let id = 1; id < s.nextId + 3; id++) {
          if (seen.has(id)) continue;
          hiddenProbed++;
          const nowhere = probes(NOWHERE, host);
          for (const [i, a] of probes(id, host).entries()) {
            const got = apply(s, a, seat, { allowed });
            const none = apply(s, nth(nowhere, i), seat, { allowed });
            const gotKey = JSON.stringify(got.ok ? "ok" : got.error);
            const noneKey = JSON.stringify(none.ok ? "ok" : none.error);
            if (gotKey !== noneKey)
              mismatches.push(`seat ${seat} id ${id} ${a.type}: ${gotKey} vs ${noneKey}`);
          }
        }
      }
    }
    expect(hiddenProbed).toBeGreaterThan(4 * 300);
    expect(mismatches.slice(0, 10)).toEqual([]);
  });

  it("another player's hand card and any unseen library card do not exist for the prober", () => {
    const s = midGame();
    const theirHand = nth(nth(s.players, 1).zones.hand, 0).id;
    const ownLibrary = nth(nth(s.players, 0).zones.library, 0).id;
    expect(apply(s, { type: "tap", cards: [theirHand], tapped: true }, 0)).toEqual({
      ok: false,
      error: "no-card",
    });
    expect(apply(s, { type: "tap", cards: [ownLibrary], tapped: true }, 0)).toEqual({
      ok: false,
      error: "no-card",
    });
  });

  it("a look shows the looked-at cards to the looker only: seat 1 may move its top 3, seat 0 cannot see them", () => {
    const s = midGame();
    const top = nth(nth(s.players, 1).zones.library, 0).id;
    const fourth = nth(nth(s.players, 1).zones.library, 3).id;
    const toHand: (id: number) => TableAction = (id) => ({ type: "move", cards: [id], to: { zone: "hand" } });
    expect(apply(s, toHand(top), 1).ok).toBe(true);
    expect(apply(s, toHand(fourth), 1)).toEqual({ ok: false, error: "no-card" });
    expect(apply(s, toHand(top), 0, { allowed: true })).toEqual({ ok: false, error: "no-card" });
  });

  it("a search (tutor) shows the searcher's whole library to them, and nothing to the others", () => {
    const s = midGame();
    const any = nth(nth(s.players, 2).zones.library, 40).id;
    const move: TableAction = { type: "move", cards: [any], to: { zone: "hand" } };
    expect(apply(s, move, 2).ok).toBe(true);
    expect(apply(s, move, 3, { allowed: true })).toEqual({ ok: false, error: "no-card" });
  });

  it("library ids follow neither deck order nor library order", () => {
    const s = table(1, 9);
    const lib = nth(s.players, 0).zones.library;
    const increasing = (xs: number[]) => xs.every((x, i) => i === 0 || x > (xs[i - 1] as number));
    expect(increasing(lib.map((c) => c.id))).toBe(false);
    const byDeckIndex = [...lib].sort((a, b) => a.face.name.localeCompare(b.face.name)).map((c) => c.id);
    expect(increasing(byDeckIndex)).toBe(false);
  });
});

describe("allowed comes from the host, never from the action", () => {
  it("an action that carries allowed: true is treated as not allowed", () => {
    const s = table(2);
    const guest = { type: "life", player: 1, delta: -3, allowed: true } as unknown as TableAction;
    expect(apply(s, guest, 0)).toEqual({ ok: false, error: "not-yours" });
    const undo = { type: "undo", allowed: true } as unknown as TableAction;
    const drawn = ok(s, { type: "draw" }, 0);
    expect(apply(drawn, undo, 0)).toEqual({ ok: false, error: "undo-reveals" });
    expect(apply(s, { type: "life", player: 1, delta: -3 }, 0, { allowed: true }).ok).toBe(true);
  });

  it("only allowed === true counts (a truthy non-boolean does not)", () => {
    const s = table(2);
    const opts = { allowed: "yes" } as unknown as { allowed: boolean };
    expect(apply(s, { type: "life", player: 1, delta: -3 }, 0, opts)).toEqual({
      ok: false,
      error: "not-yours",
    });
  });
});

describe("library ids carry no history", () => {
  /** Every library id is new (none from before the action); `whole`: one unbroken block (nothing drawn after). */
  const freshBlock = (s: TableState, seat: number, before: number, whole = true) => {
    const ids = nth(s.players, seat).zones.library.map((c) => c.id);
    expect(Math.min(...ids)).toBeGreaterThanOrEqual(before);
    expect(new Set(ids).size).toBe(ids.length);
    if (whole) expect(Math.max(...ids) - Math.min(...ids)).toBe(ids.length - 1);
  };

  it("putting a card into a library hands the whole library a fresh block of ids", () => {
    const s = table(2, 4);
    const card = nth(nth(s.players, 0).zones.hand, 0);
    freshBlock(ok(s, { type: "move", cards: [card.id], to: { zone: "library" } }, 0), 0, s.nextId);
    freshBlock(
      ok(s, { type: "move", cards: [card.id], to: { zone: "library", at: "last" } }, 0),
      0,
      s.nextId,
    );
  });

  it("a shuffle, a mulligan and the start of a look or search hand out fresh ids too", () => {
    const s = table(2, 4);
    freshBlock(ok(s, { type: "shuffle" }, 0), 0, s.nextId);
    // A mulligan draws seven after the shuffle, so the block has gaps.
    freshBlock(ok(s, { type: "mulligan" }, 0), 0, s.nextId, false);
    freshBlock(ok(s, { type: "look", count: 3 }, 0), 0, s.nextId);
    freshBlock(ok(s, { type: "look", player: 0, count: "all" }, 1, true), 0, s.nextId);
  });

  it("a card put back cannot be picked out by its id in another seat's search (200 seeds)", () => {
    let atMax = 0;
    let rankSum = 0;
    const runs = 200;
    for (let seed = 0; seed < runs; seed++) {
      let s = table(2, seed);
      const card = nth(nth(s.players, 0).zones.hand, 0);
      s = ok(s, { type: "move", cards: [card.id], to: { zone: "library" } }, 0);
      if (seed % 2 === 1) s = ok(s, { type: "shuffle" }, 0);
      s = ok(s, { type: "look", player: 0, count: "all" }, 1, true);
      const seen = nth(viewFor(s, 1).players, 0).library.seen;
      const ids = seen.map((c) => c.id).sort((a, b) => a - b);
      const mine = seen.find((c) => c.face?.oracleId === card.face.oracleId);
      if (!mine) throw new Error("put-back card not seen");
      const rank = ids.indexOf(mine.id) / (ids.length - 1);
      if (rank === 1) atMax++;
      rankSum += rank;
    }
    // Before the fix the card put back always had the highest id.
    expect(atMax).toBeLessThan(runs / 10);
    expect(rankSum / runs).toBeGreaterThan(0.4);
    expect(rankSum / runs).toBeLessThan(0.6);
  });

  it("a look in progress follows the new ids, and undo restores the old ones", () => {
    let s = table(2, 4);
    s = ok(s, { type: "look", count: 3 }, 0);
    const seenBefore = nth(viewFor(s, 0).players, 0).library.seen.map((c) => c.face?.name);
    const card = nth(nth(s.players, 0).zones.hand, 0);
    const s1 = ok(s, { type: "move", cards: [card.id], to: { zone: "library", at: "last" } }, 0);
    expect(nth(viewFor(s1, 0).players, 0).library.seen.map((c) => c.face?.name)).toEqual(seenBefore);
    const back = ok(s1, { type: "undo" }, 0);
    expect({ ...back, nextId: 0 }).toEqual({ ...s, nextId: 0 });
  });
});

describe("face-down cards (CR 708)", () => {
  it("CR 708.9: a face-down permanent leaving the battlefield is revealed to everyone, without its new id", () => {
    let s = table(3);
    const c = nth(nth(s.players, 0).zones.hand, 0);
    s = ok(s, { type: "move", cards: [c.id], to: { zone: "battlefield" }, faceDown: true }, 0);
    const perm = nth(nth(s.players, 0).zones.battlefield, 0).id;
    s = ok(s, { type: "move", cards: [perm], to: { zone: "hand" } }, 0);
    for (const seat of [0, 1, 2, -1]) {
      expect(viewFor(s, seat).revealed).toEqual([{ owner: 0, face: c.face }]);
    }
    expect(JSON.stringify(viewFor(s, 1).revealed)).not.toContain(
      String(nth(nth(s.players, 0).zones.hand, -1).id),
    );
    // Undoing it would hide what was shown, so it needs the table's agreement.
    expect(apply(s, { type: "undo" }, 0)).toEqual({ ok: false, error: "undo-reveals" });
  });

  it("CR 708.9: a face-down spell is revealed unless it resolves to the battlefield", () => {
    let s = table(2);
    const [x, y] = nth(s.players, 0).zones.hand;
    if (!x || !y) throw new Error("no hand");
    s = ok(s, { type: "move", cards: [x.id, y.id], to: { zone: "stack" }, faceDown: true }, 0);
    s = ok(s, { type: "move", cards: [nth(s.stack, 0).id], to: { zone: "battlefield" } }, 0);
    expect(viewFor(s, 1).revealed).toEqual([]);
    s = ok(s, { type: "move", cards: [nth(s.stack, 0).id], to: { zone: "graveyard" } }, 0);
    expect(viewFor(s, 1).revealed).toEqual([{ owner: 0, face: y.face }]);
  });

  it("a face-up permanent going back to hand is not added to the reveals", () => {
    let s = table(2);
    const c = nth(nth(s.players, 0).zones.hand, 0);
    s = ok(s, { type: "move", cards: [c.id], to: { zone: "battlefield" } }, 0);
    s = ok(
      s,
      { type: "move", cards: [nth(nth(s.players, 0).zones.battlefield, 0).id], to: { zone: "hand" } },
      0,
    );
    expect(viewFor(s, 1).revealed).toEqual([]);
  });

  it("CR 708.5: a card exiled face down shows to the player who exiled it, not to its owner", () => {
    let s = table(3);
    const c = nth(nth(s.players, 0).zones.hand, 0);
    s = ok(s, { type: "move", cards: [c.id], to: { zone: "battlefield" } }, 0);
    const perm = nth(nth(s.players, 0).zones.battlefield, 0).id;
    s = ok(s, { type: "move", cards: [perm], to: { zone: "exile" }, faceDown: true }, 1, true);
    const exiled = (seat: number) => nth(nth(viewFor(s, seat).players, 0).exile, 0).face;
    expect(exiled(1)).toEqual(c.face);
    expect(exiled(0)).toBeNull();
    expect(exiled(2)).toBeNull();
  });

  it("CR 708.5: a card its owner exiles face down (foretell) shows to that owner only", () => {
    let s = table(2);
    const c = nth(nth(s.players, 0).zones.hand, 0);
    s = ok(s, { type: "move", cards: [c.id], to: { zone: "exile" }, faceDown: true }, 0);
    expect(nth(nth(viewFor(s, 0).players, 0).exile, 0).face).toEqual(c.face);
    expect(nth(nth(viewFor(s, 1).players, 0).exile, 0).face).toBeNull();
  });
});
