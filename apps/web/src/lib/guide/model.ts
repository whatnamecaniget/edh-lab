/**
 * Reads `guide/<deckKey>.json` from `data` (written by `packages/guide`, T-097). The file is a wrapper:
 * { schema: 1, deckKey, deckId, deckName, generatedAt, model, attempts, check: { ok, cards },
 *   sources: { goldfishGames, matchupDate }, guide }, where `guide` is the core `Guide`.
 */
import { type CompactCard, deckKey, type Guide, type GuideSectionKey, parseGuide } from "@edh-lab/core";
import type { SavedDeck } from "$lib/deckbuild/store";
import { savedToSource } from "$lib/forge/request";

export const GUIDE_FILE_SCHEMA = 1;

export interface GuideFile {
  schema: number;
  deckKey: string;
  deckId: string;
  deckName: string;
  generatedAt: string;
  model: string;
  attempts: number;
  check: { ok: boolean; cards: string[] };
  sources: { goldfishGames: number | null; matchupDate: string | null };
  guide: Guide;
}

export class GuideFileError extends Error {}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Validates untrusted JSON into a `GuideFile`; throws a plain-language `GuideFileError`. */
export function parseGuideFile(input: unknown): GuideFile {
  if (!isObj(input)) throw new GuideFileError("The guide file is not a JSON object.");
  const schema = input.schema;
  if (typeof schema !== "number" || !Number.isInteger(schema))
    throw new GuideFileError("The guide file has no schema number.");
  if (schema > GUIDE_FILE_SCHEMA)
    throw new GuideFileError("This guide was written by a newer version of EDH Lab. Reload the page.");
  const parsed = parseGuide(input.guide);
  if (!parsed.ok) throw new GuideFileError(`The guide is malformed: ${parsed.errors[0]}`);
  const check = isObj(input.check) ? input.check : {};
  const sources = isObj(input.sources) ? input.sources : {};
  const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
  return {
    schema,
    deckKey: str(input.deckKey),
    deckId: str(input.deckId),
    deckName: str(input.deckName),
    generatedAt: str(input.generatedAt),
    model: str(input.model),
    attempts: typeof input.attempts === "number" ? input.attempts : 1,
    check: {
      ok: check.ok === true,
      cards: Array.isArray(check.cards) ? check.cards.filter((c): c is string => typeof c === "string") : [],
    },
    sources: {
      goldfishGames: typeof sources.goldfishGames === "number" ? sources.goldfishGames : null,
      matchupDate: typeof sources.matchupDate === "string" ? sources.matchupDate : null,
    },
    guide: parsed.guide,
  };
}

/** The key the writer files this deck under: core `deckKey` of the deck as the request sends it. */
export function guideKeyFor(saved: SavedDeck, cards: ReadonlyMap<string, CompactCard>): string | null {
  const source = savedToSource(saved, cards);
  if (!source) return null;
  return deckKey({ commanders: source.commanders, cards: source.cards, unmatched: source.unmatched });
}

export type Segment = { kind: "text"; text: string } | { kind: "card"; name: string };

/** Splits text on `[[Card Name]]` references. Unclosed brackets stay as text. */
export function splitCardRefs(text: string): Segment[] {
  const out: Segment[] = [];
  const re = /\[\[([^\][]+?)\]\]/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    out.push({ kind: "card", name: (m[1] ?? "").trim() });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

export interface SectionInfo {
  key: GuideSectionKey;
  title: string;
}

export const SECTION_TITLES: readonly SectionInfo[] = [
  { key: "planSummary", title: "Plan" },
  { key: "openingHands", title: "Opening hands" },
  { key: "mulligan", title: "Mulligans" },
  { key: "turnByTurn", title: "Turn by turn" },
  { key: "combos", title: "Combos" },
  { key: "matchups", title: "Matchup notes" },
  { key: "mistakes", title: "Common mistakes" },
];
