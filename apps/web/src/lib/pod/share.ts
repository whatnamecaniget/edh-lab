/** Pod <-> URL hash. Deflate-compressed JSON in base64url under `#p=`. No network, no server. */
export interface SharedDeck {
  /** Deck name. */
  n: string;
  /** Pasted list. */
  t: string;
  /** Picked commander oids. */
  c?: string[];
}

export interface PodShare {
  v: 1;
  d: SharedDeck[];
}

const PREFIX = "p=";
/** Limits for the untrusted hash: encoded length, inflated bytes, decks, and per-deck list size. */
export const MAX_HASH_CHARS = 64 * 1024;
export const MAX_INFLATED_BYTES = 1024 * 1024;
export const MAX_DECKS = 12;
export const MAX_LIST_CHARS = 20_000;
export const MAX_LIST_LINES = 400;

const toBase64Url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};

const fromBase64Url = (s: string): Uint8Array => {
  const bin = atob(s.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
};

async function pipe(
  data: Uint8Array,
  stream: CompressionStream | DecompressionStream,
  maxBytes = Number.POSITIVE_INFINITY,
): Promise<Uint8Array> {
  const reader = new Blob([data as BlobPart]).stream().pipeThrough(stream).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error("payload too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

export async function encodePod(decks: readonly SharedDeck[]): Promise<string> {
  const payload: PodShare = { v: 1, d: [...decks] };
  const json = new TextEncoder().encode(JSON.stringify(payload));
  return PREFIX + toBase64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

const isDeck = (x: unknown): x is SharedDeck => {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  return typeof o.n === "string" && typeof o.t === "string" && (o.c === undefined || Array.isArray(o.c));
};

/** Returns undefined for a missing or damaged hash. */
export async function decodePod(hash: string): Promise<SharedDeck[] | undefined> {
  const h = hash.replace(/^#/, "");
  if (!h.startsWith(PREFIX) || h.length > MAX_HASH_CHARS) return undefined;
  try {
    const bytes = await pipe(
      fromBase64Url(h.slice(PREFIX.length)),
      new DecompressionStream("deflate-raw"),
      MAX_INFLATED_BYTES,
    );
    const v = JSON.parse(new TextDecoder().decode(bytes)) as Partial<PodShare>;
    if (v.v !== 1 || !Array.isArray(v.d)) return undefined;
    const decks = v.d
      .slice(0, MAX_DECKS)
      .filter(isDeck)
      .filter((d) => d.t.length <= MAX_LIST_CHARS && d.t.split("\n").length <= MAX_LIST_LINES)
      .map((d) => ({
        n: d.n.slice(0, 80),
        t: d.t,
        ...(d.c ? { c: d.c.filter((x): x is string => typeof x === "string").slice(0, 2) } : {}),
      }));
    return decks.length > 0 ? decks : undefined;
  } catch {
    return undefined;
  }
}
