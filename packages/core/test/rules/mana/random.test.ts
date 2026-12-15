/**
 * Randomised checks of the payment solver on real lands and rocks (seeded, deterministic):
 * - simple boards: canPayCost agrees with the goldfish simulator's exact Hall's-theorem check (sim/mana.ts);
 * - boards with filter lands, Signets, Gilded Lotus, Crystal Vein, Treasure, snow, pool mana and limited life:
 *   canPayCost agrees with a brute force over every activation order and mana choice;
 * - every plan autoPay returns replays correctly (helpers.checkPlan).
 */
import { describe, expect, it } from "vitest";
import {
  autoPay,
  type Cost,
  canPayCost,
  EMPTY_MANA_POOL,
  type ManaPoolState,
  type ManaSourceState,
  type ManaType,
  manaCost,
  type PayOptions,
} from "../../../src/rules/mana/index.ts";
import { parseManaCost } from "../../../src/sim/cost.ts";
import { addManaSource, createManaPool, canPay as simCanPay } from "../../../src/sim/mana.ts";
import { createRng, type Rng } from "../../../src/sim/rng.ts";
import { checkPlan, oracleCanPay, src } from "./helpers.ts";

/** MANA_FUZZ=20 runs twenty times as many cases (local soak); 1 in CI. */
const FUZZ = Math.max(1, Number(process.env.MANA_FUZZ ?? 1));
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[rng.int(xs.length)] as T;

const SIMPLE = [
  "Forest",
  "Island",
  "Swamp",
  "Plains",
  "Mountain",
  "Wastes",
  "Watery Grave",
  "Bayou",
  "Steam Vents",
  "Sol Ring",
  "Talisman of Dominance",
  "Talisman of Progress",
  "Birds of Paradise",
  "Arcane Sanctum",
  "Gruul Turf",
  "Mox Diamond",
  "Thran Dynamo",
];

const COMPLEX = [
  "Forest",
  "Island",
  "Swamp",
  "Plains",
  "Wastes",
  "Snow-Covered Swamp",
  "Sol Ring",
  "Talisman of Dominance",
  "Dimir Signet",
  "Izzet Signet",
  "Mystic Gate",
  "Twilight Mire",
  "Gilded Lotus",
  "Crystal Vein",
  "Treasure",
  "Mana Confluence",
  "Command Tower",
  "Lotus Petal",
  "Fire-Lit Thicket",
  "Ancient Tomb",
];

function randomCost(rng: Rng, opts: { snow: boolean; phyrexian: boolean }): Cost {
  let s = "";
  const generic = rng.int(5);
  if (generic) s += `{${generic}}`;
  for (let i = rng.int(4); i > 0; i--) s += pick(rng, ["{W}", "{U}", "{B}", "{R}", "{G}"]);
  if (rng.int(4) === 0) s += pick(rng, ["{W/U}", "{B/G}", "{U/R}"]);
  if (rng.int(5) === 0) s += "{C}";
  if (rng.int(6) === 0) s += pick(rng, ["{2/W}", "{2/B}"]);
  if (opts.phyrexian && rng.int(4) === 0) s += pick(rng, ["{B/P}", "{U/P}"]);
  if (opts.snow && rng.int(5) === 0) s += "{S}";
  return manaCost(s || "{0}");
}

function check(cost: Cost, sources: ManaSourceState[], opts: PayOptions): boolean {
  const can = canPayCost(cost, opts.pool ?? EMPTY_MANA_POOL, sources, opts);
  const r = autoPay(cost, sources, opts);
  expect(r.ok, "autoPay agrees with canPayCost").toBe(can);
  if (r.ok) expect(checkPlan(cost, sources, opts, r.plan)).toEqual([]);
  else expect(r.reasons.length).toBeGreaterThan(0);
  return can;
}

describe("randomised payment checks", () => {
  it("CR 107.4: on boards of simple sources, canPayCost matches the simulator's exact check", () => {
    const rng = createRng(162);
    let payable = 0;
    for (let n = 0; n < 400 * FUZZ; n++) {
      const names = Array.from({ length: 1 + rng.int(7) }, () => pick(rng, SIMPLE));
      const sources = names.map((name, i) => src(name, { id: `${name}#${i}` }));
      const cost = randomCost(rng, { snow: false, phyrexian: false });
      const sim = createManaPool(16);
      for (const s of sources) {
        // Every ability makes independent mana here; the union per source is exact for one activation.
        const a = s.abilities;
        const units = Math.max(...a.map((x) => (x.produces.kind === "fixed" ? x.produces.units.length : 1)));
        if (units === 1) {
          const mask = a.reduce(
            (m, x) => m | (x.produces.kind === "fixed" ? (x.produces.units[0] ?? 0) : 0),
            0,
          );
          addManaSource(sim, mask, 1);
        } else
          for (const u of a[0]?.produces.kind === "fixed" ? a[0].produces.units : [])
            addManaSource(sim, u, 1);
      }
      const expected = simCanPay(sim, parseManaCost(Object.values(cost.mana).join() && symbols(cost)));
      expect(check(cost, sources, {}), `${names.join(", ")} for ${symbols(cost)}`).toBe(expected);
      if (expected) payable++;
    }
    expect(payable).toBeGreaterThan(50);
  });

  it("CR 601.2g: with filters, Signets, snow, pool mana and life, canPayCost matches a brute force over activation orders", () => {
    const rng = createRng(605);
    let payable = 0;
    for (let n = 0; n < 250 * FUZZ; n++) {
      const names = Array.from({ length: 1 + rng.int(FUZZ > 1 ? 5 : 4) }, () => pick(rng, COMPLEX));
      const sources = names.map((name, i) => src(name, { id: `${name}#${i}`, tapped: rng.int(10) === 0 }));
      const pool: ManaPoolState = {
        units: Array.from({ length: rng.int(3) }, () => ({
          type: pick(rng, ["W", "U", "B", "G", "C"] as ManaType[]),
          snow: rng.int(4) === 0,
        })),
      };
      const opts: PayOptions = {
        pool,
        life: pick(rng, [0, 1, 3, 20]),
        commanderIdentity: pick(rng, ["UB", "WG", "WUBRG"]),
      };
      const cost = randomCost(rng, { snow: true, phyrexian: true });
      const expected = oracleCanPay(cost, sources, opts);
      expect(
        check(cost, sources, opts),
        `${names.join(", ")} + pool ${pool.units.map((u) => u.type).join("")} for ${symbols(cost)}`,
      ).toBe(expected);
      if (expected) payable++;
    }
    expect(payable).toBeGreaterThan(40);
  });
});

/** The cost's symbols back as a string (for the simulator's parser and messages). */
function symbols(cost: Cost): string {
  const m = cost.mana;
  const letters = (mask: number): string =>
    ["W", "U", "B", "R", "G", "C"].filter((_, i) => mask & (1 << i)).join("/");
  let s = m.generic ? `{${m.generic}}` : "";
  s += "{C}".repeat(m.colourless);
  for (const p of m.pips) s += `{${letters(p)}}`;
  for (const p of m.twoBrid) s += `{2/${letters(p)}}`;
  for (const p of m.phyrexian) s += `{${letters(p)}/P}`;
  s += "{S}".repeat(m.snow);
  return s || "{0}";
}
