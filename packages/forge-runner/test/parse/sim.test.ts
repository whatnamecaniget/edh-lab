import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { classifyLoss, parseSimOutput, splitGames } from "../../src/parse/sim.ts";
import { GAMES, RUNS, real, run, SEATS, VERBOSE_RUNS } from "./helpers.ts";

const VERBOSE = new Set<string>(VERBOSE_RUNS);

const LIFE = "has lost because life total reached 0";
const GENERALS = "has lost due to accumulation of 21 damage from generals";

describe("parseSimOutput on real Forge 2.0.16 output", () => {
  it("verbose: seat 0 wins at log turn 45; the last opponent lost to life 0, seat 3 to commander damage", () => {
    const r = parseSimOutput(run("verbose"));
    expect(r.warnings).toEqual([]);
    expect(r.unknownCards).toEqual([]);
    expect(r.games).toEqual([
      {
        index: 1,
        seats: SEATS,
        firstSeat: 2,
        winner: 0,
        turns: 45,
        endReason: "life",
        lossReasons: [null, LIFE, LIFE, GENERALS],
        // Edgar Markov out on turn 25, Krenko on 41, Tifa on 45 (docs/forge-notes.md "Who lost last").
        placements: [1, 3, 2, 4],
        ms: 11322,
      },
    ]);
  });

  it("verbose-seat3: a real win by seat 2 (Ai(3)) is reported as winner 2", () => {
    const r = parseSimOutput(run("verbose-seat3"));
    expect(r.warnings).toEqual([]);
    expect(r.games).toEqual([
      {
        index: 1,
        seats: SEATS,
        firstSeat: 0,
        winner: 2,
        turns: 32,
        endReason: "life",
        lossReasons: [LIFE, LIFE, null, LIFE],
        // Krenko to -5 on turn 28, Edgar Markov to 0 on turn 29, Y'shtola to -34 on turn 32.
        placements: [2, 4, 1, 3],
        ms: 15913,
      },
    ]);
  });

  it("quiet: three games, Match Result is cumulative but each game is read on its own; turns = 2N - 1", () => {
    const r = parseSimOutput(run("quiet"));
    expect(r.warnings).toEqual([]);
    expect(r.games.map((g) => [g.index, g.winner, g.turns, g.endReason, g.ms])).toEqual([
      [1, 0, 45, "life", 20468],
      [2, 0, 41, "life", 61691],
      [3, 0, 43, "life", 13477],
    ]);
  });

  it("timeout: `Stopping slow match as draw` before the log makes a timeout with no winner, not Forge's bogus winner", () => {
    const r = parseSimOutput(run("timeout"));
    expect(r.warnings).toEqual([]);
    expect(r.games).toEqual([
      {
        index: 1,
        seats: SEATS,
        firstSeat: 1,
        winner: null,
        turns: 21,
        endReason: "timeout",
        lossReasons: [null, null, null, null],
        // Nobody won and nobody was out: the four survivors tie for the lowest place.
        placements: [4, 4, 4, 4],
        ms: 5058,
      },
    ]);
  });

  it("quiet-clock: games 1, 2, 4 are timeouts (game 2 keeps its one real loss), game 3 is a real win", () => {
    const r = parseSimOutput(run("quiet-clock"));
    expect(r.warnings).toEqual([]);
    expect(r.games.map((g) => [g.index, g.winner, g.turns, g.endReason, g.ms])).toEqual([
      [1, null, 27, "timeout", 12057],
      [2, null, 35, "timeout", 12000],
      [3, 0, 37, "life", 11336],
      [4, null, 29, "timeout", 12002],
    ]);
    expect(r.games[1]?.lossReasons).toEqual([null, null, LIFE, null]);
  });

  it("verbose-two-clock: two logged games, both stopped by the clock, turns from each game's own log", () => {
    const r = parseSimOutput(run("verbose-two-clock"));
    expect(r.warnings).toEqual([]);
    expect(r.games.map((g) => [g.index, g.winner, g.turns, g.endReason, g.ms])).toEqual([
      [1, null, 13, "timeout", 12106],
      [2, null, 20, "timeout", 12001],
    ]);
  });

  it("unknown-cards: lists the cards Forge dropped (stderr) and still reads the game", () => {
    const r = parseSimOutput(run("unknown-cards"));
    expect(r.unknownCards).toEqual([
      "Not A Real Card",
      "Delver of Secrets // Insectile Aberration",
      "Brazen Borrower // Petty Theft",
    ]);
    expect(r.games.map((g) => [g.winner, g.turns, g.endReason])).toEqual([[0, 31, "life"]]);
    expect(r.games[0]?.seats[1]).toBe("Probe Krenko, Mob Boss");
  });

  it("reads stdout alone too (no stderr), with CRLF line endings", () => {
    const r = parseSimOutput(real("quiet.stdout.txt").replace(/\n/g, "\r\n"));
    expect(r.games).toHaveLength(3);
    expect(r.warnings).toEqual([]);
  });
});

describe("parseSimOutput properties over every real fixture", () => {
  for (const name of RUNS) {
    it(`${name}: games.length equals -n, winners are valid seats, lossReasons has one entry per seat`, () => {
      const r = parseSimOutput(run(name));
      expect(r.games).toHaveLength(GAMES[name]);
      r.games.forEach((g, i) => {
        expect(g.index).toBe(i + 1);
        expect(g.seats).toHaveLength(4);
        expect(g.lossReasons).toHaveLength(g.seats.length);
        if (g.winner !== null) {
          expect(Number.isInteger(g.winner) && g.winner >= 0 && g.winner < g.seats.length).toBe(true);
          expect(g.lossReasons[g.winner]).toBeNull();
        }
        expect(g.turns).toBeGreaterThan(0);
      });
    });
  }
});

describe("parseSimOutput on truncated output", () => {
  for (const name of RUNS) {
    it(`${name}: every cut inside a game gives a warning and endReason unknown, and never throws`, () => {
      const full = real(`${name}.stdout.txt`);
      const lines = full.split("\n");
      const step = Math.max(1, Math.floor(lines.length / 60));
      for (let cut = 0; cut < lines.length; cut += step) {
        // cut in the middle of a line as well as at a line end
        for (const text of [
          lines.slice(0, cut).join("\n"),
          `${lines.slice(0, cut).join("\n")}\nGame Outcome: Ai(1)-Fi`,
        ]) {
          const r = parseSimOutput(text);
          const complete = r.games.filter((g) => g.endReason !== "unknown");
          expect(complete.length).toBeLessThanOrEqual(GAMES[name]);
          if (r.games.length < GAMES[name] || r.games.some((g) => g.endReason === "unknown")) {
            expect(r.warnings.length).toBeGreaterThan(0);
          }
          const last = r.games.at(-1);
          if (last && last.endReason === "unknown") expect(last.winner).toBeNull();
        }
      }
    });
  }

  it("a log cut before its outcome is one game with endReason unknown, turns from the log so far", () => {
    const lines = real("verbose.stdout.txt").split("\n");
    const cut = lines.indexOf("Turn: Turn 20 (Ai(2)-Fixture 2 Krenko, Mob Boss)");
    const r = parseSimOutput(lines.slice(0, cut + 5).join("\n"));
    expect(r.games).toEqual([
      {
        index: 1,
        seats: SEATS,
        firstSeat: 2,
        winner: null,
        turns: 20,
        endReason: "unknown",
        lossReasons: [null, null, null, null],
      },
    ]);
    expect(r.warnings).toEqual(["game 1: output ends before the game's result (truncated)"]);
  });

  it("output cut after game 1 of 3 keeps game 1 and warns about the missing games", () => {
    const text = real("quiet.stdout.txt");
    const r = parseSimOutput(text.slice(0, text.indexOf("Game Result: Game 1") + 100));
    expect(r.games.map((g) => g.endReason)).toEqual(["life"]);
    expect(r.warnings).toEqual(["expected 3 games (header), found 1"]);
  });

  it("empty or unrelated text gives no games and a warning", () => {
    expect(parseSimOutput("")).toEqual({
      games: [],
      unknownCards: [],
      warnings: ["no sim header line found"],
    });
    expect(parseSimOutput("java.lang.OutOfMemoryError\n").warnings).toEqual(["no sim header line found"]);
  });
});

describe("parseSimOutput on result lines never seen in real output (lenient)", () => {
  const header =
    "Ai(1)-A vs Ai(2)-B vs Ai(3)-C - one game of Commander seed 1\n" +
    "Game Outcome: Match Duration 0m : 10s\n";
  const game = (outcomes: string[], result: string): string =>
    `${header}Game Outcome: Turn 10\n${outcomes.map((o) => `Game Outcome: ${o}`).join("\n")}\n\n${result}\n`;

  it("Forge's draw line gives a draw with no winner", () => {
    const r = parseSimOutput(
      game(
        [
          "Ai(1)-A has accepted that the game is a draw",
          "Ai(2)-B has accepted that the game is a draw",
          "Ai(3)-C has lost because life total reached 0",
        ],
        "Game Result: Game 1 ended in a Draw! Took 900 ms.",
      ),
    );
    expect(r.games[0]).toMatchObject({ winner: null, endReason: "draw", turns: 19, ms: 900 });
    expect(r.games[0]?.lossReasons).toEqual([null, null, "has lost because life total reached 0"]);
  });

  it("concession is classified from Forge's language-file text, with a warning", () => {
    for (const [text, reason] of [["has conceded", "concede"]] as const) {
      const r = parseSimOutput(
        game(
          ["Ai(1)-A has won because all opponents have lost", `Ai(2)-B ${text}`, `Ai(3)-C ${text}`],
          "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!",
        ),
      );
      expect(r.games[0]).toMatchObject({ winner: 0, endReason: reason, lossReasons: [null, text, text] });
      expect(r.warnings).toEqual([`game 1: loss text never seen in real Forge output: "${text}"`]);
    }
  });

  it("mixed loss reasons in quiet output (no elimination order): the majority, or unknown on a tie", () => {
    const life = "has lost because life total reached 0";
    const cmd = "has lost due to accumulation of 21 damage from generals";
    const four = (b: string, c: string, d: string): string =>
      "Ai(1)-A vs Ai(2)-B vs Ai(3)-C vs Ai(4)-D - one game of Commander\n" +
      "Game Outcome: Turn 10\nGame Outcome: Ai(1)-A has won because all opponents have lost\n" +
      `Game Outcome: Ai(2)-B ${b}\nGame Outcome: Ai(3)-C ${c}\nGame Outcome: Ai(4)-D ${d}\n` +
      "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!\n";
    expect(parseSimOutput(four(cmd, life, cmd)).games[0]?.endReason).toBe("commander");
    expect(parseSimOutput(four(life, life, cmd)).games[0]?.endReason).toBe("life");
    const tie = parseSimOutput(
      "Ai(1)-A vs Ai(2)-B vs Ai(3)-C - one game of Commander\nGame Outcome: Turn 4\n" +
        `Game Outcome: Ai(1)-A has won because all opponents have lost\nGame Outcome: Ai(2)-B ${life}\n` +
        `Game Outcome: Ai(3)-C ${cmd}\nGame Result: Game 1 ended in 5 ms. Ai(1)-A has won!\n`,
    );
    expect(tie.games[0]?.endReason).toBe("unknown");
    expect(tie.warnings).toEqual([]);
  });

  it("knock-outs close together: the loser hit last decides, not the loser with the latest own turn", () => {
    // seat 1 dies to commander damage on its own turn 10, seat 2 likewise on turn 11, then on turn 12
    // seat 3 kills seat 0 (whose last own turn was 9) by life: the game ended by `life`
    const life = "has lost because life total reached 0";
    const cmd = "has lost due to accumulation of 21 damage from generals";
    const log = [
      "Ai(1)-A vs Ai(2)-B vs Ai(3)-C vs Ai(4)-D - one game of Commander",
      "Turn: Turn 9 (Ai(1)-A)",
      "Turn: Turn 10 (Ai(2)-B)",
      "Damage: Big Cmdr (5) deals 21 combat damage to Ai(2)-B.",
      "Life: Life: Ai(2)-B 30 > 9",
      "Turn: Turn 11 (Ai(3)-C)",
      "Damage: Big Cmdr (5) deals 21 combat damage to Ai(3)-C.",
      "Life: Life: Ai(3)-C 25 > 4",
      "Turn: Turn 12 (Ai(4)-D)",
      "Damage: Goblin (8) deals 3 combat damage to Ai(1)-A.",
      "Life: Life: Ai(1)-A 3 > 0",
      "Game Outcome: Turn 6",
      `Game Outcome: Ai(1)-A ${life}`,
      `Game Outcome: Ai(2)-B ${cmd}`,
      `Game Outcome: Ai(3)-C ${cmd}`,
      "Game Outcome: Ai(4)-D has won because all opponents have lost",
      "Game Result: Game 1 ended in 5 ms. Ai(4)-D has won!",
    ].join("\n");
    const r = parseSimOutput(log);
    expect(r.warnings).toEqual([]);
    expect(r.games[0]).toMatchObject({ winner: 3, turns: 12, endReason: "life" });
  });

  it("the clock line with only one `has won` is still a timeout, with a warning", () => {
    const r = parseSimOutput(
      "Ai(1)-A vs Ai(2)-B - one game of Commander\nStopping slow match as draw\nGame Outcome: Turn 3\n" +
        "Game Outcome: Ai(1)-A has won because all opponents have lost\n" +
        "Game Outcome: Ai(2)-B has lost because life total reached 0\n" +
        "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!\n",
    );
    expect(r.games[0]).toMatchObject({ winner: null, endReason: "timeout" });
    expect(r.warnings).toEqual([
      "game 1: `Stopping slow match as draw` but only one player `has won`: counted as a timeout",
    ]);
  });

  it("an unknown loss text gives endReason unknown and a warning", () => {
    const text = "has lost for unknown reason (this is a bug)";
    const r = parseSimOutput(
      game(
        ["Ai(1)-A has won because all opponents have lost", `Ai(2)-B ${text}`, `Ai(3)-C ${text}`],
        "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!",
      ),
    );
    expect(r.games[0]).toMatchObject({ winner: 0, endReason: "unknown" });
    expect(r.warnings).toEqual([`game 1: unclassified loss text "${text}"`]);
  });

  it("several `has won` lines without the clock line still count as a timeout, with a warning", () => {
    const r = parseSimOutput(
      game(
        [
          "Ai(1)-A has won because all opponents have lost",
          "Ai(2)-B has won because all opponents have lost",
          "Ai(3)-C has lost because life total reached 0",
        ],
        "Game Result: Game 1 ended in 5 ms. Ai(2)-B has won!",
      ),
    );
    expect(r.games[0]).toMatchObject({ winner: null, endReason: "timeout" });
    expect(r.warnings).toEqual([
      "game 1: 2 players `has won` without `Stopping slow match as draw`: timeout",
    ]);
  });

  it("a Game Result naming another winner than Game Outcome is warned about; Game Outcome wins", () => {
    const r = parseSimOutput(
      game(
        [
          "Ai(1)-A has won because all opponents have lost",
          "Ai(2)-B has lost because life total reached 0",
          "Ai(3)-C has lost because life total reached 0",
        ],
        "Game Result: Game 1 ended in 5 ms. Ai(3)-C has won!",
      ),
    );
    expect(r.games[0]?.winner).toBe(0);
    expect(r.warnings).toEqual(["game 1: Game Result names seat 2 but Game Outcome seat 0"]);
  });

  it("reads seat names containing ` vs `, ` has ` and brackets", () => {
    const text =
      "Ai(1)-Me vs You has won vs Ai(2)-B [x] - two games of Commander\n" +
      "Game Outcome: Turn 3\n" +
      "Game Outcome: Ai(1)-Me vs You has won has won because all opponents have lost\n" +
      "Game Outcome: Ai(2)-B [x] has lost because life total reached 0\n" +
      "Game Result: Game 1 ended in 7 ms. Ai(1)-Me vs You has won has won!\n";
    const r = parseSimOutput(text);
    expect(r.games[0]).toMatchObject({ seats: ["Me vs You has won", "B [x]"], winner: 0, endReason: "life" });
    expect(r.warnings).toEqual(["expected 2 games (header), found 1"]);
  });
});

describe("classifyLoss", () => {
  it("maps Forge's loss texts (en-US.properties) to end reasons", () => {
    expect(classifyLoss("has lost because life total reached 0")).toBe("life");
    expect(classifyLoss("has lost due to accumulation of 21 damage from generals")).toBe("commander");
    expect(classifyLoss("has lost because of obtaining 10 poison counters")).toBe("poison");
    expect(classifyLoss("has lost trying to draw cards from empty library")).toBe("decked");
    expect(classifyLoss("has conceded")).toBe("concede");
    expect(classifyLoss("has lost because an opponent has won by spell 'Simic Ascendancy'")).toBe("altwin");
    expect(classifyLoss("has lost for unknown reason (this is a bug)")).toBe("unknown");
  });
});

describe("parseSimOutput on outcome blocks from the first real nightly (2026-12-05)", () => {
  const nightly = (file: string): ReturnType<typeof parseSimOutput> =>
    parseSimOutput(
      readFileSync(join(import.meta.dirname, "real-outcomes", file), "utf8").replace("two games", "one game"),
    );

  it("CR 704.5b: a loss from drawing out of an empty library is seen in real output and classified decked", () => {
    const text = "has lost trying to draw cards from empty library";
    expect(classifyLoss(text)).toBe("decked");
    const r = nightly("decked.sim.txt");
    expect(r.warnings).toEqual([]);
    expect(r.games[0]).toMatchObject({ winner: 2 });
    expect(r.games[0]?.lossReasons[1]).toBe(text);
  });

  it("CR 704.5c: a loss from ten poison counters is seen in real output and classified poison", () => {
    const text = "has lost because of obtaining 10 poison counters";
    expect(classifyLoss(text)).toBe("poison");
    const r = nightly("poison.sim.txt");
    expect(r.warnings).toEqual([]);
    expect(r.games[0]).toMatchObject({ winner: 1 });
    expect(r.games[0]?.lossReasons[2]).toBe(text);
  });

  it("CR 104.2b: a spell's alternate win (Simic Ascendancy) is endReason altwin, the winner stays the caster", () => {
    const r = nightly("altwin.sim.txt");
    expect(r.warnings).toEqual([]);
    expect(r.games[0]).toMatchObject({ winner: 0, endReason: "altwin" });
    expect(r.games[0]?.lossReasons).toEqual([
      null,
      "has lost because an opponent has won by spell 'Simic Ascendancy'",
      "has lost because an opponent has won by spell 'Simic Ascendancy'",
      "has lost because an opponent has won by spell 'Simic Ascendancy'",
    ]);
  });

  it("CR 104.2b: every alternate-win card text is classified altwin, whatever the card", () => {
    for (const card of ["Mechanized Production", "Triskaidekaphile", "Simic Ascendancy"]) {
      expect(classifyLoss(`has lost because an opponent has won by spell '${card}'`)).toBe("altwin");
    }
  });

  it("CR 104.2b: an alternate win after an earlier knock-out is still altwin, not the earlier loss reason", () => {
    const r = parseSimOutput(
      "Ai(1)-A vs Ai(2)-B vs Ai(3)-C - one game of Commander\nGame Outcome: Turn 4\n" +
        "Game Outcome: Ai(1)-A has won due to effect of 'Triskaidekaphile'\n" +
        `Game Outcome: Ai(2)-B ${LIFE}\n` +
        "Game Outcome: Ai(3)-C has lost because an opponent has won by spell 'Triskaidekaphile'\n" +
        "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!\n",
    );
    expect(r.warnings).toEqual([]);
    expect(r.games[0]).toMatchObject({ winner: 0, endReason: "altwin" });
  });
});

describe("loss by the effect of a spell (first 2,000-game nightly: Pact of Negation, pods a0482 and a0247)", () => {
  const PACT = "has lost due to effect of spell 'Pact of Negation'";

  it("CR 104.3e: a spell that makes a player lose the game is classified altwin (a spell decided it), not unknown", () => {
    expect(classifyLoss(PACT)).toBe("altwin");
    expect(classifyLoss("has lost due to effect of spell 'Door to Nothingness'")).toBe("altwin");
  });

  it("CR 104.3e: an earlier loss by effect leaves the game's end reason to the last loser, with no warning", () => {
    const r = parseSimOutput(
      readFileSync(join(import.meta.dirname, "real-outcomes", "effect-loss.sim.txt"), "utf8").replace(
        "two games",
        "one game",
      ),
    );
    expect(r.warnings).toEqual([]);
    expect(r.games[0]).toMatchObject({ winner: 0, endReason: "life" });
    expect(r.games[0]?.lossReasons[1]).toBe(PACT);
  });

  it("CR 104.3e: when most of the losers lost to spells (quiet output has no order), the game is altwin", () => {
    const r = parseSimOutput(
      "Ai(1)-A vs Ai(2)-B vs Ai(3)-C - one game of Commander\nGame Outcome: Turn 9\n" +
        "Game Outcome: Ai(1)-A has won because all opponents have lost\n" +
        `Game Outcome: Ai(2)-B ${PACT}\n` +
        `Game Outcome: Ai(3)-C ${PACT}\n` +
        "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!\n",
    );
    expect(r.warnings).toEqual([]);
    expect(r.games[0]).toMatchObject({ winner: 0, endReason: "altwin" });
  });
});

describe("splitGames", () => {
  it("cuts multi-game output into one text per game, each starting with the header line", () => {
    const parts = splitGames(real("verbose-two-clock.stdout.txt"));
    expect(parts).toHaveLength(2);
    for (const p of parts) expect(p.startsWith("Ai(1)-Fixture 1 Y'shtola")).toBe(true);
    expect(parts[0]).toContain("Game Result: Game 1 ended");
    expect(parts[0]).not.toContain("Game Result: Game 2");
    expect(parts[1]).toContain("Stopping slow match as draw");
    expect(parts[1]).toContain("Game Result: Game 2 ended");
  });

  it("keeps a truncated last game", () => {
    const text = real("verbose-two-clock.stdout.txt");
    const parts = splitGames(
      text.slice(0, text.indexOf("Turn: Turn 5 (", text.indexOf("Game Result: Game 1"))),
    );
    expect(parts).toHaveLength(2);
    expect(parts[1]).toContain("Turn: Turn 4 (");
  });
});

describe("placements (T-121b): finishing order from the game log", () => {
  const LOG4 = "Ai(1)-A vs Ai(2)-B vs Ai(3)-C vs Ai(4)-D - one game of Commander";
  const block = (lines: string[], outcomes: string[], result: string): string =>
    [LOG4, ...lines, "Game Outcome: Turn 6", ...outcomes.map((o) => `Game Outcome: ${o}`), result].join("\n");
  const WON = "has won because all opponents have lost";
  const DECKED = "has lost trying to draw cards from empty library";

  it("real verbose fixtures: every logged game has one place per seat, the winner 1st, quiet games none", () => {
    for (const name of RUNS) {
      for (const g of parseSimOutput(run(name)).games) {
        if (!VERBOSE.has(name)) {
          expect(g.placements).toBeUndefined();
          continue;
        }
        expect(g.placements).toHaveLength(g.seats.length);
        if (g.winner !== null) expect(g.placements?.[g.winner]).toBe(1);
        for (const p of g.placements ?? []) expect(p >= 1 && p <= g.seats.length).toBe(true);
      }
    }
  });

  it("CR 800.4a: knock-outs close together are ordered by the last line showing each player in the game", () => {
    const r = parseSimOutput(
      block(
        [
          "Turn: Turn 9 (Ai(1)-A)",
          "Turn: Turn 10 (Ai(2)-B)",
          "Damage: Big Cmdr (5) deals 21 combat damage to Ai(2)-B.",
          "Turn: Turn 11 (Ai(3)-C)",
          "Damage: Big Cmdr (5) deals 21 combat damage to Ai(3)-C.",
          "Turn: Turn 12 (Ai(4)-D)",
          "Life: Life: Ai(1)-A 3 > 0",
        ],
        [`Ai(1)-A ${LIFE}`, `Ai(2)-B ${GENERALS}`, `Ai(3)-C ${GENERALS}`, `Ai(4)-D ${WON}`],
        "Game Result: Game 1 ended in 5 ms. Ai(4)-D has won!",
      ),
    );
    expect(r.games[0]?.placements).toEqual([2, 4, 3, 1]);
  });

  it("CR 704.3, 704.5a: players last seen in one unbroken run of damage and life lines lose together and tie", () => {
    const r = parseSimOutput(
      block(
        [
          "Turn: Turn 1 (Ai(1)-A)",
          "Turn: Turn 2 (Ai(2)-B)",
          "Turn: Turn 3 (Ai(3)-C)",
          "Turn: Turn 4 (Ai(4)-D)",
          "Damage: Dragon (7) deals 9 combat damage to Ai(1)-A.",
          "Damage: Dragon Token (9) deals 9 combat damage to Ai(2)-B.",
          "Life: Life: Ai(1)-A 5 > -4",
          "Life: Life: Ai(2)-B 3 > -6",
          "Turn: Turn 5 (Ai(3)-C)",
          "Damage: Dragon (7) deals 9 combat damage to Ai(3)-C.",
          "Zone Change: Goblin (12) was put into Graveyard from Battlefield.",
          "Life: Life: Ai(3)-C 4 > -5",
        ],
        [`Ai(1)-A ${LIFE}`, `Ai(2)-B ${LIFE}`, `Ai(3)-C ${LIFE}`, `Ai(4)-D ${WON}`],
        "Game Result: Game 1 ended in 5 ms. Ai(4)-D has won!",
      ),
    );
    // A and B went out in one combat damage step: tied, both take the lower place (4th). C's lines are broken by
    // a zone change, but C is alone in its run anyway: 2nd.
    expect(r.games[0]?.placements).toEqual([4, 4, 2, 1]);
  });

  it("CR 704.5b: a player decked on its own turn went out after a player hit earlier that round", () => {
    const r = parseSimOutput(
      block(
        [
          "Turn: Turn 1 (Ai(1)-A)",
          "Life: Life: Ai(1)-A 40 > 30",
          "Turn: Turn 2 (Ai(2)-B)",
          "Turn: Turn 3 (Ai(3)-C)",
          "Turn: Turn 4 (Ai(4)-D)",
          "Life: Life: Ai(2)-B 5 > 0",
          "Turn: Turn 5 (Ai(1)-A)",
          "Turn: Turn 6 (Ai(3)-C)",
          "Life: Life: Ai(3)-C 2 > 0",
        ],
        [`Ai(1)-A ${DECKED}`, `Ai(2)-B ${LIFE}`, `Ai(3)-C ${LIFE}`, `Ai(4)-D ${WON}`],
        "Game Result: Game 1 ended in 5 ms. Ai(4)-D has won!",
      ),
    );
    // B out on turn 4, A decked drawing on turn 5, C out on turn 6.
    expect(r.games[0]?.placements).toEqual([3, 4, 2, 1]);
  });

  it("CR 104.2b: players who lose to an opponent's alternate win lose at once and tie for the lowest place", () => {
    const alt = "has lost because an opponent has won by spell 'Simic Ascendancy'";
    const r = parseSimOutput(
      block(
        [
          "Turn: Turn 1 (Ai(1)-A)",
          "Life: Life: Ai(4)-D 1 > 0",
          "Turn: Turn 2 (Ai(2)-B)",
          "Turn: Turn 3 (Ai(3)-C)",
        ],
        [
          "Ai(1)-A has won due to effect of 'Simic Ascendancy'",
          `Ai(2)-B ${alt}`,
          `Ai(3)-C ${alt}`,
          `Ai(4)-D ${LIFE}`,
        ],
        "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!",
      ),
    );
    expect(r.games[0]).toMatchObject({ winner: 0, endReason: "altwin", placements: [1, 3, 3, 4] });
  });

  it("a clock stop: nobody is 1st, the survivors tie above the player already out", () => {
    const r = parseSimOutput(
      [
        LOG4,
        "Stopping slow match as draw",
        "Turn: Turn 1 (Ai(1)-A)",
        "Life: Life: Ai(3)-C 1 > 0",
        "Turn: Turn 2 (Ai(2)-B)",
        "Game Outcome: Turn 1",
        `Game Outcome: Ai(1)-A ${WON}`,
        `Game Outcome: Ai(2)-B ${WON}`,
        `Game Outcome: Ai(3)-C ${LIFE}`,
        `Game Outcome: Ai(4)-D ${WON}`,
        "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!",
      ].join("\n"),
    );
    expect(r.games[0]).toMatchObject({ winner: null, endReason: "timeout", placements: [3, 3, 4, 3] });
  });

  it("no placements without a log (quiet) or when the result could not be read", () => {
    const quiet = block(
      [],
      [`Ai(1)-A ${WON}`, `Ai(2)-B ${LIFE}`, `Ai(3)-C ${LIFE}`, `Ai(4)-D ${LIFE}`],
      "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!",
    );
    expect(parseSimOutput(quiet).games[0]?.placements).toBeUndefined();
    const cut = [LOG4, "Turn: Turn 1 (Ai(1)-A)", "Life: Life: Ai(2)-B 40 > 30"].join("\n");
    expect(parseSimOutput(cut).games[0]).toMatchObject({ endReason: "unknown" });
    expect(parseSimOutput(cut).games[0]?.placements).toBeUndefined();
  });
});
