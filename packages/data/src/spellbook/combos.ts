import { createRequester, type HttpDeps, type Requester } from "../http.ts";

export const SPELLBOOK_VARIANTS_URL = "https://backend.commanderspellbook.com/variants/";
export const SPELLBOOK_GAP_MS = 250;
/** The server silently caps `limit` at 100. */
export const SPELLBOOK_PAGE_SIZE = 100;
/** Keep only the most popular combos (the list is ordered by -popularity); sized so combos.json.gz stays well under 3 MB. */
export const MAX_COMBOS = 10_000;

/** Where a piece must be and in what state; shared by `uses` and `requires`. */
interface SpellbookPlacement {
  zoneLocations?: string[];
  battlefieldCardState?: string;
  exileCardState?: string;
  graveyardCardState?: string;
  libraryCardState?: string;
  mustBeCommander?: boolean;
  /** Copies needed (1 if absent). */
  quantity?: number;
}

/**
 * Subset of the Spellbook backend `Variant` object that we read. Checked against the live API on 2026-12-15:
 * `uses[].quantity` and `requires[]` ({ quantity, template: { name, scryfallQuery }, zoneLocations, ... }).
 */
export interface SpellbookVariant {
  id: string;
  status?: string;
  uses?: (SpellbookPlacement & { card?: { name?: string; oracleId?: string | null } })[];
  /** Cards described by a template ("Persist Creature") rather than named: any card that fits. */
  requires?: (SpellbookPlacement & { template?: { name?: string; scryfallQuery?: string } })[];
  produces?: { feature?: { name?: string } }[];
  identity?: string;
  popularity?: number | null;
  bracketTag?: string | null;
  easyPrerequisites?: string;
  notablePrerequisites?: string;
  description?: string;
  legalities?: Record<string, boolean>;
}

export interface SpellbookPage {
  count?: number;
  next: string | null;
  results: SpellbookVariant[];
}

export interface ComboCard {
  name: string;
  oracleId?: string;
  /** Zone letters as Spellbook gives them (B battlefield, H hand, G graveyard, E exile, L library, C command zone). */
  zone?: string;
  /** Required card state text, e.g. "tapped", when present. */
  state?: string;
  commander?: true;
  /** Copies needed, only when more than one (a singleton deck rarely allows it, CR 903.5b). */
  qty?: number;
}

/** An extra piece described by a template ("Persist Creature"), not a named card. */
export interface ComboRequirement {
  /** Template name, e.g. "Creature with Morph or Megamorph" (<= 120 chars). */
  name: string;
  /** Copies needed, only when more than one. */
  qty?: number;
  zone?: string;
  state?: string;
  /** The template must be your commander. */
  commander?: true;
}

export interface Combo {
  id: string;
  cards: ComboCard[];
  /** Extra pieces beyond the named cards; absent when there are none. */
  requires?: ComboRequirement[];
  produces: string[];
  /** WUBRG-ordered colour identity, "" = colourless. */
  identity: string;
  popularity?: number;
  bracketTag?: string;
  /** Short prerequisites text (<= 300 chars). */
  prerequisites?: string;
  /** Short steps text (<= 600 chars). */
  steps?: string;
}

const MAX_PREREQ = 300;
const MAX_STEPS = 600;
const MAX_REQUIREMENT = 120;

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** WUBRG ordering; Spellbook sends e.g. "WUB" or "C"/"" for colourless. */
export function normaliseIdentity(raw: string | undefined): string {
  const set = new Set((raw ?? "").toUpperCase().split(""));
  return [...set].length === 0
    ? ""
    : "WUBRG"
        .split("")
        .filter((c) => set.has(c))
        .join("");
}

/** Zone, state, commander flag and a quantity above one, in the compact shape. */
function placement(p: SpellbookPlacement): Pick<ComboCard, "zone" | "state" | "commander" | "qty"> {
  const out: Pick<ComboCard, "zone" | "state" | "commander" | "qty"> = {};
  if (p.zoneLocations?.length) out.zone = p.zoneLocations.join("");
  const state =
    clean(p.battlefieldCardState) ||
    clean(p.graveyardCardState) ||
    clean(p.exileCardState) ||
    clean(p.libraryCardState);
  if (state) out.state = state;
  if (p.mustBeCommander) out.commander = true;
  if (typeof p.quantity === "number" && Number.isInteger(p.quantity) && p.quantity > 1) out.qty = p.quantity;
  return out;
}

/** Returns null for variants that are not legal in Commander or are malformed. */
export function parseVariant(v: SpellbookVariant): Combo | null {
  if (!v.id) return null;
  if (v.legalities?.commander !== true) return null;
  const cards: ComboCard[] = [];
  for (const u of v.uses ?? []) {
    const name = u.card?.name;
    if (!name) return null;
    const c: ComboCard = { name };
    if (u.card?.oracleId) c.oracleId = u.card.oracleId;
    cards.push(Object.assign(c, placement(u)));
  }
  if (cards.length === 0) return null;
  const requires: ComboRequirement[] = [];
  for (const r of v.requires ?? []) {
    const name = clean(r.template?.name);
    if (!name) return null;
    requires.push({ name: clip(name, MAX_REQUIREMENT), ...placement(r) });
  }
  const combo: Combo = {
    id: v.id,
    cards,
    ...(requires.length > 0 ? { requires } : {}),
    produces: (v.produces ?? []).map((p) => p.feature?.name).filter((n): n is string => !!n),
    identity: normaliseIdentity(v.identity),
  };
  if (typeof v.popularity === "number") combo.popularity = v.popularity;
  if (v.bracketTag) combo.bracketTag = v.bracketTag;
  const prereq = [clean(v.easyPrerequisites), clean(v.notablePrerequisites)].filter(Boolean).join(" ");
  if (prereq) combo.prerequisites = clip(prereq, MAX_PREREQ);
  const steps = clean(v.description);
  if (steps) combo.steps = clip(steps, MAX_STEPS);
  return combo;
}

export interface FetchCombosOptions {
  /** Stop after this many pages (for smoke runs). */
  maxPages?: number;
  pageSize?: number;
  /** Stop once this many combos are kept (default MAX_COMBOS). */
  maxCombos?: number;
  http?: Requester;
  deps?: Partial<HttpDeps>;
  onPage?: (page: number, total: number) => void;
}

/** Pages through the variants endpoint by following `next` until it is null. */
export async function fetchCombos(opts: FetchCombosOptions = {}): Promise<Combo[]> {
  const http = opts.http ?? createRequester(SPELLBOOK_GAP_MS, opts.deps, { retries: 6, baseMs: 2000 });
  const limit = opts.pageSize ?? SPELLBOOK_PAGE_SIZE;
  let url: string | null =
    `${SPELLBOOK_VARIANTS_URL}?limit=${limit}&offset=0&ordering=-popularity&q=legal%3Acommander`;
  const out: Combo[] = [];
  const seen = new Set<string>();
  const cap = opts.maxCombos ?? MAX_COMBOS;
  for (let page = 1; url; page++) {
    const res = await http.get(url);
    if (!res.ok) throw new Error(`Spellbook variants failed: HTTP ${res.status} (${url})`);
    const body = (await res.json()) as SpellbookPage;
    for (const v of body.results ?? []) {
      const c = parseVariant(v);
      if (c && !seen.has(c.id)) {
        seen.add(c.id);
        out.push(c);
        if (out.length >= cap) break;
      }
    }
    opts.onPage?.(page, out.length);
    if (out.length >= cap) break;
    if (opts.maxPages && page >= opts.maxPages) break;
    url = body.next;
  }
  return out;
}
