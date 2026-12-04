import { describe, expect, it } from "vitest";
import { parseManaCost } from "../../src/sim/cost.ts";
import { MANA } from "../../src/sim/types.ts";

describe("parseManaCost", () => {
  it("CR 202.3e: {X} counts as 0 for mana value", () => {
    const c = parseManaCost("{X}{R}");
    expect(c.mv).toBe(1);
    expect(c.x).toBe(1);
    expect(c.generic).toBe(0);
    expect(c.pips).toEqual([MANA.R]);
  });

  it("CR 107.3: every {X} is counted ({X}{X}{G} has x 2)", () => {
    const c = parseManaCost("{X}{X}{G}");
    expect(c.x).toBe(2);
    expect(c.mv).toBe(1);
  });

  it("CR 107.4b: numerical symbols are generic mana", () => {
    const c = parseManaCost("{10}{U}");
    expect(c.generic).toBe(10);
    expect(c.mv).toBe(11);
    expect(c.pips).toEqual([MANA.U]);
  });

  it("CR 107.4a: each coloured symbol is one pip of its colour", () => {
    const c = parseManaCost("{2}{W}{U}{B}{R}{G}{G}");
    expect(c.pips).toEqual([MANA.W, MANA.U, MANA.B, MANA.R, MANA.G, MANA.G]);
    expect(c.generic).toBe(2);
    expect(c.mv).toBe(8);
  });

  it("CR 107.4e: {W/U} is one pip payable by W or U", () => {
    const c = parseManaCost("{W/U}");
    expect(c.pips).toEqual([MANA.W | MANA.U]);
    expect(c.twoBrid).toEqual([]);
    expect(c.phyrexian).toEqual([]);
    expect(c.mv).toBe(1);
  });

  it("CR 107.4e: {C/W} is one pip payable by colourless or W", () => {
    const c = parseManaCost("{C/W}");
    expect(c.pips).toEqual([MANA.C | MANA.W]);
    expect(c.colourless).toBe(0);
    expect(c.mv).toBe(1);
  });

  it("CR 107.4e: {2/W} is a two-brid pip", () => {
    const c = parseManaCost("{2/W}");
    expect(c.twoBrid).toEqual([MANA.W]);
    expect(c.pips).toEqual([]);
    expect(c.generic).toBe(0);
  });

  it("CR 202.3f: hybrid {2/W} counts 2 toward mana value", () => {
    expect(parseManaCost("{2/W}").mv).toBe(2);
    expect(parseManaCost("{2/W}{2/W}{2/W}").mv).toBe(6);
  });

  it("CR 107.4f: {G/P} is a Phyrexian pip", () => {
    const c = parseManaCost("{1}{G/P}");
    expect(c.phyrexian).toEqual([MANA.G]);
    expect(c.pips).toEqual([]);
    expect(c.mv).toBe(2);
  });

  it("CR 107.4f: a hybrid Phyrexian {G/U/P} is a Phyrexian pip of both colours", () => {
    const c = parseManaCost("{G/U/P}");
    expect(c.phyrexian).toEqual([MANA.G | MANA.U]);
    expect(c.mv).toBe(1);
  });

  it("CR 107.4c: {C} needs colourless mana", () => {
    const c = parseManaCost("{C}{C}");
    expect(c.colourless).toBe(2);
    expect(c.generic).toBe(0);
    expect(c.pips).toEqual([]);
    expect(c.mv).toBe(2);
  });

  it("CR 202.3a: an empty cost has mana value 0 and no pips", () => {
    const c = parseManaCost("");
    expect(c).toEqual({ mv: 0, generic: 0, x: 0, colourless: 0, pips: [], twoBrid: [], phyrexian: [] });
  });

  it("CR 107.4d: {0} is a cost of zero mana", () => {
    const c = parseManaCost("{0}");
    expect(c.mv).toBe(0);
    expect(c.generic).toBe(0);
  });

  it("CR 107.4h: {S} is counted as generic mana (documented simplification: snow sources not tracked)", () => {
    const c = parseManaCost("{S}{S}{G}");
    expect(c.generic).toBe(2);
    expect(c.mv).toBe(3);
  });

  it("parses only the front face of a split or adventure cost", () => {
    const c = parseManaCost("{3}{B} // {B}");
    expect(c.mv).toBe(4);
    expect(c.generic).toBe(3);
    expect(c.pips).toEqual([MANA.B]);
  });

  it("ignores symbols it does not know (half mana, Un-set symbols)", () => {
    const c = parseManaCost("{HW}{1}");
    expect(c.mv).toBe(1);
    expect(c.pips).toEqual([]);
  });
});
