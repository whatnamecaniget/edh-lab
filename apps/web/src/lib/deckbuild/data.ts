import type { ComboInput, EdhrecInput, RolesInput } from "@edh-lab/core";
import { fetchJson, sharedMemo } from "$lib/commanders/feeds";

/** The two data-branch files the deck builder needs beyond cards.json.gz. Both are optional. */
export interface BuildData {
  edhrec: EdhrecInput;
  roles: RolesInput;
  /** False when the file could not be loaded; the builder then runs without it. */
  hasEdhrec: boolean;
  hasRoles: boolean;
}

const isEdhrec = (v: unknown): v is EdhrecInput =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as { commanders?: unknown }).commanders === "object" &&
  (v as { commanders?: unknown }).commanders !== null;

const isRoles = (v: unknown): v is RolesInput => typeof v === "object" && v !== null && !Array.isArray(v);

/** Loads `edhrec.json.gz` and `roles.json` from `${base}/data/`. A missing or broken file is reported, not thrown. */
export async function loadBuildData(
  fetchFn: typeof fetch,
  base: string,
  memo?: Map<string, Promise<unknown>>,
): Promise<BuildData> {
  const [e, r] = await Promise.allSettled([
    fetchJson<unknown>({ fetch: fetchFn, base, memo }, "edhrec.json.gz"),
    fetchJson<unknown>({ fetch: fetchFn, base, memo }, "roles.json"),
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
  cached ??= loadBuildData(fetchFn, base, sharedMemo).then((d) => {
    if (!d.hasEdhrec && !d.hasRoles) cached = null;
    return d;
  });
  return cached;
}

/**
 * Commander Spellbook combos (`combos.json.gz`, about 2 MB): cards that complete one with the commander come
 * first, and the bracket counts them. Loaded apart, after the page is ready, so it never holds the page up;
 * a missing or broken file gives no combos.
 */
export async function loadCombos(
  fetchFn: typeof fetch,
  base: string,
  memo?: Map<string, Promise<unknown>>,
): Promise<ComboInput[] | null> {
  try {
    const v = await fetchJson<unknown>({ fetch: fetchFn, base, memo }, "combos.json.gz");
    return Array.isArray(v) ? (v as ComboInput[]) : null;
  } catch {
    return null;
  }
}

let combosCached: Promise<ComboInput[] | null> | null = null;

/** In-memory cache for the page session; a failure is not cached. */
export function getCombos(fetchFn: typeof fetch, base: string): Promise<ComboInput[] | null> {
  combosCached ??= loadCombos(fetchFn, base, sharedMemo).then((c) => {
    if (c === null) combosCached = null;
    return c;
  });
  return combosCached;
}
