import { describe, expect, it } from "vitest";
import { createRng } from "../../src/sim/rng.ts";
import { apply } from "../../src/table/apply.ts";
import { applyViewDiff, viewDiff } from "../../src/table/sync.ts";
import type { TableAction, TableState, TableView } from "../../src/table/types.ts";
import { viewFor } from "../../src/table/view.ts";
import { nth, ok, table } from "./fixtures.ts";

describe("viewDiff", () => {
  it("is empty for equal views and rebuilds the next view exactly", () => {
    const s0 = table(3);
    const v0 = viewFor(s0, 0);
    expect(viewDiff(v0, viewFor(s0, 0))).toEqual([]);
    const s1 = ok(
      s0,
      { type: "move", cards: [nth(nth(s0.players, 0).zones.hand, 2).id], to: { zone: "battlefield" } },
      0,
    );
    const v1 = viewFor(s1, 0);
    const patch = viewDiff(v0, v1);
    expect(applyViewDiff(v0, patch)).toEqual(v1);
    expect(JSON.stringify(patch).length).toBeLessThan(JSON.stringify(v1).length / 5);
  });

  it("does not change the view it patches", () => {
    const s0 = table(2);
    const v0 = viewFor(s0, 1);
    const copy = structuredClone(v0);
    const v1 = viewFor(ok(s0, { type: "life", delta: -4 }, 1), 1);
    applyViewDiff(v0, viewDiff(v0, v1));
    expect(v0).toEqual(copy);
  });

  it("handles keys that are Object.prototype names as plain keys", () => {
    const s0 = table(2);
    const v0 = viewFor(s0, 0);
    const s1 = ok(s0, { type: "counter", target: { player: 0 }, kind: "constructor", delta: 1 }, 0);
    const v1 = viewFor(s1, 0);
    const out = applyViewDiff(v0, viewDiff(v0, v1));
    expect(out).toEqual(v1);
    expect(Object.hasOwn(nth(out.players, 0).counters, "constructor")).toBe(true);
  });

  it("refuses a patch that tries to reach Object.prototype", () => {
    const v0 = viewFor(table(2), 0);
    expect(() => applyViewDiff(v0, [{ p: ["__proto__", "polluted"], v: 1 }])).toThrow();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

/** One scripted step for the active player (or a neighbour), as people at a real table would play. */
function nextAction(rng: ReturnType<typeof createRng>, s: TableState): [TableAction, number, boolean] {
  const p = s.active;
  const me = nth(s.players, p);
  const opp = (p + 1 + rng.int(3)) % 4;
  const own = me.zones.battlefield;
  const r = rng.next();
  if (s.turn === 0) return [{ type: "passTurn" }, p, false];
  if (r < 0.12) return [{ type: "draw" }, p, false];
  if (r < 0.3 && me.zones.hand.length > 0)
    return [
      {
        type: "move",
        cards: [nth(me.zones.hand, rng.int(me.zones.hand.length)).id],
        to: { zone: "battlefield" },
      },
      p,
      false,
    ];
  if (r < 0.36 && me.zones.hand.length > 0)
    return [{ type: "move", cards: [nth(me.zones.hand, 0).id], to: { zone: "stack" } }, p, false];
  if (r < 0.42 && s.stack.length > 0)
    return [
      {
        type: "move",
        cards: [nth(s.stack, -1).id],
        to: { zone: rng.next() < 0.5 ? "graveyard" : "battlefield" },
      },
      nth(s.stack, -1).controller,
      false,
    ];
  if (r < 0.52 && own.length > 0)
    return [{ type: "tap", cards: [nth(own, rng.int(own.length)).id], tapped: true }, p, false];
  if (r < 0.6) return [{ type: "life", player: opp, delta: -(1 + rng.int(5)) }, p, true];
  if (r < 0.64)
    return [{ type: "commanderDamage", player: opp, from: p, commander: 0, delta: 1 + rng.int(4) }, p, true];
  if (r < 0.7 && own.length > 0)
    return [
      { type: "counter", target: { card: nth(own, rng.int(own.length)).id }, kind: "+1/+1", delta: 1 },
      p,
      false,
    ];
  if (r < 0.74) return [{ type: "token", face: { oracleId: "tok", name: "Soldier" } }, p, false];
  if (r < 0.79 && own.length > 0)
    return [{ type: "move", cards: [nth(own, rng.int(own.length)).id], to: { zone: "graveyard" } }, p, false];
  if (r < 0.82) return [{ type: "look", count: 3 }, p, false];
  if (r < 0.84) return [{ type: "shuffle" }, p, false];
  if (r < 0.86) return [{ type: "undo" }, p, true];
  const tapped = own.filter((c) => c.tapped).map((c) => c.id);
  if (r < 0.92 && tapped.length > 0) return [{ type: "tap", cards: tapped, tapped: false }, p, false];
  return [{ type: "passTurn" }, p, false];
}

describe("relay budget", () => {
  it("a scripted 4-player game of 500 actions sends under 5 MB from the host as view diffs", () => {
    const rng = createRng(500);
    let s = table(4, 11);
    const views: TableView[] = [0, 1, 2, 3].map((seat) => viewFor(s, seat));
    // Joining: each seat gets its full view once.
    let bytes = views.reduce((n, v) => n + JSON.stringify(v).length, 0);
    let applied = 0;
    let broken = 0;
    for (let guard = 0; applied < 500 && guard < 5000; guard++) {
      const [action, actor, allowed] = nextAction(rng, s);
      const r = apply(s, action, actor, { allowed });
      if (!r.ok) continue;
      s = r.state;
      applied++;
      for (let seat = 0; seat < 4; seat++) {
        const next = viewFor(s, seat);
        const patch = viewDiff(nth(views, seat), next);
        bytes += JSON.stringify(patch).length;
        if (JSON.stringify(applyViewDiff(nth(views, seat), patch)) !== JSON.stringify(next)) broken++;
        views[seat] = next;
      }
    }
    expect(applied).toBe(500);
    expect(broken).toBe(0);
    expect(bytes).toBeLessThan(5_000_000);
  });
});
