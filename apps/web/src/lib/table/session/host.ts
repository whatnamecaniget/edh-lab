/**
 * The host's side of the table session. The host owns the one authoritative game (`GameHost`), applies every
 * guest's intents as that guest's seat, and sends each guest only that seat's view: whole on join or rejoin,
 * then view diffs. It never trusts a guest message for a seat, an actor or `allowed`: the seat comes from the
 * connection that proved its token, `allowed` from the table's consent or the host's rules.
 *
 * Also here: the lobby (seats 2 to 4, names, deck check, ready, start), chat and the event log, presence,
 * requests that need the other players' consent (undo, or touching their things), prompts for one seat,
 * rate limits, size caps and a byte budget per seat, a ban list, answers to repeated message ids, and the
 * save that a host reload restores.
 */
import type { PeerId, RoomKey, Transport } from "../net/transport";
import type { TurnServer } from "../net/turn";
import { createHostKey, createSigner, type HostKey, type Signer } from "./auth";
import type {
  DeckChecker,
  DeckOffer,
  DeckVerdict,
  GameHost,
  GameKind,
  GameOutcome,
  GameResult,
} from "./game";
import {
  type Bucket,
  type ByteBudget,
  createBucket,
  createByteBudget,
  DEFAULT_LIMITS,
  type HostLimits,
} from "./limits";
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
  MAX_VIEW_CHARS,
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
import { type HostStore, KEEP_GAMES, SAVE_VERSION, type SavedHost } from "./store";
import { cryptoBytes, type JsonValue, jsonDiff, plainJson, randomToken, sameSecret, wireSize } from "./wire";

/**
 * A transport that knows its own peer id (empty before it has joined). Guests need it to refuse a host proof
 * made out to another peer; the Trystero adapter and the fake both provide it.
 */
export interface SessionTransport extends Transport {
  readonly selfId: string;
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
  /** The decision the game waits for from the host's seat, or null. */
  prompt: JsonValue | null;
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
  /** Lobby only: frees a guest's seat; its token and connection cannot come back. */
  kick(seat: number): Outcome;
  /** Clears a seat's strikes so its player can sign in again. */
  pardon(seat: number): Outcome;
  canStart(): Outcome;
  startGame(): Outcome;
  act(intent: unknown): Outcome;
  answer(answer: unknown): Outcome;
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
  strikes: number;
  budget: ByteBudget;
  /** The last message was refused for the budget: refusing again counts as a strike. */
  slowed: boolean;
  /** Number of the last full view or patch sent to the current connection. */
  seq: number;
  /** The view that connection has; null when it needs the full view. */
  sent: JsonValue | null;
  /** JSON of the prompt that connection has. */
  prompt: string;
  lastResync: number;
}

/** A connection, kept after it leaves (bounded) so its strikes and bans survive a rejoin with the same id. */
interface Peer<D> {
  id: PeerId;
  bucket: Bucket;
  chat: Bucket;
  presence: Bucket;
  strikes: number;
  blocked: boolean;
  kicked: boolean;
  connected: boolean;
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

/** Connections remembered after they leave. */
const PEER_MEMORY = 256;
const ok: Outcome = { ok: true };
const fail = (error: string): Outcome => ({ ok: false, error });
const v = PROTOCOL;
const noOutcome: GameOutcome = { eliminated: [], over: false, winners: [] };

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
  let sign: Signer | null = null;
  let phase: Phase = "lobby";
  let trusted = false;
  let allowIllegal = false;
  let seats: Seat<D>[] = [];
  let game: GameHost | null = null;
  let outcome: GameOutcome = noOutcome;
  let hostView: JsonValue | null = null;
  let hostPrompt: JsonValue | null = null;
  let chat: ChatLine[] = [];
  let log: LogLine[] = [];
  let lines = 0;
  let pending: Pending | null = null;
  let restored = false;
  let saveFailed = false;
  /** The seat whose message is being handled: what the host sends meanwhile counts against its budget. */
  let charging: Seat<D> | null = null;
  let charged = 0;

  const budget = (): ByteBudget => createByteBudget(limits.seatBytesBurst, limits.seatBytesPerSecond);

  const newSeat = (name: string): Seat<D> => ({
    token: randomToken(16, random),
    name,
    deck: null,
    ready: false,
    away: false,
    peer: null,
    acks: new Map(),
    strikes: 0,
    budget: budget(),
    slowed: false,
    seq: 0,
    sent: null,
    prompt: "null",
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
          v: SAVE_VERSION,
          roomId: room.roomId,
          savedAt: now(),
          kind: kind.kind,
          gameVersion: kind.version,
          phase,
          trusted,
          allowIllegal,
          key,
          seats: seats.map((s) => ({
            token: s.token,
            name: s.name,
            deck: s.deck as DeckVerdict<JsonValue> | null,
            ready: s.ready,
            strikes: s.strikes,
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

  const eliminated = (i: number): boolean => outcome.eliminated.includes(i);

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
    eliminated: outcome.eliminated.slice(),
    over: outcome.over,
    winners: outcome.winners.slice(),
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

  /** Whose yes a request needs: connected players still in the game, apart from the one asking. */
  const voters = (p: Pending): number[] =>
    seats.map((_, i) => i).filter((i) => i !== p.by && presence(i) !== "disconnected" && !eliminated(i));

  const requestInfo = (): RequestInfo | null =>
    pending && {
      id: pending.id,
      by: pending.by,
      kind: pending.kind,
      label: pending.label,
      votes: voters(pending).map((i) => ({ seat: i, yes: pending?.votes.get(i) ?? null })),
    };

  const state = (): HostState => ({
    status,
    room: roomFor(0),
    view: hostView,
    prompt: hostPrompt,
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
    for (const part of toParts(message, partId)) {
      if (charging) charged += wireSize(part) ?? 0;
      transport.send(part, peer);
    }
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

  const sendPrompt = (seat: Seat<D>, i: number, force = false): void => {
    if (!game || seat.peer === null) return;
    const prompt = game.prompt(i);
    const text = JSON.stringify(prompt);
    if (!force && text === seat.prompt) return;
    seat.prompt = text;
    if (force && prompt === null) return;
    toSeat(seat, { v, t: "prompt", prompt });
  };

  const sendFull = (seat: Seat<D>): void => {
    const i = seats.indexOf(seat);
    if (!game || seat.peer === null || i < 0) return;
    seat.sent = game.viewFor(i);
    seat.seq++;
    toSeat(seat, { v, t: "full", seq: seat.seq, view: seat.sent });
    sendPrompt(seat, i, true);
  };

  /** After a change: each connected guest gets the diff of its own view, nothing when it did not change. */
  const syncViews = (views?: JsonValue[]): void => {
    if (!game) return;
    const viewOf = (i: number): JsonValue => views?.[i] ?? (game as GameHost).viewFor(i);
    hostView = viewOf(0);
    hostPrompt = game.prompt(0);
    seats.forEach((seat, i) => {
      if (i === 0 || seat.peer === null || seat.sent === null) return;
      const next = viewOf(i);
      const ops = jsonDiff(seat.sent, next);
      if (ops.length > 0) {
        seat.seq++;
        toSeat(seat, { v, t: "patch", seq: seat.seq, ops });
      }
      seat.sent = next;
      sendPrompt(seat, i);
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

  /** Reads who is out after a change; logs and sends what changed. */
  const checkOutcome = (): void => {
    if (!game) return;
    let next = noOutcome;
    try {
      next = game.outcome();
    } catch {
      return;
    }
    const before = outcome;
    outcome = next;
    for (const i of next.eliminated) if (!before.eliminated.includes(i)) addLine(i, `${nameOf(i)} is out`);
    for (const i of before.eliminated)
      if (!next.eliminated.includes(i)) addLine(i, `${nameOf(i)} is back in`);
    if (next.over && !before.over) {
      const won = next.winners.map(nameOf).join(" and ");
      addLine(null, won ? `The game is over: ${won} won` : "The game is over");
    }
    if (JSON.stringify(before) !== JSON.stringify(next)) {
      sendRoom();
      checkVotes();
    }
  };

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
      if (peer) {
        peer.seat = null;
        // A removed player's connection may not sit down again by saying hello.
        if (reason === "kicked") peer.kicked = true;
      }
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
    outcome = noOutcome;
    for (const s of seats) {
      s.seq = 0;
      sendFull(s);
    }
    hostView = game.viewFor(0);
    hostPrompt = game.prompt(0);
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

  /**
   * After a change the game accepted: refuses it (and rolls the game back) when any seat's view would be too
   * big to send, then syncs views, logs and saves.
   */
  const commit = (checkpoint: unknown, words: () => string, actor: number): Outcome => {
    const current = game;
    if (!current) return fail("not-playing");
    const views = seats.map((_, i) => current.viewFor(i));
    if (views.some((view) => (wireSize(view) ?? Number.POSITIVE_INFINITY) > MAX_VIEW_CHARS)) {
      current.rollback(checkpoint);
      return fail("too-big");
    }
    syncViews(views);
    let text = "did something";
    try {
      text = words();
    } catch {
      // The log line is a courtesy: never let it break the move.
    }
    addLine(actor, `${nameOf(actor)} ${text}`);
    closeRequest(pending ? "The request was dropped: the game moved on" : null);
    checkOutcome();
    persist();
    return ok;
  };

  const refusal = (result: GameResult): Outcome =>
    result.ok ? ok : result.consent ? { ok: false, error: result.error, consent: true } : fail(result.error);

  const actAs = (i: number, intent: unknown, byConsent = false): Outcome => {
    const current = game;
    if (phase !== "playing" || !current) return fail("not-playing");
    if (intent === null) return fail("bad-action");
    const allowed = byConsent || (trusted && !current.isUndo(intent));
    const checkpoint = current.checkpoint();
    let result: GameResult;
    try {
      result = current.apply(intent, i, { allowed });
    } catch {
      current.rollback(checkpoint);
      result = { ok: false, error: "bad-action", consent: false };
    }
    if (!result.ok) return refusal(result);
    return commit(checkpoint, () => current.describe(intent, i), i);
  };

  const answerAs = (i: number, answer: unknown): Outcome => {
    const current = game;
    if (phase !== "playing" || !current) return fail("not-playing");
    if (answer === null) return fail("bad-answer");
    const checkpoint = current.checkpoint();
    let result: GameResult;
    try {
      result = current.answer(i, answer);
    } catch {
      current.rollback(checkpoint);
      result = { ok: false, error: "bad-answer", consent: false };
    }
    if (!result.ok) return refusal(result);
    return commit(checkpoint, () => "made a choice", i);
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

  /** Resolves an open request once every player it needs has said yes (players may leave meanwhile). */
  function checkVotes(): void {
    const p = pending;
    if (!p) return;
    const need = voters(p);
    if (need.length > 0 && need.every((i) => p.votes.get(i) === true)) {
      addLine(null, "Everyone agreed");
      resolve();
    } else {
      toAll({ v, t: "request", request: requestInfo() });
      notify();
    }
  }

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

  const voteAs = (i: number, id: string, yes: boolean): Outcome => {
    if (!pending || pending.id !== id) return fail("no-request");
    if (i === pending.by) return fail("own-request");
    if (!voters(pending).includes(i)) return fail("not-voting");
    pending.votes.set(i, yes);
    if (!yes) closeRequest(`${nameOf(i)} said no`);
    else checkVotes();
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
        presence: createBucket(limits.presenceBurst, limits.presencePerSecond),
        strikes: 0,
        blocked: false,
        kicked: false,
        connected: true,
        seat: null,
      };
      peers.set(id, peer);
      if (peers.size > PEER_MEMORY) {
        for (const [old, p] of peers) {
          if (peers.size <= PEER_MEMORY) break;
          if (!p.connected && !p.blocked && !p.kicked) peers.delete(old);
        }
      }
    }
    peer.connected = true;
    return peer;
  };

  const unbind = (seat: Seat<D>, quiet = false): void => {
    seat.peer = null;
    seat.sent = null;
    seat.away = false;
    if (!quiet) addLine(null, `${seat.name} disconnected`);
    sendRoom();
    // A request waits for nobody who has left.
    checkVotes();
  };

  /** Counts a bad message against the connection and its seat; past the limit both are shut out. */
  const strike = (peer: Peer<D>, n = 1): void => {
    peer.strikes += n;
    const seat = peer.seat;
    if (seat) seat.strikes += n;
    if (peer.strikes < limits.strikes && (seat?.strikes ?? 0) < limits.strikes) return;
    if (peer.blocked) return;
    peer.blocked = true;
    peer.seat = null;
    if (seat && seat.peer === peer.id) {
      send({ v, t: "denied", reason: "blocked" }, peer.id);
      unbind(seat);
      persist();
    }
  };

  const deny = (peer: Peer<D>, reason: DenyReason): void => send({ v, t: "denied", reason }, peer.id);

  const welcome = (seat: Seat<D>, token: string | null): void => {
    const i = seats.indexOf(seat);
    toSeat(seat, { v, t: "welcome", seat: i, token, room: roomFor(i), chat, log, request: requestInfo() });
  };

  const hello = (peer: Peer<D>, name: string, token: string | null): void => {
    if (peer.seat) return;
    if (peer.kicked) {
      deny(peer, "kicked");
      return;
    }
    if (token !== null) {
      const seat = seats.find((s, i) => i > 0 && sameSecret(s.token, token));
      if (!seat) {
        // Guessing tokens: a few tries and the connection is ignored.
        strike(peer, Math.ceil(limits.strikes / 4));
        deny(peer, "bad-token");
        return;
      }
      if (seat.strikes >= limits.strikes) {
        deny(peer, "blocked");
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
      seat.prompt = "null";
      // A rejoin costs a full view: it counts against the seat's budget.
      charging = seat;
      charged = 0;
      welcome(seat, null);
      if (phase === "playing") sendFull(seat);
      charging = null;
      seat.budget.spend(charged, now());
      addLine(null, `${seat.name} is back`);
      sendRoom();
      checkVotes();
      return;
    }
    if (phase !== "lobby" || seats.length >= MAX_SEATS) {
      deny(peer, phase !== "lobby" ? "started" : "full");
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
      case "answer":
        return answerAs(i, message.answer);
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

  /** A message from a seated guest. What the host sends because of it is charged to the seat's budget. */
  const seated = (
    peer: Peer<D>,
    seat: Seat<D>,
    message: Exclude<GuestMessage, { t: "who" | "hello" }>,
  ): void => {
    const from = peer.id;
    const t = now();
    if (message.t === "presence") {
      if (seat.away === message.away || !peer.presence.take(t) || seat.budget.left(t) <= 0) return;
      seat.away = message.away;
      charging = seat;
      charged = 0;
      sendRoom();
      charging = null;
      seat.budget.spend(charged, t);
      return;
    }
    if (message.t === "resync") {
      if (phase !== "playing" || t - seat.lastResync < limits.resyncMs || seat.budget.left(t) <= 0) return;
      seat.lastResync = t;
      charging = seat;
      charged = 0;
      sendFull(seat);
      charging = null;
      seat.budget.spend(charged, t);
      return;
    }
    const cached = seat.acks.get(message.id);
    if (cached) {
      send(cached, from);
      return;
    }
    if (seat.budget.left(t) <= 0) {
      // Soft limit: say so. Hard limit: carrying on regardless counts against the connection.
      if (seat.slowed) strike(peer);
      seat.slowed = true;
      send({ v, t: "ack", re: message.id, ok: false, error: "slow-down" }, from);
      return;
    }
    seat.slowed = false;
    if (message.t === "chat" && !peer.chat.take(t)) {
      send({ v, t: "ack", re: message.id, ok: false, error: "slow-down" }, from);
      return;
    }
    const i = seats.indexOf(seat);
    charging = seat;
    charged = 0;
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
    charging = null;
    seat.budget.spend(charged, t);
    persist();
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
            if (peers.get(from)?.connected)
              send({ v, t: "proof", nonce: message.nonce, to: from, sig }, from);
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
    seated(peer, seat, message);
  };

  const onPeer = (id: PeerId, change: "join" | "leave"): void => {
    if (change === "join") {
      peerOf(id);
      return;
    }
    const peer = peers.get(id);
    if (!peer) return;
    peer.connected = false;
    const seat = peer.seat;
    peer.seat = null;
    if (seat && seat.peer === id) unbind(seat);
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
      strikes: s.strikes,
      acks: new Map(s.acks),
    }));
    pending = saved.request && { ...saved.request, votes: new Map(saved.request.votes) };
    let data = saved.game;
    if (data !== null && saved.gameVersion !== kind.version) {
      data = kind.migrate && saved.gameVersion < kind.version ? kind.migrate(data, saved.gameVersion) : null;
    }
    game = data === null ? null : kind.restore(data);
    if (saved.game !== null && (!game || game.seats !== seats.length)) {
      game = null;
      phase = "ended";
      addLine(null, "The saved game could not be restored");
    }
    if (game) {
      outcome = game.outcome();
      hostView = game.viewFor(0);
      hostPrompt = game.prompt(0);
    }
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
      if (key) sign = createSigner(key, room.roomId);
      track(store.prune(KEEP_GAMES, room.roomId).catch(() => undefined));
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
    pardon: local((i: number) => {
      const seat = seats[i];
      if (!seat || i === 0) return fail("no-seat");
      seat.strikes = 0;
      seat.slowed = false;
      seat.budget = budget();
      persist();
      return ok;
    }),
    canStart,
    startGame: local(startGame),
    act: local((intent: unknown) => actAs(0, plainJson(intent))),
    answer: local((answer: unknown) => answerAs(0, plainJson(answer))),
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
