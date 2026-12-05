import { writeFileSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { type CompactCard, type EdhrecInput, validateCommanderDeck } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { pickArchetypes } from "../src/gauntlet/pick.ts";
import { buildGauntletDecks, runGauntlet } from "../src/gauntlet/run.ts";

const WUBRG = [..."WUBRG"];
const NAMES: Record<string, string> = { W: "Plains", U: "Island", B: "Swamp", R: "Mountain", G: "Forest" };
const THEMES = ["tokens", "aggro", "control", "combo", "ramp", "elves", "voltron", "stax", "storm", "dredge"];

const base = (oid: string, name: string, ci: string, type: string): CompactCard => ({
  oid,
  name,
  layout: "normal",
  mc: "",
  mv: 2,
  type,
  text: "",
  ci,
  colors: ci,
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
});

const subsets = (): string[] => {
  const out: string[] = [];
  for (let m = 0; m < 32; m++) out.push(WUBRG.filter((_, i) => m & (1 << i)).join(""));
  return out;
};

interface Fixture {
  cards: CompactCard[];
  edhrec: EdhrecInput;
}

/** Commanders for every colour combination, each with a list of 120 colourless filler cards. */
function fixture(opts: { fillers?: number; basics?: boolean } = {}): Fixture {
  const fillers = Array.from({ length: opts.fillers ?? 120 }, (_, i) =>
    base(`f-${i}`, `Filler ${i}`, "", "Artifact"),
  );
  const cards: CompactCard[] = [...fillers];
  if (opts.basics !== false) {
    for (const c of WUBRG) cards.push(base(`b-${c}`, NAMES[c] as string, "", `Basic Land — ${NAMES[c]}`));
  }
  const commanders: Record<string, EdhrecInput["commanders"][string]> = {};
  subsets().forEach((ci, i) => {
    const oid = `c-${ci || "C"}`;
    cards.push(base(oid, `Commander ${ci || "C"}`, ci, "Legendary Creature — Test"));
    commanders[oid] = {
      n: i + 1,
      deckCount: 10000 + i * 1000,
      themes: [THEMES[i % THEMES.length] as string, THEMES[(i + 3) % THEMES.length] as string],
      cards: fillers.map((f, j) => [f.oid, 90 - j * 0.5, 0.1] as const),
    };
  });
  // Too few decks to be picked.
  commanders["c-W"] = { ...(commanders["c-W"] as EdhrecInput["commanders"][string]), deckCount: 100 };
  return { cards, edhrec: { commanders } };
}

describe("pickArchetypes", () => {
  const { cards, edhrec } = fixture();
  const byOid = new Map(cards.map((c) => [c.oid, c]));

  it("is deterministic", () => {
    const a = pickArchetypes(edhrec, byOid, { count: 30 });
    const b = pickArchetypes(edhrec, [...cards].reverse(), { count: 30 });
    expect(b).toEqual(a);
    expect(a).toHaveLength(30);
    expect(new Set(a.map((x) => x.oid)).size).toBe(30);
  });

  it("covers colourless, every other mono colour, 6 two-colour and 3 three-plus", () => {
    const picks = pickArchetypes(edhrec, byOid);
    const ids = picks.map((p) => p.identity);
    expect(ids).toContain("");
    // c-W has too few decks, so white is the one mono colour the data cannot cover.
    for (const c of "UBRG") expect(ids).toContain(c);
    expect(ids).not.toContain("W");
    expect(ids.filter((i) => i.length === 2).length).toBeGreaterThanOrEqual(6);
    expect(ids.filter((i) => i.length >= 3).length).toBeGreaterThanOrEqual(3);
  });

  it("spreads themes and records why each commander was picked", () => {
    const picks = pickArchetypes(edhrec, byOid);
    expect(new Set(picks.map((p) => p.theme)).size).toBeGreaterThanOrEqual(8);
    for (const p of picks) {
      expect(p.reason).toMatch(/theme .+; bracket \d; \d+ EDHREC decks/);
      expect(p.deckCount).toBeGreaterThanOrEqual(2000);
    }
  });

  it("never picks a commander under the deck minimum", () => {
    expect(pickArchetypes(edhrec, byOid).map((p) => p.oid)).not.toContain("c-W");
    expect(pickArchetypes(edhrec, byOid, { minDecks: 20000 }).length).toBeLessThan(30);
  });
});

describe("buildGauntletDecks", () => {
  it("builds 100-card legal decks for every pick", () => {
    const { cards, edhrec } = fixture();
    const now = new Date("2026-01-01T00:00:00Z");
    const { gauntlet, meta } = buildGauntletDecks(edhrec, cards, {}, { now });
    expect(gauntlet.kind).toBe("gauntlet");
    expect(gauntlet.decks).toHaveLength(30);
    const byOid = new Map(cards.map((c) => [c.oid, c]));
    for (const d of gauntlet.decks) {
      expect(d.legal).toBe(true);
      const v = validateCommanderDeck({
        commanders: d.commanders.map((c) => byOid.get(c.oid) as CompactCard),
        cards: d.cards.map((c) => ({ card: byOid.get(c.oid) as CompactCard, qty: c.qty })),
      });
      expect(v.ok).toBe(true);
      expect(d.cards.reduce((n, c) => n + c.qty, 0) + d.commanders.length).toBe(100);
    }
    expect(meta.decks).toHaveLength(30);
    expect(meta.decks[0]).toMatchObject({ archetype: expect.any(String), theme: expect.any(String) });
    expect(buildGauntletDecks(edhrec, cards, {}, { now }).gauntlet).toEqual(gauntlet);
  });

  it("fails loudly, naming the commander, when a deck is not legal", () => {
    const { cards, edhrec } = fixture({ fillers: 40, basics: false });
    expect(() => buildGauntletDecks(edhrec, cards, {})).toThrow(
      /Gauntlet deck for Commander \w+ is not legal/,
    );
  });
});

describe("runGauntlet", () => {
  it("writes archetypes.json and archetypes-meta.json", async () => {
    const { cards, edhrec } = fixture();
    const dir = await mkdtemp(join(tmpdir(), "edh-gauntlet-"));
    writeFileSync(join(dir, "cards.json.gz"), gzipSync(JSON.stringify(cards)));
    writeFileSync(join(dir, "edhrec.json.gz"), gzipSync(JSON.stringify(edhrec)));
    const meta = await runGauntlet({
      out: dir,
      cardsPath: join(dir, "cards.json.gz"),
      edhrecPath: join(dir, "edhrec.json.gz"),
    });
    expect(meta.decks).toHaveLength(30);
    const g = JSON.parse(await readFile(join(dir, "archetypes.json"), "utf8"));
    expect(g.decks).toHaveLength(30);
    const m = JSON.parse(await readFile(join(dir, "archetypes-meta.json"), "utf8"));
    expect(m.decks[0]).toHaveProperty("reason");
  });
});
