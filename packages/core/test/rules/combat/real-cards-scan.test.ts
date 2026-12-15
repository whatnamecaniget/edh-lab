/**
 * Whole-dataset check against the real card pool. Opt-in, because the data lives on the `data` branch:
 *   git fetch origin data --depth 1 && git show FETCH_HEAD:cards.json.gz > /some/dir/cards.json.gz
 *   EDH_LAB_CARDS=/some/dir/cards.json.gz pnpm --filter @edh-lab/core exec vitest run test/rules/combat
 */
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import { stripReminderText } from "../../../src/card-helpers.ts";
import {
  COMBAT_KEYWORDS,
  combatCreatureFromCard,
  combatProfileFromCard,
  resolveCombatDamage,
} from "../../../src/rules/combat/index.ts";
import { attack, player } from "./helpers.ts";

const path = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env
  .EDH_LAB_CARDS;
const available = path !== undefined && existsSync(path);

function load(file: string): CompactCard[] {
  const raw = readFileSync(file);
  const text = file.endsWith(".gz") ? gunzipSync(raw).toString("utf8") : raw.toString("utf8");
  return JSON.parse(text) as CompactCard[];
}

describe.skipIf(!available)("combat profile over every real creature card", () => {
  it("CR 510.1b: every real creature card parses and deals its combat damage unblocked", () => {
    const cards = load(path ?? "").filter((c) => c.type.split(" // ")[0]?.includes("Creature"));
    let withKeywords = 0;
    let manual = 0;
    for (const c of cards) {
      const p = combatProfileFromCard(c);
      if (p.keywords.length > 0) withKeywords++;
      if (p.manual.length > 0) manual++;
      const r = resolveCombatDamage({
        players: [player("A"), player("B")],
        creatures: [combatCreatureFromCard(c, "x", "A")],
        attacks: [attack("x", "B")],
        blocks: [],
      });
      expect(r.errors).toEqual([]);
    }
    console.log(
      `creatures ${cards.length}, with combat keywords ${withKeywords}, with manual combat text ${manual}`,
    );
    expect(cards.length).toBeGreaterThan(10000);
    expect(withKeywords).toBeGreaterThan(5000);
  });

  it("CR 702.9a + 702.19a + 702.2a: every combat keyword on a keyword-only line of a real creature is parsed", () => {
    const cards = load(path ?? "").filter((c) => c.type.includes("Creature") && !c.faces);
    const combat = new Set<string>(COMBAT_KEYWORDS);
    const missing: string[] = [];
    for (const c of cards) {
      const kws = c.kw.map((k) => k.toLowerCase());
      const parsed = new Set<string>(combatProfileFromCard(c).keywords);
      for (const line of stripReminderText(c.text).split("\n")) {
        const parts = line.trim().toLowerCase().split(/[,;] /);
        // A keyword-only line: every part is (or starts with) one of the card's Scryfall keywords.
        if (!parts.every((p) => kws.some((k) => p === k || p.startsWith(`${k} `)))) continue;
        for (const p of parts) if (combat.has(p) && !parsed.has(p)) missing.push(`${c.name}: ${p}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
