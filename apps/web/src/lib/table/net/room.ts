/** Room id and secret: random, and only ever carried in the URL fragment, which browsers do not send to servers. */
import type { RoomKey } from "./transport";
import { decodeTurn, encodeTurn, type TurnServer } from "./turn";

const ID_BYTES = 16;
const SECRET_BYTES = 32;
/** Anything after the secret is extra: a damaged relay part must not stop the table from opening. */
const HASH = /^#r=([A-Za-z0-9_-]{22})&k=([A-Za-z0-9_-]{43})(?:&(.*))?$/;

function randomToken(bytes: number): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export const createRoom = (): RoomKey => ({
  roomId: randomToken(ID_BYTES),
  secret: randomToken(SECRET_BYTES),
});

/** The table host's public key (raw P-256, base64url): guests trust only the peer that proves it. */
const HOST_KEY = /^[A-Za-z0-9_-]{87}$/;

/**
 * With a relay the link carries its login, so guests need no setup. With the table host's public key, guests
 * can tell the real host from anyone else holding the link.
 */
export const inviteHash = (
  { roomId, secret }: RoomKey,
  turn: readonly TurnServer[] = [],
  hostKey?: string,
): string =>
  `#r=${roomId}&k=${secret}${turn.length ? `&t=${encodeTurn(turn)}` : ""}${hostKey ? `&h=${hostKey}` : ""}`;

/** The extra parts after the secret, by name (`t`, `h`); unknown or repeated names keep the first. */
function extras(hash: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (HASH.exec(hash)?.[3] ?? "").split("&")) {
    const at = part.indexOf("=");
    if (at > 0 && !out.has(part.slice(0, at))) out.set(part.slice(0, at), part.slice(at + 1));
  }
  return out;
}

export function parseInviteHash(hash: string): RoomKey | null {
  const [, roomId, secret] = HASH.exec(hash) ?? [];
  return roomId && secret ? { roomId, secret } : null;
}

export function parseInviteTurn(hash: string): TurnServer[] {
  const part = extras(hash).get("t");
  return part ? decodeTurn(part) : [];
}

/** The host key from the link, or null when missing or malformed. */
export function parseInviteHostKey(hash: string): string | null {
  const key = extras(hash).get("h");
  return key && HOST_KEY.test(key) ? key : null;
}
