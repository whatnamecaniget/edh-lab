/**
 * One browser's side of the table. The host owns the state and sends it to each guest; guests only send intents.
 * Spike limit: a guest trusts the first peer that sends it table state as the host.
 */
import {
  type ChatLine,
  COUNTER_LIMIT,
  chatText,
  type GuestMessage,
  type HostMessage,
  MAX_CHAT_LINES,
  parseGuestMessage,
  parseHostMessage,
} from "./protocol";
import { MAX_PLAYERS, type PeerId, type RoomKey, type Transport, type TransportProblem } from "./transport";
import type { TurnServer } from "./turn";

export const CONNECT_TIMEOUT_MS = 30_000;

export type Role = "host" | "guest";
export type Status = "connecting" | "waiting" | "connected" | "host-left" | "failed" | "full" | "closed";
export type Problem = TransportProblem | "unavailable";

export interface TableView {
  role: Role;
  status: Status;
  /** 0 is the host; null until the host has seated a guest. */
  seat: number | null;
  players: number;
  counter: number;
  chat: ChatLine[];
  /** Host only: the timeout passed and nobody has connected. */
  slow: boolean;
  problem: Problem | null;
}

export interface Session {
  start(): Promise<void>;
  stop(): Promise<void>;
  retry(): Promise<void>;
  count(by: 1 | -1): void;
  chat(text: string): void;
  view(): TableView;
  subscribe(listener: (view: TableView) => void): () => void;
}

export interface SessionOptions {
  transport: Transport;
  role: Role;
  room: RoomKey;
  turn?: TurnServer[];
  timeoutMs?: number;
}

export function createSession(options: SessionOptions): Session {
  const { transport, role, room, turn, timeoutMs = CONNECT_TIMEOUT_MS } = options;
  const isHost = role === "host";
  const listeners = new Set<(view: TableView) => void>();
  const seats = new Map<PeerId, number>();
  let hostId: PeerId | null = null;
  let unsubscribe: Array<() => void> = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let state: TableView = {
    role,
    status: "closed",
    seat: isHost ? 0 : null,
    players: 1,
    counter: 0,
    chat: [],
    slow: false,
    problem: null,
  };

  const view = (): TableView => ({ ...state, chat: [...state.chat] });

  const update = (patch: Partial<TableView>): void => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener(view());
  };

  const armTimeout = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (isHost) update({ slow: state.status === "waiting" });
      else if (state.status === "connecting" || state.status === "host-left") update({ status: "failed" });
    }, timeoutMs);
  };

  const detach = async (): Promise<void> => {
    clearTimeout(timer);
    for (const off of unsubscribe) off();
    unsubscribe = [];
    seats.clear();
    hostId = null;
    await transport.leave();
  };

  // Host side.

  const broadcast = (): void => {
    for (const [peer, you] of seats) {
      const message: HostMessage = {
        v: 1,
        t: "state",
        counter: state.counter,
        players: state.players,
        you,
        chat: state.chat,
      };
      transport.send(message, peer);
    }
  };

  const freeSeat = (): number | null => {
    const taken = new Set(seats.values());
    for (let seat = 1; seat < MAX_PLAYERS; seat++) if (!taken.has(seat)) return seat;
    return null;
  };

  const seatsChanged = (): void => {
    if (seats.size > 0) clearTimeout(timer);
    update({
      players: seats.size + 1,
      status: seats.size > 0 ? "connected" : "waiting",
      slow: seats.size > 0 ? false : state.slow,
      problem: seats.size > 0 ? null : state.problem,
    });
    broadcast();
  };

  const hostPeer = (peer: PeerId, change: "join" | "leave"): void => {
    if (change === "leave") {
      if (seats.delete(peer)) seatsChanged();
      return;
    }
    if (seats.has(peer)) return;
    const seat = freeSeat();
    if (seat === null) {
      transport.send({ v: 1, t: "full" } satisfies HostMessage, peer);
      return;
    }
    seats.set(peer, seat);
    seatsChanged();
  };

  const apply = (message: GuestMessage, seat: number): void => {
    if (message.t === "count") {
      const counter = Math.max(-COUNTER_LIMIT, Math.min(COUNTER_LIMIT, state.counter + message.by));
      update({ counter });
    } else {
      update({ chat: [...state.chat, { seat, text: message.text }].slice(-MAX_CHAT_LINES) });
    }
    broadcast();
  };

  const hostMessage = (raw: unknown, from: PeerId): void => {
    const seat = seats.get(from);
    const message = parseGuestMessage(raw);
    if (seat !== undefined && message) apply(message, seat);
  };

  // Guest side.

  const guestMessage = (raw: unknown, from: PeerId): void => {
    if (hostId !== null && from !== hostId) return;
    const message = parseHostMessage(raw);
    if (!message) return;
    if (message.t === "full") {
      update({ status: "full" });
      void detach();
      return;
    }
    hostId = from;
    clearTimeout(timer);
    const { counter, players, you, chat } = message;
    update({ status: "connected", counter, players, seat: you, chat, problem: null });
  };

  const guestPeer = (peer: PeerId, change: "join" | "leave"): void => {
    if (change !== "leave" || peer !== hostId) return;
    hostId = null;
    update({ status: "host-left" });
    armTimeout();
  };

  const intent = (message: GuestMessage): void => {
    if (isHost) apply(message, 0);
    else if (hostId !== null) transport.send(message, hostId);
  };

  const start = async (): Promise<void> => {
    unsubscribe = [
      transport.onMessage(isHost ? hostMessage : guestMessage),
      transport.onPeer(isHost ? hostPeer : guestPeer),
    ];
    update({
      status: isHost ? "waiting" : "connecting",
      seat: isHost ? 0 : null,
      players: 1,
      slow: false,
      problem: null,
    });
    armTimeout();
    try {
      await transport.join({ ...room, turn, onProblem: (problem) => update({ problem }) });
      // stop() may have run while the library was still joining.
      if (state.status === "closed") await transport.leave();
    } catch {
      clearTimeout(timer);
      update({ status: "failed", problem: "unavailable" });
    }
  };

  let restarting: Promise<void> | null = null;
  const restart = async (): Promise<void> => {
    await detach();
    // stop() may have run while the leave was in progress; do not rejoin after it.
    if (state.status === "closed") return;
    await start();
  };

  return {
    start,
    async stop() {
      state = { ...state, status: "closed" };
      listeners.clear();
      await detach();
    },
    retry() {
      // A second click while a restart runs shares it: a second join would throw "already joined".
      restarting ??= restart().finally(() => {
        restarting = null;
      });
      return restarting;
    },
    count: (by) => intent({ v: 1, t: "count", by }),
    chat(raw) {
      const text = chatText(raw);
      if (text !== null) intent({ v: 1, t: "chat", text });
    },
    view,
    subscribe(listener) {
      listeners.add(listener);
      listener(view());
      return () => listeners.delete(listener);
    },
  };
}
