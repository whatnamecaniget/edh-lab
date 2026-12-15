/**
 * The mana parser over every card in the data branch (EDH_CARDS_JSON = path to gunzipped cards.json from
 * `git show origin/data:cards.json.gz`). Skipped without it. Checks that nothing throws, that the staples of
 * Commander mana parse, and that most lands and rocks with a mana ability are read rather than left manual.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import { isLand, stripReminderText } from "../../../src/card-helpers.ts";
import { parseManaSource } from "../../../src/rules/mana/index.ts";

const CARDS_JSON = process.env.EDH_CARDS_JSON;

describe.skipIf(!CARDS_JSON)("mana abilities of every card (EDH_CARDS_JSON)", () => {
  let cards: CompactCard[] = [];
  beforeAll(() => {
    cards = JSON.parse(readFileSync(CARDS_JSON as string, "utf8"));
  });

  it("CR 605.1a: every card parses, and nearly all lands and permanents with '{T}: Add' are read", () => {
    let withAdd = 0;
    let read = 0;
    const manual = new Map<string, number>();
    for (const c of cards) {
      const p = parseManaSource(c);
      // Own abilities only: not reminder text, not abilities granted in quotes (Cryptolith Rite).
      const front = stripReminderText(c.faces?.[0]?.text ?? c.text).replace(/"[^"]*"/g, "");
      if (!/\{T\}[^:]*: Add\b/.test(front) || /Instant|Sorcery/.test(c.type)) continue;
      withAdd++;
      if (p.abilities.length > 0 && p.manual.length === 0) read++;
      for (const m of p.manual) manual.set(m.reason, (manual.get(m.reason) ?? 0) + 1);
    }
    console.log(`mana parser: ${read}/${withAdd} permanents with a {T}: Add ability read fully`, manual);
    expect(read / withAdd).toBeGreaterThan(0.9);
  });

  it("CR 305.6: every land with a basic land type taps for its colours", () => {
    for (const c of cards
      .filter(isLand)
      .filter((c) => /Land — .*(Plains|Island|Swamp|Mountain|Forest)/.test(c.type)))
      expect(parseManaSource(c).abilities.length, c.name).toBeGreaterThan(0);
  });
});
