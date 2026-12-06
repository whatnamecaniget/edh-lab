/**
 * Guide checker: every card the text names must exist and be in the deck (matchup notes may name other
 * real cards), bracket names must be spelt right, and number claims must match the deck.
 */
import { cardFaces } from "../card-helpers.ts";
import { combinedColourIdentity } from "../commander.ts";
import type { CommanderDeckInput } from "../deck.ts";
import { GUIDE_SECTIONS, type Guide, type GuideSectionKey } from "./schema.ts";

export type GuideIssueCode =
  | "unknown-card"
  | "not-in-deck"
  | "card-count"
  | "colour-count"
  | "colour-identity"
  | "commander";

export interface GuideIssue {
  code: GuideIssueCode;
  section: GuideSectionKey | "header";
  /** Where, e.g. `turnByTurn[2].text`. */
  path: string;
  /** The offending text as written. */
  text: string;
  message: string;
  /** Nearest valid card name, for `unknown-card`. */
  suggestion?: string;
}

export interface GuideCheck {
  ok: boolean;
  issues: GuideIssue[];
  /** Canonical names of every card the guide references, sorted. */
  cards: string[];
}

/** Accents and curly quotes folded, whitespace collapsed; case kept. */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019\u02bc`]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lower-case, accents and curly quotes folded, whitespace collapsed. */
export function normaliseCardName(name: string): string {
  return fold(name).toLowerCase();
}

interface NameIndex {
  /** normalised name (full or any face) -> canonical full name */
  byNorm: Map<string, string>;
  /** case-kept folded multi-word names -> canonical full name, for plain-text scanning */
  byCased: Map<string, string>;
  maxWords: number;
  list: [string, string][];
}

const BASICS = new Set(["plains", "island", "swamp", "mountain", "forest", "wastes"]);

function buildIndex(names: Iterable<string>): NameIndex {
  const byNorm = new Map<string, string>();
  const byCased = new Map<string, string>();
  const list: [string, string][] = [];
  let maxWords = 2;
  for (const full of names) {
    const forms = full.includes(" // ") ? [full, ...full.split(" // ")] : [full];
    for (const n of forms) {
      const norm = normaliseCardName(n);
      if (norm === "" || byNorm.has(norm)) continue;
      byNorm.set(norm, full);
      list.push([norm, full]);
      const folded = fold(n);
      const words = folded.split(" ").length;
      if (words > 1 && !BASICS.has(norm)) {
        byCased.set(folded, full);
        maxWords = Math.max(maxWords, words);
      }
    }
  }
  return { byNorm, byCased, maxWords, list };
}

/** Levenshtein distance, giving up (returns cap + 1) once it must exceed cap. */
function distance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length] ?? cap + 1;
}

/** Nearest known name to a misspelt one, or undefined when nothing is close. */
function nearest(index: NameIndex, raw: string): string | undefined {
  const norm = normaliseCardName(raw);
  const cap = Math.max(2, Math.floor(norm.length * 0.35));
  let best: string | undefined;
  let bestD = cap + 1;
  for (const [n, canonical] of index.list) {
    const d = distance(norm, n, bestD - 1);
    if (d < bestD) {
      bestD = d;
      best = canonical;
    }
  }
  return best;
}

interface Para {
  section: GuideSectionKey;
  path: string;
  text: string;
}

function paragraphs(guide: Guide): Para[] {
  const out: Para[] = [];
  for (const section of GUIDE_SECTIONS) {
    const items = guide[section] as { heading?: string; text: string; opponent?: string }[];
    items.forEach((p, i) => {
      out.push({ section, path: `${section}[${i}].text`, text: p.text });
      if (p.heading) out.push({ section, path: `${section}[${i}].heading`, text: p.heading });
      if (p.opponent) out.push({ section, path: `${section}[${i}].opponent`, text: p.opponent });
    });
  }
  return out;
}

const BRACKET = /\[\[([^\]]*)\]\]/g;

/** Plain-text mentions of known multi-word card names (capitalised as written), longest match first. */
function plainMentions(text: string, index: NameIndex): string[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  const found: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let matched = 0;
    if (/^[("\u201c]*[\p{Lu}\p{N}]/u.test(tokens[i] ?? "")) {
      for (let n = Math.min(index.maxWords, tokens.length - i); n >= 2 && !matched; n--) {
        const joined = fold(
          tokens
            .slice(i, i + n)
            .join(" ")
            .replace(/^[("\u201c]+/, ""),
        );
        const bare = joined.replace(/[.,;:!?)"]+$/, "");
        const hit = index.byCased.get(bare) ?? index.byCased.get(bare.replace(/'s$/, ""));
        if (hit) {
          found.push(hit);
          matched = n;
        }
      }
    }
    i += matched || 1;
  }
  return found;
}

const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const MONO: Record<string, string> = { white: "W", blue: "U", black: "B", red: "R", green: "G" };

interface Claim {
  text: string;
  count?: number;
  colours?: number;
  mono?: string;
}

function numberClaims(text: string): Claim[] {
  const out: Claim[] = [];
  const counts =
    /\b(\d+)[- ]cards?\s+(?:deck|decklist|list|singleton|commander)\b|\bdeck\s+(?:of|has|with|contains)\s+(\d+)\s+cards\b|\b(\d+)\s+cards\s+in\s+(?:the|your|this)\s+(?:deck|list)\b/gi;
  for (const m of text.matchAll(counts)) out.push({ text: m[0], count: Number(m[1] ?? m[2] ?? m[3]) });
  for (const m of text.matchAll(/\b(one|two|three|four|five|[1-5])[- ]colou?r(?:ed)?\b/gi)) {
    const w = (m[1] ?? "").toLowerCase();
    out.push({ text: m[0], colours: NUM_WORDS[w] ?? Number(w) });
  }
  for (const m of text.matchAll(/\bmono[- ](white|blue|black|red|green)\b/gi))
    out.push({ text: m[0], colours: 1, mono: MONO[(m[1] ?? "").toLowerCase()] ?? "" });
  return out;
}

/**
 * Checks a guide against its deck. `oracleNames` is every real card name (full names; split and
 * double-faced names match by full name or any face). Returns every problem found.
 */
export function checkGuide(
  guide: Guide,
  deck: CommanderDeckInput,
  oracleNames: Iterable<string>,
): GuideCheck {
  const inDeck = [...deck.commanders, ...deck.cards.map((e) => e.card)];
  // Deck cards come first so they win ties and are always known, even if the Oracle list lacks them.
  const index = buildIndex([...inDeck.map((c) => c.name), ...oracleNames]);
  for (const c of inDeck)
    for (const f of cardFaces(c)) {
      const key = normaliseCardName(f.name);
      if (!index.byNorm.has(key)) index.byNorm.set(key, c.name);
    }
  const deckSet = new Set(inDeck.map((c) => c.name));
  const total = deck.commanders.length + deck.cards.reduce((s, e) => s + e.qty, 0);
  const ci = combinedColourIdentity(deck.commanders);
  const issues: GuideIssue[] = [];
  const referenced = new Set<string>();

  const checkKnown = (p: Para, text: string, canonical: string): void => {
    referenced.add(canonical);
    if (deckSet.has(canonical) || p.section === "matchups") return;
    issues.push({
      code: "not-in-deck",
      section: p.section,
      path: p.path,
      text,
      message: `${canonical} is a real card but is not in this deck; only matchup notes may name other cards`,
    });
  };

  for (const p of paragraphs(guide)) {
    for (const m of p.text.matchAll(BRACKET)) {
      const written = m[1] ?? "";
      const canonical = index.byNorm.get(normaliseCardName(written));
      if (canonical) {
        checkKnown(p, m[0], canonical);
        continue;
      }
      const suggestion = nearest(index, written);
      const issue: GuideIssue = {
        code: "unknown-card",
        section: p.section,
        path: p.path,
        text: m[0],
        message: suggestion
          ? `"${written}" is not a card name; did you mean "${suggestion}"?`
          : `"${written}" is not a card name`,
      };
      if (suggestion) issue.suggestion = suggestion;
      issues.push(issue);
    }
    for (const canonical of new Set(plainMentions(p.text.replace(BRACKET, " "), index)))
      checkKnown(p, canonical, canonical);

    for (const claim of numberClaims(p.text)) {
      if (
        claim.count !== undefined &&
        claim.count !== total &&
        claim.count !== total - deck.commanders.length
      )
        issues.push({
          code: "card-count",
          section: p.section,
          path: p.path,
          text: claim.text,
          message: `the deck has ${total} cards, not ${claim.count}`,
        });
      if (claim.colours !== undefined && (claim.mono ? ci !== claim.mono : ci.length !== claim.colours))
        issues.push({
          code: "colour-count",
          section: p.section,
          path: p.path,
          text: claim.text,
          message: `the deck's colour identity is ${ci === "" ? "colourless" : ci}, which contradicts "${claim.text}"`,
        });
    }
  }

  if (guide.cardCount !== total)
    issues.push({
      code: "card-count",
      section: "header",
      path: "cardCount",
      text: String(guide.cardCount),
      message: `the deck has ${total} cards, not ${guide.cardCount}`,
    });
  if (guide.colourIdentity !== ci)
    issues.push({
      code: "colour-identity",
      section: "header",
      path: "colourIdentity",
      text: guide.colourIdentity,
      message: `the deck's colour identity is "${ci}", not "${guide.colourIdentity}"`,
    });
  const want = deck.commanders.map((c) => c.name).sort();
  const got = guide.commanders.map((n) => index.byNorm.get(normaliseCardName(n)) ?? n).sort();
  if (want.length !== got.length || want.some((n, i) => n !== got[i]))
    issues.push({
      code: "commander",
      section: "header",
      path: "commanders",
      text: guide.commanders.join(", "),
      message: `the commander is ${want.join(" and ")}, not ${guide.commanders.join(" and ")}`,
    });

  return { ok: issues.length === 0, issues, cards: [...referenced].sort() };
}

/** One line per issue, for feeding back to the writer on a retry. */
export function formatGuideIssues(issues: readonly GuideIssue[]): string[] {
  return issues.map((i) => `${i.path}: ${i.message} (found: ${i.text})`);
}
