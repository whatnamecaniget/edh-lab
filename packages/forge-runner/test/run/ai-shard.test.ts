import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { deckAi, runShard } from "../../src/run/shard.ts";
import type { GameRecord } from "../../src/run/types.ts";
import { cleanTmp, deck, FAKE, fakeForgeDir, gauntlet, pod, scenario, tmp } from "./helpers.ts";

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

const calls = (state: string): { seed: string; ai: string[] | null; mc: string | null }[] =>
  readFileSync(join(state, "calls.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));

const jsonl = (file: string): GameRecord[] =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as GameRecord);

const decks = gauntlet([
  { ...deck("reckless"), ai: { profile: "Reckless" } } as ReturnType<typeof deck>,
  { ...deck("mc"), ai: { mc: "on" } } as ReturnType<typeof deck>,
  deck("b"),
  deck("c"),
  deck("d"),
]);
const base = () => ({
  decks,
  forgeDir,
  outDir,
  concurrency: 1,
  timeoutSec: 30,
  keepLogs: "none" as const,
  command: FAKE,
});

describe("runShard with AI settings (T-110)", () => {
  it("starts Forge with -a by seat and -mc, records the seats' settings, and leaves plain pods alone", async () => {
    const state = scenario(root, { stdout: "verbose.stdout.txt" });
    const plan = [
      pod("n-r0001", ["b", "reckless", "c", "d"], 1),
      pod("n-r0002", ["mc", "b", "c", "d"], 2),
      pod("n-r0003", ["b", "c", "d", "reckless"], 3),
      pod("n-a0001", ["b", "c", "d", "b"], 4),
    ];
    await runShard({ ...base(), plan });
    expect(calls(state).map((c) => [c.seed, c.ai, c.mc])).toEqual([
      ["1", ["Default", "Reckless", "Default", "Default"], null],
      ["2", null, "on"],
      ["3", ["Default", "Default", "Default", "Reckless"], null],
      ["4", null, null],
    ]);
    const records = jsonl(join(outDir, "results.jsonl"));
    expect(records.map((r) => r.ai)).toEqual([
      [null, { profile: "Reckless" }, null, null],
      [{ mc: "on" }, null, null, null],
      [null, null, null, { profile: "Reckless" }],
      undefined,
    ]);
    expect("ai" in (records[3] as GameRecord)).toBe(false);
    // The fake Forge adds " [<profile>]" to the header under -a, as Forge does: winners are still read.
    expect(records.map((r) => [r.winner !== null, r.endReason])).toEqual(records.map(() => [true, "life"]));
  });

  it("refuses a pod mixing Monte Carlo modes, or a deck with a bad setting, before playing anything", async () => {
    const state = scenario(root, { stdout: "verbose.stdout.txt" });
    const mixed = gauntlet([
      ...decks.decks,
      { ...deck("max"), ai: { mc: "max" } } as ReturnType<typeof deck>,
    ]);
    await expect(
      runShard({ ...base(), decks: mixed, plan: [pod("n-r0001", ["mc", "max", "b", "c"], 1)] }),
    ).rejects.toThrow(/pod n-r0001: a pod cannot mix Monte Carlo modes/);
    const bad = gauntlet([{ ...deck("x"), ai: { profile: "-q" } } as ReturnType<typeof deck>]);
    expect(() => deckAi(bad)).toThrow(/deck x has no valid ai/);
    await expect(
      runShard({ ...base(), decks: bad, plan: [pod("n-r0001", ["x", "x", "x", "x"], 1)] }),
    ).rejects.toThrow(/deck x has no valid ai/);
    expect(() => readFileSync(join(state, "calls.jsonl"), "utf8")).toThrow();
  });
});
