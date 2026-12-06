/** End to end with a mocked writer: request in, guide/<deckKey>.json out (or nothing on failure). */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deckKey, type PodResult } from "@edh-lab/core";
import { afterEach, describe, expect, it } from "vitest";
import { createLogger } from "../src/log.ts";
import { GUIDE_FILE_SCHEMA, type GuideFile, type RunInput, runGuides } from "../src/run.ts";
import { BAD_GUIDE, CARDS, DECK, guide, request } from "./fixtures.ts";
import { scripted } from "./helpers.ts";

const TOKEN = "sk-ant-oat01-NEVER-LOG-ME-0987654321";
const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "guide-run-"));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function logger() {
  const lines: string[] = [];
  const log = createLogger({ secrets: [TOKEN], sink: (_l, line) => lines.push(line) });
  return { log, lines };
}

const pod = (id: string, seats: string[], winner: number | null): PodResult => ({
  podId: id,
  seats,
  winner,
  turns: 9,
  endReason: winner === null ? "draw" : "win",
});

/** A small results file: deck-1 played 2 pods against a1..a3 and won one. */
const RESULTS = (() => {
  const seats = ["deck-1", "a1", "a2", "a3"];
  const pods = [pod("2026-12-05-a0001", seats, 0), pod("2026-12-05-a0002", seats, 1)];
  const stat = (deck: string, wins: number) => ({
    deck,
    games: 2,
    wins,
    draws: 0,
    bySeat: [{ games: 2, wins }],
    winRate: { p: wins / 2, lo: 0, hi: 1 },
    meanWinTurn: wins > 0 ? 9 : null,
    vsDeck: {},
  });
  return {
    schema: 1,
    date: "2026-12-05",
    pods,
    stats: [stat("deck-1", 1), stat("a1", 1), stat("a2", 0), stat("a3", 0)],
    decks: [
      { id: "deck-1", name: "Atraxa counters", commanders: ["Atraxa, Praetors' Voice"] },
      { id: "a1", name: "Krenko goblins", commanders: ["Krenko, Mob Boss"] },
    ],
  };
})();

const base = (over: Pick<RunInput, "writer" | "log"> & Partial<RunInput>): RunInput => ({
  request: request(),
  cards: CARDS,
  results: null,
  outDir: tmp(),
  model: "test-model",
  goldfishGames: 50,
  now: new Date("2026-12-06T10:00:00Z"),
  ...over,
});

describe("runGuides", () => {
  it("writes guide/<deckKey>.json with the checked guide and its provenance", async () => {
    const { log, lines } = logger();
    const writer = scripted([JSON.stringify(guide())]);
    const opts = base({ writer, log, results: RESULTS });
    const r = await runGuides(opts);
    expect(r.ok).toBe(true);
    const key = deckKey(DECK);
    const path = join(opts.outDir, "guide", `${key}.json`);
    expect(r.written).toEqual([path]);
    const file = JSON.parse(readFileSync(path, "utf8")) as GuideFile;
    expect(file).toMatchObject({
      schema: GUIDE_FILE_SCHEMA,
      deckKey: key,
      deckId: "deck-1",
      deckName: "Atraxa counters",
      generatedAt: "2026-12-06T10:00:00.000Z",
      model: "test-model",
      attempts: 1,
      check: { ok: true },
      sources: { goldfishGames: 50, matchupDate: "2026-12-05" },
    });
    expect(file.check.cards).toContain("Sol Ring");
    expect(file.guide).toEqual(guide());
    expect(lines.join("\n")).not.toContain(TOKEN);
  });

  it("puts the deck list, the deck facts, goldfish numbers and the matchup report in the prompt", async () => {
    const { log } = logger();
    const writer = scripted([JSON.stringify(guide())]);
    await runGuides(base({ writer, log, results: RESULTS }));
    const p = writer.prompts[0] ?? "";
    expect(p).toContain("30 Forest");
    expect(p).toContain('"commanders": ["Atraxa, Praetors\' Voice"]');
    expect(p).toContain('"colourIdentity": "WUBG"');
    expect(p).toContain('"cardCount": 33');
    expect(p).toMatch(/Goldfish \(50 games/);
    expect(p).toMatch(/Forge results \(2026-12-05,/);
    expect(p).toContain("Krenko goblins");
  });

  it("says there is no matchup report when the deck is not in the results", async () => {
    const { log } = logger();
    const writer = scripted([JSON.stringify(guide())]);
    const other = { ...RESULTS, stats: RESULTS.stats.filter((s) => s.deck !== "deck-1") };
    const r = await runGuides(base({ writer, log, results: other }));
    expect(r.ok).toBe(true);
    expect(writer.prompts[0]).toContain("No Forge results for this deck yet");
  });

  it("retries a bad response and writes the good one", async () => {
    const { log, lines } = logger();
    const writer = scripted([JSON.stringify(BAD_GUIDE), JSON.stringify(guide())]);
    const opts = base({ writer, log });
    const r = await runGuides(opts);
    expect(r.ok).toBe(true);
    expect(writer.prompts).toHaveLength(2);
    expect(lines.some((l) => l.includes("attempt 1") && l.includes("Sol Rign"))).toBe(true);
  });

  it("fails with a clear message and writes nothing after three bad responses", async () => {
    const { log, lines } = logger();
    const bad = JSON.stringify(BAD_GUIDE);
    const writer = scripted([bad, bad, bad]);
    const opts = base({ writer, log });
    const r = await runGuides(opts);
    expect(r.ok).toBe(false);
    expect(r.written).toEqual([]);
    expect(r.failures[0]?.deck).toBe("Atraxa counters");
    expect(lines.join("\n")).toMatch(/Atraxa counters: no valid guide after 3 attempts/);
    expect(existsSync(join(opts.outDir, "guide"))).toBe(false);
  });

  it("writes nothing for any deck when one deck of the request fails", async () => {
    const { log } = logger();
    const second = { ...DECK, id: "deck-2", name: "Second", cards: DECK.cards.slice(1) };
    const bad = JSON.stringify(BAD_GUIDE);
    const writer = scripted([JSON.stringify(guide()), bad, bad, bad]);
    const opts = base({ writer, log, request: request([DECK, second]) });
    const r = await runGuides(opts);
    expect(r.ok).toBe(false);
    expect(existsSync(join(opts.outDir, "guide")) ? readdirSync(join(opts.outDir, "guide")) : []).toEqual([]);
  });

  it("picks one deck with deckId and fails clearly on an unknown id", async () => {
    const { log } = logger();
    const second = { ...DECK, id: "deck-2", name: "Second" };
    const writer = scripted([JSON.stringify(guide())]);
    const r = await runGuides(base({ writer, log, request: request([DECK, second]), deckId: "deck-2" }));
    expect(r.ok).toBe(true);
    expect(writer.prompts).toHaveLength(1);
    await expect(runGuides(base({ writer, log, deckId: "nope" }))).rejects.toThrow(/no deck "nope"/);
  });

  it("warns about unmatched lines of the owner's list and tells the writer the list is incomplete", async () => {
    const { log, lines } = logger();
    const writer = scripted([JSON.stringify(guide())]);
    const partial = { ...DECK, unmatched: [{ name: "Mystery Proxy", qty: 2 }] };
    const r = await runGuides(base({ writer, log, request: request([partial]) }));
    expect(r.ok).toBe(true);
    expect(lines.some((l) => l.includes("unmatched") && l.includes("2 Mystery Proxy"))).toBe(true);
    expect(writer.prompts[0]).toContain("2 card(s) of the owner's list could not be matched");
    expect(writer.prompts[0]).not.toContain("Mystery Proxy");
    // The key is core's deckKey, which counts unmatched lines: a different list, a different file.
    expect(r.written[0]).toContain(deckKey(partial));
    expect(deckKey(partial)).not.toBe(deckKey(DECK));
  });

  it("refuses a deck whose cards are not in cards.json.gz, naming them", async () => {
    const { log } = logger();
    const writer = scripted([JSON.stringify(guide())]);
    const ghost = { ...DECK, cards: [...DECK.cards, { oid: "missing", name: "Ghost Card", qty: 1 }] };
    await expect(runGuides(base({ writer, log, request: request([ghost]) }))).rejects.toThrow(/Ghost Card/);
    expect(writer.prompts).toEqual([]);
  });
});
