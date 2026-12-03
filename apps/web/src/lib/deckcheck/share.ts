/** Deck list <-> URL hash. The payload is deflate-compressed JSON in base64url, under `#d=`. */
export interface SharePayload {
  /** The pasted list. */
  t: string;
  /** Picked commander oids, when the list names none. */
  c?: string[];
}

const PREFIX = "d=";

const toBase64Url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};

const fromBase64Url = (s: string): Uint8Array => {
  const bin = atob(s.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
};

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeShare(payload: SharePayload): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  return PREFIX + toBase64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

/** Returns undefined for a missing or damaged hash. */
export async function decodeShare(hash: string): Promise<SharePayload | undefined> {
  const h = hash.replace(/^#/, "");
  if (!h.startsWith(PREFIX)) return undefined;
  try {
    const bytes = await pipe(fromBase64Url(h.slice(PREFIX.length)), new DecompressionStream("deflate-raw"));
    const v = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SharePayload>;
    if (typeof v.t !== "string") return undefined;
    return Array.isArray(v.c) ? { t: v.t, c: v.c.filter((x) => typeof x === "string") } : { t: v.t };
  } catch {
    return undefined;
  }
}
