import { type TableView, viewFor } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { createGuestSession, seatTokenKey } from "./guest";
import { createHostSession } from "./host";
import { type HostMessage, PROTOCOL } from "./protocol";
import { tableGame } from "./table-game";
import { fakeChecker, MapStorage, offer, room, tableOf, world } from "./test-helpers";

const v = PROTOCOL;
const asView = (x: unknown) => x as TableView;

describe("lobby", () => {
  it("seats the host and up to three guests, stores each token, and turns a fifth away", async () => {
    const w = world();
    const h = await w.host();
    const guests = [await w.guest("Ann"), await w.guest("Bob"), await w.guest("Cy")];
    expect(guests.map((g) => g.session.state().seat)).toEqual([1, 2, 3]);
    for (const g of guests) {
      expect(g.session.state().status).toBe("lobby");
      expect(g.storage.getItem(seatTokenKey(room.roomId))).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
    const names = h.session.state().room.seats.map((s) => s.name);
    expect(names).toEqual(["Host", "Ann", "Bob", "Cy"]);
    const late = await w.guest("Dee");
    expect(late.session.state()).toMatchObject({ status: "denied", denied: "full" });
    expect(late.storage.getItem(seatTokenKey(room.roomId))).toBeNull();
  });

  it("needs a legal deck before ready, every guest ready, and two players to start", async () => {
    const w = world();
    const h = await w.host();
    expect(h.session.startGame()).toEqual({ ok: false, error: "too-few" });
    const g = await w.guest("Ann");
    g.session.setReady(true);
    await w.settle();
    expect(g.acks.at(-1)).toMatchObject({ ok: false, error: "no-deck" });
    g.session.chooseDeck(offer("Elves", "illegal"));
    h.session.chooseDeck(offer("Host"));
    await w.settle();
    expect(g.session.state().room?.seats[1]?.deck).toEqual({
      name: "Elves",
      commanders: ["Commander Elves"],
      status: "illegal",
    });
    g.session.setReady(true);
    await w.settle();
    expect(g.acks.at(-1)).toMatchObject({ ok: false, error: "no-deck" });
    h.session.setRules({ allowIllegal: true });
    g.session.setReady(true);
    await w.settle();
    expect(g.acks.at(-1)).toMatchObject({ ok: true });
    h.session.setRules({ allowIllegal: false });
    await w.settle();
    expect(h.session.state().room.seats[1]?.ready).toBe(false);
    expect(h.session.startGame()).toEqual({ ok: false, error: "deck-missing" });
    g.session.chooseDeck(offer("Elves"));
    await w.settle();
    expect(h.session.startGame()).toEqual({ ok: false, error: "not-ready" });
    g.session.setReady(true);
    await w.settle();
    expect(h.session.startGame()).toEqual({ ok: true });
  });

  it("frees a seat when a guest leaves or is removed, and the removed token stops working", async () => {
    const w = world();
    const h = await w.host();
    const a = await w.guest("Ann");
    const b = await w.guest("Bob");
    a.session.leave();
    await w.settle();
    expect(a.session.state()).toMatchObject({ status: "denied", denied: "left" });
    expect(b.session.state().seat).toBe(1);
    expect(h.session.kick(1)).toEqual({ ok: true });
    await w.settle();
    expect(b.session.state().denied).toBe("kicked");
    const again = await w.guest("Bob", b.storage);
    expect(again.session.state().denied).toBe("bad-token");
    expect(h.session.state().room.seats).toHaveLength(1);
  });
});

describe("game sync", () => {
  it("sends each seat one full view at the start, then only diffs that rebuild the host's view", async () => {
    const w = world();
    const { host, guests } = await w.game(4);
    const hostId = host.transport.selfId;
    for (const g of guests) {
      const full = w.hub.sent(hostId).filter((r) => r.to === g.transport.selfId && r.t === "full");
      expect(full).toHaveLength(1);
      const view = asView(g.session.state().view);
      const seat = g.session.state().seat ?? -1;
      expect(view.you).toBe(seat);
      expect(view.players.filter((p) => p.hand.cards !== null).map((p) => p.seat)).toEqual([seat]);
    }
    // Past the mulligan stage (turn 0) and round the table.
    for (let i = 0; i < 4; i++) {
      const active = tableOf(host.session).active;
      if (active === 0) host.session.act({ type: "passTurn" });
      else guests[active - 1]?.session.act({ type: "passTurn" });
      await w.settle();
    }
    const active = tableOf(host.session).active;
    if (active === 0) host.session.act({ type: "draw" });
    else guests[active - 1]?.session.act({ type: "draw" });
    await w.settle();
    const s = tableOf(host.session);
    for (const g of guests) expect(g.session.state().view).toEqual(viewFor(s, g.session.state().seat ?? -1));
    expect(host.session.state().view).toEqual(viewFor(s, 0));
    expect(w.hub.sent(hostId).filter((r) => r.t === "full")).toHaveLength(3);
  });

  it("refuses a guest's forged allowed, seat or actor: the seat comes from the connection", async () => {
    const w = world();
    const { host, guests } = await w.game(3);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    const before = tableOf(host.session).players.map((p) => p.life);
    g.transport.send(
      {
        v,
        t: "intent",
        id: "forged-1",
        intent: { type: "life", player: 2, delta: -5, allowed: true },
        allowed: true,
        seat: 0,
        actor: 0,
      },
      host.transport.selfId,
    );
    await w.settle();
    expect(g.acks.find((a) => a.re === "forged-1")).toEqual({
      v,
      t: "ack",
      re: "forged-1",
      ok: false,
      error: "not-yours",
      consent: true,
    });
    expect(tableOf(host.session).players.map((p) => p.life)).toEqual(before);
    // Their own life is theirs to change.
    g.session.act({ type: "life", delta: -3 });
    await w.settle();
    expect(tableOf(host.session).players[1]?.life).toBe(37);
  });

  it("a trusted table lets guests change other players' things, but undo still needs consent", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    host.session.setRules({ trusted: true });
    guests[0]?.session.act({ type: "life", player: 0, delta: -2 });
    await w.settle();
    expect(tableOf(host.session).players[0]?.life).toBe(38);
    host.session.act({ type: "life", delta: -1 });
    guests[0]?.session.act({ type: "undo" });
    await w.settle();
    expect(guests[0]?.acks.at(-1)).toMatchObject({ ok: false, error: "not-your-undo", consent: true });
  });

  it("applies a message delivered twice only once, and answers both times", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    w.hub.duplicate = true;
    const hand = tableOf(host.session).players[1]?.zones.hand.length ?? 0;
    const ids = [g.session.act({ type: "draw" }), g.session.chat("hello")];
    await w.settle();
    expect(tableOf(host.session).players[1]?.zones.hand.length).toBe(hand + 1);
    const answers = g.acks.filter((a) => ids.includes(a.re));
    expect(answers.length).toBeGreaterThanOrEqual(4);
    expect(answers.every((a) => a.ok)).toBe(true);
    expect(host.session.state().chat.map((l) => l.text)).toEqual(["hello"]);
    expect(g.session.state().chat.map((l) => l.text)).toEqual(["hello"]);
    expect(g.session.state().pending).toBe(0);
    expect(g.session.state().view).toEqual(viewFor(tableOf(host.session), 1));
  });
});

describe("reconnect", () => {
  it("a guest who reloads gets the same seat back with one full view", async () => {
    const w = world();
    const { host, guests } = await w.game(3);
    const g = guests[1];
    if (!g) throw new Error("no guest");
    await g.session.stop();
    await w.settle();
    expect(host.session.state().room.seats[2]?.presence).toBe("disconnected");
    host.session.act({ type: "life", delta: -1 });
    await w.settle();
    const back = await w.guest("Bob again", g.storage);
    expect(back.session.state()).toMatchObject({ status: "playing", seat: 2 });
    expect(back.session.state().view).toEqual(viewFor(tableOf(host.session), 2));
    const full = w.hub
      .sent(host.transport.selfId)
      .filter((r) => r.to === back.transport.selfId && r.t === "full");
    expect(full).toHaveLength(1);
    expect(host.session.state().room.seats[2]).toMatchObject({ name: "G2", presence: "connected" });
  });

  it("a second tab with the same token replaces the first", async () => {
    const w = world();
    const { guests } = await w.game(2);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    const tab = await w.guest("G1", g.storage);
    expect(tab.session.state().seat).toBe(1);
    expect(g.session.state()).toMatchObject({ status: "denied", denied: "replaced" });
  });

  it("the host's reload restores the game from its save and guests rejoin by themselves", async () => {
    const w = world();
    const { host, guests } = await w.game(4);
    host.session.act({ type: "passTurn" });
    host.session.chat("brb");
    await w.settle();
    const before = structuredClone(tableOf(host.session));
    await host.session.idle();
    await host.session.stop();
    await w.settle();
    for (const g of guests) expect(g.session.state().status).toBe("host-lost");
    // Nobody else can take over: a guest's queued message waits for the real host.
    guests[0]?.session.chat("still here?");
    const again = await w.host();
    await w.settle();
    expect(again.session.state().restored).toBe(true);
    expect(tableOf(again.session)).toEqual(before);
    for (const g of guests) {
      const seat = g.session.state().seat ?? -1;
      expect(g.session.state().status).toBe("playing");
      expect(g.session.state().view).toEqual(viewFor(tableOf(again.session), seat));
      const full = w.hub
        .sent(again.transport.selfId)
        .filter((r) => r.to === g.transport.selfId && r.t === "full");
      expect(full).toHaveLength(1);
    }
    expect(again.session.state().chat.map((l) => l.text)).toEqual(["brb", "still here?"]);
    expect(guests[0]?.session.state().pending).toBe(0);
  });

  it("does not apply a move twice when the guest sends it again after the host's reload", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    const message = { v, t: "intent", id: "move-1", intent: { type: "life", delta: -2 } };
    g.transport.send(message, host.transport.selfId);
    await w.settle();
    await host.session.idle();
    await host.session.stop();
    await w.settle();
    const again = await w.host();
    await w.settle();
    g.transport.send(message, again.transport.selfId);
    await w.settle();
    expect(tableOf(again.session).players[1]?.life).toBe(38);
    expect(g.acks.filter((a) => a.re === "move-1")).toHaveLength(2);
  });

  it("shows the host as lost and ignores any other peer claiming the table meanwhile", async () => {
    const w = world();
    const { host, guests } = await w.game(3);
    const [a, b] = guests;
    if (!a || !b) throw new Error("no guests");
    await host.session.stop();
    await w.settle();
    expect(a.session.state().status).toBe("host-lost");
    const view = a.session.state().view;
    b.transport.send(
      { v, t: "full", seq: 1, view: { stolen: true } } satisfies HostMessage,
      a.transport.selfId,
    );
    b.transport.send(
      { v, t: "room", room: { phase: "ended", you: 1, seats: [], trusted: true, allowIllegal: true } },
      a.transport.selfId,
    );
    await w.settle();
    expect(a.session.state().status).toBe("host-lost");
    expect(a.session.state().view).toEqual(view);
  });
});

describe("hostile peers", () => {
  it("denies a wrong token, a new player once the game is on, and ignores a token guesser", async () => {
    const w = world();
    const { host } = await w.game(2);
    const storage = new MapStorage();
    storage.setItem(seatTokenKey(room.roomId), "A".repeat(22));
    const thief = await w.guest("Thief", storage);
    expect(thief.session.state()).toMatchObject({ status: "denied", denied: "bad-token", view: null });
    const newcomer = await w.guest("Late");
    expect(newcomer.session.state()).toMatchObject({ status: "denied", denied: "started" });
    // Raw guesses: after a few wrong tokens the connection is ignored, even with the right one.
    const rogue = w.hub.transport();
    await rogue.join(room);
    const replies: unknown[] = [];
    rogue.onMessage((m) => replies.push(m));
    await w.settle();
    for (let i = 0; i < 4; i++)
      rogue.send({ v, t: "hello", id: `h${i}`, name: "x", token: `${i}`.repeat(22) }, host.transport.selfId);
    await w.settle();
    expect(replies).toHaveLength(4);
    const real = (await w.store.load(room.roomId))?.seats[1]?.token ?? "";
    rogue.send({ v, t: "hello", id: "h9", name: "x", token: real }, host.transport.selfId);
    await w.settle();
    expect(replies).toHaveLength(4);
    const sent = w.hub.sent(host.transport.selfId).filter((r) => r.to === rogue.selfId && r.t === "full");
    expect(sent).toHaveLength(0);
  });

  it("sends the seat token only to the proven host, never to another peer", async () => {
    const w = world();
    const h = await w.host();
    const rogue = w.hub.transport();
    await rogue.join(room);
    await w.settle();
    const ann = await w.guest("Ann");
    await ann.session.stop();
    await w.settle();
    const back = await w.guest("Ann", ann.storage);
    expect(back.session.state().seat).toBe(1);
    for (const g of [ann, back]) {
      const hellos = w.hub.sent(g.transport.selfId).filter((r) => r.t === "hello");
      expect(hellos.map((r) => r.to)).toEqual([h.transport.selfId]);
    }
  });

  it("refuses a peer posing as host, including one that forwards the real host's proof", async () => {
    const w = world();
    const rogue = w.hub.transport();
    await rogue.join(room);
    const h = await w.host();
    const transport = w.hub.transport();
    // The rogue answers every "who" with a made-up proof and a fake welcome, and forwards the nonce to the
    // real host to pass its proof on as its own.
    rogue.onMessage((m, from) => {
      const msg = m as { t?: string; nonce?: string };
      if (msg.t === "who" && from === transport.selfId) {
        rogue.send({ v, t: "proof", nonce: msg.nonce, to: from, sig: "A".repeat(86) }, from);
        rogue.send({ v, t: "who", nonce: msg.nonce }, h.transport.selfId);
        rogue.send(
          {
            v,
            t: "welcome",
            seat: 3,
            token: "B".repeat(22),
            room: { phase: "lobby", you: 3, seats: [], trusted: false, allowIllegal: false },
            chat: [],
            log: [],
            request: null,
          },
          from,
        );
      }
      if (msg.t === "proof" && from === h.transport.selfId) rogue.send(m, transport.selfId);
    });
    const storage = new MapStorage();
    const session = createGuestSession({ transport, room, hostKey: w.hostKey(), name: "Ann", storage });
    await session.start();
    for (let i = 0; i < 3; i++) {
      await w.settle();
      await session.idle();
    }
    await w.settle();
    const hellos = w.hub.sent(transport.selfId).filter((r) => r.t === "hello");
    expect(hellos.map((r) => r.to)).toEqual([h.transport.selfId]);
    expect(session.state()).toMatchObject({ status: "lobby", seat: 1 });
    expect(storage.getItem(seatTokenKey(room.roomId))).not.toBe("B".repeat(22));
  });

  it("drops garbage, oversized and prototype-polluting messages, and blocks a flood", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    const to = host.transport.selfId;
    const before = structuredClone(tableOf(host.session));
    const acks = g.acks.length;
    const junk: unknown[] = [
      "hello",
      42,
      null,
      [1, 2, 3],
      { v: 1, t: "count", by: 1 },
      { v, t: "intent" },
      { v, t: "intent", id: "../../etc", intent: { type: "draw" } },
      { v, t: "chat", id: "c1", text: "x".repeat(5000) },
      { v, t: "intent", id: "big", intent: { type: "draw", pad: "x".repeat(40_000) } },
      JSON.parse('{"v":2,"t":"intent","id":"proto","intent":{"__proto__":{"polluted":1},"type":"draw"}}'),
      { v, t: "intent", id: "deep", intent: JSON.parse(`${"[".repeat(50)}${"]".repeat(50)}`) },
    ];
    for (const m of junk) g.transport.send(m, to);
    await w.settle();
    expect(tableOf(host.session)).toEqual(before);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(g.acks).toHaveLength(acks);
    // Bad moves get a refusal, not a crash.
    g.session.act({ type: "move", cards: "everything", to: { zone: "hand" } });
    await w.settle();
    expect(g.acks.at(-1)).toMatchObject({ ok: false, error: expect.any(String) });
    // A flood: the burst passes, the rest is dropped and the connection is ignored.
    for (let i = 0; i < 200; i++) g.transport.send({ v, t: "chat", id: `f${i}`, text: "spam" }, to);
    await w.settle();
    expect(host.session.state().chat.length).toBeLessThanOrEqual(5);
    expect(host.session.state().room.seats[1]?.presence).toBe("disconnected");
  });
});

describe("chat, log, presence", () => {
  it("cleans chat to plain text, caps it, and slows a fast talker", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    const g = guests[0];
    if (!g) throw new Error("no guest");
    expect(g.session.chat("   ")).toBeNull();
    expect(g.session.chat("x".repeat(201))).toBeNull();
    g.session.chat(`hi${String.fromCharCode(0x202e)}<b>there</b>${String.fromCharCode(10, 7)}`);
    await w.settle();
    expect(host.session.state().chat[0]).toMatchObject({ seat: 1, text: "hi <b>there</b>" });
    for (let i = 0; i < 6; i++) g.session.chat(`line ${i}`);
    await w.settle();
    expect(g.acks.at(-1)).toMatchObject({ ok: false, error: "slow-down" });
    w.clock.t += 10_000;
    g.session.chat("later");
    await w.settle();
    expect(host.session.state().chat.at(-1)?.text).toBe("later");
  });

  it("logs moves in public words only: never a hidden card", async () => {
    const w = world();
    const { host, guests } = await w.game(2);
    host.session.act({ type: "passTurn" });
    await w.settle();
    guests[0]?.session.act({ type: "passTurn" });
    await w.settle();
    const s = tableOf(host.session);
    const hidden = s.players.flatMap((p) => [...p.zones.hand, ...p.zones.library].map((c) => c.face.name));
    if (s.active === 0) host.session.act({ type: "draw" });
    else guests[0]?.session.act({ type: "draw" });
    await w.settle();
    const log = guests[0]?.session.state().log ?? [];
    expect(log.at(-1)?.text).toMatch(/drew 1 card$/);
    for (const line of log) for (const name of hidden) expect(line.text).not.toContain(name);
  });

  it("shows players as connected, away or disconnected", async () => {
    const w = world();
    const { host, guests } = await w.game(3);
    guests[0]?.session.setAway(true);
    await guests[1]?.session.stop();
    await w.settle();
    const expected = ["connected", "away", "disconnected"];
    expect(host.session.state().room.seats.map((s) => s.presence)).toEqual(expected);
    expect(guests[0]?.session.state().room?.seats.map((s) => s.presence)).toEqual(expected);
    guests[0]?.session.setAway(false);
    await w.settle();
    expect(host.session.state().room.seats[1]?.presence).toBe("connected");
  });
});

describe("requests that need consent", () => {
  /** Four players past the mulligan stage, seat 1 active and just after drawing a card. */
  async function drawn() {
    const w = world();
    const { host, guests } = await w.game(4);
    while (tableOf(host.session).turn === 0 || tableOf(host.session).active !== 1) {
      const active = tableOf(host.session).active;
      if (active === 0) host.session.act({ type: "passTurn" });
      else guests[active - 1]?.session.act({ type: "passTurn" });
      await w.settle();
    }
    guests[0]?.session.act({ type: "draw" });
    await w.settle();
    return { w, host, guests };
  }

  it("CR 400.2: undoing a draw needs every other player's yes; then it is undone", async () => {
    const { w, host, guests } = await drawn();
    const [a, b, c] = guests;
    if (!a || !b || !c) throw new Error("no guests");
    const hand = tableOf(host.session).players[1]?.zones.hand.length ?? 0;
    a.session.act({ type: "undo" });
    await w.settle();
    expect(a.acks.at(-1)).toMatchObject({ ok: false, error: "undo-reveals", consent: true });
    a.session.requestUndo();
    await w.settle();
    const request = b.session.state().request;
    expect(request).toMatchObject({ by: 1, kind: "undo" });
    expect(request?.votes.map((x) => x.seat)).toEqual([0, 2, 3]);
    b.session.vote(request?.id ?? "", true);
    c.session.vote(request?.id ?? "", true);
    a.session.vote(request?.id ?? "", true);
    await w.settle();
    expect(a.acks.at(-1)).toMatchObject({ ok: false, error: "own-request" });
    expect(tableOf(host.session).players[1]?.zones.hand.length).toBe(hand);
    host.session.vote(request?.id ?? "", true);
    await w.settle();
    expect(tableOf(host.session).players[1]?.zones.hand.length).toBe(hand - 1);
    expect(c.session.state().request).toBeNull();
    expect(c.session.state().view).toEqual(viewFor(tableOf(host.session), 3));
  });

  it("one no refuses it; the host can approve alone; a new move drops an open request", async () => {
    const { w, host, guests } = await drawn();
    const [a, b] = guests;
    if (!a || !b) throw new Error("no guests");
    const hand = () => tableOf(host.session).players[1]?.zones.hand.length ?? 0;
    const start = hand();
    a.session.requestUndo();
    await w.settle();
    b.session.vote(b.session.state().request?.id ?? "", false);
    await w.settle();
    expect(a.session.state().request).toBeNull();
    expect(hand()).toBe(start);
    a.session.requestUndo();
    await w.settle();
    host.session.decide(host.session.state().request?.id ?? "", true);
    await w.settle();
    expect(hand()).toBe(start - 1);
    a.session.act({ type: "draw" });
    a.session.requestUndo();
    await w.settle();
    expect(a.session.state().request).not.toBeNull();
    a.session.act({ type: "life", delta: -1 });
    await w.settle();
    expect(a.session.state().request).toBeNull();
    expect(
      a.session
        .state()
        .log.map((l) => l.text)
        .join("|"),
    ).toMatch(/moved on/);
  });

  it("asks the table for a move on another player's things", async () => {
    const { w, host, guests } = await drawn();
    const [a, b, c] = guests;
    if (!a || !b || !c) throw new Error("no guests");
    a.session.requestAction({ type: "life", player: 2, delta: -4 });
    await w.settle();
    const id = b.session.state().request?.id ?? "";
    expect(b.session.state().request?.label).toMatch(/G1 asks to do this: changed G2's life by -4/);
    for (const g of [b, c]) g.session.vote(id, true);
    host.session.vote(id, true);
    await w.settle();
    expect(tableOf(host.session).players[2]?.life).toBe(36);
  });
});

describe("four-player game through the fake transport", () => {
  it("lobby, start, play, a guest reload, a host reload, and everyone still agrees with the host", async () => {
    const w = world();
    const { host, guests } = await w.game(4);
    const act = (seat: number, intent: unknown) =>
      seat === 0 ? host.session.act(intent) : guests[seat - 1]?.session.act(intent);
    for (let round = 0; round < 12; round++) {
      const active = tableOf(host.session).active;
      if (round > 3) {
        act(active, { type: "draw" });
        act(active, { type: "life", delta: -1 });
      }
      if (round === 5) {
        const g = guests[2];
        if (g) {
          await g.session.stop();
          await w.settle();
          guests[2] = await w.guest("G3", g.storage);
        }
      }
      if (round === 8) {
        await host.session.idle();
        await host.session.stop();
        await w.settle();
        const again = await w.host();
        host.session = again.session;
        host.transport = again.transport;
      }
      act(active, { type: "passTurn" });
      guests[0]?.session.chat(`round ${round}`);
      w.clock.t += 3_000;
      await w.settle();
    }
    const s = tableOf(host.session);
    expect(s.turn).toBe(12);
    expect(s.players.map((p) => p.life)).toEqual([38, 38, 38, 38]);
    for (const g of guests) {
      expect(g?.session.state().status).toBe("playing");
      expect(g?.session.state().view).toEqual(viewFor(s, g?.session.state().seat ?? -1));
      expect(g?.session.state().pending).toBe(0);
    }
    expect(host.session.state().chat).toHaveLength(12);
  });
});

describe("host transfer hook", () => {
  it("answers unsupported without a hook", async () => {
    const w = world();
    const transport = w.hub.transport();
    const h = createHostSession({
      transport,
      room,
      game: tableGame,
      checkDeck: fakeChecker,
      store: w.store,
      name: "H",
    });
    await h.start();
    expect(await h.transferHost(1)).toEqual({ ok: false, error: "unsupported" });
    await h.stop();
  });
});
