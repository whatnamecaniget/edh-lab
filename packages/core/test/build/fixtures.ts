/**
 * Worlds for the deck builder tests: basic lands, a seeded synthetic card pool with Tagger roles and an
 * EDHREC page, and helpers to make collections. Reuses the ranker's card builder and real-data sample.
 */
import type { CompactCard } from "../../src/card.ts";
import type { EdhrecCardEntry, EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { mk } from "../rank/fixtures/world.ts";

export { commander, loadSample, mk } from "../rank/fixtures/world.ts";

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BASIC_NAMES: Readonly<Record<string, string>> = {
  W: "Plains",
  U: "Island",
  B: "Swamp",
  R: "Mountain",
  G: "Forest",
};

/** The five basic lands, their snow versions, and Wastes (CR 205.4c). */
export function basics(): CompactCard[] {
  const out: CompactCard[] = [];
  for (const [c, name] of Object.entries(BASIC_NAMES)) {
    out.push(mk({ oid: `basic-${c}`, name, ci: c, mv: 0, type: `Basic Land — ${name}`, eur: 0.05 }));
    out.push(
      mk({
        oid: `snow-${c}`,
        name: `Snow-Covered ${name}`,
        ci: c,
        mv: 0,
        type: `Basic Snow Land — ${name}`,
        eur: 0.2,
      }),
    );
  }
  out.push(mk({ oid: "basic-C", name: "Wastes", ci: "", mv: 0, type: "Basic Land", eur: 0.1 }));
  return out;
}

export const ROLE_TAG_LIST = [
  "ramp",
  "draw",
  "removal",
  "boardwipe",
  "tutor",
  "protects-creature",
  "win-condition",
] as const;

export interface SyntheticWorld {
  cards: CompactCard[];
  roles: RolesInput;
  /** Nonbasic cards of the pool (no commanders, no basics). */
  pool: CompactCard[];
}

const IDENTITIES = ["", "W", "U", "B", "R", "G", "WU", "UB", "BR", "RG", "GW", "WB", "UR", "BG", "RW", "GU"];
const TYPES = ["Creature — Test", "Instant", "Sorcery", "Artifact", "Enchantment", "Creature — Elf"];

/**
 * A seeded pool of `size` cards: ~1 in 7 are lands, mana values 0..8, prices 0..20 EUR (some unknown),
 * a few banned or not legal, and each Tagger role on a slice of the pool.
 */
export function syntheticWorld(size: number, seed = 7): SyntheticWorld {
  const rand = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;
  const pool: CompactCard[] = Array.from({ length: size }, (_, i) => {
    const land = i % 7 === 0;
    const ci = land && i % 2 === 0 ? pick(IDENTITIES.slice(6)) : pick(IDENTITIES);
    const legality = i % 97 === 0 ? "banned" : i % 89 === 0 ? "not_legal" : "legal";
    return mk({
      oid: `card-${i}`,
      name: `Card ${i}`,
      ci,
      mv: land ? 0 : Math.min(8, Math.floor(rand() * rand() * 9)),
      type: land ? "Land" : pick(TYPES),
      eur: i % 13 === 0 ? null : Math.round(rand() * rand() * 2000) / 100,
      legality,
    });
  });
  const roles: Record<string, string[]> = {};
  const every = [9, 10, 11, 37, 41, 23, 29];
  ROLE_TAG_LIST.forEach((tag, k) => {
    roles[tag] = pool
      .filter((c, i) => !c.type.includes("Land") && i % (every[k] ?? 10) === k)
      .map((c) => c.oid);
  });
  return { cards: [...pool, ...basics()], roles, pool };
}

/** An EDHREC page listing `n` of the given cards with falling inclusion and seeded synergy. */
export function edhrecPage(
  commanderOid: string,
  listed: readonly CompactCard[],
  seed = 3,
): EdhrecInput["commanders"] {
  const rand = rng(seed);
  const cards: EdhrecCardEntry[] = listed.map((c, k) => [
    c.oid,
    Math.max(0.5, Math.round((90 - k * 0.35) * 10) / 10),
    Math.round((rand() * 1.4 - 0.4) * 1000) / 1000,
  ]);
  return { [commanderOid]: { n: 1, deckCount: 1000, themes: ["test"], cards } };
}

export const own = (cs: readonly CompactCard[]): OwnedCard[] => cs.map((c) => ({ oid: c.oid, qty: 1 }));
