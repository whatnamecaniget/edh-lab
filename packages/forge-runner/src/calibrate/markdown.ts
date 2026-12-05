/** Calibration reports → the markdown the gate script prints (T-075). */
import type { CalibrationInterval, CalibrationReport, CalibrationRow } from "@edh-lab/core";

export interface CalibrationSection {
  deck: string;
  /** Null when goldfish could not be run for the deck (e.g. no card data); `why` says so. */
  report: CalibrationReport | null;
  why?: string;
}

const PENDING = "pending real run";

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
  return r.status;
}

const esc = (s: string): string => s.replace(/\|/g, "\\|");

function row(cells: readonly string[]): string {
  return `| ${cells.map(esc).join(" | ")} |`;
}

/** One section per deck: a status line, the comparison table and the row notes. */
export function sectionMarkdown(s: CalibrationSection): string {
  const head = `### ${esc(s.deck)}`;
  const r = s.report;
  if (r === null) return `${head}\n\n${PENDING}; goldfish not run (${s.why ?? "no goldfish report"}).\n`;
  const status = r.status === "pending" ? PENDING : r.status;
  const lines = [
    head,
    "",
    `Status: **${status}**. Forge games: ${r.forgeGames}; goldfish games: ${r.goldfishGames}, ${r.horizon} turns.`,
    "",
    row([
      "Metric",
      "Forge mean (95% CI)",
      "Goldfish mean (95% CI)",
      "Delta F-G (95% CI)",
      "Tolerance",
      "Result",
    ]),
    "| --- | --- | --- | --- | --- | --- |",
    ...r.rows.map((x) =>
      row([
        x.label,
        r.status === "pending" ? PENDING : cell(x.forge, x.unit),
        cell(x.goldfish, x.unit),
        deltaCell(x),
        tolCell(x),
        resultCell(x),
      ]),
    ),
  ];
  const notes = r.rows.filter((x) => x.status !== "pending").map((x) => `- ${x.label}: ${x.note}`);
  if (notes.length > 0) lines.push("", ...notes);
  return `${lines.join("\n")}\n`;
}

/** The whole report: a summary table of every deck, then one section per deck. */
export function calibrationMarkdown(
  sections: readonly CalibrationSection[],
  title = "Goldfish vs Forge",
): string {
  const summary = [
    row(["Deck", "Forge games", "Status", "Misses"]),
    "| --- | ---: | --- | --- |",
    ...sections.map((s) => {
      const r = s.report;
      if (r === null) return row([s.deck, "0", PENDING, "-"]);
      const misses = r.rows.filter((x) => x.status === "miss").map((x) => `${x.label} (${x.fix})`);
      return row([
        s.deck,
        String(r.forgeGames),
        r.status === "pending" ? PENDING : r.status,
        misses.length > 0 ? misses.join("; ") : "-",
      ]);
    }),
  ];
  const intro =
    "Forge plays each deck against three do-nothing decks; goldfish plays the same deck alone. Turns are the " +
    "deck's own turns. Delta is Forge minus goldfish: positive turns mean Forge is slower, which is expected " +
    "(the Forge AI is not an optimal pilot). A miss does not fail CI; it names the side to check first.";
  return [`## ${title}`, "", intro, "", ...summary, "", ...sections.map(sectionMarkdown)].join("\n");
}
