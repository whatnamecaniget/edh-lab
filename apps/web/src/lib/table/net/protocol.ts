/**
 * Wire messages of the spike. Everything from a peer is untrusted: each parser takes `unknown`, checks type and size,
 * and rebuilds the message from known fields only.
 */
import { MAX_PLAYERS } from "./transport";

export const MAX_CHAT_CHARS = 200;
export const MAX_CHAT_LINES = 20;
export const COUNTER_LIMIT = 1_000_000;

export interface ChatLine {
  seat: number;
  text: string;
}

export type GuestMessage = { v: 1; t: "count"; by: 1 | -1 } | { v: 1; t: "chat"; text: string };

export type HostMessage =
  | { v: 1; t: "state"; counter: number; players: number; you: number; chat: ChatLine[] }
  | { v: 1; t: "full" };

/** Control characters and bidirectional overrides become spaces; runs of space collapse. */
export const cleanText = (text: string): string => text.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, " ").trim();

/** A chat line fit to store and show, or null when empty, too long or not a string. */
export function chatText(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > MAX_CHAT_CHARS) return null;
  return cleanText(raw) || null;
}

const record = (raw: unknown): Record<string, unknown> | null =>
  typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;

const intIn = (raw: unknown, min: number, max: number): number | null =>
  typeof raw === "number" && Number.isInteger(raw) && raw >= min && raw <= max ? raw : null;

export function parseGuestMessage(raw: unknown): GuestMessage | null {
  const m = record(raw);
  if (m?.v !== 1) return null;
  if (m.t === "count") return m.by === 1 || m.by === -1 ? { v: 1, t: "count", by: m.by } : null;
  if (m.t !== "chat") return null;
  const text = chatText(m.text);
  return text === null ? null : { v: 1, t: "chat", text };
}

function parseChat(raw: unknown): ChatLine[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_CHAT_LINES) return null;
  const lines: ChatLine[] = [];
  for (const item of raw) {
    const seat = intIn(record(item)?.seat, 0, MAX_PLAYERS - 1);
    const text = chatText(record(item)?.text);
    if (seat === null || text === null) return null;
    lines.push({ seat, text });
  }
  return lines;
}

export function parseHostMessage(raw: unknown): HostMessage | null {
  const m = record(raw);
  if (m?.v !== 1) return null;
  if (m.t === "full") return { v: 1, t: "full" };
  if (m.t !== "state") return null;
  const counter = intIn(m.counter, -COUNTER_LIMIT, COUNTER_LIMIT);
  const players = intIn(m.players, 1, MAX_PLAYERS);
  const you = intIn(m.you, 1, MAX_PLAYERS - 1);
  const chat = parseChat(m.chat);
  if (counter === null || players === null || you === null || chat === null) return null;
  return { v: 1, t: "state", counter, players, you, chat };
}
