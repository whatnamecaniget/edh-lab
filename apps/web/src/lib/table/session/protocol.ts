/**
 * Wire messages of the table session (protocol 2; the T-140 spike used 1). Everything a peer sends is
 * untrusted: parsers take `unknown`, check every field and rebuild the message from known fields only, so
 * extra fields (a forged `allowed`, a seat, an actor) never get through.
 *
 * Guest to host: `who` (prove you are the host), `hello` (sit down or reclaim a seat with its token), then
 * lobby and game messages, each with a message `id` so a repeated delivery is answered, not applied twice.
 * Host to guest: `proof`, `welcome`/`denied`, `room` (seats and phase), `full` (a seat's whole view, on
 * join and rejoin only), `patch` (view diff after a change), `ack`, `chat`, `log`, `request`, `ended`.
 */
import { chatText, cleanText } from "../net/protocol";
import type { DeckOffer, DeckStatus } from "./game";
import { isRecord, type JsonValue, plainJson, type ViewPatch } from "./wire";

export const PROTOCOL = 2;
export const MAX_SEATS = 4;
export const MIN_SEATS = 2;
/** Largest message the host accepts from a guest (the transport's own cap). */
export const MAX_GUEST_BYTES = 32 * 1024;
/**
 * The relay transport drops any message over 32 kB (`MAX_MESSAGE_BYTES`), so the host splits a longer one (a
 * full view of a busy board) into parts of `PART_CHARS` characters of its JSON. Even if every character took
 * three bytes, or two after escaping, a part stays under the cap.
 */
export const PART_THRESHOLD = 10_000;
export const PART_CHARS = 8_000;
/** Largest message a guest accepts from the host: a full view of a busy 4-player board fits easily. */
export const MAX_HOST_BYTES = 2 * 1024 * 1024;
export const MAX_NAME_CHARS = 32;
export const MAX_DECK_NAME_CHARS = 80;
export const MAX_DECK_TEXT = 20_000;
export const MAX_PICKS = 2;
export const MAX_CHAT_CHARS = 200;
export const MAX_LOG_CHARS = 200;
/** Lines kept and sent on (re)join. */
export const CHAT_KEEP = 50;
export const LOG_KEEP = 50;

/**
 * Largest view the host will create for any seat. A move that would make one bigger is refused, so every
 * seat can always get its full view (in parts) within `MAX_HOST_BYTES`.
 */
export const MAX_VIEW_CHARS = 1_500_000;
/** Views are big but bounded: four players, a few hundred cards each. */
const VIEW_LIMITS = { depth: 12, nodes: 300_000, chars: 2_000 };

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const NONCE = /^[A-Za-z0-9_-]{16,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const SIG = /^[A-Za-z0-9_-]{16,200}$/;
/** A rule mode or bot level. */
const WORD = /^[a-z][a-z-]{0,19}$/;

export type Presence = "connected" | "away" | "disconnected";
export type Phase = "lobby" | "playing" | "ended";
/**
 * - bad-token: no seat has that token. - started: the game is on and has no free seat for a new player.
 * - full: four seats taken. - replaced: the same seat signed in from another tab or device.
 * - kicked: the host took the seat back in the lobby. - left: the guest left the lobby.
 * - blocked: this connection or seat sent too many bad messages; the host can pardon the seat.
 */
export type DenyReason = "bad-token" | "started" | "full" | "replaced" | "kicked" | "left" | "blocked";
const DENY: readonly DenyReason[] = ["bad-token", "started", "full", "replaced", "kicked", "left", "blocked"];

export interface ChatLine {
  n: number;
  seat: number;
  text: string;
  at: number;
}

/** A line of the event log; `seat` null for the table itself. */
export interface LogLine {
  n: number;
  seat: number | null;
  text: string;
  at: number;
}

export interface SeatInfo {
  seat: number;
  name: string;
  host: boolean;
  deck: { name: string; commanders: string[]; status: DeckStatus } | null;
  ready: boolean;
  presence: Presence;
  /** The bot level when the host filled this seat with a bot; null for a person. */
  bot: string | null;
}

export interface RoomInfo {
  phase: Phase;
  /** The receiver's seat. */
  you: number;
  seats: SeatInfo[];
  /** The host lets guests touch other players' things without asking (undo still asks). */
  trusted: boolean;
  /** The host lets decks that fail the legality check play. */
  allowIllegal: boolean;
  /** Seats that have lost. */
  eliminated: number[];
  over: boolean;
  winners: number[];
  /** The rule mode the host picked (rules engine: strict, assist or off). */
  ruleMode?: string;
  /** Bot level that plays for a player who has been away a while; missing: nobody does. */
  standIn?: string;
}

export type RequestKind = "undo" | "intent";

/** A player asking the table for something that needs everyone else's consent. */
export interface RequestInfo {
  id: string;
  by: number;
  kind: RequestKind;
  label: string;
  /** The seats whose yes it needs (connected players still in the game); `yes` null until they answer. */
  votes: { seat: number; yes: boolean | null }[];
}

export interface Ack {
  v: 2;
  t: "ack";
  re: string;
  ok: boolean;
  error?: string;
  /** The refusal can be asked of the table (`request` with kind "intent"). */
  consent?: boolean;
  /** The Comprehensive Rules number the game gives for a refusal, and its own plain sentence. */
  cr?: string;
  message?: string;
}

export type GuestMessage =
  | { v: 2; t: "who"; nonce: string }
  | { v: 2; t: "hello"; id: string; name: string; token: string | null }
  | { v: 2; t: "deck"; id: string; deck: DeckOffer }
  | { v: 2; t: "ready"; id: string; ready: boolean }
  | { v: 2; t: "leave"; id: string }
  | { v: 2; t: "intent"; id: string; intent: JsonValue }
  | { v: 2; t: "chat"; id: string; text: string }
  | { v: 2; t: "request"; id: string; kind: "undo" }
  | { v: 2; t: "request"; id: string; kind: "intent"; intent: JsonValue }
  | { v: 2; t: "vote"; id: string; request: string; yes: boolean }
  | { v: 2; t: "cancel"; id: string; request: string }
  | { v: 2; t: "presence"; id: string; away: boolean }
  | { v: 2; t: "answer"; id: string; answer: JsonValue }
  | { v: 2; t: "resync"; id: string };

export type HostMessage =
  | { v: 2; t: "proof"; nonce: string; to: string; sig: string }
  | {
      v: 2;
      t: "welcome";
      seat: number;
      /** Only when the seat is new: the guest stores it to reclaim the seat later. */
      token: string | null;
      room: RoomInfo;
      chat: ChatLine[];
      log: LogLine[];
      request: RequestInfo | null;
    }
  | { v: 2; t: "denied"; reason: DenyReason }
  | { v: 2; t: "room"; room: RoomInfo }
  | { v: 2; t: "full"; seq: number; view: JsonValue }
  | { v: 2; t: "patch"; seq: number; ops: ViewPatch }
  | Ack
  | { v: 2; t: "chat"; line: ChatLine }
  | { v: 2; t: "log"; line: LogLine }
  | { v: 2; t: "request"; request: RequestInfo | null }
  /** The decision the game waits for from this seat, sent to that seat alone; null when none. */
  | { v: 2; t: "prompt"; prompt: JsonValue | null }
  | { v: 2; t: "ended" }
  /** Part `i` of `n` of one longer message's JSON text; the guest joins them and reads the message. */
  | { v: 2; t: "part"; id: string; i: number; n: number; data: string };

/** A player or deck name fit to show: plain text, one line, capped; null when nothing is left. */
export function cleanName(raw: unknown, max = MAX_NAME_CHARS): string | null {
  if (typeof raw !== "string" || raw.length > max * 4) return null;
  const text = cleanText(raw).slice(0, max).trim();
  return text || null;
}

/** Plain-text line for the log: control and direction characters removed, capped. */
export const logText = (raw: string): string => cleanText(raw).slice(0, MAX_LOG_CHARS);

const str = (raw: unknown, re: RegExp): string | null =>
  typeof raw === "string" && re.test(raw) ? raw : null;

const intIn = (raw: unknown, min: number, max: number): number | null =>
  typeof raw === "number" && Number.isInteger(raw) && raw >= min && raw <= max ? raw : null;

function parseOffer(raw: unknown): DeckOffer | null {
  if (!isRecord(raw)) return null;
  const name = cleanName(raw.name, MAX_DECK_NAME_CHARS) ?? "Deck";
  const { text, picks } = raw;
  if (typeof text !== "string" || text.length > MAX_DECK_TEXT) return null;
  if (!Array.isArray(picks) || picks.length > MAX_PICKS) return null;
  const clean = picks.map((p) => str(p, /^[A-Za-z0-9-]{1,64}$/));
  if (clean.some((p) => p === null)) return null;
  return { name, text, picks: clean as string[] };
}

/** A guest's message, rebuilt from known fields, or null. */
export function parseGuestMessage(raw: unknown): GuestMessage | null {
  if (!isRecord(raw) || raw.v !== PROTOCOL || typeof raw.t !== "string") return null;
  const v = PROTOCOL;
  if (raw.t === "who") {
    const nonce = str(raw.nonce, NONCE);
    return nonce ? { v, t: "who", nonce } : null;
  }
  const id = str(raw.id, ID);
  if (!id) return null;
  switch (raw.t) {
    case "hello": {
      const token = raw.token === null ? null : str(raw.token, TOKEN);
      if (token === null && raw.token !== null) return null;
      return { v, t: "hello", id, name: cleanName(raw.name) ?? "", token };
    }
    case "deck": {
      const deck = parseOffer(raw.deck);
      return deck ? { v, t: "deck", id, deck } : null;
    }
    case "ready":
      return typeof raw.ready === "boolean" ? { v, t: "ready", id, ready: raw.ready } : null;
    case "leave":
      return { v, t: "leave", id };
    case "resync":
      return { v, t: "resync", id };
    case "presence":
      return typeof raw.away === "boolean" ? { v, t: "presence", id, away: raw.away } : null;
    case "intent": {
      const intent = plainJson(raw.intent);
      return intent === null ? null : { v, t: "intent", id, intent };
    }
    case "answer": {
      const answer = plainJson(raw.answer);
      return answer === null ? null : { v, t: "answer", id, answer };
    }
    case "chat": {
      const text =
        typeof raw.text === "string" && raw.text.length <= MAX_CHAT_CHARS ? chatText(raw.text) : null;
      return text ? { v, t: "chat", id, text } : null;
    }
    case "request": {
      if (raw.kind === "undo") return { v, t: "request", id, kind: "undo" };
      if (raw.kind !== "intent") return null;
      const intent = plainJson(raw.intent);
      return intent === null ? null : { v, t: "request", id, kind: "intent", intent };
    }
    case "vote": {
      const request = str(raw.request, ID);
      return request && typeof raw.yes === "boolean" ? { v, t: "vote", id, request, yes: raw.yes } : null;
    }
    case "cancel": {
      const request = str(raw.request, ID);
      return request ? { v, t: "cancel", id, request } : null;
    }
    default:
      return null;
  }
}

// Host messages: the guest has checked who sent them (`proof`), but still parses them as untrusted.

const STATUSES: readonly DeckStatus[] = ["legal", "illegal", "needs-commander"];
const PRESENCES: readonly Presence[] = ["connected", "away", "disconnected"];
const PHASES: readonly Phase[] = ["lobby", "playing", "ended"];
const oneOf = <T extends string>(raw: unknown, list: readonly T[]): T | null =>
  list.includes(raw as T) ? (raw as T) : null;

function parseSeat(raw: unknown): SeatInfo | null {
  if (!isRecord(raw)) return null;
  const seat = intIn(raw.seat, 0, MAX_SEATS - 1);
  const name = cleanName(raw.name) ?? "Player";
  const presence = oneOf(raw.presence, PRESENCES);
  if (seat === null || presence === null || typeof raw.ready !== "boolean" || typeof raw.host !== "boolean")
    return null;
  let deck: SeatInfo["deck"] = null;
  if (raw.deck !== null) {
    if (!isRecord(raw.deck) || !Array.isArray(raw.deck.commanders) || raw.deck.commanders.length > 2)
      return null;
    const status = oneOf(raw.deck.status, STATUSES);
    if (status === null) return null;
    deck = {
      name: cleanName(raw.deck.name, MAX_DECK_NAME_CHARS) ?? "Deck",
      commanders: raw.deck.commanders.map((c) => cleanName(c, MAX_DECK_NAME_CHARS) ?? "?"),
      status,
    };
  }
  const bot = str(raw.bot, WORD);
  if (raw.bot !== undefined && raw.bot !== null && bot === null) return null;
  return { seat, name, host: raw.host, deck, ready: raw.ready, presence, bot };
}

function parseRoom(raw: unknown): RoomInfo | null {
  if (!isRecord(raw) || !Array.isArray(raw.seats) || raw.seats.length > MAX_SEATS) return null;
  const phase = oneOf(raw.phase, PHASES);
  const you = intIn(raw.you, 0, MAX_SEATS - 1);
  const seats = raw.seats.map(parseSeat);
  if (phase === null || you === null || seats.some((s) => s === null)) return null;
  if (
    typeof raw.trusted !== "boolean" ||
    typeof raw.allowIllegal !== "boolean" ||
    typeof raw.over !== "boolean"
  )
    return null;
  const eliminated = seatList(raw.eliminated);
  const winners = seatList(raw.winners);
  if (!eliminated || !winners) return null;
  const ruleMode = str(raw.ruleMode, WORD);
  const standIn = str(raw.standIn, WORD);
  if ((raw.ruleMode !== undefined && !ruleMode) || (raw.standIn !== undefined && !standIn)) return null;
  return {
    phase,
    you,
    seats: seats as SeatInfo[],
    trusted: raw.trusted,
    allowIllegal: raw.allowIllegal,
    eliminated,
    over: raw.over,
    winners,
    ...(ruleMode ? { ruleMode } : {}),
    ...(standIn ? { standIn } : {}),
  };
}

function seatList(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_SEATS) return null;
  const out = raw.map((x) => intIn(x, 0, MAX_SEATS - 1));
  return out.some((x) => x === null) ? null : (out as number[]);
}

function parseLine(raw: unknown, chat: true): ChatLine | null;
function parseLine(raw: unknown, chat: false): LogLine | null;
function parseLine(raw: unknown, chat: boolean): ChatLine | LogLine | null {
  if (!isRecord(raw)) return null;
  const n = intIn(raw.n, 0, Number.MAX_SAFE_INTEGER);
  const at = intIn(raw.at, 0, Number.MAX_SAFE_INTEGER);
  const seat = raw.seat === null && !chat ? null : intIn(raw.seat, 0, MAX_SEATS - 1);
  const text = typeof raw.text === "string" ? cleanText(raw.text).slice(0, MAX_LOG_CHARS) : "";
  if (n === null || at === null || (seat === null && chat) || (raw.seat !== null && seat === null) || !text)
    return null;
  return { n, at, seat, text } as ChatLine | LogLine;
}

function parseLines<T>(raw: unknown, parse: (x: unknown) => T | null, keep: number): T[] | null {
  if (!Array.isArray(raw) || raw.length > keep) return null;
  const out = raw.map(parse);
  return out.some((x) => x === null) ? null : (out as T[]);
}

function parseRequest(raw: unknown): RequestInfo | null | undefined {
  if (raw === null) return null;
  if (!isRecord(raw) || !Array.isArray(raw.votes) || raw.votes.length > MAX_SEATS) return undefined;
  const id = str(raw.id, ID);
  const by = intIn(raw.by, 0, MAX_SEATS - 1);
  const kind = oneOf(raw.kind, ["undo", "intent"] as const);
  const votes = raw.votes.map((x) => {
    if (!isRecord(x)) return null;
    const seat = intIn(x.seat, 0, MAX_SEATS - 1);
    const yes = x.yes === null || typeof x.yes === "boolean" ? x.yes : undefined;
    return seat === null || yes === undefined ? null : { seat, yes };
  });
  if (id === null || by === null || kind === null || votes.some((x) => x === null)) return undefined;
  const label = typeof raw.label === "string" ? logText(raw.label) : "";
  return { id, by, kind, label, votes: votes as RequestInfo["votes"] };
}

/** A host message, checked field by field, or null. Views are checked as plain JSON; patches by `jsonPatch`. */
export function parseHostMessage(raw: unknown): HostMessage | null {
  if (!isRecord(raw) || raw.v !== PROTOCOL || typeof raw.t !== "string") return null;
  const v = PROTOCOL;
  switch (raw.t) {
    case "proof": {
      const nonce = str(raw.nonce, NONCE);
      const sig = str(raw.sig, SIG);
      const to = typeof raw.to === "string" && raw.to.length <= 200 ? raw.to : null;
      return nonce && sig && to !== null ? { v, t: "proof", nonce, to, sig } : null;
    }
    case "welcome": {
      const seat = intIn(raw.seat, 0, MAX_SEATS - 1);
      const token = raw.token === null ? null : str(raw.token, TOKEN);
      const room = parseRoom(raw.room);
      const chat = parseLines(raw.chat, (x) => parseLine(x, true), CHAT_KEEP);
      const log = parseLines(raw.log, (x) => parseLine(x, false), LOG_KEEP);
      const request = parseRequest(raw.request);
      if (seat === null || (token === null && raw.token !== null) || !room || !chat || !log) return null;
      if (request === undefined) return null;
      return { v, t: "welcome", seat, token, room, chat, log, request };
    }
    case "denied": {
      const reason = oneOf(raw.reason, DENY);
      return reason ? { v, t: "denied", reason } : null;
    }
    case "room": {
      const room = parseRoom(raw.room);
      return room ? { v, t: "room", room } : null;
    }
    case "full": {
      const seq = intIn(raw.seq, 0, Number.MAX_SAFE_INTEGER);
      const view = isRecord(raw.view) ? plainJson(raw.view, VIEW_LIMITS) : null;
      return seq !== null && view !== null ? { v, t: "full", seq, view } : null;
    }
    case "patch": {
      const seq = intIn(raw.seq, 0, Number.MAX_SAFE_INTEGER);
      const ops = Array.isArray(raw.ops) ? plainJson(raw.ops, VIEW_LIMITS) : null;
      return seq !== null && Array.isArray(ops)
        ? { v, t: "patch", seq, ops: ops as unknown as ViewPatch }
        : null;
    }
    case "ack": {
      const re = str(raw.re, ID);
      if (!re || typeof raw.ok !== "boolean") return null;
      const ack: Ack = { v, t: "ack", re, ok: raw.ok };
      if (typeof raw.error === "string") ack.error = raw.error.slice(0, 40);
      if (raw.consent === true) ack.consent = true;
      if (typeof raw.cr === "string" && /^\d{3}(\.\d{1,3}[a-z]?)?$/.test(raw.cr)) ack.cr = raw.cr;
      if (typeof raw.message === "string") ack.message = raw.message.slice(0, 200);
      return ack;
    }
    case "chat": {
      const line = parseLine(raw.line, true);
      return line ? { v, t: "chat", line } : null;
    }
    case "log": {
      const line = parseLine(raw.line, false);
      return line ? { v, t: "log", line } : null;
    }
    case "request": {
      const request = parseRequest(raw.request);
      return request === undefined ? null : { v, t: "request", request };
    }
    case "ended":
      return { v, t: "ended" };
    case "prompt": {
      const prompt = raw.prompt === null ? null : plainJson(raw.prompt, VIEW_LIMITS);
      return prompt === null && raw.prompt !== null ? null : { v, t: "prompt", prompt };
    }
    case "part": {
      const id = str(raw.id, ID);
      const n = intIn(raw.n, 2, Math.ceil(MAX_HOST_BYTES / PART_CHARS));
      const i = intIn(raw.i, 0, (n ?? 1) - 1);
      const data = typeof raw.data === "string" && raw.data.length <= PART_CHARS ? raw.data : null;
      return id && n !== null && i !== null && data !== null ? { v, t: "part", id, i, n, data } : null;
    }
    default:
      return null;
  }
}

/** `message` as it goes on the wire: whole, or in parts when its JSON is long. */
export function toParts(message: HostMessage, id: () => string): HostMessage[] {
  const text = JSON.stringify(message);
  if (text.length <= PART_THRESHOLD) return [message];
  const n = Math.ceil(text.length / PART_CHARS);
  const partId = id();
  return Array.from({ length: n }, (_, i) => ({
    v: PROTOCOL,
    t: "part",
    id: partId,
    i,
    n,
    data: text.slice(i * PART_CHARS, (i + 1) * PART_CHARS),
  }));
}
