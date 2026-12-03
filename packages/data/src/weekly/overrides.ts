import { createRequester, type HttpDeps, type Requester } from "../http.ts";
import { MIN_REQUEST_GAP_MS } from "../scryfall/bulk.ts";
import { searchOracleIds } from "../scryfall/roles.ts";

/** Hand-maintained rule exceptions that Scryfall's `legalities` cannot express. */
export interface ManualOverride {
  name: string;
  /** What the override applies to. */
  scope: "companion" | "commander" | "deck";
  /** ISO date the change took effect. */
  since: string;
  note: string;
}

export const MANUAL_OVERRIDES: readonly ManualOverride[] = [
  {
    name: "Lutri, the Spellchaser",
    scope: "companion",
    since: "2026-02-09",
    note: "Legal in the deck, banned as a companion.",
  },
];

export interface Overrides {
  schemaVersion: 1;
  /** Hand-maintained list, see MANUAL_OVERRIDES. */
  overrides: readonly ManualOverride[];
  /** oracle_ids of cards matching `is:gamechanger`. */
  gameChangers: string[];
}

export async function fetchOverrides(
  opts: { http?: Requester; deps?: Partial<HttpDeps> } = {},
): Promise<Overrides> {
  const http = opts.http ?? createRequester(MIN_REQUEST_GAP_MS, opts.deps);
  return {
    schemaVersion: 1,
    overrides: MANUAL_OVERRIDES,
    gameChangers: await searchOracleIds("is:gamechanger", http),
  };
}
