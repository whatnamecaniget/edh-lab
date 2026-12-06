/**
 * Play-guide JSON schema (F13). The writer (Agent SDK, Actions only) produces a `Guide`; `checkGuide`
 * verifies it against the deck. Paragraphs may reference cards as `[[Card Name]]`.
 */

export const GUIDE_SCHEMA_VERSION = 1;

export interface GuideParagraph {
  heading?: string;
  /** Plain text; cards may be written `[[Card Name]]`. */
  text: string;
}

export interface GuideTurn {
  turn: number;
  text: string;
}

export interface GuideMatchup {
  /** Opponent commander or archetype. */
  opponent: string;
  text: string;
}

export interface Guide {
  schema: typeof GUIDE_SCHEMA_VERSION;
  /** Commander name(s), as in the deck. */
  commanders: string[];
  /** Colour identity of the deck in WUBRG order, "" for colourless. */
  colourIdentity: string;
  /** Cards in the deck including commanders. */
  cardCount: number;
  planSummary: GuideParagraph[];
  openingHands: GuideParagraph[];
  mulligan: GuideParagraph[];
  turnByTurn: GuideTurn[];
  combos: GuideParagraph[];
  matchups: GuideMatchup[];
  mistakes: GuideParagraph[];
}

export type GuideSectionKey =
  | "planSummary"
  | "openingHands"
  | "mulligan"
  | "turnByTurn"
  | "combos"
  | "matchups"
  | "mistakes";

export const GUIDE_SECTIONS: readonly GuideSectionKey[] = [
  "planSummary",
  "openingHands",
  "mulligan",
  "turnByTurn",
  "combos",
  "matchups",
  "mistakes",
];

export type ParseGuideResult = { ok: true; guide: Guide } | { ok: false; errors: string[] };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Structural validation of untrusted JSON (the model's output) into a `Guide`. */
export function parseGuide(input: unknown): ParseGuideResult {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ["guide must be a JSON object"] };
  if (input.schema !== GUIDE_SCHEMA_VERSION) errors.push(`schema must be ${GUIDE_SCHEMA_VERSION}`);
  const commanders = input.commanders;
  if (
    !Array.isArray(commanders) ||
    commanders.length === 0 ||
    !commanders.every((c) => typeof c === "string")
  )
    errors.push("commanders must be a non-empty array of strings");
  if (typeof input.colourIdentity !== "string" || !/^[WUBRG]*$/.test(input.colourIdentity))
    errors.push("colourIdentity must be a string of W, U, B, R, G letters (empty for colourless)");
  if (typeof input.cardCount !== "number" || !Number.isInteger(input.cardCount))
    errors.push("cardCount must be an integer");

  for (const key of GUIDE_SECTIONS) {
    const v = input[key];
    if (!Array.isArray(v)) {
      errors.push(`${key} must be an array`);
      continue;
    }
    v.forEach((p, i) => {
      if (!isRecord(p) || typeof p.text !== "string" || p.text.trim() === "") {
        errors.push(`${key}[${i}].text must be a non-empty string`);
        return;
      }
      if (p.heading !== undefined && typeof p.heading !== "string")
        errors.push(`${key}[${i}].heading must be a string`);
      if (key === "turnByTurn" && (typeof p.turn !== "number" || !Number.isInteger(p.turn) || p.turn < 1))
        errors.push(`${key}[${i}].turn must be a positive integer`);
      if (key === "matchups" && (typeof p.opponent !== "string" || p.opponent.trim() === ""))
        errors.push(`${key}[${i}].opponent must be a non-empty string`);
    });
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, guide: input as unknown as Guide };
}
