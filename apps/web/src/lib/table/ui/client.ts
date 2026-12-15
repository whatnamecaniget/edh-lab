/**
 * One interface over the host's and a guest's table session (T-143 sessions with the T-175 engine game), so the
 * screen does not care who hosts. Moves resolve to the host's answer: the host's own at once, a guest's when its
 * ack arrives (or a timeout).
 */
import type { DeckOffer } from "../session/game";
import type { GuestSession, GuestState } from "../session/guest";
import type { HostSession, HostState, Outcome } from "../session/host";
import type { Ack, ChatLine, DenyReason, LogLine, RequestInfo, RoomInfo } from "../session/protocol";
import type { GameView } from "./model";

export type ClientStatus =
  | "connecting"
  | "lobby"
  | "playing"
  | "ended"
  | "host-lost"
  | "denied"
  | "failed"
  | "closed";

export interface ClientState {
  role: "host" | "guest";
  status: ClientStatus;
  denied: DenyReason | null;
  seat: number | null;
  room: RoomInfo | null;
  view: GameView | null;
  chat: ChatLine[];
  log: LogLine[];
  request: RequestInfo | null;
  /** Guest: moves the host has not answered yet. */
  pending: number;
  /** Host: the browser would not save the game. */
  saveFailed: boolean;
  /** Host: the table was restored from this browser's save. */
  restored: boolean;
  /** Host: the public key the invite link carries. */
  hostKey: string | null;
}

export interface TableClient {
  readonly role: "host" | "guest";
  state(): ClientState;
  subscribe(listener: (state: ClientState) => void): () => void;
  act(intent: unknown): Promise<Outcome>;
  answer(answer: unknown): Promise<Outcome>;
  chat(text: string): Promise<Outcome>;
  chooseDeck(offer: DeckOffer): Promise<Outcome>;
  setReady(ready: boolean): Promise<Outcome>;
  requestUndo(): Promise<Outcome>;
  vote(request: string, yes: boolean): Promise<Outcome>;
  cancelRequest(request: string): Promise<Outcome>;
  /** The host session, for the host's own controls (rules, bots, kick, start); null for a guest. */
  readonly host: HostSession | null;
  stop(): Promise<void>;
}

const OK: Outcome = { ok: true };

export function fromHostState(s: HostState): ClientState {
  const status: ClientStatus =
    s.status === "failed"
      ? "failed"
      : s.status === "closed"
        ? "closed"
        : s.status === "starting"
          ? "connecting"
          : s.room.phase;
  return {
    role: "host",
    status,
    denied: null,
    seat: 0,
    room: s.room,
    view: s.view as unknown as GameView | null,
    chat: s.chat,
    log: s.log,
    request: s.request,
    pending: 0,
    saveFailed: s.saveFailed,
    restored: s.restored,
    hostKey: s.hostKey,
  };
}

export function fromGuestState(s: GuestState): ClientState {
  return {
    role: "guest",
    status: s.status,
    denied: s.denied,
    seat: s.seat,
    room: s.room,
    view: s.view as unknown as GameView | null,
    chat: s.chat,
    log: s.log,
    request: s.request,
    pending: s.pending,
    saveFailed: false,
    restored: false,
    hostKey: null,
  };
}

export function hostClient(session: HostSession): TableClient {
  const now = (o: Outcome) => Promise.resolve(o);
  return {
    role: "host",
    host: session,
    state: () => fromHostState(session.state()),
    subscribe: (listener) => session.subscribe((s) => listener(fromHostState(s))),
    act: (intent) => now(session.act(intent)),
    answer: (answer) => now(session.answer(answer)),
    chat: (text) => now(session.chat(text)),
    chooseDeck: (offer) => now(session.chooseDeck(offer)),
    // The host is always ready: starting the game is its ready.
    setReady: () => now(OK),
    requestUndo: () => now(session.requestUndo()),
    vote: (id, yes) => now(session.vote(id, yes)),
    cancelRequest: (id) => now(session.cancelRequest(id)),
    stop: () => session.stop(),
  };
}

/** How long a guest waits for the host to answer one move. */
export const ACK_TIMEOUT_MS = 20_000;

export function guestClient(
  session: GuestSession,
  timers: { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void } = {
    set: (fn, ms) => setTimeout(fn, ms),
    clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  },
): TableClient {
  const waiting = new Map<string, { resolve: (o: Outcome) => void; timer: unknown }>();
  const off = session.onAck((ack: Ack) => {
    const w = waiting.get(ack.re);
    if (!w) return;
    waiting.delete(ack.re);
    timers.clear(w.timer);
    w.resolve(
      ack.ok
        ? OK
        : {
            ok: false,
            error: ack.error ?? "refused",
            ...(ack.consent ? { consent: true } : {}),
            ...(ack.cr ? { cr: ack.cr } : {}),
            ...(ack.message ? { message: ack.message } : {}),
          },
    );
  });
  const track = (id: string | null): Promise<Outcome> => {
    if (id === null) return Promise.resolve({ ok: false, error: "not-sent" });
    return new Promise((resolve) => {
      const timer = timers.set(() => {
        waiting.delete(id);
        resolve({ ok: false, error: "timeout" });
      }, ACK_TIMEOUT_MS);
      waiting.set(id, { resolve, timer });
    });
  };
  return {
    role: "guest",
    host: null,
    state: () => fromGuestState(session.state()),
    subscribe: (listener) => session.subscribe((s) => listener(fromGuestState(s))),
    act: (intent) => track(session.act(intent)),
    answer: (answer) => track(session.answer(answer)),
    chat: (text) => track(session.chat(text)),
    chooseDeck: (offer) => track(session.chooseDeck(offer)),
    setReady: (ready) => track(session.setReady(ready)),
    requestUndo: () => track(session.requestUndo()),
    vote: (id, yes) => track(session.vote(id, yes)),
    cancelRequest: (id) => track(session.cancelRequest(id)),
    async stop() {
      off();
      for (const [, w] of waiting) {
        timers.clear(w.timer);
        w.resolve({ ok: false, error: "closed" });
      }
      waiting.clear();
      await session.stop();
    },
  };
}
