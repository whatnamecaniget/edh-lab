/** Review fixes: host proof, caps, byte budget, bans, voting, prompts, save versions. */
import { describe, expect, it } from "vitest";
import { createGuestSession } from "./guest";
import { PROTOCOL } from "./protocol";
import { MemoryHostStore } from "./store";
import { blobGame, MapStorage, room, tableOf, world } from "./test-helpers";

const v = PROTOCOL;

describe("host proof", () => {
  it("refuses every proof when the guest's transport does not know its own peer id", async () => {
    const w = world();
    await w.host();
    const inner = w.hub.transport();
    const transport = { ...inner, selfId: "" };
    const session = createGuestSession({
      transport,
      room,
      hostKey: w.hostKey(),
      name: "Ann",
      storage: new MapStorage(),
    });
    await session.start();
    for (let i = 0; i < 3; i++) {
      await w.settle();
      await session.idle();
    }
    expect(session.state().status).toBe("connecting");
    expect(w.hub.sent(inner.selfId).filter((r) => r.t === "hello")).toHaveLength(0);
  });

  it("refuses the relay attack: a peer that passes the guest's nonce to the host and returns its proof", async () => {
    const w = world();
    const rogue = w.hub.transport();
    await rogue.join(room);
    const h = await w.host();
    const transport = w.hub.transport();
    let forwarded = 0;
    rogue.onMessage((m, from) => {
      const msg = m as { t?: string; nonce?: string; to?: string };
      if (msg.t === "who" && from === transport.selfId)
        rogue.send({ v, t: "who", nonce: msg.nonce }, h.transport.selfId);
      if (msg.t === "proof" && from === h.transport.selfId) {
        // A genuine proof from the host, made out to the rogue.
        expect(msg.to).toBe(rogue.selfId);
        forwarded++;
        rogue.send(m, transport.selfId);
      }
    });
    const storage = new MapStorage();
    const session = createGuestSession({ transport, room, hostKey: w.hostKey(), name: "Ann", storage });
    await session.start();
    for (let i = 0; i < 3; i++) {
      await w.settle();
      await session.idle();
    }
    expect(forwarded).toBeGreaterThan(0);
    const hellos = w.hub.sent(transport.selfId).filter((r) => r.t === "hello");
    expect(hellos.map((r) => r.to)).toEqual([h.transport.selfId]);
    expect(w.hub.sent(transport.selfId).some((r) => r.to === rogue.selfId && r.t === "hello")).toBe(false);
  });
});

describe("bounded state and views", () => {
  it("one guest cannot blow up the game with tokens: core caps refuse, views and saves stay small", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    const ids = Array.from({ length: 10 }, () =>
      g.session.act({ type: "token", face: { oracleId: "t", name: "x".repeat(200) }, count: 100 }),
    );
    g.session.act({ type: "token", face: { oracleId: "t", name: "Soldier" }, count: 200 });
    await w.settle();
    const answers = ids.map((id) => g.acks.find((a) => a.re === id));
    expect(answers.filter((a) => a?.ok)).toHaveLength(3);
    expect(answers.filter((a) => a?.error === "too-many")).toHaveLength(7);
    expect(g.acks.at(-1)).toMatchObject({ ok: false });
    const view = JSON.stringify(g.session.state().view);
    expect(view.length).toBeLessThan(400_000);
    await host.session.idle();
    expect(JSON.stringify((await w.store.load(room.roomId))?.game).length).toBeLessThan(1_000_000);
  });

  it("refuses any move whose view would be too big to send, and rolls the game back", async () => {
    const w = world({ game: blobGame });
    const { host, guests } = await w.game(2);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    host.session.act({ grow: 10 });
    await w.settle();
    const before = JSON.stringify(host.session.game()?.serialise());
    g.session.act({ grow: 1_600_000 });
    await w.settle();
    expect(g.acks.at(-1)).toMatchObject({ ok: false, error: "too-big" });
    expect(JSON.stringify(host.session.game()?.serialise())).toBe(before);
    g.session.act({ grow: 5 });
    await w.settle();
    expect(g.acks.at(-1)).toMatchObject({ ok: true });
  });
});

describe("byte budget", () => {
  it("rate-limits presence apart from other messages", async () => {
    const w = world();
    const { host, guests } = await w.game(3);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    const rooms = () => w.hub.sent(host.transport.selfId).filter((r) => r.t === "room").length;
    const before = rooms();
    for (let i = 0; i < 30; i++) g.session.setAway(i % 2 === 0);
    await w.settle();
    // Three changes at once (the burst), each sent to the two guests.
    expect(rooms() - before).toBeLessThanOrEqual(8);
    w.clock.t += 5_000;
    g.session.setAway(true);
    g.session.setAway(false);
    await w.settle();
    expect(host.session.state().room.seats[1]?.presence).toBe("connected");
  });

  it("slows a seat that costs too many bytes, then shuts it out; the host's figure stays bounded", async () => {
    const w = world({ limits: { seatBytesBurst: 6_000, seatBytesPerSecond: 0 } });
    const { host, guests } = await w.game(3);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    const sent = () => w.hub.bytesSent(host.transport.selfId);
    const before = sent();
    for (let i = 0; i < 40; i++) {
      g.session.act({ type: "life", delta: -1 });
      await w.settle();
    }
    expect(g.acks.some((a) => a.error === "slow-down")).toBe(true);
    expect(sent() - before).toBeLessThan(20_000);
    expect(host.session.state().room.seats[1]?.presence).toBe("disconnected");
    expect(g.session.state()).toMatchObject({ status: "denied", denied: "blocked" });
  });
});

describe("ban list", () => {
  it("a kicked connection cannot sit down again by saying hello", async () => {
    const w = world();
    const h = await w.host();
    const g = await w.guest("Ann");
    h.session.kick(1);
    await w.settle();
    const replies: unknown[] = [];
    g.transport.onMessage((m) => replies.push(m));
    g.transport.send({ v, t: "hello", id: "again", name: "Ann", token: null }, h.transport.selfId);
    await w.settle();
    expect(replies).toContainEqual({ v, t: "denied", reason: "kicked" });
    expect(h.session.state().room.seats).toHaveLength(1);
  });

  it("strikes survive leaving and rejoining, by connection and by seat token, until the host pardons", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    // A token guesser leaves and comes back with the same peer id: still ignored.
    const rogue = w.hub.transport();
    await rogue.join(room);
    await w.settle();
    for (let i = 0; i < 4; i++)
      rogue.send({ v, t: "hello", id: `h${i}`, name: "x", token: `${i}`.repeat(22) }, host.transport.selfId);
    await w.settle();
    await rogue.leave();
    await rogue.join(room);
    await w.settle();
    const replies: unknown[] = [];
    rogue.onMessage((m) => replies.push(m));
    rogue.send({ v, t: "hello", id: "h9", name: "x", token: null }, host.transport.selfId);
    await w.settle();
    expect(replies).toEqual([]);
    // A seat that flooded cannot sign in again with its token.
    const g = guests[0];
    if (!g) throw new Error("no guest");
    for (let i = 0; i < 200; i++) g.transport.send("junk", host.transport.selfId);
    await w.settle();
    await g.session.stop();
    await w.settle();
    const back = await w.guest("G1", g.storage);
    expect(back.session.state()).toMatchObject({ status: "denied", denied: "blocked" });
    expect(host.session.pardon(1)).toEqual({ ok: true });
    await back.session.stop();
    const again = await w.guest("G1", g.storage);
    expect(again.session.state()).toMatchObject({ status: "playing", seat: 1 });
  });
});

describe("consent from the players still at the table", () => {
  it("skips disconnected and eliminated players; the host's yes is then enough", async () => {
    const w = world();
    const { host, guests } = await w.game(4);
    const [a, b, c] = guests;
    if (!a || !b || !c) throw new Error("no guests");
    b.session.act({ type: "life", delta: -40 });
    await c.session.stop();
    await w.settle();
    expect(host.session.state().room.eliminated).toEqual([2]);
    expect(host.session.state().log.map((l) => l.text)).toContain("G2 is out");
    a.session.requestAction({ type: "life", player: 0, delta: -3 });
    await w.settle();
    const request = host.session.state().request;
    expect(request?.votes.map((x) => x.seat)).toEqual([0]);
    b.session.vote(request?.id ?? "", true);
    await w.settle();
    expect(b.acks.at(-1)).toMatchObject({ ok: false, error: "not-voting" });
    host.session.vote(request?.id ?? "", true);
    await w.settle();
    expect(tableOf(host.session).players[0]?.life).toBe(37);
  });
});

describe("prompts for one seat", () => {
  it("sends a seat its own prompt only, and takes its answer", async () => {
    const w = world({ game: blobGame });
    const { host, guests } = await w.game(3);
    const [a, b] = guests;
    if (!a || !b) throw new Error("no guests");
    expect(host.session.state().prompt).toEqual({ pick: "a number" });
    expect(a.session.state().prompt).toBeNull();
    host.session.act({ grow: 1 });
    await w.settle();
    expect(a.session.state().prompt).toEqual({ pick: "a number" });
    expect(b.session.state().prompt).toBeNull();
    expect(
      w.hub.sent(host.transport.selfId).some((r) => r.to === b.transport.selfId && r.t === "prompt"),
    ).toBe(false);
    a.session.answer(7);
    b.session.answer(3);
    await w.settle();
    expect(a.acks.at(-1)).toMatchObject({ ok: true });
    expect(b.acks.at(-1)).toMatchObject({ ok: false, error: "no-prompt" });
    expect((b.session.state().view as { picks: number[] }).picks).toEqual([7]);
  });
});

describe("save versions", () => {
  it("migrates an older save and refuses one it cannot read", async () => {
    const store = new MemoryHostStore();
    const w = world({ game: blobGame, store });
    const { host } = await w.game(2);
    await host.session.idle();
    await host.session.stop();
    const saved = await store.load(room.roomId);
    if (!saved) throw new Error("no save");
    await store.save({ ...saved, gameVersion: 1, game: { seats: 2, len: 5, active: 0 } });
    const again = await w.host();
    expect((again.session.state().view as { text: string }).text).toBe("xxxxx");
    await again.session.stop();
    await store.save({ ...saved, gameVersion: 9 });
    const newer = await w.host();
    expect(newer.session.state().room.phase).toBe("ended");
    expect(newer.session.state().log.map((l) => l.text)).toContain("The saved game could not be restored");
  });

  it("keeps only the last five games in the browser", async () => {
    const store = new MemoryHostStore();
    const w = world({ store });
    await w.host();
    const saved = await store.load(room.roomId);
    if (!saved) throw new Error("no save");
    for (let i = 0; i < 7; i++) await store.save({ ...saved, roomId: `old-${i}`, savedAt: i });
    await store.save({ ...saved, savedAt: 0 });
    await w.host();
    expect(store.saves.size).toBe(5);
    expect(store.saves.has(room.roomId)).toBe(true);
    expect(store.saves.has("old-6")).toBe(true);
    expect(store.saves.has("old-0")).toBe(false);
  });
});
