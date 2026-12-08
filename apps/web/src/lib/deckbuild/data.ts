import type { ComboInput, EdhrecInput, RolesInput } from "@edh-lab/core";
import { fetchJson, sharedMemo } from "$lib/commanders/feeds";

/** The data-branch files the deck builder needs beyond cards.json.gz. All are optional. */
export interface BuildData {
  edhrec: EdhrecInput;
  roles: RolesInput;
  /** Commander Spellbook combos: the builder and the upgrader add cards that complete one, and count them for the bracket. */
  combos: readonly ComboInput[];
  /** False when the file could not be loaded; the builder then runs without it. */
  hasEdhrec: boolean;
  hasRoles: boolean;
  hasCombos: boolean;
}

const isEdhrec = (v: unknown): v is EdhrecInput =>
  typeof v === "object" &&
  v !== null &&
  typeof (v as { commanders?: unknown }).commanders === "object" &&
  (v as { commanders?: unknown }).commanders !== null;

const isRoles = (v: unknown): v is RolesInput => typeof v === "object" && v !== null && !Array.isArray(v);

const isCombos = (v: unknown): v is ComboInput[] => Array.isArray(v);

/**
 * Loads `edhrec.json.gz`, `roles.json` and `combos.json.gz` from `${base}/data/`. A missing or broken
 * file is reported, not thrown.
 */
export async function loadBuildData(
  fetchFn: typeof fetch,
  base: string,
  memo?: Map<string, Promise<unknown>>,
): Promise<BuildData> {
  const [e, r, k] = await Promise.allSettled([
    fetchJson<unknown>({ fetch: fetchFn, base, memo }, "edhrec.json.gz"),
    fetchJson<unknown>({ fetch: fetchFn, base, memo }, "roles.json"),
    fetchJson<unknown>({ fetch: fetchFn, base, memo }, "combos.json.gz"),
  ]);
  const edhrec = e.status === "fulfilled" && isEdhrec(e.value) ? e.value : null;
  const roles = r.status === "fulfilled" && isRoles(r.value) ? r.value : null;
  const combos = k.status === "fulfilled" && isCombos(k.value) ? k.value : null;
  return {
    edhrec: edhrec ?? { commanders: {} },
    roles: roles ?? {},
    combos: combos ?? [],
    hasEdhrec: edhrec !== null,
    hasRoles: roles !== null,
    hasCombos: combos !== null,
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
