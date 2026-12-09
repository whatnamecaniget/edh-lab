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

/** With a relay the link carries its login, so guests need no setup. */
export const inviteHash = ({ roomId, secret }: RoomKey, turn: readonly TurnServer[] = []): string =>
  `#r=${roomId}&k=${secret}${turn.length ? `&t=${encodeTurn(turn)}` : ""}`;

export function parseInviteHash(hash: string): RoomKey | null {
  const [, roomId, secret] = HASH.exec(hash) ?? [];
  return roomId && secret ? { roomId, secret } : null;
}

export function parseInviteTurn(hash: string): TurnServer[] {
  const extra = HASH.exec(hash)?.[3];
  return extra?.startsWith("t=") ? decodeTurn(extra.slice(2)) : [];
}
