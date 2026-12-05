import { type CalibrationMetrics, compareMetrics, PENDING_REAL_RUN, poolCalibration } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import {
  calibrationMarkdown,
  LANDS_CI_NOTE,
  pooledMarkdown,
  runStatsMarkdown,
  sectionMarkdown,
} from "../../src/calibrate/markdown.ts";
import { calibrationRunStats } from "../../src/calibrate/run.ts";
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
    expect(mull).toContain("±10.0 pts");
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

  it("the pooled verdict section: one row per metric with the decks pooled, pending without Forge games", () => {
    const pending = pooledMarkdown(poolCalibration([compareMetrics([], report)]));
    expect(pending).toContain("### Verdict: all decks pooled");
    expect(pending).toContain(`Status: **${PENDING_REAL_RUN}**`);
    const rows = tableRows(pending);
    expect(rows[0]).toBe(
      "| Metric | Decks | Forge mean (95% CI over decks) | Goldfish mean (95% CI over decks) | Mean delta F-G (95% CI over decks) | Tolerance | Result |",
    );
    expect(rows).toHaveLength(8);
    expect(rows[1]).toMatch(
      new RegExp(`^\\| Commander cast turn \\(cast by turn 10\\) \\| 0 \\| ${PENDING_REAL_RUN} \\|`),
    );
  });

  it("a pooled miss names the side to check; the verdict comes before the per-deck tables", () => {
    const decks = [
      [game(9), game(10), game(9)],
      [game(9), game(9), game(10)],
      [game(10), game(9), game(9)],
    ].map((g) => compareMetrics(g, report));
    const pooled = poolCalibration(decks);
    const md = pooledMarkdown(pooled);
    expect(md).toContain("Status: **miss**. 3 decks, 9 Forge games.");
    const cmd = tableRows(md).find((r) => r.startsWith("| Commander cast turn"));
    expect(cmd).toMatch(/^\| Commander cast turn \(cast by turn 10\) \| 3 \| /);
    expect(cmd).toMatch(/\| \*\*miss\*\*: check harness \|$/);
    const all = calibrationMarkdown(
      decks.map((r, i) => ({ deck: `Deck ${i}`, report: r })),
      { pooled },
    );
    expect(all.indexOf("### Verdict: all decks pooled")).toBeLessThan(
      all.indexOf("### Per deck (informational)"),
    );
    expect(all.indexOf("### Per deck (informational)")).toBeLessThan(all.indexOf("### Deck 0"));
  });

  it("the run section reports the share of games reaching own turn 7, clock stops and game time", () => {
    const md = runStatsMarkdown({
      games: 200,
      reachTurn: 7,
      reached: 190,
      wonBefore: 8,
      cutBefore: 2,
      clockStops: 15,
      draws: 1,
      ownTurns: { p10: 7, median: 10, p90: 14 },
      ms: { mean: 21_500, median: 9_000, p90: 60_000 },
    });
    expect(md).toContain("### Forge run");
    expect(md).toContain("Own turn 7 reached: **95.0%** of games (190 of 200)");
    expect(md).toContain("won before it: 8; stopped by the clock before it: 2");
    expect(md).toContain("Clock stops: 15 (7.5%); draws: 1.");
    expect(md).toContain("Own turns taken: median 10 (p10 7, p90 14).");
    expect(md).toContain("Forge ms per game: mean 21.5 s, median 9.0 s, p90 60.0 s.");
    const all = calibrationMarkdown([], { run: calibrationRunStats([]) });
    expect(all).toContain("### Forge run");
    expect(all).toContain("No calibration games.");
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
    expect(md).toContain("### Per deck (informational)");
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
