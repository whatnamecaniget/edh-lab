import { describe, expect, it } from "vitest";
import {
  addMana,
  EMPTY_MANA_POOL,
  emptyManaPool,
  formatPool,
  poolCounts,
  poolTotal,
  removeFromPool,
} from "../../../src/rules/mana/index.ts";

describe("mana pool", () => {
  it("CR 106.4: added mana goes into the pool and keeps its type and source", () => {
    const pool = addMana(EMPTY_MANA_POOL, [
      { type: "G", source: "Forest" },
      { type: "C", source: "Sol Ring" },
      { type: "C", source: "Sol Ring" },
    ]);
    expect(poolTotal(pool)).toBe(3);
    expect(poolCounts(pool)).toEqual({ W: 0, U: 0, B: 0, R: 0, G: 1, C: 2 });
    expect(pool.units[0]?.source).toBe("Forest");
  });

  it("CR 106.4a: what is left is announced in WUBRGC order", () => {
    const pool = addMana(EMPTY_MANA_POOL, [{ type: "C" }, { type: "G" }, { type: "W" }, { type: "G" }]);
    expect(formatPool(pool)).toBe("{W}{G}{G}{C}");
  });

  it("CR 118.3a: paying removes the indicated mana from the pool", () => {
    const pool = addMana(EMPTY_MANA_POOL, [{ type: "R" }, { type: "G" }, { type: "B" }]);
    expect(removeFromPool(pool, [0, 2]).units).toEqual([{ type: "G" }]);
  });

  it("CR 500.5: unspent mana empties as each step and phase ends", () => {
    const pool = addMana(EMPTY_MANA_POOL, [{ type: "R" }, { type: "U", snow: true }]);
    const r = emptyManaPool(pool);
    expect(r.pool.units).toEqual([]);
    expect(r.lost).toHaveLength(2);
  });

  it("CR 500.5: mana an effect keeps until end of turn (Birgi) stays until the turn ends; kept mana (Upwelling) stays", () => {
    const pool = addMana(EMPTY_MANA_POOL, [
      { type: "R", keep: "endOfTurn" },
      { type: "G", keep: "always" },
      { type: "B" },
    ]);
    const step = emptyManaPool(pool);
    expect(step.pool.units.map((u) => u.type)).toEqual(["R", "G"]);
    expect(step.lost.map((u) => u.type)).toEqual(["B"]);
    const turn = emptyManaPool(step.pool, { endOfTurn: true });
    expect(turn.pool.units.map((u) => u.type)).toEqual(["G"]);
  });

  it("CR 106.4: pools are plain JSON (sent over the relay, stored in IndexedDB)", () => {
    const pool = addMana(EMPTY_MANA_POOL, [
      { type: "W", restriction: { code: "commander", text: "Spend this mana only to cast your commander." } },
    ]);
    expect(JSON.parse(JSON.stringify(pool))).toEqual(pool);
  });
});
