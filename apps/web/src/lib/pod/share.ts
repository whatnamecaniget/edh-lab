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
  if (!h.startsWith(PREFIX)) return undefined;
  try {
    const bytes = await pipe(fromBase64Url(h.slice(PREFIX.length)), new DecompressionStream("deflate-raw"));
    const v = JSON.parse(new TextDecoder().decode(bytes)) as Partial<PodShare>;
    if (v.v !== 1 || !Array.isArray(v.d)) return undefined;
    const decks = v.d.filter(isDeck).map((d) => ({
      n: d.n.slice(0, 80),
      t: d.t,
      ...(d.c ? { c: d.c.filter((x): x is string => typeof x === "string").slice(0, 2) } : {}),
    }));
    return decks.length > 0 ? decks : undefined;
  } catch {
    return undefined;
  }
}
