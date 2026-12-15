import { describe, expect, it } from "vitest";
import {
  addMana,
  applyCostModifiers,
  autoPay,
  type Cost,
  canPayCost,
  cardCosts,
  commanderTax,
  EMPTY_MANA_POOL,
  type ManaPoolState,
  type ManaSourceState,
  manaCost,
  maxPayableX,
  type PaymentPlan,
  type PaymentResult,
  type PayOptions,
  withX,
} from "../../../src/rules/mana/index.ts";
import { MANA } from "../../../src/sim/types.ts";
import { real } from "./fixtures.ts";
import { board, checkPlan, src } from "./helpers.ts";

const { W, U, B, R, G, C } = MANA;

/** autoPay, checked by replaying the plan; returns the plan or the reasons. */
function pay(cost: Cost, sources: readonly ManaSourceState[], opts: PayOptions = {}): PaymentResult {
  const r = autoPay(cost, sources, opts);
  expect(canPayCost(cost, opts.pool ?? EMPTY_MANA_POOL, sources, opts), "canPayCost agrees").toBe(r.ok);
  if (r.ok) expect(checkPlan(cost, sources, opts, r.plan)).toEqual([]);
  return r;
}

function planOf(r: PaymentResult): PaymentPlan {
  if (!r.ok) throw new Error(`not payable: ${r.reasons.map((x) => x.message).join("; ")}`);
  return r.plan;
}

const tapped = (p: PaymentPlan): string[] => p.activations.map((a) => a.source).sort();

describe("paying with lands (CR 601.2g–h)", () => {
  it("CR 601.2h: a cost is paid in full from the sources tapped", () => {
    const p = planOf(pay(manaCost("{2}{G}"), board("Forest", "Forest", "Island", "Swamp")));
    expect(p.activations).toHaveLength(3);
    expect(p.spent.filter((s) => s.type === "G").length).toBeGreaterThanOrEqual(1);
  });

  it("CR 107.4a: coloured mana needs that colour; the reason names it", () => {
    const r = pay(manaCost("{G}{G}"), board("Forest", "Island", "Island"));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reasons).toHaveLength(1);
      expect(r.reasons[0]).toMatchObject({ code: "colour", need: 2, have: 1, mask: G });
      expect(r.reasons[0]?.message).toBe("Needs 2 green mana, you can make 1.");
    }
  });

  it("CR 118.3: too little mana in total is one reason", () => {
    const r = pay(manaCost("{4}{G}"), board("Forest", "Forest", "Forest"));
    expect(r.ok ? [] : r.reasons.map((x) => x.code)).toEqual(["amount"]);
  });

  it("CR 107.4b: generic is paid with mana the coloured symbols don't need, keeping flexible sources untapped", () => {
    const p = planOf(
      pay(manaCost("{1}{U}"), board("Island", "Forest", "Command Tower"), { commanderIdentity: "UG" }),
    );
    expect(tapped(p)).toEqual(["Forest", "Island"]);
  });

  it("CR 107.4b: never taps the only source of a colour for generic when another source can pay it", () => {
    // {1}{G}{U}: Forest for G, Island for U, the Wastes for generic, not the Command Tower.
    const p = planOf(
      pay(manaCost("{1}{G}{U}"), board("Forest", "Island", "Wastes", "Command Tower"), {
        commanderIdentity: "WUBRG",
      }),
    );
    expect(tapped(p)).toEqual(["Forest", "Island", "Wastes"]);
  });

  it("CR 107.4c: {C} needs colourless mana; coloured mana can't pay it", () => {
    expect(pay(manaCost("{C}"), board("Wastes")).ok).toBe(true);
    const r = pay(manaCost("{C}"), board("Forest", "Command Tower"), { commanderIdentity: "WUBRG" });
    expect(r.ok ? [] : r.reasons.map((x) => x.code)).toEqual(["colourless"]);
  });

  it("CR 107.4e: a hybrid symbol is paid by either colour", () => {
    expect(pay(manaCost("{W/U}{W/U}"), board("Plains", "Island")).ok).toBe(true);
    const r = pay(manaCost("{W/U}{W/U}"), board("Forest", "Forest"));
    expect(r.ok ? [] : r.reasons.map((x) => [x.code, x.mask])).toEqual([["colours", W | U]]);
  });

  it("CR 107.4e: {2/W} is paid with white or two generic (Spectral Procession)", () => {
    const procession = cardCosts(real("Spectral Procession")).cost;
    expect(planOf(pay(procession, board("Plains", "Plains", "Plains"))).twoBrid).toEqual([
      "colour",
      "colour",
      "colour",
    ]);
    const mixed = planOf(pay(procession, board("Plains", "Swamp", "Swamp", "Swamp", "Swamp")));
    expect(mixed.twoBrid.filter((x) => x === "colour")).toHaveLength(1);
    expect(pay(procession, board("Swamp", "Swamp", "Swamp", "Swamp", "Swamp")).ok).toBe(false);
    expect(pay(procession, board("Swamp", "Swamp", "Swamp", "Swamp", "Swamp", "Swamp")).ok).toBe(true);
  });

  it("CR 107.4f: Phyrexian symbols are paid with mana when possible, else 2 life each (Dismember)", () => {
    const dismember = cardCosts(real("Dismember")).cost;
    const withMana = planOf(pay(dismember, board("Swamp", "Swamp", "Swamp"), { life: 20 }));
    expect(withMana).toMatchObject({ phyrexian: ["mana", "mana"], life: 0 });
    const withLife = planOf(pay(dismember, board("Forest"), { life: 20 }));
    expect(withLife).toMatchObject({ phyrexian: ["life", "life"], life: 4 });
    const preferLife = planOf(
      pay(dismember, board("Swamp", "Swamp", "Swamp"), { life: 20, phyrexian: "prefer-life" }),
    );
    expect(preferLife.life).toBe(4);
    expect(preferLife.activations).toHaveLength(1);
  });

  it("CR 119.4: life can be paid only with at least that much life", () => {
    const dismember = cardCosts(real("Dismember")).cost;
    const r = pay(dismember, board("Forest"), { life: 3 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons[0]).toMatchObject({ code: "life", need: 4, have: 3 });
    // With 2 life and one Swamp: one symbol with mana, one with life.
    expect(planOf(pay(dismember, board("Forest", "Swamp"), { life: 2 })).phyrexian.toSorted()).toEqual([
      "life",
      "mana",
    ]);
  });

  it("CR 107.4h: {S} is paid only with mana from a snow source", () => {
    expect(pay(manaCost("{S}"), board("Snow-Covered Swamp")).ok).toBe(true);
    const r = pay(manaCost("{S}"), board("Swamp", "Forest"));
    expect(r.ok ? [] : r.reasons.map((x) => x.code)).toEqual(["snow"]);
    // Snow pays snow; the plain Swamp pays the {B}.
    const p = planOf(pay(manaCost("{B}{S}"), board("Snow-Covered Swamp", "Swamp")));
    expect(p.activations).toHaveLength(2);
  });

  it("CR 107.5: a tapped permanent can't be tapped for mana", () => {
    const sources = [src("Forest", { tapped: true }), src("Island")];
    expect(pay(manaCost("{G}"), sources).ok).toBe(false);
  });

  it("CR 302.6: a summoning-sick creature can't use {T} mana abilities (Llanowar Elves, Dryad Arbor)", () => {
    expect(pay(manaCost("{G}"), [src("Llanowar Elves", { sick: true })]).ok).toBe(false);
    expect(pay(manaCost("{G}"), [src("Dryad Arbor", { sick: true })]).ok).toBe(false);
    expect(pay(manaCost("{G}"), [src("Llanowar Elves")]).ok).toBe(true);
  });
});

describe("rocks, tokens and painful sources", () => {
  it("CR 106.1b: Sol Ring pays a two-mana cost alone; a land pays {1} without wasting Sol Ring", () => {
    expect(tapped(planOf(pay(manaCost("{2}"), board("Sol Ring", "Wastes", "Wastes"))))).toEqual(["Sol Ring"]);
    expect(tapped(planOf(pay(manaCost("{1}"), board("Sol Ring", "Wastes"))))).toEqual(["Wastes"]);
  });

  it("CR 106.4: mana made but not spent stays in the pool (Sol Ring for {1}{G} with one Forest)", () => {
    const p = planOf(pay(manaCost("{1}{G}"), board("Sol Ring", "Forest")));
    expect(p.pool.units.map((u) => u.type)).toEqual(["C"]);
    expect(p.pool.units[0]?.source).toBe("Sol Ring");
  });

  it("CR 602.1a: a Talisman pays generic with its free {C} and colour with 1 damage", () => {
    expect(planOf(pay(manaCost("{1}"), board("Talisman of Dominance")))).toMatchObject({ damage: 0 });
    expect(planOf(pay(manaCost("{B}"), board("Talisman of Dominance")))).toMatchObject({ damage: 1 });
    expect(planOf(pay(manaCost("{1}"), board("Underground River"))).damage).toBe(0);
    expect(planOf(pay(manaCost("{2}"), board("Ancient Tomb"))).damage).toBe(2);
  });

  it("CR 603.2: City of Brass deals 1 damage whenever it becomes tapped, so painless sources go first", () => {
    expect(planOf(pay(manaCost("{R}"), board("City of Brass", "Bayou"))).damage).toBe(1);
    expect(planOf(pay(manaCost("{B}"), board("City of Brass", "Bayou")))).toMatchObject({ damage: 0 });
  });

  it("CR 119.4: Mana Confluence's life is a cost; with 0 life it can't be activated", () => {
    expect(planOf(pay(manaCost("{U}"), board("Mana Confluence"), { life: 5 })).life).toBe(1);
    expect(pay(manaCost("{U}"), board("Mana Confluence"), { life: 0 }).ok).toBe(false);
  });

  it("CR 111.10a: a Treasure is sacrificed only when nothing else pays", () => {
    const keep = planOf(pay(manaCost("{1}{R}"), board("Mountain", "Treasure", "Forest")));
    expect(keep.sacrificed).toEqual([]);
    const use = planOf(pay(manaCost("{1}{R}"), board("Treasure", "Forest")));
    expect(use.sacrificed).toEqual(["Treasure"]);
    expect(pay(manaCost("{1}{R}"), board("Treasure", "Forest"), { allowSacrifice: false }).ok).toBe(false);
  });

  it("CR 111.10c: a Gold token pays even while tapped (it has no {T})", () => {
    expect(planOf(pay(manaCost("{U}"), [src("Gold", { tapped: true })])).sacrificed).toEqual(["Gold"]);
  });

  it("CR 107.5: Crystal Vein taps for {C}; it is sacrificed for {C}{C} only when needed", () => {
    expect(planOf(pay(manaCost("{1}{G}"), board("Crystal Vein", "Forest"))).sacrificed).toEqual([]);
    expect(planOf(pay(manaCost("{2}"), board("Crystal Vein"))).sacrificed).toEqual(["Crystal Vein"]);
  });

  it("CR 106.1a: Gilded Lotus makes three of one colour; the spare mana floats", () => {
    const p = planOf(pay(manaCost("{G}{G}{U}"), board("Gilded Lotus", "Island")));
    expect(p.activations.find((a) => a.source === "Gilded Lotus")?.produced).toEqual(["G", "G", "G"]);
    expect(p.pool.units.map((u) => u.type)).toEqual(["G"]);
    expect(pay(manaCost("{G}{U}{U}"), board("Gilded Lotus")).ok).toBe(false);
  });

  it("CR 602.2b: a Signet's {1} is paid before its mana is added, and the plan records what paid it", () => {
    const p = planOf(pay(manaCost("{U}{B}"), board("Island", "Dimir Signet")));
    expect(p.activations.map((a) => a.source)).toEqual(["Island", "Dimir Signet"]);
    expect(p.activations[1]?.paidWith).toEqual([{ type: "U", from: "Island" }]);
  });

  it("CR 118.3: Signets alone can't start: one Signet can't pay for the other", () => {
    const r = pay(manaCost("{1}"), board("Dimir Signet", "Izzet Signet"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons.map((x) => x.code)).toEqual(["order"]);
  });

  it("CR 601.2g: Signets chain from one land in a working order (Swamp → Izzet Signet → Dimir Signet)", () => {
    // Swamp pays Izzet's {1} ({U}{R}); its {U} pays Dimir's {1} ({U}{B}); left: R, U, B.
    const p = planOf(pay(manaCost("{U}{B}{R}"), board("Dimir Signet", "Izzet Signet", "Swamp")));
    expect(p.activations.map((a) => a.source)).toEqual(["Swamp", "Izzet Signet", "Dimir Signet"]);
  });

  it("CR 107.4e: a filter land takes {W/U} and gives two mana of W or U (Mystic Gate)", () => {
    const p = planOf(pay(manaCost("{U}{U}"), board("Plains", "Mystic Gate")));
    expect(p.activations.map((a) => a.source)).toEqual(["Plains", "Mystic Gate"]);
    expect(p.activations[1]?.produced).toEqual(["U", "U"]);
    expect(pay(manaCost("{W}{U}{U}"), board("Plains", "Island", "Mystic Gate")).ok).toBe(true);
    // Twilight Mire can't start without black or green mana.
    expect(pay(manaCost("{B}{B}"), board("Island", "Twilight Mire")).ok).toBe(false);
  });

  it("CR 601.2g: a Signet can feed a filter land whatever their order on the battlefield", () => {
    const p = planOf(pay(manaCost("{W}{W}{B}"), board("Mystic Gate", "Dimir Signet", "Wastes")));
    expect(p.activations.map((a) => a.source)).toEqual(["Wastes", "Dimir Signet", "Mystic Gate"]);
  });
});

describe("commander rules", () => {
  it("CR 903.4: Command Tower and Arcane Signet make a colour of the commander's identity", () => {
    expect(pay(manaCost("{G}"), board("Command Tower"), { commanderIdentity: "BG" }).ok).toBe(true);
    expect(pay(manaCost("{W}"), board("Command Tower"), { commanderIdentity: "BG" }).ok).toBe(false);
    // Partners: the combined identity.
    expect(
      pay(manaCost("{R}{U}"), board("Arcane Signet", "Command Tower"), { commanderIdentity: "UR" }).ok,
    ).toBe(true);
  });

  it("CR 903.4f: with no commander, Command Tower makes no mana", () => {
    const r = pay(manaCost("{1}"), board("Command Tower"), { commanderIdentity: null });
    expect(r.ok).toBe(false);
  });

  it("CR 106.5: with a colourless commander, Command Tower makes no mana", () => {
    expect(pay(manaCost("{1}"), board("Command Tower"), { commanderIdentity: "" }).ok).toBe(false);
  });

  it("CR 903.8: commander tax makes the second cast cost {2} more", () => {
    const commander = manaCost("{2}{G}{G}");
    const lands = board("Forest", "Forest", "Forest", "Forest", "Forest");
    expect(pay(applyCostModifiers(commander, [commanderTax(0)]), lands).ok).toBe(true);
    const r = pay(applyCostModifiers(commander, [commanderTax(1)]), lands);
    expect(r.ok ? [] : r.reasons.map((x) => x.message)).toEqual(["Needs 6 mana, you can make 5."]);
  });

  it("CR 106.6: Jeweled Lotus mana pays only for the commander", () => {
    const cost = manaCost("{G}{G}{G}");
    expect(pay(cost, board("Jeweled Lotus")).ok).toBe(false);
    const p = planOf(
      pay(cost, board("Jeweled Lotus"), { purpose: { kind: "spell", commander: true, types: ["Creature"] } }),
    );
    expect(p.sacrificed).toEqual(["Jeweled Lotus"]);
  });

  it("CR 106.6: Pillar of the Paruns pays multicoloured spells only; Powerstone pays artifacts and abilities", () => {
    expect(
      pay(manaCost("{G}"), board("Pillar of the Paruns"), { purpose: { kind: "spell", colours: "G" } }).ok,
    ).toBe(false);
    expect(
      pay(manaCost("{G}"), board("Pillar of the Paruns"), { purpose: { kind: "spell", colours: "BG" } }).ok,
    ).toBe(true);
    const stone = [src("Powerstone")];
    expect(pay(manaCost("{1}"), stone, { purpose: { kind: "spell", types: ["Creature"] } }).ok).toBe(false);
    expect(
      pay(manaCost("{1}"), stone, { purpose: { kind: "spell", types: ["Artifact", "Creature"] } }).ok,
    ).toBe(true);
    expect(pay(manaCost("{1}"), stone, { purpose: { kind: "ability" } }).ok).toBe(true);
    // A custom hook decides "other" restrictions.
    expect(pay(manaCost("{1}"), stone, { canSpend: () => true }).ok).toBe(true);
  });
});

describe("restricted mana and ability costs (review findings)", () => {
  const creature = { kind: "spell", types: ["Creature"] } as const;

  it("CR 106.6: creature-only mana (Ancient Ziggurat) can't pay a Signet's {1}", () => {
    expect(pay(manaCost("{U}{B}"), board("Ancient Ziggurat", "Dimir Signet"), { purpose: creature }).ok).toBe(
      false,
    );
    const p = planOf(
      pay(manaCost("{U}{B}{W}"), board("Ancient Ziggurat", "Dimir Signet", "Wastes"), { purpose: creature }),
    );
    expect(p.activations.find((a) => a.source === "Dimir Signet")?.paidWith).toEqual([
      { type: "C", from: "Wastes" },
    ]);
  });

  it("CR 106.6: creature-only mana floating in the pool can't pay a Signet's {1} either", () => {
    const pool = addMana(EMPTY_MANA_POOL, [
      {
        type: "G",
        restriction: { code: "creature", text: "Spend this mana only to cast a creature spell." },
      },
    ]);
    expect(canPayCost(manaCost("{U}{B}"), pool, board("Dimir Signet"), { purpose: creature })).toBe(false);
  });

  it("CR 106.6: Powerstone mana can't cast a creature but can pay a Signet's {1} (an ability)", () => {
    const p = planOf(pay(manaCost("{U}{B}"), board("Powerstone", "Dimir Signet"), { purpose: creature }));
    expect(p.activations.map((a) => a.source)).toEqual(["Powerstone", "Dimir Signet"]);
  });

  it("CR 106.1a: Gilded Lotus can make the colour a filter land's cost needs", () => {
    const sources = board("Gilded Lotus", "Fire-Lit Thicket");
    expect(pay(manaCost("{4}"), sources).ok).toBe(true);
    expect(maxPayableX(manaCost("{X}"), EMPTY_MANA_POOL, sources)).toBe(4);
  });
});

describe("multiplayer and context", () => {
  it("CR 106.7: Exotic Orchard makes what opponents' lands could produce (three opponents)", () => {
    const opponents = [W | U, B, R | G | C];
    const types = opponents.reduce((a, b) => a | b, 0);
    expect(pay(manaCost("{R}"), board("Exotic Orchard"), { opponentLandTypes: types }).ok).toBe(true);
    // Colours only: an opponent's Wastes gives Orchard nothing.
    expect(pay(manaCost("{C}"), board("Exotic Orchard"), { opponentLandTypes: C }).ok).toBe(false);
    expect(pay(manaCost("{1}"), board("Exotic Orchard"), {}).ok).toBe(false);
  });

  it("CR 106.7: Reflecting Pool makes any type your lands could produce, colourless included", () => {
    expect(pay(manaCost("{C}"), board("Reflecting Pool"), { ownLandTypes: C | G }).ok).toBe(true);
  });

  it("CR 106.4: mana already in the pool is spent first, and the rest stays", () => {
    const pool: ManaPoolState = addMana(EMPTY_MANA_POOL, [{ type: "G" }, { type: "R" }]);
    const p = planOf(pay(manaCost("{1}{G}"), board("Forest"), { pool }));
    expect(p.activations).toEqual([]);
    expect(p.spent.map((s) => s.from)).toEqual(["pool", "pool"]);
    expect(p.pool.units).toEqual([]);
    expect(canPayCost(manaCost("{G}{G}"), pool, board("Forest"))).toBe(true);
  });

  it("CR 107.4h: snow mana in the pool pays {S}", () => {
    const pool = addMana(EMPTY_MANA_POOL, [{ type: "B", snow: true }]);
    expect(canPayCost(manaCost("{S}"), pool, [])).toBe(true);
    expect(canPayCost(manaCost("{S}"), addMana(EMPTY_MANA_POOL, [{ type: "B" }]), [])).toBe(false);
  });

  it("CR 107.3a: the largest X the board can pay", () => {
    const lands = board("Mountain", "Mountain", "Forest", "Forest", "Sol Ring");
    expect(maxPayableX(manaCost("{X}{R}"), EMPTY_MANA_POOL, lands)).toBe(5);
    expect(maxPayableX(manaCost("{X}{X}{R}"), EMPTY_MANA_POOL, lands)).toBe(2);
    expect(maxPayableX(manaCost("{U}"), EMPTY_MANA_POOL, lands)).toBe(-1);
    expect(maxPayableX(manaCost("{R}"), EMPTY_MANA_POOL, lands)).toBe(0);
    expect(pay(withX(cardCosts(real("Stonecoil Serpent")).cost, 6), lands).ok).toBe(true);
  });

  it("CR 107.5: the permanent whose {T} is in the cost can't also tap for mana", () => {
    const sources = board("Mind Stone", "Wastes");
    expect(
      pay(manaCost("{1}", { additional: [{ kind: "tap" }] }), sources, { exclude: ["Mind Stone"] }).ok,
    ).toBe(true);
    expect(pay(manaCost("{2}"), sources, { exclude: ["Mind Stone"] }).ok).toBe(false);
  });

  it("CR 118.8: additional costs other than mana and life are left for the player (Bone Splinters' sacrifice)", () => {
    const p = planOf(pay(cardCosts(real("Bone Splinters")).cost, board("Swamp")));
    expect(p.choices).toEqual([{ kind: "sacrifice", what: "a creature", count: 1 }]);
  });

  it("CR 118.3: a discard cost needs cards in hand", () => {
    const cost = manaCost("{R}", { additional: [{ kind: "discard", what: "card", count: 1 }] });
    const r = pay(cost, board("Mountain"), { handSize: 0 });
    expect(r.ok ? [] : r.reasons.map((x) => x.code)).toEqual(["hand"]);
  });

  it("CR 118.6: a card with no mana cost can't be cast for its mana cost", () => {
    const r = autoPay(manaCost(""), board("Forest"));
    expect(r.ok ? [] : r.reasons.map((x) => x.code)).toEqual(["unpayable"]);
  });

  it("CR 702.51a: convoke taps creatures for generic or their colour, never for {C}", () => {
    const chord = withX(cardCosts(real("Chord of Calling")).cost, 2);
    expect(chord.payWith).toEqual(["convoke"]);
    const convoke = [
      { id: "elf", colours: "G" },
      { id: "knight", colours: "W" },
      { id: "golem", colours: "" },
    ];
    const p = planOf(pay(chord, board("Forest", "Forest"), { convoke }));
    expect(p.convoked.map((c) => c.id).sort()).toEqual(["elf", "golem", "knight"]);
    expect(p.convoked.find((c) => c.id === "elf")?.type).toBe("G");
    expect(pay(manaCost("{C}"), [], { convoke }).ok).toBe(false);
  });

  it("CR 702.126a: improvise taps artifacts for generic only", () => {
    const p = planOf(pay(manaCost("{2}{U}"), board("Island"), { improvise: [{ id: "a" }, { id: "b" }] }));
    expect(p.improvised.toSorted()).toEqual(["a", "b"]);
    expect(pay(manaCost("{U}{U}"), board("Island"), { improvise: [{ id: "a" }] }).ok).toBe(false);
  });

  it("CR 702.66a: delve exiles graveyard cards for generic (Treasure Cruise)", () => {
    const cruise = cardCosts(real("Treasure Cruise")).cost;
    expect(cruise.payWith).toEqual(["delve"]);
    expect(planOf(pay(cruise, board("Island", "Island"), { delve: 6 })).delved).toBe(6);
    expect(pay(cruise, board("Island", "Island"), { delve: 5 }).ok).toBe(false);
  });

  it("CR 602.1b: an 'Activate only if' ability is used only when the engine says it holds (Tainted Field)", () => {
    const field = board("Tainted Field");
    expect(pay(manaCost("{W}"), field).ok).toBe(false);
    expect(pay(manaCost("{W}"), field, { conditionHolds: () => true }).ok).toBe(true);
  });

  it("CR 602.1a: Gemstone Mine needs a mining counter to remove", () => {
    expect(pay(manaCost("{U}"), [src("Gemstone Mine", { counters: { mining: 1 } })]).ok).toBe(true);
    expect(pay(manaCost("{U}"), [src("Gemstone Mine", { counters: { mining: 0 } })]).ok).toBe(false);
    const p = planOf(pay(manaCost("{U}"), [src("Gemstone Mine", { counters: { mining: 3 } })]));
    expect(p.activations[0]?.removeCounters).toEqual({ counter: "mining", count: 1 });
  });

  it("CR 106.1a: a Thriving land makes its own colour, or the chosen one once known", () => {
    expect(pay(manaCost("{G}"), [src("Thriving Grove")]).ok).toBe(true);
    expect(pay(manaCost("{U}"), [src("Thriving Grove")]).ok).toBe(false);
    expect(pay(manaCost("{U}"), [src("Thriving Grove", { chosenColour: "U" })]).ok).toBe(true);
  });

  it("CR 106.1a: Coldsteel Heart makes the colour chosen as it entered", () => {
    expect(pay(manaCost("{R}"), [src("Coldsteel Heart", { chosenColour: "R" })]).ok).toBe(true);
    expect(pay(manaCost("{G}"), [src("Coldsteel Heart", { chosenColour: "R" })]).ok).toBe(false);
  });

  it("keeps the colours asked for when it can (holding up blue)", () => {
    const p = planOf(pay(manaCost("{1}"), board("Island", "Forest"), { keepTypes: U }));
    expect(tapped(p)).toEqual(["Forest"]);
  });
});
