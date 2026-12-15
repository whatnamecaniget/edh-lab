/**
 * Parser coverage over a card list: the share of cards whose every ability parses with no Manual part, and
 * the most common Manual phrases (numbers and mana symbols folded, so "deals 2" and "deals 3" count together).
 */
import { type OracleCardInput, parseCard } from "./parse.ts";

export interface CoverageReport {
  readonly total: number;
  readonly fullyParsed: number;
  /** 0–100, one decimal. */
  readonly percent: number;
  readonly topManual: readonly {
    readonly phrase: string;
    readonly count: number;
    readonly example: string;
  }[];
}

/** Folds digits to N and mana symbols to {M} so templates group together. */
export function foldPhrase(text: string): string {
  return text.replace(/\d+/g, "N").replace(/\{[^}]+\}/g, "{M}");
}

export function parserCoverage(cards: readonly OracleCardInput[], top = 30): CoverageReport {
  let full = 0;
  const counts = new Map<string, { count: number; example: string }>();
  for (const card of cards) {
    const parsed = parseCard(card);
    if (!parsed.partial) full += 1;
    for (const m of parsed.manual) {
      const key = foldPhrase(m);
      const cur = counts.get(key);
      if (cur) cur.count += 1;
      else counts.set(key, { count: 1, example: card.name });
    }
  }
  const topManual = [...counts.entries()]
    .sort((a, b) => b[1].count - a[1].count || (a[0] < b[0] ? -1 : 1))
    .slice(0, top)
    .map(([phrase, v]) => ({ phrase, count: v.count, example: v.example }));
  const percent = cards.length === 0 ? 0 : Math.round((1000 * full) / cards.length) / 10;
  return { total: cards.length, fullyParsed: full, percent, topManual };
}
