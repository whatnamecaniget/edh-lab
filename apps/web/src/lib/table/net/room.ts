/** Room id and secret: random, and only ever carried in the URL fragment, which browsers do not send to servers. */
import type { RoomKey } from "./transport";

const ID_BYTES = 16;
const SECRET_BYTES = 32;
const HASH = /^#r=([A-Za-z0-9_-]{22})&k=([A-Za-z0-9_-]{43})$/;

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

export const inviteHash = ({ roomId, secret }: RoomKey): string => `#r=${roomId}&k=${secret}`;

export function parseInviteHash(hash: string): RoomKey | null {
  const [, roomId, secret] = HASH.exec(hash) ?? [];
  return roomId && secret ? { roomId, secret } : null;
}
