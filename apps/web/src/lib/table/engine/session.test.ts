import { engine } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import type { HostSession } from "../session/host";
import { createHostSession } from "../session/host";
import { type LogLine, PROTOCOL } from "../session/protocol";
import { tableGame } from "../session/table-game";
import { fakeChecker, offer, room, tableOf } from "../session/test-helpers";
import { RUNTIME } from "./engine-game";
import { deckOffer, engineOf, engineWorld, type Seat } from "./test-world";

const v = PROTOCOL;

type Intent = engine.Intent;
type World = ReturnType<typeof engineWorld>;
type Mover = (intent: Intent) => Promise<boolean>;

const hostMover =
  (host: HostSession): Mover =>
  async (intent) =>
    host.act(intent).ok;

const guestMover =
  (w: World, g: Seat): Mover =>
  async (intent) => {
    const id = g.session.act(intent);
    await w.settle();
    const ack = g.acks.find((a) => a.re === id);
    if (ack === undefined) throw new Error(`no answer to ${JSON.stringify(intent)}`);
    if (ack.error === "slow-down") throw new Error("the guest was slowed down");
    return ack?.ok === true;
  };

/**
 * Plays on through the real host: bot timers fire as scheduled, and the people's moves (chosen for them by a
 * basic bot from their own seat's sight) go through the session like a click would. Stops when the game is over,
 * past `turnCap`, after `maxSteps`, or when `stop` says so.
 */
async function play(
  w: World,
  host: HostSession,
  people: Map<number, Mover>,
  opts: { turnCap?: number; maxSteps?: number; stop?: () => boolean; after?: () => void } = {},
): Promise<{ steps: number; people: number }> {
  const rng = engine.bots.createRng(99);
  const repeats = new Map<string, number>();
  let moves = 0;
  let steps = 0;
  for (; steps < (opts.maxSteps ?? 50_000); steps++) {
    // A couple of seconds a move, as at a real table (the host's rate limits run on this clock).
    w.clock.t += 2_000;
    const s = engineOf(host).state;
    if (s.phase === "ended" || (s.turn?.turn.number ?? 0) > (opts.turnCap ?? 200) || opts.stop?.()) break;
    if (w.timers.run()) {
      await w.settle();
      opts.after?.();
      continue;
    }
    const waiting = engine.pendingActors(s);
    const seat = waiting.find((i) => people.has(i));
    const mover = seat === undefined ? undefined : people.get(seat);
    if (seat === undefined || !mover) throw new Error(`stalled: the game waits on ${waiting.join(", ")}`);
    const ranked = engine.bots.botRank(s, seat, "basic", rng, RUNTIME).intents;
    let moved = false;
    for (const intent of [...ranked, { type: "passPriority" } as Intent]) {
      const key = `${seat}:${JSON.stringify(intent)}`;
      if ((repeats.get(key) ?? 0) >= 3 && !["passPriority", "answerDecision"].includes(intent.type)) continue;
      if (await mover(intent)) {
        repeats.set(key, (repeats.get(key) ?? 0) + 1);
        moved = true;
        break;
      }
    }
    if (!moved)
      throw new Error(
        `seat ${seat} could not move: ${JSON.stringify(ranked).slice(0, 300)} ${JSON.stringify(engine.legalIntents(s, seat)).slice(0, 300)}`,
      );
    if (!engine.pendingActors(engineOf(host).state).includes(seat)) repeats.clear();
    moves++;
    await w.settle();
    opts.after?.();
  }
  return { steps, people: moves };
}

/** Every log line the host writes from now on, in order (the session keeps only the last 50). */
function logOf(host: HostSession): () => LogLine[] {
  const lines = new Map<number, LogLine>();
  host.subscribe((s) => {
    for (const l of s.log) lines.set(l.n, l);
  });
  return () => [...lines.values()];
}

/** Records the seats the bots move for (the game object is new after a host reload: wrap it again). */
function botSeats(host: HostSession, into: number[]): void {
  const g = engineOf(host);
  const move = g.botMove?.bind(g);
  if (!move) throw new Error("no bots");
  (g as { botMove: typeof move }).botMove = (seat, level) => {
    into.push(seat);
    return move(seat, level);
  };
}

describe("1 person and 3 bots", () => {
  it("play a whole game through the real host: bots move after their thinking time and never for the person", async () => {
    const w = engineWorld();
    const h = await w.host("Ann");
    expect(h.session.chooseDeck(deckOffer(0))).toEqual({ ok: true });
    expect(h.session.addBot("basic", deckOffer(1))).toEqual({ ok: true });
    expect(h.session.addBot("threat-aware", deckOffer(2))).toEqual({ ok: true });
    expect(h.session.addBot("random", deckOffer(3))).toEqual({ ok: true });
    expect(h.session.addBot("basic", deckOffer(1))).toEqual({ ok: false, error: "full" });
    const log = logOf(h.session);
    expect(h.session.startGame()).toEqual({ ok: true });
    await w.settle();
    const moved: number[] = [];
    botSeats(h.session, moved);
    await play(w, h.session, new Map([[0, hostMover(h.session)]]), { turnCap: 150 });
    const s = engineOf(h.session).state;
    expect(s.phase).toBe("ended");
    const room = h.session.state().room;
    expect(room.over).toBe(true);
    expect(room.winners).toEqual(s.result?.winner === null || s.result === null ? [] : [s.result.winner]);
    expect(room.eliminated.length).toBeGreaterThanOrEqual(3);
    // Bots moved for their own seats only, each after a thinking time from the engine's hint.
    expect(moved.length).toBeGreaterThan(100);
    expect(new Set(moved).has(0)).toBe(false);
    expect(w.timers.delays.filter((d) => d > 0 && d < 1_000).length).toBeGreaterThan(100);
    // Manual windows a bot owns are clicked through, with its reason in the log.
    expect(log().some((l) => l.seat !== 0 && /by hand|clicked done/.test(l.text))).toBe(true);
    expect(log().some((l) => /The game is over/.test(l.text))).toBe(true);
  }, 120_000);
});

/** Host, one guest (seat 1) and two bots (seats 2 and 3), game started. */
async function pod(w: World, rules: { ruleMode?: string } = {}) {
  const h = await w.host("Ann");
  const g = await w.guest("Bob");
  h.session.chooseDeck(deckOffer(0));
  g.session.chooseDeck(deckOffer(1));
  g.session.setReady(true);
  h.session.addBot("basic", deckOffer(2));
  h.session.addBot("threat-aware", deckOffer(3));
  h.session.setRules(rules);
  await w.settle();
  const started = h.session.startGame();
  if (!started.ok) throw new Error(`could not start: ${started.error}`);
  await w.settle();
  return { h, g };
}

/**
 * CR 400.2: checks every message `seat()` received since the last call (long ones joined from their parts)
 * for the name of a card in another seat's hand or library that the receiver has had no public way to know:
 * not in a public zone, not among the receiver's own cards, not in the game's public log, now or before.
 */
function hiddenCheck(host: () => HostSession, seat: () => Seat, receiver: number) {
  const known = new Set<string>();
  let read = 0;
  let transport = seat().transport;
  let logSeq = -1;
  const parts = new Map<string, string[]>();
  let checked = 0;
  return {
    checked: () => checked,
    run(): void {
      const s = engineOf(host()).state;
      const players = s.table.players;
      for (const p of players) {
        const zones = p.zones;
        for (const c of [...zones.battlefield, ...zones.graveyard, ...zones.exile, ...zones.command])
          if (!c.faceDown) known.add(c.face.name);
        if (p.seat === receiver)
          for (const z of Object.values(zones)) for (const c of z) known.add(c.face.name);
      }
      for (const c of s.table.stack) if (!c.faceDown) known.add(c.face.name);
      for (const m of JSON.stringify(s.table.revealed).matchAll(/"name":"([^"]+)"/g)) known.add(m[1] ?? "");
      const hidden = new Set<string>();
      for (const p of players) {
        if (p.seat === receiver) continue;
        for (const c of [...p.zones.hand, ...p.zones.library])
          if (!known.has(c.face.name)) hidden.add(c.face.name);
      }
      const fresh = s.log.filter((e) => e.seq > logSeq);
      logSeq = s.log.at(-1)?.seq ?? logSeq;
      for (const name of [...hidden])
        if (fresh.some((e) => e.text.includes(name))) {
          known.add(name);
          hidden.delete(name);
        }
      const g = seat();
      if (g.transport !== transport) {
        transport = g.transport;
        read = 0;
      }
      for (; read < g.received.length; read++) {
        let text = g.received[read] ?? "";
        const m = JSON.parse(text) as { t?: string; id?: string; i?: number; n?: number; data?: string };
        if (m.t === "part" && m.id && typeof m.n === "number") {
          const got = parts.get(m.id) ?? [];
          got[m.i ?? 0] = m.data ?? "";
          parts.set(m.id, got);
          if (got.filter((x) => x !== undefined).length < m.n) continue;
          text = got.join("");
          parts.delete(m.id);
        }
        checked++;
        // A bot's reasons can come from its hidden hand: none of those may reach another seat.
        const reason = REASONING.find((re) => re.test(text));
        if (reason)
          throw new Error(
            `seat ${receiver} was sent a bot's hidden reasoning (${reason}): ${text.slice(0, 300)}`,
          );
        for (const name of hidden)
          if (text.includes(name))
            throw new Error(
              `seat ${receiver} was sent "${name}", hidden in another seat: ${text.slice(0, 300)}`,
            );
      }
    },
  };
}

/** Bot reasons read from a hidden hand (`engine.bots` notes): land counts, what it could or couldn't cast. */
const REASONING = [
  /\b\d+ lands\b/,
  /lands in seven/,
  /Mulligan:/,
  /opening-hand action/,
  /Nothing worth doing/,
  /biggest spell it can/,
  /ramps early/,
  /casts its commander/,
  /removes the biggest threat/,
  /uses its planeswalker/,
  /equips its best creature/,
  /At end of turn it/,
  /Counters [A-Z]/,
  /Discards \d/,
  /Keeps the better legend/,
  /Fallback:/,
];

describe("2 people and 2 bots", () => {
  it("survive the host's reload and a guest's rejoin: bots carry on, views stay in sync, nothing hidden leaks", async () => {
    const w = engineWorld({ seed: 2 });
    const { h, g } = await pod(w);
    expect(h.session.state().room.seats.map((s) => [s.bot ?? null, s.presence])).toEqual([
      [null, "connected"],
      [null, "connected"],
      ["basic", "connected"],
      ["threat-aware", "connected"],
    ]);
    expect(g.session.state().room?.seats[2]?.bot).toBe("basic");
    let host = h.session;
    let guest = g;
    const leak = hiddenCheck(
      () => host,
      () => guest,
      1,
    );
    const moved: number[] = [];
    botSeats(host, moved);
    const people = () =>
      new Map<number, Mover>([
        [0, hostMover(host)],
        [1, guestMover(w, guest)],
      ]);
    const turn = () => engineOf(host).state.turn?.turn.number ?? 0;
    await play(w, host, people(), { stop: () => turn() >= 6, after: leak.run });
    expect(turn()).toBe(6);
    const before = structuredClone(engineOf(host).state);

    // The host reloads: the save brings the game back, the guest rejoins by itself, bots are driven again.
    await host.idle();
    await host.stop();
    await w.settle();
    expect(guest.session.state().status).toBe("host-lost");
    const again = await w.host("Ann");
    await w.settle();
    host = again.session;
    expect(host.state().restored).toBe(true);
    expect(engineOf(host).state).toEqual(before);
    expect(guest.session.state()).toMatchObject({ status: "playing", seat: 1 });
    expect(guest.session.state().view).toEqual(engineOf(host).viewFor(1));
    expect(host.state().room.seats.map((s) => s.bot ?? null)).toEqual([null, null, "basic", "threat-aware"]);
    botSeats(host, moved);
    const waiting = engine.pendingActors(engineOf(host).state);
    if (waiting.some((i) => i >= 2)) expect(w.timers.pending()).toBeGreaterThan(0);
    leak.run();
    await play(w, host, people(), { stop: () => turn() >= 10, after: leak.run });

    // The guest reloads and gets its seat back with its token: one full view, then diffs.
    await guest.session.stop();
    await w.settle();
    expect(host.state().room.seats[1]?.presence).toBe("disconnected");
    guest = await w.guest("Bob", guest.storage);
    expect(guest.session.state()).toMatchObject({ status: "playing", seat: 1 });
    const fulls = w.hub
      .sent(again.transport.selfId)
      .filter((r) => r.to === guest.transport.selfId && r.t === "full");
    expect(fulls).toHaveLength(1);
    leak.run();
    await play(w, host, people(), { turnCap: 60, after: leak.run });

    expect(guest.session.state().view).toEqual(engineOf(host).viewFor(1));
    expect(host.state().view).toEqual(engineOf(host).viewFor(0));
    expect(new Set(moved)).toEqual(new Set([2, 3]));
    expect(leak.checked()).toBeGreaterThan(200);
  }, 120_000);
});

describe("hostile guests", () => {
  it("cannot act as another seat, forge the host's abstention, claim a bot's seat or break the game with garbage", async () => {
    const w = engineWorld({ seed: 3, limits: { burst: 10_000, perSecond: 10_000, strikes: 100_000 } });
    const { h, g } = await pod(w);
    const hostId = h.transport.selfId;
    // Past the mulligans: the guest keeps; the bots keep by themselves.
    await play(
      w,
      h.session,
      new Map([
        [0, hostMover(h.session)],
        [1, guestMover(w, g)],
      ]),
      {
        stop: () => engineOf(h.session).state.phase === "playing",
      },
    );
    const send = (id: string, body: Record<string, unknown>) => g.transport.send({ v, id, ...body }, hostId);
    const before = JSON.stringify(engineOf(h.session).state);
    const holder = engineOf(h.session).state.turn?.priority;
    // An actor, a seat or allowed on the message or inside the intent: dropped or refused, never used.
    send("f1", { t: "intent", intent: { type: "passPriority", actor: 2 }, seat: 2, actor: 2, allowed: true });
    send("f2", { t: "intent", intent: { type: "concede", seat: 2 } });
    send("f3", { t: "intent", intent: { type: "abstainUndo", seat: 0 }, host: true });
    send("f4", { t: "intent", intent: { type: "manual", action: { type: "life", player: 2, delta: -40 } } });
    send("f5", { t: "answer", answer: { decision: "d1", answer: { done: true } } });
    await w.settle();
    const ack = (id: string) => g.acks.find((a) => a.re === id);
    expect(ack("f1")).toMatchObject({ ok: false, error: "bad-intent" });
    expect(ack("f2")).toMatchObject({ ok: false, error: "bad-intent" });
    expect(ack("f3")).toMatchObject({ ok: false, error: "not-yours" });
    expect(ack("f4")?.ok).toBe(false);
    expect(ack("f5")?.ok).toBe(false);
    // Passing for a bot that holds priority: refused as the guest's own pass.
    if (holder !== "p1") {
      send("f6", { t: "intent", intent: { type: "passPriority" } });
      await w.settle();
      expect(ack("f6")).toMatchObject({ ok: false, error: "no-priority" });
    }
    // Garbage of every shape.
    const rng = engine.bots.createRng(7);
    const junk = (depth: number): unknown => {
      const r = rng.int(8);
      if (depth > 3 || r === 0) return [null, true, -1, 1e9, "x", "passPriority", 0.5][rng.int(7)];
      if (r < 4)
        return {
          type: ["castSpell", "manual", "declareAttackers", "answerDecision", "zzz"][rng.int(5)],
          card: rng.int(500),
          x: junk(depth + 1),
        };
      if (r < 6) return Array.from({ length: rng.int(4) }, () => junk(depth + 1));
      return { [`k${rng.int(9)}`]: junk(depth + 1), action: junk(depth + 1) };
    };
    for (let i = 0; i < 300; i++)
      send(`j${i}`, { t: i % 3 === 0 ? "answer" : "intent", [i % 3 === 0 ? "answer" : "intent"]: junk(0) });
    await w.settle();
    // Not even a well-formed message (a null intent): no answer. Anything else: refused.
    const answers = Array.from({ length: 300 }, (_, i) => ack(`j${i}`)).filter((a) => a !== undefined);
    expect(answers.length).toBeGreaterThan(250);
    expect(answers.filter((a) => a.ok)).toEqual([]);
    expect(JSON.stringify(engineOf(h.session).state)).toBe(before);
    // A bot's seat token (only the host's save has it) seats nobody.
    await h.session.idle();
    const botToken = (await w.store.load(room.roomId))?.seats[2]?.token ?? "";
    const thief = w.hub.transport();
    await thief.join(room);
    await w.settle();
    thief.send({ v, t: "hello", id: "h1", name: "Thief", token: botToken }, hostId);
    const denied: unknown[] = [];
    thief.onMessage((m) => denied.push(m));
    await w.settle();
    expect(denied).toContainEqual({ v, t: "denied", reason: "bad-token" });
    expect(h.session.state().room.seats[2]?.bot).toBe("basic");
  });
});

describe("undo through the engine's vote", () => {
  async function undoReady(seed: number) {
    const w = engineWorld({ seed });
    const { h, g } = await pod(w);
    await play(
      w,
      h.session,
      new Map([
        [0, hostMover(h.session)],
        [1, guestMover(w, g)],
      ]),
      {
        stop: () => {
          const s = engineOf(h.session).state;
          return s.phase === "playing" && s.history.length > 0 && (s.turn?.turn.number ?? 0) >= 2;
        },
      },
    );
    return { w, h, g };
  }

  it("shows the engine's request as the session's: bots agree by themselves, the guest's yes undoes the step", async () => {
    const { w, h, g } = await undoReady(4);
    const label = engineOf(h.session).state.history.at(-1)?.label ?? "";
    expect(h.session.requestUndo()).toEqual({ ok: true });
    await w.settle();
    const request = g.session.state().request;
    expect(request).toMatchObject({ by: 0, kind: "undo" });
    expect(request?.label).toContain(label);
    expect(request?.votes.map((x) => x.seat)).toEqual([1, 2, 3]);
    // Bots answer after their thinking time; the guest still has to.
    while (w.timers.run()) await w.settle();
    expect(g.session.state().request?.votes).toEqual([
      { seat: 1, yes: null },
      { seat: 2, yes: true },
      { seat: 3, yes: true },
    ]);
    const id = g.session.state().request?.id ?? "";
    g.session.vote(id, true);
    await w.settle();
    expect(g.session.state().request).toBeNull();
    expect(engineOf(h.session).state.undoRequest).toBeNull();
    expect(engineOf(h.session).state.log.some((e) => e.text === `Undone: ${label}.`)).toBe(true);
    expect(g.session.state().view).toEqual(engineOf(h.session).viewFor(1));
  });

  it("a voter who disconnects cannot hold the table up: the host abstains for them and the request lapses", async () => {
    const { w, h, g } = await undoReady(5);
    const steps = engineOf(h.session).state.history.length;
    h.session.requestUndo();
    await w.settle();
    expect(h.session.state().request).not.toBeNull();
    await g.session.stop();
    await w.settle();
    expect(h.session.state().request).toBeNull();
    const s = engineOf(h.session).state;
    expect(s.undoRequest).toBeNull();
    expect(s.history.length).toBe(steps);
    expect(s.log.some((e) => /can't answer: the undo request lapses/.test(e.text))).toBe(true);
  });

  it("a vote open across the host's reload doesn't wait for a guest who never comes back", async () => {
    const { w, h, g } = await undoReady(12);
    expect(h.session.requestUndo()).toEqual({ ok: true });
    while (w.timers.run()) await w.settle();
    expect(h.session.state().request?.votes).toEqual([
      { seat: 1, yes: null },
      { seat: 2, yes: true },
      { seat: 3, yes: true },
    ]);
    await h.session.idle();
    await h.session.stop();
    await w.settle();
    await g.session.stop();
    const again = await w.host("Ann");
    await w.settle();
    expect(again.session.state().request?.by).toBe(0);
    expect(engineOf(again.session).state.undoRequest).not.toBeNull();
    w.timers.advance(60_000);
    await w.settle();
    expect(again.session.state().room.seats[1]?.presence).toBe("away");
    expect(again.session.state().request).toBeNull();
    expect(engineOf(again.session).state.undoRequest).toBeNull();
    await again.session.stop();
  });

  it("the host can approve over the table, and the guest who asked can withdraw", async () => {
    const { w, h, g } = await undoReady(6);
    g.session.requestUndo();
    await w.settle();
    const first = h.session.state().request;
    expect(first?.by).toBe(1);
    g.session.cancelRequest(first?.id ?? "");
    await w.settle();
    expect(h.session.state().request).toBeNull();
    expect(engineOf(h.session).state.log.at(-1)?.text).toMatch(/cancels the undo request/);
    const label = engineOf(h.session).state.history.at(-1)?.label ?? "";
    g.session.requestUndo();
    await w.settle();
    expect(h.session.decide(h.session.state().request?.id ?? "", true)).toEqual({ ok: true });
    await w.settle();
    expect(h.session.state().request).toBeNull();
    expect(engineOf(h.session).state.log.some((e) => e.text === `Undone: ${label}.`)).toBe(true);
  });
});

describe("bot timing", () => {
  it("a guest's moves that leave the bot's turn as it was (auto-pass toggles) do not hold the bot up", async () => {
    const w = engineWorld({ seed: 11 });
    const { h, g } = await pod(w);
    const people = new Map<number, Mover>([
      [0, hostMover(h.session)],
      [1, guestMover(w, g)],
    ]);
    const botFirst = () =>
      (engine.pendingActors(engineOf(h.session).state)[0] ?? 0) >= 2 && w.timers.pending() > 0;
    await play(w, h.session, people, {
      stop: () => engineOf(h.session).state.phase === "playing" && botFirst(),
    });
    expect(botFirst()).toBe(true);
    const moved: number[] = [];
    botSeats(h.session, moved);
    const views: number[] = [];
    const game = engineOf(h.session);
    const viewFor = game.viewFor.bind(game);
    (game as { viewFor: typeof viewFor }).viewFor = (seat) => {
      views.push(seat);
      return viewFor(seat);
    };
    const scheduled = w.timers.delays.length;
    for (let i = 0; i < 10; i++) {
      const id = g.session.act({ type: "setAutoPass", on: i % 2 === 1 });
      w.clock.t += 300;
      await w.settle();
      expect(g.acks.find((a) => a.re === id)?.ok).toBe(true);
    }
    // The same timer still stands; it fires and the bot moves.
    expect(w.timers.delays.length).toBe(scheduled);
    expect(w.timers.pending()).toBe(1);
    expect(w.timers.run()).toBe(true);
    expect(moved).toHaveLength(1);
    // Nobody receives a bot's view, so none is built.
    expect(views.length).toBeGreaterThan(0);
    expect(views.filter((s) => s >= 2)).toEqual([]);
  });
});

describe("away players", () => {
  it("show as away after the timeout; a stand-in bot plays only if the host turned it on, and the seat comes back with its token", async () => {
    const w = engineWorld({ seed: 7, limits: { awayMs: 30_000 } });
    const { h, g } = await pod(w);
    const moved: number[] = [];
    botSeats(h.session, moved);
    await play(
      w,
      h.session,
      new Map([
        [0, hostMover(h.session)],
        [1, guestMover(w, g)],
      ]),
      {
        stop: () => (engineOf(h.session).state.turn?.turn.number ?? 0) >= 3,
      },
    );
    await g.session.stop();
    await w.settle();
    expect(h.session.state().room.seats[1]?.presence).toBe("disconnected");
    w.timers.advance(30_000);
    await w.settle();
    expect(h.session.state().room.seats[1]?.presence).toBe("away");
    expect(h.session.state().log.at(-1)?.text).toBe("Bob is away");
    // Off by default: the game waits for Bob.
    await play(w, h.session, new Map([[0, hostMover(h.session)]]), {
      stop: () => engine.pendingActors(engineOf(h.session).state).includes(1),
    });
    expect(w.timers.run()).toBe(false);
    expect(moved).not.toContain(1);
    // The host lets a bot stand in: it plays Bob's seat.
    h.session.setRules({ standIn: "basic" });
    await w.settle();
    expect(h.session.state().room.standIn).toBe("basic");
    await play(w, h.session, new Map([[0, hostMover(h.session)]]), {
      stop: () => moved.includes(1) && !engine.pendingActors(engineOf(h.session).state).includes(1),
    });
    expect(moved).toContain(1);
    // A stand-in plays Bob's turns but never votes for him: the host abstains, the request lapses.
    expect(engineOf(h.session).state.history.length).toBeGreaterThan(0);
    expect(h.session.requestUndo()).toEqual({ ok: true });
    await w.settle();
    expect(h.session.state().request).toBeNull();
    expect(engineOf(h.session).state.log.some((e) => /^Bob can't answer/.test(e.text))).toBe(true);
    // Bob comes back: his seat is his again.
    const back = await w.guest("Bob", g.storage);
    expect(back.session.state()).toMatchObject({ status: "playing", seat: 1 });
    expect(h.session.state().room.seats[1]?.presence).toBe("connected");
    const before = moved.length;
    const after: number[] = [];
    await play(
      w,
      h.session,
      new Map([
        [0, hostMover(h.session)],
        [1, guestMover(w, back)],
      ]),
      {
        stop: () => (engineOf(h.session).state.turn?.turn.number ?? 0) >= 8,
        after: () => after.push(...moved.splice(before)),
      },
    );
    expect(after.length).toBeGreaterThan(0);
    expect(after).not.toContain(1);
    expect(back.session.state().view).toEqual(engineOf(h.session).viewFor(1));
  });
});

describe("lobby", () => {
  it("the host picks the rule mode and seats bots; bots need the rules on", async () => {
    const w = engineWorld({ seed: 8 });
    const h = await w.host("Ann");
    const g = await w.guest("Bob");
    // Only the host names bots: a guest calling themselves one gets a plain name.
    const fake = await w.guest("Bot 4 (basic)");
    expect(h.session.state().room.seats[2]).toMatchObject({ name: "Player 3", bot: null });
    fake.session.leave();
    await w.settle();
    expect(h.session.state().room.ruleMode).toBe("strict");
    expect(h.session.addBot("genius", deckOffer(2))).toEqual({ ok: false, error: "no-bots" });
    expect(h.session.addBot("random", deckOffer(2))).toEqual({ ok: true });
    h.session.chooseDeck(deckOffer(0));
    g.session.chooseDeck(deckOffer(1));
    g.session.setReady(true);
    h.session.setRules({ ruleMode: "off" });
    h.session.setRules({ ruleMode: "nonsense" });
    await w.settle();
    expect(g.session.state().room?.ruleMode).toBe("off");
    expect(h.session.state().room.seats[2]).toMatchObject({
      name: "Bot 3 (random)",
      ready: true,
      bot: "random",
    });
    expect(h.session.startGame()).toEqual({ ok: false, error: "bots-need-rules" });
    expect(h.session.kick(2)).toEqual({ ok: true });
    expect(h.session.startGame()).toEqual({ ok: true });
    expect(engineOf(h.session).state.ruleMode).toBe("off");
    expect(h.session.setRules({ ruleMode: "strict" })).toBeUndefined();
    expect(engineOf(h.session).state.ruleMode).toBe("off");
    expect(h.session.addBot("basic", deckOffer(2))).toEqual({ ok: false, error: "started" });
  });
});

describe("relay budget (free relay: 500 MB a month)", () => {
  it("500 moves at a 4-seat table with 2 bots send under 5 MB from the host, as per-seat diffs", async () => {
    // T-197: with this branch's engine seed 9's game ends after 430 moves (500 on main 56a83e47, checked again in
    // review round 1); seed 11 plays all 500.
    const w = engineWorld({ seed: 11 });
    const { h, g } = await pod(w);
    let moves = 0;
    await play(
      w,
      h.session,
      new Map<number, Mover>([
        [0, hostMover(h.session)],
        [1, guestMover(w, g)],
      ]),
      { stop: () => moves >= 500, after: () => moves++ },
    );
    expect(moves).toBe(500);
    expect(g.session.state().view).toEqual(engineOf(h.session).viewFor(1));
    const sent = w.hub.sent(h.transport.selfId);
    const bytes = sent.reduce((n, r) => n + r.bytes, 0);
    console.log(
      `relay: ${moves} moves, ${(bytes / 1e6).toFixed(2)} MB from the host, turn ${engineOf(h.session).state.turn?.turn.number}`,
    );
    expect(bytes).toBeLessThan(5_000_000);
    // One full view (the guest's, at the start); bots get nothing.
    expect(sent.filter((r) => r.t === "full")).toHaveLength(1);
    expect(new Set(sent.map((r) => r.to))).toEqual(new Set([g.transport.selfId]));
    expect(Math.max(...sent.map((r) => r.bytes))).toBeLessThanOrEqual(32 * 1024);
  }, 60_000);
});

describe("bots and the session's own requests", () => {
  it("bots never count as people who must vote: they agree, and a request with only bots to ask goes through", async () => {
    // The T-141 table asks the other players before touching their things; give it a bot seat.
    const w = engineWorld({ seed: 10 });
    const host = createHostSession({
      transport: w.hub.transport(),
      room,
      game: { ...tableGame, botLevels: ["basic"] },
      checkDeck: fakeChecker,
      store: w.store,
      name: "Ann",
      schedule: w.timers.schedule,
    });
    await host.start();
    host.chooseDeck(offer("A"));
    expect(host.addBot("basic", offer("B"))).toEqual({ ok: true });
    expect(host.startGame()).toEqual({ ok: true });
    expect(host.requestAction({ type: "life", player: 1, delta: -3 })).toEqual({ ok: true });
    expect(host.state().request).toBeNull();
    expect(tableOf(host).players[1]?.life).toBe(37);
    await host.stop();
  });
});
