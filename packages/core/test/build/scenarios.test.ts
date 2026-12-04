/**
 * Acceptance: every auto-built deck validates with validateCommanderDeck over generated scenarios — the
 * eight real-data commanders (fixtures from the `data` branch) with several collections each, plus synthetic
 * worlds: thin collections, budgets, partners, a Background pair and a colourless commander.
 */
import { describe, expect, it } from "vitest";
import { type BuiltDeck, buildDeck, DEFAULT_ROLE_TAGS } from "../../src/build/index.ts";
import type { CompactCard } from "../../src/card.ts";
import { isBasicLand, isLand } from "../../src/card-helpers.ts";
import { isSubsetIdentity } from "../../src/colour.ts";
import { combinedColourIdentity } from "../../src/commander.ts";
import { validateCommanderDeck } from "../../src/deck.ts";
import type { EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { basics, edhrecPage, loadSample, mk, own, rng, syntheticWorld } from "./fixtures.ts";

interface Scenario {
  name: string;
  commanders: CompactCard[];
  collection: OwnedCard[];
  cards: CompactCard[];
  edhrec: EdhrecInput;
  roles: RolesInput;
  budgetEur?: number;
  seed?: number;
}

const sample = loadSample();
// The sample has no basic lands for every colour as owned cards; basics come from the card pool.
const sampleCards = [...sample.cards, ...basics().filter((b) => !sample.byName.has(b.name))];

/** A random share of the commander's EDHREC list plus random other sample cards. */
function sampleCollection(cmdOid: string, share: number, extra: number, seed: number): OwnedCard[] {
  const rand = rng(seed);
  const list = sample.edhrec.commanders[cmdOid]?.cards ?? [];
  const picked = list.filter(() => rand() < share).map(([oid]) => oid);
  const others = sample.cards.filter(() => rand() < extra).map((c) => c.oid);
  return [...new Set([...picked, ...others])].map((oid) => ({ oid, qty: 1 }));
}

function sampleScenarios(): Scenario[] {
  const out: Scenario[] = [];
  let seed = 100;
  for (const oid of Object.keys(sample.edhrec.commanders).sort()) {
    const cmd = sample.cards.find((c) => c.oid === oid) as CompactCard;
    for (const [share, extra, budget] of [
      [0.7, 0.1, 0],
      [0.25, 0.02, 0],
      [0.1, 0, 15],
    ] as const) {
      seed += 1;
      out.push({
        name: `${cmd.name}: own ${share * 100}% of the list, budget ${budget}`,
        commanders: [cmd],
        collection: sampleCollection(oid, share, extra, seed),
        cards: sampleCards,
        edhrec: sample.edhrec,
        roles: sample.roles,
        budgetEur: budget,
        seed,
      });
    }
  }
  return out;
}

function syntheticScenarios(): Scenario[] {
  const w = syntheticWorld(3000, 11);
  const rand = rng(5);
  const lead = (name: string, ci: string, text = "", type = "Legendary Creature — Test") =>
    mk({ oid: `cmd-${name}`, name, ci, text, type, pow: "2" });
  const partnerA = lead("Partner A", "BR", "Partner");
  const partnerB = lead("Partner B", "G", "Partner");
  const chooser = lead("Chooser", "W", "Choose a Background");
  const background = mk({
    oid: "bg",
    name: "Some Background",
    ci: "U",
    type: "Legendary Enchantment — Background",
  });
  const golem = lead("Golem", "", "", "Legendary Artifact Creature — Golem");
  const five = lead("Five", "WUBRG");
  const mono = lead("Mono", "G");
  const cards = [...w.cards, partnerA, partnerB, chooser, background, golem, five, mono];
  const half = w.pool.filter(() => rand() < 0.5);
  const page = (c: CompactCard, colours: string, n: number): EdhrecInput["commanders"] =>
    edhrecPage(c.oid, w.pool.filter((p) => isSubsetIdentity(p.ci, colours)).slice(0, n));
  const edhrec: EdhrecInput = {
    commanders: {
      ...page(partnerA, "BR", 250),
      ...page(mono, "G", 200),
      ...page(five, "WUBRG", 250),
    },
  };
  const base = { cards, edhrec, roles: w.roles };
  return [
    { name: "partners, half the pool", commanders: [partnerA, partnerB], collection: own(half), ...base },
    { name: "Background pair", commanders: [chooser, background], collection: own(half), ...base },
    { name: "colourless commander", commanders: [golem], collection: own(half), ...base },
    { name: "colourless, nothing owned", commanders: [golem], collection: [], ...base },
    { name: "five colours, whole pool", commanders: [five], collection: own(w.pool), ...base },
    { name: "mono green, thin (30 cards)", commanders: [mono], collection: own(half.slice(0, 30)), ...base },
    {
      name: "mono green, thin with budget",
      commanders: [mono],
      collection: own(half.slice(0, 30)),
      budgetEur: 25,
      ...base,
    },
    { name: "mono green, nothing owned", commanders: [mono], collection: [], ...base },
    {
      name: "partners, budget only",
      commanders: [partnerA, partnerB],
      collection: [],
      budgetEur: 40,
      ...base,
    },
  ];
}

const scenarios = [...sampleScenarios(), ...syntheticScenarios()];

function run(s: Scenario): BuiltDeck {
  return buildDeck(
    s.commanders,
    s.collection,
    s.cards,
    s.edhrec,
    s.roles,
    {},
    {
      seed: s.seed ?? 1,
      budgetEur: s.budgetEur ?? 0,
    },
  );
}

describe("buildDeck scenarios", () => {
  it("has at least 20 scenarios", () => {
    expect(scenarios.length).toBeGreaterThanOrEqual(20);
  });

  for (const s of scenarios) {
    describe(s.name, () => {
      const deck = run(s);
      const identity = combinedColourIdentity(s.commanders);

      it("CR 903.5: validates with validateCommanderDeck", () => {
        const v = validateCommanderDeck({
          commanders: s.commanders,
          cards: deck.picks.map((p) => ({ card: p.card, qty: p.qty })),
        });
        expect(v.errors).toEqual([]);
        expect(deck.validation.ok).toBe(true);
        expect(deck.shortfalls.some((x) => x.kind === "size")).toBe(false);
      });

      it("CR 903.4: stays in the combined colour identity; owned, basic or bought within budget", () => {
        const owned = new Set(s.collection.map((o) => o.oid));
        for (const p of deck.picks) {
          expect(isSubsetIdentity(p.card.ci, identity)).toBe(true);
          if (p.source === "owned") expect(owned.has(p.card.oid)).toBe(true);
          if (p.source === "basic") expect(isBasicLand(p.card)).toBe(true);
        }
        expect(deck.buys.totalEur).toBeLessThanOrEqual(s.budgetEur ?? 0);
        if (!s.budgetEur) expect(deck.buys.count).toBe(0);
      });

      it("keeps roles within targets, or reports the shortfall", () => {
        for (const r of deck.roles) {
          if (r.status === "no-data") continue;
          // Over a cap only instead of a basic land; reported as "over", never as a shortfall.
          if (r.count > r.max) expect(r.status).toBe("over");
          if (r.count < r.min) {
            expect(r.status).toBe("short");
            expect(deck.shortfalls).toContainEqual(expect.objectContaining({ kind: "role", role: r.role }));
          }
        }
      });

      it("meets role minimums when the collection has plenty of tagged cards", () => {
        const owned = new Set(s.collection.map((o) => o.oid));
        const byOid = new Map(s.cards.map((c) => [c.oid, c]));
        for (const r of deck.roles) {
          if (r.status === "no-data") continue;
          const tags = DEFAULT_ROLE_TAGS[r.role];
          const available = new Set(
            tags
              .flatMap((t) => s.roles[t] ?? [])
              .filter((oid) => {
                const c = byOid.get(oid);
                return (
                  c !== undefined &&
                  owned.has(oid) &&
                  c.leg.commander === "legal" &&
                  !isLand(c) &&
                  isSubsetIdentity(c.ci, identity)
                );
              }),
          );
          if (available.size >= r.min * 3) expect(r.count).toBeGreaterThanOrEqual(r.min);
        }
      });

      it("explains every pick", () => {
        for (const p of deck.picks) expect(p.reason).not.toBe("");
      });
    });
  }

  it("is deterministic given a seed", () => {
    for (const s of scenarios.slice(0, 6)) {
      const a = buildDeck(
        s.commanders,
        s.collection,
        s.cards,
        s.edhrec,
        s.roles,
        {},
        { seed: 9, variety: 0.4 },
      );
      const b = buildDeck(
        s.commanders,
        s.collection,
        s.cards,
        s.edhrec,
        s.roles,
        {},
        { seed: 9, variety: 0.4 },
      );
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });
});
