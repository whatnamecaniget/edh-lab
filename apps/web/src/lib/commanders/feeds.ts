import type { ComboInput, EdhrecInput, RolesInput } from "@edh-lab/core";

/** The weekly feeds the ranker needs, as shipped next to the card data. */
export interface Feeds {
  edhrec: EdhrecInput;
  combos: ComboInput[];
  roles: RolesInput;
}

/**
 * `missing`: the EDHREC file is not published (yet). `failed`: it is there but could not be fetched or read.
 */
export class FeedError extends Error {
  override name = "FeedError";
  readonly kind: "missing" | "failed";
  constructor(kind: "missing" | "failed", message: string) {
    super(message);
    this.kind = kind;
  }
}

export interface FeedOptions {
  fetch: typeof fetch;
  /** SvelteKit `base`, e.g. "/edh-lab" or "". */
  base: string;
  /** Share downloads between callers (the commanders page and the deck builder read the same files). */
  memo?: Map<string, Promise<unknown>>;
}

/** One download per file per page session, shared by every loader that passes it. */
export const sharedMemo: Map<string, Promise<unknown>> = new Map();

async function gunzip(bytes: ArrayBuffer): Promise<string> {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  // Some hosts decompress on the way out; plain JSON passes straight through.
  if (head[0] !== 0x1f || head[1] !== 0x8b) return new TextDecoder().decode(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

/** Fetch `file` from the data folder and parse it. Returns `undefined` on 404 or an HTML fallback page. */
export function fetchJson<T>(opts: FeedOptions, file: string): Promise<T | undefined> {
  const memo = opts.memo;
  if (!memo) return fetchJsonOnce<T>(opts, file);
  const key = `${opts.base}/${file}`;
  let p = memo.get(key) as Promise<T | undefined> | undefined;
  if (!p) {
    p = fetchJsonOnce<T>(opts, file);
    memo.set(key, p);
    p.catch(() => memo.delete(key));
  }
  return p;
}

async function fetchJsonOnce<T>(opts: FeedOptions, file: string): Promise<T | undefined> {
  const res = await opts.fetch(`${opts.base}/data/${file}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new FeedError("failed", `${file}: HTTP ${res.status}`);
  if ((res.headers.get("content-type") ?? "").includes("text/html")) return undefined;
  try {
    return JSON.parse(await gunzip(await res.arrayBuffer())) as T;
  } catch {
    throw new FeedError("failed", `${file} is damaged`);
  }
}

let cached: Promise<Feeds> | undefined;

async function run(input: FeedOptions): Promise<Feeds> {
  const opts: FeedOptions = { ...input, memo: input.memo ?? sharedMemo };
  let edhrec: EdhrecInput | undefined;
  try {
    edhrec = await fetchJson<EdhrecInput>(opts, "edhrec.json.gz");
  } catch (e) {
    if (e instanceof FeedError) throw e;
    throw new FeedError("failed", "Could not download the EDHREC data. Check your connection and try again.");
  }
  if (!edhrec || typeof edhrec !== "object" || typeof edhrec.commanders !== "object") {
    throw new FeedError("missing", "The EDHREC data has not been published yet.");
  }
  // Combos and roles only sharpen the ranking, so a missing or broken file is not fatal.
  const combos = await fetchJson<ComboInput[]>(opts, "combos.json.gz").catch(() => undefined);
  const roles = await fetchJson<RolesInput>(opts, "roles.json").catch(() => undefined);
  return {
    edhrec,
    combos: Array.isArray(combos) ? combos : [],
    roles: roles && typeof roles === "object" && !Array.isArray(roles) ? roles : {},
  };
}

/** Load once per page session; a failure is not cached, so "Try again" re-fetches. */
export function loadFeeds(opts: FeedOptions): Promise<Feeds> {
  cached ??= run(opts).catch((e: unknown) => {
    cached = undefined;
    throw e;
  });
  return cached;
}

/** Test hook. */
export function resetFeedCache(): void {
  cached = undefined;
  sharedMemo.clear();
}
