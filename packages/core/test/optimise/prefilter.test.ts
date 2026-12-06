import { describe, expect, it } from "vitest";
import type { BuiltDeck } from "../../src/build/types.ts";
import type { CompactCard } from "../../src/card.ts";
import type { DeckEntry } from "../../src/deck.ts";
import { createPrefilter, type PrefilterCandidate, prefilterVariants } from "../../src/optimise/prefilter.ts";
import { simCard } from "../sim/fixtures.ts";

const swamp = simCard({ oid: "swamp", name: "Swamp", type: "Basic Land — Swamp", ci: "B" });
const commander = simCard({
  oid: "cmdr",
  name: "The Commander",
  type: "Legendary Creature — Human",
  ci: "B",
  mc: "{5}{B}",
  pow: "4",
});
const rock = (i: number): CompactCard =>
  simCard({
    oid: `rock-${i}`,
    name: `Rock ${i}`,
    type: "Artifact",
    ci: "",
    mc: "{2}",
    text: "{T}: Add {C}.",
  });
const bear = (i: number): CompactCard =>
  simCard({ oid: `bear-${i}`, name: `Bear ${i}`, type: "Creature — Bear", ci: "B", mc: "{2}{B}", pow: "2" });

/** A {5}{B} commander, 36 Swamps, 10 two-mana rocks and 53 vanilla three-drops: ramp gets the commander out sooner. */
function baseline(): { commanders: CompactCard[]; cards: DeckEntry[] } {
  const cards: DeckEntry[] = [{ card: swamp, qty: 36 }];
  for (let i = 0; i < 10; i++) cards.push({ card: rock(i), qty: 1 });
  for (let i = 0; i < 53; i++) cards.push({ card: bear(i), qty: 1 });
  return { commanders: [commander], cards };
}

/** The baseline with `out` (by oid) replaced by `add`, one for one. */
function variant(id: string, out: string[], add: CompactCard[]): PrefilterCandidate {
  const b = baseline();
  const gone = new Set(out);
  const cards = b.cards.filter((e) => !gone.has(e.card.oid)).concat(add.map((card) => ({ card, qty: 1 })));
  return { id, commanders: b.commanders, cards };
}

const lessRamp = variant(
  "less-ramp",
  [0, 1, 2, 3, 4].map((i) => `rock-${i}`),
  [60, 61, 62, 63, 64].map(bear),
);
const moreRamp = variant(
  "more-ramp",
  [0, 1, 2, 3, 4].map((i) => `bear-${i}`),
  [10, 11, 12, 13, 14].map(rock),
);
const same: PrefilterCandidate = { id: "same", ...baseline() };
const red = simCard({
  oid: "red",
  name: "Red Bear",
  type: "Creature — Bear",
  ci: "R",
  mc: "{2}{R}",
  pow: "2",
});
const offColour = variant("off-colour", ["bear-0"], [red]);

const OPTS = { games: 1000, seed: 11, options: { maxTurns: 10 } };

describe("prefilterVariants", () => {
  const scored = prefilterVariants(baseline(), [same, lessRamp, moreRamp], OPTS);
  const by = (id: string) => scored.find((s) => s.id === id);

  it("a variant that swaps ramp for vanilla creatures scores worse than the baseline", () => {
    const s = by("less-ramp");
    expect(s?.delta).toBeGreaterThan(0);
    expect(s?.interval?.lo).toBeGreaterThan(0);
  });

  it("a variant that adds ramp scores better than the baseline", () => {
    const s = by("more-ramp");
    expect(s?.delta).toBeLessThan(0);
    expect(s?.interval?.hi).toBeLessThan(0);
  });

  it("a variant identical to the baseline scores 0 with an interval containing 0", () => {
    const s = by("same");
    expect(s?.delta).toBe(0);
    expect(s?.interval?.lo).toBeLessThanOrEqual(0);
    expect(s?.interval?.hi).toBeGreaterThanOrEqual(0);
  });

  it("ranks best first: lower score is better", () => {
    expect(scored.map((s) => [s.id, s.rank])).toEqual([
      ["more-ramp", 1],
      ["same", 2],
      ["less-ramp", 3],
    ]);
    expect(scored.every((s) => s.games === 1000 && s.dropped === null)).toBe(true);
  });

  it("is deterministic: the same seed gives the same ranking and numbers", () => {
    const again = prefilterVariants(baseline(), [same, lessRamp, moreRamp], OPTS);
    expect(again.map((s) => [s.id, s.rank, s.delta, s.interval])).toEqual(
      scored.map((s) => [s.id, s.rank, s.delta, s.interval]),
    );
  });

  it("does not depend on how the work is split into steps", () => {
    const pf = createPrefilter(baseline(), [same, lessRamp, moreRamp], OPTS);
    expect(pf.total).toBe(4000);
    let steps = 0;
    while (!pf.step(333)) steps++;
    expect(steps).toBeGreaterThan(5);
    expect(pf.done).toBe(4000);
    expect(pf.result().map((s) => [s.id, s.delta])).toEqual(scored.map((s) => [s.id, s.delta]));
  });

  it("drops a variant that fails validation with a reason, never throws, and keeps it last", () => {
    const out = prefilterVariants(baseline(), [offColour, moreRamp], { ...OPTS, games: 200 });
    expect(out.map((s) => s.id)).toEqual(["more-ramp", "off-colour"]);
    const bad = out[1];
    expect(bad?.rank).toBeNull();
    expect(bad?.delta).toBeNull();
    expect(bad?.dropped).toMatch(/fails deck validation/);
  });

  it("drops a variant the goldfish cannot play with a reason", () => {
    const broken = { id: "broken", commanders: [commander], cards: null } as unknown as PrefilterCandidate;
    const out = prefilterVariants(baseline(), [broken, same], { ...OPTS, games: 50 });
    expect(out.map((s) => [s.id, s.rank])).toEqual([
      ["same", 1],
      ["broken", null],
    ]);
    expect(out[1]?.dropped).toBeTruthy();
  });

  it("a baseline that cannot be played drops every variant instead of throwing", () => {
    const broken = { commanders: [commander], cards: null } as unknown as {
      commanders: CompactCard[];
      cards: DeckEntry[];
    };
    const out = prefilterVariants(broken, [same, moreRamp], { ...OPTS, games: 50 });
    expect(out.map((s) => s.rank)).toEqual([null, null]);
    expect(out.every((s) => /baseline/.test(s.dropped ?? ""))).toBe(true);
    const pf = createPrefilter(broken, [same], { ...OPTS, games: 50 });
    expect(pf.step(10)).toBe(true);
    expect(pf.done).toBe(0);
    expect(pf.total).toBe(0);
  });

  it("takes a BuiltDeck as the baseline (its picks are the list)", () => {
    const b = baseline();
    const built = {
      commanders: b.commanders,
      picks: b.cards.map((e) => ({ card: e.card, qty: e.qty })),
      validation: { ok: true, errors: [], warnings: [] },
    } as unknown as BuiltDeck;
    const out = prefilterVariants(built, [same, moreRamp], { ...OPTS, games: 300 });
    expect(out.find((s) => s.id === "same")?.delta).toBe(0);
  });
});
