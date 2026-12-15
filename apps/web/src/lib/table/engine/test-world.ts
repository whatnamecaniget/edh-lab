/** Shared setup for the engine session tests (not used by the app): real decks, a fake relay, a manual clock. */
import { type CompactCard, createRng } from "@edh-lab/core";
import raw from "../../../../../../packages/core/test/engine/fixtures/decks.json";
import { createFakeHub, type FakeHub, type FakeTransport, settle } from "../session/fake";
import type { DeckChecker, DeckOffer } from "../session/game";
import { createGuestSession, type GuestSession, type SeatStorage } from "../session/guest";
import { createHostSession, type HostSession, type Scheduler } from "../session/host";
import type { HostLimits } from "../session/limits";
import type { Ack } from "../session/protocol";
import { type HostStore, MemoryHostStore } from "../session/store";
import { MapStorage, room } from "../session/test-helpers";
import { type EngineDeck, type EngineHost, engineGame } from "./engine-game";

const CARDS = raw.cards as unknown as CompactCard[];
const BY_NAME = new Map(CARDS.map((c) => [c.name, c]));
const card = (name: string): CompactCard => {
  const c = BY_NAME.get(name);
  if (!c) throw new Error(`not in fixtures: ${name}`);
  return c;
};

/** Real 100-card decks from the data branch (core's engine fixtures): 0 Sigarda, 1 Niv-Mizzet, 2 Meren, 3 Edgar. */
export function fixtureDeck(i: number): EngineDeck {
  const d = raw.decks[i];
  if (!d) throw new Error("no deck");
  return { commanders: [{ card: card(d.commander) }], cards: d.cards.map((n) => ({ card: card(n) })) };
}

/** Text "deck:N" plays fixture deck N; anything else needs a commander. */
export const fixtureChecker: DeckChecker<EngineDeck> = (offer) => {
  const m = /^deck:(\d)$/.exec(offer.text);
  const deck = m ? fixtureDeck(Number(m[1])) : null;
  return {
    status: deck ? "legal" : "needs-commander",
    label: { name: offer.name, commanders: deck ? deck.commanders.map((c) => c.card.name) : [] },
    payload: deck,
  };
};

export const deckOffer = (i: number): DeckOffer => ({ name: `Deck ${i}`, text: `deck:${i}`, picks: [] });

/** Timers the test runs by hand; records every delay asked for. */
export function manualScheduler() {
  let now = 0;
  let next = 0;
  const tasks: { id: number; at: number; ms: number; fn: () => void }[] = [];
  const delays: number[] = [];
  const schedule: Scheduler = (fn, ms) => {
    const task = { id: next++, at: now + ms, ms, fn };
    tasks.push(task);
    delays.push(ms);
    return () => {
      const i = tasks.indexOf(task);
      if (i >= 0) tasks.splice(i, 1);
    };
  };
  const earliest = () => [...tasks].sort((a, b) => a.at - b.at || a.id - b.id)[0];
  return {
    schedule,
    delays,
    pending: () => tasks.length,
    /** Runs the earliest timer when it was set for at most `maxMs` (bots think under a second). */
    run(maxMs = 5_000): boolean {
      const task = earliest();
      if (!task || task.ms > maxMs) return false;
      tasks.splice(tasks.indexOf(task), 1);
      now = Math.max(now, task.at);
      task.fn();
      return true;
    },
    /** Runs every timer due within `ms` from now (the away timeout, say). */
    advance(ms: number): void {
      const until = now + ms;
      for (let task = earliest(); task && task.at <= until; task = earliest()) {
        tasks.splice(tasks.indexOf(task), 1);
        now = task.at;
        task.fn();
      }
      now = until;
    },
  };
}

export interface Seat {
  session: GuestSession;
  transport: FakeTransport;
  storage: SeatStorage;
  acks: Ack[];
  /** Every message this guest received, as JSON text. */
  received: string[];
}

/** Seeded bytes: the game's seed and every token, so a test plays the same game every time. */
const seededBytes = (seed: number) => {
  const rng = createRng(seed);
  return (n: number): Uint8Array => Uint8Array.from({ length: n }, () => rng.int(256));
};

export function engineWorld(
  options: { store?: HostStore; limits?: Partial<HostLimits>; seed?: number } = {},
) {
  const random = seededBytes(options.seed ?? 1);
  const hub: FakeHub = createFakeHub();
  const store = options.store ?? new MemoryHostStore();
  const clock = { t: 1_000_000 };
  const now = () => clock.t;
  const timers = manualScheduler();
  const sessions: { idle(): Promise<void> }[] = [];
  let hostKey = "";

  const host = async (name = "Host"): Promise<{ session: HostSession; transport: FakeTransport }> => {
    const transport = hub.transport();
    const session = createHostSession({
      transport,
      room,
      game: engineGame,
      checkDeck: fixtureChecker,
      store,
      name,
      now,
      limits: options.limits,
      schedule: timers.schedule,
      random,
    });
    sessions.push(session);
    await session.start();
    hostKey = session.state().hostKey ?? "";
    await settle(hub, sessions);
    return { session, transport };
  };

  const guest = async (name: string, storage: SeatStorage = new MapStorage()): Promise<Seat> => {
    const transport = hub.transport();
    const received: string[] = [];
    transport.onMessage((m) => received.push(JSON.stringify(m)));
    const session = createGuestSession({ transport, room, hostKey, name, storage, now });
    const acks: Ack[] = [];
    session.onAck((ack) => acks.push(ack));
    sessions.push(session);
    await session.start();
    await settle(hub, sessions);
    return { session, transport, storage, acks, received };
  };

  return { hub, store, clock, timers, host, guest, settle: () => settle(hub, sessions) };
}

/** The host's engine game. */
export const engineOf = (host: HostSession): EngineHost => {
  const g = host.game() as EngineHost | null;
  if (!g) throw new Error("no game");
  return g;
};
