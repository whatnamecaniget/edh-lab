/**
 * Speed of canPayCost and autoPay on a full Commander board: the engine calls them for every card in hand at
 * every priority. Budgets are loose (shared CI machines) but catch an accidental blow-up of the search.
 */
import { describe, expect, it } from "vitest";
import {
  autoPay,
  type Cost,
  canPayCost,
  EMPTY_MANA_POOL,
  manaCost,
  type PayOptions,
} from "../../../src/rules/mana/index.ts";
import { board } from "./helpers.ts";

const SOURCES = board(
  "Command Tower",
  "Forest",
  "Forest",
  "Island",
  "Swamp",
  "Watery Grave",
  "Overgrown Tomb",
  "Bayou",
  "Exotic Orchard",
  "Twilight Mire",
  "Sol Ring",
  "Arcane Signet",
  "Talisman of Dominance",
  "Dimir Signet",
  "Gilded Lotus",
  "Treasure",
  "Treasure",
  "Llanowar Elves",
);
const OPTS: PayOptions = { commanderIdentity: "UBG", opponentLandTypes: 31, life: 40 };
const HAND: Cost[] = [
  "{2}{G}{G}",
  "{1}{U}{U}",
  "{B}{B}{B}",
  "{X}{G}",
  "{3}{U}{B}{G}",
  "{G/U}{G/U}{B/P}",
  "{10}",
  "{W}",
].map((s) => manaCost(s, { x: 3 }));

function timePerCall(fn: () => void, calls: number): number {
  for (let i = 0; i < 20; i++) fn(); // warm up
  const t0 = performance.now();
  for (let i = 0; i < calls; i++) fn();
  return (performance.now() - t0) / calls;
}

describe("payment speed", () => {
  it("canPayCost answers a whole hand on an 18-source board well under a frame", () => {
    const perHand = timePerCall(() => {
      for (const c of HAND) canPayCost(c, EMPTY_MANA_POOL, SOURCES, OPTS);
    }, 200);
    console.log(`canPayCost: ${(perHand * 1000).toFixed(0)} µs per 8-card hand`);
    expect(perHand).toBeLessThan(8);
  });

  it("stays fast on a board of many filter lands and Signets (many ability combinations)", () => {
    const heavy = board(
      "Dimir Signet",
      "Izzet Signet",
      "Dimir Signet",
      "Izzet Signet",
      "Darkwater Catacombs",
      "Mystic Gate",
      "Twilight Mire",
      "Sunken Ruins",
      "Graven Cairns",
      "Fire-Lit Thicket",
      "Gilded Lotus",
      "Crystal Vein",
      "Island",
      "Swamp",
      "Forest",
      "Plains",
    );
    for (const symbols of ["{4}{U}{U}{B}{R}{G}", "{20}", "{U}{U}{U}{U}{U}{U}{U}{U}{U}{U}{U}{U}"]) {
      const cost = manaCost(symbols);
      const can = timePerCall(() => canPayCost(cost, EMPTY_MANA_POOL, heavy, OPTS), 3);
      const plan = timePerCall(() => autoPay(cost, heavy, OPTS), 2);
      console.log(`heavy board ${symbols}: canPayCost ${can.toFixed(2)} ms, autoPay ${plan.toFixed(2)} ms`);
      expect(can).toBeLessThan(150);
      expect(plan).toBeLessThan(400);
    }
  });

  it("unpayable costs with many Phyrexian or two-brid choices stay bounded", () => {
    const signets = board(
      ...Array.from({ length: 12 }, (_, i) => (i % 2 ? "Dimir Signet" : "Izzet Signet")),
      "Wastes",
    );
    for (const symbols of [
      "{2/W}{2/U}{2/B}{2/R}{2/G}",
      "{1}{B/P}{B/P}{U/P}{R}",
      `${"{B/P}".repeat(10)}{G}`,
    ]) {
      const cost = manaCost(symbols);
      const can = timePerCall(() => canPayCost(cost, EMPTY_MANA_POOL, signets, {}), 2);
      const plan = timePerCall(() => autoPay(cost, signets, {}), 2);
      console.log(`12 Signets ${symbols}: canPayCost ${can.toFixed(2)} ms, autoPay ${plan.toFixed(2)} ms`);
      expect(can).toBeLessThan(250);
      expect(plan).toBeLessThan(500);
    }
  });

  it("autoPay plans a payment on the same board in a few milliseconds", () => {
    const per = timePerCall(() => {
      for (const c of HAND) autoPay(c, SOURCES, OPTS);
    }, 30);
    console.log(`autoPay: ${(per * 1000).toFixed(0)} µs per 8-card hand`);
    expect(per).toBeLessThan(80);
  });
});
