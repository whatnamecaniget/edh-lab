import { describe, expect, it } from "vitest";
import { MAX_COUNTER_KINDS, MAX_TOKENS_PER_ACTION, MAX_TOKENS_PER_PLAYER } from "../../src/table/apply.ts";
import { viewFor } from "../../src/table/view.ts";
import { nth, ok, refused, table } from "./fixtures.ts";

const soldier = { oracleId: "tok", name: "Soldier" };

describe("caps that keep the table state bounded", () => {
  it("CR 111.1: refuses more tokens in one action than the cap", () => {
    const s = table(2);
    expect(refused(s, { type: "token", face: soldier, count: MAX_TOKENS_PER_ACTION + 1 }, 0)).toBe(
      "too-many",
    );
    const after = ok(s, { type: "token", face: soldier, count: MAX_TOKENS_PER_ACTION }, 0);
    expect(nth(after.players, 0).zones.battlefield).toHaveLength(MAX_TOKENS_PER_ACTION);
  });

  it("CR 111.1: refuses tokens past the per-player cap, so one player cannot blow up every view", () => {
    let s = table(4);
    for (let i = 0; i < MAX_TOKENS_PER_PLAYER / MAX_TOKENS_PER_ACTION; i++)
      s = ok(s, { type: "token", face: soldier, count: MAX_TOKENS_PER_ACTION }, 0);
    expect(refused(s, { type: "token", face: soldier }, 0)).toBe("too-many");
    // Others still can.
    s = ok(s, { type: "token", face: soldier }, 1);
    // The busiest view stays well under the session's 1.5 MB view cap.
    expect(JSON.stringify(viewFor(s, 1)).length).toBeLessThan(400_000);
  });

  it("refuses a new counter kind past the cap, but more of a kind already there is fine", () => {
    let s = table(2);
    for (let i = 0; i < MAX_COUNTER_KINDS; i++)
      s = ok(s, { type: "counter", target: { player: 0 }, kind: `k${i}`, delta: 1 }, 0);
    expect(refused(s, { type: "counter", target: { player: 0 }, kind: "one more", delta: 1 }, 0)).toBe(
      "too-many",
    );
    s = ok(s, { type: "counter", target: { player: 0 }, kind: "k0", delta: 5 }, 0);
    expect(nth(s.players, 0).counters.k0).toBe(6);
  });
});
