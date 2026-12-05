/** Calibration reports → the markdown the gate script prints (T-075; pooled verdict and run section T-084). */
import type {
  CalibrationInterval,
  CalibrationReport,
  CalibrationRow,
  PooledCalibrationReport,
} from "@edh-lab/core";
import type { CalibrationRunStats } from "./run.ts";

export interface CalibrationSection {
  deck: string;
  /** Null when goldfish could not be run for the deck (e.g. no card data); `why` says so. */
  report: CalibrationReport | null;
  why?: string;
  /** Set when the deck is harness-excluded (`harnessExclusion`): the reason; it is left out of the pooled verdict. */
  excluded?: string;
}

const PENDING = "pending real run";
const EXCLUDED = "harness-excluded";

function num(x: number, unit: CalibrationRow["unit"]): string {
  return unit === "share" ? `${(x * 100).toFixed(1)}%` : x.toFixed(2);
}

function cell(v: CalibrationInterval | null, unit: CalibrationRow["unit"]): string {
  if (v === null) return "n/a";
  const ci = v.lo === null || v.hi === null ? "" : ` (${num(v.lo, unit)} to ${num(v.hi, unit)})`;
  return `${num(v.mean, unit)}${ci}, n=${v.n}`;
}

function signed(x: number, unit: CalibrationRow["unit"]): string {
  const s = x > 0 ? "+" : x < 0 ? "-" : "±";
  return unit === "share" ? `${s}${(Math.abs(x) * 100).toFixed(1)} pts` : `${s}${Math.abs(x).toFixed(2)}`;
}

function deltaCell(r: CalibrationRow): string {
  if (r.delta === null) return "n/a";
  const ci = r.deltaCi ? ` (${signed(r.deltaCi.lo, r.unit)} to ${signed(r.deltaCi.hi, r.unit)})` : "";
  return `${signed(r.delta, r.unit)}${ci}`;
}

function tolCell(r: CalibrationRow): string {
  if (r.tolerance === null) return "-";
  return r.unit === "share" ? `±${(r.tolerance * 100).toFixed(1)} pts` : `±${r.tolerance}`;
}

function resultCell(r: CalibrationRow): string {
  if (r.status === "pending") return PENDING;
  if (r.status === "miss") return `**miss**: check ${r.fix}`;
  if (r.status === "inconclusive") return `inconclusive (if it holds: ${r.fix})`;
  return r.status;
}

const tableHead = (): string[] => [
  row([
    "Metric",
    "Forge mean (95% CI)",
    "Goldfish mean (95% CI)",
    "Delta F-G (95% CI)",
    "Tolerance",
    "Result",
  ]),
  "| --- | --- | --- | --- | --- | --- |",
];

const tableRow = (x: CalibrationRow, pending: boolean): string =>
  row([
    x.label,
    pending ? PENDING : cell(x.forge, x.unit),
    cell(x.goldfish, x.unit),
    deltaCell(x),
    tolCell(x),
    resultCell(x),
  ]);

/** Said under every table: goldfish keeps mean lands only. */
export const LANDS_CI_NOTE =
  "Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).";

const esc = (s: string): string => s.replace(/\|/g, "\\|");

function row(cells: readonly string[]): string {
  return `| ${cells.map(esc).join(" | ")} |`;
}

/** One section per deck: a status line, the comparison table and the row notes. */
export function sectionMarkdown(s: CalibrationSection): string {
  const head = `### ${esc(s.deck)}`;
  const r = s.report;
  if (r === null) return `${head}\n\n${PENDING}; goldfish not run (${s.why ?? "no goldfish report"}).\n`;
  const status =
    s.excluded !== undefined
      ? `${EXCLUDED}**: ${esc(s.excluded)} (left out of the pooled verdict).`
      : `${r.status === "pending" ? PENDING : r.status}**.`;
  const lines = [
    head,
    "",
    `Status: **${status} Forge games: ${r.forgeGames}; goldfish games: ${r.goldfishGames}, ${r.horizon} turns.`,
    "",
    ...tableHead(),
    ...r.rows.map((x) => tableRow(x, r.status === "pending")),
    "",
    LANDS_CI_NOTE,
  ];
  const notes = r.rows.filter((x) => x.status !== "pending").map((x) => `- ${x.label}: ${x.note}`);
  if (notes.length > 0) lines.push("", ...notes);
  return `${lines.join("\n")}\n`;
}

/**
 * The calibration verdict (core `poolCalibration`): per metric, the mean of the decks' deltas with a 95% interval
 * over decks. A harness or goldfish-model bias moves every deck the same way, so this, not a deck's own noisy
 * row, is what is judged.
 */
export function pooledMarkdown(pooled: PooledCalibrationReport): string {
  const pending = pooled.status === "pending";
  const status = pending ? PENDING : pooled.status;
  const lines = [
    "### Verdict: all decks pooled",
    "",
    `Status: **${status}**. ${pooled.decks} decks, ${pooled.forgeGames} Forge games. Per metric: the mean of ` +
      "the decks' deltas (each deck weighs the same), with a 95% interval over decks; a miss when that whole " +
      "interval lies outside the tolerance.",
    "",
    row([
      "Metric",
      "Decks",
      "Forge mean (95% CI over decks)",
      "Goldfish mean (95% CI over decks)",
      "Mean delta F-G (95% CI over decks)",
      "Tolerance",
      "Result",
    ]),
    "| --- | ---: | --- | --- | --- | --- | --- |",
    ...pooled.rows.map((x) =>
      row([
        x.label,
        String(x.decks),
        pending ? PENDING : cell(x.forge, x.unit),
        cell(x.goldfish, x.unit),
        deltaCell(x),
        tolCell(x),
        resultCell(x),
      ]),
    ),
  ];
  const notes = pooled.rows.filter((x) => x.delta !== null).map((x) => `- ${x.label}: ${x.note}`);
  if (notes.length > 0) lines.push("", ...notes);
  return `${lines.join("\n")}\n`;
}

const sec = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
const pct = (n: number, of: number): string => `${((100 * n) / of).toFixed(1)}%`;

/** How far the Forge games got (`calibrationRunStats`): the check that the calibration clock is long enough. */
export function runStatsMarkdown(s: CalibrationRunStats): string {
  const head = "### Forge run";
  if (s.games === 0 || s.ownTurns === null || s.ms === null) return `${head}\n\nNo calibration games.\n`;
  const lines = [
    head,
    "",
    `- Own turn ${s.reachTurn} reached: **${pct(s.reached, s.games)}** of games (${s.reached} of ${s.games}); ` +
      `won before it: ${s.wonBefore}; stopped by the clock before it: ${s.cutBefore}.`,
    `- Clock stops: ${s.clockStops} (${pct(s.clockStops, s.games)}); draws: ${s.draws}.`,
    `- Own turns taken: median ${s.ownTurns.median} (p10 ${s.ownTurns.p10}, p90 ${s.ownTurns.p90}).`,
    `- Forge ms per game: mean ${sec(s.ms.mean)}, median ${sec(s.ms.median)}, p90 ${sec(s.ms.p90)}.`,
  ];
  return `${lines.join("\n")}\n`;
}

export interface CalibrationMarkdownOptions {
  title?: string;
  /** The pooled verdict, shown first. */
  pooled?: PooledCalibrationReport | null;
  /** How far the Forge games got, shown after the verdict. */
  run?: CalibrationRunStats | null;
}

/**
 * The whole report: the pooled verdict, the Forge run, a summary table of every deck (informational), then one
 * section per deck.
 */
export function calibrationMarkdown(
  sections: readonly CalibrationSection[],
  opts: CalibrationMarkdownOptions = {},
): string {
  const title = opts.title ?? "Goldfish vs Forge";
  const summary = [
    "### Per deck (informational)",
    "",
    row(["Deck", "Forge games", "Status", "Misses"]),
    "| --- | ---: | --- | --- |",
    ...sections.map((s) => {
      const r = s.report;
      if (r === null) return row([s.deck, "0", PENDING, "-"]);
      const misses = r.rows.filter((x) => x.status === "miss").map((x) => `${x.label} (${x.fix})`);
      return row([
        s.deck,
        String(r.forgeGames),
        s.excluded !== undefined ? `${EXCLUDED}: ${s.excluded}` : r.status === "pending" ? PENDING : r.status,
        misses.length > 0 ? misses.join("; ") : "-",
      ]);
    }),
  ];
  const left = sections.filter((s) => s.excluded !== undefined);
  const leftOut =
    left.length > 0
      ? [
          `Left out of the pooled verdict (${EXCLUDED}): ${left.map((s) => `${s.deck} (${s.excluded})`).join("; ")}.`,
          "",
        ]
      : [];
  const intro =
    "Forge plays each deck against three do-nothing decks; goldfish plays the same deck alone. Turns are the " +
    "deck's own turns. Delta is Forge minus goldfish: positive turns mean Forge is slower, which is expected " +
    "(the Forge AI is not an optimal pilot). The verdict is the pooled table: a deck's own rows are noisy at " +
    "~40 games and only informational. A miss (the delta's 95% interval wholly outside the tolerance) does " +
    "not fail CI; it names the side to check first. Inconclusive: past the tolerance but within noise.";
  const pooled = opts.pooled ? [pooledMarkdown(opts.pooled)] : [];
  const run = opts.run ? [runStatsMarkdown(opts.run)] : [];
  return [
    `## ${title}`,
    "",
    intro,
    "",
    ...pooled,
    ...leftOut,
    ...run,
    ...summary,
    "",
    ...sections.map(sectionMarkdown),
  ].join("\n");
}
