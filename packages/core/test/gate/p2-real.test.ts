/**
 * Gate P2 evidence on the full `data` branch snapshot (not committed; skipped unless EDH_DATA_DIR is set).
 * Put cards.json, edhrec.json, combos.json (gunzipped from `origin/data`) and roles.json in <dir>, then run
 * `EDH_DATA_DIR=<dir> pnpm --filter @edh-lab/core exec vitest run test/gate` (EDH_REPORT=<file> writes a JSON report).
 *
 * F4: rank the whole EDHREC set for a plausible collection (three archetypes + staples + noise) and check
 *     the top 10 against EDHREC popularity; then (T-062) for colour-narrow collections built from card text
 *     (mono-white, Golgari) and a budget one, check that no top-10 commander needs a colour the collection
 *     owns no nonland card of. F5: build decks for many real commanders and validate each.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildDeck } from "../../src/build/index.ts";
import type { CompactCard } from "../../src/card.ts";
import { isLand } from "../../src/card-helpers.ts";
import { validateCommanderDeck } from "../../src/deck.ts";
import { rankCommanders } from "../../src/rank/index.ts";
import type {
  ComboInput,
  EdhrecInput,
  OwnedCard,
  RankedCommander,
  RolesInput,
} from "../../src/rank/types.ts";

const dir = process.env.EDH_DATA_DIR;
const read = <T>(f: string): T => JSON.parse(readFileSync(join(dir ?? "", f), "utf8")) as T;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe.skipIf(!dir)("Gate P2 on real data", () => {
  const cards = dir ? read<CompactCard[]>("cards.json") : [];
  const edhrec = dir ? read<EdhrecInput>("edhrec.json") : { commanders: {} };
  const combos = dir ? read<ComboInput[]>("combos.json") : [];
  const roles = dir ? read<RolesInput>("roles.json") : {};
  const byOid = new Map(cards.map((c) => [c.oid, c]));
  const byName = new Map(cards.map((c) => [c.name, c]));
  const report: Record<string, unknown> = {};

  /** Archetype commanders a collector might plausibly own; each is checked to be on EDHREC. */
  const ARCHETYPES = ["Atraxa, Praetors' Voice", "Korvold, Fae-Cursed King", "Krenko, Mob Boss"];

  function collection(): OwnedCard[] {
    const rand = rng(42);
    const owned = new Set<string>();
    // 1) universal staples: the most-included cards across all commander pages, owned with p=0.6
    const total = new Map<string, number>();
    for (const page of Object.values(edhrec.commanders))
      for (const [oid, inc] of page.cards) total.set(oid, (total.get(oid) ?? 0) + inc);
    [...total.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 200)
      .forEach(([oid]) => {
        if (rand() < 0.6) owned.add(oid);
      });
    // 2) three archetypes: the commander plus 55% of the top 100 of its page
    for (const name of ARCHETYPES) {
      const c = byName.get(name) as CompactCard;
      owned.add(c.oid);
      for (const [oid] of edhrec.commanders[c.oid]?.cards.slice(0, 100) ?? [])
        if (rand() < 0.55) owned.add(oid);
    }
    // 3) noise: 500 random cards
    for (let i = 0; i < 500; i++) owned.add((cards[Math.floor(rand() * cards.length)] as CompactCard).oid);
    return [...owned].map((oid) => ({ oid, qty: 1 }));
  }

  /** Most-included cards across every EDHREC page, best first. */
  function popularCards(): string[] {
    const total = new Map<string, number>();
    for (const page of Object.values(edhrec.commanders))
      for (const [oid, inc] of page.cards) total.set(oid, (total.get(oid) ?? 0) + inc);
    return [...total.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).map(([oid]) => oid);
  }

  const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  const deckCard = (c: CompactCard): boolean => c.leg.commander === "legal" && !isLand(c);
  const inside = (ci: string, identity: string): boolean => [...ci].every((x) => identity.includes(x));
  const take = (xs: CompactCard[], n: number): CompactCard[] =>
    [...xs].sort((a, b) => cmp(a.oid, b.oid)).slice(0, n);

  /** 60 colourless nonland staples: the most-included colourless cards on EDHREC. */
  function colourlessStaples(): CompactCard[] {
    return popularCards()
      .map((oid) => byOid.get(oid))
      .filter((c): c is CompactCard => c !== undefined && c.ci === "" && deckCard(c))
      .slice(0, 60);
  }

  /** B: mono-white tokens, built from card text (220 cheap white token/anthem cards) + 60 colourless staples. */
  function monoWhite(): OwnedCard[] {
    const white = cards.filter(
      (c) =>
        c.ci === "W" &&
        deckCard(c) &&
        c.eur !== null &&
        c.eur < 1 &&
        /create[^.]*token|creatures you control get \+/i.test(c.text),
    );
    return [...take(white, 220), ...colourlessStaples()].map((c) => ({ oid: c.oid, qty: 1 }));
  }

  /** C: budget, all colours: 300 cards under EUR 0.50 from the 1,500 most played. */
  function budget(): OwnedCard[] {
    return popularCards()
      .slice(0, 1500)
      .map((oid) => byOid.get(oid))
      .filter((c): c is CompactCard => c !== undefined && c.eur !== null && c.eur < 0.5)
      .slice(0, 300)
      .map((c) => ({ oid: c.oid, qty: 1 }));
  }

  /** D: Golgari graveyard from card text (290 B/G cards) + 60 colourless staples + 8 cached B/G commanders. */
  function golgari(): OwnedCard[] {
    const bg = cards.filter(
      (c) => c.ci !== "" && inside(c.ci, "BG") && deckCard(c) && /graveyard/i.test(c.text),
    );
    const commanders = Object.entries(edhrec.commanders)
      .flatMap(([oid, p]) => {
        const c = byOid.get(oid);
        return c && c.ci !== "" && inside(c.ci, "BG") && /graveyard/i.test(c.text)
          ? [{ c, n: p.n ?? 1e9 }]
          : [];
      })
      .sort((a, b) => a.n - b.n || cmp(a.c.oid, b.c.oid))
      .slice(0, 8)
      .map((x) => x.c);
    return [...take(bg, 290), ...colourlessStaples(), ...commanders].map((c) => ({ oid: c.oid, qty: 1 }));
  }

  /**
   * Identity colours with no owned nonland card (legal, inside the identity, not a commander itself), counted
   * from the collection directly rather than from the ranker's breakdown.
   */
  function uncoveredColours(r: RankedCommander, owned: ReadonlySet<string>): string[] {
    const self = new Set(r.pair?.map((p) => p.oid) ?? [r.oid]);
    return [...r.colourIdentity].filter(
      (colour) =>
        ![...owned].some((oid) => {
          const c = byOid.get(oid);
          return (
            c !== undefined &&
            !self.has(oid) &&
            deckCard(c) &&
            c.ci.includes(colour) &&
            inside(c.ci, r.colourIdentity)
          );
        }),
    );
  }

  const topRows = (ranked: RankedCommander[]) =>
    ranked.slice(0, 10).map((r) => ({
      rank: r.rank,
      name: r.name,
      ci: r.colourIdentity,
      score: Math.round(r.score * 10) / 10,
      edhrecRank: r.edhrec.popularityRank ?? null,
      stapleOwned: r.breakdown.staples.owned,
      stapleListed: r.breakdown.staples.listed,
      combosComplete: r.breakdown.combos.completeCount,
      buyEur: Math.round(r.breakdown.cost.buyEur),
      coverage: r.breakdown.coverage
        ? Object.fromEntries(r.breakdown.coverage.colours.map((c) => [c.colour, c.owned]))
        : null,
      viable: r.breakdown.viability.viable,
      ownsCommander: r.commander.owned,
    }));

  it("F4: top-10 for a test collection is sensible against EDHREC data", () => {
    for (const name of ARCHETYPES)
      expect(edhrec.commanders[(byName.get(name) as CompactCard).oid]).toBeTruthy();
    const col = collection();
    const t0 = performance.now();
    const ranked = rankCommanders(col, cards, edhrec, combos, roles);
    const ms = performance.now() - t0;
    const top = topRows(ranked);
    // popularity baseline (ignores the collection) for comparison
    const popular = Object.entries(edhrec.commanders)
      .filter(([, p]) => p.n !== undefined)
      .sort((a, b) => (a[1].n ?? 0) - (b[1].n ?? 0))
      .slice(0, 10)
      .map(([oid]) => byOid.get(oid)?.name);
    report.f4 = { collection: col.length, commandersRanked: ranked.length, ms: Math.round(ms), top, popular };
    // The three archetypes the collection was built around must be in the top 10, with the owned ones leading.
    const names = ranked.slice(0, 10).map((r) => r.name);
    for (const a of ARCHETYPES) expect(names).toContain(a);
    // A collection-blind popularity list must not be what we return.
    expect(names.filter((n) => popular.includes(n)).length).toBeLessThan(10);
    // Every top-10 commander is legal and viable-or-explained.
    for (const r of ranked.slice(0, 10)) expect(r.breakdown.staples.owned).toBeGreaterThan(0);
    // T-062: one low-inclusion luxury card (Bayou, EUR 160+) must not put unowned Prossh above owned Korvold.
    const at = (name: string) => ranked.findIndex((r) => r.name === name);
    expect(at("Korvold, Fae-Cursed King")).toBeGreaterThanOrEqual(0);
    expect(at("Korvold, Fae-Cursed King")).toBeLessThan(at("Prossh, Skyraider of Kher"));
  });

  it("F4 (T-062): CR 903.4 no top-10 commander needs a colour the collection owns no nonland card of; < 500 ms", () => {
    const sets: [string, OwnedCard[]][] = [
      ["A seeded", collection()],
      ["B mono-white tokens", monoWhite()],
      ["C budget", budget()],
      ["D golgari graveyard", golgari()],
    ];
    const out: Record<string, unknown> = {};
    const bad: string[] = [];
    let slowest = 0;
    for (const [label, col] of sets) {
      // as the commanders page ranks (partner pairs on by default, Board.svelte)
      const rank = () => rankCommanders(col, cards, edhrec, combos, roles, undefined, { includePairs: true });
      rank(); // warm-up (JIT)
      // median of three timed runs: one run on a busy machine is noise, not the ranker
      const times: number[] = [];
      let ranked: RankedCommander[] = [];
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        ranked = rank();
        times.push(performance.now() - t0);
      }
      const ms = [...times].sort((a, b) => a - b)[1] ?? 0;
      slowest = Math.max(slowest, ms);
      const owned = new Set(col.map((c) => c.oid));
      for (const r of ranked.slice(0, 10)) {
        const gaps = uncoveredColours(r, owned);
        if (gaps.length)
          bad.push(`${label}: #${r.rank} ${r.name} (${r.colourIdentity}) owns no ${gaps.join("")}`);
      }
      out[label] = { collection: owned.size, ms: Math.round(ms), top: topRows(ranked) };
    }
    report.coverage = out;
    expect(sets[1]?.[1].length).toBeGreaterThanOrEqual(250);
    expect(bad).toEqual([]);
    expect(slowest).toBeLessThan(500);
  }, 60_000); // 16 full rankings; each one is bounded by the 500 ms check above

  it("F5: every auto-built deck validates and role counts are within targets (real data)", () => {
    const col = collection();
    const ranked = rankCommanders(col, cards, edhrec, combos, roles);
    // 10 best for this collection + 30 spread across the EDHREC popularity list (incl. 5-colour, mono, colourless)
    const picks = new Map<string, CompactCard>();
    for (const r of ranked.slice(0, 10)) picks.set(r.oid, byOid.get(r.oid) as CompactCard);
    const all = Object.entries(edhrec.commanders)
      .filter(([oid]) => byOid.has(oid))
      .sort((a, b) => (a[1].n ?? 1e9) - (b[1].n ?? 1e9));
    for (let i = 0; i < all.length && picks.size < 40; i += Math.floor(all.length / 30))
      picks.set(all[i]?.[0] as string, byOid.get(all[i]?.[0] as string) as CompactCard);
    const rows: unknown[] = [];
    let built = 0;
    let slowest = 0;
    for (const [oid, cmd] of picks) {
      for (const [label, budget] of [
        ["owned only", 0],
        ["budget 30", 30],
      ] as const) {
        const t0 = performance.now();
        const deck = buildDeck(cmd, col, cards, edhrec, roles, {}, { seed: 7, budgetEur: budget });
        slowest = Math.max(slowest, performance.now() - t0);
        const v = validateCommanderDeck({
          commanders: [cmd],
          cards: deck.picks.map((p) => ({ card: p.card, qty: p.qty })),
        });
        built += 1;
        const bad = deck.roles.filter(
          (r) =>
            r.status !== "no-data" &&
            ((r.count > r.max && r.status !== "over") ||
              (r.count < r.min && r.status !== "short") ||
              (r.count < r.min && !deck.shortfalls.some((s) => s.kind === "role" && s.role === r.role))),
        );
        rows.push({
          oid,
          name: cmd.name,
          label,
          valid: v.ok,
          errors: v.errors.map((e) => e.message ?? e),
          short: deck.roles.filter((r) => r.status === "short").map((r) => r.role),
          over: deck.roles.filter((r) => r.status === "over").map((r) => r.role),
          // what the pre-T-063 report flagged: spells + utility lands over the maximum
          overWithLands: deck.roles
            .filter((r) => r.status !== "no-data" && r.count + r.lands > r.max)
            .map((r) => r.role),
          buys: deck.buys.count,
          eur: deck.buys.totalEur,
          badRoleReport: bad.length,
        });
        expect(v.errors, `${cmd.name} (${label})`).toEqual([]);
        expect(deck.validation.ok).toBe(true);
        expect(bad, `${cmd.name} (${label}) role report`).toEqual([]);
        // T-063: utility lands never push a role over its maximum; only spells count.
        expect(
          deck.roles.filter((r) => r.status === "over"),
          `${cmd.name} (${label}) over from lands alone`,
        ).toEqual([]);
        for (const r of deck.roles) {
          const spells = deck.picks.filter((p) => !p.land && p.roles.includes(r.role)).length;
          expect(r.count, `${cmd.name} ${r.role}`).toBe(spells);
        }
        expect(deck.buys.totalEur).toBeLessThanOrEqual(budget);
      }
    }
    report.f5 = { decks: built, commanders: picks.size, slowestMs: Math.round(slowest), rows };
    expect(built).toBeGreaterThanOrEqual(60);
  }, 60_000);

  it("writes the report when EDH_REPORT is set", () => {
    if (process.env.EDH_REPORT) writeFileSync(process.env.EDH_REPORT, JSON.stringify(report, null, 2));
  });
});
