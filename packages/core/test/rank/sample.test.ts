/**
 * Sanity check on real data: a hand-built collection with three archetypes (vampires, goblins, elves)
 * ranked against a 15-commander sample of the EDHREC cache, Spellbook combos and Tagger roles from the
 * `data` branch (fixtures/edhrec-sample.json).
 */
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import { rankCommanders } from "../../src/rank/index.ts";
import type { OwnedCard, RankedCommander } from "../../src/rank/types.ts";
import { loadSample } from "./fixtures/world.ts";

const sample = loadSample();

const GENERIC = [
  "Sol Ring",
  "Command Tower",
  "Arcane Signet",
  "Swords to Plowshares",
  "Path to Exile",
  "Skullclamp",
  "Lightning Greaves",
  "Swiftfoot Boots",
  "Plains",
  "Swamp",
  "Mountain",
  "Forest",
];

/** Vampires: Edgar Markov and a typical budget vampire pile. */
const VAMPIRES = [
  "Edgar Markov",
  "Captivating Vampire",
  "Blood Artist",
  "Cordial Vampire",
  "Stromkirk Captain",
  "Welcoming Vampire",
  "Indulgent Aristocrat",
  "Legion Lieutenant",
  "Sanctum Seeker",
  "Vito, Thorn of the Dusk Rose",
  "Cruel Celebrant",
  "Path of Ancestry",
  "Voldaren Estate",
  "Olivia's Wrath",
  "Drana, Liberator of Malakir",
  "Markov Baron",
  "Viscera Seer",
  "Vampire of the Dire Moon",
  "Isolated Chapel",
];

/** Goblins: Krenko and his crew, including the Skirk Prospector + Goblin Warchief combo. */
const GOBLINS = [
  "Krenko, Mob Boss",
  "Goblin Warchief",
  "Skirk Prospector",
  "Impact Tremors",
  "Goblin Matron",
  "Goblin Chieftain",
  "Goblin Bombardment",
  "Siege-Gang Commander",
  "Goblin King",
  "Krenko's Command",
  "Goblin War Strike",
  "Dragon Fodder",
  "Goblin Ringleader",
  "Battle Hymn",
  "Goblin Instigator",
  "Hordeling Outburst",
  "Legion Warboss",
];

/** Elves: Lathril and the usual mana elves and lords. */
const ELVES = [
  "Lathril, Blade of the Elves",
  "Elvish Archdruid",
  "Llanowar Elves",
  "Priest of Titania",
  "Elvish Mystic",
  "Imperious Perfect",
  "Reclamation Sage",
  "Dwynen, Gilt-Leaf Daen",
  "Shaman of the Pack",
  "Lys Alana Huntmaster",
  "Fyndhorn Elves",
  "Skemfar Shadowsage",
  "Wirewood Channeler",
  "Timberwatch Elf",
  "Putrefy",
  "Woodland Cemetery",
];

function card(name: string): CompactCard {
  const c = sample.byName.get(name);
  if (!c) throw new Error(`not in sample: ${name}`);
  return c;
}

const collection: OwnedCard[] = [...GENERIC, ...VAMPIRES, ...GOBLINS, ...ELVES].map((name) => ({
  oid: card(name).oid,
  qty: name === "Swamp" || name === "Mountain" ? 12 : 1,
}));

const ranked = rankCommanders(collection, sample.cards, sample.edhrec, sample.combos, sample.roles);

const byName = (name: string): RankedCommander => {
  const r = ranked.find((x) => x.name === name);
  if (!r) throw new Error(`not ranked: ${name}`);
  return r;
};

/** Top 10 as a readable table (printed for review, and asserted below). */
function table(rs: RankedCommander[]): string {
  return rs
    .map(
      (r) =>
        `${String(r.rank).padStart(2)} ${r.name.padEnd(32)} ${r.score.toFixed(1).padStart(5)}  ` +
        `staples ${r.components.staples.toFixed(2)} syn ${r.components.synergy.toFixed(2)} ` +
        `combos ${r.breakdown.combos.completeCount}+${r.breakdown.combos.nearCount} ` +
        `buy €${r.breakdown.cost.buyEur.toFixed(0)} playables ${r.breakdown.viability.nonlandPlayables}`,
    )
    .join("\n");
}

/** Five-colour commanders with flat EDHREC lists (few cards above 40 % inclusion). */
const FLAT = ["Kenrith, the Returned King", "Child of Alara", "Jodah, the Unifier"];

describe("rankCommanders on the real-data sample", () => {
  it("ranks all 8 sample commanders", () => {
    console.log(`Ranking for the vampires/goblins/elves collection:\n${table(ranked)}`);
    expect(ranked).toHaveLength(8);
  });

  it("puts the three built archetypes (Edgar, Krenko, Lathril) on top", () => {
    expect(
      ranked
        .slice(0, 3)
        .map((r) => r.name)
        .sort(),
    ).toEqual(["Edgar Markov", "Krenko, Mob Boss", "Lathril, Blade of the Elves"]);
  });

  it("regression: flat five-colour commanders do not win on cheapness or colour count", () => {
    // Before the staples gate and top-30 pricing, Kenrith & co. beat real matches: almost no 40 %+ cards
    // meant a ~€2 buy cost, and five colours see every owned card.
    for (const flat of FLAT.map(byName)) {
      expect(flat.breakdown.gate).toBeLessThan(0.6);
      expect(flat.breakdown.cost.buyEur).toBeGreaterThan(20);
      for (const real of ranked.filter((r) => r.components.staples >= 2 * flat.components.staples)) {
        expect(real.rank).toBeLessThan(flat.rank);
      }
    }
    expect(byName("Teysa Karlov").rank).toBeLessThan(Math.min(...FLAT.map((n) => byName(n).rank)));
  });

  it("regression: combo scores differ between commanders (combos must be on the commander's plan)", () => {
    const scores = ranked.map((r) => r.components.combos);
    expect(Math.max(...scores) - Math.min(...scores)).toBeGreaterThan(0.3);
    expect(new Set(scores.map((s) => s.toFixed(2))).size).toBeGreaterThanOrEqual(4);
    // Krenko's own combos (he is a piece) are worth most.
    expect(byName("Krenko, Mob Boss").components.combos).toBe(Math.max(...scores));
    // Only the top 5 combos count.
    for (const r of ranked) expect(r.breakdown.combos.raw).toBeLessThanOrEqual(10);
  });

  it("ranks the commander the collection has nothing for last", () => {
    expect(byName("Urza, Lord High Artificer").rank).toBe(8);
  });

  it("explains Edgar's score with owned vampires, led by the most played ones", () => {
    const edgar = byName("Edgar Markov");
    expect(edgar.commander.owned).toBe(true);
    const staples = edgar.breakdown.staples.cards.map((c) => c.name);
    // Command Tower and Sol Ring tie on inclusion (91.8 %); the oracle id breaks the tie.
    expect(staples.slice(0, 2)).toEqual(["Command Tower", "Sol Ring"]);
    expect(staples[2]).toBe("Captivating Vampire");
    const synergy = edgar.breakdown.synergy.cards.map((c) => c.name);
    expect(synergy.slice(0, 3)).toEqual(["Captivating Vampire", "Cordial Vampire", "Blood Artist"]);
    // Off-colour cards (goblins are R, but elves are G) never count for a WBR commander (CR 903.5c).
    expect(staples).not.toContain("Elvish Archdruid");
  });

  it("finds Krenko's commander combos complete and Edgar's Vito combos as near misses", () => {
    const krenko = byName("Krenko, Mob Boss");
    const complete = krenko.breakdown.combos.complete.map((c) => c.pieces.join(" + "));
    expect(complete).toContain("Krenko, Mob Boss + Skirk Prospector + Goblin Warchief");
    expect(krenko.breakdown.combos.complete.every((c) => c.usesCommander)).toBe(true);
    const edgar = byName("Edgar Markov");
    const vito = edgar.breakdown.combos.near.filter((c) => c.pieces.includes("Vito, Thorn of the Dusk Rose"));
    // One missing piece each, cheapest first: Blood Tribute (€2.20), Bloodthirsty Conqueror, Exquisite Blood.
    expect(vito.map((c) => [c.missing.map((m) => m.name), c.missingEur])).toEqual([
      [["Blood Tribute"], 2.2],
      [["Bloodthirsty Conqueror"], 29.24],
      [["Exquisite Blood"], 30.55],
    ]);
  });

  it("CR 903.3: Krenko's combo is ready with Krenko owned, and names Krenko to buy without him", () => {
    const name = "Krenko, Mob Boss + Skirk Prospector + Goblin Warchief";
    const find = (r: RankedCommander) =>
      r.breakdown.combos.complete.find((c) => c.pieces.join(" + ") === name);
    const owned = find(byName("Krenko, Mob Boss"));
    expect(owned).toMatchObject({ ready: true, commanderToBuy: [], extras: [] });
    expect(owned?.have).toEqual(["Krenko, Mob Boss", "Skirk Prospector", "Goblin Warchief"]);
    const krenko = card("Krenko, Mob Boss");
    const without = rankCommanders(
      collection.filter((c) => c.oid !== krenko.oid),
      sample.cards,
      sample.edhrec,
      sample.combos,
      sample.roles,
    ).find((r) => r.name === "Krenko, Mob Boss");
    const combo = without && find(without);
    expect(combo?.ready).toBe(false);
    expect(combo?.missing).toEqual([]);
    expect(combo?.commanderToBuy.map((m) => m.name)).toEqual(["Krenko, Mob Boss"]);
    expect(without?.breakdown.combos.readyCount).toBe(0);
  });

  it("prices the missing high-inclusion cards (Edgar: Bloodline Keeper is missing)", () => {
    const edgar = byName("Edgar Markov");
    const missing = edgar.breakdown.cost.cards.map((c) => c.name);
    expect(missing).toContain("Bloodline Keeper // Lord of Lineage");
    expect(missing).not.toContain("Captivating Vampire");
    expect(edgar.breakdown.cost.buyEur).toBeGreaterThan(0);
  });

  it("is deterministic across runs", () => {
    const again = rankCommanders(collection, sample.cards, sample.edhrec, sample.combos, sample.roles);
    expect(again).toEqual(ranked);
  });
});
