/**
 * T-152: in power mode the deck stays as fast as the goldfish measured it. A mana source the goldfish plays
 * leaves only for one at least as quick (an untapped rock not for a dork, a mox or Mana Echoes); fast mana is
 * no power card, Game Changer or not; cards that make no lasting mana never "fill a ramp gap"; and when money
 * stays unspent the stop says what is not bought on purpose.
 */
import { afterEach, describe, expect, it } from "vitest";
import { buildDeck } from "../../src/build/index.ts";
import { FAST_MANA, isPowerCard, POWER_TEXT, powerGroup } from "../../src/build/power.ts";
import type { CompactCard } from "../../src/card.ts";
import type { EdhrecExpensiveInput, EdhrecInput, OwnedCard, RolesInput } from "../../src/rank/types.ts";
import { suggestUpgrades } from "../../src/upgrade/index.ts";
import { basics, commander, mk } from "../build/fixtures.ts";

/** T-173: these decks keep the 37 lands they were written for (the builder now sets the count from the spells). */
const LEGACY_TARGETS = { lands: 37 };

// Synchronous upgrader runs: pause between tests so the worker answers vitest (see budget.test.ts).
afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));

const withCost = (c: CompactCard, mc: string): CompactCard => ({ ...c, mc });
const names = (r: { buys: { card: CompactCard }[] }) => r.buys.map((b) => b.card.name);

/** A mono-black deck: 10 owned untapped rocks (5 %) and 52 owned spells (15 %); `page` lists better cards. */
function rockWorld(page: [CompactCard, number][], roles: (c: CompactCard[]) => RolesInput) {
  const cmd = commander("Pace Boss", "B");
  const rocks = Array.from({ length: 10 }, (_, i) =>
    withCost(mk({ name: `Rock ${i}`, ci: "", type: "Artifact", eur: 1, text: "{T}: Add {C}." }), "{2}"),
  );
  const spells = Array.from({ length: 52 }, (_, i) =>
    mk({ name: `Own Spell ${String(i).padStart(2, "0")}`, ci: "B", type: "Instant", eur: 1 }),
  );
  const world = [cmd, ...rocks, ...spells, ...page.map(([c]) => c), ...basics()];
  const edhrec = {
    commanders: {
      [cmd.oid]: {
        cards: [
          ...rocks.map((c) => [c.oid, 5, 0]),
          ...spells.map((c) => [c.oid, 15, 0]),
          ...page.map(([c, inc]) => [c.oid, inc, 0]),
        ],
      },
    },
  } as unknown as EdhrecInput;
  const r = roles(rocks);
  const own: OwnedCard[] = [...rocks, ...spells].map((c) => ({ oid: c.oid, qty: 1 }));
  const deck = buildDeck(cmd, own, world, edhrec, r, LEGACY_TARGETS, { seed: 1 });
  return {
    rocks,
    deck,
    run: (budgetEur = 5000) =>
      suggestUpgrades(deck, own, world, edhrec, r, new Map(), { budgetEur, power: true, lands: true }),
  };
}

const dork = withCost(
  mk({ name: "Test Dork", ci: "B", type: "Creature — Elf Druid", eur: 1, text: "{T}: Add {B}." }),
  "{B}",
);
const mox = withCost(
  mk({
    name: "Chrome Mox",
    ci: "",
    type: "Artifact",
    eur: 90,
    text: "Imprint — When this artifact enters, you may exile a nonartifact, nonland card from your hand.\n{T}: Add one mana of any of the exiled card's colors.",
  }),
  "{0}",
);
const echoes = withCost(
  mk({
    name: "Mana Echoes",
    ci: "",
    type: "Enchantment",
    eur: 30,
    text: "Whenever a creature enters, you may add an amount of {C} equal to the number of creatures you control that share a creature type with it.",
  }),
  "{2}{R}{R}",
);
const rock2 = withCost(
  mk({ name: "Better Rock", ci: "", type: "Artifact", eur: 3, text: "{T}: Add {C}{C}." }),
  "{2}",
);

describe("T-152: mana sources leave only for ones at least as quick", () => {
  it("CR 302.6: an untapped rock is not traded for a dork, nor for a mox or Mana Echoes the goldfish cannot play", () => {
    const w = rockWorld(
      [
        [dork, 60],
        [mox, 60],
        [{ ...echoes, ci: "" }, 60],
        [rock2, 60],
      ],
      (rocks) => ({ ramp: [...rocks, dork, mox, echoes, rock2].map((c) => c.oid) }),
    );
    const r = w.run();
    const rockOids = new Set(w.rocks.map((c) => c.oid));
    const intoRocks = r.buys.filter((b) => rockOids.has(b.replaces?.oid ?? "")).map((b) => b.card.name);
    // Only another untapped rock takes a rock's slot; the others replace spells, if anything.
    expect(intoRocks).toEqual(["Better Rock"]);
    for (const n of ["Test Dork", "Chrome Mox", "Mana Echoes"]) {
      const b = r.buys.find((x) => x.card.name === n);
      if (b) expect(rockOids.has(b.replaces?.oid ?? ""), n).toBe(false);
    }
  });

  it("the stop names a card held back because it would replace a steadier mana source", () => {
    // At 20 % the dork is clearly better than a 5 % rock but not than a 15 % spell: only a rock could make room.
    const w = rockWorld([[dork, 20]], (rocks) => ({ ramp: [...rocks, dork].map((c) => c.oid) }));
    const r = w.run();
    expect(names(r)).not.toContain("Test Dork");
    expect(r.stop.message).toMatch(
      /Not bought on purpose: Test Dork would replace a steadier mana source\.$/,
    );
  });
});

describe("T-152: fast mana is not bought for being fast", () => {
  it("fast mana is never a power card, even as a Game Changer the page plays (T-157's Forge games)", () => {
    for (const name of FAST_MANA) {
      const c = { ...mk({ name, type: "Artifact" }), gc: true };
      expect(isPowerCard(c, 60), name).toBe(false);
    }
    expect(isPowerCard(mk({ name: "Sol Ring", type: "Artifact" }), undefined)).toBe(true);
    // "Fast mana" names only the fast mana the list defines; Arcane Signet is a mana rock.
    const label = (name: string) =>
      POWER_TEXT[powerGroup(mk({ name, type: "Artifact" })) as keyof typeof POWER_TEXT];
    expect(label("Sol Ring")).toBe("Fast mana");
    expect(label("Arcane Signet")).toBe("Mana rock");
    expect(powerGroup(mk({ name: "Mana Vault", type: "Artifact" }))).toBeUndefined();
    expect(isPowerCard({ ...mk({ name: "Rhystic Study", type: "Enchantment" }), gc: true }, 10)).toBe(true);
  });
});

describe("T-152: cEDH-only fast mana is not lifted by what expensive decks play", () => {
  it("Lotus Petal, only in expensive decks, is no candidate; Mana Vault, real fast mana, is lifted like any card", () => {
    const cmd = commander("Fast Boss", "B");
    const spells = Array.from({ length: 62 }, (_, i) =>
      mk({ name: `Own Spell ${String(i).padStart(2, "0")}`, ci: "B", type: "Instant", eur: 1 }),
    );
    const petal = withCost(mk({ name: "Lotus Petal", ci: "", type: "Artifact", eur: 5 }), "{0}");
    const vault = withCost(mk({ name: "Mana Vault", ci: "", type: "Artifact", eur: 60 }), "{1}");
    const world = [cmd, ...spells, petal, vault, ...basics()];
    const edhrec = {
      commanders: { [cmd.oid]: { cards: spells.map((c) => [c.oid, 15, 0]) } },
    } as unknown as EdhrecInput;
    const expensive: EdhrecExpensiveInput = {
      commanders: {
        [cmd.oid]: {
          deckCount: 5000,
          cards: [
            [petal.oid, 90, 0.3],
            [vault.oid, 90, 0.3],
          ],
        },
      },
    };
    const own: OwnedCard[] = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, {}, LEGACY_TARGETS, { seed: 1 });
    const r = suggestUpgrades(deck, own, world, edhrec, {}, new Map(), {
      budgetEur: 500,
      power: true,
      expensive,
      // A Permanent Fast Mana Game Changer: bracket 4 or 5 (T-173).
      bracket: 4,
    });
    expect(names(r)).toContain("Mana Vault");
    expect(names(r)).not.toContain("Lotus Petal");
    // Neither is a power card: no "Fast mana." reason.
    for (const b of r.buys) expect(b.reasons.join(" ")).not.toMatch(/Fast mana/);
  });
});

describe("T-152: no ramp gap filled by a card that makes no lasting mana", () => {
  it("CR 605.1a: Mana Drain never shows 'Fills a ramp gap', though Tagger tags it ramp", () => {
    const drain = withCost(
      mk({
        name: "Mana Drain",
        ci: "U",
        type: "Instant",
        // Under PREMIUM_EUR, so the ramp gap does not hold it back.
        eur: 15,
        text: "Counter target spell. At the beginning of your next main phase, add an amount of {C} equal to that spell's mana value.",
      }),
      "{U}{U}",
    );
    const cmd = commander("Gap Boss", "U");
    const spells = Array.from({ length: 62 }, (_, i) =>
      mk({ name: `Own Spell ${String(i).padStart(2, "0")}`, ci: "U", type: "Instant", eur: 1 }),
    );
    const world = [cmd, ...spells, drain, ...basics()];
    const edhrec = {
      commanders: {
        [cmd.oid]: { cards: [...spells.map((c) => [c.oid, 15, 0]), [drain.oid, 70, 0]] },
      },
    } as unknown as EdhrecInput;
    const roles: RolesInput = { ramp: [drain.oid] };
    const own: OwnedCard[] = spells.map((c) => ({ oid: c.oid, qty: 1 }));
    const deck = buildDeck(cmd, own, world, edhrec, roles, LEGACY_TARGETS, { seed: 1 });
    // The deck has no ramp at all: a ramp gap.
    expect(deck.roles.find((r) => r.role === "ramp")?.count).toBe(0);
    const r = suggestUpgrades(deck, own, world, edhrec, roles, new Map(), { budgetEur: 500, power: true });
    expect(names(r)).toContain("Mana Drain");
    for (const b of r.buys) for (const x of b.reasons) expect(x, b.card.name).not.toMatch(/ramp/);
  });
});
