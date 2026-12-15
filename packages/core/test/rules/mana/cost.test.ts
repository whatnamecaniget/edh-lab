import { describe, expect, it } from "vitest";
import {
  applyCostModifiers,
  cardCosts,
  commanderTax,
  formatRequirement,
  manaCost,
  parseCostClause,
  parseManaRequirement,
  requirementSize,
  resolveX,
  withKicker,
  withX,
} from "../../../src/rules/mana/index.ts";
import { MANA } from "../../../src/sim/types.ts";
import { real } from "./fixtures.ts";

const { W, U, B, R, G, C } = MANA;

describe("parsing mana costs", () => {
  it("CR 107.4b: numerical symbols are generic mana", () => {
    const r = parseManaRequirement("{3}{G}{G}");
    expect(r.generic).toBe(3);
    expect(r.pips).toEqual([G, G]);
  });

  it("CR 107.4c: {C} needs colourless mana and is not generic", () => {
    const r = parseManaRequirement("{2}{C}");
    expect(r).toMatchObject({ generic: 2, colourless: 1, pips: [] });
  });

  it("CR 107.4e: hybrid {W/U} is one symbol either colour pays; {2/W} is two-brid; {C/W} takes colourless", () => {
    const r = parseManaRequirement("{W/U}{2/B}{C/G}");
    expect(r.pips).toEqual([W | U, C | G]);
    expect(r.twoBrid).toEqual([B]);
  });

  it("CR 107.4f: Phyrexian and hybrid Phyrexian symbols", () => {
    expect(parseManaRequirement(real("Dismember").mc)).toMatchObject({ generic: 1, phyrexian: [B, B] });
    expect(parseManaRequirement("{G/U/P}").phyrexian).toEqual([G | U]);
  });

  it("CR 107.4h: {S} is snow, kept apart from generic", () => {
    expect(parseManaRequirement("{1}{S}{S}")).toMatchObject({ generic: 1, snow: 2 });
  });

  it("CR 107.3a: X takes the announced value and is generic when paid (CR 107.4b)", () => {
    const c = withX(manaCost("{X}{X}{R}"), 3);
    expect(c.mana.x).toBe(2);
    expect(resolveX(c)).toMatchObject({ generic: 6, x: 0, pips: [R] });
    expect(requirementSize(c.mana, 3)).toBe(7);
  });

  it("CR 118.6: no mana cost is unpayable; CR 107.4d: {0} is payable", () => {
    expect(manaCost("").unpayable).toBe(true);
    expect(manaCost("{0}").unpayable).toBeUndefined();
  });

  it("writes requirements back as symbols", () => {
    expect(formatRequirement(parseManaRequirement("{X}{2}{C}{2/W}{W/U}{G}{B/P}{S}"))).toBe(
      "{X}{2}{C}{2/W}{W/U}{G}{B/P}{S}",
    );
  });
});

describe("cost changes", () => {
  it("CR 903.8: commander tax is {2} for each previous cast from the command zone", () => {
    const base = manaCost("{2}{G}{G}");
    expect(applyCostModifiers(base, [commanderTax(0)]).mana.generic).toBe(2);
    expect(applyCostModifiers(base, [commanderTax(1)]).mana.generic).toBe(4);
    expect(applyCostModifiers(base, [commanderTax(3)]).mana.generic).toBe(8);
    expect(applyCostModifiers(base, [commanderTax(3)]).mana.pips).toEqual([G, G]);
  });

  it("CR 601.2f: increases apply before reductions, so a reduction can eat the tax", () => {
    // {1}{G} + {2} tax − {2} = {1}{G}; reducing first would floor at {G} and give {2}{G}.
    const c = applyCostModifiers(manaCost("{1}{G}"), [{ kind: "reduce", mana: "{2}" }, commanderTax(1)]);
    expect(c.mana.generic).toBe(1);
  });

  it("CR 601.2f: the mana part can't be reduced below {0}", () => {
    const c = applyCostModifiers(manaCost("{1}"), [{ kind: "reduce", mana: "{3}" }]);
    expect(c.mana.generic).toBe(0);
  });

  it("CR 118.7a: generic reductions leave coloured and {C} mana alone", () => {
    const c = applyCostModifiers(manaCost("{U}{U}{C}"), [{ kind: "reduce", mana: "{2}" }]);
    expect(c.mana).toMatchObject({ generic: 0, colourless: 1, pips: [U, U] });
  });

  it("CR 107.4h: generic reductions don't reduce {S}", () => {
    const c = applyCostModifiers(manaCost("{1}{S}"), [{ kind: "reduce", mana: "{2}" }]);
    expect(c.mana).toMatchObject({ generic: 0, snow: 1 });
  });

  it("CR 118.7b: a coloured reduction the cost has no use for reduces generic", () => {
    const c = applyCostModifiers(manaCost("{3}{G}"), [{ kind: "reduce", mana: "{W}" }]);
    expect(c.mana).toMatchObject({ generic: 2, pips: [G] });
  });

  it("CR 118.7c: a coloured reduction beyond the coloured part reduces generic by the rest", () => {
    const c = applyCostModifiers(manaCost("{2}{W}"), [{ kind: "reduce", mana: "{W}{W}" }]);
    expect(c.mana).toMatchObject({ generic: 1, pips: [] });
  });

  it("CR 118.7d: a {C} reduction beyond the colourless part reduces generic", () => {
    const c = applyCostModifiers(manaCost("{2}{C}"), [{ kind: "reduce", mana: "{C}{C}" }]);
    expect(c.mana).toMatchObject({ generic: 1, colourless: 0 });
  });

  it("CR 118.7e: a hybrid reduction takes the half the cost has", () => {
    const c = applyCostModifiers(manaCost("{3}{U}"), [{ kind: "reduce", mana: "{W/U}" }]);
    expect(c.mana).toMatchObject({ generic: 3, pips: [] });
    const d = applyCostModifiers(manaCost("{3}{G}"), [{ kind: "reduce", mana: "{2/W}" }]);
    expect(d.mana).toMatchObject({ generic: 1, pips: [G] });
  });

  it("CR 118.7f: a Phyrexian reduction is one mana of its colour", () => {
    const c = applyCostModifiers(manaCost("{1}{R}"), [{ kind: "reduce", mana: "{R/P}" }]);
    expect(c.mana).toMatchObject({ generic: 1, pips: [] });
  });

  it("CR 118.7g: a snow reduction reduces generic", () => {
    const c = applyCostModifiers(manaCost("{2}{S}"), [{ kind: "reduce", mana: "{S}" }]);
    expect(c.mana).toMatchObject({ generic: 1, snow: 1 });
  });

  it("CR 601.2f: a generic reduction beyond the generic part reduces the announced X", () => {
    const fireball = applyCostModifiers(manaCost("{X}{R}", { x: 5 }), [{ kind: "reduce", mana: "{2}" }]);
    expect(resolveX(fireball)).toMatchObject({ generic: 3, pips: [R] });
    expect(resolveX(withX(fireball, 1))).toMatchObject({ generic: 0 });
    const partly = applyCostModifiers(manaCost("{X}{1}{R}", { x: 4 }), [{ kind: "reduce", mana: "{3}" }]);
    expect(resolveX(partly).generic).toBe(2);
  });

  it("CR 107.4e: a coloured reduction reduces a hybrid symbol of that colour", () => {
    const c = applyCostModifiers(manaCost("{1}{W/U}"), [{ kind: "reduce", mana: "{W}" }]);
    expect(c.mana).toMatchObject({ generic: 1, pips: [] });
  });

  it("CR 107.4f: a coloured reduction reduces a Phyrexian symbol of that colour; hybrid Phyrexian reductions pick a colour the cost has", () => {
    expect(applyCostModifiers(manaCost("{1}{W/P}"), [{ kind: "reduce", mana: "{W}" }]).mana).toMatchObject({
      generic: 1,
      phyrexian: [],
    });
    expect(applyCostModifiers(manaCost("{1}{U}"), [{ kind: "reduce", mana: "{G/U/P}" }]).mana).toMatchObject({
      generic: 1,
      pips: [],
    });
  });

  it("CR 118.6a: an increased unpayable cost stays unpayable", () => {
    expect(applyCostModifiers(manaCost(""), [commanderTax(1)]).unpayable).toBe(true);
  });
});

describe("cost clauses and card costs", () => {
  it("CR 118.8: parses the actions of a cost", () => {
    expect(parseCostClause("{T}")).toEqual({ kind: "tap" });
    expect(parseCostClause("{Q}")).toEqual({ kind: "untap" });
    expect(parseCostClause("Pay 1 life")).toEqual({ kind: "payLife", amount: 1 });
    expect(parseCostClause("Sacrifice ~")).toEqual({ kind: "sacrifice", what: "self", count: 1 });
    expect(parseCostClause("Sacrifice a creature")).toEqual({
      kind: "sacrifice",
      what: "a creature",
      count: 1,
    });
    expect(parseCostClause("Discard a card")).toEqual({ kind: "discard", what: "card", count: 1 });
    expect(parseCostClause("Discard your hand")).toEqual({ kind: "discard", what: "hand", count: 0 });
    expect(parseCostClause("Remove a mining counter from ~")).toEqual({
      kind: "removeCounters",
      counter: "mining",
      count: 1,
    });
    expect(parseCostClause("Tap an untapped creature you control").kind).toBe("manual");
  });

  it("CR 118.8: 'As an additional cost to cast this spell' becomes additional costs", () => {
    expect(cardCosts(real("Bone Splinters")).cost.additional).toEqual([
      { kind: "sacrifice", what: "a creature", count: 1 },
    ]);
  });

  it("CR 118.9: alternative costs are listed for the player (Force of Will)", () => {
    const fow = cardCosts(real("Force of Will"));
    expect(fow.alternatives).toHaveLength(1);
    expect(fow.cost.mana).toMatchObject({ generic: 3, pips: [U, U] });
  });

  it("CR 702.66a: delve is a way to pay (Murktide Regent)", () => {
    expect(cardCosts(real("Murktide Regent")).cost.payWith).toEqual(["delve"]);
  });

  it("CR 702.33a: kicker adds its cost once; multikicker any number of times", () => {
    const kicked = real("Into the Roil");
    const costs = cardCosts(kicked);
    expect(costs.kicker?.multi).toBe(false);
    expect(withKicker(costs, 2).mana).toMatchObject({ generic: 2, pips: [U, U] });
    const multi = { ...kicked, text: "Multikicker {1}{G}\nStuff." };
    expect(withKicker(cardCosts(multi), 3).mana).toMatchObject({ generic: 4, pips: [U, G, G, G] });
  });

  it("CR 202.3: card costs read the front face of a split cost", () => {
    expect(manaCost("{3}{B} // {B}").mana).toMatchObject({ generic: 3, pips: [B] });
  });
});
