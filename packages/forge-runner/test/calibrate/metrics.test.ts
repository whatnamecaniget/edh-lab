import { describe, expect, it } from "vitest";
import { extractMetrics } from "../../src/calibrate/metrics.ts";
import { parseGameLog } from "../../src/parse/log.ts";
import { parseSimOutput, splitGames } from "../../src/parse/sim.ts";
import type { GameEvent } from "../../src/parse/types.ts";
import { COMMANDERS, real } from "../parse/helpers.ts";

const YSHTOLA = "Y'shtola, Night's Blessed";

/** Events and result of the first game of a real capture, parsed with the fixture decks' commanders. */
function game(name: string) {
  const text = real(`${name}.stdout.txt`);
  const [first] = splitGames(text);
  const [result] = parseSimOutput(text).games;
  if (!first || !result) throw new Error(`no game in ${name}`);
  return { events: parseGameLog(first, { commanders: COMMANDERS }), result };
}

describe("extractMetrics on real Forge logs", () => {
  // Expected values read by hand from the fixture text (`Turn:`, `Land: Ai(1)…`, `Mulligan:` and the first
  // `cast Y'shtola` lines).
  it("verbose: seat 0 takes 14 turns, casts its commander on its turn 6 and wins on its turn 14", () => {
    const { events, result } = game("verbose");
    expect(extractMetrics(events, 0, { result })).toEqual({
      commanderTurn: 6,
      landsByTurn: [1, 2, 2, 2, 3, 3, 3, 4, 5, 6, 7, 8, 9, 10],
      mulligans: 0,
      endTurn: 14,
    });
  });

  it("verbose: a seat that lost has no end turn when the result is given, its own turn count otherwise", () => {
    const { events, result } = game("verbose");
    expect(result.winner).toBe(0);
    expect(extractMetrics(events, 1, { result }).endTurn).toBeNull();
    expect(extractMetrics(events, 1).endTurn).toBeGreaterThan(0);
  });

  it("verbose-seat3: the free mulligan counts, seat 0 goes first and lost (end turn null)", () => {
    const { events, result } = game("verbose-seat3");
    const m = extractMetrics(events, 0, { result });
    expect(m).toEqual({
      commanderTurn: 5,
      landsByTurn: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      mulligans: 1,
      endTurn: null,
    });
    expect(extractMetrics(events, 0).endTurn).toBe(9);
  });

  it("timeout: two mulligans, and a clock stop gives no end turn even without the result", () => {
    const { events, result } = game("timeout");
    expect(result.endReason).toBe("timeout");
    expect(extractMetrics(events, 0)).toEqual({
      commanderTurn: 4,
      landsByTurn: [1, 2, 3, 4, 5],
      mulligans: 2,
      endTurn: null,
    });
  });

  it("finds the commander by name when the log was parsed without commanders", () => {
    const text = real("verbose.stdout.txt");
    const events = parseGameLog(splitGames(text)[0] ?? "");
    expect(events.some((e) => e.kind === "commanderCast")).toBe(false);
    expect(extractMetrics(events, 0).commanderTurn).toBeNull();
    expect(extractMetrics(events, 0, { commanders: [YSHTOLA] }).commanderTurn).toBe(6);
  });
});

describe("extractMetrics on synthetic events", () => {
  const turn = (t: number, seat: number): GameEvent => ({
    turn: t,
    seat,
    kind: "other",
    text: `Turn: Turn ${t} (Ai(${seat + 1})-Deck ${seat + 1})`,
  });
  const ev = (t: number, seat: number, kind: GameEvent["kind"], card?: string): GameEvent => ({
    turn: t,
    seat,
    kind,
    ...(card ? { card } : {}),
    text: `${kind} ${card ?? ""}`,
  });

  it("a commander cast before the seat's first turn (flash) counts as its turn 1", () => {
    const events = [turn(1, 1), ev(1, 0, "commanderCast", "Flashy"), turn(2, 0), ev(2, 0, "land", "Island")];
    expect(extractMetrics(events, 0)).toMatchObject({ commanderTurn: 1, landsByTurn: [1] });
  });

  it("only the named partner counts when commanders are given", () => {
    const events = [
      turn(1, 0),
      ev(1, 0, "commanderCast", "Partner B"),
      turn(2, 1),
      turn(3, 0),
      ev(3, 0, "commanderCast", "Partner A"),
    ];
    expect(extractMetrics(events, 0).commanderTurn).toBe(1);
    expect(extractMetrics(events, 0, { commanders: ["Partner A"] }).commanderTurn).toBe(2);
  });

  it("other seats' lands, casts and mulligans are ignored; turns without a drop repeat the count", () => {
    const events = [
      ev(0, 1, "mulligan"),
      ev(0, 0, "mulligan"),
      turn(1, 0),
      ev(1, 0, "land", "Forest"),
      turn(2, 1),
      ev(2, 1, "land", "Swamp"),
      ev(2, 1, "commanderCast", "Theirs"),
      turn(3, 0),
      turn(4, 1),
      turn(5, 0),
      ev(5, 0, "land", "Forest"),
    ];
    expect(extractMetrics(events, 0)).toEqual({
      commanderTurn: null,
      landsByTurn: [1, 1, 2],
      mulligans: 1,
      endTurn: 3,
    });
  });

  it("a seat that never took a turn has no lands and no end turn", () => {
    expect(extractMetrics([turn(1, 1)], 0)).toEqual({
      commanderTurn: null,
      landsByTurn: [],
      mulligans: 0,
      endTurn: null,
    });
  });
});
