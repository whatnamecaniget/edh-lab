import { describe, expect, it } from "vitest";
import type { CompactCard } from "../src/card.ts";
import { choosesColour, commanderColourIdentity, deckConstruction } from "../src/commander.ts";
import { type DeckEntry, type ValidationIssue, validateCommanderDeck } from "../src/deck.ts";
import { real } from "./fixtures/real.ts";

/** Pads `cards` with copies of `basic` until commanders + cards = `size`. */
function deck(
  commanders: CompactCard[],
  cards: DeckEntry[],
  basic: CompactCard,
  size = 100,
): { commanders: CompactCard[]; cards: DeckEntry[] } {
  const used = commanders.length + cards.reduce((n, e) => n + e.qty, 0);
  return { commanders, cards: [...cards, { card: basic, qty: size - used }] };
}

const one = (...cs: CompactCard[]): DeckEntry[] => cs.map((card) => ({ card, qty: 1 }));
const codes = (issues: ValidationIssue[]): string[] => issues.map((i) => i.code);

/** Un-cards and playtest cards are not legal in Commander; these tests are about their construction text only. */
const legal = (card: CompactCard): CompactCard => ({ ...card, leg: { ...card.leg, commander: "legal" } });

const plains = real("Plains");
const forest = real("Forest");
const island = real("Island");
const swamp = real("Swamp");

describe("CR 903.5e: commander deck-construction abilities (real cards)", () => {
  const seluma = real("Seluma, Light of Aysen");

  it("CR 903.5e: Seluma allows an Angel of any colour identity and any basic land card", () => {
    const r = validateCommanderDeck(
      deck([seluma], [...one(real("Fallen Angel"), real("Sol Ring")), { card: swamp, qty: 5 }], plains),
    );
    expect(r.errors).toEqual([]);
  });

  it("CR 903.5e: Seluma does not allow a non-Angel outside white, or a nonbasic land with other basic types", () => {
    const r = validateCommanderDeck(
      deck([seluma], one(real("Counterspell"), real("Stomping Ground"), real("Fallen Angel")), plains),
    );
    const bad = r.errors.flatMap((i) => i.cards ?? []);
    expect(bad).toContain("Counterspell");
    expect(bad).toContain("Stomping Ground");
    expect(bad).not.toContain("Fallen Angel");
    expect(codes(r.errors)).toContain("BASIC_LAND_TYPE");
  });

  it("CR 903.5c: without the ability the same Angel is outside the identity (Atraxa has no Rulebreaker)", () => {
    const r = validateCommanderDeck(
      deck([real("Atraxa, Praetors' Voice")], one(real("Cacophony Scamp")), forest),
    );
    expect(codes(r.errors)).toEqual(["COLOUR_IDENTITY"]);
    expect(r.errors[0]?.rule).toBe("903.5c");
  });

  it("CR 903.5e: Maular allows creatures with mana value 7 or greater of any colour, not smaller ones", () => {
    const maular = real("Maular, the Next Evolution");
    const ok = validateCommanderDeck(deck([maular], one(real("Eye of Duskmantle")), forest));
    expect(ok.errors).toEqual([]);
    const bad = validateCommanderDeck(deck([maular], one(real("Fallen Angel")), forest));
    expect(bad.errors.flatMap((i) => i.cards ?? [])).toEqual(["Fallen Angel"]);
  });

  it("CR 903.5e: Grizzlegom allows any land card, including nonbasic lands with off-colour types", () => {
    const grizzlegom = real("Grizzlegom, Hurloon Hero");
    const r = validateCommanderDeck(
      deck([grizzlegom], one(real("Command Tower"), real("Stomping Ground")), real("Mountain")),
    );
    expect(r.errors).toEqual([]);
    const bad = validateCommanderDeck(deck([grizzlegom], one(real("Counterspell")), real("Mountain")));
    expect(codes(bad.errors)).toEqual(["COLOUR_IDENTITY"]);
  });

  it("CR 903.5e: Valko Indorian allows Phyrexian cards of any colour identity and any basic land cards", () => {
    const valko = real("Valko Indorian");
    const r = validateCommanderDeck(
      deck([valko], one(real("Cacophony Scamp"), real("Phyrexian Dragon Engine")), forest),
    );
    expect(r.errors).toEqual([]);
  });

  it("CR 903.5e: The Everforger allows artifact creature and Equipment cards of any colour identity", () => {
    const r = validateCommanderDeck(
      deck(
        [real("The Everforger")],
        one(
          real("Phyrexian Dragon Engine"),
          real("Fractal Harness"),
          real("Sword of Fire and Ice"),
          real("Lightning Bolt"),
        ),
        forest,
      ),
    );
    expect(r.errors.flatMap((i) => i.cards ?? [])).toEqual(["Lightning Bolt"]);
  });

  it("CR 903.5e: The Unluckiest Planeswalker allows Auras of any colour identity", () => {
    const r = validateCommanderDeck(
      deck(
        [real("The Unluckiest Planeswalker")],
        one(real("Compulsory Rest"), real("Pacifism")),
        real("Mountain"),
      ),
    );
    expect(r.errors).toEqual([]);
  });

  it("CR 903.5e: The Paradise Bird allows cards of any colour identity", () => {
    const r = validateCommanderDeck(
      deck(
        [legal(real("The Paradise Bird"))],
        one(real("Counterspell"), real("Lightning Bolt"), real("Stomping Ground")),
        forest,
      ),
    );
    expect(r.errors).toEqual([]);
  });

  it("CR 903.5e: The Waffle Restaurant allows any basic land and off-identity cards that create Food", () => {
    const waffle = legal(real("The Waffle Restaurant"));
    expect(waffle.ci).toBe("WUBRG");
    const c = deckConstruction([waffle]);
    expect(c.anyBasicLand).toBe(true);
    expect(c.anyIdentityCards).toHaveLength(1);
  });

  it("CR 903.5e: Tolabow lets instants and sorceries use one extra colour, the same colour for the whole deck", () => {
    const tolabow = real("Tolabow, Loch Rascal");
    const ok = validateCommanderDeck(
      deck([tolabow], one(real("Lightning Bolt"), real("Cultivate"), real("Counterspell")), island),
    );
    expect(ok.errors.map((i) => i.cards)).toEqual([["Cultivate"]]);
    const bad = validateCommanderDeck(
      deck([tolabow], one(real("Lightning Bolt"), real("Cultivate")), island),
    );
    expect(bad.errors).toHaveLength(1);
    expect(bad.errors[0]?.rule).toBe("903.5e");
    const creature = validateCommanderDeck(deck([tolabow], one(real("Ogre Battlecaster")), island));
    expect(creature.errors[0]?.rule).toBe("903.5c");
  });

  it("CR 903.5e: Tolabow's chosen extra colour decides which instants and sorceries are legal", () => {
    const tolabow = real("Tolabow, Loch Rascal");
    const cards = one(real("Lightning Bolt"), real("Cultivate"));
    const green = validateCommanderDeck({ ...deck([tolabow], cards, island), chosenExtraColour: "G" });
    expect(green.errors.map((i) => i.cards)).toEqual([["Lightning Bolt"]]);
    const red = validateCommanderDeck({ ...deck([tolabow], cards, island), chosenExtraColour: "r" });
    expect(red.errors.map((i) => i.cards)).toEqual([["Cultivate"]]);
    const bad = validateCommanderDeck({ ...deck([tolabow], cards, island), chosenExtraColour: "RG" });
    expect(codes(bad.errors)).toContain("COLOUR_CHOICE");
  });

  it("CR 903.5e: Tolabow allows any basic land cards", () => {
    const r = validateCommanderDeck(deck([real("Tolabow, Loch Rascal")], [], real("Mountain")));
    expect(r.errors).toEqual([]);
  });

  it("CR 903.5e: Whtz has no maximum deck size but still needs 100 cards", () => {
    const whtz = real("Whtz, the Bibliophile");
    expect(validateCommanderDeck(deck([whtz], [], island, 130)).errors).toEqual([]);
    const short = validateCommanderDeck(deck([whtz], [], island, 99));
    expect(codes(short.errors)).toEqual(["DECK_SIZE"]);
    expect(short.errors[0]?.rule).toBe("903.5e");
    const normal = validateCommanderDeck(deck([real("Atraxa, Praetors' Voice")], [], island, 130));
    expect(normal.errors[0]?.rule).toBe("903.5a");
  });

  it("CR 903.5e: The Covert Blue Mage may exceed the maximum deck size", () => {
    expect(
      validateCommanderDeck(deck([legal(real("The Covert Blue Mage"))], [], island, 120)).errors,
    ).toEqual([]);
  });

  it("CR 903.5e: an ability that cannot be checked from card data is a warning (The Generational Historian)", () => {
    const r = validateCommanderDeck(deck([legal(real("The Generational Historian"))], [], island));
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => w.code)).toEqual(["CONSTRUCTION_UNVERIFIED"]);
    expect(r.warnings[0]?.rule).toBe("903.5e");
  });

  it("CR 903.5e: abilities of either partner commander apply", () => {
    const grizzlegom = real("Grizzlegom, Hurloon Hero");
    const c = deckConstruction([real("Atraxa, Praetors' Voice"), grizzlegom]);
    expect(c.anyLand).toBe(true);
  });

  it.each([
    "Seluma, Light of Aysen",
    "Maular, the Next Evolution",
    "Grizzlegom, Hurloon Hero",
    "Tolabow, Loch Rascal",
    "Whtz, the Bibliophile",
    "Valko Indorian",
    "The Everforger",
    "The Unluckiest Planeswalker",
    "The Paradise Bird",
    "The Waffle Restaurant",
    "The Covert Blue Mage",
  ])("CR 903.5e: every clause of %s is understood", (name) => {
    const c = deckConstruction([real(name)]);
    expect(c.unchecked).toEqual([]);
    const changes =
      c.anyColourIdentity ||
      c.anyBasicLand ||
      c.anyLand ||
      c.spellExtraColour ||
      c.noMaximumSize ||
      c.anyIdentityCards.length > 0;
    expect(changes).toBe(true);
  });

  it("CR 903.5e: The Generational Historian and Byode are recognised but not checkable", () => {
    expect(deckConstruction([real("The Generational Historian")]).unchecked).toHaveLength(1);
    expect(deckConstruction([real("Byode, Inverse Sun")]).unchecked).toHaveLength(1);
  });

  it("CR 903.5e: a commander without deck-construction text changes nothing", () => {
    const c = deckConstruction([real("Atraxa, Praetors' Voice")]);
    expect(c.anyLand || c.anyBasicLand || c.anyColourIdentity || c.noMaximumSize).toBe(false);
    expect(c.unchecked).toEqual([]);
  });

  it("CR 113.6n: a Rulebreaker commander cannot lift the banned list", () => {
    const banned = {
      ...real("Fallen Angel"),
      leg: { ...real("Fallen Angel").leg, commander: "banned" as const },
    };
    const r = validateCommanderDeck(deck([real("Seluma, Light of Aysen")], one(banned), plains));
    expect(codes(r.errors)).toEqual(["BANNED"]);
  });
});

describe("CR 903.4b: a commander whose colour is chosen before the game (real cards)", () => {
  const clara = real("Clara Oswald");

  it.each(["Clara Oswald", "The Prismatic Piper", "Faceless One"])(
    "CR 903.4b: %s has no colour in the data and is recognised as choosing its colour",
    (name) => {
      expect(real(name).ci).toBe("");
      expect(choosesColour(real(name))).toBe(true);
    },
  );

  it("CR 903.4b: a commander without the ability does not choose a colour", () => {
    expect(choosesColour(real("Atraxa, Praetors' Voice"))).toBe(false);
  });

  it("CR 903.4b: the chosen colour is the commander's colour identity during deck construction", () => {
    const cards = one(real("Cultivate"), real("Counterspell"), real("Sol Ring"));
    const r = validateCommanderDeck({
      ...deck([clara], cards, forest),
      chosenColours: { "Clara Oswald": "G" },
    });
    expect(r.stats.colourIdentity).toBe("G");
    expect(r.errors.map((i) => i.cards)).toEqual([["Counterspell"]]);
    expect(r.errors[0]?.rule).toBe("903.5c");
    expect(r.warnings).toEqual([]);
  });

  it("CR 903.4b: the choice is per commander, so a different colour changes the verdict", () => {
    const cards = one(real("Cultivate"), real("Counterspell"));
    const r = validateCommanderDeck({
      ...deck([clara], cards, island),
      chosenColours: { "Clara Oswald": "U" },
    });
    expect(r.errors.map((i) => i.cards)).toEqual([["Cultivate"]]);
  });

  it("CR 903.4b: without a choice the colour identity is not checked and a warning says so", () => {
    const r = validateCommanderDeck(deck([clara], one(real("Cultivate"), real("Counterspell")), forest));
    expect(r.errors).toEqual([]);
    expect(r.warnings.map((w) => [w.code, w.rule])).toEqual([["COLOUR_CHOICE", "903.4b"]]);
  });

  it("CR 903.4b: a choice that is not exactly one colour is an error", () => {
    const r = validateCommanderDeck({
      ...deck([clara], [], forest),
      chosenColours: { "Clara Oswald": "GU" },
    });
    expect(r.errors.map((i) => [i.code, i.rule])).toEqual([["COLOUR_CHOICE", "903.4b"]]);
  });

  it("CR 903.4b: the chosen colour also sets the identity a companion is held to (CR 903.11a)", () => {
    const keruga = real("Keruga, the Macrosage");
    const r = validateCommanderDeck({
      ...deck([clara], [], forest),
      companion: keruga,
      chosenColours: { "Clara Oswald": "G" },
    });
    expect(r.errors.map((i) => [i.code, i.rule])).toEqual([["COLOUR_IDENTITY", "903.11a"]]);
  });

  it("CR 903.4b: a partner's own colours add to the chosen colour (CR 702.124c)", () => {
    const piper = real("The Prismatic Piper");
    const thrasios = real("Tymna the Weaver");
    expect(commanderColourIdentity([piper, thrasios], { "The Prismatic Piper": "G" })).toBe("WBG");
  });
});

describe("CR 903.5b: card-text copy limits (real cards)", () => {
  const atraxa = real("Atraxa, Praetors' Voice");
  const mk = (card: CompactCard, qty: number) => deck([atraxa], [{ card, qty }], forest);

  it.each([
    ["Relentless Rats", 30],
    ["Shadowborn Apostle", 30],
    ["Hare Apparent", 30],
    ["Persistent Petitioners", 30],
    ["Rat Colony", 30],
    ["Dragon's Approach", 30],
    ["Slime Against Humanity", 30],
    ["Templar Knight", 30],
  ])("CR 903.5b: a deck can have any number of cards named %s", (name, qty) => {
    const card = real(name);
    const r = validateCommanderDeck({ ...mk(card, qty) });
    expect(r.errors.filter((e) => e.code === "SINGLETON")).toEqual([]);
  });

  it("CR 903.5b: Seven Dwarves allows seven copies, not eight", () => {
    const dwarves = real("Seven Dwarves");
    expect(codes(validateCommanderDeck(mk(dwarves, 7)).errors)).not.toContain("SINGLETON");
    const eight = validateCommanderDeck(mk(dwarves, 8));
    expect(eight.errors.find((e) => e.code === "SINGLETON")?.rule).toBe("903.5b");
  });

  it("CR 903.5b: Nazgûl allows nine copies, not ten", () => {
    const nazgul = real("Nazgûl");
    expect(codes(validateCommanderDeck(mk(nazgul, 9)).errors)).not.toContain("SINGLETON");
    expect(codes(validateCommanderDeck(mk(nazgul, 10)).errors)).toContain("SINGLETON");
  });

  it("CR 903.5b: an ordinary card is limited to one copy", () => {
    expect(codes(validateCommanderDeck(mk(real("Sol Ring"), 2)).errors)).toContain("SINGLETON");
  });

  it("CR 903.5b: a copy-limit commander counts against its own limit (Cid, Timeless Artificer + 99 Cids)", () => {
    const cid = real("Cid, Timeless Artificer");
    const r = validateCommanderDeck({ commanders: [cid], cards: [{ card: cid, qty: 99 }] });
    expect(codes(r.errors)).not.toContain("SINGLETON");
  });
});

describe("CR 903.11a and 702.139: companions (real cards)", () => {
  const atraxa = real("Atraxa, Praetors' Voice");
  const tinybones = real("Tinybones, Trinket Thief"); // mana value 2, black
  const withCompanion = (
    companion: CompactCard,
    cards: DeckEntry[] = [],
    basic: CompactCard = forest,
    commanders: CompactCard[] = [atraxa],
  ) => validateCommanderDeck({ ...deck(commanders, cards, basic), companion });

  it("CR 903.11a: a companion with the same name as a card in the deck is an error", () => {
    const r = withCompanion(real("Lurrus of the Dream-Den"), one(real("Lurrus of the Dream-Den")), plains);
    const e = r.errors.find((i) => i.code === "COMPANION_IN_DECK");
    expect(e?.rule).toBe("903.11a");
    expect(e?.cards).toEqual(["Lurrus of the Dream-Den"]);
  });

  it("CR 903.11a: a companion with the same name as the commander is an error", () => {
    const lurrus = real("Lurrus of the Dream-Den");
    const r = withCompanion(lurrus, [], plains, [lurrus]);
    expect(codes(r.errors)).toContain("COMPANION_IN_DECK");
  });

  it("CR 903.11a: a companion outside the commander's colour identity is an error (Lurrus under mono-white Seluma)", () => {
    const r = withCompanion(real("Lurrus of the Dream-Den"), [], forest, [real("Seluma, Light of Aysen")]);
    const e = r.errors.find((i) => i.code === "COLOUR_IDENTITY");
    expect(e?.rule).toBe("903.11a");
  });

  it("CR 903.11a: a commander's Rulebreaker ability does not widen a companion's colour identity", () => {
    // Seluma lets Angels of any identity into the deck; a companion enters from outside the game instead.
    const r = withCompanion(real("Gyruda, Doom of Depths"), [], plains, [real("Seluma, Light of Aysen")]);
    expect(r.errors.filter((e) => e.code === "COLOUR_IDENTITY").map((e) => e.rule)).toEqual(["903.11a"]);
  });

  it("CR 702.139a: the companion is outside the 100 cards and outside the deck's colour identity", () => {
    const r = withCompanion(real("Keruga, the Macrosage"), [], plains);
    expect(r.stats.total).toBe(100);
    expect(r.stats.colourIdentity).toBe("WUBG");
    expect(r.ok).toBe(true);
  });

  it("CR 702.139a: a companion's colours do not widen the deck's colour identity (Jegantha is WUBRG)", () => {
    const r = withCompanion(real("Jegantha, the Wellspring"), one(real("Lightning Bolt")), plains);
    expect(r.stats.colourIdentity).toBe("WUBG");
    expect(r.errors.map((e) => e.code).sort()).toEqual(["COLOUR_IDENTITY", "COLOUR_IDENTITY"]);
    expect(r.errors.map((e) => e.rule).sort()).toEqual(["903.11a", "903.5c"]);
  });

  describe("conditions", () => {
    it("CR 702.139a: Lurrus fails with a permanent card of mana value 3 or more", () => {
      const r = withCompanion(real("Lurrus of the Dream-Den"), one(real("Baneslayer Angel")), plains, [
        tinybones,
      ]);
      expect(r.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual(["Baneslayer Angel"]);
    });

    it("CR 702.139a: Lurrus ignores instants and sorceries of any mana value, and holds for cheap permanents", () => {
      const r = withCompanion(
        real("Lurrus of the Dream-Den"),
        one(real("Sol Ring"), real("Cultivate")),
        plains,
        [tinybones],
      );
      expect(codes(r.errors)).not.toContain("COMPANION_CONDITION");
    });

    it("CR 702.139b: the starting deck includes the commander (Lurrus with a mana value 4 commander)", () => {
      const r = withCompanion(real("Lurrus of the Dream-Den"), [], plains);
      expect(r.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual([
        "Atraxa, Praetors' Voice",
      ]);
    });

    it("CR 702.139a: Gyruda needs even mana values throughout", () => {
      const cid = real("Cid, Timeless Artificer");
      const ok = withCompanion(real("Gyruda, Doom of Depths"), one(real("Counterspell")), island, [cid]);
      expect(codes(ok.errors)).not.toContain("COMPANION_CONDITION");
      const bad = withCompanion(real("Gyruda, Doom of Depths"), one(real("Sol Ring")), island, [cid]);
      expect(bad.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual(["Sol Ring"]);
    });

    it("CR 702.139a: Obosh allows odd mana values and lands only", () => {
      const whiplash = real("Whiplash, Vengeful Engineer"); // mana value 1
      const obosh = real("Obosh, the Preypiercer");
      const ok = withCompanion(obosh, one(real("Sol Ring")), real("Mountain"), [whiplash]);
      expect(codes(ok.errors)).not.toContain("COMPANION_CONDITION");
      const bad = withCompanion(obosh, one(real("Counterspell")), real("Mountain"), [whiplash]);
      expect(bad.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual(["Counterspell"]);
    });

    it("CR 702.139a: Keruga needs mana value 3 or greater or land", () => {
      const bad = withCompanion(real("Keruga, the Macrosage"), one(real("Sol Ring")), forest);
      expect(bad.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual(["Sol Ring"]);
      const ok = withCompanion(real("Keruga, the Macrosage"), one(real("Cultivate")), forest);
      expect(codes(ok.errors)).not.toContain("COMPANION_CONDITION");
    });

    it("CR 702.139a: Jegantha fails on a repeated mana symbol in a mana cost (Counterspell {U}{U})", () => {
      const bad = withCompanion(real("Jegantha, the Wellspring"), one(real("Counterspell")), forest, [
        real("The Paradise Bird"),
      ]);
      expect(bad.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual(["Counterspell"]);
    });

    it("CR 712.6a: Jegantha looks at the front face only (Flamescroll Celebrant // Revel in Silence, {W}{W} on the back)", () => {
      const jegantha = real("Jegantha, the Wellspring");
      const r = withCompanion(jegantha, one(real("Flamescroll Celebrant // Revel in Silence")), plains);
      expect(codes(r.errors)).not.toContain("COMPANION_CONDITION");
      const adventure = withCompanion(jegantha, one(real("Selfless Glyphweaver // Deadly Vanity")), plains);
      expect(codes(adventure.errors)).not.toContain("COMPANION_CONDITION");
    });

    it("CR 709.4b: Jegantha sees both halves of a split card (Fire // Ice has {1} twice)", () => {
      const jegantha = real("Jegantha, the Wellspring");
      const fire = withCompanion(jegantha, one(real("Fire // Ice")), plains);
      expect(fire.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual(["Fire // Ice"]);
      const breaking = withCompanion(jegantha, one(real("Breaking // Entering")), plains);
      expect(breaking.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual([
        "Breaking // Entering",
      ]);
    });

    it("CR 709.4c: a split card has the card types of both halves (Umori and Lurrus)", () => {
      // Heaven // Earth is Instant // Sorcery; these copies swap in a permanent type on one half.
      const base = real("Heaven // Earth");
      const split = (front: string, back: string): CompactCard => ({
        ...base,
        type: `${front} // ${back}`,
        mv: 4,
        faces: (base.faces ?? []).map((f, i) => ({ ...f, type: i === 0 ? front : back })),
      });
      const maular = real("Maular, the Next Evolution");
      const umori = real("Umori, the Collector");
      const shares = withCompanion(umori, one(split("Sorcery", "Creature")), forest, [maular]);
      expect(codes(shares.errors)).not.toContain("COMPANION_CONDITION");
      const apart = withCompanion(umori, one(split("Sorcery", "Instant")), forest, [maular]);
      expect(codes(apart.errors)).toContain("COMPANION_CONDITION");
      const lurrus = real("Lurrus of the Dream-Den");
      const permanent = withCompanion(lurrus, one(split("Instant", "Artifact")), plains, [tinybones]);
      expect(permanent.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toHaveLength(1);
      const spell = withCompanion(lurrus, one(split("Instant", "Sorcery")), plains, [tinybones]);
      expect(codes(spell.errors)).not.toContain("COMPANION_CONDITION");
    });

    it("CR 702.139a: Kaheera needs every creature to be a Cat, Elemental, Nightmare, Dinosaur or Beast", () => {
      const kaheera = real("Kaheera, the Orphanguard");
      const bad = withCompanion(kaheera, one(real("Llanowar Elves")), forest, [atraxa]);
      const names = bad.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards ?? [];
      expect(names).toContain("Llanowar Elves");
      expect(names).toContain("Atraxa, Praetors' Voice");
      const ok = withCompanion(kaheera, one(real("Craterhoof Behemoth")), forest, [
        real("Maular, the Next Evolution"),
      ]);
      expect(codes(ok.errors)).not.toContain("COMPANION_CONDITION");
    });

    it("CR 702.139a: Umori needs every nonland card to share a card type", () => {
      const umori = real("Umori, the Collector");
      const bad = withCompanion(umori, one(real("Sol Ring"), real("Llanowar Elves")), forest, [
        real("Maular, the Next Evolution"),
      ]);
      expect(bad.errors.find((e) => e.code === "COMPANION_CONDITION")?.message).toMatch(
        /no card type is shared/,
      );
      const ok = withCompanion(umori, one(real("Llanowar Elves"), real("Craterhoof Behemoth")), forest, [
        real("Maular, the Next Evolution"),
      ]);
      expect(codes(ok.errors)).not.toContain("COMPANION_CONDITION");
    });

    it("CR 702.139a: Yorion needs 120 cards, which only a deck with no maximum size can have", () => {
      const yorion = real("Yorion, Sky Nomad");
      const normal = withCompanion(yorion, [], plains);
      expect(normal.errors.find((e) => e.code === "COMPANION_CONDITION")?.message).toMatch(
        /at least 120 cards/,
      );
      const whtz = validateCommanderDeck({
        ...deck([real("Whtz, the Bibliophile")], [], island, 120),
        companion: yorion,
      });
      expect(codes(whtz.errors)).not.toContain("COMPANION_CONDITION");
    });

    it("CR 702.139a: a condition the data cannot decide stays a warning (Zirda)", () => {
      const r = withCompanion(real("Zirda, the Dawnwaker"), [], plains);
      expect(r.warnings.find((w) => w.code === "COMPANION_UNVERIFIED")?.rule).toBe("702.139a");
    });

    it("CR 702.139a: Lutri's condition ignores basic lands but not other repeated cards", () => {
      const lutri = real("Lutri, the Spellchaser");
      const ok = withCompanion(lutri, [], real("Mountain"), [legal(real("The Waffle Restaurant"))]);
      expect(codes(ok.errors)).not.toContain("COMPANION_CONDITION");
      const bad = withCompanion(lutri, [{ card: real("Persistent Petitioners"), qty: 4 }], real("Mountain"), [
        legal(real("The Waffle Restaurant")),
      ]);
      expect(bad.errors.find((e) => e.code === "COMPANION_CONDITION")?.cards).toEqual([
        "Persistent Petitioners",
      ]);
    });

    it("CR 702.139a: a card without companion cannot be the companion", () => {
      expect(codes(withCompanion(real("Sol Ring")).errors)).toContain("NOT_A_COMPANION");
    });
  });
});

describe("rule citations in messages (rules-currency audit)", () => {
  it("CR 702.124g: more than two commanders cites 702.124g", () => {
    const r = validateCommanderDeck({
      commanders: [
        real("Seluma, Light of Aysen"),
        real("Maular, the Next Evolution"),
        real("Valko Indorian"),
      ],
      cards: [],
    });
    expect(r.errors.find((e) => e.code === "TOO_MANY_COMMANDERS")?.rule).toBe("702.124g");
  });

  it("CR 903.3: the invalid-commander message names every kind of commander", () => {
    const r = validateCommanderDeck({ commanders: [real("Sol Ring")], cards: [] });
    const m = r.errors.find((e) => e.code === "INVALID_COMMANDER")?.message ?? "";
    expect(m).toMatch(/Vehicle/);
    expect(m).toMatch(/can be your commander/);
  });
});
