import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { type CompactResult, compact } from "../src/scryfall/compact.ts";

// Each card has one real printing at 300.00 and one other printing; one file serves as both bulk inputs.
const path = fileURLToPath(new URL("./fixtures/price_printings.sample.jsonl", import.meta.url));

let result: CompactResult;
const eurOf = (name: string) => {
  const c = result.cards.find((x) => x.name === name);
  if (!c) throw new Error(`missing ${name}`);
  return c.eur;
};

beforeAll(async () => {
  result = await compact({
    oraclePath: path,
    defaultPath: path,
    scryfallUpdatedAt: { oracle: "O", default: "D" },
  });
});

describe("card price", () => {
  it.each([
    "gold-border",
    "gold-border-only-signal",
    "collectors-edition",
    "intl-collectors-edition",
    "30th-anniversary",
    "memorabilia",
    "oversized",
    "oversized-only-signal",
    "art-series",
    "digital",
    "not-paper",
    "summer-magic",
  ])("is never set by a %s printing", (kind) => {
    expect(eurOf(kind)).toBe(300);
  });

  it("is null when only unplayable printings have a price", () => {
    expect(eurOf("only-unplayable")).toBeNull();
  });

  it("ignores foil and etched prices", () => {
    expect(eurOf("foil-only-cheap")).toBe(300);
  });

  it("counts a playable non-English printing", () => {
    expect(eurOf("foreign-black-border")).toBe(200);
  });

  it("keeps excluded printings and their own price in prints (owned copies are still matched)", () => {
    expect(result.prints.filter((p) => p.oid === "oid-30th-anniversary").map((p) => p.eur)).toEqual([
      300, 0.02,
    ]);
  });
});
