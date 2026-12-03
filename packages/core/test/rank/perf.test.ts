/**
 * Performance: 5,000 owned cards x 500 commanders (250-card EDHREC lists, 10,000 combos, Tagger roles),
 * the size of the real cache, must rank in under 500 ms. Synthetic, seeded data.
 */
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../src/card.ts";
import { rankCommanders } from "../../src/rank/index.ts";
import type {
  ComboInput,
  EdhrecCardEntry,
  EdhrecInput,
  OwnedCard,
  RolesInput,
} from "../../src/rank/types.ts";
import { mk } from "./fixtures/world.ts";

/** Deterministic PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const IDENTITIES = ["", "W", "U", "B", "R", "G", "WU", "UB", "BR", "RG", "GW", "WB", "UR", "BG", "RW", "GU"];
const BIG = ["WUB", "WBR", "UBG", "WUBRG", "WURG"];

function world() {
  const rand = rng(41);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;
  const pool: CompactCard[] = Array.from({ length: 12_000 }, (_, i) =>
    mk({
      oid: `card-${i}`,
      name: `Card ${i}`,
      ci: pick(IDENTITIES),
      type: i % 8 === 0 ? "Land" : "Creature — Test",
      eur: i % 17 === 0 ? null : Math.round(rand() * 2000) / 100,
    }),
  );
  const commanders: CompactCard[] = Array.from({ length: 500 }, (_, i) =>
    mk({
      oid: `cmd-${i}`,
      name: `Commander ${i}`,
      ci: i % 3 === 0 ? pick(BIG) : pick(IDENTITIES),
      type: "Legendary Creature — Test",
      pow: "3",
    }),
  );
  const edhrec: EdhrecInput = {
    commanders: Object.fromEntries(
      commanders.map((c, i) => {
        const list: EdhrecCardEntry[] = Array.from({ length: 250 }, (_, k) => [
          `card-${Math.floor(rand() * pool.length)}`,
          Math.round((95 - k * 0.35) * 10) / 10,
          Math.round((rand() * 1.4 - 0.4) * 1000) / 1000,
        ]);
        return [c.oid, { n: i + 1, deckCount: 1000 + i, themes: ["tokens"], cards: list }];
      }),
    ),
  };
  const combos: ComboInput[] = Array.from({ length: 10_000 }, (_, i) => {
    const pieces = Array.from(
      { length: 2 + (i % 3) },
      () => pool[Math.floor(rand() * pool.length)] as CompactCard,
    );
    return {
      id: `combo-${i}`,
      cards: pieces.map((p) => ({ name: p.name, oracleId: p.oid })),
      produces: ["Infinite mana"],
      identity: pieces.map((p) => p.ci).join(""),
      popularity: 10_000 - i,
    };
  });
  const roles: RolesInput = {
    ramp: pool.filter((_, i) => i % 11 === 0).map((c) => c.oid),
    draw: pool.filter((_, i) => i % 13 === 0).map((c) => c.oid),
    removal: pool.filter((_, i) => i % 7 === 0).map((c) => c.oid),
    boardwipe: pool.filter((_, i) => i % 97 === 0).map((c) => c.oid),
  };
  const collection: OwnedCard[] = Array.from({ length: 5_000 }, (_, i) => ({
    oid: `card-${(i * 7) % pool.length}`,
    qty: 1,
  }));
  return { cards: [...pool, ...commanders], edhrec, combos, roles, collection };
}

/** The 500 ms target; shared CI runners are slower and noisier, so CI allows 1,000 ms. */
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
const LIMIT_MS = env?.CI ? 1000 : 500;

describe("rankCommanders performance", () => {
  it(`ranks 500 commanders for 5,000 owned cards in under ${LIMIT_MS} ms`, () => {
    const w = world();
    // Warm-up run (JIT), then the measured one.
    rankCommanders(w.collection, w.cards, w.edhrec, w.combos, w.roles);
    const start = performance.now();
    const ranked = rankCommanders(w.collection, w.cards, w.edhrec, w.combos, w.roles);
    const ms = performance.now() - start;
    console.log(`rankCommanders: ${ranked.length} commanders in ${ms.toFixed(0)} ms`);
    expect(ranked).toHaveLength(500);
    expect(ranked.some((r) => r.breakdown.combos.completeCount + r.breakdown.combos.nearCount > 0)).toBe(
      true,
    );
    expect(ms).toBeLessThan(LIMIT_MS);
  });
});
