/**
 * Spellbook variants carry more than their named cards: `requires` (a template such as "Persist Creature",
 * with a quantity) and a `quantity` per used card. A combo that needs them is not ready just because the
 * named cards are owned (T-147). The fixture holds three real variants from the live API (2026-12-15),
 * trimmed to the fields we read.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseVariant, type SpellbookPage, type SpellbookVariant } from "../src/spellbook/combos.ts";

const FIX = join(import.meta.dirname, "fixtures");
const page = async (): Promise<SpellbookPage> =>
  JSON.parse(await readFile(join(FIX, "spellbook_requires.json"), "utf8")) as SpellbookPage;
const byId = async (id: string): Promise<SpellbookVariant> => {
  const v = (await page()).results.find((r) => r.id === id);
  if (!v) throw new Error(`no fixture variant ${id}`);
  return v;
};

describe("Spellbook: extra requirements and quantities", () => {
  it("keeps a template requirement with its quantity and zones (real variant: Inexorable Tide + Evolution Witness)", async () => {
    const c = parseVariant(await byId("5283-5660--57"));
    expect(c?.cards.map((x) => x.name)).toEqual(["Inexorable Tide", "Evolution Witness"]);
    expect(c?.requires).toEqual([{ name: "Creature with MV=0 and toughness=0", qty: 2, zone: "HG" }]);
  });

  it("keeps a single requirement without a qty field (real variant with a Persist Creature)", async () => {
    const c = parseVariant(await byId("628-2034--5"));
    expect(c?.requires).toEqual([expect.objectContaining({ name: "Persist Creature" })]);
    expect(c?.requires?.[0]?.qty).toBeUndefined();
  });

  it("omits requires when the variant has none", async () => {
    const v = await byId("628-2034--5");
    const c = parseVariant({ ...v, requires: [] });
    expect(c).not.toBeNull();
    expect(c && "requires" in c).toBe(false);
  });

  it("CR 903.5b: keeps a used card's quantity above one (a singleton deck needs a card that allows copies)", async () => {
    const v = await byId("5283-5660--57");
    const [first, second] = v.uses ?? [];
    const c = parseVariant({ ...v, uses: [{ ...first, quantity: 2 }, ...(second ? [second] : [])] });
    expect(c?.cards[0]).toMatchObject({ name: "Inexorable Tide", qty: 2 });
    expect(c?.cards[1]?.qty).toBeUndefined();
  });

  it("flags a requirement that must be the commander and keeps its card state", async () => {
    const v = await byId("628-2034--5");
    const c = parseVariant({
      ...v,
      requires: [
        {
          quantity: 1,
          template: { name: "Legendary creature with partner" },
          zoneLocations: ["C"],
          mustBeCommander: true,
          battlefieldCardState: "",
        },
        {
          quantity: 1,
          template: { name: "Sac outlet" },
          zoneLocations: ["B"],
          battlefieldCardState: " untapped ",
        },
      ],
    });
    expect(c?.requires).toEqual([
      { name: "Legendary creature with partner", zone: "C", commander: true },
      { name: "Sac outlet", zone: "B", state: "untapped" },
    ]);
  });

  it("drops a variant whose requirement has no name (malformed, like a used card without one)", async () => {
    const v = await byId("628-2034--5");
    expect(parseVariant({ ...v, requires: [{ quantity: 1, template: {} }] })).toBeNull();
  });

  it("clips a long requirement name and ignores a quantity that is not a whole number above one", async () => {
    const v = await byId("628-2034--5");
    const c = parseVariant({
      ...v,
      requires: [{ quantity: 1.5, template: { name: `Creature ${"x".repeat(300)}` } }],
    });
    const r = c?.requires?.[0];
    expect(r?.name.length).toBeLessThanOrEqual(120);
    expect(r?.qty).toBeUndefined();
  });
});
