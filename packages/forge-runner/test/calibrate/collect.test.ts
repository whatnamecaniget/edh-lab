import { describe, expect, it } from "vitest";
import {
  type CalibrationDeckRef,
  collectCalibration,
  DO_NOTHING_PREFIX,
} from "../../src/calibrate/collect.ts";
import { COMMANDERS, real, SEATS } from "../parse/helpers.ts";

const YSHTOLA: CalibrationDeckRef = {
  id: "yshtola",
  name: SEATS[0] ?? "",
  commanders: COMMANDERS[0] ?? [],
};

/** The fixture captures are ordinary 4-deck pods: read them without the do-nothing check. */
const ANY_POD = { requireDoNothing: false };

const log = (name: string) => ({ file: `${name}.stdout.txt`, text: real(`${name}.stdout.txt`) });

/** A real capture with seats 2-4 renamed as do-nothing decks, as a calibration pod names them. */
function calibrationPod(name: string) {
  let text = real(`${name}.stdout.txt`);
  for (const [i, seat] of SEATS.slice(1).entries())
    text = text.replaceAll(seat, `${DO_NOTHING_PREFIX} ${i + 1}`);
  return { file: `${name}.pod.txt`, text };
}

describe("collectCalibration on real Forge output", () => {
  it("finds the one gauntlet deck by its seat name and extracts its metrics per game", () => {
    const out = collectCalibration(
      [log("verbose"), log("verbose-seat3"), log("timeout")],
      [YSHTOLA],
      ANY_POD,
    );
    expect(out.games).toBe(3);
    expect(out.skipped).toBe(0);
    expect(out.byDeck.yshtola?.map((m) => [m.commanderTurn, m.mulligans, m.endTurn])).toEqual([
      [6, 0, 14],
      [5, 1, null],
      [4, 2, null],
    ]);
  });

  it("by default only pods whose other seats are do-nothing decks count", () => {
    const strict = collectCalibration([log("verbose")], [YSHTOLA]);
    expect(strict.games).toBe(0);
    expect(strict.warnings.join("\n")).toContain(`opponents are not "${DO_NOTHING_PREFIX}" decks`);
    const pod = collectCalibration([calibrationPod("verbose")], [YSHTOLA]);
    expect(pod.games).toBe(1);
    expect(pod.byDeck.yshtola?.[0]).toMatchObject({ commanderTurn: 6, endTurn: 14 });
  });

  it("matches the seat by deck id as well as by name", () => {
    const text = calibrationPod("verbose").text.replaceAll(SEATS[0] ?? "", "yshtola");
    const out = collectCalibration([{ file: "renamed", text }], [{ ...YSHTOLA, name: "Some other name" }]);
    expect(out.byDeck.yshtola).toHaveLength(1);
  });

  it("warns when two gauntlet decks share a name or id (the later one is used)", () => {
    const twin = { ...YSHTOLA, id: "twin" };
    const out = collectCalibration([calibrationPod("verbose")], [YSHTOLA, twin]);
    expect(out.warnings.join("\n")).toContain(`decks "yshtola" and "twin" share the name or id`);
    expect(out.byDeck.twin).toHaveLength(1);
    expect(out.byDeck.yshtola).toBeUndefined();
  });

  it("skips pods with several gauntlet decks (not a calibration pod) and with none", () => {
    const krenko: CalibrationDeckRef = {
      id: "krenko",
      name: SEATS[1] ?? "",
      commanders: COMMANDERS[1] ?? [],
    };
    const both = collectCalibration([log("verbose")], [YSHTOLA, krenko], ANY_POD);
    expect(both.games).toBe(0);
    expect(both.skipped).toBe(1);
    expect(both.warnings.join("\n")).toContain("not a calibration pod");
    const none = collectCalibration([log("verbose")], [{ id: "x", name: "Nobody", commanders: ["X"] }]);
    expect(none.skipped).toBe(1);
    expect(none.warnings.join("\n")).toContain("no gauntlet deck among the seats");
  });

  it("skips a game cut off before its Game Result line (truncated or crashed)", () => {
    const { text } = calibrationPod("verbose");
    const cut = text.slice(0, text.indexOf("Game Outcome:"));
    const out = collectCalibration([{ file: "cut", text: cut }], [YSHTOLA]);
    expect(out.games).toBe(0);
    expect(out.skipped).toBe(1);
    expect(out.warnings.join("\n")).toContain("cut game 1: no result line (truncated or crashed game)");
  });

  it("skips quiet (-q) games: they have no log to read", () => {
    const out = collectCalibration([log("quiet")], [YSHTOLA], ANY_POD);
    expect(out.games).toBe(0);
    expect(out.skipped).toBe(3);
    expect(out.warnings.filter((w) => w.includes("no game log"))).toHaveLength(3);
  });

  it("reads every game of a multi-game run and ignores text that is not sim output", () => {
    const out = collectCalibration(
      [log("verbose-two-clock"), { file: "notes.txt", text: "hello\nworld" }],
      [YSHTOLA],
      ANY_POD,
    );
    expect(out.games).toBe(2);
    expect(out.byDeck.yshtola?.every((m) => m.endTurn === null)).toBe(true);
  });

  it("records each used game's own turns, Forge ms and end reason for the run section", () => {
    const out = collectCalibration([log("verbose"), log("verbose-two-clock")], [YSHTOLA], ANY_POD);
    expect(out.runs).toHaveLength(3);
    expect(out.runs.map((r) => r.deck)).toEqual(["yshtola", "yshtola", "yshtola"]);
    expect(out.runs.map((r) => r.ownTurns)).toEqual(out.byDeck.yshtola?.map((m) => m.landsByTurn.length));
    expect(out.runs[0]).toMatchObject({ endReason: "life", ms: 11322 });
    expect(out.runs.slice(1).every((r) => r.endReason === "timeout")).toBe(true);
  });
});
