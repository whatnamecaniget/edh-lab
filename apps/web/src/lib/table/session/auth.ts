/**
 * Proving the host. Anyone with the invite link can join the room and claim to be the host, so a guest
 * trusts only the peer that signs its fresh nonce with the host's key (ECDSA P-256, WebCrypto). The public
 * key travels in the invite link; the private key stays in the host's browser (IndexedDB, with the game).
 * A guest sends its seat token only to the proven host, so another guest cannot collect it.
 *
 * The proof names the peer it was made for (`to`): a peer that forwards a guest's nonce to the real host and
 * passes the answer on gets a proof for itself, which the guest refuses when its transport knows its own id.
 */
import { fromBase64Url, type JsonValue, randomToken, toBase64Url } from "./wire";

const ALGO = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;

export interface HostKey {
  /** Raw public key, base64url (87 characters): goes in the invite link. */
  publicKey: string;
  /** Private key as JWK: saved with the game, never sent. */
  privateJwk: JsonValue;
}

const proofText = (nonce: string, to: string): Uint8Array =>
  new TextEncoder().encode(`edh-lab table host 2|${nonce}|${to}`);

export async function createHostKey(): Promise<HostKey> {
  const pair = await crypto.subtle.generateKey(ALGO, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { publicKey: toBase64Url(raw), privateJwk: jwk as unknown as JsonValue };
}

export const newNonce = (): string => randomToken(16);

/** Signs once the private key is imported; keeps the imported key. */
export function createSigner(key: HostKey): (nonce: string, to: string) => Promise<string> {
  let imported: Promise<CryptoKey> | null = null;
  return async (nonce, to) => {
    imported ??= crypto.subtle.importKey("jwk", key.privateJwk as JsonWebKey, ALGO, false, ["sign"]);
    const sig = await crypto.subtle.sign(SIGN, await imported, proofText(nonce, to) as BufferSource);
    return toBase64Url(new Uint8Array(sig));
  };
}

/** Whether `sig` is the host's signature of `nonce` for `to`. False on any malformed input. */
export async function verifyProof(
  publicKey: string,
  nonce: string,
  to: string,
  sig: string,
): Promise<boolean> {
  const raw = fromBase64Url(publicKey);
  const bytes = fromBase64Url(sig);
  if (raw?.length !== 65 || !bytes) return false;
  try {
    const key = await crypto.subtle.importKey("raw", raw as BufferSource, ALGO, false, ["verify"]);
    return await crypto.subtle.verify(SIGN, key, bytes as BufferSource, proofText(nonce, to) as BufferSource);
  } catch {
    return false;
  }
}

/** The host key part of an invite fragment (`h=`), or null. Room id and secret are parsed by net/room.ts. */
export function parseInviteHostKey(hash: string): string | null {
  const m = /[#&]h=([A-Za-z0-9_-]{87})(?:&|$)/.exec(hash);
  return m?.[1] ?? null;
}

/** `hash` with the host key added (to be shown only by the host). */
export const withInviteHostKey = (hash: string, publicKey: string): string => `${hash}&h=${publicKey}`;
