/**
 * T-152: a bigger budget is not slower. The ramp minimum is filled with cards that make mana (Tagger tags
 * recursion and flip cards ramp), a bigger budget never plays fewer mana sources than a 100 EUR build (an eased
 * price penalty let dear spells push cheap rocks out), and the card-pool caches notice a pool changed in place.
 */
import { describe, expect, it } from "vitest";
import {
  type BuiltDeck,
  buildDeck,
  EASE_FROM_EUR,
  RAMP_FLOOR_EXTRA,
  RAMP_FLOOR_SLACK,
} from "../../src/build/index.ts";
import { lastingSource } from "../../src/build/mana.ts";
import type { CompactCard } from "../../src/card.ts";
import type { EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { planUpgrades } from "../../src/upgrade/index.ts";
import { basics, commander, mk } from "./fixtures.ts";

const withCost = (c: CompactCard, mc: string): CompactCard => ({ ...c, mc });
const rock = (name: string, eur: number): CompactCard =>
  withCost(mk({ name, ci: "B", type: "Artifact", eur, mv: 2, text: "{T}: Add {B}." }), "{2}");
const spell = (name: string, eur: number, mv = 3): CompactCard =>
  withCost(mk({ name, ci: "B", type: "Sorcery", eur, mv, text: "Draw a card." }), "{2}{B}");
/** Tagger tags it ramp, but it makes no mana (like Legion's Landing's front face or Sun Titan). */
const flip = withCost(
  mk({
    name: "Flip Landing",
    ci: "B",
    type: "Enchantment",
    eur: 1,
    mv: 1,
    text: "When this enchantment enters, create a 1/1 black Vampire creature token with lifelink.",
  }),
  "{B}",
);

/** Nonland picks with the ramp role that make mana. */
const sources = (d: BuiltDeck): number =>
  d.picks.filter((p) => !p.land && p.roles.includes("ramp") && lastingSource(p.card, p.roles)).length;

describe("T-152: the ramp minimum takes mana sources", () => {
  it("a card Tagger tags ramp that makes no mana does not fill the ramp minimum", () => {
    const cmd = commander("Flip Boss", "B");
    const rocks = Array.from({ length: 14 }, (_, i) => rock(`Rock ${String(i).padStart(2, "0")}`, 1));
    const spells = Array.from({ length: 60 }, (_, i) => spell(`Spell ${String(i).padStart(2, "0")}`, 1));
    const pool = [cmd, flip, ...rocks, ...spells, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: {
          cards: [
            [flip.oid, 60, 0.3],
            ...rocks.map((c) => [c.oid, 20, 0]),
            ...spells.map((c) => [c.oid, 40, 0]),
          ],
        },
      },
    } as unknown as EdhrecInput;
    const roles: RolesInput = { ramp: [flip, ...rocks].map((c) => c.oid) };
    const own: OwnedCard[] = [flip, ...rocks, ...spells].map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, pool, edhrec, roles, {}, { seed: 1 });
    // Flip Landing is in (its page share is high) and keeps Tagger's tag, but rocks fill the minimum.
    const pick = deck.picks.find((p) => p.card.oid === flip.oid);
    expect(pick?.roles).toEqual(["ramp"]);
    expect(pick?.why).not.toBe("role");
    const forMin = deck.picks.filter((p) => p.why === "role" && p.roles.includes("ramp"));
    expect(forMin.length).toBe(10);
    for (const p of forMin) expect(p.card.name, p.card.name).toMatch(/^Rock/);
    expect(forMin.at(-1)?.reason).toMatch(/^Ramp, 10 of 10\./);
  });
});

describe("T-152: a bigger budget keeps the mana of a small one", () => {
  /**
   * Cheap rocks (11 %), cheap spells (13 %) and dear spells (50 %, synergy 0.2): at 100 EUR the price penalty
   * makes the rocks the best buys after the ramp minimum; fully eased, it lets the spells push them out.
   */
  function dearWorld() {
    const cmd = commander("Dear Boss", "B");
    const rocks = Array.from({ length: 14 }, (_, i) => rock(`Rock ${String(i).padStart(2, "0")}`, 0.5));
    const cheap = Array.from({ length: 60 }, (_, i) =>
      spell(`Cheap ${String(i).padStart(2, "0")}`, 1, 1 + (i % 6)),
    );
    const dear = Array.from({ length: 60 }, (_, i) =>
      spell(`Dear ${String(i).padStart(2, "0")}`, 30, 1 + (i % 6)),
    );
    const pool = [cmd, ...rocks, ...cheap, ...dear, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: {
          cards: [
            ...rocks.map((c) => [c.oid, 11, 0]),
            ...cheap.map((c) => [c.oid, 13, 0]),
            ...dear.map((c) => [c.oid, 50, 0.2]),
          ],
        },
      },
    } as unknown as EdhrecInput;
    // Removal and draw on some cheap spells, to pin that the floor leaves their minimums met.
    const roles: RolesInput = {
      ramp: rocks.map((c) => c.oid),
      removal: cheap.slice(0, 12).map((c) => c.oid),
      draw: cheap.slice(12, 26).map((c) => c.oid),
    };
    const build = (budgetEur: number, targets = {}) =>
      buildDeck(cmd, [], pool, edhrec, roles, targets, { seed: 1, budgetEur, upgrades: false });
    return { build };
  }

  it("from 100 EUR up the foundation keeps the 100 EUR build's mana sources, less RAMP_FLOOR_SLACK, up to the base minimum + RAMP_FLOOR_EXTRA", () => {
    const w = dearWorld();
    const small = sources(w.build(EASE_FROM_EUR));
    expect(small).toBe(14);
    const floor = Math.min(10 + RAMP_FLOOR_EXTRA, small - RAMP_FLOOR_SLACK);
    expect(floor).toBe(12);
    for (const b of [200, 500, 1000, 2000, 5000]) {
      const d = w.build(b);
      expect(sources(d), `${b} EUR`).toBeGreaterThanOrEqual(floor);
      expect(d.targets.roles.ramp.min, `${b} EUR`).toBe(floor);
    }
  });

  it("at 500 EUR the role counts stay in their targets: ramp at most its maximum, removal and draw at their minimums", () => {
    const d = dearWorld().build(500);
    const role = (r: string) => d.roles.find((x) => x.role === r);
    expect(role("ramp")?.count).toBeLessThanOrEqual(role("ramp")?.max ?? 0);
    expect(d.targets.roles.ramp.min).toBeLessThanOrEqual(10 + RAMP_FLOOR_EXTRA);
    for (const r of ["removal", "draw"]) {
      expect(role(r)?.count, r).toBeGreaterThanOrEqual(role(r)?.min ?? Number.POSITIVE_INFINITY);
      expect(role(r)?.status, r).not.toBe("short");
    }
  });

  it("a ramp minimum you set is kept: no floor is added (and without the floor the rocks would go)", () => {
    const w = dearWorld();
    const d = w.build(2000, { roles: { ramp: { min: 10 } } });
    expect(d.targets.roles.ramp.min).toBe(10);
    expect(sources(d)).toBe(10);
  });
});

describe("T-152: card-pool caches", () => {
  it("a card pool changed in place is read again by the builder and the upgrader", () => {
    const cmd = commander("Pool Boss", "B");
    const spells = Array.from({ length: 62 }, (_, i) => spell(`Own ${String(i).padStart(2, "0")}`, 1));
    const pool: CompactCard[] = [cmd, ...spells, ...basics()];
    const late = spell("Late Card", 1);
    const edhrec = {
      commanders: { [cmd.oid]: { cards: [...spells.map((c) => [c.oid, 15, 0]), [late.oid, 90, 0]] } },
    } as unknown as EdhrecInput;
    const own: OwnedCard[] = [...spells, late].map((c) => ({ oid: c.oid, qty: 1 }));
    const has = (d: BuiltDeck) => d.picks.some((p) => p.card.name === "Late Card");
    expect(has(buildDeck(cmd, own, pool, edhrec, {}, {}, { seed: 1 }))).toBe(false);
    const base: OwnedCard[] = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const upgrades = () =>
      planUpgrades(
        buildDeck(cmd, base, pool, edhrec, {}, {}, { seed: 1 }),
        base,
        pool,
        edhrec,
        {},
        new Map(),
        {
          power: true,
        },
      )
        .forBudget(10)
        .buys.map((b) => b.card.name);
    expect(upgrades()).not.toContain("Late Card");
    // Same array, one card more: the next build and plan see it.
    pool.push(late);
    expect(has(buildDeck(cmd, own, pool, edhrec, {}, {}, { seed: 1 }))).toBe(true);
    expect(upgrades()).toContain("Late Card");
    // Replaced in place (same length): seen too.
    pool[pool.indexOf(late)] = { ...late, eur: 500 };
    expect(upgrades()).not.toContain("Late Card");
  });
});
