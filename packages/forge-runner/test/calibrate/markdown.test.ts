import {
  type CalibrationMetrics,
  compareMetrics,
  comparePooledMulligan,
  PENDING_REAL_RUN,
} from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import {
  calibrationMarkdown,
  LANDS_CI_NOTE,
  pooledMarkdown,
  sectionMarkdown,
} from "../../src/calibrate/markdown.ts";
import { t059Report } from "./goldfish.ts";

const report = t059Report();
const game = (cmd: number, mull = 0): CalibrationMetrics => ({
  commanderTurn: cmd,
  landsByTurn: [1, 2, 3, 4, 5, 6, 7, 8],
  mulligans: mull,
  endTurn: 8,
});

const tableRows = (md: string): string[] =>
  md.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| ---"));

describe("calibration markdown", () => {
  it("without Forge games every row says pending real run and goldfish values are shown", () => {
    const md = sectionMarkdown({ deck: "Atraxa", report: compareMetrics([], report) });
    expect(md).toContain("### Atraxa");
    expect(md).toContain(`Status: **${PENDING_REAL_RUN}**`);
    const rows = tableRows(md).slice(1);
    expect(rows).toHaveLength(7);
    for (const r of rows) expect(r).toContain(`| ${PENDING_REAL_RUN} |`);
    expect(rows[0]).toMatch(/\| \d\.\d\d \(\d\.\d\d to \d\.\d\d\), n=\d+ \|/);
  });

  it("a miss shows the signed delta, its interval, the tolerance and the side to check", () => {
    const md = sectionMarkdown({
      deck: "Atraxa",
      report: compareMetrics([game(9), game(10), game(9)], report),
    });
    const cmd = tableRows(md).find((r) => r.startsWith("| Commander cast turn"));
    expect(cmd).toMatch(
      /\| \+\d\.\d\d \(\+\d\.\d\d to \+\d\.\d\d\) \| ±0\.75 \| \*\*miss\*\*: check harness \|$/,
    );
    expect(md).toContain("- Commander cast turn (cast by turn 10): Forge slower by");
    const mull = tableRows(md).find((r) => r.startsWith("| Games with a mulligan"));
    expect(mull).toContain("0.0% (0.0% to ");
    expect(mull).toContain("±5.0 pts");
  });

  it("an inconclusive row says so and names the side to check if it holds; lands CI caveat is printed", () => {
    const md = sectionMarkdown({
      deck: "Atraxa",
      report: compareMetrics([game(4), game(8), game(5), game(9)], report),
    });
    const cmd = tableRows(md).find((r) => r.startsWith("| Commander cast turn"));
    expect(cmd).toMatch(/\| inconclusive \(if it holds: harness\) \|$/);
    expect(md).toContain(LANDS_CI_NOTE);
  });

  it("the pooled mulligan section shows one row, pending without Forge games", () => {
    const pending = pooledMarkdown(comparePooledMulligan([{ forge: [], goldfish: report }]));
    expect(pending).toContain("### All decks: mulligan rate (pooled)");
    expect(tableRows(pending)[1]).toMatch(
      new RegExp(`^\\| Games with a mulligan, all decks pooled \\| ${PENDING_REAL_RUN} \\|`),
    );
    const md = calibrationMarkdown([{ deck: "Atraxa", report: compareMetrics([], report) }], {
      pooled: comparePooledMulligan([{ forge: [game(4, 1)], goldfish: report }]),
    });
    expect(md.indexOf("### All decks: mulligan rate (pooled)")).toBeLessThan(md.indexOf("### Atraxa"));
  });

  it("no goldfish report: the section says why", () => {
    expect(sectionMarkdown({ deck: "X", report: null, why: "no card data" })).toContain(
      `${PENDING_REAL_RUN}; goldfish not run (no card data)`,
    );
  });

  it("the summary lists every deck with its status and misses; pipes in names are escaped", () => {
    const md = calibrationMarkdown([
      { deck: "A | B", report: compareMetrics([game(9), game(10), game(9)], report) },
      { deck: "Pending deck", report: compareMetrics([], report) },
      { deck: "No data deck", report: null },
    ]);
    expect(md.startsWith("## Goldfish vs Forge\n")).toBe(true);
    const summary = tableRows(md).slice(0, 4);
    expect(summary[0]).toBe("| Deck | Forge games | Status | Misses |");
    expect(summary[1]).toMatch(
      /^\| A \\\| B \| 3 \| miss \| Commander cast turn \(cast by turn 10\) \(harness\)/,
    );
    expect(summary[2]).toBe(`| Pending deck | 0 | ${PENDING_REAL_RUN} | - |`);
    expect(summary[3]).toBe(`| No data deck | 0 | ${PENDING_REAL_RUN} | - |`);
    expect(md).toContain("### A \\| B");
  });
});
