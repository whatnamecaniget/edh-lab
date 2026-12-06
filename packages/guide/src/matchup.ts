/**
 * The deck's matchup report (core, F9) from the latest Forge results file on `data` (`forge/latest.json`
 * names it), as plain lines for the prompt. Deck ids in claim texts are replaced by deck names.
 */
import { buildMatchupReport, type GauntletDeckStats, type PodResult } from "@edh-lab/core";

export interface ForgeResultsLike {
  date: string;
  pods: PodResult[];
  stats: GauntletDeckStats[];
  decks: { id: string; name: string }[];
}

export interface MatchupSummary {
  date: string;
  lines: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Minimal shape check of a results file; throws a plain message when it is not one. */
export function parseResults(v: unknown): ForgeResultsLike {
  if (!isObj(v) || typeof v.date !== "string" || !Array.isArray(v.pods) || !Array.isArray(v.stats)) {
    throw new Error("forge results: not a results file (need date, pods, stats)");
  }
  const decks = Array.isArray(v.decks)
    ? v.decks.filter(
        (d): d is { id: string; name: string } =>
          isObj(d) && typeof d.id === "string" && typeof d.name === "string",
      )
    : [];
  return { date: v.date, pods: v.pods as PodResult[], stats: v.stats as GauntletDeckStats[], decks };
}

const pct = (p: number): string => `${Math.round(p * 100)}%`;

/** Null when the deck has no games in the results. */
export function matchupSummary(results: ForgeResultsLike, deckId: string): MatchupSummary | null {
  const own = results.stats.find((s) => s.deck === deckId);
  if (!own || own.games === 0) return null;
  const report = buildMatchupReport({ subject: deckId, stats: results.stats, pods: results.pods });
  const names = new Map(results.decks.map((d) => [d.id, d.name]));
  const ids = [...names.keys()].sort((a, b) => b.length - a.length);
  const named = (text: string): string => {
    let out = text;
    for (const id of ids) out = out.split(id).join(names.get(id) ?? id);
    return out;
  };
  const lines = [
    `Games: ${report.games}; win rate ${pct(report.winRate.p)} (95% interval ${pct(report.winRate.lo)}-${pct(report.winRate.hi)}); fair share ${pct(report.baseline)}.`,
  ];
  const section = (title: string, claims: { text: string }[]) => {
    for (const c of claims) lines.push(`${title}: ${named(c.text)}`);
  };
  section("Beats", report.beats);
  section("Loses to", report.losesTo);
  section("Strength", report.pros);
  section("Weakness", report.cons);
  for (const t of report.threats) lines.push(`Threat: ${named(t.text)}`);
  return { date: results.date, lines };
}
