import { createRng, type TableAction, type TableState, viewFor } from "@edh-lab/core";
import { describe, expect, it, vi } from "vitest";
import { tableOf, world } from "./test-helpers";

// CI runners are slow: the 500-action game took 6.4 s there against vitest's 5 s default.
vi.setConfig({ testTimeout: 30_000 });

/** One scripted step, as people at a real table would play (after core's sync.test.ts). */
function nextAction(rng: ReturnType<typeof createRng>, s: TableState): [TableAction, number] {
  const p = s.active;
  const me = s.players[p];
  if (!me || s.turn === 0) return [{ type: "passTurn" }, p];
  const opp = (p + 1 + rng.int(3)) % 4;
  const hand = me.zones.hand;
  const own = me.zones.battlefield;
  const pick = <T>(xs: readonly T[]): T | undefined => xs[rng.int(xs.length)];
  const r = rng.next();
  const top = s.stack.at(-1);
  if (r < 0.12) return [{ type: "draw" }, p];
  if (r < 0.3 && hand.length > 0)
    return [{ type: "move", cards: [pick(hand)?.id ?? 0], to: { zone: "battlefield" } }, p];
  if (r < 0.36 && hand[0]) return [{ type: "move", cards: [hand[0].id], to: { zone: "stack" } }, p];
  if (r < 0.42 && top)
    return [
      { type: "move", cards: [top.id], to: { zone: rng.next() < 0.5 ? "graveyard" : "battlefield" } },
      top.controller,
    ];
  if (r < 0.52 && own.length > 0) return [{ type: "tap", cards: [pick(own)?.id ?? 0], tapped: true }, p];
  if (r < 0.6) return [{ type: "life", player: opp, delta: -(1 + rng.int(5)) }, p];
  if (r < 0.64)
    return [{ type: "commanderDamage", player: opp, from: p, commander: 0, delta: 1 + rng.int(4) }, p];
  if (r < 0.7 && own.length > 0)
    return [{ type: "counter", target: { card: pick(own)?.id ?? 0 }, kind: "+1/+1", delta: 1 }, p];
  if (r < 0.74) return [{ type: "token", face: { oracleId: "tok", name: "Soldier" } }, p];
  if (r < 0.79 && own.length > 0)
    return [{ type: "move", cards: [pick(own)?.id ?? 0], to: { zone: "graveyard" } }, p];
  if (r < 0.82) return [{ type: "look", count: 3 }, p];
  if (r < 0.84) return [{ type: "shuffle" }, p];
  const tapped = own.filter((c) => c.tapped).map((c) => c.id);
  if (r < 0.92 && tapped.length > 0) return [{ type: "tap", cards: tapped, tapped: false }, p];
  return [{ type: "passTurn" }, p];
}

describe("relay budget (free relay: 500 MB a month)", () => {
  it("a scripted 4-player game of 500 actions sends under 5 MB from the host, every guest in sync", async () => {
    const w = world();
    const { host, guests } = await w.game(4);
    host.session.setRules({ trusted: true });
    await w.settle();
    const rng = createRng(500);
    let applied = 0;
    for (let guard = 0; applied < 500 && guard < 5000; guard++) {
      const [action, actor] = nextAction(rng, tableOf(host.session));
      if (actor === 0) {
        if (host.session.act(action).ok) applied++;
      } else {
        const g = guests[actor - 1];
        const id = g?.session.act(action);
        await w.settle();
        if (g?.acks.find((a) => a.re === id)?.ok) applied++;
      }
      w.clock.t += 2_000;
      await w.settle();
    }
    expect(applied).toBe(500);
    const s = tableOf(host.session);
    for (const g of guests) expect(g.session.state().view).toEqual(viewFor(s, g.session.state().seat ?? -1));
    const sent = w.hub.sent(host.transport.selfId);
    const bytes = sent.reduce((n, r) => n + r.bytes, 0);
    expect(bytes).toBeLessThan(5_000_000);
    // Full views only on join: one per guest.
    expect(sent.filter((r) => r.t === "full")).toHaveLength(3);
    // Nothing over the transport's 32 kB cap.
    expect(Math.max(...sent.map((r) => r.bytes))).toBeLessThanOrEqual(32 * 1024);
  });

  it("splits a full view of a big board into parts under the relay's 32 kB cap, and the guest joins them", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    host.session.act({ type: "move", cards: { library: 0, count: 80 }, to: { zone: "battlefield" } });
    host.session.act({ type: "counter", target: { player: 0 }, kind: "x".repeat(30), delta: 1 });
    await w.settle();
    const g = guests[0];
    if (!g) throw new Error("no guest");
    await g.session.stop();
    await w.settle();
    const back = await w.guest("G1", g.storage);
    const toBack = w.hub.sent(host.transport.selfId).filter((r) => r.to === back.transport.selfId);
    expect(toBack.filter((r) => r.t === "part").length).toBeGreaterThan(0);
    expect(toBack.filter((r) => r.t === "full")).toHaveLength(1);
    expect(Math.max(...toBack.map((r) => r.bytes))).toBeLessThanOrEqual(32 * 1024);
    expect(back.session.state().view).toEqual(viewFor(tableOf(host.session), 1));
  });

  it("a rejoin costs one full view, and patches after it are small", async () => {
    const w = world();
    const { host, guests } = await w.game(4);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    await g.session.stop();
    await w.settle();
    const back = await w.guest("G1", g.storage);
    const toBack = () => w.hub.sent(host.transport.selfId).filter((r) => r.to === back.transport.selfId);
    expect(toBack().filter((r) => r.t === "full")).toHaveLength(1);
    const full = toBack().find((r) => r.t === "full")?.bytes ?? 0;
    host.session.act({ type: "passTurn" });
    back.session.act({ type: "life", delta: -1 });
    await w.settle();
    const patches = toBack().filter((r) => r.t === "patch");
    expect(patches.length).toBeGreaterThan(0);
    for (const p of patches) expect(p.bytes).toBeLessThan(full / 10);
    expect(toBack().filter((r) => r.t === "full")).toHaveLength(1);
  });
});
