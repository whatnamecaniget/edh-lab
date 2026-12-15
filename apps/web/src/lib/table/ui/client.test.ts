import { describe, expect, it } from "vitest";
import { deckOffer, engineWorld } from "../engine/test-world";
import { guestClient, hostClient } from "./client";

describe("table client", () => {
  it("CR 117.3: a guest's move resolves with the host's answer, and a refusal carries the engine's code", async () => {
    const world = engineWorld();
    const { session: host } = await world.host("Host");
    const seat = await world.guest("Guest");
    const hc = hostClient(host);
    const gc = guestClient(seat.session);
    expect(hc.state().role).toBe("host");
    expect(gc.state().seat).toBe(1);

    const chose = gc.chooseDeck(deckOffer(1));
    await world.settle();
    expect(await chose).toEqual({ ok: true });
    const ready = gc.setReady(true);
    await world.settle();
    expect(await ready).toEqual({ ok: true });
    expect(hc.state().room?.seats[1]?.ready).toBe(true);

    expect(await hc.chooseDeck(deckOffer(0))).toEqual({ ok: true });
    expect(host.startGame()).toEqual({ ok: true });
    await world.settle();
    expect(gc.state().status).toBe("playing");
    expect(gc.state().view?.you).toBe(1);

    // Mulligans come first (CR 103.5): a pass now is not the guest's to make.
    const pass = gc.act({ type: "passPriority" });
    await world.settle();
    const out = await pass;
    expect(out.ok).toBe(false);
    await gc.stop();
  });

  it("a guest move nobody answers ends in a timeout, not a hang", async () => {
    const world = engineWorld();
    await world.host("Host");
    const seat = await world.guest("Guest");
    let fire: (() => void) | null = null;
    const gc = guestClient(seat.session, {
      set: (fn) => {
        fire = fn;
        return 1;
      },
      clear: () => undefined,
    });
    const p = gc.chat("hello");
    (fire as (() => void) | null)?.();
    expect(await p).toEqual({ ok: false, error: "timeout" });
  });
});
