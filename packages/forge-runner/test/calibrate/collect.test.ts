import { describe, expect, it } from "vitest";
import { type CalibrationDeckRef, collectCalibration } from "../../src/calibrate/collect.ts";
import { COMMANDERS, real, SEATS } from "../parse/helpers.ts";

const YSHTOLA: CalibrationDeckRef = {
  id: "yshtola",
  name: SEATS[0] ?? "",
  commanders: COMMANDERS[0] ?? [],
};

const log = (name: string) => ({ file: `${name}.stdout.txt`, text: real(`${name}.stdout.txt`) });

describe("collectCalibration on real Forge output", () => {
  it("finds the one gauntlet deck by its seat name and extracts its metrics per game", () => {
    const out = collectCalibration([log("verbose"), log("verbose-seat3"), log("timeout")], [YSHTOLA]);
    expect(out.games).toBe(3);
    expect(out.skipped).toBe(0);
    expect(out.byDeck.yshtola?.map((m) => [m.commanderTurn, m.mulligans, m.endTurn])).toEqual([
      [6, 0, 14],
      [5, 1, null],
      [4, 2, null],
    ]);
  });

  it("matches the seat by deck id as well as by name", () => {
    const text = real("verbose.stdout.txt").replaceAll(SEATS[0] ?? "", "yshtola");
    const out = collectCalibration([{ file: "renamed", text }], [{ ...YSHTOLA, name: "Some other name" }]);
    expect(out.byDeck.yshtola).toHaveLength(1);
  });

  it("skips pods with several gauntlet decks (not a calibration pod) and with none", () => {
    const krenko: CalibrationDeckRef = {
      id: "krenko",
      name: SEATS[1] ?? "",
      commanders: COMMANDERS[1] ?? [],
    };
    const both = collectCalibration([log("verbose")], [YSHTOLA, krenko]);
    expect(both.games).toBe(0);
    expect(both.skipped).toBe(1);
    expect(both.warnings.join("\n")).toContain("not a calibration pod");
    const none = collectCalibration([log("verbose")], [{ id: "x", name: "Nobody", commanders: ["X"] }]);
    expect(none.skipped).toBe(1);
    expect(none.warnings.join("\n")).toContain("no gauntlet deck among the seats");
  });

  it("skips quiet (-q) games: they have no log to read", () => {
    const out = collectCalibration([log("quiet")], [YSHTOLA]);
    expect(out.games).toBe(0);
    expect(out.skipped).toBe(3);
    expect(out.warnings.filter((w) => w.includes("no game log"))).toHaveLength(3);
  });

  it("reads every game of a multi-game run and ignores text that is not sim output", () => {
    const out = collectCalibration(
      [log("verbose-two-clock"), { file: "notes.txt", text: "hello\nworld" }],
      [YSHTOLA],
    );
    expect(out.games).toBe(2);
    expect(out.byDeck.yshtola?.every((m) => m.endTurn === null)).toBe(true);
  });
});
