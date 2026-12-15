/**
 * The host's side of the table session. The host owns the one authoritative game (`GameHost`), applies every
 * guest's intents as that guest's seat, and sends each guest only that seat's view: whole on join or rejoin,
 * then view diffs. It never trusts a guest message for a seat, an actor or `allowed`: the seat comes from the
 * connection that proved its token, `allowed` from the table's consent or the host's rules.
 *
 * Also here: the lobby (seats 2 to 4, names, deck check, ready, start), chat and the event log, presence,
 * requests that need the other players' consent (undo, or touching their things), rate limits and size caps,
 * answers to repeated message ids, and the save that a host reload restores.
 */
import type { PeerId, RoomKey, Transport } from "../net/transport";
import type { TurnServer } from "../net/turn";
import { createHostKey, createSigner, type HostKey } from "./auth";
import type { DeckChecker, DeckOffer, DeckVerdict, GameHost, GameKind, GameResult } from "./game";
import { type Bucket, createBucket, DEFAULT_LIMITS, type HostLimits } from "./limits";
import {
  type Ack,
  CHAT_KEEP,
  type ChatLine,
  cleanName,
  type DenyReason,
  type GuestMessage,
  type HostMessage,
  LOG_KEEP,
  type LogLine,
  logText,
  MAX_GUEST_BYTES,
  MAX_SEATS,
  MIN_SEATS,
  type Phase,
  PROTOCOL,
  type Presence,
  parseGuestMessage,
  type RequestInfo,
  type RequestKind,
  type RoomInfo,
  toParts,
} from "./protocol";
import type { HostStore, SavedHost } from "./store";
import { cryptoBytes, type JsonValue, jsonDiff, plainJson, randomToken, sameSecret, wireSize } from "./wire";

/** A transport that may know its own peer id (lets guests refuse a forwarded host proof). */
export interface SessionTransport extends Transport {
  readonly selfId?: string;
}

export type Outcome = { ok: true } | { ok: false; error: string; consent?: boolean };

/**
 * Typed hook for handing the game to another seat ("keep this relay", host transfer). Not built: without a
 * hook `transferHost` answers "unsupported". There is never a silent host migration.
 */
export type HostTransferHook = (handoff: { saved: SavedHost; toSeat: number }) => Promise<Outcome>;

export interface HostOptions<D> {
  transport: SessionTransport;
  room: RoomKey;
  game: GameKind<D>;
  checkDeck: DeckChecker<D>;
  store: HostStore;
  /** The host's player name (seat 0). */
  name: string;
  turn?: TurnServer[];
  now?: () => number;
  random?: (bytes: number) => Uint8Array;
  limits?: Partial<HostLimits>;
  transferHost?: HostTransferHook;
}

export type HostStatus = "starting" | "open" | "failed" | "closed";

export interface HostState {
  status: HostStatus;
  room: RoomInfo;
  /** The host's own view of the game (seat 0), null before the start. */
  view: JsonValue | null;
  chat: ChatLine[];
  log: LogLine[];
  request: RequestInfo | null;
  /** Public key for the invite link. */
  hostKey: string | null;
  /** The game came back from this browser's save. */
  restored: boolean;
  /** The save could not be written (storage full or blocked): a reload would lose moves. */
  saveFailed: boolean;
}

export interface HostSession {
  start(): Promise<void>;
  /** Leaves the room; the save stays, so opening the table again carries on. */
  stop(): Promise<void>;
  state(): HostState;
  subscribe(listener: (state: HostState) => void): () => void;
  chooseDeck(offer: DeckOffer): Outcome;
  setRules(rules: { trusted?: boolean; allowIllegal?: boolean }): void;
  /** Lobby only: frees a guest's seat and invalidates its token. */
  kick(seat: number): Outcome;
  canStart(): Outcome;
  startGame(): Outcome;
  act(intent: unknown): Outcome;
  chat(text: string): Outcome;
  requestUndo(): Outcome;
  requestAction(intent: unknown): Outcome;
  vote(request: string, yes: boolean): Outcome;
  /** Host override of an open request: approve or refuse it without waiting for votes. */
  decide(request: string, approve: boolean): Outcome;
  cancelRequest(request: string): Outcome;
  /** Ends the game for everyone. */
  end(): void;
  transferHost(seat: number): Promise<Outcome>;
  /** Resolves when no signing or saving is in flight. */
  idle(): Promise<void>;
  /** The authoritative game (host only; for the host's own tools and tests). */
  game(): GameHost | null;
}

interface Seat<D> {
  token: string;
  name: string;
  deck: DeckVerdict<D> | null;
  ready: boolean;
  away: boolean;
  peer: PeerId | null;
  acks: Map<string, Ack>;
  /** Number of the last full view or patch sent to the current connection. */
  seq: number;
  /** The view that connection has; null when it needs the full view. */
  sent: JsonValue | null;
  lastResync: number;
}

interface Peer<D> {
  id: PeerId;
  bucket: Bucket;
  chat: Bucket;
  strikes: number;
  blocked: boolean;
  seat: Seat<D> | null;
}

interface Pending {
  id: string;
  by: number;
  kind: RequestKind;
  intent: JsonValue;
  label: string;
  votes: Map<number, boolean>;
}

const ok: Outcome = { ok: true };
const fail = (error: string): Outcome => ({ ok: false, error });
const v = PROTOCOL;

export function createHostSession<D>(options: HostOptions<D>): HostSession {
  const { transport, room, store, checkDeck } = options;
  const kind = options.game;
  const now = options.now ?? Date.now;
  const random = options.random ?? cryptoBytes;
  const limits: HostLimits = { ...DEFAULT_LIMITS, ...options.limits };
  const listeners = new Set<(state: HostState) => void>();
  const peers = new Map<PeerId, Peer<D>>();
  const work = new Set<Promise<unknown>>();
  let unsubscribe: Array<() => void> = [];

  let status: HostStatus = "closed";
  let key: HostKey | null = null;
  let sign: ((nonce: string, to: string) => Promise<string>) | null = null;
  let phase: Phase = "lobby";
  let trusted = false;
  let allowIllegal = false;
  let seats: Seat<D>[] = [];
  let game: GameHost | null = null;
  let hostView: JsonValue | null = null;
  let chat: ChatLine[] = [];
  let log: LogLine[] = [];
  let lines = 0;
  let pending: Pending | null = null;
  let restored = false;
  let saveFailed = false;

  const newSeat = (name: string): Seat<D> => ({
    token: randomToken(16, random),
    name,
    deck: null,
    ready: false,
    away: false,
    peer: null,
    acks: new Map(),
    seq: 0,
    sent: null,
    lastResync: Number.NEGATIVE_INFINITY,
  });

  const track = <T>(p: Promise<T>): Promise<T> => {
    work.add(p);
    void p.finally(() => work.delete(p)).catch(() => undefined);
    return p;
  };

  // Saving: one write at a time, the latest state wins.
  let saving = false;
  let dirty = false;
  const snapshot = (): SavedHost | null =>
    key
      ? {
          v: 1,
          roomId: room.roomId,
          savedAt: now(),
          kind: kind.kind,
          phase,
          trusted,
          allowIllegal,
          key,
          seats: seats.map((s) => ({
            token: s.token,
            name: s.name,
            deck: s.deck as DeckVerdict<JsonValue> | null,
            ready: s.ready,
            acks: [...s.acks],
          })),
          game: game?.serialise() ?? null,
          chat,
          log,
          lines,
          request: pending && { ...pending, votes: [...pending.votes] },
        }
      : null;
  const persist = (): void => {
    dirty = true;
    if (saving) return;
    saving = true;
    track(
      (async () => {
        while (dirty) {
          dirty = false;
          const saved = snapshot();
          if (!saved) break;
          try {
            await store.save(saved);
            if (saveFailed) {
              saveFailed = false;
              notify();
            }
          } catch {
            saveFailed = true;
            notify();
          }
        }
        saving = false;
      })(),
    );
  };

  // What players see.

  const presence = (i: number): Presence => {
    const s = seats[i];
    if (i === 0) return "connected";
    if (!s?.peer) return "disconnected";
    return s.away ? "away" : "connected";
  };

  const roomFor = (you: number): RoomInfo => ({
    phase,
    you,
    trusted,
    allowIllegal,
    seats: seats.map((s, i) => ({
      seat: i,
      name: s.name,
      host: i === 0,
      deck: s.deck
        ? { name: s.deck.label.name, commanders: s.deck.label.commanders, status: s.deck.status }
        : null,
      ready: i === 0 || s.ready,
      presence: presence(i),
    })),
  });

  const requestInfo = (): RequestInfo | null =>
    pending && {
      id: pending.id,
      by: pending.by,
      kind: pending.kind,
      label: pending.label,
      votes: seats
        .map((_, i) => i)
        .filter((i) => i !== pending?.by)
        .map((i) => ({ seat: i, yes: pending?.votes.get(i) ?? null })),
    };

  const state = (): HostState => ({
    status,
    room: roomFor(0),
    view: hostView,
    chat: chat.slice(),
    log: log.slice(),
    request: requestInfo(),
    hostKey: key?.publicKey ?? null,
    restored,
    saveFailed,
  });

  const notify = (): void => {
    if (listeners.size === 0) return;
    const s = state();
    for (const listener of listeners) listener(s);
  };

  // Sending.

  const partId = (): string => randomToken(6, random);
  const send = (message: HostMessage, peer: PeerId): void => {
    for (const part of toParts(message, partId)) transport.send(part, peer);
  };

  const toSeat = (seat: Seat<D>, message: HostMessage): void => {
    if (seat.peer !== null) send(message, seat.peer);
  };

  const toAll = (message: HostMessage): void => {
    for (const s of seats) toSeat(s, message);
  };

  const sendRoom = (): void => {
    seats.forEach((s, i) => {
      if (i > 0) toSeat(s, { v, t: "room", room: roomFor(i) });
    });
    notify();
  };

  const sendFull = (seat: Seat<D>): void => {
    const i = seats.indexOf(seat);
    if (!game || seat.peer === null || i < 0) return;
    seat.sent = game.viewFor(i);
    seat.seq++;
    toSeat(seat, { v, t: "full", seq: seat.seq, view: seat.sent });
  };

  /** After a change: each connected guest gets the diff of its own view, nothing when it did not change. */
  const syncViews = (): void => {
    if (!game) return;
    hostView = game.viewFor(0);
    seats.forEach((seat, i) => {
      if (i === 0 || seat.peer === null || seat.sent === null || !game) return;
      const next = game.viewFor(i);
      const ops = jsonDiff(seat.sent, next);
      if (ops.length > 0) {
        seat.seq++;
        toSeat(seat, { v, t: "patch", seq: seat.seq, ops });
      }
      seat.sent = next;
    });
    notify();
  };

  const addLine = (seat: number | null, raw: string): void => {
    const line: LogLine = { n: lines++, seat, text: logText(raw), at: now() };
    log = [...log, line].slice(-LOG_KEEP);
    toAll({ v, t: "log", line });
    notify();
  };

  const nameOf = (i: number): string => seats[i]?.name ?? "Someone";

  // Lobby.

  const playable = (s: Seat<D>): boolean =>
    s.deck?.payload != null && (s.deck.status === "legal" || (allowIllegal && s.deck.status === "illegal"));

  const deckFor = (i: number, offer: DeckOffer): Outcome => {
    const seat = seats[i];
    if (phase !== "lobby" || !seat) return fail("started");
    let verdict: DeckVerdict<D>;
    try {
      verdict = checkDeck(offer);
    } catch {
      return fail("bad-deck");
    }
    seat.deck = verdict;
    seat.ready = false;
    sendRoom();
    persist();
    return ok;
  };

  const readyFor = (i: number, ready: boolean): Outcome => {
    const seat = seats[i];
    if (phase !== "lobby" || !seat) return fail("started");
    if (ready && !playable(seat)) return fail("no-deck");
    if (seat.ready !== ready) {
      seat.ready = ready;
      sendRoom();
      persist();
    }
    return ok;
  };

  const removeSeat = (i: number, reason: DenyReason): Outcome => {
    const seat = seats[i];
    if (phase !== "lobby") return fail("started");
    if (i === 0 || !seat) return fail("no-seat");
    if (seat.peer !== null) {
      const peer = peers.get(seat.peer);
      if (peer) peer.seat = null;
      send({ v, t: "denied", reason }, seat.peer);
    }
    seats = seats.filter((s) => s !== seat);
    addLine(null, `${seat.name} ${reason === "kicked" ? "was removed" : "left"}`);
    sendRoom();
    persist();
    return ok;
  };

  const canStart = (): Outcome => {
    if (phase !== "lobby") return fail("started");
    if (seats.length < MIN_SEATS) return fail("too-few");
    if (!seats.every(playable)) return fail("deck-missing");
    if (!seats.every((s, i) => i === 0 || s.ready)) return fail("not-ready");
    return ok;
  };

  const startGame = (): Outcome => {
    const check = canStart();
    if (!check.ok) return check;
    const [a = 0, b = 0, c = 0, d = 0] = random(4);
    const seed = ((a << 24) | (b << 16) | (c << 8) | d) >>> 0;
    try {
      game = kind.create(
        seats.map((s) => ({ name: s.name, deck: s.deck?.payload as D })),
        seed,
      );
    } catch {
      return fail("cannot-start");
    }
    phase = "playing";
    for (const s of seats) {
      s.seq = 0;
      sendFull(s);
    }
    hostView = game.viewFor(0);
    addLine(null, "The game started");
    sendRoom();
    persist();
    return ok;
  };

  // The game.

  const closeRequest = (why: string | null): void => {
    if (!pending) return;
    pending = null;
    toAll({ v, t: "request", request: null });
    if (why) addLine(null, why);
  };

  const actAs = (i: number, intent: unknown, byConsent = false): Outcome => {
    if (phase !== "playing" || !game) return fail("not-playing");
    if (intent === null) return fail("bad-action");
    const allowed = byConsent || (trusted && !game.isUndo(intent));
    let result: GameResult;
    try {
      result = game.apply(intent, i, { allowed });
    } catch {
      result = { ok: false, error: "bad-action", consent: false };
    }
    if (!result.ok)
      return result.consent ? { ok: false, error: result.error, consent: true } : fail(result.error);
    syncViews();
    let words = "did something";
    try {
      words = game.describe(intent, i);
    } catch {
      // The log line is a courtesy: never let it break the move.
    }
    addLine(i, `${nameOf(i)} ${words}`);
    closeRequest(pending ? "The request was dropped: the game moved on" : null);
    persist();
    return ok;
  };

  const openRequest = (i: number, kindOf: RequestKind, intent: JsonValue | null): Outcome => {
    if (phase !== "playing" || !game) return fail("not-playing");
    if (pending) return fail("request-open");
    const target = kindOf === "undo" ? game.undoIntent() : intent;
    if (target === null) return fail(kindOf === "undo" ? "nothing-to-undo" : "bad-action");
    // What needs nobody's consent just happens.
    const direct = actAs(i, target);
    if (direct.ok || !direct.consent) return direct;
    let words = "something";
    try {
      words = kindOf === "undo" ? "to undo the last action" : `to do this: ${game.describe(target, i)}`;
    } catch {
      // Keep the plain label.
    }
    pending = {
      id: randomToken(9, random),
      by: i,
      kind: kindOf,
      intent: target,
      label: `${nameOf(i)} asks ${words}`,
      votes: new Map(),
    };
    toAll({ v, t: "request", request: requestInfo() });
    addLine(i, pending.label);
    persist();
    return ok;
  };

  const resolve = (): void => {
    const p = pending;
    if (!p) return;
    pending = null;
    toAll({ v, t: "request", request: null });
    const result = actAs(p.by, p.intent, true);
    if (!result.ok) addLine(null, `It could not be done (${result.error})`);
    persist();
  };

  const voteAs = (i: number, id: string, yes: boolean): Outcome => {
    if (!pending || pending.id !== id) return fail("no-request");
    if (i === pending.by) return fail("own-request");
    pending.votes.set(i, yes);
    if (!yes) {
      closeRequest(`${nameOf(i)} said no`);
    } else if (seats.every((_, j) => j === pending?.by || pending?.votes.get(j) === true)) {
      addLine(null, "Everyone agreed");
      resolve();
    } else {
      toAll({ v, t: "request", request: requestInfo() });
      notify();
    }
    persist();
    return ok;
  };

  const cancelAs = (i: number, id: string): Outcome => {
    if (!pending || pending.id !== id) return fail("no-request");
    if (pending.by !== i && i !== 0) return fail("not-yours");
    closeRequest(`${nameOf(i)} withdrew the request`);
    persist();
    return ok;
  };

  const say = (i: number, text: string): Outcome => {
    const line: ChatLine = { n: lines++, seat: i, text, at: now() };
    chat = [...chat, line].slice(-CHAT_KEEP);
    toAll({ v, t: "chat", line });
    notify();
    persist();
    return ok;
  };

  // Connections.

  const peerOf = (id: PeerId): Peer<D> => {
    let peer = peers.get(id);
    if (!peer) {
      peer = {
        id,
        bucket: createBucket(limits.burst, limits.perSecond),
        chat: createBucket(limits.chatBurst, limits.chatPerSecond),
        strikes: 0,
        blocked: false,
        seat: null,
      };
      peers.set(id, peer);
    }
    return peer;
  };

  const unbind = (seat: Seat<D>, quiet = false): void => {
    seat.peer = null;
    seat.sent = null;
    seat.away = false;
    if (!quiet) addLine(null, `${seat.name} disconnected`);
    sendRoom();
  };

  const strike = (peer: Peer<D>, n = 1): void => {
    peer.strikes += n;
    if (peer.strikes < limits.strikes || peer.blocked) return;
    peer.blocked = true;
    const seat = peer.seat;
    peer.seat = null;
    if (seat && seat.peer === peer.id) unbind(seat);
  };

  const deny = (peer: Peer<D>, reason: DenyReason): void => send({ v, t: "denied", reason }, peer.id);

  const welcome = (seat: Seat<D>, token: string | null): void => {
    const i = seats.indexOf(seat);
    toSeat(seat, { v, t: "welcome", seat: i, token, room: roomFor(i), chat, log, request: requestInfo() });
  };

  const hello = (peer: Peer<D>, name: string, token: string | null): void => {
    if (peer.seat) return;
    if (token !== null) {
      const seat = seats.find((s, i) => i > 0 && sameSecret(s.token, token));
      if (!seat) {
        // Guessing tokens: a few tries and the connection is ignored.
        strike(peer, Math.ceil(limits.strikes / 4));
        deny(peer, "bad-token");
        return;
      }
      if (seat.peer !== null && seat.peer !== peer.id) {
        const old = peers.get(seat.peer);
        if (old) old.seat = null;
        send({ v, t: "denied", reason: "replaced" }, seat.peer);
      }
      peer.seat = seat;
      seat.peer = peer.id;
      seat.away = false;
      seat.seq = 0;
      seat.sent = null;
      welcome(seat, null);
      if (phase === "playing") sendFull(seat);
      addLine(null, `${seat.name} is back`);
      sendRoom();
      return;
    }
    if (phase !== "lobby") {
      deny(peer, "started");
      return;
    }
    if (seats.length >= MAX_SEATS) {
      deny(peer, "full");
      return;
    }
    const seat = newSeat(name || `Player ${seats.length + 1}`);
    seats.push(seat);
    peer.seat = seat;
    seat.peer = peer.id;
    welcome(seat, seat.token);
    addLine(null, `${seat.name} joined`);
    sendRoom();
    persist();
  };

  const handle = (i: number, message: GuestMessage): Outcome => {
    switch (message.t) {
      case "deck":
        return deckFor(i, message.deck);
      case "ready":
        return readyFor(i, message.ready);
      case "leave":
        return removeSeat(i, "left");
      case "intent":
        return actAs(i, message.intent);
      case "chat":
        return say(i, message.text);
      case "request":
        return openRequest(i, message.kind, message.kind === "intent" ? message.intent : null);
      case "vote":
        return voteAs(i, message.request, message.yes);
      case "cancel":
        return cancelAs(i, message.request);
      default:
        return fail("bad-message");
    }
  };

  const onMessage = (raw: unknown, from: PeerId): void => {
    if (status !== "open") return;
    const peer = peerOf(from);
    if (peer.blocked) return;
    if (!peer.bucket.take(now())) {
      strike(peer);
      return;
    }
    const size = wireSize(raw);
    if (size === null || size > MAX_GUEST_BYTES) {
      strike(peer);
      return;
    }
    const message = parseGuestMessage(raw);
    if (!message) {
      strike(peer);
      return;
    }
    if (message.t === "who") {
      const signer = sign;
      if (signer) {
        track(
          signer(message.nonce, from).then((sig) => {
            if (peers.has(from)) send({ v, t: "proof", nonce: message.nonce, to: from, sig }, from);
          }),
        );
      }
      return;
    }
    if (message.t === "hello") {
      hello(peer, message.name, message.token);
      return;
    }
    const seat = peer.seat;
    if (!seat || seat.peer !== from) {
      strike(peer);
      return;
    }
    if (message.t === "presence") {
      if (seat.away !== message.away) {
        seat.away = message.away;
        sendRoom();
      }
      return;
    }
    if (message.t === "resync") {
      if (phase === "playing" && now() - seat.lastResync >= limits.resyncMs) {
        seat.lastResync = now();
        sendFull(seat);
      }
      return;
    }
    const cached = seat.acks.get(message.id);
    if (cached) {
      send(cached, from);
      return;
    }
    if (message.t === "chat" && !peer.chat.take(now())) {
      send({ v, t: "ack", re: message.id, ok: false, error: "slow-down" }, from);
      return;
    }
    const i = seats.indexOf(seat);
    const out = handle(i, message);
    const ack: Ack = out.ok
      ? { v, t: "ack", re: message.id, ok: true }
      : {
          v,
          t: "ack",
          re: message.id,
          ok: false,
          error: out.error,
          ...(out.consent ? { consent: true } : {}),
        };
    seat.acks.set(message.id, ack);
    for (const id of seat.acks.keys()) {
      if (seat.acks.size <= limits.acks) break;
      seat.acks.delete(id);
    }
    send(ack, from);
    persist();
  };

  const onPeer = (id: PeerId, change: "join" | "leave"): void => {
    if (change === "join") {
      peerOf(id);
      return;
    }
    const peer = peers.get(id);
    peers.delete(id);
    if (peer?.seat && peer.seat.peer === id) unbind(peer.seat);
  };

  const restore = (saved: SavedHost): void => {
    key = saved.key;
    phase = saved.phase;
    trusted = saved.trusted;
    allowIllegal = saved.allowIllegal;
    chat = saved.chat;
    log = saved.log;
    lines = saved.lines;
    seats = saved.seats.map((s) => ({
      ...newSeat(s.name),
      token: s.token,
      deck: s.deck as DeckVerdict<D> | null,
      ready: s.ready,
      acks: new Map(s.acks),
    }));
    pending = saved.request && { ...saved.request, votes: new Map(saved.request.votes) };
    game = saved.game === null ? null : kind.restore(saved.game);
    if (saved.game !== null && (!game || game.seats !== seats.length)) {
      game = null;
      phase = "ended";
      addLine(null, "The saved game could not be restored");
    }
    hostView = game?.viewFor(0) ?? null;
    restored = true;
  };

  const local =
    <T extends unknown[]>(fn: (...args: T) => Outcome) =>
    (...args: T): Outcome =>
      status === "open" ? fn(...args) : fail("closed");

  return {
    async start() {
      if (status !== "closed") return;
      status = "starting";
      const saved = await store.load(room.roomId).catch(() => null);
      if (saved && saved.kind === kind.kind && saved.seats.length > 0) restore(saved);
      else {
        key = await createHostKey();
        seats = [newSeat(cleanName(options.name) ?? "Host")];
      }
      if (key) sign = createSigner(key);
      unsubscribe = [transport.onMessage(onMessage), transport.onPeer(onPeer)];
      status = "open";
      persist();
      notify();
      try {
        await transport.join({ ...room, turn: options.turn });
      } catch {
        status = "failed";
        notify();
      }
    },
    async stop() {
      status = "closed";
      for (const off of unsubscribe) off();
      unsubscribe = [];
      peers.clear();
      for (const s of seats) {
        s.peer = null;
        s.sent = null;
      }
      listeners.clear();
      await Promise.allSettled([...work]);
      await transport.leave();
    },
    state,
    subscribe(listener) {
      listeners.add(listener);
      listener(state());
      return () => listeners.delete(listener);
    },
    chooseDeck: local((offer: DeckOffer) => deckFor(0, offer)),
    setRules(rules) {
      if (rules.trusted !== undefined) trusted = rules.trusted;
      if (rules.allowIllegal !== undefined) allowIllegal = rules.allowIllegal;
      if (phase === "lobby") for (const s of seats) if (s.ready && !playable(s)) s.ready = false;
      sendRoom();
      persist();
    },
    kick: local((seat: number) => removeSeat(seat, "kicked")),
    canStart,
    startGame: local(startGame),
    act: local((intent: unknown) => actAs(0, plainJson(intent))),
    chat: local((text: string) => {
      const clean = typeof text === "string" ? logText(text) : "";
      return clean ? say(0, clean) : fail("empty");
    }),
    requestUndo: local(() => openRequest(0, "undo", null)),
    requestAction: local((intent: unknown) => openRequest(0, "intent", plainJson(intent))),
    vote: local((id: string, yes: boolean) => voteAs(0, id, yes)),
    decide: local((id: string, approve: boolean) => {
      if (!pending || pending.id !== id) return fail("no-request");
      if (approve) {
        addLine(0, `${nameOf(0)} approved it as host`);
        resolve();
      } else closeRequest(`${nameOf(0)} refused it as host`);
      persist();
      return ok;
    }),
    cancelRequest: local((id: string) => cancelAs(0, id)),
    end() {
      if (phase === "ended") return;
      phase = "ended";
      closeRequest(null);
      toAll({ v, t: "ended" });
      addLine(null, "The host ended the game");
      sendRoom();
      persist();
    },
    async transferHost(seat) {
      const saved = snapshot();
      if (!options.transferHost) return fail("unsupported");
      if (!saved || seat <= 0 || seat >= seats.length) return fail("no-seat");
      return options.transferHost({ saved, toSeat: seat });
    },
    async idle() {
      while (work.size > 0) await Promise.allSettled([...work]);
    },
    game: () => game,
  };
}
