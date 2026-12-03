import { buildIndex, type CompactCard } from "@edh-lab/core";
import { describe, expect, it } from "vitest";
import { checkDeckText } from "./check";
import { parseDeckList } from "./parse";
import { decodeShare, encodeShare } from "./share";

const card = (name: string, over: Partial<CompactCard> = {}): CompactCard => ({
  oid: `oid-${name}`,
  name,
  layout: "normal",
  mc: "",
  mv: 0,
  type: "Artifact",
  text: "",
  ci: "",
  colors: "",
  kw: [],
  leg: { commander: "legal" },
  eur: null,
  img: "",
  set: "tst",
  ...over,
});

const atraxa = card("Atraxa, Praetors’ Voice", {
  type: "Legendary Creature — Phyrexian Angel Horror",
  ci: "WUBG",
  colors: "WUBG",
});
const fireIce = card("Fire // Ice", {
  layout: "split",
  type: "Instant // Instant",
  ci: "UR",
  faces: [
    { name: "Fire", mc: "{1}{R}", type: "Instant", text: "" },
    { name: "Ice", mc: "{1}{U}", type: "Instant", text: "" },
  ],
});
const forest = card("Forest", { type: "Basic Land — Forest", ci: "G" });
const bolt = card("Lightning Bolt", { type: "Instant", ci: "R", colors: "R" });
const solRing = card("Sol Ring");

const cards = [atraxa, fireIce, forest, bolt, solRing];
const byName = buildIndex(cards, []).byName;

describe("parseDeckList", () => {
  it("reads quantity, name, and strips set, collector number and foil marks", () => {
    const p = parseDeckList("2x Sol Ring (C21) 263 *F*\n1 Forest\nLightning Bolt");
    expect(p.lines.map((l) => [l.qty, l.name])).toEqual([
      [2, "Sol Ring"],
      [1, "Forest"],
      [1, "Lightning Bolt"],
    ]);
  });

  it("reads Archidekt categories and tags", () => {
    const p = parseDeckList(
      "1x Atraxa, Praetors' Voice (ONE) 196 [Commander{top}]\n1x Sol Ring (C21) 263 [Ramp] ^Have^",
    );
    expect(p.lines[0]).toMatchObject({ name: "Atraxa, Praetors' Voice", section: "commander" });
    expect(p.lines[1]).toMatchObject({ name: "Sol Ring", section: "main" });
    expect(p.hasCommanderSection).toBe(true);
  });

  it("puts sideboard and SB: lines in other, and warns on quantity zero", () => {
    const p = parseDeckList("Sideboard\n1 Sol Ring\nDeck\nSB: 1 Forest\n0 Forest");
    expect(p.lines.map((l) => l.section)).toEqual(["other", "other"]);
    expect(p.warnings).toHaveLength(1);
  });
});

describe("checkDeckText", () => {
  it("takes the commander from a Commander header", () => {
    const r = checkDeckText("Commander\n1 Atraxa, Praetors' Voice\n\nDeck\n3 Forest\n1 Sol Ring", byName);
    expect(r.commanders.map((c) => c.name)).toEqual([atraxa.name]);
    expect(r.needsCommander).toBe(false);
    expect(r.validation?.stats.total).toBe(5);
  });

  it("takes a lone first block as the commander when it can lead", () => {
    const r = checkDeckText("1 Atraxa, Praetors' Voice\n\n1 Sol Ring\n2 Forest", byName);
    expect(r.commanders.map((c) => c.name)).toEqual([atraxa.name]);
    expect(r.main.map((e) => e.qty)).toEqual([1, 2]);
  });

  it("does not take a first block that cannot be a commander", () => {
    const r = checkDeckText("1 Sol Ring\n\n1 Forest", byName);
    expect(r.commanders).toEqual([]);
    expect(r.needsCommander).toBe(true);
  });

  it("asks for a commander when none is marked, and offers the legal candidates", () => {
    const text = "1 Atraxa, Praetors' Voice\n1 Sol Ring\n1 Forest";
    const r = checkDeckText(text, byName);
    expect(r.needsCommander).toBe(true);
    expect(r.candidates.map((c) => c.name)).toEqual([atraxa.name]);
    const picked = checkDeckText(text, byName, [atraxa.oid]);
    expect(picked.needsCommander).toBe(false);
    expect(picked.input?.cards.map((e) => e.card.name)).toEqual(["Sol Ring", "Forest"]);
  });

  it("merges repeated names into one quantity", () => {
    const r = checkDeckText("Commander\n1 Atraxa, Praetors' Voice\nDeck\n2 Forest\n3 Forest", byName);
    expect(r.main).toHaveLength(1);
    expect(r.main[0]?.qty).toBe(5);
  });

  it("matches split cards by full name, slash, or front face", () => {
    const names = ["Fire // Ice", "Fire/Ice", "fire"];
    for (const n of names) {
      const r = checkDeckText(`Commander\n1 Atraxa, Praetors' Voice\nDeck\n1 ${n}`, byName);
      expect(r.unmatched, n).toEqual([]);
    }
  });

  it("lists unmatched names with merged quantities and keeps the rest", () => {
    const r = checkDeckText(
      "Commander\n1 Atraxa, Praetors' Voice\nDeck\n1 Imaginary Card\n2 imaginary card\n1 Sol Ring",
      byName,
    );
    expect(r.unmatched).toEqual([{ name: "Imaginary Card", qty: 3, line: 4 }]);
    expect(r.main.map((e) => e.card.name)).toEqual(["Sol Ring"]);
  });

  it("reports an off-identity card as COLOUR_IDENTITY naming it", () => {
    const r = checkDeckText(
      "Commander\n1 Atraxa, Praetors' Voice\nDeck\n1 Sol Ring\n1 Lightning Bolt",
      byName,
    );
    const e = r.validation?.errors.find((x) => x.code === "COLOUR_IDENTITY");
    expect(e?.cards).toEqual(["Lightning Bolt"]);
  });

  it("reads a Companion section and keeps it out of the deck", () => {
    const r = checkDeckText(
      "Commander\n1 Atraxa, Praetors' Voice\nCompanion\n1 Sol Ring\nDeck\n1 Forest",
      byName,
    );
    expect(r.companion?.name).toBe("Sol Ring");
    expect(r.main.map((e) => e.card.name)).toEqual(["Forest"]);
  });

  it("counts sideboard copies as ignored", () => {
    const r = checkDeckText("Commander\n1 Atraxa, Praetors' Voice\nSideboard\n2 Forest", byName);
    expect(r.ignored).toBe(2);
  });
});

describe("share hash", () => {
  it("round-trips text with unicode and picks", async () => {
    const payload = { t: "1 Atraxa, Praetors’ Voice\n98 Forest\n", c: ["abc"] };
    const hash = await encodeShare(payload);
    expect(hash).toMatch(/^d=[\w-]+$/);
    expect(await decodeShare(`#${hash}`)).toEqual(payload);
  });

  it("compresses a long repetitive list", async () => {
    const t = Array.from({ length: 99 }, (_, i) => `1 Some Card Name Number ${i}`).join("\n");
    expect((await encodeShare({ t })).length).toBeLessThan(t.length);
  });

  it("returns undefined for junk", async () => {
    expect(await decodeShare("#d=!!!")).toBeUndefined();
    expect(await decodeShare("#other")).toBeUndefined();
    expect(await decodeShare("")).toBeUndefined();
  });
});
