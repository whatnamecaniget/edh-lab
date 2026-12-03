import { createRequester, type HttpDeps, type Requester } from "../http.ts";
import { MIN_REQUEST_GAP_MS } from "../scryfall/bulk.ts";
import { searchOracleIds } from "../scryfall/roles.ts";

export const NAMED_URL = "https://api.scryfall.com/cards/named";

/** Scryfall legality values (see `leg` in cards.json.gz). */
export type ScryfallLegality = "legal" | "not_legal" | "banned" | "restricted";

/**
 * Hand-maintained rule exceptions that Scryfall's `legalities` cannot express.
 * Schema is documented in packages/data/README.md ("Override schema").
 */
export interface ManualOverride {
  /** Exact English card name, as Scryfall's `cards/named?exact=` expects. */
  name: string;
  /** Scryfall oracle_id, filled in by the weekly run for reference when known. */
  oracleId?: string;
  /** Format the override applies to. Only commander today. */
  format: "commander";
  /** What the override applies to. */
  scope: "companion" | "commander" | "deck";
  /** Scryfall's legality for `format` when the override was written (the status the card has in the deck). */
  scryfallStatus: ScryfallLegality;
  /** ISO date the change took effect. */
  since: string;
  /** Short plain-language reason. */
  reason: string;
  /** Public source for the change. */
  source: string;
}

/**
 * Commander-format rule exceptions. A companion ban like Lutri's is a Wizards Commander-format announcement
 * (the Commander banned/companion list), not Comprehensive Rules text, so it carries no CR number.
 * The card is Lutri, the Spellchaser. Scryfall has no companion field: the stale check only sees Scryfall's
 * commander legality changing away from `scryfallStatus`. It cannot detect Wizards lifting a companion ban.
 */
export const MANUAL_OVERRIDES: readonly ManualOverride[] = [
  {
    name: "Lutri, the Spellchaser",
    oracleId: "158a6225-a246-4fd6-aa57-0df8067b4383",
    format: "commander",
    scope: "companion",
    scryfallStatus: "legal",
    since: "2026-02-09",
    reason: "Legal in the deck, banned as a companion in Commander.",
    // TODO(owner): replace with the official Wizards announcement URL for 2026-02-09 (not verified in the repo).
    source: "unverified",
  },
];

export type StaleKind = "obsolete" | "changed" | "unverified";

/** A override that no longer matches Scryfall's current legality. */
export interface StaleOverride {
  name: string;
  kind: StaleKind;
  /** Scryfall's value now (undefined when the card could not be looked up). */
  current?: ScryfallLegality;
  /** Scryfall's value the override was written against. */
  expected: ScryfallLegality;
  message: string;
}

export interface Overrides {
  schemaVersion: 1;
  /** Hand-maintained list, see MANUAL_OVERRIDES. */
  overrides: readonly ManualOverride[];
  /** oracle_ids of cards matching `is:gamechanger`. */
  gameChangers: string[];
  /** Overrides that the weekly stale check flagged. Empty when everything agrees. */
  staleOverrides: StaleOverride[];
}

/**
 * Compares one override with Scryfall's current legality for its format (undefined = card not found or
 * no value). Returns null when the override is still consistent.
 *
 * - `unverified`: Scryfall returned no legality for the card.
 * - `obsolete`: Scryfall now reports `banned`, so Scryfall models the restriction itself (or the card is
 *   banned outright); the override may be redundant and the validator's reading of `banned` needs review.
 * - `changed`: any other value that differs from the one the override was written against.
 */
export function checkOverride(
  override: ManualOverride,
  current: ScryfallLegality | undefined,
): StaleOverride | null {
  const { name, scryfallStatus: expected } = override;
  if (current === undefined) {
    return {
      name,
      kind: "unverified",
      expected,
      message: `could not read Scryfall ${override.format} legality; check the override by hand`,
    };
  }
  if (current === expected) return null;
  if (current === "banned") {
    return {
      name,
      kind: "obsolete",
      current,
      expected,
      message: `Scryfall now reports ${override.format} "banned" (override expects "${expected}"); the override may be obsolete`,
    };
  }
  return {
    name,
    kind: "changed",
    current,
    expected,
    message: `Scryfall ${override.format} legality is "${current}" (override expects "${expected}")`,
  };
}

/** Runs checkOverride over a list, given Scryfall's current legality by card name. */
export function findStaleOverrides(
  overrides: readonly ManualOverride[],
  legalityByName: ReadonlyMap<string, ScryfallLegality | undefined>,
): StaleOverride[] {
  const out: StaleOverride[] = [];
  for (const o of overrides) {
    const stale = checkOverride(o, legalityByName.get(o.name));
    if (stale) out.push(stale);
  }
  return out;
}

/** The loud build-log line for a stale override, e.g. `OVERRIDE STALE: Lutri, the Spellchaser ...`. */
export function staleLogLine(s: StaleOverride): string {
  return `OVERRIDE STALE: ${s.name} (${s.kind}): ${s.message}`;
}

/** Reads a card's commander legality from Scryfall `cards/named?exact=`; undefined when not found. */
export async function fetchNamedLegality(
  name: string,
  http: Requester,
): Promise<ScryfallLegality | undefined> {
  const res = await http.get(`${NAMED_URL}?exact=${encodeURIComponent(name)}`);
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`Scryfall named "${name}" failed: HTTP ${res.status}`);
  const body = (await res.json()) as { legalities?: Record<string, string> };
  const value = body.legalities?.commander;
  if (value === "legal" || value === "not_legal" || value === "banned" || value === "restricted")
    return value;
  return undefined;
}

export async function fetchOverrides(
  opts: { http?: Requester; deps?: Partial<HttpDeps>; log?: (msg: string) => void } = {},
): Promise<Overrides> {
  const http = opts.http ?? createRequester(MIN_REQUEST_GAP_MS, opts.deps);
  const legalityByName = new Map<string, ScryfallLegality | undefined>();
  for (const o of MANUAL_OVERRIDES) {
    // The stale check is advisory: a failed lookup becomes an `unverified` entry, never a build failure.
    try {
      legalityByName.set(o.name, await fetchNamedLegality(o.name, http));
    } catch (err) {
      opts.log?.(`OVERRIDE CHECK FAILED: ${o.name}: ${err instanceof Error ? err.message : String(err)}`);
      legalityByName.set(o.name, undefined);
    }
  }
  const staleOverrides = findStaleOverrides(MANUAL_OVERRIDES, legalityByName);
  for (const s of staleOverrides) opts.log?.(staleLogLine(s));
  return {
    schemaVersion: 1,
    overrides: MANUAL_OVERRIDES,
    gameChangers: await searchOracleIds("is:gamechanger", http),
    staleOverrides,
  };
}
