/**
 * T-173 on the full `data` branch snapshot (skipped unless EDH_DATA_DIR is set, as t152-real.test.ts): the
 * deck-quality audit's 66 builds (docs/audit/deck-quality.md: 11 commanders x 50, 200 and 500 EUR x an empty
 * collection and a stand-in one) keep what T-173 fixed. Run with
 * `EDH_DATA_DIR=<dir> pnpm --filter @edh-lab/core exec vitest run test/gate/t173-real.test.ts`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type BuiltDeck, buildDeck, deckBracket } from "../../src/build/index.ts";
import { fetchedTypes, landColours } from "../../src/build/stats.ts";
import { basicFloor } from "../../src/build/targets.ts";
import type { CompactCard } from "../../src/card.ts";
import { edhrecPagesFor } from "../../src/rank/pair.ts";
import type { ComboInput, EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { parseEdhrecExpensive } from "../../src/rank/types.ts";
import { searchesForBasic, typedColours } from "../../src/upgrade/swaps.ts";
import { rng } from "../build/fixtures.ts";

const dir = process.env.EDH_DATA_DIR;
const read = <T>(f: string): T => JSON.parse(readFileSync(join(dir ?? "", f), "utf8")) as T;

const COMMANDERS = [
  ["Edgar Markov"],
  ["Atraxa, Praetors' Voice"],
  ["Krenko, Mob Boss"],
  ["The Ur-Dragon"],
  ["Zethi, Arcane Blademaster"],
  ["Korvold, Fae-Cursed King"],
  ["Meren of Clan Nel Toth"],
  ["Yuriko, the Tiger's Shadow"],
  ["Thrasios, Triton Hero", "Tymna the Weaver"],
  ["Ghave, Guru of Spores"],
  ["Omnath, Locus of Creation"],
];
const BUDGETS = [50, 200, 500];
const BASIC_NAME: Readonly<Record<string, string>> = {
  W: "Plains",
  U: "Island",
  B: "Swamp",
  R: "Mountain",
  G: "Forest",
};

describe.skipIf(!dir)("T-173 on real data", () => {
  const cards = dir ? read<CompactCard[]>("cards.json") : [];
  const edhrec = dir ? read<EdhrecInput>("edhrec.json") : { commanders: {} };
  const combos = dir ? read<ComboInput[]>("combos.json") : [];
  const roles = dir ? read<RolesInput>("roles.json") : {};
  const expensive = dir ? parseEdhrecExpensive(read<unknown>("edhrec-expensive.json")) : undefined;
  const byName = new Map<string, CompactCard>();
  for (const c of cards) if (!byName.has(c.name) || c.leg.commander === "legal") byName.set(c.name, c);
  const byOid = new Map(cards.map((c) => [c.oid, c]));

  /** The audit's stand-in collection: a seeded half of the page's cards under 3 EUR. */
  function standIn(cmds: readonly CompactCard[], idx: number): OwnedCard[] {
    const page = new Set(edhrecPagesFor(cmds, edhrec).flatMap((p) => p.cards.map(([oid]) => oid)));
    const rand = rng(1540 + idx);
    const cheap = [...page]
      .filter((oid) => {
        const c = byOid.get(oid);
        return c !== undefined && c.eur !== null && c.eur !== undefined && c.eur < 3;
      })
      .sort();
    return cheap.filter(() => rand() < 0.5).map((oid) => ({ oid, qty: 1 }));
  }

  const decks: { key: string; budget: number; deck: BuiltDeck }[] = [];
  COMMANDERS.forEach((names, idx) => {
    if (!dir) return;
    const cmds = names.map((n) => byName.get(n) as CompactCard);
    for (const [coll, collection] of [
      ["empty", []],
      ["mid", standIn(cmds, idx)],
    ] as const) {
      for (const budgetEur of BUDGETS) {
        const deck = buildDeck(
          cmds.length > 1 ? cmds : (cmds[0] as CompactCard),
          collection,
          byOid,
          edhrec,
          roles,
          {},
          {
            seed: 1,
            budgetEur,
            combos,
            ...(expensive ? { expensive } : {}),
          },
        );
        decks.push({ key: `${names[0]} ${coll} ${budgetEur}`, budget: budgetEur, deck });
      }
    }
  });

  it("CR 903.5: every deck is legal, inside its budget and inside bracket 3 (the default)", {
    timeout: 120_000,
  }, () => {
    expect(decks.length).toBe(66);
    for (const { key, budget, deck } of decks) {
      expect(deck.validation.errors, key).toEqual([]);
      expect(deck.buys.totalEur, key).toBeLessThanOrEqual(budget);
      expect(deckBracket(deck, combos).bracket, key).toBeLessThanOrEqual(3);
    }
  });

  it("lands: 32 to 40 unless the budget ran out, Command Tower in every multicolour deck, the floor of basics", () => {
    for (const { key, deck } of decks) {
      const broke = deck.shortfalls.some((s) => s.kind === "nonland" && s.cause === "budget");
      if (!broke) expect(deck.stats.lands, key).toBeLessThanOrEqual(40);
      expect(deck.targets.lands, key).toBeGreaterThanOrEqual(32);
      expect(deck.targets.lands, key).toBeLessThanOrEqual(40);
      if (deck.colourIdentity.length >= 2)
        expect(
          deck.picks.some((p) => p.card.name === "Command Tower"),
          key,
        ).toBe(true);
      const basics = deck.picks.filter((p) => p.source === "basic").reduce((n, p) => n + p.qty, 0);
      expect(basics, key).toBeGreaterThanOrEqual(basicFloor(deck.targets.lands));
    }
  });

  it("CR 701.23, 305.6: every fetchland has 2+ targets of each type it fetches (basics, or lands with that type)", () => {
    for (const { key, deck } of decks) {
      for (const p of deck.picks) {
        if (!searchesForBasic(p.card) || landColours(p.card, deck.colourIdentity) !== "") continue;
        for (const c of fetchedTypes(p.card, deck.colourIdentity)) {
          const n = deck.picks
            .filter(
              (x) =>
                x.card.name === BASIC_NAME[c] ||
                (x.source !== "basic" && typedColours(x.card, deck.colourIdentity).includes(c)),
            )
            .reduce((k, x) => k + x.qty, 0);
          expect(n, `${key}: ${p.card.name} fetches ${c}`).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it("no upgrade takes a role below its minimum (Yuriko kept both wipes); a short role says why", () => {
    for (const { key, deck } of decks) {
      for (const s of deck.shortfalls) {
        if (s.kind === "role") expect(s.message, key).not.toMatch(/swapped one out/);
      }
    }
    const yuriko = decks.find((d) => d.key === "Yuriko, the Tiger's Shadow empty 500")?.deck;
    expect(yuriko?.roles.find((r) => r.role === "wipe")?.count).toBeGreaterThanOrEqual(2);
  });
});
