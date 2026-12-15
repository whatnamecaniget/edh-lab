/** Shared setup for the session tests (not used by the app). */
import type { TableFace, TableState } from "@edh-lab/core";
import { createFakeHub, type FakeHub, type FakeTransport, settle } from "./fake";
import type { DeckChecker, GameHost, GameKind } from "./game";
import { createGuestSession, type GuestSession, type SeatStorage } from "./guest";
import { createHostSession, type HostSession } from "./host";
import type { HostLimits } from "./limits";
import type { Ack } from "./protocol";
import { type HostStore, MemoryHostStore } from "./store";
import { type TableDeck, tableGame } from "./table-game";

export const room = { roomId: "r".repeat(22), secret: "s".repeat(43) };

export class MapStorage implements SeatStorage {
  readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const face = (deck: string, i: number): TableFace => ({
  oracleId: `o-${deck}-${i}`,
  name: `${deck} card ${i}`,
});

export const deckOf = (name: string): TableDeck => ({
  commanders: [{ oracleId: `cmd-${name}`, name: `Commander ${name}`, ci: "G" }],
  deck: Array.from({ length: 99 }, (_, i) => face(name, i)),
});

/** Text "illegal" fails the check, "none" has no commander; anything else is legal. */
export const fakeChecker: DeckChecker<TableDeck> = (offer) => ({
  status: offer.text === "illegal" ? "illegal" : offer.text === "none" ? "needs-commander" : "legal",
  label: { name: offer.name, commanders: offer.text === "none" ? [] : [`Commander ${offer.name}`] },
  payload: offer.text === "none" ? null : deckOf(offer.name),
});

export const offer = (name: string, text = "legal") => ({ name, text, picks: [] });

export interface Guest {
  session: GuestSession;
  transport: FakeTransport;
  storage: SeatStorage;
  acks: Ack[];
}

export interface Host {
  session: HostSession;
  transport: FakeTransport;
}

export function world(
  options: { store?: HostStore; game?: GameKind<TableDeck>; limits?: Partial<HostLimits> } = {},
) {
  const hub: FakeHub = createFakeHub();
  const store = options.store ?? new MemoryHostStore();
  const clock = { t: 1_000_000 };
  const now = () => clock.t;
  const sessions: { idle(): Promise<void> }[] = [];
  let hostKey = "";

  const host = async (name = "Host"): Promise<Host> => {
    const transport = hub.transport();
    const session = createHostSession({
      transport,
      room,
      game: options.game ?? tableGame,
      checkDeck: fakeChecker,
      store,
      name,
      now,
      limits: options.limits,
    });
    sessions.push(session);
    await session.start();
    hostKey = session.state().hostKey ?? "";
    await settle(hub, sessions);
    return { session, transport };
  };

  const guest = async (name: string, storage: SeatStorage = new MapStorage()): Promise<Guest> => {
    const transport = hub.transport();
    const session = createGuestSession({ transport, room, hostKey, name, storage, now });
    const acks: Ack[] = [];
    session.onAck((ack) => acks.push(ack));
    sessions.push(session);
    await session.start();
    await settle(hub, sessions);
    return { session, transport, storage, acks };
  };

  /** Host plus guests, decks chosen, everyone ready, game started. */
  const game = async (players: number) => {
    const h = await host();
    const guests: Guest[] = [];
    for (let i = 1; i < players; i++) guests.push(await guest(`G${i}`));
    h.session.chooseDeck(offer("Host"));
    for (const g of guests) {
      g.session.chooseDeck(offer(`Deck${g.session.state().seat}`));
      g.session.setReady(true);
    }
    await settle(hub, sessions);
    const started = h.session.startGame();
    if (!started.ok) throw new Error(`could not start: ${started.error}`);
    await settle(hub, sessions);
    return { host: h, guests };
  };

  return {
    hub,
    store,
    clock,
    host,
    guest,
    game,
    settle: () => settle(hub, sessions),
    hostKey: () => hostKey,
  };
}

/** The host's authoritative T-141 state. */
export const tableOf = (host: HostSession): TableState => {
  const g = host.game() as unknown as { state: TableState } | null;
  if (!g) throw new Error("no game");
  return g.state;
};

/**
 * A toy game for the session's own checks: each seat's view is a string `size` long, `{ grow: n }` makes it
 * longer, and the active seat is prompted to pick a number (`answer`). Version 2; version 1 saves had `len`.
 */
interface Blob {
  seats: number;
  size: number;
  active: number;
  picks: number[];
}

function blobHost(initial: Blob): GameHost {
  let s = initial;
  return {
    kind: "blob",
    seats: initial.seats,
    apply(intent) {
      const grow = (intent as { grow?: unknown }).grow;
      if (typeof grow !== "number") return { ok: false, error: "bad-action", consent: false };
      s = { ...s, size: s.size + grow, active: (s.active + 1) % s.seats };
      return { ok: true };
    },
    viewFor: (seat) => ({ seat, text: "x".repeat(s.size), picks: s.picks }),
    prompt: (seat) => (seat === s.active ? { pick: "a number" } : null),
    answer(seat, answer) {
      if (seat !== s.active || typeof answer !== "number")
        return { ok: false, error: "no-prompt", consent: false };
      s = { ...s, picks: [...s.picks, answer] };
      return { ok: true };
    },
    outcome: () => ({ eliminated: [], over: false, winners: [] }),
    serialise: () => ({ ...s }),
    checkpoint: () => s,
    rollback(c) {
      s = c as Blob;
    },
    undoIntent: () => null,
    isUndo: () => false,
    describe: () => "grew",
  };
}

export const blobGame: GameKind<TableDeck> = {
  kind: "blob",
  version: 2,
  create: (players) => blobHost({ seats: players.length, size: 1, active: 0, picks: [] }),
  restore: (saved) => blobHost(saved as unknown as Blob),
  migrate: (saved, from) =>
    from === 1 && typeof saved === "object" && saved !== null && !Array.isArray(saved)
      ? { ...saved, size: (saved as { len?: number }).len ?? 1, picks: [] }
      : null,
};
