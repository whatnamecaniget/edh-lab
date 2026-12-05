import { type CalibrationMetrics, compareMetrics } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { HARNESS_EXCLUSIONS, harnessExclusion } from "../../src/calibrate/exclude.ts";
import { calibrationMarkdown, sectionMarkdown } from "../../src/calibrate/markdown.ts";
import { t059Report } from "./goldfish.ts";

const report = t059Report();
const game = (cmd: number | null): CalibrationMetrics => ({
  commanderTurn: cmd,
  landsByTurn: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  mulligans: 0,
  endTurn: null,
});

describe("harness exclusions (T-086)", () => {
  it("CR 603.3d: Anti-Venom is excluded: Forge's AI holds a creature whose enter trigger has no target", () => {
    const why = harnessExclusion(["Anti-Venom, Horrifying Healer"]);
    expect(why).toMatch(/creature card in its graveyard/);
    expect(HARNESS_EXCLUSIONS.map((x) => x.commander)).toContain("Anti-Venom, Horrifying Healer");
  });

  it("matches any commander of the deck by its Forge name, other decks are kept", () => {
    expect(harnessExclusion(["Krenko, Mob Boss"])).toBeNull();
    expect(harnessExclusion([])).toBeNull();
    expect(harnessExclusion(["Someone", "Anti-Venom, Horrifying Healer"])).not.toBeNull();
  });

  it("an excluded deck says harness-excluded with the reason, in its section and the summary table", () => {
    const r = compareMetrics([game(null), game(null)], report);
    const s = { deck: "Anti-Venom, Horrifying Healer", report: r, excluded: "commander held by the AI" };
    expect(sectionMarkdown(s)).toContain(
      "Status: **harness-excluded**: commander held by the AI (left out of the pooled verdict).",
    );
    const md = calibrationMarkdown([s, { deck: "Krenko", report: compareMetrics([game(4)], report) }]);
    expect(md).toContain(
      "| Anti-Venom, Horrifying Healer | 2 | harness-excluded: commander held by the AI | ",
    );
    expect(md).toContain(
      "Left out of the pooled verdict (harness-excluded): Anti-Venom, Horrifying Healer (commander held by the AI).",
    );
    expect(md).not.toMatch(/\| Krenko \| 1 \| harness-excluded/);
  });
});
