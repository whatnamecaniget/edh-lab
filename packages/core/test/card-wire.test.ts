import { describe, expect, it } from "vitest";
import {
  type CompactCard,
  decodeCards,
  decodeLegality,
  encodeLegality,
  LEGALITY_FORMATS,
  type Legality,
} from "../src/index.ts";
import { leg } from "./fixtures/cards.ts";

describe("compact legality", () => {
  it("keeps the format order: it is the meaning of each position in cards.v2.json.gz", () => {
    expect([...LEGALITY_FORMATS]).toEqual([
      "commander",
      "brawl",
      "standardbrawl",
      "oathbreaker",
      "duel",
      "paupercommander",
      "predh",
      "vintage",
      "legacy",
      "modern",
      "pioneer",
      "standard",
      "pauper",
    ]);
  });

  it("round-trips all four values in every position", () => {
    const values: Legality[] = ["legal", "not_legal", "banned", "restricted"];
    for (let shift = 0; shift < values.length; shift++) {
      const full = Object.fromEntries(
        LEGALITY_FORMATS.map((f, i) => [f, values[(i + shift) % values.length] as Legality]),
      );
      const code = encodeLegality(full);
      expect(code).toHaveLength(LEGALITY_FORMATS.length);
      expect(decodeLegality(code)).toEqual(full);
    }
  });

  it("refuses to encode a record that is missing a format or has an unknown one", () => {
    expect(() => encodeLegality({ commander: "legal" })).toThrow(/legality/);
    expect(() => encodeLegality({ ...leg(["commander"]), alchemy: "legal" })).toThrow(/legality/);
  });

  it("refuses a code of the wrong length or with an unknown letter", () => {
    expect(() => decodeLegality("l")).toThrow(/legality/);
    expect(() => decodeLegality("x".repeat(LEGALITY_FORMATS.length))).toThrow(/legality/);
  });

  it("decodes compact records, shares equal legality, and leaves old records alone", () => {
    const code = encodeLegality(leg(["commander"]));
    const old = { oid: "old", leg: leg(["legacy"]) };
    const [a, b, c] = decodeCards([{ oid: "a", leg: code }, { oid: "b", leg: code }, old]) as CompactCard[];
    expect(a?.leg).toEqual(leg(["commander"]));
    expect(b?.leg).toBe(a?.leg);
    expect(c?.leg).toEqual(leg(["legacy"]));
  });
});
