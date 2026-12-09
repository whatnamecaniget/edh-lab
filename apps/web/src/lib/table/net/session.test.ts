import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHub } from "./memory";
import { createSession, type Session } from "./session";
import type { Transport } from "./transport";

const room = { roomId: "r".repeat(22), secret: "s".repeat(43) };
const TIMEOUT = 30_000;

function setup() {
  const hub = createMemoryHub();
  const make = async (role: "host" | "guest", transport: Transport = hub.transport()) => {
    const session = createSession({ transport, role, room, timeoutMs: TIMEOUT });
    await session.start();
    return session;
  };
  return { hub, make };
}
const view = (s: Session) => s.view();

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("table session", () => {
  it("syncs counter and chat between a host and three guests", async () => {
    const { make } = setup();
    const host = await make("host");
    expect(view(host).status).toBe("waiting");
    const guests = [await make("guest"), await make("guest"), await make("guest")];
    expect(guests.map((g) => view(g).seat)).toEqual([1, 2, 3]);
    guests[0]?.count(1);
    host.count(1);
    guests[2]?.chat("hello");
    for (const s of [host, ...guests]) {
      expect(view(s)).toMatchObject({ status: "connected", players: 4, counter: 2 });
      expect(view(s).chat).toEqual([{ seat: 3, text: "hello" }]);
    }
  });

  it("turns a fifth player away", async () => {
    const { make } = setup();
    const host = await make("host");
    for (let i = 0; i < 3; i++) await make("guest");
    const late = await make("guest");
    expect(view(late).status).toBe("full");
    expect(view(host).players).toBe(4);
  });

  it("frees the seat when a guest leaves", async () => {
    const { make } = setup();
    const host = await make("host");
    const a = await make("guest");
    await make("guest");
    await a.stop();
    expect(view(host).players).toBe(2);
    expect(view(await make("guest")).seat).toBe(1);
  });

  it("keeps the last 20 chat lines and ignores empty or oversized ones", async () => {
    const { make } = setup();
    const host = await make("host");
    for (let i = 0; i < 25; i++) host.chat(`line ${i}`);
    host.chat("   ");
    host.chat("x".repeat(201));
    expect(view(host).chat).toHaveLength(20);
    expect(view(host).chat[0]?.text).toBe("line 5");
  });

  it("host ignores junk from a peer", async () => {
    const { hub, make } = setup();
    const host = await make("host");
    const rogue = hub.transport();
    await rogue.join(room);
    rogue.send({ v: 1, t: "state", counter: 99, players: 1, you: 1, chat: [] });
    rogue.send({ v: 1, t: "count", by: 1000 });
    rogue.send("<img src=x>");
    expect(view(host).counter).toBe(0);
  });

  it("a guest only takes state from the host it first heard", async () => {
    const { hub, make } = setup();
    await make("host");
    const guest = await make("guest");
    const rogue = hub.transport();
    await rogue.join(room);
    rogue.send({ v: 1, t: "state", counter: 99, players: 2, you: 1, chat: [] });
    rogue.send({ v: 1, t: "full" });
    expect(view(guest)).toMatchObject({ status: "connected", counter: 0 });
  });

  it("a guest with no host fails after the timeout, and recovers if the host appears", async () => {
    const { make } = setup();
    const guest = await make("guest");
    vi.advanceTimersByTime(TIMEOUT - 1);
    expect(view(guest).status).toBe("connecting");
    vi.advanceTimersByTime(1);
    expect(view(guest).status).toBe("failed");
    await make("host");
    expect(view(guest).status).toBe("connected");
  });

  it("a host nobody reaches is told so after the timeout", async () => {
    const { make } = setup();
    const host = await make("host");
    vi.advanceTimersByTime(TIMEOUT);
    expect(view(host)).toMatchObject({ status: "waiting", slow: true });
    await make("guest");
    expect(view(host)).toMatchObject({ status: "connected", slow: false });
  });

  it("a guest sees the host leave, then fails after the timeout", async () => {
    const { make } = setup();
    const host = await make("host");
    const guest = await make("guest");
    await host.stop();
    expect(view(guest).status).toBe("host-left");
    vi.advanceTimersByTime(TIMEOUT);
    expect(view(guest).status).toBe("failed");
  });

  it("retry leaves and joins again", async () => {
    const { hub, make } = setup();
    const transport = hub.transport();
    const leave = vi.spyOn(transport, "leave");
    const guest = await make("guest", transport);
    vi.advanceTimersByTime(TIMEOUT);
    await guest.retry();
    expect(leave).toHaveBeenCalled();
    expect(view(guest).status).toBe("connecting");
    await make("host");
    expect(view(guest).status).toBe("connected");
  });

  // Two quick "Try again" clicks used to join twice; Trystero throws "already joined" on the second join.
  it("two retries while one is running join once and end like one retry", async () => {
    const { hub, make } = setup();
    const inner = hub.transport();
    let joins = 0;
    let open = false;
    let gated = false;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow: Transport = {
      async join(given) {
        if (open) throw new Error("already joined");
        open = true;
        joins++;
        if (gated) await gate;
        return inner.join(given);
      },
      async leave() {
        open = false;
        return inner.leave();
      },
      send: (message, to) => inner.send(message, to),
      onMessage: (handler) => inner.onMessage(handler),
      onPeer: (handler) => inner.onPeer(handler),
    };
    const guest = createSession({ transport: slow, role: "guest", room, timeoutMs: TIMEOUT });
    await guest.start();
    expect(joins).toBe(1);
    gated = true;
    joins = 0;
    const first = guest.retry();
    const second = guest.retry();
    release();
    await Promise.all([first, second]);
    expect(joins).toBe(1);
    expect(view(guest)).toMatchObject({ status: "connecting", problem: null });
    await make("host");
    expect(view(guest)).toMatchObject({ status: "connected" });
  });

  it("a retry after an earlier retry has finished still joins", async () => {
    const { hub, make } = setup();
    const inner = hub.transport();
    let joins = 0;
    const counting: Transport = {
      join: (given) => {
        joins++;
        return inner.join(given);
      },
      leave: () => inner.leave(),
      send: (message, to) => inner.send(message, to),
      onMessage: (handler) => inner.onMessage(handler),
      onPeer: (handler) => inner.onPeer(handler),
    };
    const guest = createSession({ transport: counting, role: "guest", room, timeoutMs: TIMEOUT });
    await guest.start();
    await guest.retry();
    await guest.retry();
    expect(joins).toBe(3);
    await make("host");
    expect(view(guest)).toMatchObject({ status: "connected" });
  });

  it("stop during a retry's leave keeps the session closed and does not join", async () => {
    const { hub, make } = setup();
    const inner = hub.transport();
    let joins = 0;
    let gated = false;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow: Transport = {
      join(given) {
        joins++;
        return inner.join(given);
      },
      async leave() {
        if (gated) await gate;
        return inner.leave();
      },
      send: (message, to) => inner.send(message, to),
      onMessage: (handler) => inner.onMessage(handler),
      onPeer: (handler) => inner.onPeer(handler),
    };
    const guest = createSession({ transport: slow, role: "guest", room, timeoutMs: TIMEOUT });
    await guest.start();
    expect(joins).toBe(1);
    gated = true;
    const retrying = guest.retry();
    const stopping = guest.stop();
    release();
    await Promise.all([retrying, stopping]);
    expect(joins).toBe(1);
    expect(view(guest)).toMatchObject({ status: "closed" });
    await make("host");
    expect(view(guest)).toMatchObject({ status: "closed" });
  });

  it("a retry whose leave fails clears the in-flight marker so the next retry runs", async () => {
    const { hub, make } = setup();
    const inner = hub.transport();
    let joins = 0;
    let failNextLeave = false;
    const flaky: Transport = {
      join(given) {
        joins++;
        return inner.join(given);
      },
      async leave() {
        if (failNextLeave) {
          failNextLeave = false;
          throw new Error("leave broke");
        }
        return inner.leave();
      },
      send: (message, to) => inner.send(message, to),
      onMessage: (handler) => inner.onMessage(handler),
      onPeer: (handler) => inner.onPeer(handler),
    };
    const guest = createSession({ transport: flaky, role: "guest", room, timeoutMs: TIMEOUT });
    await guest.start();
    failNextLeave = true;
    await expect(guest.retry()).rejects.toThrow("leave broke");
    await guest.retry();
    expect(joins).toBe(2);
    await make("host");
    expect(view(guest)).toMatchObject({ status: "connected" });
  });

  it("hands the relay to the transport on every join", async () => {
    const { hub } = setup();
    const inner = hub.transport();
    const join = vi.spyOn(inner, "join");
    const turn = [{ urls: ["turn:relay.example.test:80"], username: "u", credential: "c" }];
    const guest = createSession({ transport: inner, role: "guest", room, turn });
    await guest.start();
    await guest.retry();
    expect(join.mock.calls.map(([given]) => given.turn)).toEqual([turn, turn]);
  });

  it("reports a transport that cannot start", async () => {
    const { make } = setup();
    const broken: Transport = {
      join: () => Promise.reject(new Error("no WebRTC")),
      leave: () => Promise.resolve(),
      send: () => {},
      onMessage: () => () => {},
      onPeer: () => () => {},
    };
    expect(view(await make("guest", broken))).toMatchObject({ status: "failed", problem: "unavailable" });
  });

  it("leaves again when stopped while the join is still in progress", async () => {
    let finish = () => {};
    const left = vi.fn(() => Promise.resolve());
    const slow: Transport = {
      join: () => new Promise<void>((resolve) => (finish = resolve)),
      leave: left,
      send: () => {},
      onMessage: () => () => {},
      onPeer: () => () => {},
    };
    const session = createSession({ transport: slow, role: "guest", room });
    const started = session.start();
    await session.stop();
    finish();
    await started;
    expect(left).toHaveBeenCalledTimes(2);
  });

  it("records why the transport says it could not connect", async () => {
    const { hub, make } = setup();
    const guest = await make("guest");
    hub.problem("peer-connect-failed");
    vi.advanceTimersByTime(TIMEOUT);
    expect(view(guest)).toMatchObject({ status: "failed", problem: "peer-connect-failed" });
  });

  it("stops quietly: no timer and no changes after stop", async () => {
    const { make } = setup();
    const onChange = vi.fn();
    const guest = await make("guest");
    await guest.stop();
    guest.subscribe(onChange);
    onChange.mockClear();
    await make("host");
    vi.advanceTimersByTime(TIMEOUT);
    expect(onChange).not.toHaveBeenCalled();
  });
});
