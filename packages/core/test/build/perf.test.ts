/**
 * Performance: building a deck from a 5,000-card collection (12,000-card pool, 250-card EDHREC page,
 * Tagger roles) must take under 1 s. Synthetic, seeded data.
 */
import { describe, expect, it } from "vitest";
import { buildDeck } from "../../src/build/index.ts";
import { isSubsetIdentity } from "../../src/colour.ts";
import { commander, edhrecPage, own, syntheticWorld } from "./fixtures.ts";

describe("buildDeck performance", () => {
  it("builds from 5,000 owned cards in under 1,000 ms", () => {
    const w = syntheticWorld(12_000, 41);
    const five = commander("Five", "WUBRG", { oid: "five" });
    const listed = w.pool.filter((c) => isSubsetIdentity(c.ci, "WUBRG")).slice(0, 250);
    const edhrec = { commanders: edhrecPage(five.oid, listed) };
    const collection = own(w.pool.filter((_, i) => i % 12 < 5).slice(0, 5000));
    expect(collection).toHaveLength(5000);
    const cards = [...w.cards, five];
    const opts = { budgetEur: 50, variety: 0.2, seed: 3 };
    buildDeck(five, collection, cards, edhrec, w.roles, {}, opts); // warm-up (JIT)
    const start = performance.now();
    const deck = buildDeck(five, collection, cards, edhrec, w.roles, {}, opts);
    const ms = performance.now() - start;
    console.log(`buildDeck: 5,000 owned cards in ${ms.toFixed(0)} ms`);
    expect(deck.validation.ok).toBe(true);
    expect(ms).toBeLessThan(1000);
  });
});
