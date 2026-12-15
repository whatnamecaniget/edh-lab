/**
 * T-143's end-to-end flow through the fake transport (CI never uses public relays): what
 * apps/web/e2e/table.spec.ts will drive in a browser once T-142 adds the table screen. No UI here: the same
 * steps on the session objects the screen will render.
 */
import { viewFor } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { seatTokenKey } from "./guest";
import { offer, room, tableOf, world } from "./test-helpers";

describe("e2e (fake transport): join, reload, rejoin, host lost", () => {
  it("plays through the whole flow a pod meets on a real evening", async () => {
    const w = world();
    // The host opens the table; two friends join from the invite link.
    const host = await w.host();
    const ann = await w.guest("Ann");
    const bob = await w.guest("Bob");
    expect(host.session.state().room.seats.map((s) => [s.name, s.presence])).toEqual([
      ["Host", "connected"],
      ["Ann", "connected"],
      ["Bob", "connected"],
    ]);
    // Decks, ready, start.
    host.session.chooseDeck(offer("Host"));
    for (const g of [ann, bob]) {
      g.session.chooseDeck(offer(g.session.state().room?.seats[g.session.state().seat ?? 0]?.name ?? "D"));
      g.session.setReady(true);
    }
    await w.settle();
    expect(host.session.startGame()).toEqual({ ok: true });
    await w.settle();
    expect(ann.session.state().status).toBe("playing");

    // Ann reloads her tab: same seat, from her stored token.
    expect(ann.storage.getItem(seatTokenKey(room.roomId))).not.toBeNull();
    await ann.session.stop();
    await w.settle();
    expect(host.session.state().room.seats[1]?.presence).toBe("disconnected");
    const ann2 = await w.guest("Ann", ann.storage);
    expect(ann2.session.state()).toMatchObject({ status: "playing", seat: 1 });

    // The host's browser reloads: guests see the host is gone, nothing else takes over.
    await host.session.idle();
    await host.session.stop();
    await w.settle();
    for (const g of [ann2, bob]) expect(g.session.state().status).toBe("host-lost");
    bob.session.act({ type: "life", delta: -2 });

    // The host comes back from its save; guests rejoin by themselves and the queued move goes through.
    const host2 = await w.host();
    await w.settle();
    expect(host2.session.state().restored).toBe(true);
    const s = tableOf(host2.session);
    expect(s.players[2]?.life).toBe(38);
    for (const g of [ann2, bob]) {
      expect(g.session.state().status).toBe("playing");
      expect(g.session.state().view).toEqual(viewFor(s, g.session.state().seat ?? -1));
    }
  });
});
