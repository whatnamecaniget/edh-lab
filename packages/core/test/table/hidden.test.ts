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
