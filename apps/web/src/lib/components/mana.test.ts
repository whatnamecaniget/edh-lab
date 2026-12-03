import { describe, expect, it } from "vitest";
import { parseManaCost } from "./mana";

describe("parseManaCost", () => {
  it("CR 107.4: splits a cost into mana symbols", () => {
    expect(parseManaCost("{2}{W}{W}").map((s) => s.cls)).toEqual(["2", "w", "w"]);
  });
  it("CR 107.4e: hybrid symbols map to mana-font hybrid classes", () => {
    expect(parseManaCost("{W/U}{2/B}").map((s) => s.cls)).toEqual(["wu", "2b"]);
  });
  it("CR 107.4f: Phyrexian symbols map to the p classes", () => {
    expect(parseManaCost("{G/P}")[0]).toEqual({ cls: "gp", name: "G/P" });
  });
  it("CR 107.4: two-slash hybrid Phyrexian symbols keep every part", () => {
    expect(parseManaCost("{G/U/P}")[0]?.cls).toBe("guP".toLowerCase());
  });
  it("CR 107.3: X and colourless symbols are kept", () => {
    expect(parseManaCost("{X}{C}").map((s) => s.cls)).toEqual(["x", "c"]);
  });
  it("returns nothing for empty or malformed costs", () => {
    expect(parseManaCost("")).toEqual([]);
    expect(parseManaCost("junk")).toEqual([]);
  });
});
