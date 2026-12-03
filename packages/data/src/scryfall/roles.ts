import { createRequester, type HttpDeps, type Requester } from "../http.ts";
import { MIN_REQUEST_GAP_MS } from "./bulk.ts";

export const SEARCH_URL = "https://api.scryfall.com/cards/search";

/** Default Scryfall Tagger tags (slugs verified by a real run on 2026-12-03, all non-empty; `protection`, `land-ramp`, `spot-removal` have no such tag; the protection role is `protects-creature`, 964 commander-legal cards, chosen over the narrower `gives-protection`, 118). Tags with no results are kept as empty arrays and reported. */
export const DEFAULT_ROLE_TAGS: readonly string[] = [
  "ramp",
  "mana-rock",
  "mana-dork",
  "card-advantage",
  "draw",
  "tutor",
  "removal",
  "boardwipe",
  "sweeper",
  "counterspell",
  "recursion",
  "graveyard-hate",
  "win-condition",
  "protects-creature",
];

interface SearchList {
  has_more?: boolean;
  next_page?: string;
  data: { oracle_id?: string; card_faces?: { oracle_id?: string }[] }[];
}

export const searchUrl = (q: string) => `${SEARCH_URL}?q=${encodeURIComponent(q)}&unique=cards&order=name`;

/** Runs a Scryfall search and follows `next_page`; returns sorted unique oracle ids. A 404 means no results. */
export async function searchOracleIds(query: string, http: Requester): Promise<string[]> {
  const ids = new Set<string>();
  let url: string | undefined = searchUrl(query);
  while (url) {
    const res = await http.get(url);
    if (res.status === 404) break;
    if (!res.ok) throw new Error(`Scryfall search "${query}" failed: HTTP ${res.status}`);
    const body = (await res.json()) as SearchList;
    for (const c of body.data) {
      const id = c.oracle_id ?? c.card_faces?.find((f) => f.oracle_id)?.oracle_id;
      if (id) ids.add(id);
    }
    url = body.has_more ? body.next_page : undefined;
  }
  return [...ids].sort();
}

export interface FetchRolesOptions {
  tags?: readonly string[];
  http?: Requester;
  deps?: Partial<HttpDeps>;
  onTag?: (tag: string, count: number) => void;
}

/** `{ [tag]: oracle_id[] }` for `otag:<tag> f:commander`. */
export async function fetchRoles(opts: FetchRolesOptions = {}): Promise<Record<string, string[]>> {
  const http = opts.http ?? createRequester(MIN_REQUEST_GAP_MS, opts.deps);
  const out: Record<string, string[]> = {};
  for (const tag of opts.tags ?? DEFAULT_ROLE_TAGS) {
    out[tag] = await searchOracleIds(`otag:${tag} f:commander`, http);
    opts.onTag?.(tag, out[tag]?.length ?? 0);
  }
  return out;
}

/** Parses a comma-separated tag list (CLI `--tags`). */
export function parseTagList(s: string): string[] {
  return s
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
}
