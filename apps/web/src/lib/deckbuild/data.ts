import type { EdhrecInput, RolesInput } from "@edh-lab/core";

/** The two data-branch files the deck builder needs beyond cards.json.gz. Both are optional. */
export interface BuildData {
  edhrec: EdhrecInput;
  roles: RolesInput;
  /** False when the file could not be loaded; the builder then runs without it. */
  hasEdhrec: boolean;
  hasRoles: boolean;
}

const isGzip = (b: Uint8Array): boolean => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b;

async function gunzip(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

async function fetchJson(fetchFn: typeof fetch, url: string, gz: boolean): Promise<unknown> {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // A server may already have undone the gzip; trust the bytes, not the file name.
  const text = gz && isGzip(bytes) ? await gunzip(bytes) : new TextDecoder().decode(bytes);
  return JSON.parse(text);
}

const isEdhrec = (v: unknown): v is EdhrecInput =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as { commanders?: unknown }).commanders === "object" &&
  (v as { commanders?: unknown }).commanders !== null;

const isRoles = (v: unknown): v is RolesInput => typeof v === "object" && v !== null && !Array.isArray(v);

/** Loads `edhrec.json.gz` and `roles.json` from `${base}/data/`. A missing or broken file is reported, not thrown. */
export async function loadBuildData(fetchFn: typeof fetch, base: string): Promise<BuildData> {
  const [e, r] = await Promise.allSettled([
    fetchJson(fetchFn, `${base}/data/edhrec.json.gz`, true),
    fetchJson(fetchFn, `${base}/data/roles.json`, false),
  ]);
  const edhrec = e.status === "fulfilled" && isEdhrec(e.value) ? e.value : null;
  const roles = r.status === "fulfilled" && isRoles(r.value) ? r.value : null;
  return {
    edhrec: edhrec ?? { commanders: {} },
    roles: roles ?? {},
    hasEdhrec: edhrec !== null,
    hasRoles: roles !== null,
  };
}

let cached: Promise<BuildData> | null = null;

/** In-memory cache for the page session; a total failure is not cached, so a retry can succeed. */
export function getBuildData(fetchFn: typeof fetch, base: string): Promise<BuildData> {
  cached ??= loadBuildData(fetchFn, base).then((d) => {
    if (!d.hasEdhrec && !d.hasRoles) cached = null;
    return d;
  });
  return cached;
}
