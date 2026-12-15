/**
 * T-148: the upgrader uses the budget. Big budgets buy more (no cap of 15, no 200 EUR clamp in core), spare
 * basics make room for spells, lands can be upgraded without losing colour sources (once the deck is at its
 * land target or no spare basic can leave, keeping a floor of basics, never with a tapped land that makes under 3 of the deck's
 * colours; the real-data sample gets its lands' oracle text from sample-text.json), a same-role swap at
 * the cap is not penalised, a larger budget never gives a worse deck, small budgets are at least as good as
 * the old upgrader (frozen in legacy.ts), and the result says why it stopped.
 */
import { afterEach, describe, expect, it } from "vitest";
import { type BuiltDeck, buildDeck } from "../../src/build/index.ts";
import { landColours } from "../../src/build/stats.ts";
import { cleanRoles, DEFAULT_ROLE_TAGS } from "../../src/build/targets.ts";
import type { BuildRole } from "../../src/build/types.ts";
import type { CompactCard } from "../../src/card.ts";
import { isBasicLand, isLand } from "../../src/card-helpers.ts";
import { validateCommanderDeck } from "../../src/deck.ts";
import type { EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import {
  planUpgrades,
  suggestUpgrades,
  type UpgradeOptions,
  type UpgradeResult,
  type UpgradeSuggestion,
} from "../../src/upgrade/index.ts";
import { alwaysTapped, landMakes, searchesForBasic } from "../../src/upgrade/swaps.ts";
import { basics, commander, loadSample, mk, rng } from "../build/fixtures.ts";
import { legacySuggestUpgrades } from "./legacy.ts";
import sampleText from "./sample-text.json" with { type: "json" };

/** T-173: these decks keep the 37 lands they were written for (the builder now sets the count from the spells). */
const LEGACY_TARGETS = { lands: 37 };

// These tests are synchronous and run for over a minute on a CI runner. Without a pause the worker never reads
// vitest's replies, and the run fails with 'Timeout calling "onTaskUpdate"' although every test passed.
afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));

const sample = loadSample();
// The sample has no oracle text below the commanders; its lands and searching cards get theirs here.
const texts: Readonly<Record<string, string>> = sampleText.text;
const pool = [
  ...sample.cards.map((c) => (texts[c.oid] === undefined ? c : { ...c, text: texts[c.oid] as string })),
  ...basics().filter((b) => !sample.byName.has(b.name)),
];

interface Scenario {
  name: string;
  cmd: CompactCard;
  collection: OwnedCard[];
  deck: BuiltDeck;
}

/** Every sample commander with a large, a middling and a thin made-up collection, built with no budget. */
function scenarios(): Scenario[] {
  const out: Scenario[] = [];
  let seed = 900;
  for (const oid of Object.keys(sample.edhrec.commanders).sort()) {
    const cmd = sample.cards.find((c) => c.oid === oid) as CompactCard;
    const list = sample.edhrec.commanders[oid]?.cards ?? [];
    for (const share of [0.6, 0.3, 0.1]) {
      seed += 1;
      const rand = rng(seed);
      const collection = list.filter(() => rand() < share).map(([o]) => ({ oid: o, qty: 1 }));
      const deck = buildDeck(cmd, collection, pool, sample.edhrec, sample.roles, LEGACY_TARGETS, { seed });
      out.push({ name: `${cmd.name} ${share}`, cmd, collection, deck });
    }
  }
  return out;
}

const all = scenarios();
const BUDGETS = [0, 5, 10, 20, 35, 60, 100, 200, 500, 1000, 2000, 5000];

const plan = (s: Scenario, opts: UpgradeOptions = {}) =>
  planUpgrades(s.deck, s.collection, pool, sample.edhrec, sample.roles, new Map(), opts);

interface Entry {
  card: CompactCard;
  qty: number;
}

/** The deck's cards after the swaps: a basic land loses one copy per swap, any other card leaves. */
function applySwaps(deck: BuiltDeck, swaps: readonly UpgradeSuggestion[]): Entry[] {
  const cards: Entry[] = deck.picks.map((p) => ({ card: p.card, qty: p.qty }));
  for (const s of swaps) {
    const i = cards.findIndex((e) => e.card.oid === s.replaces?.oid);
    expect(i, `${s.replaces?.name} is in the deck`).toBeGreaterThanOrEqual(0);
    const e = cards[i] as Entry;
    if (e.qty > 1) e.qty -= 1;
    else cards.splice(i, 1);
    cards.push({ card: s.card, qty: 1 });
  }
  return cards;
}

/**
 * The deck's worth, computed here apart from the upgrader: per card inclusion / 100 + 0.3 · synergy (lands
 * + 0.15 per extra identity colour in multicolour decks; basics 0), per role with data
 * 0.25 · min(n, min) − 0.15 · max(0, n − max), and −0.2 per basic land beyond the land target.
 */
function worth(deck: BuiltDeck, cards: readonly Entry[], edhrec: EdhrecInput, roles: RolesInput): number {
  const listed = new Map<string, { inclusion: number; synergy: number }>();
  for (const cmd of deck.commanders)
    for (const [oid, inc, syn] of edhrec.commanders[cmd.oid]?.cards ?? [])
      listed.set(oid, { inclusion: inc, synergy: syn });
  const roleOf = new Map<string, BuildRole[]>();
  for (const [role, tags] of Object.entries(DEFAULT_ROLE_TAGS) as [BuildRole, readonly string[]][])
    for (const t of tags)
      for (const oid of roles[t] ?? []) roleOf.set(oid, [...new Set([...(roleOf.get(oid) ?? []), role])]);
  const picked = new Map(deck.picks.map((p) => [p.card.oid, p.roles]));
  const counts = new Map<BuildRole, number>();
  let w = 0;
  let lands = 0;
  for (const { card, qty } of cards) {
    const l = listed.get(card.oid);
    const q = (l?.inclusion ?? 0) / 100 + 0.3 * (l?.synergy ?? 0);
    if (isLand(card)) {
      lands += qty;
      if (isBasicLand(card)) continue;
      const makes = landMakes(card, deck.colourIdentity);
      w += q + (deck.colourIdentity.length >= 2 && makes.length >= 2 ? 0.15 * (makes.length - 1) : 0);
      continue;
    }
    w += q * qty;
    const rs = picked.get(card.oid) ?? cleanRoles(roleOf.get(card.oid) ?? [], false, card);
    for (const r of rs) counts.set(r, (counts.get(r) ?? 0) + qty);
  }
  for (const r of deck.roles) {
    if (r.status === "no-data") continue;
    const n = counts.get(r.role) ?? 0;
    w += 0.25 * Math.min(n, r.min) - 0.15 * Math.max(0, n - r.max);
  }
  return w - 0.2 * Math.max(0, lands - deck.targets.lands);
}

/** A card's roles as the deck counts them: its pick's, or its cleaned Tagger roles for a card coming in. */
function rolesFor(deck: BuiltDeck, roles: RolesInput): (card: CompactCard) => BuildRole[] {
  const raw = new Map<string, BuildRole[]>();
  for (const [role, tags] of Object.entries(DEFAULT_ROLE_TAGS) as [BuildRole, readonly string[]][])
    for (const t of tags)
      for (const oid of roles[t] ?? []) raw.set(oid, [...new Set([...(raw.get(oid) ?? []), role])]);
  const picked = new Map(deck.picks.map((p) => [p.card.oid, p.roles]));
  return (card) => picked.get(card.oid) ?? cleanRoles(raw.get(card.oid) ?? [], isLand(card), card);
}

const swapsOf = (r: UpgradeResult) => [...r.freeSwaps, ...r.buys];

describe("T-148: the upgrader uses the budget", () => {
  it("5000 EUR is taken as is; more budget buys more cards, past the old limit of 15", {
    timeout: 60_000,
  }, () => {
    let small = 0;
    let big = 0;
    let past15 = 0;
    for (const s of all) {
      const p = plan(s, { lands: true });
      const a = p.forBudget(20);
      const b = p.forBudget(5000);
      expect(b.budgetEur).toBe(5000);
      expect(b.totalEur).toBeGreaterThanOrEqual(a.totalEur);
      expect(b.buys.length, s.name).toBeGreaterThanOrEqual(a.buys.length);
      small += a.buys.length;
      big += b.buys.length;
      if (b.buys.length > 15) past15 += 1;
    }
    expect(big).toBeGreaterThan(small);
    expect(past15).toBeGreaterThanOrEqual(12);
  });

  it("the per-card cap takes 5000 EUR and binds", () => {
    const s = all[1] as Scenario;
    const r = plan(s, { maxCardEur: 5000 }).forBudget(5000);
    expect(r.buys.length).toBeGreaterThan(0);
    const capped = plan(s, { maxCardEur: 1 }).forBudget(5000);
    for (const b of capped.buys) expect(b.eur).toBeLessThanOrEqual(1);
  });

  it("planUpgrades gives the same result as suggestUpgrades", () => {
    const s = all[4] as Scenario;
    const p = plan(s, { lands: true });
    for (const b of [0, 20, 500]) {
      const direct = suggestUpgrades(s.deck, s.collection, pool, sample.edhrec, sample.roles, new Map(), {
        lands: true,
        budgetEur: b,
      });
      expect(p.forBudget(b)).toEqual(direct);
    }
  });

  it("a larger budget never gives a worse deck; gains add up to the deck's worth", {
    timeout: 60_000,
  }, () => {
    for (const s of all) {
      for (const lands of [false, true]) {
        const p = plan(s, { lands });
        const before = worth(s.deck, s.deck.picks, sample.edhrec, sample.roles);
        let prev = Number.NEGATIVE_INFINITY;
        for (const b of BUDGETS) {
          const r = p.forBudget(b);
          const swaps = swapsOf(r);
          const cards = applySwaps(s.deck, swaps);
          const after = worth(s.deck, cards, sample.edhrec, sample.roles);
          const gain = swaps.reduce((n, x) => n + x.gain, 0);
          expect(after - before, `${s.name} ${b}`).toBeCloseTo(gain, 6);
          expect(after, `${s.name} lands=${lands} €${b}`).toBeGreaterThanOrEqual(prev - 1e-9);
          expect(r.totalEur).toBeLessThanOrEqual(b + 1e-9);
          prev = after;
        }
      }
    }
  });

  it("CR 903.4 / 903.5b: with land swaps every deck still validates and keeps 100 cards", {
    timeout: 60_000,
  }, () => {
    for (const s of all) {
      const r = plan(s, { lands: true }).forBudget(5000);
      const v = validateCommanderDeck({
        commanders: s.deck.commanders,
        cards: applySwaps(s.deck, swapsOf(r)),
      });
      expect(v.errors.length, s.name).toBeLessThanOrEqual(s.deck.validation.errors.length);
      expect(v.stats.total).toBe(s.deck.validation.stats.total);
    }
  });

  it("small budgets stay as good as a modified baseline: at 1 to 60 EUR as good as the old upgrader (with T-173's role-minimum rule, at bracket 5) overall, never far behind", {
    timeout: 60_000,
  }, () => {
    // Per case the old greedy can come out a little ahead, mostly through a swap its role accounting
    // overrated (true gain under the 0.1 threshold); overall the new one must be ahead.
    let cases = 0;
    let behind = 0;
    let total = 0;
    for (const s of all) {
      // The old upgrader knew no brackets (T-173): compare at bracket 5, where none of its swaps is barred.
      const p = plan(s, { bracket: 5 });
      for (const b of [1, 2, 3, 5, 8, 10, 15, 20, 30, 45, 60]) {
        const old = legacySuggestUpgrades(
          s.deck,
          s.collection,
          pool,
          sample.edhrec,
          sample.roles,
          new Map(),
          {
            budgetEur: b,
          },
        );
        const oldSwaps = [...old.freeSwaps, ...old.buys] as unknown as UpgradeSuggestion[];
        const wOld = worth(s.deck, applySwaps(s.deck, oldSwaps), sample.edhrec, sample.roles);
        const wNow = worth(s.deck, applySwaps(s.deck, swapsOf(p.forBudget(b))), sample.edhrec, sample.roles);
        cases += 1;
        total += wNow - wOld;
        if (wNow < wOld - 1e-9) behind += 1;
        expect(wNow, `${s.name} €${b}`).toBeGreaterThan(wOld - 0.3);
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(behind / cases).toBeLessThan(0.1);
  });

  it("nothing that fits the money left and beats a card by 0.1 is left unbought (checked apart, spells only)", {
    timeout: 120_000,
  }, () => {
    for (const s of all) {
      const p = plan(s);
      const owned = new Set(s.collection.map((c) => c.oid));
      for (const b of [1, 2, 3, 5, 8, 12, 20, 35]) {
        const r = p.forBudget(b);
        const swaps = swapsOf(r);
        const cards = applySwaps(s.deck, swaps);
        const w0 = worth(s.deck, cards, sample.edhrec, sample.roles);
        const left = b - r.totalEur;
        const added = new Set(swaps.map((x) => x.card.oid));
        const have = new Set(cards.map((e) => e.card.oid));
        const names = new Set([...cards.map((e) => e.card.name), s.cmd.name]);
        const outs = cards.filter((e) => !isLand(e.card) && e.qty === 1 && !added.has(e.card.oid));
        // T-173: a swap may not take a role below its minimum unless the incoming card fills it.
        const rolesOf = rolesFor(s.deck, sample.roles);
        const counts = new Map<BuildRole, number>();
        for (const e of cards) for (const r of rolesOf(e.card)) counts.set(r, (counts.get(r) ?? 0) + e.qty);
        const mins = new Map(s.deck.roles.filter((r) => r.status !== "no-data").map((r) => [r.role, r.min]));
        for (const [oid] of sample.edhrec.commanders[s.cmd.oid]?.cards ?? []) {
          const c = pool.find((x) => x.oid === oid);
          if (!c || have.has(oid) || names.has(c.name) || owned.has(oid) || isLand(c)) continue;
          if (c.eur === null || c.eur > left + 1e-9 || c.leg.commander !== "legal") continue;
          if (![...c.ci].every((x) => s.deck.colourIdentity.includes(x))) continue;
          for (const o of outs) {
            const fills = rolesOf(c);
            const short = rolesOf(o.card).some(
              (r) => (counts.get(r) ?? 0) <= (mins.get(r) ?? -1) && !fills.includes(r),
            );
            if (short) continue;
            const next: Entry[] = cards.filter((e) => e !== o).concat({ card: c, qty: 1 });
            const gain: number = worth(s.deck, next, sample.edhrec, sample.roles) - w0;
            if (gain < 0.1 - 1e-9) continue;
            const v = validateCommanderDeck({ commanders: s.deck.commanders, cards: next });
            if (v.errors.length > s.deck.validation.errors.length) continue;
            expect.fail(
              `${s.name} €${b}: ${c.name} (€${c.eur}) for ${o.card.name} gains ${gain.toFixed(3)}, €${left.toFixed(2)} left`,
            );
          }
        }
      }
    }
  });

  it("every stop sentence is true: a named next card costs more than what is left", {
    timeout: 60_000,
  }, () => {
    for (const s of all) {
      for (const lands of [false, true]) {
        const p = plan(s, { lands });
        for (const b of [...BUDGETS, 1, 2, 3, 6, 15]) {
          const r = p.forBudget(b);
          expect(r.stop.message, `${s.name} €${b}`).not.toMatch(/^Cheaper/);
          // T-173: a sentence on what the bracket keeps out may follow.
          const m = /costs €([\d.]+); €([\d.]+) is left\.(?: Not bought on purpose: .*)?$/.exec(
            r.stop.message,
          );
          if (m) expect(Number(m[1]), `${s.name} €${b}`).toBeGreaterThan(Number(m[2]));
          if (r.stop.kind === "budget" && b > 0)
            expect(m, `${s.name} €${b}: ${r.stop.message}`).not.toBeNull();
        }
      }
    }
  });

  it("a same-role swap is not penalised when the outgoing card frees the slot", () => {
    const cmd = commander("Role Boss", "R");
    const removal = [0, 1, 2].map((i) => mk({ name: `Old Removal ${i}`, ci: "R" }));
    const filler = Array.from({ length: 59 }, (_, i) => mk({ name: `Good Card ${i}`, ci: "R" }));
    const better = mk({ name: "Better Removal", ci: "R", eur: 1 });
    const world = [cmd, ...removal, ...filler, better, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: {
          cards: [
            ...removal.map((c) => [c.oid, 20, 0]),
            ...filler.map((c) => [c.oid, 70, 0]),
            [better.oid, 33, 0],
          ],
        },
      },
    } as unknown as EdhrecInput;
    const roles = { removal: [...removal, better].map((c) => c.oid) };
    const own = [...removal, ...filler].map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(
      cmd,
      own,
      world,
      edhrec,
      roles,
      { lands: 37, roles: { removal: { min: 1, max: 3 } } },
      { seed: 1 },
    );
    expect(deck.stats.roleCounts.removal).toBe(3);
    const old = legacySuggestUpgrades(deck, own, world, edhrec, roles, new Map(), { budgetEur: 10 });
    expect(old.buys).toEqual([]);
    const r = suggestUpgrades(deck, own, world, edhrec, roles, new Map(), { budgetEur: 10 });
    expect(r.buys.map((b) => [b.card.name, b.replaces?.name])).toEqual([["Better Removal", "Old Removal 0"]]);
    expect(r.buys[0]?.gain).toBeCloseTo(0.13, 6);
  });

  describe("lands", () => {
    const thin = (ci: string, spells: readonly CompactCard[], listedLands: readonly CompactCard[] = []) => {
      const cmd = commander("Land Boss", ci);
      const owned = spells.slice(0, 10);
      const page = Array.from({ length: 70 }, (_, i) =>
        mk({ name: `Listed Spell ${String(i).padStart(2, "0")}`, ci: ci[i % ci.length] as string, eur: 1 }),
      );
      const world = [cmd, ...spells, ...page, ...listedLands, ...basics()];
      const edhrec = {
        commanders: {
          [cmd.oid]: {
            cards: [
              ...owned.map((c) => [c.oid, 10, 0]),
              ...page.map((c, i) => [c.oid, 60 - i * 0.5, 0]),
              ...listedLands.map((c) => [c.oid, 50, 0]),
            ],
          },
        },
      } as unknown as EdhrecInput;
      const own = owned.map((c) => ({ oid: c.oid, qty: 1 }));
      const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
      return { cmd, world, edhrec, own, deck };
    };
    const sources = (deck: BuiltDeck, cards: readonly Entry[]) => {
      const out: Record<string, number> = {};
      for (const { card, qty } of cards)
        for (const c of landColours(card, deck.colourIdentity)) out[c] = (out[c] ?? 0) + qty;
      return out;
    };
    const landCount = (cards: readonly Entry[]) =>
      cards.reduce((n, e) => n + (isLand(e.card) ? e.qty : 0), 0);

    it("spare basics make room for spells: lands come down to the target, each colour keeps its floor", () => {
      const spells = Array.from({ length: 10 }, (_, i) =>
        mk({ name: `Own Spell ${i}`, ci: i % 2 ? "B" : "R" }),
      );
      const w = thin("BR", spells);
      expect(w.deck.stats.lands).toBeGreaterThan(80);
      const off = suggestUpgrades(w.deck, w.own, w.world, w.edhrec, {}, new Map(), { budgetEur: 5000 });
      expect(off.buys.every((b) => !isLand(b.replaces as CompactCard))).toBe(true);
      const r = suggestUpgrades(w.deck, w.own, w.world, w.edhrec, {}, new Map(), {
        budgetEur: 5000,
        lands: true,
      });
      const cards = applySwaps(w.deck, swapsOf(r));
      expect(landCount(cards)).toBe(37);
      expect(r.buys.length).toBeGreaterThanOrEqual(62);
      expect(r.buys.some((b) => b.reasons.some((x) => x.includes("spare")))).toBe(true);
      const src = sources(w.deck, cards);
      // Pips split evenly between B and R: each keeps at least 85 % of half the land target.
      for (const c of ["B", "R"]) expect(src[c] ?? 0).toBeGreaterThanOrEqual(Math.ceil(0.85 * 0.5 * 37));
    });

    it("a thin five-colour deck held above its land target by the colour floors buys lands, then ends at the target", () => {
      // 5 colours × 8 sources need 40 basics: spare basics alone stop at 40 lands for a 37 target.
      const spells = Array.from({ length: 10 }, (_, i) =>
        mk({ name: `Own Spell ${i}`, ci: "WUBRG"[i % 5] as string }),
      );
      const tower = mk({
        name: "Test Tower",
        type: "Land",
        text: "{T}: Add one mana of any color in your commander's color identity.",
        eur: 1,
      });
      const duals = ["WU", "UB", "BR", "RG", "GW"].map((ci) =>
        mk({ name: `Test Dual ${ci}`, ci, type: "Land", eur: 2 }),
      );
      const w = thin("WUBRG", spells, [tower, ...duals]);
      expect(w.deck.stats.lands).toBeGreaterThan(80);
      const r = suggestUpgrades(w.deck, w.own, w.world, w.edhrec, {}, new Map(), {
        budgetEur: 5000,
        lands: true,
      });
      const cards = applySwaps(w.deck, swapsOf(r));
      expect(landCount(cards)).toBe(37);
      const bought = swapsOf(r)
        .filter((x) => isLand(x.card))
        .map((x) => x.card.name)
        .sort();
      expect(bought).toEqual([tower, ...duals].map((c) => c.name).sort());
      // "Nothing else is clearly better" is true: every better land is in.
      expect(r.stop.kind).toBe("no-better");
      const src = sources(w.deck, cards);
      for (const c of "WUBRG") expect(src[c] ?? 0, c).toBeGreaterThanOrEqual(8);
    });

    it("a nonbasic land in the deck never leaves: bought lands replace basic lands only", {
      timeout: 60_000,
    }, () => {
      for (const s of all) {
        const p = plan(s, { lands: true });
        for (const b of [5, 20, 100, 500, 5000]) {
          for (const x of swapsOf(p.forBudget(b))) {
            const out = x.replaces as CompactCard;
            expect(isLand(out) && !isBasicLand(out), `${s.name} €${b}: ${x.card.name} <- ${out.name}`).toBe(
              false,
            );
          }
        }
      }
      const cmd = commander("Cradle Boss", "BG");
      const spells = Array.from({ length: 62 }, (_, i) =>
        mk({ name: `Own Spell ${i}`, ci: i % 2 ? "B" : "G" }),
      );
      const cradle = mk({ name: "Test Cradle", ci: "G", type: "Legendary Land" });
      const duals = Array.from({ length: 40 }, (_, i) =>
        mk({ name: `Test Dual ${i}`, ci: "BG", type: "Land", eur: 1 }),
      );
      const world = [cmd, ...spells, cradle, ...duals, ...basics()];
      const edhrec = {
        commanders: { [cmd.oid]: { cards: [[cradle.oid, 1, 0], ...duals.map((c) => [c.oid, 50, 0])] } },
      } as unknown as EdhrecInput;
      const own = [...spells, cradle].map((c) => ({ oid: c.oid, qty: 1 }));
      const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
      expect(deck.picks.some((x) => x.card.oid === cradle.oid)).toBe(true);
      const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 5000, lands: true });
      expect(r.buys.length).toBeGreaterThan(20);
      for (const x of swapsOf(r)) expect(isBasicLand(x.replaces as CompactCard), x.replaces?.name).toBe(true);
    });

    it("fetchlands count the colours they fetch, and an owned fetchland is never cut", () => {
      const fetchText = (what: string) =>
        `{T}, Pay 1 life, Sacrifice this land: Search your library for ${what}, put it onto the battlefield, then shuffle.`;
      const verdant = mk({
        name: "Verdant Test Catacombs",
        type: "Land",
        text: fetchText("a Swamp or Forest card"),
      });
      const wilds = mk({ name: "Evolving Test Wilds", type: "Land", text: fetchText("a basic land card") });
      const reflecting = mk({
        name: "Reflecting Test Pool",
        type: "Land",
        text: "{T}: Add one mana of any type that a land you control could produce.",
      });
      const verge = mk({
        name: "Krosan Test Verge",
        type: "Land",
        text: "{2}, {T}, Sacrifice this land: Search your library for a Forest card and a Plains card, put them onto the battlefield tapped, then shuffle.",
      });
      expect(landMakes(verdant, "BG")).toBe("BG");
      expect(landMakes(verdant, "WUB")).toBe("B");
      expect(landMakes(wilds, "WUB")).toBe("WUB");
      expect(landMakes(reflecting, "UG")).toBe("UG");
      expect(landMakes(verge, "WG")).toBe("WG");
      expect(landMakes(mk({ name: "Plain Test Land", type: "Land" }), "BG")).toBe("");

      const cmd = commander("Fetch Boss", "BG");
      const spells = Array.from({ length: 62 }, (_, i) =>
        mk({ name: `Own Spell ${i}`, ci: i % 2 ? "B" : "G" }),
      );
      const duals = Array.from({ length: 40 }, (_, i) =>
        mk({ name: `Test Dual ${i}`, ci: "BG", type: "Land", eur: 1 }),
      );
      const world = [cmd, ...spells, verdant, ...duals, ...basics()];
      const edhrec = {
        commanders: { [cmd.oid]: { cards: [[verdant.oid, 1, 0], ...duals.map((c) => [c.oid, 50, 0])] } },
      } as unknown as EdhrecInput;
      const own = [...spells, verdant].map((c) => ({ oid: c.oid, qty: 1 }));
      const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
      expect(deck.picks.some((p) => p.card.oid === verdant.oid)).toBe(true);
      const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 5000, lands: true });
      expect(r.buys.length).toBeGreaterThan(20);
      expect(r.buys.some((b) => b.replaces?.oid === verdant.oid)).toBe(false);
    });

    it("a thin three-colour deck keeps at least 8 sources of each commander colour after spare basics leave", () => {
      const cmd = commander("Three Boss", "WBR");
      const owned = Array.from({ length: 10 }, (_, i) => mk({ name: `Own Spell ${i}`, ci: "B" }));
      const page = Array.from({ length: 70 }, (_, i) => mk({ name: `Listed B ${i}`, ci: "B", eur: 1 }));
      const world = [cmd, ...owned, ...page, ...basics()];
      const edhrec = {
        commanders: {
          [cmd.oid]: {
            cards: [...owned.map((c) => [c.oid, 10, 0]), ...page.map((c, i) => [c.oid, 60 - i * 0.5, 0])],
          },
        },
      } as unknown as EdhrecInput;
      const own = owned.map((c) => ({ oid: c.oid, qty: 1 }));
      const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
      expect(deck.stats.lands).toBeGreaterThan(80);
      const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 5000, lands: true });
      const cards = applySwaps(deck, swapsOf(r));
      const src = sources(deck, cards);
      for (const c of ["W", "B", "R"]) expect(src[c] ?? 0, c).toBeGreaterThanOrEqual(8);
      expect(r.buys.length).toBeGreaterThan(40);
    });

    it("a better land replaces a basic and keeps every colour source; at most 4 colourless lands", () => {
      const spells = Array.from({ length: 62 }, (_, i) =>
        mk({ name: `Own Spell ${i}`, ci: i % 2 ? "B" : "R" }),
      );
      const dual = mk({ name: "Sulfur Test Falls", ci: "BR", type: "Land", eur: 3 });
      const utility = Array.from({ length: 6 }, (_, i) =>
        mk({ name: `Utility Land ${i}`, ci: "", type: "Land", eur: 1 }),
      );
      const cmd = commander("Land Boss", "BR");
      const world = [cmd, ...spells, dual, ...utility, ...basics()];
      const edhrec = {
        commanders: { [cmd.oid]: { cards: [[dual.oid, 60, 0], ...utility.map((c) => [c.oid, 50, 0])] } },
      } as unknown as EdhrecInput;
      const own = spells.map((c) => ({ oid: c.oid, qty: 1 }));
      const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
      expect(deck.picks.some((p) => p.card.oid === dual.oid)).toBe(false);
      const before = sources(deck, deck.picks);
      const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 100, lands: true });
      expect(r.buys.map((b) => b.card.name)).toContain("Sulfur Test Falls");
      expect(r.buys.every((b) => isBasicLand(b.replaces as CompactCard))).toBe(true);
      const cards = applySwaps(deck, swapsOf(r));
      expect(landCount(cards)).toBe(37);
      const colourless = cards.filter((e) => isLand(e.card) && landColours(e.card, "BR") === "").length;
      expect(colourless).toBe(4);
      const after = sources(deck, cards);
      for (const c of ["B", "R"]) {
        expect(after[c] ?? 0).toBeGreaterThanOrEqual(Math.min(before[c] ?? 0, Math.ceil(0.85 * 0.5 * 37)));
      }
      expect(r.buys.find((b) => b.card.oid === dual.oid)?.reasons).toContain("Makes B and R.");
      // Without land swaps nothing changes.
      expect(suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { budgetEur: 100 }).buys).toEqual([]);
    });

    const LAND_BUDGETS = [5, 10, 25, 100, 500, 5000];
    const basicCount = (cards: readonly Entry[]) =>
      cards.reduce((n, e) => n + (isBasicLand(e.card) ? e.qty : 0), 0);
    const searcherCount = (s: Scenario, cards: readonly Entry[]) =>
      s.deck.commanders.filter(searchesForBasic).length +
      cards.reduce((n, e) => n + (searchesForBasic(e.card) ? e.qty : 0), 0);

    it("spare basics go to spells first: no land replaces a basic above the land target while a spare basic can leave (real data)", {
      timeout: 60_000,
    }, () => {
      let over = 0;
      for (const s of all) {
        const p = plan(s, { lands: true });
        const start = landCount(s.deck.picks);
        const target = s.deck.targets.lands;
        for (const b of LAND_BUDGETS) {
          const swaps = swapsOf(p.forBudget(b));
          const lands = landCount(applySwaps(s.deck, swaps));
          // The land count only falls (a spare basic leaves for a spell) or stays (a land for a basic). In
          // these decks the floors never hold spare basics above the target, so a land comes in only once
          // the deck is at its target, and it stays there (the five-colour case above is the exception).
          if (swaps.some((x) => isLand(x.card))) expect(lands, `${s.name} €${b}`).toBeLessThanOrEqual(target);
          expect(lands, `${s.name} €${b}`).toBeGreaterThanOrEqual(Math.min(start, target));
        }
        if (start > target) {
          over += 1;
          expect(landCount(applySwaps(s.deck, swapsOf(p.forBudget(5000)))), s.name).toBe(target);
        }
      }
      expect(over).toBeGreaterThan(0);
    });

    it("keeps a floor of basics: at least 10, or one per card that searches for a basic land (real data)", {
      timeout: 60_000,
    }, () => {
      let bound = 0;
      for (const s of all) {
        const p = plan(s, { lands: true });
        const start = basicCount(s.deck.picks);
        for (const b of LAND_BUDGETS) {
          const cards = applySwaps(s.deck, swapsOf(p.forBudget(b)));
          const left = basicCount(cards);
          const wanted = Math.max(10, Math.ceil(s.deck.targets.lands / 4), searcherCount(s, cards));
          // Never more basics than the deck had.
          expect(left, `${s.name} €${b}`).toBeGreaterThanOrEqual(Math.min(start, wanted));
          if (left < start && left === wanted) bound += 1;
        }
      }
      expect(bound).toBeGreaterThan(0);
    });

    it("CR 614.1d: a land that always enters tapped and makes fewer than 3 of the deck's colours never replaces a basic (real data)", {
      timeout: 60_000,
    }, () => {
      let tappedListed = 0;
      let tappedThree = 0;
      for (const s of all) {
        const id = s.deck.colourIdentity;
        const have = new Set(s.deck.picks.map((x) => x.card.oid));
        for (const [oid, inclusion] of sample.edhrec.commanders[s.cmd.oid]?.cards ?? []) {
          const c = pool.find((x) => x.oid === oid);
          if (
            c &&
            !have.has(oid) &&
            isLand(c) &&
            alwaysTapped(c) &&
            landMakes(c, id).length < 3 &&
            inclusion >= 20
          )
            tappedListed += 1;
        }
        const p = plan(s, { lands: true });
        for (const b of LAND_BUDGETS) {
          for (const x of swapsOf(p.forBudget(b))) {
            if (!isLand(x.card) || !alwaysTapped(x.card)) continue;
            expect(landMakes(x.card, id).length, `${s.name} €${b}: ${x.card.name}`).toBeGreaterThanOrEqual(3);
            tappedThree += 1;
          }
        }
      }
      // Tapped two-colour lands are on the pages and often played; triomes still come in.
      expect(tappedListed).toBeGreaterThan(20);
      expect(tappedThree).toBeGreaterThan(0);
    });

    it("CR 614.1d / 302.6: which lands always enter tapped", () => {
      const land = (name: string, text: string, type = "Land") => mk({ name, type, text });
      const tapped = [
        land("Test Guildgate", "This land enters tapped.\n{T}: Add {W} or {U}.", "Land — Gate"),
        land("Test Temple", "This land enters tapped.\nWhen this land enters, scry 1.\n{T}: Add {W} or {B}."),
        land(
          "Test Chancery",
          "This land enters tapped.\nWhen this land enters, return a land you control to its owner's hand.\n{T}: Add {W}{U}.",
        ),
        land(
          "Test Triome",
          "({T}: Add {G}, {W}, or {U}.)\nThis land enters tapped.\nCycling {3}",
          "Land — Forest Plains Island",
        ),
        land("Old Wording Gate", "Old Wording Gate enters the battlefield tapped.\n{T}: Add {B} or {G}."),
        land(
          "Test Wilds",
          "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
        ),
        land(
          "Test Landscape",
          "This land enters tapped.\n{T}: Add {C}.\n{2}, {T}, Sacrifice this land: Search your library for up to two basic land cards that share a land type, put them onto the battlefield tapped, then shuffle.",
        ),
        land("Test Arbor", "", "Land Creature — Forest Dryad"),
      ];
      const untapped = [
        land(
          "Test Grave",
          "({T}: Add {U} or {B}.)\nAs this land enters, you may pay 2 life. If you don't, it enters tapped.",
          "Land — Island Swamp",
        ),
        land(
          "Test Snarl",
          "As this land enters, you may reveal a Forest or Island card from your hand. If you don't, this land enters tapped.\n{T}: Add {G} or {U}.",
        ),
        land(
          "Test Fortress",
          "This land enters tapped unless you control a Plains or an Island.\n{T}: Add {W} or {U}.",
        ),
        land(
          "Test Canal",
          "This land enters tapped unless you control two or fewer other lands.\n{T}: Add {U} or {R}.",
        ),
        land(
          "Test Suite",
          "This land enters tapped unless you have two or more opponents.\n{T}: Add {B} or {R}.",
        ),
        land(
          "Test Lair",
          "If you control two or more other lands, this land enters tapped.\n{T}: Add {B} or {R}.",
        ),
        land(
          "Test Passage",
          "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle. Then if you control four or more lands, untap that land.",
        ),
        land(
          "Test Vista",
          "{T}, Pay 1 life, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield, then shuffle.",
        ),
        land(
          "Test Woodland",
          "{T}: Add {C}.\n{3}{G}, {T}, Sacrifice this land: Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.",
        ),
        land("Test Tower", "{T}: Add one mana of any color in your commander's color identity."),
        mk({ name: "Test Rock", type: "Artifact", text: "This artifact enters tapped.\n{T}: Add {C}{C}." }),
      ];
      for (const c of tapped) expect(alwaysTapped(c), c.name).toBe(true);
      for (const c of untapped) expect(alwaysTapped(c), c.name).toBe(false);
    });

    it("CR 701.23: which cards search for a basic land", () => {
      const yes = [
        "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
        "Search your library for a Plains, Island, Swamp, or Mountain card, put it onto the battlefield tapped, then shuffle.",
        "When this creature enters, search your library for a Forest card, put that card onto the battlefield, then shuffle.",
        "{T}, Pay 1 life, Sacrifice this land: Search your library for a Swamp or Forest card, put it onto the battlefield, then shuffle.",
        "{T}: Add {C}.\nBasic landcycling {1} ({1}, Discard this card: Search your library for a basic land card, reveal it, put it into your hand, then shuffle.)",
      ];
      const no = [
        "Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.",
        "Search your library for a card, put that card into your hand, then shuffle. ",
        "{1}, {T}, Sacrifice this artifact: Search your library for a land card, reveal it, put it into your hand, then shuffle.",
        "({T}: Add {G}, {W}, or {U}.)\nThis land enters tapped.\nCycling {3} ({3}, Discard this card: Draw a card.)",
      ];
      for (const t of yes) expect(searchesForBasic(mk({ name: "Yes", text: t })), t).toBe(true);
      for (const t of no) expect(searchesForBasic(mk({ name: "No", text: t })), t).toBe(false);
      expect(searchesForBasic(mk({ name: "Forest", type: "Basic Land — Forest" }))).toBe(false);
    });
  });

  describe("says why it stops", () => {
    const spells = Array.from({ length: 10 }, (_, i) => mk({ name: `Own Spell ${i}`, ci: "G" }));
    const cmd = commander("Stop Boss", "G");
    const page = Array.from({ length: 30 }, (_, i) => mk({ name: `Listed ${i}`, ci: "G", eur: 2 + i }));
    const world = [cmd, ...spells, ...page, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: { cards: [...spells.map((c) => [c.oid, 5, 0]), ...page.map((c) => [c.oid, 50, 0])] },
      },
    } as unknown as EdhrecInput;
    const own = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
    const run = (o: UpgradeOptions) =>
      suggestUpgrades(deck, own, world, edhrec, {}, new Map(), { lands: true, ...o });

    it("the budget runs out: names the next card and what is left", () => {
      const r = run({ budgetEur: 10 });
      expect(r.stop.kind).toBe("budget");
      expect(r.stop.message).toMatch(/costs €\d+\.\d\d; €\d+\.\d\d is left\.$/);
    });
    it("no budget", () => {
      const r = run({ budgetEur: 0 });
      expect(r.stop.kind).toBe("budget");
      expect(r.stop.message).toBe("Set a budget to see cards to buy.");
    });
    it("everything worth buying is bought, and the money left is named (T-154)", () => {
      const r = run({ budgetEur: 5000 });
      expect(r.buys.length).toBe(30);
      expect(r.stop.kind).toBe("no-better");
      expect(r.stop.message).toBe(
        `Nothing else on the commander's EDHREC page is clearly better than a card in the deck, so ${new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(5000 - r.totalEur)} stays unspent.`,
      );
    });
    it("the per-card limit", () => {
      const r = run({ budgetEur: 5000, maxCardEur: 1.5 });
      expect(r.buys).toEqual([]);
      expect(r.stop.kind).toBe("card-cap");
      expect(r.stop.message).toBe("The cards still worth buying cost more than your €1.50 limit per card.");
    });
    it("the most buys asked for", () => {
      const r = run({ budgetEur: 5000, maxBuys: 2 });
      expect(r.buys.length).toBe(2);
      expect(r.stop.kind).toBe("max-buys");
    });
  });
});
