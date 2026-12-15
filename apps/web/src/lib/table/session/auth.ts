/**
 * Proving the host. Anyone with the invite link can join the room and claim to be the host, so a guest
 * trusts only the peer that signs its fresh nonce with the host's key (ECDSA P-256, WebCrypto). The public
 * key travels in the invite link (net/room.ts `inviteHash`, `parseInviteHostKey`); the private key is a
 * non-extractable CryptoKey kept in the host's browser (IndexedDB, with the game). A guest sends its seat token
 * only to the proven host, so another guest cannot collect it.
 *
 * The signed text names the room and the peer the proof was made for (`to`): a peer that passes a guest's
 * nonce to the real host and returns the answer gets a proof made out to itself, which the guest refuses
 * (its transport must know its own peer id; without one the guest refuses every proof).
 */
import { fromBase64Url, randomToken, toBase64Url } from "./wire";

const ALGO = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;

export interface HostKey {
  /** Raw public key, base64url (87 characters): goes in the invite link. */
  publicKey: string;
  /** Cannot be exported: IndexedDB stores it as is, and no script can read the key out. */
  privateKey: CryptoKey;
}

const proofText = (roomId: string, nonce: string, to: string): BufferSource =>
  new TextEncoder().encode(`edh-lab table host 2|${roomId}|${nonce}|${to}`) as BufferSource;

export async function createHostKey(): Promise<HostKey> {
  // Public keys stay exportable whatever `extractable` says; the private key does not.
  const pair = await crypto.subtle.generateKey(ALGO, false, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { publicKey: toBase64Url(raw), privateKey: pair.privateKey };
}

export const newNonce = (): string => randomToken(16);

export type Signer = (nonce: string, to: string) => Promise<string>;

/** Signs proofs for one room. */
export function createSigner(key: HostKey, roomId: string): Signer {
  return async (nonce, to) => {
    const sig = await crypto.subtle.sign(SIGN, key.privateKey, proofText(roomId, nonce, to));
    return toBase64Url(new Uint8Array(sig));
  };
}

/** Whether `sig` is the host's signature for this room, nonce and peer. False on any malformed input. */
export async function verifyProof(
  publicKey: string,
  roomId: string,
  nonce: string,
  to: string,
  sig: string,
): Promise<boolean> {
  const raw = fromBase64Url(publicKey);
  const bytes = fromBase64Url(sig);
  if (raw?.length !== 65 || !bytes || !to) return false;
  try {
    const key = await crypto.subtle.importKey("raw", raw as BufferSource, ALGO, false, ["verify"]);
    return await crypto.subtle.verify(SIGN, key, bytes as BufferSource, proofText(roomId, nonce, to));
  } catch {
    return false;
  }
}
