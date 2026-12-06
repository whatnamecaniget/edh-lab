/** The deck's goldfish report (core simulator, F7) as a few plain lines for the prompt. */
import {
  type CommanderDeckInput,
  compileDeck,
  type Estimate,
  resolveOptions,
  runGoldfish,
  toReport,
} from "@edh-lab/core";

export const DEFAULT_GOLDFISH_GAMES = 2000;

const pct = (e: Estimate | undefined): string => (e ? `${Math.round(e.p * 100)}%` : "n/a");
const MAX_TURNS = 10;
const median = (what: string, t: number | null | undefined): string =>
  t === null || t === undefined
    ? `${what}: not within ${MAX_TURNS} turns in most games.`
    : `${what}: turn ${t} (median).`;

export interface GoldfishSummary {
  games: number;
  lines: string[];
}

/** Null when the simulator cannot read the deck (the guide is then written without these numbers). */
export function goldfishSummary(
  input: CommanderDeckInput,
  games = DEFAULT_GOLDFISH_GAMES,
  seed = 1,
): GoldfishSummary | null {
  try {
    const opts = resolveOptions({ games, seed, maxTurns: MAX_TURNS });
    const r = toReport(runGoldfish(compileDeck(input), opts));
    const lines = [
      `Keeps the opening seven: ${pct(r.mulligan.keep7)}; mean mulligans ${r.mulligan.mean.toFixed(2)}.`,
      `Land drop on every turn through turn 3: ${pct(r.lands.onCurve[2])}; through turn 4: ${pct(r.lands.onCurve[3])}.`,
      `All colours available by turn 3: ${pct(r.mana.allColours[2])}; by turn 5: ${pct(r.mana.allColours[4])}.`,
      `Mean mana available on turn 4: ${(r.mana.meanAvailable[3] ?? 0).toFixed(1)}; mean mana spent on turn 4: ${(r.mana.meanSpent[3] ?? 0).toFixed(1)}.`,
      `Flood rate: ${pct(r.flood)}; curve-out rate: ${pct(r.curveOut)}.`,
      ...input.commanders.map((c, i) => median(`${c.name} first cast`, r.commander.median[i])),
    ];
    if (r.combo) lines.push(median("First combo assembled", r.combo.median));
    lines.push(median("Goldfish opponent killed", r.kill.median));
    return { games: r.games, lines };
  } catch {
    return null;
  }
}
