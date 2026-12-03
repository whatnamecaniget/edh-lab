/**
 * Hand-written CompactCard fixtures in Scryfall shape, for the rules suite.
 * Oracle text and colour identity are those of the real cards; `oid` is a stable fixture id
 * (not a real Scryfall oracle_id). Legalities are filled for all 13 formats; only `commander`
 * is relied on by the tests, the others are best-effort.
 */
import type { CardFace, CompactCard, Legality } from "../../src/card.ts";

export const FORMATS = [
  "commander",
  "brawl",
  "standardbrawl",
  "oathbreaker",
  "duel",
  "paupercommander",
  "predh",
  "vintage",
  "legacy",
  "modern",
  "pioneer",
  "standard",
  "pauper",
] as const;
export type Format = (typeof FORMATS)[number];

type LegalityMap = Record<Format, Legality>;

/** Formats where every non-banned card that ever existed is legal. */
const ETERNAL: readonly Format[] = ["commander", "oathbreaker", "duel", "vintage", "legacy"];
const ETERNAL_PREDH: readonly Format[] = [...ETERNAL, "predh"];
const MODERN: readonly Format[] = [...ETERNAL, "modern"];
const ALL: readonly Format[] = FORMATS;

export function leg(legalIn: readonly Format[], overrides: Partial<LegalityMap> = {}): LegalityMap {
  const out = {} as LegalityMap;
  for (const f of FORMATS) out[f] = legalIn.includes(f) ? "legal" : "not_legal";
  return { ...out, ...overrides };
}

interface FixtureSpec {
  name: string;
  layout?: string;
  mc?: string;
  mv: number;
  type: string;
  text: string;
  ci: string;
  colors?: string;
  ind?: string;
  kw?: string[];
  leg: LegalityMap;
  faces?: CardFace[];
  pow?: string;
  tou?: string;
  loy?: string;
  gc?: boolean;
}

function slug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function card(spec: FixtureSpec): CompactCard {
  const out: CompactCard = {
    oid: `fx-${slug(spec.name)}`,
    name: spec.name,
    layout: spec.layout ?? "normal",
    mc: spec.mc ?? "",
    mv: spec.mv,
    type: spec.type,
    text: spec.text,
    ci: spec.ci,
    colors: spec.colors ?? spec.ci,
    kw: spec.kw ?? [],
    leg: spec.leg,
    eur: null,
    img: "",
    set: "",
  };
  if (spec.ind !== undefined) out.ind = spec.ind;
  if (spec.faces !== undefined) out.faces = spec.faces;
  if (spec.pow !== undefined) out.pow = spec.pow;
  if (spec.tou !== undefined) out.tou = spec.tou;
  if (spec.loy !== undefined) out.loy = spec.loy;
  if (spec.gc !== undefined) out.gc = spec.gc;
  return out;
}

const basicLand = (name: string, sub: string, sym: string, ci: string): CompactCard =>
  card({
    name,
    mv: 0,
    type: `Basic Land — ${sub}`,
    text: `({T}: Add {${sym}}.)`,
    ci,
    colors: "",
    leg: leg(ALL),
  });

// ---------------------------------------------------------------- basics and lands

export const plains = basicLand("Plains", "Plains", "W", "W");
export const island = basicLand("Island", "Island", "U", "U");
export const swamp = basicLand("Swamp", "Swamp", "B", "B");
export const mountain = basicLand("Mountain", "Mountain", "R", "R");
export const forest = basicLand("Forest", "Forest", "G", "G");

export const snowCoveredForest = card({
  name: "Snow-Covered Forest",
  mv: 0,
  type: "Basic Snow Land — Forest",
  text: "({T}: Add {G}.)",
  ci: "G",
  colors: "",
  leg: leg(ALL),
});

export const wastes = card({
  name: "Wastes",
  mv: 0,
  type: "Basic Land",
  text: "{T}: Add {C}.",
  ci: "",
  leg: leg(ALL, { predh: "not_legal" }),
});

export const commandTower = card({
  name: "Command Tower",
  mv: 0,
  type: "Land",
  text: "{T}: Add one mana of any color in your commander's color identity.",
  ci: "",
  leg: leg([
    "commander",
    "brawl",
    "standardbrawl",
    "oathbreaker",
    "duel",
    "paupercommander",
    "predh",
    "vintage",
    "legacy",
  ]),
});

export const bayou = card({
  name: "Bayou",
  mv: 0,
  type: "Land — Swamp Forest",
  text: "({T}: Add {B} or {G}.)",
  ci: "BG",
  colors: "",
  leg: leg(ETERNAL_PREDH),
});

export const breedingPool = card({
  name: "Breeding Pool",
  mv: 0,
  type: "Land — Forest Island",
  text: "({T}: Add {G} or {U}.)\nAs Breeding Pool enters, you may pay 2 life. If you don't, it enters tapped.",
  ci: "UG",
  colors: "",
  leg: leg([...MODERN, "predh", "brawl"]),
});

export const dryadArbor = card({
  name: "Dryad Arbor",
  mv: 0,
  type: "Land Creature — Forest Dryad",
  text: "(Dryad Arbor isn't a spell, it's affected by summoning sickness, and it has \"{T}: Add {G}.\")",
  ci: "G",
  colors: "G",
  ind: "G",
  pow: "1",
  tou: "1",
  leg: leg([...MODERN, "predh"]),
});

// ---------------------------------------------------------------- colourless artifacts

export const solRing = card({
  name: "Sol Ring",
  mc: "{1}",
  mv: 1,
  type: "Artifact",
  text: "{T}: Add {C}{C}.",
  ci: "",
  leg: leg(["commander", "predh", "vintage"], {
    vintage: "restricted",
    legacy: "banned",
    oathbreaker: "banned",
    duel: "banned",
  }),
});

export const arcaneSignet = card({
  name: "Arcane Signet",
  mc: "{2}",
  mv: 2,
  type: "Artifact",
  text: "{T}: Add one mana of any color in your commander's color identity.",
  ci: "",
  leg: leg(["commander", "brawl", "oathbreaker", "duel", "paupercommander", "vintage", "legacy"]),
});

export const manaCrypt = card({
  name: "Mana Crypt",
  mc: "{0}",
  mv: 0,
  type: "Artifact",
  text: "At the beginning of your upkeep, flip a coin. If you lose the flip, Mana Crypt deals 3 damage to you.\n{T}: Add {C}{C}.",
  ci: "",
  leg: leg(["vintage", "predh"], {
    commander: "banned",
    legacy: "banned",
    oathbreaker: "banned",
    duel: "banned",
    vintage: "restricted",
  }),
});

export const blackLotus = card({
  name: "Black Lotus",
  mc: "{0}",
  mv: 0,
  type: "Artifact",
  text: "{T}, Sacrifice Black Lotus: Add three mana of any one color.",
  ci: "",
  leg: leg([], {
    commander: "banned",
    oathbreaker: "banned",
    duel: "banned",
    predh: "banned",
    legacy: "banned",
    vintage: "restricted",
  }),
});

export const transguildCourier = card({
  name: "Transguild Courier",
  mc: "{4}",
  mv: 4,
  type: "Artifact Creature — Golem",
  text: "Transguild Courier is all colors.",
  ci: "WUBRG",
  colors: "WUBRG",
  pow: "3",
  tou: "3",
  leg: leg(ETERNAL_PREDH),
});

// ---------------------------------------------------------------- singleton exceptions

export const relentlessRats = card({
  name: "Relentless Rats",
  mc: "{1}{B}{B}",
  mv: 3,
  type: "Creature — Rat",
  text: "Relentless Rats gets +1/+1 for each other creature you control named Relentless Rats.\nA deck can have any number of cards named Relentless Rats.",
  ci: "B",
  pow: "2",
  tou: "2",
  leg: leg([...MODERN, "predh", "paupercommander"]),
});

export const shadowbornApostle = card({
  name: "Shadowborn Apostle",
  mc: "{B}",
  mv: 1,
  type: "Creature — Human Cleric",
  text: "A deck can have any number of cards named Shadowborn Apostle.\n{B}, Sacrifice six creatures named Shadowborn Apostle: Search your library for a Demon creature card, put it onto the battlefield, then shuffle.",
  ci: "B",
  pow: "1",
  tou: "1",
  leg: leg([...MODERN, "predh", "pauper"]),
});

export const persistentPetitioners = card({
  name: "Persistent Petitioners",
  mc: "{1}{U}",
  mv: 2,
  type: "Creature — Human Advisor",
  text: "{1}, {T}: Target player mills a card.\nTap four untapped Advisors you control: Target player mills twelve cards.\nA deck can have any number of cards named Persistent Petitioners.",
  ci: "U",
  pow: "1",
  tou: "3",
  leg: leg([...MODERN, "pioneer", "pauper", "paupercommander", "predh"]),
});

export const dragonsApproach = card({
  name: "Dragon's Approach",
  mc: "{2}{R}",
  mv: 3,
  type: "Sorcery",
  text: "Dragon's Approach deals 3 damage to each opponent. You may exile this spell and four cards named Dragon's Approach from your graveyard. If you do, search your library for a Dragon creature card, put it onto the battlefield, then shuffle.\nA deck can have any number of cards named Dragon's Approach.",
  ci: "R",
  leg: leg([...MODERN, "pioneer", "pauper", "paupercommander"]),
});

export const sevenDwarves = card({
  name: "Seven Dwarves",
  mc: "{1}{R}",
  mv: 2,
  type: "Creature — Dwarf",
  text: "This creature gets +1/+1 for each other creature named Seven Dwarves you control.\nA deck can have up to seven cards named Seven Dwarves.",
  ci: "R",
  pow: "2",
  tou: "2",
  leg: leg([...MODERN, "pioneer", "pauper", "paupercommander"]),
});

export const nazgul = card({
  name: "Nazgûl",
  mc: "{2}{B}",
  mv: 3,
  type: "Creature — Wraith Knight",
  text: "Deathtouch\nWhen this creature enters, the Ring tempts you.\nWhenever the Ring tempts you, put a +1/+1 counter on each Wraith you control.\nA deck can have up to nine cards named Nazgûl.",
  ci: "B",
  kw: ["Deathtouch"],
  pow: "1",
  tou: "2",
  leg: leg(MODERN),
});

// ---------------------------------------------------------------- commanders and partners

export const atraxa = card({
  name: "Atraxa, Praetors' Voice",
  mc: "{G}{W}{U}{B}",
  mv: 4,
  type: "Legendary Creature — Phyrexian Angel Horror",
  text: "Flying, vigilance, deathtouch, lifelink\nAt the beginning of your end step, proliferate. (Choose any number of permanents and/or players, then give each another counter of each kind already there.)",
  ci: "WUBG",
  kw: ["Flying", "Vigilance", "Deathtouch", "Lifelink", "Proliferate"],
  pow: "4",
  tou: "4",
  leg: leg([...ETERNAL, "brawl"]),
});

export const thrasios = card({
  name: "Thrasios, Triton Hero",
  mc: "{G}{U}",
  mv: 2,
  type: "Legendary Creature — Merfolk Wizard",
  text: "{4}: Scry 1, then reveal the top card of your library. If it's a land card, put it onto the battlefield tapped. Otherwise, draw a card.\nPartner (You can have two commanders if both have partner.)",
  ci: "UG",
  kw: ["Partner", "Scry"],
  pow: "1",
  tou: "3",
  leg: leg(ETERNAL),
});

export const tymna = card({
  name: "Tymna the Weaver",
  mc: "{1}{W}{B}",
  mv: 3,
  type: "Legendary Creature — Human Cleric",
  text: "Lifelink\nAt the beginning of each of your postcombat main phases, you may pay X life, where X is the number of opponents that were dealt combat damage this turn. If you do, draw X cards.\nPartner (You can have two commanders if both have partner.)",
  ci: "WB",
  kw: ["Lifelink", "Partner"],
  pow: "2",
  tou: "2",
  leg: leg(ETERNAL),
});

export const rograkh = card({
  name: "Rograkh, Son of Rohgahh",
  mc: "{0}",
  mv: 0,
  type: "Legendary Creature — Kobold Warrior",
  text: "First strike, menace, trample\nPartner (You can have two commanders if both have partner.)",
  ci: "R",
  colors: "R",
  ind: "R",
  kw: ["First strike", "Menace", "Trample", "Partner"],
  pow: "0",
  tou: "1",
  leg: leg([...ETERNAL, "pauper"]),
});

export const teveshSzat = card({
  name: "Tevesh Szat, Doom of Fools",
  mc: "{4}{B}",
  mv: 5,
  type: "Legendary Planeswalker — Szat",
  text: "+2: Create two 0/1 black Thrull creature tokens.\n+1: You may sacrifice another creature or planeswalker. If you do, draw two cards, then draw another card if the sacrificed permanent was a commander.\n−10: Gain control of all commanders. Put all commanders from the command zone onto the battlefield under your control.\nTevesh Szat, Doom of Fools can be your commander.\nPartner (You can have two commanders if both have partner.)",
  ci: "B",
  kw: ["Partner"],
  loy: "4",
  leg: leg(ETERNAL),
});

export const pir = card({
  name: "Pir, Imaginative Rascal",
  mc: "{2}{G}",
  mv: 3,
  type: "Legendary Creature — Human",
  text: "Partner with Toothy, Imaginary Friend (When this creature enters, target player may put Toothy into their hand from their library, then shuffle.)\nIf one or more counters would be put on a permanent your team controls, that many plus one of each of those kinds of counters are put on that permanent instead.",
  ci: "G",
  kw: ["Partner with", "Partner"],
  pow: "1",
  tou: "1",
  leg: leg([...ETERNAL, "predh"]),
});

export const toothy = card({
  name: "Toothy, Imaginary Friend",
  mc: "{3}{U}",
  mv: 4,
  type: "Legendary Creature — Illusion",
  text: "Partner with Pir, Imaginative Rascal (When this creature enters, target player may put Pir into their hand from their library, then shuffle.)\nWhenever you draw a card, put a +1/+1 counter on Toothy.\nWhen Toothy leaves the battlefield, draw a card for each +1/+1 counter on it.",
  ci: "U",
  kw: ["Partner with", "Partner"],
  pow: "1",
  tou: "1",
  leg: leg([...ETERNAL, "predh"]),
});

export const wilson = card({
  name: "Wilson, Refined Grizzly",
  mc: "{1}{G}",
  mv: 2,
  type: "Legendary Creature — Bear Warrior",
  text: "This spell can't be countered.\nReach, vigilance, trample\nWard {2} (Whenever this creature becomes the target of a spell or ability an opponent controls, counter it unless that player pays {2}.)\nChoose a Background (You can have a Background as a second commander.)",
  ci: "G",
  kw: ["Reach", "Vigilance", "Choose a background", "Trample", "Ward"],
  pow: "2",
  tou: "2",
  leg: leg(ETERNAL),
});

export const raisedByGiants = card({
  name: "Raised by Giants",
  mc: "{5}{G}",
  mv: 6,
  type: "Legendary Enchantment — Background",
  text: "Commander creatures you own have base power and toughness 10/10 and are Giants in addition to their other types.",
  ci: "G",
  leg: leg(ETERNAL),
});

export const wernog = card({
  name: "Wernog, Rider's Chaplain",
  mc: "{W}{B}",
  mv: 2,
  type: "Legendary Creature — Human",
  text: "When Wernog, Rider's Chaplain enters or leaves the battlefield, each opponent may investigate. Each opponent who doesn't loses 1 life. You investigate X times, where X is one plus the number of opponents who investigated this way.\nPartner—Friends forever (You can have two commanders if both have this ability.)",
  ci: "WB",
  kw: ["Investigate", "Partner"],
  pow: "1",
  tou: "2",
  leg: leg(ETERNAL),
});

export const hargilde = card({
  name: "Hargilde, Kindly Runechanter",
  mc: "{2}{W}{U}",
  mv: 4,
  type: "Legendary Creature — Human",
  text: "{T}: Add {C}{C}. Spend this mana only to cast artifact spells or activate abilities of artifacts.\nPartner—Friends forever (You can have two commanders if both have this ability.)",
  ci: "WU",
  kw: ["Partner"],
  pow: "2",
  tou: "3",
  leg: leg(ETERNAL),
});

export const tenthDoctor = card({
  name: "The Tenth Doctor",
  mc: "{3}{U}{R}",
  mv: 5,
  type: "Legendary Creature — Time Lord Doctor",
  text: "Allons-y! — Whenever you attack, exile cards from the top of your library until you exile a nonland card. Put three time counters on it. If it doesn't have suspend, it gains suspend.\nTimey-Wimey — {7}: Time travel three times. Activate only as a sorcery. (For each suspended card you own and each permanent you control with a time counter on it, you may add or remove a time counter. Then do it two more times.)",
  ci: "UR",
  kw: ["Allons-y!", "Time Travel", "Timey-Wimey"],
  pow: "3",
  tou: "5",
  leg: leg(ETERNAL),
});

export const roseTyler = card({
  name: "Rose Tyler",
  mc: "{1}{W}",
  mv: 2,
  type: "Legendary Creature — Human",
  text: "Rose Tyler gets +1/+1 for each time counter on it.\nBad Wolf — Whenever Rose Tyler attacks, put a time counter on it for each suspended card you own and each other permanent you control with a time counter on it.\nDoctor's companion (You can have two commanders if the other is the Doctor.)",
  ci: "W",
  kw: ["Bad Wolf", "Doctor's companion"],
  pow: "2",
  tou: "2",
  leg: leg(ETERNAL),
});

export const grist = card({
  name: "Grist, the Hunger Tide",
  mc: "{1}{B}{G}",
  mv: 3,
  type: "Legendary Planeswalker — Grist",
  text: "As long as Grist, the Hunger Tide isn't on the battlefield, it's a 1/1 Insect creature in addition to its other types.\n+1: Create a 1/1 black and green Insect creature token, then mill a card. If an Insect card was milled this way, put a loyalty counter on Grist and repeat this process.\n−2: You may sacrifice a creature. When you do, destroy target creature or planeswalker.\n−5: Each opponent loses life equal to the number of creature cards in your graveyard.",
  ci: "BG",
  kw: ["Mill"],
  loy: "3",
  leg: leg([...MODERN, "brawl"]),
});

export const teferiTemporalArchmage = card({
  name: "Teferi, Temporal Archmage",
  mc: "{4}{U}{U}",
  mv: 6,
  type: "Legendary Planeswalker — Teferi",
  text: '+1: Look at the top two cards of your library. Put one of them into your hand and the other on the bottom of your library.\n−1: Untap up to four target permanents.\n−10: You get an emblem with "You may activate loyalty abilities of planeswalkers you control on any player\'s turn any time you could cast an instant."\nTeferi, Temporal Archmage can be your commander.',
  ci: "U",
  loy: "5",
  leg: leg(ETERNAL),
});

export const jaceTheMindSculptor = card({
  name: "Jace, the Mind Sculptor",
  mc: "{2}{U}{U}",
  mv: 4,
  type: "Legendary Planeswalker — Jace",
  text: "+2: Look at the top card of target player's library. You may put that card on the bottom of that player's library.\n0: Draw three cards, then put two cards from your hand on top of your library in any order.\n−1: Return target creature to its owner's hand.\n−12: Exile all cards from target player's library, then that player shuffles their hand into their library.",
  ci: "U",
  loy: "3",
  leg: leg([...MODERN, "predh"]),
});

// ---------------------------------------------------------------- companions

export const lutri = card({
  name: "Lutri, the Spellchaser",
  mc: "{1}{U/R}{U/R}",
  mv: 3,
  type: "Legendary Creature — Elemental Otter",
  text: "Companion — Each nonland card in your starting deck has a different name. (If this card is your chosen companion, you may put it into your hand from outside the game for {3} as a sorcery.)\nFlash\nWhen Lutri, the Spellchaser enters, if you cast it, copy target instant or sorcery spell you control. You may choose new targets for the copy.",
  ci: "UR",
  kw: ["Companion", "Flash"],
  pow: "3",
  tou: "2",
  // Real data (data branch): Scryfall lists Lutri as legal in Commander.
  leg: leg([...ETERNAL, "modern", "pioneer"], { brawl: "banned" }),
});

export const keruga = card({
  name: "Keruga, the Macrosage",
  mc: "{3}{G/U}{G/U}",
  mv: 5,
  type: "Legendary Creature — Dinosaur Hippo",
  text: "Companion — Your starting deck contains only cards with mana value 3 or greater and land cards. (If this card is your chosen companion, you may put it into your hand from outside the game for {3} as a sorcery.)\nWhen Keruga enters, draw a card for each other permanent you control with mana value 3 or greater.",
  ci: "UG",
  kw: ["Companion"],
  pow: "5",
  tou: "4",
  leg: leg([...ETERNAL, "modern", "pioneer"]),
});

export const jegantha = card({
  name: "Jegantha, the Wellspring",
  mc: "{4}{R/G}",
  mv: 5,
  type: "Legendary Creature — Elemental Elk",
  text: "Companion — No card in your starting deck has more than one of the same mana symbol in its mana cost. (If this card is your chosen companion, you may put it into your hand from outside the game for {3} as a sorcery.)\n{T}: Add {W}{U}{B}{R}{G}. This mana can't be spent to pay generic mana costs.",
  ci: "WUBRG",
  colors: "RG",
  kw: ["Companion"],
  pow: "5",
  tou: "5",
  leg: leg([...ETERNAL, "modern", "pioneer"]),
});

// ---------------------------------------------------------------- coloured spells and creatures

export const birdsOfParadise = card({
  name: "Birds of Paradise",
  mc: "{G}",
  mv: 1,
  type: "Creature — Bird",
  text: "Flying\n{T}: Add one mana of any color.",
  ci: "G",
  kw: ["Flying"],
  pow: "0",
  tou: "1",
  leg: leg([...MODERN, "predh", "brawl"]),
});

export const manamorphose = card({
  name: "Manamorphose",
  mc: "{1}{R/G}",
  mv: 2,
  type: "Instant",
  text: "Add two mana in any combination of colors.\nDraw a card.",
  ci: "RG",
  leg: leg([...MODERN, "predh", "pauper", "paupercommander"]),
});

export const kitchenFinks = card({
  name: "Kitchen Finks",
  mc: "{1}{G/W}{G/W}",
  mv: 3,
  type: "Creature — Ouphe",
  text: "When Kitchen Finks enters, you gain 2 life.\nPersist (When this creature dies, if it had no -1/-1 counters on it, return it to the battlefield under its owner's control with a -1/-1 counter on it.)",
  ci: "WG",
  kw: ["Persist"],
  pow: "3",
  tou: "2",
  leg: leg([...MODERN, "predh"]),
});

export const gitaxianProbe = card({
  name: "Gitaxian Probe",
  mc: "{U/P}",
  mv: 1,
  type: "Sorcery",
  text: "({U/P} can be paid with either {U} or 2 life.)\nLook at target player's hand.\nDraw a card.",
  ci: "U",
  leg: leg([...ETERNAL, "predh", "pauper", "paupercommander"], {
    modern: "banned",
    pauper: "banned",
  }),
});

export const spectralProcession = card({
  name: "Spectral Procession",
  mc: "{2/W}{2/W}{2/W}",
  mv: 6,
  type: "Sorcery",
  text: "Create three 1/1 white Spirit creature tokens with flying.",
  ci: "W",
  leg: leg([...MODERN, "predh"]),
});

export const syndicOfTithes = card({
  name: "Syndic of Tithes",
  mc: "{1}{W}",
  mv: 2,
  type: "Creature — Human Cleric",
  text: "Extort (Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1 life and you gain that much life.)",
  ci: "W",
  kw: ["Extort"],
  pow: "2",
  tou: "2",
  leg: leg([...MODERN, "predh", "pauper", "paupercommander"]),
});

export const dockside = card({
  name: "Dockside Extortionist",
  mc: "{1}{R}",
  mv: 2,
  type: "Creature — Goblin Pirate",
  text: 'When Dockside Extortionist enters, create X Treasure tokens, where X is the number of artifacts and enchantments your opponents control. (Treasure tokens are artifacts with "{T}, Sacrifice this artifact: Add one mana of any color.")',
  ci: "R",
  pow: "1",
  tou: "2",
  leg: leg(["vintage", "legacy", "oathbreaker", "duel"], {
    commander: "banned",
  }),
});

export const delver = card({
  name: "Delver of Secrets // Insectile Aberration",
  layout: "transform",
  mc: "{U}",
  mv: 1,
  type: "Creature — Human Wizard // Creature — Human Insect",
  text: "At the beginning of your upkeep, look at the top card of your library. You may reveal that card. If an instant or sorcery card is revealed this way, transform Delver of Secrets.\n//\nFlying",
  ci: "U",
  kw: ["Flying", "Transform"],
  pow: "1",
  tou: "1",
  faces: [
    {
      name: "Delver of Secrets",
      mc: "{U}",
      type: "Creature — Human Wizard",
      text: "At the beginning of your upkeep, look at the top card of your library. You may reveal that card. If an instant or sorcery card is revealed this way, transform Delver of Secrets.",
      colors: "U",
    },
    {
      name: "Insectile Aberration",
      mc: "",
      type: "Creature — Human Insect",
      text: "Flying",
      colors: "U",
      ind: "U",
    },
  ],
  leg: leg([...MODERN, "pioneer", "pauper", "paupercommander", "predh"]),
});

export const brazenBorrower = card({
  name: "Brazen Borrower // Petty Theft",
  layout: "adventure",
  mc: "{1}{U}{U}",
  mv: 3,
  type: "Creature — Faerie Rogue // Instant — Adventure",
  text: "Flash\nFlying\nBrazen Borrower can block only creatures with flying.\n//\nReturn target nonland permanent an opponent controls to its owner's hand.",
  ci: "U",
  kw: ["Flash", "Flying"],
  pow: "3",
  tou: "1",
  faces: [
    {
      name: "Brazen Borrower",
      mc: "{1}{U}{U}",
      type: "Creature — Faerie Rogue",
      text: "Flash\nFlying\nBrazen Borrower can block only creatures with flying.",
    },
    {
      name: "Petty Theft",
      mc: "{1}{U}",
      type: "Instant — Adventure",
      text: "Return target nonland permanent an opponent controls to its owner's hand. (Then exile this card. You may cast the creature later from exile.)",
    },
  ],
  leg: leg([...MODERN, "pioneer", "brawl"]),
});

export const fireIce = card({
  name: "Fire // Ice",
  layout: "split",
  mc: "{1}{R} // {1}{U}",
  mv: 4,
  type: "Instant // Instant",
  text: "Fire deals 2 damage divided as you choose among one or two targets.\n//\nTap target permanent.\nDraw a card.",
  ci: "UR",
  faces: [
    {
      name: "Fire",
      mc: "{1}{R}",
      type: "Instant",
      text: "Fire deals 2 damage divided as you choose among one or two targets.",
    },
    {
      name: "Ice",
      mc: "{1}{U}",
      type: "Instant",
      text: "Tap target permanent.\nDraw a card.",
    },
  ],
  leg: leg([...MODERN, "predh", "pauper", "paupercommander"]),
});

export const rhysticStudy = card({
  name: "Rhystic Study",
  mc: "{2}{U}",
  mv: 3,
  type: "Enchantment",
  text: "Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.",
  ci: "U",
  gc: true,
  leg: leg([...ETERNAL, "predh", "paupercommander"]),
});

export const cyclonicRift = card({
  name: "Cyclonic Rift",
  mc: "{1}{U}",
  mv: 2,
  type: "Instant",
  text: 'Return target nonland permanent you don\'t control to its owner\'s hand.\nOverload {6}{U} (You may cast this spell for its overload cost. If you do, change its text by replacing all instances of "target" with "each.")',
  ci: "U",
  kw: ["Overload"],
  gc: true,
  leg: leg([...MODERN, "predh", "pauper", "paupercommander"]),
});

export const smotheringTithe = card({
  name: "Smothering Tithe",
  mc: "{3}{W}",
  mv: 4,
  type: "Enchantment",
  text: "Whenever an opponent draws a card, that player may pay {2}. If the player doesn't, you create a Treasure token. (It's an artifact with \"{T}, Sacrifice this token: Add one mana of any color.\")",
  ci: "W",
  gc: true,
  leg: leg(ETERNAL),
});

export const lightningBolt = card({
  name: "Lightning Bolt",
  mc: "{R}",
  mv: 1,
  type: "Instant",
  text: "Lightning Bolt deals 3 damage to any target.",
  ci: "R",
  leg: leg([...MODERN, "predh", "pauper", "paupercommander"]),
});

export const counterspell = card({
  name: "Counterspell",
  mc: "{U}{U}",
  mv: 2,
  type: "Instant",
  text: "Counter target spell.",
  ci: "U",
  leg: leg([...ETERNAL, "predh", "pauper", "paupercommander"]),
});

export const swordsToPlowshares = card({
  name: "Swords to Plowshares",
  mc: "{W}",
  mv: 1,
  type: "Instant",
  text: "Exile target creature. Its controller gains life equal to its power.",
  ci: "W",
  leg: leg([...ETERNAL, "predh", "pauper", "paupercommander"]),
});

export const cultivate = card({
  name: "Cultivate",
  mc: "{2}{G}",
  mv: 3,
  type: "Sorcery",
  text: "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
  ci: "G",
  leg: leg([...ETERNAL, "predh", "paupercommander", "brawl"]),
});

export const boosterTutor = card({
  name: "Booster Tutor",
  mc: "{B}",
  mv: 1,
  type: "Instant",
  text: "Open a sealed Magic: The Gathering booster pack, reveal the cards, and put one of those cards into your hand. (Remove that card from your deck before beginning a new game.)",
  ci: "B",
  leg: leg([]),
});

/** Every fixture, for table-driven checks. */
export const ALL_FIXTURES: readonly CompactCard[] = [
  plains,
  island,
  swamp,
  mountain,
  forest,
  snowCoveredForest,
  wastes,
  commandTower,
  bayou,
  breedingPool,
  dryadArbor,
  solRing,
  arcaneSignet,
  manaCrypt,
  blackLotus,
  transguildCourier,
  relentlessRats,
  shadowbornApostle,
  persistentPetitioners,
  dragonsApproach,
  sevenDwarves,
  nazgul,
  atraxa,
  thrasios,
  tymna,
  rograkh,
  teveshSzat,
  pir,
  toothy,
  wilson,
  raisedByGiants,
  wernog,
  hargilde,
  tenthDoctor,
  roseTyler,
  grist,
  teferiTemporalArchmage,
  jaceTheMindSculptor,
  lutri,
  keruga,
  jegantha,
  birdsOfParadise,
  manamorphose,
  kitchenFinks,
  gitaxianProbe,
  spectralProcession,
  syndicOfTithes,
  dockside,
  delver,
  brazenBorrower,
  fireIce,
  rhysticStudy,
  cyclonicRift,
  smotheringTithe,
  lightningBolt,
  counterspell,
  swordsToPlowshares,
  cultivate,
  boosterTutor,
];
