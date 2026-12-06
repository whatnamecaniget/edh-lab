import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { collectCalibration, DO_NOTHING_PREFIX } from "../../src/calibrate/collect.ts";
import { decodeReplay } from "../../src/replay/index.ts";
import { DO_NOTHING_IDS, deckFiles, doNothingDecks } from "../../src/run/decks.ts";
import { retryHeap, runShard } from "../../src/run/shard.ts";
import { type GameRecord, MAX_REPLAY_WARNINGS, MAX_WARNINGS } from "../../src/run/types.ts";
import { cleanTmp, deck, FAKE, fakeForgeDir, gauntlet, pod, scenario, tmp } from "./helpers.ts";

const decks = gauntlet([
  deck("a"),
  deck("b", [{ name: "Not A Real Card" }]),
  deck("c"),
  deck("d"),
  deck("e"),
]);

let root: string;
let forgeDir: string;
let outDir: string;
beforeEach(() => {
  root = tmp();
  forgeDir = fakeForgeDir(root);
  outDir = join(root, "out");
});
afterEach(() => {
  delete process.env.FAKE_FORGE;
});
afterAll(cleanTmp);

const calls = (
  state: string,
): {
  cwd: string;
  seed: string;
  decks: string[];
  games: string;
  clock: string;
  quiet: boolean;
  xmx: string;
}[] =>
  readFileSync(join(state, "calls.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));

const jsonl = (file: string): GameRecord[] =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as GameRecord);

const base = () => ({
  decks,
  forgeDir,
  outDir,
  concurrency: 2,
  timeoutSec: 30,
  keepLogs: "sample" as const,
  sample: [] as string[],
  command: FAKE,
});

describe("runShard with a fake Forge", () => {
  it("writes the decks, plays every pod from the install dir and records one game per pod in plan order", async () => {
    const state = scenario(root, { stdout: "verbose.stdout.txt", stderr: "verbose.stderr.txt" });
    const plan = [pod("n-a0001", ["a", "b", "c", "d"], 11), pod("n-a0002", ["e", "a", "b", "c"], 12)];
    const r = await runShard({ ...base(), plan });

    expect(readdirSync(join(outDir, "decks")).sort()).toEqual([
      "d001.dck",
      "d002.dck",
      "d003.dck",
      "d004.dck",
      "d005.dck",
    ]);
    expect(readFileSync(join(outDir, "decks", "d002.dck"), "utf8")).toContain("1 Not A Real Card");
    const c = calls(state);
    expect(c).toHaveLength(2);
    expect(c.every((x) => x.cwd === forgeDir && !x.quiet && x.games === "1")).toBe(true);
    expect(c.map((x) => x.seed).sort()).toEqual(["11", "12"]);
    expect(c.find((x) => x.seed === "12")?.decks).toEqual(["d005.dck", "d001.dck", "d002.dck", "d003.dck"]);

    expect(r).toMatchObject({
      pods: 2,
      played: 2,
      games: 2,
      timeouts: 0,
      retries: 0,
      failures: [],
      skipped: [],
    });
    const lines = jsonl(join(outDir, "results.jsonl"));
    expect(lines).toEqual(r.results);
    expect(lines[0]).toEqual({
      podId: "n-a0001-g1",
      seats: ["a", "b", "c", "d"],
      winner: 0,
      turns: 45,
      endReason: "life",
      ms: 11322,
      firstSeat: 2,
      placements: [1, 3, 2, 4],
    });
    expect(lines[1]?.podId).toBe("n-a0002-g1");
    expect(lines[1]?.seats).toEqual(["e", "a", "b", "c"]);
    expect(JSON.parse(readFileSync(join(outDir, "unknown-cards.json"), "utf8"))).toEqual({});
    const shardJson = JSON.parse(readFileSync(join(outDir, "shard.json"), "utf8"));
    expect(shardJson.results).toBeUndefined();
    expect(shardJson.games).toBe(2);
  });

  it("plays several games per Forge process (-n) and names them <pod>-g<n>", async () => {
    scenario(root, { stdout: "quiet.stdout.txt" });
    const r = await runShard({ ...base(), plan: [pod("n-a0001", ["a", "b", "c", "d"], 1)], gamesPerPod: 3 });
    expect(r.results.map((g) => g.podId)).toEqual(["n-a0001-g1", "n-a0001-g2", "n-a0001-g3"]);
    expect(r.results.map((g) => g.ms)).toEqual([20468, 61691, 13477]);
  });

  it("counts a game Forge's clock stopped as a timeout with no winner, and keeps its log", async () => {
    scenario(root, { stdout: "timeout.stdout.txt", stderr: "timeout.stderr.txt" });
    const r = await runShard({ ...base(), plan: [pod("n-a0001", ["a", "b", "c", "d"], 3)] });
    expect(r.timeouts).toBe(1);
    expect(r.results[0]).toMatchObject({ winner: null, endReason: "timeout" });
    expect(r.logs).toEqual(["logs/n-a0001.log.gz"]);
    const text = gunzipSync(readFileSync(join(outDir, "logs", "n-a0001.log.gz"))).toString("utf8");
    expect(text).toBe(
      readFileSync(join(import.meta.dirname, "../../fixtures/real/timeout.stdout.txt"), "utf8"),
    );
  });

  it("kills a pod at the wall-clock limit: finished games count, the rest are timeouts, and it is not retried", async () => {
    const state = scenario(root, { stdout: "verbose.stdout.txt", hangMs: 30_000 });
    const r = await runShard({
      ...base(),
      plan: [pod("n-a0001", ["a", "b", "c", "d"], 4)],
      gamesPerPod: 2,
      timeoutSec: 1.5,
    });
    expect(r.results.map((g) => [g.podId, g.winner, g.endReason])).toEqual([
      ["n-a0001-g1", 0, "life"],
      ["n-a0001-g2", null, "timeout"],
    ]);
    expect(r.timeouts).toBe(1);
    expect(r.retries).toBe(0);
    expect(r.failures).toEqual([]);
    expect(calls(state)).toHaveLength(1);
    expect(r.logs).toEqual(["logs/n-a0001.log.gz"]);
  }, 20_000);

  it("retries a crashed pod once and keeps only the retry's results", async () => {
    const state = scenario(
      root,
      { stdout: "verbose.stdout.txt" },
      { "5": { stdout: "verbose.stdout.txt", failTimes: 1 } },
    );
    const r = await runShard({
      ...base(),
      plan: [pod("n-a0001", ["a", "b", "c", "d"], 5), pod("n-a0002", ["e", "b", "c", "d"], 6)],
    });
    expect(r.retries).toBe(1);
    expect(r.failures).toEqual([]);
    expect(r.results.map((g) => g.podId)).toEqual(["n-a0001-g1", "n-a0002-g1"]);
    expect(calls(state).filter((c) => c.seed === "5")).toHaveLength(2);
  });

  it("starts Forge with a 3g heap and retries a pod that ran out of memory with 4g", async () => {
    const state = scenario(
      root,
      { stdout: "verbose.stdout.txt" },
      { "5": { stdout: "verbose.stdout.txt", oomTimes: 1 } },
    );
    const r = await runShard({
      ...base(),
      plan: [pod("n-a0001", ["a", "b", "c", "d"], 5), pod("n-a0002", ["e", "b", "c", "d"], 6)],
    });
    expect(r.retries).toBe(1);
    expect(r.failures).toEqual([]);
    expect(
      calls(state)
        .filter((c) => c.seed === "5")
        .map((c) => c.xmx),
    ).toEqual(["-Xmx3g", "-Xmx4g"]);
    expect(
      calls(state)
        .filter((c) => c.seed === "6")
        .map((c) => c.xmx),
    ).toEqual(["-Xmx3g"]);
  });

  it("retries a plain crash with the same heap", async () => {
    const state = scenario(root, { stdout: "verbose.stdout.txt" }, { "5": { failTimes: 1 } });
    await runShard({ ...base(), plan: [pod("n-a0001", ["a", "b", "c", "d"], 5)] });
    expect(calls(state).map((c) => c.xmx)).toEqual(["-Xmx3g", "-Xmx3g"]);
  });

  it("records a pod that crashes twice as a failure, with no results", async () => {
    scenario(root, { stdout: "verbose.stdout.txt" }, { "7": { failTimes: 2 } });
    const r = await runShard({
      ...base(),
      plan: [pod("n-a0001", ["a", "b", "c", "d"], 7), pod("n-a0002", ["e", "b", "c", "d"], 8)],
    });
    expect(r.retries).toBe(1);
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]).toMatchObject({
      podId: "n-a0001",
      attempts: 2,
      exitCode: 1,
      message: "exit code 1",
    });
    expect(r.failures[0]?.stderrTail).toContain("NullPointerException");
    expect(r.results.map((g) => g.podId)).toEqual(["n-a0002-g1"]);
    expect(JSON.parse(readFileSync(join(outDir, "shard.json"), "utf8")).failures).toHaveLength(1);
  });

  it("treats exit 0 without a finished game as a crash", async () => {
    scenario(root, { stdout: "quiet.stderr.txt" });
    const r = await runShard({ ...base(), plan: [pod("n-a0001", ["a", "b", "c", "d"], 9)] });
    expect(r.failures[0]?.message).toBe("0 of 1 games finished");
  });

  it("lists unknown cards with the decks that hold them (all seats when no deck lists the name)", async () => {
    scenario(root, { stdout: "unknown-cards.stdout.txt", stderr: "unknown-cards.stderr.txt" });
    const r = await runShard({ ...base(), plan: [pod("n-a0001", ["a", "b", "c", "d"], 10)] });
    expect(r.unknownCards).toEqual({
      "Brazen Borrower // Petty Theft": ["a", "b", "c", "d"],
      "Delver of Secrets // Insectile Aberration": ["a", "b", "c", "d"],
      "Not A Real Card": ["b"],
    });
    expect(JSON.parse(readFileSync(join(outDir, "unknown-cards.json"), "utf8"))).toEqual(r.unknownCards);
  });

  it("reports parser warnings by pod (an unclassified loss text)", async () => {
    const seat = (n: number) => `Ai(${n})-P${n}`;
    const stdoutText = [
      `${seat(1)} vs ${seat(2)} vs ${seat(3)} vs ${seat(4)} - one game of Commander seed 1`,
      "Game Outcome: Match Duration 1m : 49s",
      "Game Outcome: Turn 57",
      `Game Outcome: ${seat(1)} has lost because life total reached 0`,
      `Game Outcome: ${seat(2)} has won because all opponents have lost`,
      `Game Outcome: ${seat(3)} has lost for unknown reason (this is a bug)`,
      `Game Outcome: ${seat(4)} has lost because life total reached 0`,
      "",
      `Game Result: Game 1 ended in 109809 ms. ${seat(2)} has won!`,
      "",
    ].join("\n");
    scenario(root, { stdoutText });
    const r = await runShard({ ...base(), plan: [pod("n-a0001", ["a", "b", "c", "d"], 1)] });
    expect(r.results[0]).toMatchObject({ winner: 1, ms: 109809 });
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/^n-a0001: game 1: unclassified loss text/);
    expect(JSON.parse(readFileSync(join(outDir, "shard.json"), "utf8")).warnings).toEqual(r.warnings);
  });

  it("stops starting pods when the time budget is used up and reports the skipped ones", async () => {
    scenario(root, { stdout: "verbose.stdout.txt" });
    let calls = 0;
    const r = await runShard({
      ...base(),
      concurrency: 1,
      budgetSec: 10,
      now: () => calls++ * 6000, // start, then 6 s before pod 1, 12 s before pod 2
      plan: [
        pod("n-a0001", ["a", "b", "c", "d"], 1),
        pod("n-a0002", ["e", "b", "c", "d"], 2),
        pod("n-a0003", ["a", "e", "c", "d"], 3),
      ],
    });
    expect(r.played).toBe(1);
    expect(r.skipped).toEqual(["n-a0002", "n-a0003"]);
    expect(r.games).toBe(1);
  });

  it("keeps logs: sample pods only, all, or none (not even timeouts)", async () => {
    scenario(root, { stdout: "verbose.stdout.txt" }, { "3": { stdout: "timeout.stdout.txt" } });
    const plan = [
      pod("n-a0001", ["a", "b", "c", "d"], 1),
      pod("n-a0002", ["e", "b", "c", "d"], 2),
      pod("n-a0003", ["a", "e", "c", "d"], 3),
    ];
    const sample = await runShard({ ...base(), plan, sample: ["n-a0002"] });
    expect(sample.logs).toEqual(["logs/n-a0002.log.gz", "logs/n-a0003.log.gz"]);
    const all = await runShard({ ...base(), plan, outDir: join(root, "all"), keepLogs: "all" });
    expect(all.logs).toHaveLength(3);
    const none = await runShard({ ...base(), plan, outDir: join(root, "none"), keepLogs: "none" });
    expect(none.logs).toEqual([]);
    expect(existsSync(join(root, "none", "logs", "n-a0003.log.gz"))).toBe(false);
  });

  it("keeps the log of a pod whose output the parser warned about (an unclassified loss text), outside the sample", async () => {
    const loss = "has lost for unknown reason (this is a bug)";
    const text =
      "Ai(1)-A vs Ai(2)-B vs Ai(3)-C vs Ai(4)-D - one game of Commander seed 4\nGame Outcome: Turn 9\n" +
      "Game Outcome: Ai(1)-A has won because all opponents have lost\n" +
      `Game Outcome: Ai(2)-B ${loss}\nGame Outcome: Ai(3)-C ${loss}\nGame Outcome: Ai(4)-D ${loss}\n` +
      "Game Result: Game 1 ended in 5 ms. Ai(1)-A has won!\n";
    scenario(root, { stdout: "verbose.stdout.txt" }, { "3": { stdoutText: text } });
    const r = await runShard({
      ...base(),
      plan: [pod("n-a0001", ["a", "b", "c", "d"], 1), pod("n-a0003", ["a", "e", "c", "d"], 3)],
    });
    expect(r.warnings.join(" ")).toMatch(/n-a0003: .*unclassified loss text/);
    expect(r.logs).toEqual(["logs/n-a0003.log.gz"]);
  });

  it("plays calibration pods with their own games per pod and clock, logs in logs/calibration/, readable by T-075", async () => {
    // The fake prints the real verbose capture with its seat names replaced by our .dck Name= values.
    const calDecks = gauntlet([
      { ...deck("x"), commanders: [{ oid: "y", name: "Y'shtola, Night's Blessed" }] },
      deck("a"),
      deck("b"),
      deck("c"),
      deck("d"),
      ...doNothingDecks(),
    ]);
    const names = new Map(deckFiles(calDecks).map((f) => [f.id, /^Name=(.*)$/m.exec(f.text)?.[1]]));
    expect(DO_NOTHING_IDS.map((id) => names.get(id))).toEqual(
      [1, 2, 3].map((n) => `${DO_NOTHING_PREFIX} ${n}`),
    );
    const fixture = readFileSync(join(import.meta.dirname, "../../fixtures/real/verbose.stdout.txt"), "utf8");
    const seatNames = [names.get("x"), ...DO_NOTHING_IDS.map((id) => names.get(id))] as string[];
    const stdoutText = [
      "Fixture 1 Y'shtola, Night's Blessed",
      "Fixture 2 Krenko, Mob Boss",
      "Fixture 3 Tifa Lockhart",
      "Fixture 4 Edgar Markov",
    ].reduce((text, from, i) => text.split(from).join(seatNames[i] as string), fixture);
    const state = scenario(root, { stdout: "verbose.stdout.txt" }, { "21": { stdoutText } });

    const plan = [pod("n-c0001", ["x", ...DO_NOTHING_IDS], 21), pod("n-a0001", ["a", "b", "c", "d"], 22)];
    const r = await runShard({
      ...base(),
      decks: calDecks,
      plan,
      gamesPerPod: 2,
      clockSec: 240,
      calibration: { pods: ["n-c0001"], gamesPerPod: 1, clockSec: 300 },
    });
    const c = calls(state);
    expect(c.find((x) => x.seed === "21")).toMatchObject({ games: "1", clock: "300" });
    expect(c.find((x) => x.seed === "22")).toMatchObject({ games: "2", clock: "240" });
    expect(r.logs).toContain("logs/calibration/n-c0001.log.gz");
    expect(r.logs).not.toContain("logs/n-c0001.log.gz");
    expect(r.results.filter((g) => g.podId.startsWith("n-c0001"))).toHaveLength(1);

    const text = gunzipSync(readFileSync(join(outDir, "logs", "calibration", "n-c0001.log.gz"))).toString(
      "utf8",
    );
    const collected = collectCalibration(
      [{ file: "n-c0001.log.gz", text }],
      [{ id: "x", name: "Deck x", commanders: ["Y'shtola, Night's Blessed"] }],
    );
    expect(collected.warnings).toEqual([]);
    expect(collected.games).toBe(1);
    expect(collected.byDeck.x).toHaveLength(1);
  });

  it("fails fast on a pod naming a deck that is not in the decks file, or without a Forge jar", async () => {
    scenario(root, { stdout: "verbose.stdout.txt" });
    await expect(runShard({ ...base(), plan: [pod("p", ["a", "b", "c", "zz"], 1)] })).rejects.toThrow(/zz/);
    await expect(
      runShard({ ...base(), forgeDir: join(root, "nowhere-dir"), plan: [pod("p", ["a", "b", "c", "d"], 1)] }),
    ).rejects.toThrow();
  });

  it("crashes (and retries) when Forge is not started from its install dir", async () => {
    scenario(root, {});
    const r = await runShard({ ...base(), jar: "missing.jar", plan: [pod("p", ["a", "b", "c", "d"], 1)] });
    expect(r.failures[0]?.stderrTail).toContain("MissingResourceException");
    expect(r.retries).toBe(1);
  });

  describe("replays option", () => {
    const fixture = (name: string): string =>
      readFileSync(join(import.meta.dirname, "../../fixtures/real", name), "utf8");
    /** A real verbose capture with its seat names replaced by our .dck Name= values (Deck a .. Deck d). */
    const asOurs = (name: string): string =>
      ["Fixture 1", "Fixture 2", "Fixture 3", "Fixture 4"].reduce(
        (text, from, i) => text.split(from).join(`Deck ${"abcd"[i]}`),
        fixture(name),
      );

    it("converts every game of each kept sample log to replays/<pod id>-g<n>.json.gz", async () => {
      scenario(root, { stdoutText: asOurs("verbose-two-clock.stdout.txt") });
      const plan = [pod("n-a0001", ["a", "b", "c", "d"], 1)];
      const r = await runShard({ ...base(), plan, sample: ["n-a0001"], gamesPerPod: 2, replays: true });
      expect(r.warnings).toEqual([]);
      expect(r.replays).toEqual(["replays/n-a0001-g1.json.gz", "replays/n-a0001-g2.json.gz"]);
      expect(readdirSync(join(outDir, "replays")).sort()).toEqual([
        "n-a0001-g1.json.gz",
        "n-a0001-g2.json.gz",
      ]);
      const g1 = decodeReplay(readFileSync(join(outDir, "replays", "n-a0001-g1.json.gz")));
      expect(g1.gameId).toBe("n-a0001-g1");
      expect(g1.seats).toEqual(["Deck a", "Deck b", "Deck c", "Deck d"]);
      expect(r.results.map((g) => g.podId)).toContain("n-a0001-g1");
    });

    it("writes no replays unless asked, and none for calibration pods", async () => {
      scenario(root, { stdoutText: asOurs("verbose.stdout.txt") });
      const plan = [pod("n-a0001", ["a", "b", "c", "d"], 1)];
      const off = await runShard({ ...base(), plan, sample: ["n-a0001"] });
      expect(off.replays).toEqual([]);
      expect(existsSync(join(outDir, "replays"))).toBe(false);
      const cal = await runShard({
        ...base(),
        plan,
        outDir: join(root, "cal"),
        calibration: { pods: ["n-a0001"], gamesPerPod: 1, clockSec: 300 },
        replays: true,
      });
      expect(cal.logs).toEqual(["logs/calibration/n-a0001.log.gz"]);
      expect(cal.replays).toEqual([]);
      expect(existsSync(join(root, "cal", "replays"))).toBe(false);
    });

    it("a game that cannot be converted is a warning, not a shard failure", async () => {
      // The log holds one game; the pod asks for two, so game 2 has a record (a timeout) but no log text.
      scenario(root, { stdoutText: asOurs("verbose.stdout.txt"), hangMs: 30_000 });
      const r = await runShard({
        ...base(),
        plan: [pod("n-a0001", ["a", "b", "c", "d"], 1)],
        sample: ["n-a0001"],
        gamesPerPod: 2,
        timeoutSec: 1.5,
        replays: true,
      });
      expect(r.failures).toEqual([]);
      expect(r.replays).toEqual(["replays/n-a0001-g1.json.gz"]);
      expect(r.warnings).toEqual([
        expect.stringMatching(/^n-a0001-g2: replay not written \(no game 2 in the log/),
      ]);
    }, 20_000);

    it("replay warnings have their own cap and do not use up the game-warning cap", async () => {
      const seat = (n: number) => `Ai(${n})-P${n}`;
      const played = MAX_WARNINGS + 5;
      const games = played + MAX_REPLAY_WARNINGS + 10;
      const block = (g: number): string[] => [
        "Game Outcome: Turn 5",
        `Game Outcome: ${seat(1)} has lost because life total reached 0`,
        `Game Outcome: ${seat(2)} has won because all opponents have lost`,
        `Game Outcome: ${seat(3)} has lost for unknown reason (this is a bug)`,
        `Game Outcome: ${seat(4)} has lost because life total reached 0`,
        "",
        `Game Result: Game ${g} ended in 1000 ms. ${seat(2)} has won!`,
        "",
      ];
      const stdoutText = [
        `${seat(1)} vs ${seat(2)} vs ${seat(3)} vs ${seat(4)} - ${games} games of Commander seed 1`,
        ...Array.from({ length: played }, (_, i) => block(i + 1)).flat(),
      ].join("\n");
      // Forge plays `played` games (each with a game warning), then the clock hangs: the rest are timeouts with a
      // record but no log text, so their replays fail.
      scenario(root, { stdoutText, hangMs: 30_000 });
      const r = await runShard({
        ...base(),
        plan: [pod("n-a0001", ["a", "b", "c", "d"], 1)],
        sample: ["n-a0001"],
        gamesPerPod: games,
        timeoutSec: 1.5,
        replays: true,
      });
      const replayWarnings = r.warnings.filter((w) => /replay not written/.test(w));
      expect(r.warnings.length - replayWarnings.length).toBe(MAX_WARNINGS);
      expect(replayWarnings).toHaveLength(MAX_REPLAY_WARNINGS);
    }, 30_000);
  });
});

describe("retryHeap", () => {
  it("gives an out-of-memory retry 4g, or the shard's own heap when that is already larger", () => {
    expect(retryHeap(undefined)).toBe("4g");
    expect(retryHeap("2g")).toBe("4g");
    expect(retryHeap("4g")).toBe("4g");
    expect(retryHeap("6g")).toBe("6g");
    expect(retryHeap("8192m")).toBe("8192m");
  });
});
