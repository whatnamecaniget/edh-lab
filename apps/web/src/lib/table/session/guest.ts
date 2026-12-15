/**
 * A guest's side of the table session. The guest trusts only the peer that proves the host key from the
 * invite link (`auth.ts`), sends its seat token only to that peer, and keeps the token in localStorage so a
 * reload, or the host coming back after its own reload, gets the same seat back without asking.
 *
 * Moves are intents: the host decides. Every message carries an id and stays in an outbox until the host
 * answers it, so it can be sent again after a reconnect without being applied twice.
 */
import { chatText } from "../net/protocol";
import type { RoomKey } from "../net/transport";
import type { TurnServer } from "../net/turn";
import { newNonce, verifyProof } from "./auth";
import type { DeckOffer } from "./game";
import type { SessionTransport } from "./host";
import {
  type Ack,
  CHAT_KEEP,
  type ChatLine,
  type DenyReason,
  type GuestMessage,
  type HostMessage,
  LOG_KEEP,
  type LogLine,
  MAX_HOST_BYTES,
  type Phase,
  PROTOCOL,
  parseHostMessage,
  type RequestInfo,
  type RoomInfo,
} from "./protocol";
import { type JsonValue, jsonPatch, plainJson, randomToken, wireSize } from "./wire";

/** The part of localStorage the guest uses (tests pass a Map-backed one). */
export interface SeatStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const seatTokenKey = (roomId: string): string => `edh-lab-table-seat:${roomId}`;

/** Messages kept for sending again until the host answers. */
export const OUTBOX_LIMIT = 30;
/** Shortest time between two asks for the full view. */
export const RESYNC_MS = 5_000;

export type GuestStatus =
  | "connecting"
  | "lobby"
  | "playing"
  | "ended"
  /** The host left (reload, lost connection): waiting for it to come back. No other peer can take over. */
  | "host-lost"
  | "denied"
  | "failed"
  | "closed";

export interface GuestState {
  status: GuestStatus;
  denied: DenyReason | null;
  seat: number | null;
  room: RoomInfo | null;
  view: JsonValue | null;
  chat: ChatLine[];
  log: LogLine[];
  request: RequestInfo | null;
  /** The decision the game waits for from this player, or null. */
  prompt: JsonValue | null;
  /** Messages the host has not answered yet. */
  pending: number;
}

export interface GuestOptions {
  transport: SessionTransport;
  room: RoomKey;
  /** The host's public key from the invite link (`parseInviteHostKey`). */
  hostKey: string;
  name: string;
  storage: SeatStorage;
  turn?: TurnServer[];
  now?: () => number;
}

export interface GuestSession {
  start(): Promise<void>;
  stop(): Promise<void>;
  state(): GuestState;
  subscribe(listener: (state: GuestState) => void): () => void;
  /** Called with the host's answer to each message (a refused move, a slowed-down chat). */
  onAck(listener: (ack: Ack) => void): () => void;
  /** Each returns the message id, or null when it was not sent (bad input, outbox full). */
  chooseDeck(offer: DeckOffer): string | null;
  setReady(ready: boolean): string | null;
  leave(): string | null;
  act(intent: unknown): string | null;
  /** Answers the current prompt. */
  answer(answer: unknown): string | null;
  chat(text: string): string | null;
  requestUndo(): string | null;
  requestAction(intent: unknown): string | null;
  vote(request: string, yes: boolean): string | null;
  cancelRequest(request: string): string | null;
  setAway(away: boolean): void;
  /** Drops the stored seat token (after "bad-token": the host no longer knows this seat). */
  forgetSeat(): void;
  idle(): Promise<void>;
}

type Outgoing = Exclude<GuestMessage, { t: "who" } | { t: "hello" } | { t: "resync" } | { t: "presence" }>;
type Body<T> = T extends unknown ? Omit<T, "v" | "id"> : never;

const phaseStatus = (phase: Phase): GuestStatus => (phase === "lobby" ? "lobby" : phase);

export function createGuestSession(options: GuestOptions): GuestSession {
  const { transport, room, storage } = options;
  const now = options.now ?? Date.now;
  const tokenKey = seatTokenKey(room.roomId);
  const listeners = new Set<(state: GuestState) => void>();
  const ackListeners = new Set<(ack: Ack) => void>();
  const work = new Set<Promise<unknown>>();
  const outbox = new Map<string, Outgoing>();
  const nonces = new Set<string>();
  const asked = new Set<string>();
  let unsubscribe: Array<() => void> = [];
  let hostId: string | null = null;
  let welcomed = false;
  let seq = 0;
  let wantFull = false;
  let lastResync = Number.NEGATIVE_INFINITY;
  let away = false;
  /** The longer host message being joined from its parts. */
  let joining: { id: string; parts: (string | undefined)[]; have: number } | null = null;
  let s: GuestState = {
    status: "closed",
    denied: null,
    seat: null,
    room: null,
    view: null,
    chat: [],
    log: [],
    request: null,
    prompt: null,
    pending: 0,
  };

  const state = (): GuestState => ({ ...s, chat: s.chat.slice(), log: s.log.slice(), pending: outbox.size });
  const update = (patch: Partial<GuestState>): void => {
    s = { ...s, ...patch };
    for (const listener of listeners) listener(state());
  };

  const track = (p: Promise<unknown>): void => {
    work.add(p);
    void p.finally(() => work.delete(p)).catch(() => undefined);
  };

  const live = (): boolean => hostId !== null && welcomed && s.status !== "denied" && s.status !== "closed";

  const toHost = (message: GuestMessage): void => {
    if (hostId !== null) transport.send(message, hostId);
  };

  const post = (body: Body<Outgoing>): string | null => {
    if (s.status === "closed" || s.status === "denied" || outbox.size >= OUTBOX_LIMIT) return null;
    const id = randomToken(9);
    const message = { ...body, v: PROTOCOL, id } as Outgoing;
    outbox.set(id, message);
    if (live()) toHost(message);
    update({});
    return id;
  };

  const ask = (peer: string): void => {
    if (hostId !== null || asked.has(peer) || s.status === "closed") return;
    asked.add(peer);
    const nonce = newNonce();
    nonces.add(nonce);
    if (nonces.size > 16) nonces.delete(nonces.values().next().value as string);
    transport.send({ v: PROTOCOL, t: "who", nonce } satisfies GuestMessage, peer);
  };

  const resync = (): void => {
    wantFull = true;
    if (now() - lastResync < RESYNC_MS) return;
    lastResync = now();
    toHost({ v: PROTOCOL, t: "resync", id: randomToken(9) });
  };

  const onProof = (message: Extract<HostMessage, { t: "proof" }>, from: string): void => {
    if (hostId !== null || !nonces.has(message.nonce)) return;
    // The proof must be made out to this peer: without its own id the guest cannot tell, so it trusts nobody.
    if (!transport.selfId || message.to !== transport.selfId) return;
    track(
      verifyProof(options.hostKey, room.roomId, message.nonce, message.to, message.sig).then((good) => {
        if (!good || hostId !== null || s.status === "closed") return;
        hostId = from;
        nonces.clear();
        asked.clear();
        welcomed = false;
        toHost({
          v: PROTOCOL,
          t: "hello",
          id: randomToken(9),
          name: options.name,
          token: storage.getItem(tokenKey),
        });
      }),
    );
  };

  const onHost = (message: HostMessage): void => {
    switch (message.t) {
      case "welcome": {
        if (message.token !== null) storage.setItem(tokenKey, message.token);
        welcomed = true;
        seq = 0;
        wantFull = message.room.phase === "playing";
        update({
          status: phaseStatus(message.room.phase),
          denied: null,
          seat: message.seat,
          room: message.room,
          chat: message.chat,
          log: message.log,
          request: message.request,
        });
        if (away) toHost({ v: PROTOCOL, t: "presence", id: randomToken(9), away });
        for (const queued of outbox.values()) toHost(queued);
        return;
      }
      case "denied":
        welcomed = false;
        update({ status: "denied", denied: message.reason });
        return;
      case "room":
        update({ room: message.room, seat: message.room.you, status: phaseStatus(message.room.phase) });
        return;
      case "full":
        seq = message.seq;
        wantFull = false;
        update({ view: message.view, status: s.status === "lobby" ? "playing" : s.status });
        return;
      case "patch": {
        if (wantFull || s.view === null || message.seq !== seq + 1) {
          resync();
          return;
        }
        try {
          const view = jsonPatch(s.view, message.ops);
          seq = message.seq;
          update({ view });
        } catch {
          resync();
        }
        return;
      }
      case "ack":
        outbox.delete(message.re);
        update({});
        for (const listener of ackListeners) listener(message);
        return;
      case "chat":
        if (s.chat.some((l) => l.n === message.line.n)) return;
        update({ chat: [...s.chat, message.line].slice(-CHAT_KEEP) });
        return;
      case "log":
        if (s.log.some((l) => l.n === message.line.n)) return;
        update({ log: [...s.log, message.line].slice(-LOG_KEEP) });
        return;
      case "request":
        update({ request: message.request });
        return;
      case "prompt":
        update({ prompt: message.prompt });
        return;
      case "ended":
        update({ status: "ended", request: null });
        return;
      case "part": {
        if (joining?.id !== message.id || joining.parts.length !== message.n) {
          joining = { id: message.id, parts: Array.from({ length: message.n }), have: 0 };
        }
        if (joining.parts[message.i] === undefined) joining.have++;
        joining.parts[message.i] = message.data;
        if (joining.have < message.n) return;
        const text = joining.parts.join("");
        joining = null;
        let whole: unknown;
        try {
          whole = JSON.parse(text);
        } catch {
          return;
        }
        const inner = parseHostMessage(whole);
        // Parts never nest, and a proof only counts when it comes on its own.
        if (inner && inner.t !== "part" && inner.t !== "proof") accept(inner);
        return;
      }
      case "proof":
        return;
    }
  };

  /** A message from the proven host: before the welcome only the welcome or a denial counts. */
  const accept = (message: HostMessage): void => {
    if (!welcomed && message.t !== "welcome" && message.t !== "denied" && message.t !== "part") return;
    onHost(message);
  };

  const onMessage = (raw: unknown, from: string): void => {
    if (s.status === "closed") return;
    const size = wireSize(raw);
    if (size === null || size > MAX_HOST_BYTES) return;
    const message = parseHostMessage(raw);
    if (!message) return;
    if (message.t === "proof") {
      onProof(message, from);
      return;
    }
    // Anything else counts only from the proven host: another guest cannot pose as it.
    if (from !== hostId) return;
    accept(message);
  };

  const onPeer = (peer: string, change: "join" | "leave"): void => {
    if (change === "join") {
      ask(peer);
      return;
    }
    asked.delete(peer);
    if (peer !== hostId) return;
    hostId = null;
    welcomed = false;
    if (s.status !== "closed" && s.status !== "denied" && s.status !== "ended")
      update({ status: "host-lost" });
  };

  return {
    async start() {
      if (s.status !== "closed") return;
      unsubscribe = [transport.onMessage(onMessage), transport.onPeer(onPeer)];
      update({ status: "connecting", denied: null });
      try {
        await transport.join({ ...room, turn: options.turn });
      } catch {
        update({ status: "failed" });
      }
    },
    async stop() {
      for (const off of unsubscribe) off();
      unsubscribe = [];
      hostId = null;
      welcomed = false;
      asked.clear();
      nonces.clear();
      s = { ...s, status: "closed" };
      listeners.clear();
      ackListeners.clear();
      await transport.leave();
    },
    state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state());
      return () => listeners.delete(listener);
    },
    onAck(listener) {
      ackListeners.add(listener);
      return () => ackListeners.delete(listener);
    },
    chooseDeck: (deck) => post({ t: "deck", deck }),
    setReady: (ready) => post({ t: "ready", ready }),
    leave: () => post({ t: "leave" }),
    act(intent) {
      const clean = plainJson(intent);
      return clean === null ? null : post({ t: "intent", intent: clean });
    },
    chat(text) {
      const clean = chatText(text);
      return clean === null ? null : post({ t: "chat", text: clean });
    },
    answer(answer) {
      const clean = plainJson(answer);
      return clean === null ? null : post({ t: "answer", answer: clean });
    },
    requestUndo: () => post({ t: "request", kind: "undo" }),
    requestAction(intent) {
      const clean = plainJson(intent);
      return clean === null ? null : post({ t: "request", kind: "intent", intent: clean });
    },
    vote: (request, yes) => post({ t: "vote", request, yes }),
    cancelRequest: (request) => post({ t: "cancel", request }),
    setAway(next) {
      if (away === next) return;
      away = next;
      if (live()) toHost({ v: PROTOCOL, t: "presence", id: randomToken(9), away });
    },
    forgetSeat() {
      storage.removeItem(tokenKey);
    },
    async idle() {
      while (work.size > 0) await Promise.allSettled([...work]);
    },
  };
}
