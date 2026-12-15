/**
 * Parser coverage on the full data-branch card set (skipped unless EDH_DATA_DIR is set). Put cards.json
 * (gunzipped from origin/data cards.json.gz) in <dir>, then run
 * EDH_DATA_DIR=<dir> pnpm --filter @edh-lab/core exec vitest run test/rules/effects/coverage
 * (EDH_REPORT=<file> writes the JSON report). Without the data the fixture version below still runs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import { type OracleCardInput, parserCoverage } from "../../../src/rules/effects/index.ts";
import raw from "./fixtures/real-cards.json" with { type: "json" };

const dir = process.env.EDH_DATA_DIR;

/** The N most-played Commander-legal cards by EDHREC rank. */
function mostPlayed(cards: readonly CompactCard[], n: number): CompactCard[] {
  return cards
    .filter((c) => c.leg.commander === "legal" && typeof c.rank === "number")
    .sort((a, b) => (a.rank as number) - (b.rank as number))
    .slice(0, n);
}

describe("parser coverage", () => {
  it("CR 113.3: the coverage report counts fully parsed cards and folds Manual phrases", () => {
    const r = parserCoverage(raw as unknown as OracleCardInput[], 5);
    expect(r.total).toBe((raw as unknown[]).length);
    expect(r.fullyParsed).toBeGreaterThan(r.total * 0.6);
    expect(r.topManual.length).toBeLessThanOrEqual(5);
    for (const t of r.topManual) expect(t.phrase).not.toMatch(/\d/);
  });

  it.skipIf(!dir)("CR 113.3: the 3000 most-played Commander cards parse with a recorded coverage", () => {
    const cards = JSON.parse(readFileSync(join(dir ?? "", "cards.json"), "utf8")) as CompactCard[];
    const top = mostPlayed(cards, 3000);
    const t0 = Date.now();
    const r = parserCoverage(top, 30);
    const ms = Date.now() - t0;
    if (process.env.EDH_REPORT) writeFileSync(process.env.EDH_REPORT, JSON.stringify({ ...r, ms }, null, 1));
    expect(top).toHaveLength(3000);
    // recorded in docs/rules/effects.md; fail loudly if the parser regresses
    expect(r.percent).toBeGreaterThanOrEqual(57);
    expect(ms).toBeLessThan(20000);
  });
});
