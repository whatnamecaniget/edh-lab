/**
 * A fixed, hand-made Simic (G/U) Commander deck in Scryfall shape for throughput benchmarks and smoke tests
 * of the goldfish simulator: 36 lands (basics, untapped duals, 3 tapped lands, 2 fetch lands), 10 mana
 * rocks and dorks, 6 land-ramp spells, 8 draw spells, 30 creatures, 7 other spells and a 2-card win combo
 * (`syntheticBenchCombos`). Card names and Oracle text follow real cards so the text profiles are realistic;
 * oracle ids are made up (`bench-…`), so no hand model applies. The two combo pieces are invented.
 */
import type { CompactCard } from "../card.ts";
import type { CommanderDeckInput } from "../deck.ts";
import type { ComboInput } from "../rank/types.ts";
import { parseManaCost } from "./cost.ts";

interface Spec {
  name: string;
  type: string;
  mc?: string;
  text?: string;
  ci?: string;
  pow?: string;
  kw?: string[];
}

const oidOf = (name: string): string => `bench-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

function card(spec: Spec): CompactCard {
  const mc = spec.mc ?? "";
  const c: CompactCard = {
    oid: oidOf(spec.name),
    name: spec.name,
    layout: "normal",
    mc,
    mv: parseManaCost(mc).mv,
    type: spec.type,
    text: spec.text ?? "",
    ci: spec.ci ?? "",
    colors: spec.ci ?? "",
    kw: spec.kw ?? [],
    leg: { commander: "legal" },
    eur: null,
    img: "",
    set: "bench",
  };
  if (spec.pow !== undefined) c.pow = spec.pow;
  return c;
}

const land = (name: string, text: string, type = "Land", ci = "GU"): Spec => ({ name, type, text, ci });
const creature = (name: string, mc: string, pow: number, ci: string, kw: string[] = []): Spec => ({
  name,
  type: "Creature — Beast",
  mc,
  pow: String(pow),
  ci,
  kw,
  text: kw.join(", "),
});

const GU = "{T}: Add {G} or {U}.";
const ENGINE = "Bench Engine";
const PAYOFF = "Bench Payoff";

const COMMANDER: Spec = {
  name: "Aesi, Tyrant of Gyre Strait",
  type: "Legendary Creature — Serpent",
  mc: "{4}{G}{U}{U}",
  ci: "GU",
  pow: "5",
  text: "You may play an additional land on each of your turns.\nLandfall — Whenever a land you control enters, you may draw a card.",
};

/** [spec, copies] for the 99. */
const LIST: readonly (readonly [Spec, number])[] = [
  // 36 lands
  [land("Forest", "({T}: Add {G}.)", "Basic Land — Forest", "G"), 12],
  [land("Island", "({T}: Add {U}.)", "Basic Land — Island", "U"), 11],
  [
    land(
      "Breeding Pool",
      "({T}: Add {G} or {U}.)\nAs this land enters, you may pay 2 life. If you don't, it enters tapped.",
      "Land — Forest Island",
    ),
    1,
  ],
  [land("Hinterland Harbor", `This land enters tapped unless you control a Forest or an Island.\n${GU}`), 1],
  [land("Yavimaya Coast", "{T}: Add {C}.\n{T}: Add {G} or {U}. This land deals 1 damage to you."), 1],
  [land("Command Tower", "{T}: Add one mana of any color in your commander's color identity."), 1],
  [land("Reliquary Tower", "You have no maximum hand size.\n{T}: Add {C}.", "Land", ""), 1],
  [
    land("Botanical Sanctum", `This land enters tapped unless you control two or fewer other lands.\n${GU}`),
    1,
  ],
  [
    land("Dreamroot Cascade", `This land enters tapped unless you control two or more other lands.\n${GU}`),
    1,
  ],
  [land("Simic Guildgate", `This land enters tapped.\n${GU}`, "Land — Gate"), 1],
  [land("Thornwood Falls", `This land enters tapped.\nWhen this land enters, you gain 1 life.\n${GU}`), 1],
  [land("Temple of Mystery", `This land enters tapped.\nWhen this land enters, scry 1.\n${GU}`), 1],
  [
    land(
      "Misty Rainforest",
      "{T}, Pay 1 life, Sacrifice this land: Search your library for a Forest or Island card, put it onto the battlefield, then shuffle.",
      "Land",
      "",
    ),
    1,
  ],
  [
    land(
      "Evolving Wilds",
      "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
      "Land",
      "",
    ),
    1,
  ],
  [
    land("Exotic Orchard", "{T}: Add one mana of any color that a land an opponent controls could produce."),
    1,
  ],
  // 10 rocks and dorks
  [{ name: "Sol Ring", type: "Artifact", mc: "{1}", text: "{T}: Add {C}{C}." }, 1],
  [
    {
      name: "Arcane Signet",
      type: "Artifact",
      mc: "{2}",
      text: "{T}: Add one mana of any color in your commander's color identity.",
    },
    1,
  ],
  [{ name: "Simic Signet", type: "Artifact", mc: "{2}", ci: "GU", text: "{1}, {T}: Add {G}{U}." }, 1],
  [
    {
      name: "Fellwar Stone",
      type: "Artifact",
      mc: "{2}",
      text: "{T}: Add one mana of any color that a land an opponent controls could produce.",
    },
    1,
  ],
  [
    {
      name: "Mind Stone",
      type: "Artifact",
      mc: "{2}",
      text: "{T}: Add {C}.\n{1}, {T}, Sacrifice this artifact: Draw a card.",
    },
    1,
  ],
  [{ ...creature("Llanowar Elves", "{G}", 1, "G"), type: "Creature — Elf Druid", text: "{T}: Add {G}." }, 1],
  [{ ...creature("Elvish Mystic", "{G}", 1, "G"), type: "Creature — Elf Druid", text: "{T}: Add {G}." }, 1],
  [{ ...creature("Fyndhorn Elves", "{G}", 1, "G"), type: "Creature — Elf Druid", text: "{T}: Add {G}." }, 1],
  [
    {
      ...creature("Birds of Paradise", "{G}", 0, "G", ["Flying"]),
      type: "Creature — Bird",
      text: "Flying\n{T}: Add one mana of any color.",
    },
    1,
  ],
  [
    {
      name: "Lotus Petal",
      type: "Artifact",
      mc: "{0}",
      text: "{T}, Sacrifice this artifact: Add one mana of any color.",
    },
    1,
  ],
  // 6 land-ramp spells
  [
    {
      name: "Cultivate",
      type: "Sorcery",
      mc: "{2}{G}",
      ci: "G",
      text: "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
    },
    1,
  ],
  [
    {
      name: "Kodama's Reach",
      type: "Sorcery — Arcane",
      mc: "{2}{G}",
      ci: "G",
      text: "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
    },
    1,
  ],
  [
    {
      name: "Rampant Growth",
      type: "Sorcery",
      mc: "{1}{G}",
      ci: "G",
      text: "Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.",
    },
    1,
  ],
  [
    {
      name: "Three Visits",
      type: "Sorcery",
      mc: "{1}{G}",
      ci: "G",
      text: "Search your library for a Forest card, put it onto the battlefield, then shuffle.",
    },
    1,
  ],
  [
    {
      name: "Nature's Lore",
      type: "Sorcery",
      mc: "{1}{G}",
      ci: "G",
      text: "Search your library for a Forest card, put that card onto the battlefield, then shuffle.",
    },
    1,
  ],
  [
    {
      name: "Farseek",
      type: "Sorcery",
      mc: "{1}{G}",
      ci: "G",
      text: "Search your library for a Plains, Island, Swamp, or Mountain card, put it onto the battlefield tapped, then shuffle.",
    },
    1,
  ],
  // 8 draw spells
  [{ name: "Harmonize", type: "Sorcery", mc: "{2}{G}{G}", ci: "G", text: "Draw three cards." }, 1],
  [{ name: "Divination", type: "Sorcery", mc: "{2}{U}", ci: "U", text: "Draw two cards." }, 1],
  [{ name: "Concentrate", type: "Sorcery", mc: "{2}{U}{U}", ci: "U", text: "Draw three cards." }, 1],
  [{ name: "Preordain", type: "Sorcery", mc: "{U}", ci: "U", text: "Scry 2, then draw a card." }, 1],
  [
    {
      name: "Brainstorm",
      type: "Instant",
      mc: "{U}",
      ci: "U",
      text: "Draw three cards, then put two cards from your hand on top of your library in any order.",
    },
    1,
  ],
  [{ name: "Opt", type: "Instant", mc: "{U}", ci: "U", text: "Scry 1.\nDraw a card." }, 1],
  [
    {
      name: "Growth Spiral",
      type: "Instant",
      mc: "{G}{U}",
      ci: "GU",
      text: "Draw a card. You may put a land card from your hand onto the battlefield.",
    },
    1,
  ],
  [
    {
      ...creature("Mulldrifter", "{4}{U}", 2, "U", ["Flying"]),
      type: "Creature — Elemental",
      text: "Flying\nWhen this creature enters, draw two cards.",
    },
    1,
  ],
  // 30 creatures
  [creature("Grizzly Bears", "{1}{G}", 2, "G"), 1],
  [creature("Runeclaw Bear", "{1}{G}", 2, "G"), 1],
  [creature("Centaur Courser", "{2}{G}", 3, "G"), 1],
  [creature("Trained Armodon", "{1}{G}{G}", 3, "G"), 1],
  [creature("Kalonian Tusker", "{G}{G}", 3, "G"), 1],
  [creature("Elvish Warrior", "{G}{G}", 2, "G"), 1],
  [creature("Rumbling Baloth", "{2}{G}{G}", 4, "G"), 1],
  [creature("Leatherback Baloth", "{G}{G}{G}", 4, "G"), 1],
  [creature("Spined Wurm", "{4}{G}", 5, "G"), 1],
  [creature("Craw Wurm", "{4}{G}{G}", 6, "G"), 1],
  [creature("Colossal Dreadmaw", "{4}{G}{G}", 6, "G", ["Trample"]), 1],
  [creature("Axebane Stag", "{6}{G}", 6, "G"), 1],
  [creature("Sentinel Spider", "{3}{G}{G}", 4, "G", ["Vigilance", "Reach"]), 1],
  [creature("Garruk's Companion", "{G}{G}", 3, "G", ["Trample", "Haste"]), 1],
  [creature("Ancient Brontodon", "{6}{G}{G}", 9, "G"), 1],
  [creature("Gigantosaurus", "{G}{G}{G}{G}{G}", 10, "G"), 1],
  [creature("Grazing Gladehart", "{2}{G}", 2, "G"), 1],
  [creature("Thragtusk", "{4}{G}", 5, "G"), 1],
  [creature("Krosan Tusker", "{5}{G}{G}", 6, "G"), 1],
  [creature("Pelakka Wurm", "{4}{G}{G}{G}", 7, "G", ["Trample"]), 1],
  [creature("Wind Drake", "{2}{U}", 2, "U", ["Flying"]), 1],
  [creature("Coral Merfolk", "{1}{U}", 2, "U"), 1],
  [creature("Horned Turtle", "{2}{U}", 1, "U"), 1],
  [creature("Air Elemental", "{3}{U}{U}", 4, "U", ["Flying"]), 1],
  [creature("Cloud Elemental", "{2}{U}", 2, "U", ["Flying"]), 1],
  [creature("Mahamoti Djinn", "{4}{U}{U}", 5, "U", ["Flying"]), 1],
  [creature("Thieving Magpie", "{2}{U}{U}", 1, "U", ["Flying"]), 1],
  [creature("Vodalian Soldiers", "{1}{U}", 1, "U"), 1],
  [creature("Zameck Guildmage", "{G}{U}", 2, "GU"), 1],
  [creature("Fathom Mage", "{2}{G}{U}", 1, "GU"), 1],
  // 7 other spells (cast as plain spells) and the 2 combo pieces
  [{ name: "Counterspell", type: "Instant", mc: "{U}{U}", ci: "U", text: "Counter target spell." }, 1],
  [
    {
      name: "Beast Within",
      type: "Instant",
      mc: "{2}{G}",
      ci: "G",
      text: "Destroy target permanent. Its controller creates a 3/3 green Beast creature token.",
    },
    1,
  ],
  [
    {
      name: "Cyclonic Rift",
      type: "Instant",
      mc: "{1}{U}",
      ci: "U",
      text: "Return target nonland permanent you don't control to its owner's hand.",
    },
    1,
  ],
  [
    {
      name: "Krosan Grip",
      type: "Instant",
      mc: "{2}{G}",
      ci: "G",
      text: "Destroy target artifact or enchantment.",
    },
    1,
  ],
  [
    {
      name: "Nature's Claim",
      type: "Instant",
      mc: "{G}",
      ci: "G",
      text: "Destroy target artifact or enchantment.",
    },
    1,
  ],
  [{ name: "Pongify", type: "Instant", mc: "{U}", ci: "U", text: "Destroy target creature." }, 1],
  [{ name: "Negate", type: "Instant", mc: "{1}{U}", ci: "U", text: "Counter target noncreature spell." }, 1],
  [{ name: ENGINE, type: "Artifact", mc: "{2}{U}", ci: "U", text: "" }, 1],
  [{ name: PAYOFF, type: "Enchantment", mc: "{3}{G}", ci: "G", text: "" }, 1],
];

/** The bench deck: one commander and 99 cards. */
export function syntheticBenchDeck(): CommanderDeckInput {
  return {
    commanders: [card(COMMANDER)],
    cards: LIST.map(([spec, qty]) => ({ card: card(spec), qty })),
  };
}

/** The bench deck's one combo: its two invented pieces win the game ("Infinite damage"). */
export function syntheticBenchCombos(): ComboInput[] {
  return [
    {
      id: "bench-combo",
      cards: [
        { name: ENGINE, oracleId: oidOf(ENGINE) },
        { name: PAYOFF, oracleId: oidOf(PAYOFF) },
      ],
      produces: ["Infinite damage"],
      identity: "GU",
    },
  ];
}
