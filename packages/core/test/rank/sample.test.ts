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

describe("rankCommanders on the real-data sample", () => {
  it("ranks all 15 sample commanders", () => {
    expect(ranked).toHaveLength(15);
  });

  it("puts the three built archetypes (Edgar, Krenko, Lathril) on top", () => {
    console.log(`Top 10 for the vampires/goblins/elves collection:\n${table(ranked.slice(0, 10))}`);
    expect(
      ranked
        .slice(0, 3)
        .map((r) => r.name)
        .sort(),
    ).toEqual(["Edgar Markov", "Krenko, Mob Boss", "Lathril, Blade of the Elves"]);
  });

  it("ranks commanders the collection has nothing for in the bottom half", () => {
    for (const name of [
      "Y'shtola, Night's Blessed",
      "Urza, Lord High Artificer",
      "Yuriko, the Tiger's Shadow",
    ]) {
      expect(byName(name).rank).toBeGreaterThan(7);
    }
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
    // Cheapest first: Bloodthirsty Conqueror (€29.24) before Exquisite Blood (€30.55).
    expect(vito.map((c) => [c.missing.map((m) => m.name), c.missingEur])).toEqual([
      [["Bloodthirsty Conqueror"], 29.24],
      [["Exquisite Blood"], 30.55],
    ]);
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
