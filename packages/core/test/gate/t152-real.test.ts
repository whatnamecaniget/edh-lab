/**
 * T-152 on the full `data` branch snapshot (not committed; skipped unless EDH_DATA_DIR is set). Put cards.json,
 * edhrec.json, edhrec-expensive.json, combos.json (gunzipped from `origin/data`) and roles.json in <dir>, then run
 * `EDH_DATA_DIR=<dir> pnpm --filter @edh-lab/core exec vitest run test/gate/t152-real.test.ts`.
 *
 * Six commanders, each from a stand-in collection (a seeded random half of the cards under 3 EUR on its EDHREC
 * page, as docs/upgrade-budget-report.md builds them), at 50 to 2000 EUR: a bigger budget is not slower in the
 * goldfish (paired games), a premium card never replaces a theme card, a mana source the goldfish plays leaves
 * only for one as quick, and fast mana is not bought for being fast.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type BuiltDeck, buildDeck, FAST_MANA } from "../../src/build/index.ts";
import { manaKind, manaPace } from "../../src/build/mana.ts";
import type { CompactCard } from "../../src/card.ts";
import type { ComboInput, EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { parseEdhrecExpensive } from "../../src/rank/types.ts";
import { compileDeck } from "../../src/sim/compile.ts";
import { DEFAULT_POLICY } from "../../src/sim/policy.ts";
import { resolveOptions } from "../../src/sim/run.ts";
import { pairedInterval, playPolicy } from "../../src/sim/tune.ts";
import { PREMIUM_EUR, THEME_SYNERGY } from "../../src/upgrade/swaps.ts";
import { rng } from "../build/fixtures.ts";

const dir = process.env.EDH_DATA_DIR;
const read = <T>(f: string): T => JSON.parse(readFileSync(join(dir ?? "", f), "utf8")) as T;

/** T-154's commanders in its order (the place sets the stand-in collection's seed), and Meren (T-152's card). */
const COMMANDERS = [
  "Edgar Markov",
  "Atraxa, Praetors' Voice",
  "Zethi, Arcane Blademaster",
  "The Ur-Dragon",
  "Krenko, Mob Boss",
  "Meren of Clan Nel Toth",
];
const BUDGETS = [50, 200, 500, 1000, 2000];
const GAMES = 2000;
/**
 * Standard errors a paired difference must clear to count as slower: 30 comparisons (6 commanders, 10 budget
 * pairs each) at the usual 1.96 would flag one or two by chance alone, so 3 (about 1 in 370 each).
 */
const Z = 3;

describe.skipIf(!dir)("T-152 on real data", () => {
  const cards = dir ? read<CompactCard[]>("cards.json") : [];
  const edhrec = dir ? read<EdhrecInput>("edhrec.json") : { commanders: {} };
  const combos = dir ? read<ComboInput[]>("combos.json") : [];
  const roles = dir ? read<RolesInput>("roles.json") : {};
  const expensive = dir ? parseEdhrecExpensive(read<unknown>("edhrec-expensive.json")) : undefined;
  const byName = new Map(cards.map((c) => [c.name, c]));
  const byOid = new Map(cards.map((c) => [c.oid, c]));
  const opts = resolveOptions({});

  function standIn(name: string): { cmd: CompactCard; collection: OwnedCard[] } {
    const cmd = byName.get(name) as CompactCard;
    const rand = rng(1540 + COMMANDERS.indexOf(name));
    const cheap = (edhrec.commanders[cmd.oid]?.cards ?? []).filter(([oid]) => {
      const c = byOid.get(oid);
      return c !== undefined && c.eur !== null && c.eur !== undefined && c.eur < 3;
    });
    return { cmd, collection: cheap.filter(() => rand() < 0.5).map(([oid]) => ({ oid, qty: 1 })) };
  }

  const decks = new Map<string, BuiltDeck[]>();
  for (const name of dir ? COMMANDERS : []) {
    const { cmd, collection } = standIn(name);
    decks.set(
      name,
      BUDGETS.map((budgetEur) =>
        buildDeck(
          cmd,
          collection,
          cards,
          edhrec,
          roles,
          {},
          {
            seed: 1,
            budgetEur,
            combos,
            ...(expensive ? { expensive } : {}),
          },
        ),
      ),
    );
  }
  const keyTurns = (d: BuiltDeck) =>
    playPolicy(
      compileDeck(
        { commanders: d.commanders, cards: d.picks.map((p) => ({ card: p.card, qty: p.qty })) },
        { roles, combos },
      ),
      DEFAULT_POLICY,
      opts,
      152,
      0,
      GAMES,
    ).keyTurns;

  it("CR 903.5: every deck is legal, and a bigger budget is not slower in the goldfish (no paired difference Z standard errors above 0)", {
    timeout: 600_000,
  }, () => {
    for (const [name, ds] of decks) {
      const turns = ds.map(keyTurns);
      for (let i = 0; i < ds.length; i++) {
        expect(ds[i]?.validation.errors, `${name} ${BUDGETS[i]}`).toEqual([]);
        for (let j = i + 1; j < ds.length; j++) {
          const d = pairedInterval(turns[i] as Uint8Array, turns[j] as Uint8Array);
          const where = `${name}: ${BUDGETS[j]} vs ${BUDGETS[i]} EUR, ${d.mean.toFixed(2)} turns`;
          expect(d.mean - Z * d.se, where).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  it("a premium card never replaces a theme card; a goldfish mana source leaves only for one as quick", () => {
    const pages = new Map(
      COMMANDERS.map((n) => [
        n,
        new Map((edhrec.commanders[byName.get(n)?.oid ?? ""]?.cards ?? []).map(([o, , s]) => [o, s])),
      ]),
    );
    for (const [name, ds] of decks) {
      const syn = pages.get(name) as Map<string, number>;
      for (const d of ds) {
        for (const u of d.upgrades ?? []) {
          const where = `${name}: ${u.card.name} for ${u.replaces.name}`;
          const outTheme = (syn.get(u.replaces.oid) ?? 0) >= THEME_SYNERGY;
          const inTheme = (syn.get(u.card.oid) ?? Number.NEGATIVE_INFINITY) >= THEME_SYNERGY;
          if (u.eur >= PREMIUM_EUR && outTheme) expect(inTheme, where).toBe(true);
          expect(manaPace(u.card), where).toBeGreaterThanOrEqual(manaPace(u.replaces));
        }
      }
    }
  });

  it("fast mana is not bought for being fast; Smothering Tithe is ramp", () => {
    for (const ds of decks.values())
      for (const d of ds)
        for (const p of d.picks) {
          if (FAST_MANA.includes(p.card.name)) expect(p.reason, p.card.name).not.toMatch(/Fast mana/);
        }
    const tithe = byName.get("Smothering Tithe") as CompactCard;
    expect(manaKind(tithe)).toBe("lasting");
  });
});
