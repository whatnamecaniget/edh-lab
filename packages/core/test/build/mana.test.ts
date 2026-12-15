/**
 * T-149: what counts as ramp. Tagger's `ramp` tag stays on a card unless it is known not to make lasting
 * mana: one-shot mana (rituals, Lotus Petal, Spirit Guides), Treasure, Gold and Eldrazi Spawn makers,
 * sacrifice outlets that make mana, and removal that gives the opponent a land. A card the goldfish profile
 * cannot read (mana "for each Elf", triggered mana, activated land searches) keeps the tag, and in power mode
 * it is protected like any other lasting mana source. Real Oracle texts (Scryfall data, December 2026).
 */
import { describe, expect, it } from "vitest";
import { lastingSource, manaKind, manaPace, nonUntappingRock } from "../../src/build/mana.ts";
import { cleanRoles } from "../../src/build/targets.ts";
import type { CompactCard } from "../../src/card.ts";
import { mk } from "./fixtures.ts";

const real = (name: string, mc: string, type: string, ci: string, text: string): CompactCard => ({
  ...mk({ name, ci, type, text }),
  mc,
});

const CARDS: Readonly<Record<string, CompactCard>> = {
  "Priest of Titania": real(
    "Priest of Titania",
    "{1}{G}",
    "Creature — Elf Druid",
    "G",
    "{T}: Add {G} for each Elf on the battlefield.",
  ),
  "Elvish Archdruid": real(
    "Elvish Archdruid",
    "{1}{G}{G}",
    "Creature — Elf Druid",
    "G",
    "Other Elf creatures you control get +1/+1.\n{T}: Add {G} for each Elf you control.",
  ),
  "Gilded Goose": real(
    "Gilded Goose",
    "{G}",
    "Creature — Bird",
    "G",
    'Flying\nWhen this creature enters, create a Food token. (It\'s an artifact with "{2}, {T}, Sacrifice this token: You gain 3 life.")\n{1}{G}, {T}: Create a Food token.\n{T}, Sacrifice a Food: Add one mana of any color.',
  ),
  "Lotus Cobra": real(
    "Lotus Cobra",
    "{1}{G}",
    "Creature — Snake",
    "G",
    "Landfall — Whenever a land you control enters, add one mana of any color.",
  ),
  "Selvala, Heart of the Wilds": real(
    "Selvala, Heart of the Wilds",
    "{1}{G}{G}",
    "Legendary Creature — Elf Scout",
    "G",
    "Whenever another creature enters, its controller may draw a card if its power is greater than each other creature's power.\n{G}, {T}: Add X mana in any combination of colors, where X is the greatest power among creatures you control.",
  ),
  "Everflowing Chalice": real(
    "Everflowing Chalice",
    "{0}",
    "Artifact",
    "",
    "Multikicker {2} (You may pay an additional {2} any number of times as you cast this spell.)\nThis artifact enters with a charge counter on it for each time it was kicked.\n{T}: Add {C} for each charge counter on this artifact.",
  ),
  "Astral Cornucopia": real(
    "Astral Cornucopia",
    "{X}{X}{X}",
    "Artifact",
    "",
    "This artifact enters with X charge counters on it.\n{T}: Choose a color. Add one mana of that color for each charge counter on this artifact.",
  ),
  "Wayfarer's Bauble": real(
    "Wayfarer's Bauble",
    "{1}",
    "Artifact",
    "",
    "{2}, {T}, Sacrifice this artifact: Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.",
  ),
  "Burnished Hart": real(
    "Burnished Hart",
    "{3}",
    "Artifact Creature — Elk",
    "",
    "{3}, Sacrifice this creature: Search your library for up to two basic land cards, put them onto the battlefield tapped, then shuffle.",
  ),
  "Knight of the White Orchid": real(
    "Knight of the White Orchid",
    "{W}{W}",
    "Creature — Human Knight",
    "W",
    "First strike\nWhen this creature enters, if an opponent controls more lands than you, you may search your library for a Plains card, put it onto the battlefield, then shuffle.",
  ),
  "Sword of the Animist": real(
    "Sword of the Animist",
    "{2}",
    "Legendary Artifact — Equipment",
    "",
    "Equipped creature gets +1/+1.\nWhenever equipped creature attacks, you may search your library for a basic land card, put it onto the battlefield tapped, then shuffle.\nEquip {2}",
  ),
  "Utopia Sprawl": real(
    "Utopia Sprawl",
    "{G}",
    "Enchantment — Aura",
    "G",
    "Enchant Forest\nAs this Aura enters, choose a color.\nWhenever enchanted Forest is tapped for mana, its controller adds an additional one mana of the chosen color.",
  ),
  "Carpet of Flowers": real(
    "Carpet of Flowers",
    "{G}",
    "Enchantment",
    "G",
    "At the beginning of each of your main phases, if you haven't added mana with this ability this turn, you may add X mana of any one color, where X is the number of Islands target opponent controls.",
  ),
  Burgeoning: real(
    "Burgeoning",
    "{G}",
    "Enchantment",
    "G",
    "Whenever an opponent plays a land, you may put a land card from your hand onto the battlefield.",
  ),
  "Mana Reflection": real(
    "Mana Reflection",
    "{4}{G}{G}",
    "Enchantment",
    "G",
    "If you tap a permanent for mana, it produces twice as much of that mana instead.",
  ),
  "Zendikar Resurgent": real(
    "Zendikar Resurgent",
    "{5}{G}{G}",
    "Enchantment",
    "G",
    "Whenever you tap a land for mana, add one mana of any type that land produced. (The types of mana are white, blue, black, red, green, and colorless.)\nWhenever you cast a creature spell, draw a card.",
  ),
  "Mirari's Wake": real(
    "Mirari's Wake",
    "{3}{G}{W}",
    "Enchantment",
    "WG",
    "Creatures you control get +1/+1.\nWhenever you tap a land for mana, add one mana of any type that land produced.",
  ),
  "Gauntlet of Power": real(
    "Gauntlet of Power",
    "{5}",
    "Artifact",
    "",
    "As this artifact enters, choose a color.\nCreatures of the chosen color get +1/+1.\nWhenever a basic land is tapped for mana of the chosen color, its controller adds an additional one mana of that color.",
  ),
  "Crypt Ghast": real(
    "Crypt Ghast",
    "{3}{B}",
    "Creature — Spirit",
    "B",
    "Extort (Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1 life and you gain that much life.)\nWhenever you tap a Swamp for mana, add an additional {B}.",
  ),
  "Springleaf Drum": real(
    "Springleaf Drum",
    "{1}",
    "Artifact",
    "",
    "{T}, Tap an untapped creature you control: Add one mana of any color.",
  ),
  "Runaway Steam-Kin": real(
    "Runaway Steam-Kin",
    "{1}{R}",
    "Creature — Elemental",
    "R",
    "Whenever you cast a red spell, if this creature has fewer than three +1/+1 counters on it, put a +1/+1 counter on this creature.\nRemove three +1/+1 counters from this creature: Add {R}{R}{R}.",
  ),
  "Luck Bobblehead": real(
    "Luck Bobblehead",
    "{3}",
    "Artifact — Bobblehead",
    "",
    "{T}: Add one mana of any color.\n{1}, {T}: Roll X six-sided dice, where X is the number of Bobbleheads you control. Create a tapped Treasure token for each even result. If you rolled 6 exactly seven times, you win the game.",
  ),
  "Savvy Profiteer": real(
    "Savvy Profiteer",
    "{1}{R}",
    "Creature — Ferengi Rogue",
    "R",
    '{T}: Add {R}.\n{3}, {T}: Create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")',
  ),
  "Gaea's Touch": real(
    "Gaea's Touch",
    "{G}{G}",
    "Enchantment",
    "G",
    "{0}: You may put a basic Forest card from your hand onto the battlefield. Activate only as a sorcery and only once each turn.\nSacrifice this enchantment: Add {G}{G}.",
  ),
  "Ashnod's Altar": real("Ashnod's Altar", "{3}", "Artifact", "", "Sacrifice a creature: Add {C}{C}."),
  "Phyrexian Altar": real(
    "Phyrexian Altar",
    "{3}",
    "Artifact",
    "",
    "Sacrifice a creature: Add one mana of any color.",
  ),
  "Skirk Prospector": real(
    "Skirk Prospector",
    "{R}",
    "Creature — Goblin",
    "R",
    "Sacrifice a Goblin: Add {R}.",
  ),
  "Priest of Forgotten Gods": real(
    "Priest of Forgotten Gods",
    "{1}{B}",
    "Creature — Human Cleric",
    "B",
    "{T}, Sacrifice two other creatures: Any number of target players each lose 2 life and sacrifice a creature of their choice. You add {B}{B} and draw a card. (Activate only as an instant.)",
  ),
  // The real oracle id: the goldfish's hand model (sim/models.ts) is keyed on it.
  "Smothering Tithe": {
    ...real(
      "Smothering Tithe",
      "{3}{W}",
      "Enchantment",
      "W",
      "Whenever an opponent draws a card, that player may pay {2}. If the player doesn't, you create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")",
    ),
    oid: "153376c9-dffd-458c-8ce3-a4c8269bc4e9",
  },
  "Storm-Kiln Artist": real(
    "Storm-Kiln Artist",
    "{3}{R}",
    "Creature — Dwarf Shaman",
    "R",
    'This creature gets +1/+0 for each artifact you control.\nMagecraft — Whenever you cast or copy an instant or sorcery spell, create a Treasure token. (It\'s an artifact with "{T}, Sacrifice this token: Add one mana of any color.")',
  ),
  "Big Score": real(
    "Big Score",
    "{3}{R}",
    "Instant",
    "R",
    'As an additional cost to cast this spell, discard a card.\nDraw two cards and create two Treasure tokens. (They\'re artifacts with "{T}, Sacrifice this token: Add one mana of any color.")',
  ),
  "Awakening Zone": real(
    "Awakening Zone",
    "{2}{G}",
    "Enchantment",
    "G",
    'At the beginning of your upkeep, you may create a 0/1 colorless Eldrazi Spawn creature token. It has "Sacrifice this token: Add {C}."',
  ),
  "Curse of Opulence": real(
    "Curse of Opulence",
    "{R}",
    "Enchantment — Aura Curse",
    "R",
    'Enchant player\nWhenever enchanted player is attacked, create a Gold token. Each opponent attacking that player does the same. (A Gold token is an artifact with "Sacrifice this token: Add one mana of any color.")',
  ),
  "Mana Drain": real(
    "Mana Drain",
    "{U}{U}",
    "Instant",
    "U",
    "Counter target spell. At the beginning of your next main phase, add an amount of {C} equal to that spell's mana value.",
  ),
  "Dark Ritual": real("Dark Ritual", "{B}", "Instant", "B", "Add {B}{B}{B}."),
  "Cabal Ritual": real(
    "Cabal Ritual",
    "{1}{B}",
    "Instant",
    "B",
    "Add {B}{B}{B}.\nThreshold — Add {B}{B}{B}{B}{B} instead if there are seven or more cards in your graveyard.",
  ),
  "Seething Song": real("Seething Song", "{2}{R}", "Instant", "R", "Add {R}{R}{R}{R}{R}."),
  "Lotus Petal": real(
    "Lotus Petal",
    "{0}",
    "Artifact",
    "",
    "{T}, Sacrifice this artifact: Add one mana of any color.",
  ),
  "Elvish Spirit Guide": real(
    "Elvish Spirit Guide",
    "{2}{G}",
    "Creature — Elf Spirit",
    "G",
    "Exile this card from your hand: Add {G}.",
  ),
  "Lion's Eye Diamond": real(
    "Lion's Eye Diamond",
    "{0}",
    "Artifact",
    "",
    "Discard your hand, Sacrifice this artifact: Add three mana of any one color. Activate only as an instant.",
  ),
  "Basalt Monolith": real(
    "Basalt Monolith",
    "{3}",
    "Artifact",
    "",
    "This artifact doesn't untap during your untap step.\n{T}: Add {C}{C}{C}.\n{3}: Untap this artifact.",
  ),
  "Outcaster Trailblazer": real(
    "Outcaster Trailblazer",
    "{2}{G}",
    "Creature — Human Druid",
    "G",
    "When this creature enters, add one mana of any color.\nWhenever another creature you control with power 4 or greater enters, draw a card.\nPlot {2}{G} (You may pay {2}{G} and exile this card from your hand. Cast it as a sorcery on a later turn without paying its mana cost. Plot only as a sorcery.)",
  ),
  "Path to Exile": real(
    "Path to Exile",
    "{W}",
    "Instant",
    "W",
    "Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.",
  ),
  "Settle the Wreckage": real(
    "Settle the Wreckage",
    "{2}{W}{W}",
    "Instant",
    "W",
    "Exile all attacking creatures target player controls. That player may search their library for that many basic land cards, put those cards onto the battlefield tapped, then shuffle.",
  ),
  "Imprisoned in the Moon": real(
    "Imprisoned in the Moon",
    "{2}{U}",
    "Enchantment — Aura",
    "U",
    'Enchant creature, land, or planeswalker\nEnchanted permanent is a colorless land with "{T}: Add {C}" and loses all other card types and abilities.',
  ),
  "Sol Ring": real("Sol Ring", "{1}", "Artifact", "", "{T}: Add {C}{C}."),
  "Arcane Signet": real(
    "Arcane Signet",
    "{2}",
    "Artifact",
    "",
    "{T}: Add one mana of any color in your commander's color identity.",
  ),
  "Mana Vault": real(
    "Mana Vault",
    "{1}",
    "Artifact",
    "",
    "This artifact doesn't untap during your untap step.\nAt the beginning of your upkeep, you may pay {4}. If you do, untap this artifact.\nAt the beginning of your draw step, if this artifact is tapped, it deals 1 damage to you.\n{T}: Add {C}{C}{C}.",
  ),
  Cultivate: real(
    "Cultivate",
    "{2}{G}",
    "Sorcery",
    "G",
    "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
  ),
  "Carmen, Cruel Skymarcher": real(
    "Carmen, Cruel Skymarcher",
    "{3}{W}{B}",
    "Legendary Creature — Vampire Soldier",
    "WB",
    "Flying\nWhenever a player sacrifices a permanent, put a +1/+1 counter on Carmen and you gain 1 life.\nWhenever Carmen attacks, return up to one target permanent card with mana value less than or equal to Carmen's power from your graveyard to the battlefield.",
  ),
  "Arbor Elf": real("Arbor Elf", "{G}", "Creature — Elf Druid", "G", "{T}: Untap target Forest."),
  "Sun Titan": real(
    "Sun Titan",
    "{4}{W}{W}",
    "Creature — Giant",
    "W",
    "Vigilance\nWhenever this creature enters or attacks, you may return target permanent card with mana value 3 or less from your graveyard to the battlefield.",
  ),
  // The real oracle id: the goldfish's hand model (sim/models.ts) is keyed on it.
  "Tireless Provisioner": {
    ...real(
      "Tireless Provisioner",
      "{2}{G}",
      "Creature — Elf Scout",
      "G",
      'Landfall — Whenever a land you control enters, create a Food token or a Treasure token. (Food is an artifact with "{2}, {T}, Sacrifice this token: You gain 3 life." Treasure is an artifact with "{T}, Sacrifice this token: Add one mana of any color.")',
    ),
    oid: "ab8d5f5c-1976-4f77-8ed2-8d28ee666741",
  },
  // The real oracle id: the goldfish's hand model (sim/models.ts) is keyed on it.
  "Black Market Connections": {
    ...real(
      "Black Market Connections",
      "{2}{B}",
      "Enchantment",
      "B",
      "At the beginning of your first main phase, choose one or more —\n• Sell Contraband — Create a Treasure token. You lose 1 life.\n• Buy Information — Draw a card. You lose 2 life.\n• Hire a Mercenary — Create a 3/2 colorless Shapeshifter creature token with changeling. You lose 3 life. (It is every creature type.)",
    ),
    oid: "d2664f28-49e1-46f8-a863-b217e961a57c",
  },
  "Galazeth Prismari": real(
    "Galazeth Prismari",
    "{2}{U}{R}",
    "Legendary Creature — Elder Dragon",
    "UR",
    'Flying\nWhen Galazeth Prismari enters, create a Treasure token.\nArtifacts you control have "{T}: Add one mana of any color. Spend this mana only to cast an instant or sorcery spell."',
  ),
  "Bootleggers' Stash": real(
    "Bootleggers' Stash",
    "{5}{G}",
    "Artifact",
    "G",
    'Lands you control have "{T}: Create a Treasure token."',
  ),
  "Grim Monolith": real(
    "Grim Monolith",
    "{2}",
    "Artifact",
    "",
    "This artifact doesn't untap during your untap step.\n{T}: Add {C}{C}{C}.\n{4}: Untap this artifact.",
  ),
  "Talisman of Dominance": real(
    "Talisman of Dominance",
    "{2}",
    "Artifact",
    "UB",
    "{T}: Add {C}.\n{T}: Add {U} or {B}. This artifact deals 1 damage to you.",
  ),
  "Birds of Paradise": real(
    "Birds of Paradise",
    "{G}",
    "Creature — Bird",
    "G",
    "Flying\n{T}: Add one mana of any color.",
  ),
  "Fire Diamond": real("Fire Diamond", "{2}", "Artifact", "R", "This artifact enters tapped.\n{T}: Add {R}."),
  "Chrome Mox": real(
    "Chrome Mox",
    "{0}",
    "Artifact",
    "",
    "Imprint — When this artifact enters, you may exile a nonartifact, nonland card from your hand.\n{T}: Add one mana of any of the exiled card's colors.",
  ),
  "Mana Echoes": real(
    "Mana Echoes",
    "{2}{R}{R}",
    "Enchantment",
    "R",
    "Whenever a creature enters, you may add an amount of {C} equal to the number of creatures you control that share a creature type with it.",
  ),
  "Nature's Lore": real(
    "Nature's Lore",
    "{1}{G}",
    "Sorcery",
    "G",
    "Search your library for a Forest card, put that card onto the battlefield, then shuffle.",
  ),
};

const cards = (names: readonly string[]): CompactCard[] =>
  names.map((n) => {
    const c = CARDS[n];
    if (!c) throw new Error(`no fixture for ${n}`);
    return c;
  });

/** Lasting mana the goldfish cannot read (or reads only in part): Tagger's ramp tag stands. */
const UNREAD = [
  "Priest of Titania",
  "Elvish Archdruid",
  "Gilded Goose",
  "Lotus Cobra",
  "Selvala, Heart of the Wilds",
  "Everflowing Chalice",
  "Astral Cornucopia",
  "Wayfarer's Bauble",
  "Burnished Hart",
  "Knight of the White Orchid",
  "Sword of the Animist",
  "Utopia Sprawl",
  "Carpet of Flowers",
  "Burgeoning",
  "Mana Reflection",
  "Zendikar Resurgent",
  "Mirari's Wake",
  "Gauntlet of Power",
  "Crypt Ghast",
  "Springleaf Drum",
  "Runaway Steam-Kin",
  "Luck Bobblehead",
  "Savvy Profiteer",
  "Gaea's Touch",
  "Arbor Elf",
];

/** Known not to make lasting mana. */
const NOT_LASTING = [
  "Ashnod's Altar",
  "Phyrexian Altar",
  "Skirk Prospector",
  "Priest of Forgotten Gods",
  "Storm-Kiln Artist",
  "Galazeth Prismari",
  "Bootleggers' Stash",
  "Big Score",
  "Awakening Zone",
  "Curse of Opulence",
  "Mana Drain",
  "Dark Ritual",
  "Cabal Ritual",
  "Seething Song",
  "Lotus Petal",
  "Elvish Spirit Guide",
  "Lion's Eye Diamond",
  "Outcaster Trailblazer",
  "Path to Exile",
  "Settle the Wreckage",
  "Imprisoned in the Moon",
];

describe("the ramp role (T-149)", () => {
  it("CR 605.1a: mana sources the goldfish cannot read keep Tagger's ramp role", () => {
    for (const c of cards(UNREAD)) {
      expect(manaKind(c), c.name).not.toBe("burst");
      expect(cleanRoles(["ramp", "draw"], false, c), c.name).toEqual(["ramp", "draw"]);
    }
  });

  it("CR 605.1a: in power mode they are lasting mana sources, but only with the ramp role", () => {
    for (const c of cards(UNREAD)) expect(lastingSource(c, ["ramp"]), c.name).toBe(true);
    const [burgeoning] = cards(["Burgeoning"]);
    expect(lastingSource(burgeoning as CompactCard, ["draw"])).toBe(false);
    // Tagger tags recursion ramp: the role stands (the goldfish cannot tell), but it is no mana source.
    for (const c of cards(["Carmen, Cruel Skymarcher", "Sun Titan"])) {
      expect(cleanRoles(["ramp"], false, c), c.name).toEqual(["ramp"]);
      expect(lastingSource(c, ["ramp"]), c.name).toBe(false);
    }
  });

  it("CR 111.10a, 605.1a: one-shot mana, Treasure makers, sacrifice outlets, rituals and removal that gives a land lose it", () => {
    for (const c of cards(NOT_LASTING)) {
      expect(manaKind(c), c.name).toBe("burst");
      expect(cleanRoles(["ramp", "draw"], false, c), c.name).toEqual(["draw"]);
      expect(lastingSource(c, ["ramp"]), c.name).toBe(false);
    }
  });

  it("CR 605.1a: rocks, land ramp and Mana Vault keep it", () => {
    const [sol, signet, vault, cultivate] = cards(["Sol Ring", "Arcane Signet", "Mana Vault", "Cultivate"]);
    for (const c of [sol, signet, cultivate] as CompactCard[]) {
      expect(manaKind(c), c.name).toBe("lasting");
      expect(lastingSource(c, ["ramp"]), c.name).toBe(true);
    }
    // Paying {4} to untap it makes no mana: mana once, but a real turn of acceleration (T-152).
    expect(manaKind(vault as CompactCard)).toBe("burst");
    expect(cleanRoles(["ramp"], false, vault)).toEqual(["ramp"]);
  });

  it("CR 605.1a, 111.10a: Runaway Steam-Kin taps its own counters for mana; Storm-Kiln Artist makes Treasure", () => {
    const [kin, artist] = cards(["Runaway Steam-Kin", "Storm-Kiln Artist"]);
    // Its {R}{R}{R} comes back every few red spells, from the card itself: a lasting source.
    expect(cleanRoles(["ramp"], false, kin)).toEqual(["ramp"]);
    // A Treasure per instant or sorcery is spent once, like Smothering Tithe's.
    expect(cleanRoles(["ramp"], false, artist)).toEqual([]);
  });

  it("a land searcher that keeps ramp is not a tutor; removal that gives a land is neither", () => {
    const [bauble, path] = cards(["Wayfarer's Bauble", "Path to Exile"]);
    expect(cleanRoles(["ramp", "tutor"], false, bauble)).toEqual(["ramp"]);
    expect(cleanRoles(["ramp", "tutor", "removal"], false, path)).toEqual(["removal"]);
  });
});

describe("T-152: repeating Treasure makers, monoliths and how soon a source makes mana", () => {
  it("CR 111.10a, 605.1a: a card the goldfish plays as a Treasure every turn is lasting ramp (Smothering Tithe, Tireless Provisioner, Black Market Connections)", () => {
    for (const c of cards(["Smothering Tithe", "Tireless Provisioner", "Black Market Connections"])) {
      expect(manaKind(c), c.name).toBe("lasting");
      expect(cleanRoles(["ramp", "draw"], false, c), c.name).toEqual(["ramp", "draw"]);
      expect(lastingSource(c, ["ramp"]), c.name).toBe(true);
    }
  });

  it("CR 111.10a: Treasure made once, or a land's mana turned into a Treasure, is no ramp (Galazeth Prismari, Bootleggers' Stash)", () => {
    for (const c of cards(["Galazeth Prismari", "Bootleggers' Stash"])) {
      expect(manaKind(c), c.name).toBe("burst");
      expect(cleanRoles(["ramp"], false, c), c.name).toEqual([]);
    }
  });

  it("a rock that does not untap (Grim and Basalt Monolith, Mana Vault) keeps the ramp role but is no lasting source", () => {
    for (const c of cards(["Grim Monolith", "Basalt Monolith", "Mana Vault"])) {
      expect(manaKind(c), c.name).toBe("burst");
      expect(nonUntappingRock(c), c.name).toBe(true);
      expect(cleanRoles(["ramp", "draw"], false, c), c.name).toEqual(["ramp", "draw"]);
      expect(lastingSource(c, ["ramp"]), c.name).toBe(false);
    }
    for (const c of cards(["Lotus Petal", "Sol Ring", "Dark Ritual"]))
      expect(nonUntappingRock(c), c.name).toBe(false);
  });

  it("CR 302.6, 614.1d: an untapped rock or land is quicker than a dork or a rock that enters tapped; a mox the goldfish cannot play is 0", () => {
    const pace = (n: string): number => manaPace(cards([n])[0] as CompactCard);
    expect(pace("Talisman of Dominance")).toBe(2);
    expect(pace("Sol Ring")).toBe(2);
    expect(pace("Nature's Lore")).toBe(2);
    // CR 302.6: a creature can't tap for mana the turn it comes under your control.
    expect(pace("Birds of Paradise")).toBe(1);
    // CR 614.1d: "This artifact enters tapped."
    expect(pace("Fire Diamond")).toBe(1);
    // Cultivate's land enters tapped.
    expect(pace("Cultivate")).toBe(1);
    expect(pace("Smothering Tithe")).toBe(1);
    for (const n of ["Chrome Mox", "Mana Echoes", "Priest of Titania", "Mana Vault", "Sun Titan"])
      expect(pace(n), n).toBe(0);
  });
});
