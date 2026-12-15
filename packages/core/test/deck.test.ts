import { describe, expect, it } from "vitest";
import type { CompactCard } from "../src/card.ts";
import { type DeckEntry, type ValidationIssue, validateCommanderDeck } from "../src/deck.ts";
import * as F from "./fixtures/cards.ts";
import { real } from "./fixtures/real.ts";

/** Pads `cards` with the given basics (round robin) until commanders + cards = `size`. */
function deck(
  commanders: CompactCard[],
  cards: DeckEntry[],
  basics: CompactCard[],
  size = 100,
): { commanders: CompactCard[]; cards: DeckEntry[] } {
  const used = commanders.length + cards.reduce((n, e) => n + e.qty, 0);
  const missing = size - used;
  const pad = new Map<CompactCard, number>();
  for (let i = 0; i < missing; i++) {
    const b = basics[i % basics.length];
    if (b) pad.set(b, (pad.get(b) ?? 0) + 1);
  }
  return {
    commanders,
    cards: [...cards, ...[...pad].map(([card, qty]) => ({ card, qty }))],
  };
}

const one = (...cs: CompactCard[]): DeckEntry[] => cs.map((card) => ({ card, qty: 1 }));
const codes = (issues: ValidationIssue[]): string[] => issues.map((i) => i.code);
const rules = (issues: ValidationIssue[]): string[] => issues.map((i) => i.rule);

const ATRAXA_SPELLS = one(
  F.solRing,
  F.arcaneSignet,
  F.commandTower,
  F.birdsOfParadise,
  F.kitchenFinks,
  F.gitaxianProbe,
  F.delver,
  F.brazenBorrower,
  F.rhysticStudy,
  F.cyclonicRift,
  F.smotheringTithe,
  F.syndicOfTithes,
  F.breedingPool,
  F.bayou,
  F.counterspell,
  F.swordsToPlowshares,
  F.cultivate,
  F.spectralProcession,
  F.dryadArbor,
  F.wastes,
);
const WUBG_BASICS = [F.plains, F.island, F.swamp, F.forest];

describe("validateCommanderDeck: end-to-end", () => {
  it("CR 903.5: a legal 100-card Atraxa deck built from fixtures validates", () => {
    const input = deck([F.atraxa], [...ATRAXA_SPELLS, { card: F.relentlessRats, qty: 10 }], WUBG_BASICS);
    const r = validateCommanderDeck(input);
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.stats.total).toBe(100);
    expect(r.stats.colourIdentity).toBe("WUBG");
  });

  it("CR 702.124b: a legal partner deck has exactly 100 cards including both commanders", () => {
    const input = deck(
      [F.thrasios, F.tymna],
      one(F.solRing, F.rhysticStudy, F.swordsToPlowshares),
      WUBG_BASICS,
    );
    const r = validateCommanderDeck(input);
    expect(r.ok).toBe(true);
    expect(r.stats.total).toBe(100);
  });

  it("CR 702.124k: a legal Wilson + Raised by Giants deck validates", () => {
    const r = validateCommanderDeck(
      deck([F.wilson, F.raisedByGiants], one(F.cultivate, F.birdsOfParadise), [F.forest]),
    );
    expect(r.ok).toBe(true);
  });

  it("CR 702.124m: a legal Doctor + companion deck validates with WUR identity", () => {
    const r = validateCommanderDeck(
      deck([F.roseTyler, F.tenthDoctor], one(F.fireIce, F.lightningBolt, F.swordsToPlowshares), [
        F.plains,
        F.island,
        F.mountain,
      ]),
    );
    expect(r.ok).toBe(true);
    expect(r.stats.colourIdentity).toBe("WUR");
  });
});

describe("validateCommanderDeck: deck size", () => {
  it("CR 903.5a: a 99-card deck is an error", () => {
    const r = validateCommanderDeck(deck([F.atraxa], one(F.solRing), WUBG_BASICS, 99));
    expect(r.ok).toBe(false);
    expect(codes(r.errors)).toContain("DECK_SIZE");
    expect(rules(r.errors)).toContain("903.5a");
  });

  it("CR 903.5a: a 101-card deck is an error", () => {
    const r = validateCommanderDeck(deck([F.atraxa], one(F.solRing), WUBG_BASICS, 101));
    expect(codes(r.errors)).toContain("DECK_SIZE");
  });

  it("CR 903.5a: the commander counts towards the 100 (99 + commander is legal)", () => {
    const input = deck([F.atraxa], [], WUBG_BASICS);
    expect(input.cards.reduce((n, e) => n + e.qty, 0)).toBe(99);
    expect(validateCommanderDeck(input).ok).toBe(true);
  });

  it("CR 702.139a: the companion sits outside the 100 cards", () => {
    const input = { ...deck([F.atraxa], [], WUBG_BASICS), companion: F.keruga };
    const r = validateCommanderDeck(input);
    expect(codes(r.errors)).not.toContain("DECK_SIZE");
    expect(r.stats.total).toBe(100);
  });

  it("CR 903.5a: a non-positive or fractional quantity is an error", () => {
    const input = deck([F.atraxa], [{ card: F.solRing, qty: 0 }], WUBG_BASICS);
    expect(codes(validateCommanderDeck(input).errors)).toContain("INVALID_QUANTITY");
    const frac = deck([F.atraxa], [{ card: F.solRing, qty: 1.5 }], WUBG_BASICS);
    expect(codes(validateCommanderDeck(frac).errors)).toContain("INVALID_QUANTITY");
  });
});

describe("validateCommanderDeck: singleton", () => {
  it("CR 903.5b: two copies of a non-basic card is an error", () => {
    const r = validateCommanderDeck(deck([F.atraxa], [{ card: F.solRing, qty: 2 }], WUBG_BASICS));
    expect(r.ok).toBe(false);
    const issue = r.errors.find((i) => i.code === "SINGLETON");
    expect(issue?.rule).toBe("903.5b");
    expect(issue?.cards).toEqual(["Sol Ring"]);
  });

  it("CR 903.5b: duplicates split over two entries are still counted together", () => {
    const r = validateCommanderDeck(deck([F.atraxa], one(F.solRing, F.solRing), WUBG_BASICS));
    expect(codes(r.errors)).toContain("SINGLETON");
  });

  it("CR 903.5b: the commander also appearing in the 99 is a singleton error", () => {
    const r = validateCommanderDeck(deck([F.atraxa], one(F.atraxa), WUBG_BASICS));
    expect(codes(r.errors)).toContain("SINGLETON");
  });

  it("CR 903.5b: any number of basic lands is allowed", () => {
    const r = validateCommanderDeck(deck([F.wilson], [], [F.forest]));
    expect(r.ok).toBe(true);
  });

  it("CR 903.5b: snow-covered basics are basic lands", () => {
    const r = validateCommanderDeck(deck([F.wilson], [{ card: F.forest, qty: 50 }], [F.snowCoveredForest]));
    expect(r.ok).toBe(true);
  });

  it("CR 903.5b: Wastes is a basic land and may be repeated", () => {
    const r = validateCommanderDeck(deck([F.atraxa], [{ card: F.wastes, qty: 20 }], WUBG_BASICS));
    expect(codes(r.errors)).not.toContain("SINGLETON");
  });

  it("CR 903.5b: a non-basic land is not exempt (two Command Towers)", () => {
    const r = validateCommanderDeck(deck([F.atraxa], [{ card: F.commandTower, qty: 2 }], WUBG_BASICS));
    expect(codes(r.errors)).toContain("SINGLETON");
  });

  it("CR 903.5b: 'any number of cards named' allows many Relentless Rats", () => {
    const r = validateCommanderDeck(deck([F.atraxa], [{ card: F.relentlessRats, qty: 40 }], WUBG_BASICS));
    expect(r.ok).toBe(true);
  });

  it("CR 903.5b: 'any number of cards named' allows many Shadowborn Apostles", () => {
    const r = validateCommanderDeck(
      deck([F.teveshSzat], [{ card: F.shadowbornApostle, qty: 60 }], [F.swamp]),
    );
    expect(r.ok).toBe(true);
  });

  it("CR 903.5b: 'any number of cards named' allows many Persistent Petitioners", () => {
    const r = validateCommanderDeck(
      deck([F.toothy], [{ card: F.persistentPetitioners, qty: 35 }], [F.island]),
    );
    expect(r.ok).toBe(true);
  });

  it("CR 903.5b: 'any number of cards named' allows many Dragon's Approach", () => {
    const r = validateCommanderDeck(deck([F.rograkh], [{ card: F.dragonsApproach, qty: 30 }], [F.mountain]));
    expect(r.ok).toBe(true);
  });

  it("CR 903.5b: up to seven Seven Dwarves is allowed", () => {
    const r = validateCommanderDeck(deck([F.rograkh], [{ card: F.sevenDwarves, qty: 7 }], [F.mountain]));
    expect(r.ok).toBe(true);
  });

  it("CR 903.5b: an eighth Seven Dwarves is an error", () => {
    const r = validateCommanderDeck(deck([F.rograkh], [{ card: F.sevenDwarves, qty: 8 }], [F.mountain]));
    const issue = r.errors.find((i) => i.code === "SINGLETON");
    expect(issue?.cards).toEqual(["Seven Dwarves"]);
    expect(issue?.message).toMatch(/7/);
  });

  it("CR 903.5b: up to nine Nazgûl is allowed", () => {
    const r = validateCommanderDeck(deck([F.teveshSzat], [{ card: F.nazgul, qty: 9 }], [F.swamp]));
    expect(r.ok).toBe(true);
  });

  it("CR 903.5b: a tenth Nazgûl is an error", () => {
    const r = validateCommanderDeck(deck([F.teveshSzat], [{ card: F.nazgul, qty: 10 }], [F.swamp]));
    expect(codes(r.errors)).toContain("SINGLETON");
  });
});

describe("validateCommanderDeck: colour identity", () => {
  it("CR 903.5c: a card outside the commander's colour identity is an error (Lightning Bolt in Atraxa)", () => {
    const r = validateCommanderDeck(deck([F.atraxa], one(F.lightningBolt), WUBG_BASICS));
    const issue = r.errors.find((i) => i.code === "COLOUR_IDENTITY");
    expect(issue?.rule).toBe("903.5c");
    expect(issue?.cards).toEqual(["Lightning Bolt"]);
  });

  it("CR 903.5c: a hybrid card needs both colours (Kitchen Finks in a mono-W deck)", () => {
    const r = validateCommanderDeck(deck([F.roseTyler], one(F.kitchenFinks), [F.plains]));
    expect(codes(r.errors)).toContain("COLOUR_IDENTITY");
  });

  it("CR 903.5c: a Phyrexian mana card is still coloured (Gitaxian Probe in a mono-G deck)", () => {
    const r = validateCommanderDeck(deck([F.wilson], one(F.gitaxianProbe), [F.forest]));
    expect(codes(r.errors)).toContain("COLOUR_IDENTITY");
  });

  it("CR 903.5c: reminder-text symbols do not count (Syndic of Tithes is legal under mono-W Rose Tyler)", () => {
    const r = validateCommanderDeck(deck([F.roseTyler], one(F.syndicOfTithes), [F.plains]));
    expect(r.ok).toBe(true);
  });

  it("CR 903.5c: colourless cards fit any deck, including a colourless-identity check", () => {
    const r = validateCommanderDeck(
      deck([F.rograkh], one(F.solRing, F.commandTower, F.arcaneSignet, F.wastes), [F.mountain]),
    );
    expect(r.ok).toBe(true);
  });

  it("CR 903.5c: the back face counts (Delver of Secrets in a mono-R deck)", () => {
    const r = validateCommanderDeck(deck([F.rograkh], one(F.delver), [F.mountain]));
    expect(codes(r.errors)).toContain("COLOUR_IDENTITY");
  });

  it("CR 903.5c: a colour-indicator card is checked (Dryad Arbor in a mono-B deck)", () => {
    const r = validateCommanderDeck(deck([F.teveshSzat], one(F.dryadArbor), [F.swamp]));
    expect(codes(r.errors)).toContain("COLOUR_IDENTITY");
  });

  it("CR 702.124c: partners share a combined identity (Swords and Counterspell under Thrasios + Tymna)", () => {
    const r = validateCommanderDeck(
      deck([F.thrasios, F.tymna], one(F.swordsToPlowshares, F.counterspell), WUBG_BASICS),
    );
    expect(r.ok).toBe(true);
  });

  it("CR 903.5d: basic lands outside the identity are one error each (Mountain in Atraxa)", () => {
    const r = validateCommanderDeck(deck([F.atraxa], one(F.mountain), WUBG_BASICS));
    expect(codes(r.errors)).toEqual(["BASIC_LAND_TYPE"]);
    expect(rules(r.errors)).toEqual(["903.5d"]);
  });

  it("CR 903.5d: a land with a basic land type is checked against the identity (Bayou in mono-B)", () => {
    const r = validateCommanderDeck(deck([F.teveshSzat], one(F.bayou), [F.swamp]));
    const issue = r.errors.find((i) => i.code === "BASIC_LAND_TYPE");
    expect(issue?.rule).toBe("903.5d");
    expect(issue?.cards).toEqual(["Bayou"]);
    expect(codes(r.errors)).toEqual(["BASIC_LAND_TYPE"]);
  });

  it("CR 903.5c: colours from real mana symbols on a typed land are still a 903.5c error", () => {
    const murmuringBosk = {
      ...F.breedingPool,
      name: "Murmuring Bosk",
      type: "Land — Forest",
      text: "({T}: Add {G}.)\nThis land enters tapped.\n{T}: Add {W} or {B}. This land deals 1 damage to you.",
      ci: "WBG",
    };
    const r = validateCommanderDeck(deck([F.wilson], one(murmuringBosk), [F.forest]));
    expect(codes(r.errors)).toEqual(["COLOUR_IDENTITY"]);
  });

  it("CR 903.5d: basic land types are checked even if the data gives no colour identity", () => {
    const strictBayou = { ...F.bayou, ci: "" };
    const r = validateCommanderDeck(deck([F.teveshSzat], one(strictBayou), [F.swamp]));
    expect(codes(r.errors)).toEqual(["BASIC_LAND_TYPE"]);
  });

  it("CR 903.5d: a dual land with both types inside the identity is legal (Breeding Pool in Thrasios + Tymna)", () => {
    const r = validateCommanderDeck(deck([F.thrasios, F.tymna], one(F.breedingPool, F.bayou), WUBG_BASICS));
    expect(r.ok).toBe(true);
  });
});

describe("validateCommanderDeck: commanders", () => {
  it("CR 903.3: a deck without a commander is an error", () => {
    const r = validateCommanderDeck(deck([], one(F.solRing), WUBG_BASICS));
    expect(codes(r.errors)).toContain("NO_COMMANDER");
  });

  it("CR 903.3: a commander that is not a legendary creature is an error (Birds of Paradise)", () => {
    const r = validateCommanderDeck(deck([F.birdsOfParadise], [], [F.forest]));
    const issue = r.errors.find((i) => i.code === "INVALID_COMMANDER");
    expect(issue?.rule).toBe("903.3");
  });

  it("CR 903.3a: a planeswalker that can be your commander leads a legal deck (Teferi)", () => {
    const r = validateCommanderDeck(deck([F.teferiTemporalArchmage], one(F.counterspell), [F.island]));
    expect(r.ok).toBe(true);
  });

  it("CR 702.124a: three commanders is an error", () => {
    const r = validateCommanderDeck(deck([F.thrasios, F.tymna, F.rograkh], [], WUBG_BASICS));
    const issue = r.errors.find((i) => i.code === "TOO_MANY_COMMANDERS");
    expect(issue?.rule).toBe("702.124g");
  });

  it("CR 702.124f: an invalid pair of commanders is an error (Pir + Thrasios)", () => {
    const r = validateCommanderDeck(deck([F.pir, F.thrasios], [], [F.forest, F.island]));
    const issue = r.errors.find((i) => i.code === "INVALID_PAIR");
    expect(issue?.rule).toBe("702.124f");
    expect(issue?.cards).toEqual(["Pir, Imaginative Rascal", "Thrasios, Triton Hero"]);
  });

  it("CR 702.124a: two legends without partner abilities are an error (Atraxa + Grist)", () => {
    const r = validateCommanderDeck(deck([F.atraxa, F.grist], [], WUBG_BASICS));
    expect(codes(r.errors)).toContain("INVALID_PAIR");
  });
});

describe("validateCommanderDeck: legality", () => {
  it("Commander banned list: a banned card is an error (Mana Crypt)", () => {
    const r = validateCommanderDeck(deck([F.atraxa], one(F.manaCrypt), WUBG_BASICS));
    const issue = r.errors.find((i) => i.code === "BANNED");
    expect(issue?.rule).toBe("Commander banned list");
    expect(issue?.source).toBe("list");
    expect(issue?.cards).toEqual(["Mana Crypt"]);
  });

  it("Commander banned list: a banned card is an error (Dockside Extortionist)", () => {
    const r = validateCommanderDeck(deck([F.rograkh], one(F.dockside), [F.mountain]));
    expect(codes(r.errors)).toEqual(["BANNED"]);
  });

  it("Commander banned list: a banned card is an error (Black Lotus)", () => {
    const r = validateCommanderDeck(deck([F.atraxa], one(F.blackLotus), WUBG_BASICS));
    expect(codes(r.errors)).toContain("BANNED");
  });

  it("Commander legality: a card that is not legal in Commander is an error (Booster Tutor)", () => {
    const r = validateCommanderDeck(deck([F.teveshSzat], one(F.boosterTutor), [F.swamp]));
    const issue = r.errors.find((i) => i.code === "NOT_LEGAL");
    expect(issue?.rule).toBe("Commander legality");
    expect(issue?.source).toBe("list");
  });

  it("Commander banned list: a banned commander is an error", () => {
    const bannedAtraxa = {
      ...F.atraxa,
      leg: { ...F.atraxa.leg, commander: "banned" as const },
    };
    const r = validateCommanderDeck(deck([bannedAtraxa], [], WUBG_BASICS));
    expect(codes(r.errors)).toContain("BANNED");
  });

  it("Commander legality: a card with no Commander legality data gets a warning, not an error", () => {
    const { commander: _drop, ...rest } = F.solRing.leg;
    const unknown = { ...F.solRing, leg: rest };
    const r = validateCommanderDeck(deck([F.atraxa], one(unknown), WUBG_BASICS));
    expect(r.ok).toBe(true);
    expect(codes(r.warnings)).toContain("LEGALITY_UNKNOWN");
  });
});

describe("validateCommanderDeck: companion", () => {
  const UR_BASICS = [F.island, F.mountain];

  // The companion ban is a Wizards Commander announcement (2026-02-09), not CR text; see packages/data overrides.
  it("Lutri override: meets its CR 702.139a condition in a singleton UR deck but is banned as a companion", () => {
    const input = {
      ...deck([F.roseTyler, F.tenthDoctor], one(F.counterspell, F.fireIce), [F.plains, ...UR_BASICS]),
      companion: F.lutri,
    };
    const r = validateCommanderDeck(input);
    expect(codes(r.errors)).toEqual(["BANNED_AS_COMPANION"]);
    expect(r.warnings).toEqual([]);
  });

  it("Lutri override: legal as commander (Scryfall) but rejected as a companion", () => {
    expect(F.lutri.leg.commander).toBe("legal");
    const input = {
      ...deck([F.roseTyler, F.tenthDoctor], one(F.counterspell), [F.island, F.mountain]),
      companion: F.lutri,
    };
    const r = validateCommanderDeck(input);
    expect(codes(r.errors)).toEqual(["BANNED_AS_COMPANION"]);
  });

  it("Lutri override: a Scryfall 'banned' still yields only the companion error, not a full ban", () => {
    const banned = { ...F.lutri, leg: { ...F.lutri.leg, commander: "banned" as const } };
    const input = {
      ...deck([F.roseTyler, F.tenthDoctor], one(F.counterspell), [F.island, F.mountain]),
      companion: banned,
    };
    expect(codes(validateCommanderDeck(input).errors)).toEqual(["BANNED_AS_COMPANION"]);
  });

  it("Lutri override: legal in the deck itself although Scryfall reports it banned", () => {
    const r = validateCommanderDeck(deck([F.toothy], one(F.lutri), [F.island]));
    expect(codes(r.errors)).toEqual(["COLOUR_IDENTITY"]);
    const ur = validateCommanderDeck(deck([F.tenthDoctor], one(F.lutri), [F.island, F.mountain]));
    expect(ur.ok).toBe(true);
  });

  it("CR 702.139a: Lutri's condition fails with duplicate nonland names (Persistent Petitioners)", () => {
    const input = {
      ...deck(
        [F.tenthDoctor, F.roseTyler],
        [{ card: F.persistentPetitioners, qty: 4 }],
        [F.plains, ...UR_BASICS],
      ),
      companion: F.lutri,
    };
    const r = validateCommanderDeck(input);
    const issue = r.errors.find((i) => i.code === "COMPANION_CONDITION");
    expect(issue?.cards).toEqual(["Persistent Petitioners"]);
  });

  it("CR 702.139a: Lutri's check ignores repeated basic lands", () => {
    const input = {
      ...deck([F.toothy], [], [F.island]),
      companion: { ...F.lutri, ci: "U" },
    };
    const r = validateCommanderDeck(input);
    expect(codes(r.errors)).not.toContain("COMPANION_CONDITION");
  });

  it("CR 903.11a: a companion outside the commander's identity is an error (Lutri with mono-G Wilson)", () => {
    const input = { ...deck([F.wilson], [], [F.forest]), companion: F.lutri };
    const r = validateCommanderDeck(input);
    const issue = r.errors.find((i) => i.code === "COLOUR_IDENTITY");
    expect(issue?.cards).toEqual(["Lutri, the Spellchaser"]);
    expect(issue?.rule).toBe("903.11a");
  });

  it("CR 702.139a: a condition the card data cannot decide produces a 'not verified' warning (Zirda)", () => {
    const input = { ...deck([F.atraxa], [], WUBG_BASICS), companion: real("Zirda, the Dawnwaker") };
    const r = validateCommanderDeck(input);
    const w = r.warnings.find((i) => i.code === "COMPANION_UNVERIFIED");
    expect(w?.message).toMatch(/companion condition not verified/);
  });

  it("CR 702.139a: a card without companion cannot be the companion (Atraxa as companion)", () => {
    const input = {
      ...deck([F.thrasios, F.tymna], [], WUBG_BASICS),
      companion: F.atraxa,
    };
    expect(codes(validateCommanderDeck(input).errors)).toContain("NOT_A_COMPANION");
  });

  it("Commander banned list: a companion must itself be legal", () => {
    const banned = {
      ...F.keruga,
      leg: { ...F.keruga.leg, commander: "banned" as const },
    };
    const input = { ...deck([F.atraxa], [], WUBG_BASICS), companion: banned };
    expect(codes(validateCommanderDeck(input).errors)).toContain("BANNED");
  });
});

describe("validateCommanderDeck: stats", () => {
  const input = deck([F.atraxa], [...ATRAXA_SPELLS, { card: F.relentlessRats, qty: 10 }], WUBG_BASICS);
  const r = validateCommanderDeck(input);

  it("CR 903.5a: stats count every card including the commander", () => {
    expect(r.stats.total).toBe(100);
  });

  it("CR 903.4: stats report the commander colour identity", () => {
    expect(r.stats.colourIdentity).toBe("WUBG");
  });

  it("stats count Game Changers (Rhystic Study, Cyclonic Rift, Smothering Tithe)", () => {
    expect(r.stats.gameChangers).toBe(3);
  });

  it("stats count lands, including land creatures and basics", () => {
    const basics = input.cards.filter((e) => e.card.type.startsWith("Basic")).reduce((n, e) => n + e.qty, 0);
    // Command Tower, Breeding Pool, Bayou, Dryad Arbor, Wastes + padded basics (Wastes is also basic)
    expect(r.stats.lands).toBe(4 + basics);
  });
});
