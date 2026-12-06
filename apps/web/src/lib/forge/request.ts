/**
 * Builds the `request` input of the nightly Forge workflow (`forge-nightly.yml`).
 *
 * The request is a `Gauntlet` plus options, as JSON. It lives only in the workflow input (the owner pastes it
 * into "Run workflow"); deck lists are never committed to `main`. GitHub limits a workflow input to 65,535
 * characters; we stay at 60,000 to leave headroom.
 *
 * Request format (agreed with T-074):
 *   { schema: 1, games: number, opponents: "archetypes" | "pod" | "both", gauntlet: Gauntlet }
 *
 * An optimiser request (T-094, F12) adds `purpose: "optimise"` and a `key` on every gauntlet deck: core's
 * `deckKey` of that deck exactly as sent (baseline first, then the variants). See `buildOptimiseRequest`.
 */
import {
  buildGauntlet,
  type CompactCard,
  type DeckEntry,
  deckKey,
  estimateBracket,
  type Gauntlet,
  type GauntletDeck,
  type GauntletSource,
  validateCommanderDeck,
} from "@edh-lab/core";
import type { SavedDeck } from "$lib/deckbuild/store";

export const REQUEST_SCHEMA = 1;
export const REQUEST_MAX_CHARS = 60_000;
export const MAX_GAMES = 10_000;

export type Opponents = "archetypes" | "pod" | "both";

export interface RequestOptions {
  games: number;
  opponents: Opponents;
}

export interface ForgeRequest {
  schema: number;
  games: number;
  opponents: Opponents;
  /** "optimise": decks[0] is the baseline, the rest are variants (T-094). Absent for a plain request. */
  purpose?: "optimise";
  gauntlet: Gauntlet;
}

export interface BuildContext {
  /** Card data by oracle id, to turn saved picks into cards. */
  cards: ReadonlyMap<string, CompactCard>;
  /** Pod decks (T-047) already in gauntlet-source form (see `toGauntletSources`); included as they are. */
  pod?: readonly GauntletSource[];
  now?: Date;
}

export interface BuiltRequest {
  json: string;
  /** UTF-8 size of `json`. */
  byteLength: number;
  /** True when `json` is over the workflow-input limit, or no deck could be included. */
  tooLong: boolean;
  /** Plain explanation when something is wrong, else null. */
  message: string | null;
  /** Ids of the decks in the request. */
  included: string[];
  /** Names of saved decks left out (commander missing from the card data). */
  skipped: string[];
}

/** A saved deck as a gauntlet source; null when its commander is not in the card data. */
export function savedToSource(
  saved: SavedDeck,
  cards: ReadonlyMap<string, CompactCard>,
): GauntletSource | null {
  const lead = cards.get(saved.commander);
  if (!lead) return null;
  const partner = saved.partner ? cards.get(saved.partner) : undefined;
  const commanders = partner ? [lead, partner] : [lead];
  const entries: DeckEntry[] = [];
  const unmatched: { name: string; qty: number }[] = [];
  for (const p of saved.picks) {
    const card = cards.get(p.oid);
    if (card) entries.push({ card, qty: p.qty });
    else unmatched.push({ name: `Card ${p.oid}`, qty: p.qty });
  }
  if (saved.partner && !partner) unmatched.push({ name: `Partner (card ${saved.partner})`, qty: 1 });
  const validation = validateCommanderDeck({ commanders, cards: entries });
  const estimate = estimateBracket({
    entries: [...commanders.map((card) => ({ card, qty: 1 })), ...entries],
  });
  return {
    id: saved.id,
    name: saved.name,
    commanders,
    cards: entries,
    unmatched,
    legal: validation.ok && unmatched.length === 0,
    bracket: estimate.bracket,
    power: estimate.power,
  };
}

const utf8Length = (s: string): number => new TextEncoder().encode(s).length;

export function buildRequest(decks: readonly SavedDeck[], opts: RequestOptions & BuildContext): BuiltRequest {
  const sources: GauntletSource[] = [];
  const skipped: string[] = [];
  for (const d of decks) {
    const source = savedToSource(d, opts.cards);
    if (source) sources.push(source);
    else skipped.push(d.name);
  }
  const seen = new Set(sources.map((s) => s.id));
  for (const p of opts.pod ?? []) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    sources.push(p);
  }

  const games = Math.min(MAX_GAMES, Math.max(1, Math.floor(opts.games)));
  const request: ForgeRequest = {
    schema: REQUEST_SCHEMA,
    games,
    opponents: opts.opponents,
    gauntlet: buildGauntlet(sources, opts.now),
  };
  const json = JSON.stringify(request);
  const empty = sources.length === 0;
  const over = json.length > REQUEST_MAX_CHARS;
  const message = empty
    ? "No deck to send. Pick at least one deck with a commander."
    : over
      ? `The request is ${json.length.toLocaleString("en")} characters; the limit is ${REQUEST_MAX_CHARS.toLocaleString("en")}. Select fewer decks.`
      : null;
  return {
    json,
    byteLength: utf8Length(json),
    tooLong: empty || over,
    message,
    included: sources.map((s) => s.id),
    skipped,
  };
}

/** A deck as the optimiser sends it: commanders and cards, no saved-deck wrapper. */
export interface OptimiseDeck {
  id: string;
  name: string;
  commanders: readonly CompactCard[];
  cards: readonly DeckEntry[];
}

export interface OptimiseRequestInput {
  /** Baseline first, then the variants. */
  decks: readonly OptimiseDeck[];
  games: number;
  now?: Date;
}

export interface BuiltOptimiseRequest extends BuiltRequest {
  /** Id and `deckKey` of every deck as sent, baseline first. The same keys the results carry. */
  keys: { id: string; key: string }[];
}

function optimiseSource(d: OptimiseDeck): GauntletSource {
  const validation = validateCommanderDeck({ commanders: [...d.commanders], cards: [...d.cards] });
  const estimate = estimateBracket({
    entries: [...d.commanders.map((card) => ({ card, qty: 1 })), ...d.cards],
  });
  return {
    id: d.id,
    name: d.name,
    commanders: d.commanders,
    cards: d.cards,
    unmatched: [],
    legal: validation.ok,
    bracket: estimate.bracket,
    power: estimate.power,
  };
}

/**
 * The request for an optimiser experiment: `purpose: "optimise"`, opponents "archetypes", the baseline first,
 * each deck carrying `key` = `deckKey` of the exact gauntlet deck in the request (never of the picks it was
 * built from), so the runner's check and the results use the same name for every list.
 */
export function buildOptimiseRequest(input: OptimiseRequestInput): BuiltOptimiseRequest {
  const gauntlet = buildGauntlet(input.decks.map(optimiseSource), input.now);
  const keyed: (GauntletDeck & { key: string })[] = gauntlet.decks.map((d) => ({ ...d, key: deckKey(d) }));
  const games = Math.min(MAX_GAMES, Math.max(1, Math.floor(input.games)));
  const request = {
    schema: REQUEST_SCHEMA,
    games,
    opponents: "archetypes" as const,
    purpose: "optimise" as const,
    gauntlet: { ...gauntlet, decks: keyed },
  };
  const json = JSON.stringify(request);
  const empty = keyed.length < 2;
  const over = json.length > REQUEST_MAX_CHARS;
  const message = empty
    ? "An experiment needs the baseline and at least one variant."
    : over
      ? `The request is ${json.length.toLocaleString("en")} characters; the limit is ${REQUEST_MAX_CHARS.toLocaleString("en")}. Test fewer variants.`
      : null;
  return {
    json,
    byteLength: utf8Length(json),
    tooLong: empty || over,
    message,
    included: keyed.map((d) => d.id),
    skipped: [],
    keys: keyed.map((d) => ({ id: d.id, key: d.key })),
  };
}

/** The "Run workflow" page of the nightly Forge workflow, e.g. `repo` = "owner/edh-lab". */
export function actionsDispatchUrl(repo: string, workflow = "forge-nightly.yml"): string {
  return `https://github.com/${repo}/actions/workflows/${workflow}`;
}
