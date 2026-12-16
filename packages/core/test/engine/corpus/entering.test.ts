/**
 * T-183a corpus: lands (and a few other permanents) that enter tapped unless or if a condition holds, shock lands,
 * reveal lands, "as it enters, choose" and "enters tapped with counters", played through submit() with the
 * oracle-text effects runtime, as the pod table does. Every real card of each shape from the data branch
 * (cards.v2.json.gz, 2026-12-16) is played; none may open a manual window (CR 614.1c-d, 614.12). The condition is
 * checked as the land enters, before it is on the battlefield: "other lands" and "a basic land" never count it.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import {
  activate,
  answerEffect,
  board,
  cast,
  decision,
  hand,
  life,
  logCr,
  logHas,
  manuals,
  resolveAll,
  type SeatSpec,
  stackNames,
  submit,
  toPriority,
  toStep,
} from "./helpers.ts";

/** [card name, face played as the land] */
type Case = readonly [string, number];

const G = (extra: Partial<SeatSpec> = {}): SeatSpec => ({
  commander: "Kodama of the East Tree",
  basic: "Wastes",
  ...extra,
});
const W = (extra: Partial<SeatSpec> = {}): SeatSpec => ({
  commander: "Akroma, Angel of Wrath",
  basic: "Wastes",
  ...extra,
});
const N = (name: string, n: number): string[] => Array.from({ length: n }, () => name);

/** The table id of a card in a seat's hand (a modal double-faced card by either face's name). */
function inHand(s: GameState, seat: number, name: string): number {
  const c = (s.table.players[seat]?.zones.hand ?? []).find(
    (x) => x.face.name === name || name.split(" // ").includes(x.face.name),
  );
  if (!c) throw new Error(`${name} not in seat ${seat}'s hand (${hand(s, seat).join(", ")})`);
  return c.id;
}

/** Plays the land (that face) for the seat; returns the state and the land's table id. */
function play(s: GameState, seat: number, [name, face]: Case): { s: GameState; land: number } {
  const land = s.table.nextId;
  const next = submit(s, seat, { type: "playLand", card: inHand(s, seat, name), ...(face ? { face } : {}) });
  return { s: next, land };
}

const tapped = (s: GameState, id: number): boolean | undefined =>
  s.table.players.flatMap((p) => p.zones.battlefield).find((c) => c.id === id)?.tapped;

/**
 * No manual window and no entering prompt: the land entered on its own. (Its own triggers may ask: "When this land
 * enters untapped, choose one —" is a real choice.)
 */
function automatic(s: GameState): void {
  expect(manuals(s).map((d) => (d.kind === "manual" ? d.text : ""))).toEqual([]);
  expect(s.decisions.filter((d) => d.kind === "effect" && d.entering)).toEqual([]);
}

/** Plays it on a board and returns whether it entered tapped (no window, no prompt). */
function playsTapped(
  seats: readonly SeatSpec[],
  c: Case,
  seat = 0,
  opts: { ruleMode?: "strict" } = {},
): boolean {
  let s = board(seats, opts);
  if (seat !== 0) s = toStep(s, "main", seat);
  const r = play(s, seat, c);
  const after = settleChoices(r.s);
  automatic(after);
  const t = tapped(after, r.land);
  if (t === undefined) throw new Error(`${c[0]} is not on the battlefield`);
  return t;
}

const withLand = (c: Case, extra: Partial<SeatSpec> = {}) => G({ hand: [c[0]], ...extra });

/** Test-only: seat 0 is on its `n`th turn of the game (CR 103.1: turns are counted per player). */
function onTurn(s: GameState, n: number): GameState {
  if (!s.turn) throw new Error("no turn");
  return { ...s, turn: { ...s.turn, turnsTaken: { ...s.turn.turnsTaken, p0: n } } };
}

/** Answers the entering "choose a …" prompts with their first option (the choice isn't what is tested). */
function settleChoices(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 5; i++) {
    const d = s.decisions.find((x) => x.kind === "effect" && x.entering && x.prompt.type === "modes");
    if (!d) break;
    s = answerEffect(s, d, { modes: [0] });
  }
  return s;
}

// ------------------------------------------------------------------------------------------------- cases

/** "This land enters tapped unless you control a Plains or an Island." (check lands and the like) */
const CHECK: readonly (readonly [string, number, readonly string[]])[] = [
  ["Glacial Fortress", 0, ["Plains", "Island"]],
  ["Mistrise Village", 0, ["Mountain", "Forest"]],
  ["Dalkovan Encampment", 0, ["Swamp", "Mountain"]],
  ["Cori Mountain Monastery", 0, ["Plains", "Island"]],
  ["Sunpetal Grove", 0, ["Forest", "Plains"]],
  ["Kishla Village", 0, ["Island", "Swamp"]],
  ["Dragonskull Summit", 0, ["Swamp", "Mountain"]],
  ["Arena of Glory", 0, ["Mountain"]],
  ["Spymaster's Vault", 0, ["Swamp"]],
  ["Sulfur Falls", 0, ["Island", "Mountain"]],
  ["Shifting Woodland", 0, ["Forest"]],
  ["Isolated Chapel", 0, ["Plains", "Swamp"]],
  ["Drowned Catacomb", 0, ["Island", "Swamp"]],
  ["Castle Embereth", 0, ["Mountain"]],
  ["Rootbound Crag", 0, ["Mountain", "Forest"]],
  ["Castle Locthwain", 0, ["Swamp"]],
  ["Archway of Innovation", 0, ["Island"]],
  ["Monumental Henge", 0, ["Plains"]],
  ["Woodland Cemetery", 0, ["Swamp", "Forest"]],
  ["Castle Vantress", 0, ["Island"]],
  ["Clifftop Retreat", 0, ["Mountain", "Plains"]],
  ["Castle Garenbrig", 0, ["Forest"]],
  ["Great Arashin City", 0, ["Forest", "Plains"]],
  ["Castle Ardenvale", 0, ["Plains"]],
  ["Hinterland Harbor", 0, ["Forest", "Island"]],
];

/** "… unless you control two or fewer other lands." (fast lands) */
const FAST: readonly Case[] = [
  ["Concealed Courtyard", 0],
  ["Inspiring Vantage", 0],
  ["Blackcleave Cliffs", 0],
  ["Blooming Marsh", 0],
  ["Botanical Sanctum", 0],
  ["Thran Portal", 0],
  ["Razorverge Thicket", 0],
  ["Seachrome Coast", 0],
  ["Copperline Gorge", 0],
  ["Darkslick Shores", 0],
  ["Spirebluff Canal", 0],
];

/** "… unless you control two or more other lands." (slow lands) */
const SLOW: readonly Case[] = [
  ["Rockfall Vale", 0],
  ["Q Continuum", 0],
  ["Ni'Var Science Academy", 0],
  ["Stormcarved Coast", 0],
  ["Sundown Pass", 0],
  ["Shipwreck Marsh", 0],
  ["Overgrown Farmland", 0],
  ["Quark's Bar", 0],
  ["Federation Outpost", 0],
  ["The Unicomplex", 0],
  ["Shattered Sanctum", 0],
  ["Dreamroot Cascade", 0],
  ["Haunted Ridge", 0],
  ["Deserted Beach", 0],
  ["Deathcap Glade", 0],
];

/** "If you control two or more other lands, this land enters tapped." */
const IF_OTHERS: readonly Case[] = [
  ["Hall of Storm Giants", 0],
  ["Lair of the Hydra", 0],
  ["Cave of the Frost Dragon", 0],
  ["Hive of the Eye Tyrant", 0],
  ["Den of the Bugbear", 0],
];

/** "… unless you control two or more basic lands." (battle lands) */
const BATTLE: readonly Case[] = [
  ["Sodden Verdure", 0],
  ["Smoldering Marsh", 0],
  ["Vernal Fen", 0],
  ["Prairie Stream", 0],
  ["Radiant Summit", 0],
  ["Eclipsed Steppe", 0],
  ["Sunken Hollow", 0],
  ["Canopy Vista", 0],
  ["Cinder Glade", 0],
  ["Scorched Geyser", 0],
];

/** "… unless you control a basic land." (Ba Sing Se and the other Avatar lands) */
const BASIC: readonly Case[] = [
  ["Agna Qel'a", 0],
  ["Abandoned Air Temple", 0],
  ["Realm of Koh", 0],
  ["Ba Sing Se", 0],
  ["Fire Nation Palace", 0],
];

/** "… unless you control three or more other Islands." */
const TYPE_COUNT: readonly (readonly [string, number, string])[] = [
  ["Mystic Sanctuary", 0, "Island"],
  ["Idyllic Grange", 0, "Plains"],
  ["Witch's Cottage", 0, "Swamp"],
  ["Dwarven Mine", 0, "Mountain"],
  ["Gingerbread Cabin", 0, "Forest"],
];

/** "… unless you control a planeswalker." (Annexes) */
const PLANESWALKER: readonly Case[] = [
  ["Theorix Annex", 0],
  ["Stingerquill Annex", 0],
  ["Konstrari Annex", 0],
  ["Formidable Commons", 0],
  ["Innovative Commons", 0],
  ["Meticulous Commons", 0],
  ["Transformative Commons", 0],
  ["Fatehold Annex", 0],
  ["Dedicated Commons", 0],
  ["Vigorbloom Annex", 0],
];

/** "… unless you control a legendary creature." */
const LEGENDARY: readonly Case[] = [
  ["Rivendell", 0],
  ["Mines of Moria", 0],
  ["Minas Tirith", 0],
  ["Barad-dûr", 0],
  ["The Shire", 0],
  ["Chocobo Camp", 0],
];

/** "… unless you control a Mount or Vehicle." */
const MOUNT: readonly Case[] = [
  ["Reef Roads", 0],
  ["Wild Roads", 0],
  ["Rocky Roads", 0],
  ["Country Roads", 0],
  ["Foul Roads", 0],
];

/** "… unless a player has 13 or less life." */
const LIFE: readonly Case[] = [
  ["Abandoned Campground", 0],
  ["Raucous Carnival", 0],
  ["Strangled Cemetery", 0],
  ["Bleeding Woods", 0],
  ["Etched Cornfield", 0],
  ["Razortrap Gorge", 0],
  ["Murky Sewer", 0],
  ["Lakeside Shack", 0],
  ["Neglected Manor", 0],
  ["Peculiar Lighthouse", 0],
];

/** "… unless you have two or more opponents." (bond lands) */
const BOND: readonly Case[] = [
  ["Spire Garden", 0],
  ["Sea of Clouds", 0],
  ["Bountiful Promenade", 0],
  ["Undergrowth Stadium", 0],
  ["Luxury Suite", 0],
  ["Morphic Pool", 0],
  ["Spectator Seating", 0],
  ["Rejuvenating Springs", 0],
  ["Training Center", 0],
  ["Vault of Champions", 0],
];

/** "… unless your opponents control eight or more lands." */
const TURBULENT: readonly Case[] = [
  ["Turbulent Fen", 0],
  ["Turbulent Moor", 0],
  ["Turbulent Springs", 0],
  ["Turbulent Wetlands", 0],
  ["Turbulent Wilderness", 0],
  ["Turbulent Shore", 0],
  ["Turbulent Steppe", 0],
  ["Turbulent Crater", 0],
];

/** "If you were the starting player, this land enters tapped." */
const STARTING: readonly Case[] = [
  ["Rising Chicane", 0],
  ["Potential Horizon", 0],
];

/** "As this land enters, you may pay 2 life. If you don't, it enters tapped." (and 3 life) */
const SHOCK: readonly (readonly [string, number, number])[] = [
  ["Witch Enchanter // Witch-Blessed Meadow", 1, 3],
  ["Fell the Profane // Fell Mire", 1, 3],
  ["Stomping Ground", 0, 2],
  ["Steam Vents", 0, 2],
  ["Breeding Pool", 0, 2],
  ["Disciple of Freyalise // Garden of Freyalise", 1, 3],
  ["Turntimber Symbiosis // Turntimber, Serpentine Wood", 1, 3],
  ["The Black Gate", 0, 3],
  ["Blood Crypt", 0, 2],
  ["Sacred Foundry", 0, 2],
  ["Sea Gate Restoration // Sea Gate, Reborn", 1, 3],
  ["Agadeem's Awakening // Agadeem, the Undercrypt", 1, 3],
  ["Hydroelectric Specimen // Hydroelectric Laboratory", 1, 3],
  ["Razorgrass Ambush // Razorgrass Field", 1, 3],
  ["Emeria's Call // Emeria, Shattered Skyclave", 1, 3],
  ["Boggart Trawler // Boggart Bog", 1, 3],
  ["Godless Shrine", 0, 2],
  ["Shatterskull Smashing // Shatterskull, the Hammer Pass", 1, 3],
  ["Overgrown Tomb", 0, 2],
  ["Bridgeworks Battle // Tanglespan Bridgeworks", 1, 3],
  ["Sink into Stupor // Soporific Springs", 1, 3],
  ["Sundering Eruption // Volcanic Fissure", 1, 3],
  ["Hallowed Fountain", 0, 2],
  ["Pinnacle Monk // Mystic Peak", 1, 3],
  ["Temple Garden", 0, 2],
  ["Watery Grave", 0, 2],
];

/** "As this land enters, you may reveal a Forest or Island card from your hand. If you don't, …" */
const REVEAL: readonly (readonly [string, number, readonly string[]])[] = [
  ["Game Trail", 0, ["Mountain", "Forest"]],
  ["Secluded Glen", 0, ["Faerie"]],
  ["Auntie's Hovel", 0, ["Goblin"]],
  ["Vineglimmer Snarl", 0, ["Forest", "Island"]],
  ["Flamekin Village", 0, ["Elemental"]],
  ["Murmuring Bosk", 0, ["Treefolk"]],
  ["Port Town", 0, ["Plains", "Island"]],
  ["Primal Beyond", 0, ["Elemental"]],
  ["Fortified Village", 0, ["Forest", "Plains"]],
  ["Foreboding Ruins", 0, ["Swamp", "Mountain"]],
  ["Furycalm Snarl", 0, ["Mountain", "Plains"]],
  ["Frostboil Snarl", 0, ["Island", "Mountain"]],
  ["Ancient Amphitheater", 0, ["Giant"]],
  ["Necroblossom Snarl", 0, ["Swamp", "Forest"]],
  ["Gilt-Leaf Palace", 0, ["Elf"]],
  ["Wanderwine Hub", 0, ["Merfolk"]],
  ["Shineshadow Snarl", 0, ["Plains", "Swamp"]],
  ["Rustic Clachan", 0, ["Kithkin"]],
  ["Choked Estuary", 0, ["Island", "Swamp"]],
];

/** "… reveal a Dragon card … unless you revealed a Dragon card this way or you control a Dragon." / behold */
const REVEAL_OR_CONTROL: readonly (readonly [string, number, readonly string[]])[] = [
  ["Temple of the Dragon Queen", 0, ["Dragon"]],
  ["Theorist's Sanctum", 0, ["Jace"]],
  ["Fortified Beachhead", 0, ["Soldier"]],
];

/** "This land enters tapped with two charge counters on it." (lands among them) */
const TAPPED_COUNTERS: readonly (readonly [string, number, string, number])[] = [
  ["Vivid Marsh", 0, "charge", 2],
  ["Hickory Woodlot", 0, "depletion", 2],
  ["Remote Farm", 0, "depletion", 2],
  ["Vivid Creek", 0, "charge", 2],
  ["Peat Bog", 0, "depletion", 2],
  ["Vivid Grove", 0, "charge", 2],
  ["Sandstone Needle", 0, "depletion", 2],
  ["Vivid Crag", 0, "charge", 2],
  ["Vivid Meadow", 0, "charge", 2],
  ["Saprazzan Skerry", 0, "depletion", 2],
];

/** "This land enters tapped. As it enters, choose a color [other than …]." (lands among them) */
const CHOOSE_COLOUR: readonly (readonly [string, number, string | null])[] = [
  ["Citadel Gate", 0, "W"],
  ["Cliffgate", 0, "R"],
  ["Room of Refuge", 0, null],
  ["Shimmerdrift Vale", 0, null],
  ["Night Market", 0, null],
  ["Edgewall Inn", 0, null],
  ["Sunken Citadel", 0, null],
  ["Valgavoth's Lair", 0, null],
  ["Thriving Isle", 0, "U"],
  ["Thriving Bluff", 0, "R"],
  ["Thriving Grove", 0, "G"],
  ["Tarnation Vista", 0, null],
  ["Crossroads Village", 0, null],
  ["Sea Gate", 0, "U"],
  ["Thriving Moor", 0, "B"],
  ["Forsaken Crossroads", 0, null],
  ["Thriving Heath", 0, "W"],
  ["Uncharted Haven", 0, null],
  ["Big Apple, 3 a.m.", 0, null],
  ["Manor Gate", 0, "G"],
  ["Black Dragon Gate", 0, "B"],
  ["Mirage Mesa", 0, null],
];

/** "As this land enters, choose a creature type." */
const CHOOSE_TYPE: readonly Case[] = [
  ["Unclaimed Territory", 0],
  ["Secluded Courtyard", 0],
  ["Cavern of Souls", 0],
  ["Echoing Cavern", 0],
  ["Three Tree City", 0],
];

/** A card of each creature type a reveal land asks for, by type. */
const OF_TYPE: Readonly<Record<string, string>> = {
  Faerie: "Cloud of Faeries",
  Goblin: "Guttersnipe",
  Elemental: "Mulldrifter",
  Treefolk: "Scurry Oak",
  Giant: "Grave Titan",
  Elf: "Llanowar Elves",
  Merfolk: "Thassa's Oracle",
  Kithkin: "Kinscaer Sentry",
  Dragon: "Goldspan Dragon",
  Jace: "Jace, the Mind Sculptor",
  Soldier: "Mentor of the Meek",
};
const matching = (type: string): string => OF_TYPE[type] ?? type;

// ------------------------------------------------------------------------------------------------- tests

describe("corpus: conditional enters-tapped lands (CR 614.1c-d, 614.12; T-183a)", () => {
  for (const [name, face, types] of CHECK)
    it(`CR 614.12: ${name} enters tapped unless you control a ${types.join(" or a ")}; it can't count itself`, () => {
      expect(playsTapped([withLand([name, face], { battlefield: N("Wastes", 2) }), W()], [name, face])).toBe(
        true,
      );
      for (const t of types)
        expect(playsTapped([withLand([name, face], { battlefield: [t] }), W()], [name, face])).toBe(false);
    });

  for (const c of FAST)
    it(`CR 614.12: ${c[0]} (fast land) is untapped with two other lands and tapped with three`, () => {
      expect(playsTapped([withLand(c), W()], c)).toBe(false);
      expect(playsTapped([withLand(c, { battlefield: N("Wastes", 2) }), W()], c)).toBe(false);
      expect(playsTapped([withLand(c, { battlefield: N("Wastes", 3) }), W()], c)).toBe(true);
    });

  for (const c of SLOW)
    it(`CR 614.12: ${c[0]} (slow land) is tapped with one other land and untapped with two`, () => {
      expect(playsTapped([withLand(c, { battlefield: ["Wastes"] }), W()], c)).toBe(true);
      expect(playsTapped([withLand(c, { battlefield: N("Wastes", 2) }), W()], c)).toBe(false);
    });

  for (const c of IF_OTHERS)
    it(`CR 614.12: ${c[0]} enters tapped if you control two or more other lands`, () => {
      expect(playsTapped([withLand(c, { battlefield: ["Wastes"] }), W()], c)).toBe(false);
      expect(playsTapped([withLand(c, { battlefield: N("Wastes", 2) }), W()], c)).toBe(true);
    });

  for (const c of BATTLE)
    it(`CR 614.12: ${c[0]} (battle land) counts basic lands only: two basics untap it`, () => {
      const nonbasic = ["Wastes", "Command Tower", "Reliquary Tower"];
      expect(playsTapped([withLand(c, { battlefield: nonbasic }), W()], c)).toBe(true);
      expect(playsTapped([withLand(c, { battlefield: N("Wastes", 2) }), W()], c)).toBe(false);
    });

  for (const c of BASIC)
    it(`CR 614.12: ${c[0]} enters tapped unless you control a basic land`, () => {
      expect(playsTapped([withLand(c), W()], c)).toBe(true);
      expect(playsTapped([withLand(c, { battlefield: ["Command Tower"] }), W()], c)).toBe(true);
      expect(playsTapped([withLand(c, { battlefield: ["Forest"] }), W()], c)).toBe(false);
      expect(playsTapped([withLand(c, { battlefield: ["Wastes"] }), W()], c)).toBe(false);
    });

  for (const [name, face, type] of TYPE_COUNT)
    it(`CR 614.12: ${name} needs three other ${type}s (not itself)`, () => {
      const c: Case = [name, face];
      expect(playsTapped([withLand(c, { battlefield: N(type, 2) }), W()], c)).toBe(true);
      expect(playsTapped([withLand(c, { battlefield: N(type, 3) }), W()], c)).toBe(false);
    });

  for (const c of PLANESWALKER)
    it(`CR 614.12: ${c[0]} enters tapped unless you control a planeswalker`, () => {
      expect(playsTapped([withLand(c), W()], c)).toBe(true);
      expect(playsTapped([withLand(c, { battlefield: ["Elspeth, Sun's Champion"] }), W()], c)).toBe(false);
      // An opponent's planeswalker isn't yours.
      expect(playsTapped([withLand(c), W({ battlefield: ["Elspeth, Sun's Champion"] })], c)).toBe(true);
    });

  for (const c of LEGENDARY)
    it(`CR 614.12: ${c[0]} enters tapped unless you control a legendary creature`, () => {
      expect(playsTapped([withLand(c), W({ commanderOnBattlefield: true })], c)).toBe(true);
      expect(playsTapped([withLand(c, { commanderOnBattlefield: true }), W()], c)).toBe(false);
    });

  for (const c of MOUNT)
    it(`CR 614.12: ${c[0]} enters tapped unless you control a Mount or Vehicle`, () => {
      expect(playsTapped([withLand(c, { battlefield: ["Serra Angel"] }), W()], c)).toBe(true);
      expect(playsTapped([withLand(c, { battlefield: ["Smuggler's Copter"] }), W()], c)).toBe(false);
      expect(playsTapped([withLand(c, { battlefield: ["Ornery Tumblewagg"] }), W()], c)).toBe(false);
    });

  for (const c of LIFE)
    it(`CR 614.12: ${c[0]} enters tapped unless a player has 13 or less life (any player)`, () => {
      expect(playsTapped([withLand(c), W({ life: 14 })], c)).toBe(true);
      expect(playsTapped([withLand(c), W({ life: 13 })], c)).toBe(false);
      expect(playsTapped([withLand(c, { life: 13 }), W()], c)).toBe(false);
    });

  for (const c of BOND)
    it(`CR 614.12: ${c[0]} (bond land) is untapped with two opponents and tapped with one`, () => {
      expect(playsTapped([withLand(c), W()], c)).toBe(true);
      expect(playsTapped([withLand(c), W(), W()], c)).toBe(false);
    });

  for (const c of TURBULENT)
    it(`CR 614.12: ${c[0]} counts the lands of all opponents together: eight untap it`, () => {
      const four = { battlefield: N("Wastes", 4) };
      expect(playsTapped([withLand(c), W(four), W({ battlefield: N("Wastes", 3) })], c)).toBe(true);
      expect(playsTapped([withLand(c), W(four), W(four)], c)).toBe(false);
    });

  for (const c of STARTING)
    it(`CR 614.12, 103.1: ${c[0]} enters tapped for the starting player only`, () => {
      expect(playsTapped([withLand(c), W()], c)).toBe(true);
      expect(playsTapped([G(), W({ hand: [c[0]] })], c, 1)).toBe(false);
    });

  it("CR 614.12, 103.1: Desert Cenote enters tapped for the starting player; its 'colors from among cards in your hand' choice stays by hand", () => {
    const c: Case = ["Desert Cenote", 0];
    for (const [seats, seat, want] of [
      [[withLand(c), W()], 0, true],
      [[G(), W({ hand: [c[0]] })], 1, false],
    ] as const) {
      let s = board(seats);
      if (seat === 1) s = toStep(s, "main", 1);
      const r = play(s, seat, c);
      expect(manuals(r.s).map((d) => (d.kind === "manual" ? d.text : ""))).toEqual([
        expect.stringMatching(/^As ~ enters, choose up to two colors/),
      ]);
      expect(tapped(r.s, r.land)).toBe(want);
    }
  });

  it("CR 614.12, 103.1: Captivating Crossroads enters tapped during the starting player's first three turns only", () => {
    const c: Case = ["Captivating Crossroads", 0];
    expect(playsTapped([withLand(c), W()], c)).toBe(true);
    expect(playsTapped([G(), W({ hand: [c[0]] })], c, 1)).toBe(false);
    const r = play(onTurn(board([withLand(c), W()]), 4), 0, c);
    const after = settleChoices(r.s);
    automatic(after);
    expect(tapped(after, r.land)).toBe(false);
  });

  it("CR 614.12: Starting Town is untapped on your first three turns and tapped from the fourth", () => {
    const c: Case = ["Starting Town", 0];
    expect(playsTapped([withLand(c), W()], c)).toBe(false);
    expect(board([withLand(c), W()]).turn?.turnsTaken.p0).toBe(1);
    const third = play(onTurn(board([withLand(c), W()]), 3), 0, c);
    expect(tapped(third.s, third.land)).toBe(false);
    const r = play(onTurn(board([withLand(c), W()]), 4), 0, c);
    automatic(r.s);
    expect(tapped(r.s, r.land)).toBe(true);
  });

  it("CR 614.12: The Lonely Mountain enters tapped unless you control an Equipment", () => {
    const c: Case = ["The Lonely Mountain", 0];
    expect(playsTapped([withLand(c), W()], c)).toBe(true);
    expect(playsTapped([withLand(c, { battlefield: ["Swiftfoot Boots"] }), W()], c)).toBe(false);
  });

  it("CR 614.12: Argoth, Sanctum of Nature needs a legendary green creature (a white one doesn't count)", () => {
    const c: Case = ["Argoth, Sanctum of Nature", 0];
    expect(playsTapped([W({ hand: [c[0]], commanderOnBattlefield: true }), G()], c)).toBe(true);
    expect(playsTapped([withLand(c, { commanderOnBattlefield: true }), W()], c)).toBe(false);
  });

  it("CR 614.12: Taiga Stadium needs a white, blue, or black permanent", () => {
    const c: Case = ["Taiga Stadium", 0];
    expect(playsTapped([withLand(c, { battlefield: ["Llanowar Elves"] }), W()], c)).toBe(true);
    expect(playsTapped([withLand(c, { battlefield: ["Serra Angel"] }), W()], c)).toBe(false);
  });

  it("CR 614.12: a condition the engine can't read (Temple of Khonshu's Dimension) still goes to the players", () => {
    const s = play(board([withLand(["Temple of Khonshu", 0]), W()]), 0, ["Temple of Khonshu", 0]).s;
    expect(manuals(s)).toHaveLength(1);
  });
});

describe("corpus: entering choices are prompts, not manual windows (CR 614.12a; T-183a)", () => {
  for (const [name, face, n] of SHOCK)
    it(`CR 614.12a, 119.4: ${name}: pay ${n} life and it enters untapped, or don't and it enters tapped`, () => {
      const c: Case = [name, face];
      const start = board([withLand(c), W()]);
      let r = play(start, 0, c);
      expect(manuals(r.s)).toEqual([]);
      let d = decision(r.s, "effect");
      expect(d.kind === "effect" && d.prompt.type).toBe("pay");
      const paid = answerEffect(r.s, d, { yes: true });
      automatic(paid);
      expect(tapped(paid, r.land)).toBe(false);
      expect(life(paid, 0)).toBe(40 - n);
      r = play(start, 0, c);
      d = decision(r.s, "effect");
      const unpaid = answerEffect(r.s, d, { yes: false });
      automatic(unpaid);
      expect(tapped(unpaid, r.land)).toBe(true);
      expect(life(unpaid, 0)).toBe(40);
    });

  it("CR 119.4: a player with less life than the payment can't pay: the shock land enters tapped with no prompt", () => {
    const c: Case = ["Steam Vents", 0];
    expect(playsTapped([withLand(c, { life: 1 }), W()], c)).toBe(true);
  });

  for (const [name, face, types] of REVEAL)
    it(`CR 614.12a, 701.20a: ${name}: reveal a ${types.join(" or ")} card and it enters untapped; decline or have none and it enters tapped`, () => {
      const c: Case = [name, face];
      const card0 = matching(types[0] as string);
      const start = board([withLand(c, { hand: [name, card0] }), W()]);
      let r = play(start, 0, c);
      expect(manuals(r.s)).toEqual([]);
      let d = decision(r.s, "effect");
      expect(d.kind === "effect" && d.prompt.type).toBe("choose");
      const shown = inHand(r.s, 0, card0);
      expect(d.kind === "effect" && d.prompt.candidates).toEqual([shown]);
      const revealed = answerEffect(r.s, d, { chosen: [shown] });
      automatic(revealed);
      expect(tapped(revealed, r.land)).toBe(false);
      expect(logCr(revealed, "701.20a")).toBe(true);
      r = play(start, 0, c);
      d = decision(r.s, "effect");
      const declined = answerEffect(r.s, d, { chosen: [] });
      automatic(declined);
      expect(tapped(declined, r.land)).toBe(true);
      expect(playsTapped([withLand(c, { hand: [name, "Grizzly Bears"] }), W()], c)).toBe(true);
    });

  for (const [name, face, types] of REVEAL_OR_CONTROL)
    it(`CR 614.12, 701.4a: ${name} is untapped with a ${types[0]} you control, no reveal asked`, () => {
      const c: Case = [name, face];
      const t = matching(types[0] as string);
      expect(playsTapped([withLand(c, { battlefield: [t] }), W()], c)).toBe(false);
      expect(playsTapped([withLand(c), W({ battlefield: [t] })], c)).toBe(true);
      const r = play(board([withLand(c, { hand: [name, t] }), W()]), 0, c);
      const asked = settleChoices(r.s);
      const d = decision(asked, "effect");
      const revealed = settleChoices(answerEffect(asked, d, { chosen: [inHand(asked, 0, t)] }));
      automatic(revealed);
      expect(tapped(revealed, r.land)).toBe(false);
    });

  for (const [name, face, except] of CHOOSE_COLOUR)
    it(`CR 614.12: ${name} enters tapped and its colour is chosen in a prompt${except ? " (not its own)" : ""}`, () => {
      const c: Case = [name, face];
      const r = play(board([withLand(c), W()]), 0, c);
      expect(manuals(r.s)).toEqual([]);
      expect(tapped(r.s, r.land)).toBe(true);
      const d = decision(r.s, "effect");
      const options = d.kind === "effect" ? (d.prompt.options ?? []) : [];
      expect(options).toHaveLength(except ? 4 : 5);
      const i = Math.max(options.indexOf("Green"), 0);
      const s = answerEffect(r.s, d, { modes: [i] });
      expect(manuals(s)).toEqual([]);
      expect(s.decisions.filter((x) => x.kind === "effect" && x.entering)).toEqual([]);
      expect(s.permanents[String(r.land)]?.chosen?.colour).toBe(i === options.indexOf("Green") ? "G" : "W");
    });

  for (const c of CHOOSE_TYPE)
    it(`CR 614.12: ${c[0]}: the creature type is chosen in a prompt and recorded`, () => {
      const r = play(board([withLand(c, { hand: [c[0], "Llanowar Elves"] }), W()]), 0, c);
      expect(manuals(r.s)).toEqual([]);
      const d = decision(r.s, "effect");
      const options = d.kind === "effect" ? (d.prompt.options ?? []) : [];
      expect(options).toContain("Elf");
      const s = answerEffect(r.s, d, { modes: [options.indexOf("Elf")] });
      automatic(s);
      expect(s.permanents[String(r.land)]?.chosen?.creatureType).toBe("Elf");
    });

  it("CR 614.12, 614.12a: Multiversal Passage: a basic land type is chosen, then 2 life may be paid", () => {
    const c: Case = ["Multiversal Passage", 0];
    const r = play(board([withLand(c), W()]), 0, c);
    let d = decision(r.s, "effect");
    expect(d.kind === "effect" && d.prompt.options).toEqual([
      "Plains",
      "Island",
      "Swamp",
      "Mountain",
      "Forest",
    ]);
    let s = answerEffect(r.s, d, { modes: [4] });
    d = decision(s, "effect");
    expect(d.kind === "effect" && d.prompt.type).toBe("pay");
    s = answerEffect(s, d, { yes: true });
    automatic(s);
    expect(s.permanents[String(r.land)]?.chosen?.basicLandType).toBe("Forest");
    expect(tapped(s, r.land)).toBe(false);
    expect(life(s, 0)).toBe(38);
  });

  for (const [name, face, counter, n] of TAPPED_COUNTERS)
    it(`CR 614.1c, 122.6: ${name} enters tapped with ${n} ${counter} counters`, () => {
      const c: Case = [name, face];
      const r = play(board([withLand(c), W()]), 0, c);
      automatic(r.s);
      expect(tapped(r.s, r.land)).toBe(true);
      expect(r.s.table.players[0]?.zones.battlefield.find((x) => x.id === r.land)?.counters[counter]).toBe(n);
    });
});

/** Test-only: moves a card from the seat's hand to the top of its library. */
function handToLibrary(s: GameState, seat: number, name: string): GameState {
  const players = s.table.players.map((p) => {
    if (p.seat !== seat) return p;
    const i = p.zones.hand.findIndex((c) => c.face.name === name);
    if (i < 0) throw new Error(`${name} not in hand`);
    const c = p.zones.hand[i];
    if (!c) throw new Error("no card");
    return {
      ...p,
      zones: { ...p.zones, hand: p.zones.hand.filter((_, j) => j !== i), library: [c, ...p.zones.library] },
    };
  });
  return { ...s, table: { ...s.table, players } };
}

const untapAll = (s: GameState, seat: number): GameState => ({
  ...s,
  table: {
    ...s.table,
    players: s.table.players.map((p) =>
      p.seat !== seat
        ? p
        : {
            ...p,
            zones: { ...p.zones, battlefield: p.zones.battlefield.map((c) => ({ ...c, tapped: false })) },
          },
    ),
  },
});

const named = (s: GameState, seat: number, name: string): number => {
  const c = s.table.players[seat]?.zones.battlefield.find((x) => x.face.name === name);
  if (!c) throw new Error(`${name} not on seat ${seat}'s battlefield`);
  return c.id;
};

describe("corpus: entering replacements around the rest of the game (T-183a)", () => {
  it("CR 614.12a, 603.2e: Amulet of Vigor untaps a shockland whose 2 life wasn't paid (its enters event waits for the answer)", () => {
    const c: Case = ["Steam Vents", 0];
    const r = play(board([withLand(c, { battlefield: ["Amulet of Vigor"] }), W()]), 0, c);
    const unpaid = resolveAll(answerEffect(r.s, decision(r.s, "effect"), { yes: false }));
    expect(logHas(unpaid, /Amulet of Vigor triggers/)).toBe(true);
    automatic(unpaid);
    expect(tapped(unpaid, r.land)).toBe(false);
    const paid = resolveAll(answerEffect(r.s, decision(r.s, "effect"), { yes: true }));
    expect(logHas(paid, /Amulet of Vigor triggers/)).toBe(false);
  });

  it('CR 614.12, 603.2: Mystic Sanctuary\'s "enters untapped" trigger only when the condition made it enter untapped', () => {
    const c: Case = ["Mystic Sanctuary", 0];
    const three = play(board([withLand(c, { battlefield: N("Island", 3), graveyard: ["Opt"] }), W()]), 0, c);
    expect(tapped(three.s, three.land)).toBe(false);
    expect(logHas(three.s, /Mystic Sanctuary triggers/)).toBe(true);
    const two = play(board([withLand(c, { battlefield: N("Island", 2), graveyard: ["Opt"] }), W()]), 0, c);
    expect(tapped(two.s, two.land)).toBe(true);
    expect(logHas(two.s, /Mystic Sanctuary triggers/)).toBe(false);
  });

  it("CR 614.12, 608.3: Coldsteel Heart cast as a spell: tapped, its colour asked after it resolves, then it makes that colour", () => {
    let s = board([
      G({ hand: ["Coldsteel Heart", "Opt"], battlefield: N("Wastes", 2), autoPass: false }),
      W(),
    ]);
    s = resolveAll(cast(s, 0, "Coldsteel Heart"));
    expect(stackNames(s)).toEqual([]);
    expect(manuals(s)).toEqual([]);
    const heart = named(s, 0, "Coldsteel Heart");
    expect(tapped(s, heart)).toBe(true);
    const d = decision(s, "effect");
    const options = d.kind === "effect" ? (d.prompt.options ?? []) : [];
    s = answerEffect(s, d, { modes: [options.indexOf("Blue")] });
    expect(s.permanents[String(heart)]?.chosen?.colour).toBe("U");
    // The chosen colour is what it makes (CR 106.1a): Opt's {U} is paid with it.
    s = resolveAll(cast(toPriority(untapAll(s, 0), 0), 0, "Opt"));
    expect(hand(s, 0)).not.toContain("Opt");
  });

  it("CR 614.1c, 122.6: Sleep-Cursed Faerie cast as a spell enters tapped with three stun counters, no window", () => {
    let s = board([G({ hand: ["Sleep-Cursed Faerie"], battlefield: ["Island"] }), W()]);
    s = resolveAll(cast(s, 0, "Sleep-Cursed Faerie"));
    automatic(s);
    const faerie = named(s, 0, "Sleep-Cursed Faerie");
    expect(tapped(s, faerie)).toBe(true);
    expect(s.table.players[0]?.zones.battlefield.find((x) => x.id === faerie)?.counters.stun).toBe(3);
  });

  it("CR 614.12, 701.23a: Nature's Lore puts a Stomping Ground onto the battlefield: its 2 life is asked like a land drop", () => {
    let s = board([G({ hand: ["Nature's Lore", "Stomping Ground"], battlefield: N("Forest", 2) }), W()]);
    s = handToLibrary(s, 0, "Stomping Ground");
    s = resolveAll(cast(s, 0, "Nature's Lore"));
    const search = decision(s, "effect");
    expect(search.kind === "effect" && search.prompt.type).toBe("search");
    const found = search.kind === "effect" ? (search.prompt.candidates ?? []) : [];
    s = answerEffect(s, search, { chosen: found.slice(0, 1) });
    expect(manuals(s)).toEqual([]);
    const shock = decision(s, "effect");
    expect(shock.kind === "effect" && shock.prompt.type).toBe("pay");
    s = resolveAll(answerEffect(s, shock, { yes: true }));
    automatic(s);
    expect(tapped(s, named(s, 0, "Stomping Ground"))).toBe(false);
    expect(life(s, 0)).toBe(38);
  });

  it("CR 614.12: Farseek puts a Steam Vents onto the battlefield tapped: no 2 life is asked", () => {
    let s = board([G({ hand: ["Farseek", "Steam Vents"], battlefield: N("Forest", 2) }), W()]);
    s = handToLibrary(s, 0, "Steam Vents");
    s = resolveAll(cast(s, 0, "Farseek"));
    const search = decision(s, "effect");
    const found = search.kind === "effect" ? (search.prompt.candidates ?? []) : [];
    s = resolveAll(answerEffect(s, search, { chosen: found.slice(0, 1) }));
    automatic(s);
    expect(tapped(s, named(s, 0, "Steam Vents"))).toBe(true);
    expect(life(s, 0)).toBe(40);
  });

  it("CR 614.1c, 702.33: Kavu Primarch enters with four +1/+1 counters only when kicked, with no window either way", () => {
    const start = board([G({ hand: ["Kavu Primarch"], battlefield: N("Forest", 8) }), W()]);
    let s = resolveAll(cast(start, 0, "Kavu Primarch"));
    automatic(s);
    expect(
      s.table.players[0]?.zones.battlefield.find((x) => x.face.name === "Kavu Primarch")?.counters["+1/+1"],
    ).toBeUndefined();
    s = resolveAll(cast(start, 0, "Kavu Primarch", { kicked: 1 }));
    automatic(s);
    expect(
      s.table.players[0]?.zones.battlefield.find((x) => x.face.name === "Kavu Primarch")?.counters["+1/+1"],
    ).toBe(4);
  });

  it("CR 614.1d, 614.12: Thalia, Heretic Cathar taps an opponent's creature and nonbasic land as they enter, not a basic or her controller's", () => {
    let s = board([
      G({ hand: ["Command Tower", "Grizzly Bears"], battlefield: ["Forest", "Forest"], autoPass: false }),
      W({ battlefield: ["Thalia, Heretic Cathar"] }),
    ]);
    const tower = play(s, 0, ["Command Tower", 0]);
    automatic(tower.s);
    expect(tapped(tower.s, tower.land)).toBe(true);
    expect(logHas(tower.s, /Command Tower enters tapped \(Thalia, Heretic Cathar\)/)).toBe(true);
    s = resolveAll(cast(tower.s, 0, "Grizzly Bears"));
    automatic(s);
    expect(tapped(s, named(s, 0, "Grizzly Bears"))).toBe(true);
    const basic = play(board([G({ hand: ["Forest"] }), W({ battlefield: ["Thalia, Heretic Cathar"] })]), 0, [
      "Forest",
      0,
    ]);
    expect(tapped(basic.s, basic.land)).toBe(false);
    const own = play(
      board([G({ hand: ["Command Tower"], battlefield: ["Thalia, Heretic Cathar"] }), W()]),
      0,
      ["Command Tower", 0],
    );
    expect(tapped(own.s, own.land)).toBe(false);
  });

  it("CR 614.1d: Authority of the Consuls taps an opponent's creature spell as it enters (no manual window)", () => {
    let s = board([
      G({ hand: ["Grizzly Bears"], battlefield: ["Forest", "Forest"] }),
      W({ battlefield: ["Authority of the Consuls"] }),
    ]);
    s = resolveAll(cast(s, 0, "Grizzly Bears"));
    automatic(s);
    expect(tapped(s, named(s, 0, "Grizzly Bears"))).toBe(true);
  });

  it("CR 614.12: Horned Loch-Whale enters tapped when cast on an opponent's turn and untapped on yours", () => {
    const islands = N("Island", 6);
    let s = board([G({ hand: ["Horned Loch-Whale // Lagoon Breach"], battlefield: islands }), W()]);
    s = resolveAll(cast(s, 0, "Horned Loch-Whale // Lagoon Breach"));
    automatic(s);
    expect(tapped(s, named(s, 0, "Horned Loch-Whale // Lagoon Breach"))).toBe(false);
    let o = board([
      G({ hand: ["Horned Loch-Whale // Lagoon Breach"], battlefield: islands, autoPass: false }),
      W(),
    ]);
    o = toPriority(toStep(o, "main", 1), 0);
    o = resolveAll(cast(o, 0, "Horned Loch-Whale // Lagoon Breach"));
    automatic(o);
    expect(tapped(o, named(o, 0, "Horned Loch-Whale // Lagoon Breach"))).toBe(true);
  });
});

describe("corpus: permanents entering at the same time don't count each other (CR 614.12; T-183a)", () => {
  /** A 4-seat board with `spec` in `seat` (on its own main phase); the other seats W(). */
  function pod(seat: number, spec: SeatSpec): GameState {
    let s = board([0, 1, 2, 3].map((i) => (i === seat ? spec : W())));
    if (seat !== 0) s = toStep(s, "main", seat);
    return s;
  }

  /** Answers the open effect prompts (searches, looks) by taking every candidate, until none is left. */
  function takeAll(state: GameState): GameState {
    let s = state;
    for (let i = 0; i < 5; i++) {
      const d = s.decisions.find((x) => x.kind === "effect" && !x.entering);
      if (d?.kind !== "effect") break;
      s = answerEffect(s, d, { chosen: d.prompt.candidates ?? [] });
    }
    return resolveAll(s);
  }

  for (const seat of [0, 2])
    it(`CR 614.12: Skyshroud Claim finds Cinder Glade and a Forest with one basic out: Cinder Glade enters tapped (seat ${seat})`, () => {
      const spec = G({
        hand: ["Skyshroud Claim", "Cinder Glade", "Forest"],
        battlefield: ["Forest", "Command Tower", "Sol Ring"],
      });
      let s = pod(seat, spec);
      s = handToLibrary(handToLibrary(s, seat, "Cinder Glade"), seat, "Forest");
      s = takeAll(resolveAll(cast(s, seat, "Skyshroud Claim")));
      automatic(s);
      const lands = s.table.players[seat]?.zones.battlefield.map((c) => c.face.name) ?? [];
      expect(lands.filter((n) => n === "Forest")).toHaveLength(2);
      expect(tapped(s, named(s, seat, "Cinder Glade"))).toBe(true);
    });

  for (const seat of [0, 2])
    it(`CR 614.12: Lord Windgrace returns a fast land and a Forest with two other lands out: the fast land enters untapped (seat ${seat})`, () => {
      const spec = G({
        battlefield: ["Lord Windgrace", "Forest", "Forest"],
        graveyard: ["Copperline Gorge", "Forest"],
      });
      let s = pod(seat, spec);
      const grave = s.table.players[seat]?.zones.graveyard.map((c) => ({ card: c.id })) ?? [];
      expect(grave).toHaveLength(2);
      s = takeAll(resolveAll(activate(s, seat, "Lord Windgrace", 1, { targets: { t0: grave } })));
      automatic(s);
      const lands = s.table.players[seat]?.zones.battlefield.map((c) => c.face.name) ?? [];
      expect(lands.filter((n) => n === "Forest")).toHaveLength(3);
      expect(tapped(s, named(s, seat, "Copperline Gorge"))).toBe(false);
    });
});
