import { describe, expect, it } from "vitest";
import { BoardCtx } from "./board.svelte";
import type { TableClient } from "./client";
import type { GameView } from "./model";

/** A client whose moves all fail with `error`; remembers what was sent. */
function refusing(error: string): { client: TableClient; sent: unknown[] } {
  const sent: unknown[] = [];
  const client = {
    act: async (intent: unknown) => {
      sent.push(intent);
      return { ok: false as const, error };
    },
  } as unknown as TableClient;
  return { client, sent };
}

describe("a refused move shows the rule that refuses it (T-184)", () => {
  it("CR 305.2: a second land drop is refused with its rule number", async () => {
    const { client } = refusing("land-drop");
    const ctx = new BoardCtx(client, new Map());
    const r = await ctx.send({ type: "playLand", card: 1 });
    expect(r.ok).toBe(false);
    expect(ctx.error).toMatch(/already played a land/);
    expect(ctx.refusal).toMatchObject({ cr: "305.2" });
  });

  it("CR 117.1a: an assist-mode refusal asks to confirm and keeps the code for the dialog", async () => {
    const { client } = refusing("timing:confirm");
    const ctx = new BoardCtx(client, new Map());
    await ctx.send({ type: "castSpell", card: 2 });
    expect(ctx.confirm?.code).toBe("timing:confirm");
    expect(ctx.refusal).toBeNull();
  });

  it("CR 402.2: a wrong answer to the hand-size decision falls back to the decision's own rule", async () => {
    const { client, sent } = refusing("decision");
    const ctx = new BoardCtx(client, new Map());
    ctx.view = {
      you: 0,
      legal: {
        decisions: [{ id: "d4", kind: "discard", seat: 0, count: 1, title: "Discard 1", cr: "402.2" }],
      },
      table: { players: [] },
      stack: [],
    } as unknown as GameView;
    await ctx.answer("d4", { cards: [] });
    expect(sent).toHaveLength(1);
    expect(ctx.refusal).toMatchObject({ cr: "402.2" });
  });

  it("a new move clears the last refusal", async () => {
    const { client } = refusing("cost");
    const ctx = new BoardCtx(client, new Map());
    await ctx.send({ type: "castSpell", card: 3 });
    expect(ctx.refusal).toMatchObject({ cr: "601.2h" });
    ctx.client = { act: async () => ({ ok: true as const }) } as unknown as TableClient;
    await ctx.send({ type: "passPriority" });
    expect(ctx.refusal).toBeNull();
    expect(ctx.error).toBe("");
  });
});
