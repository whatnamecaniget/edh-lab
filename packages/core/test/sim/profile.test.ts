import { cpus } from "node:os";
import { describe, expect, it } from "vitest";
import type { CardFace, CompactCard } from "../../src/card.ts";
import { type CardModel, HAND_MODELS } from "../../src/sim/models.ts";
import { MODELLED_ROLES, OUT_OF_SCOPE, profileCard } from "../../src/sim/profile.ts";
import { CARD_TYPE, type CardProfile, MANA } from "../../src/sim/types.ts";
import raw from "./fixtures/real-cards.json" with { type: "json" };

/** One fixture record: real Scryfall fields from `cards.json.gz` plus the card's Tagger roles from `roles.json`. */
interface FixtureCard {
  name: string;
  oid: string;
  layout: string;
  mc: string;
  mv: number;
  type: string;
  text: string;
  ci: string;
  kw: string[];
  pow?: string;
  faces?: CardFace[];
  tags: string[];
}

const FIXTURE = raw as FixtureCard[];
const BY_NAME = new Map(FIXTURE.map((c) => [c.name, c]));

const { W, U, B, R, G, C } = MANA;
const WUBRG = W | U | B | R | G;

function fixture(name: string): FixtureCard {
  const f = BY_NAME.get(name);
  if (!f) throw new Error(`not in real-cards.json: ${name}`);
  return f;
}

/** The fixture record as a full CompactCard (fields the simulator never reads get neutral values). */
function card(name: string): CompactCard {
  const f = fixture(name);
  const c: CompactCard = {
    oid: f.oid,
    name: f.name,
    layout: f.layout,
    mc: f.mc,
    mv: f.mv,
    type: f.type,
    text: f.text,
    ci: f.ci,
    colors: f.ci,
    kw: f.kw,
    leg: { commander: "legal" },
    eur: null,
    img: "",
    set: "",
  };
  if (f.pow !== undefined) c.pow = f.pow;
  if (f.faces) c.faces = f.faces;
  return c;
}

/** Profile of a fixture card with its real roles; text only (no hand models) unless `models` is given. */
function prof(name: string, identity: number, models: Readonly<Record<string, CardModel>> = {}): CardProfile {
  return profileCard(card(name), identity, fixture(name).tags, models);
}

describe("fixture", () => {
  it("holds about 60 real cards with UUID oids and is small", () => {
    expect(FIXTURE.length).toBeGreaterThanOrEqual(55);
    for (const c of FIXTURE)
      expect(c.oid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(JSON.stringify(FIXTURE).length).toBeLessThan(100_000);
  });
});

describe("profileCard: lands", () => {
  it("CR 305.6: a basic land taps for its colour", () => {
    const p = prof("Forest", G);
    expect(p.kind).toBe("land");
    expect(p.land).toEqual({ colours: G, amount: 1, tapped: "never" });
    expect(p.source).toBe("text");
    expect(p.unmodelled).toEqual([]);
  });

  it("CR 305.6: a land with basic land types taps for those colours", () => {
    expect(prof("Breeding Pool", G | U).land).toEqual({ colours: G | U, amount: 1, tapped: "never" });
    expect(prof("Overgrown Tomb", B | G).land).toEqual({ colours: B | G, amount: 1, tapped: "never" });
  });

  it('CR 614.1d: "This land enters tapped." is always tapped', () => {
    expect(prof("Golgari Guildgate", B | G).land).toEqual({ colours: B | G, amount: 1, tapped: "always" });
    expect(prof("Temple of Mystery", G | U).land?.tapped).toBe("always");
    expect(prof("Bojuka Bog", B).land).toEqual({ colours: B, amount: 1, tapped: "always" });
  });

  it('CR 614.1d: "enters tapped unless" is tapped: "unless" with its condition', () => {
    expect(prof("Drowned Catacomb", U | B).land).toEqual({
      colours: U | B,
      amount: 1,
      tapped: "unless",
      otherLands: [1, 99],
    });
  });

  it("shock lands enter untapped (goldfish pays the life)", () => {
    expect(prof("Breeding Pool", G | U).land?.tapped).toBe("never");
  });

  it("CR 903.4: Command Tower and Path of Ancestry make any colour of the commander's identity", () => {
    expect(prof("Command Tower", W | U | G).land).toEqual({ colours: W | U | G, amount: 1, tapped: "never" });
    expect(prof("Path of Ancestry", W | B).land).toEqual({ colours: W | B, amount: 1, tapped: "always" });
  });

  it("CR 106.7: Exotic Orchard and Fellwar Stone make any identity colour (goldfish assumption)", () => {
    expect(prof("Exotic Orchard", B | R).land).toEqual({ colours: B | R, amount: 1, tapped: "never" });
    expect(prof("Fellwar Stone", U | R | G).mana).toEqual({
      amount: 1,
      colours: U | R | G,
      sick: false,
      once: false,
    });
  });

  it("CR 106.5: commander-identity mana in a colourless deck makes no mana, flagged ramp", () => {
    const tower = prof("Command Tower", 0);
    expect(tower.land).toEqual({ colours: 0, amount: 0, tapped: "never" });
    expect(tower.unmodelled).toEqual(["ramp"]);
    expect(prof("Arcane Signet", 0).mana).toBeUndefined();
    expect(prof("Arcane Signet", 0).unmodelled).toEqual(["ramp"]);
  });

  it("CR 106.1b: Ancient Tomb adds two colourless", () => {
    expect(prof("Ancient Tomb", G).land).toEqual({ colours: C, amount: 2, tapped: "never" });
  });

  it("painlands and utility lands make the union of their mana abilities", () => {
    expect(prof("Sulfurous Springs", B | R).land).toEqual({ colours: C | B | R, amount: 1, tapped: "never" });
    expect(prof("Reliquary Tower", G).land).toEqual({ colours: C, amount: 1, tapped: "never" });
    expect(prof("Myriad Landscape", G).land).toEqual({ colours: C, amount: 1, tapped: "always" });
  });

  it("CR 701.23a: Evolving Wilds fetches any basic, tapped", () => {
    const p = prof("Evolving Wilds", G | U);
    expect(p.land).toEqual({ colours: 0, amount: 0, tapped: "always", fetch: 0 });
    expect(p.unmodelled).toEqual([]);
  });

  it("CR 701.23a: Polluted Delta fetches an Island or Swamp, untapped", () => {
    expect(prof("Polluted Delta", U | B).land).toEqual({
      colours: 0,
      amount: 0,
      tapped: "never",
      fetch: U | B,
    });
    expect(prof("Prismatic Vista", W | R).land).toEqual({ colours: 0, amount: 0, tapped: "never", fetch: 0 });
    expect(prof("Fabled Passage", G).land?.tapped).toBe("always");
  });

  it("CR 614.1c: Thriving Grove makes G plus one chosen identity colour, always tapped", () => {
    expect(prof("Thriving Grove", U | G).land).toEqual({ colours: G | U, amount: 1, tapped: "always" });
    expect(prof("Thriving Grove", B | R | G).land?.colours).toBe(G | B);
    expect(prof("Thriving Grove", G).land?.colours).toBe(G);
  });

  it("CR 712.8: an MDFC with a spell front and a land back is a spell, not a land", () => {
    const p = prof("Agadeem's Awakening // Agadeem, the Undercrypt", B);
    expect(p.kind).toBe("spell");
    expect(p.land).toBeUndefined();
    expect(p.cost.mv).toBe(3);
    expect(p.unmodelled).toEqual(["recursion"]);
  });

  it("CR 712.8: double-faced lands use the front face only", () => {
    expect(prof("Hengegate Pathway // Mistgate Pathway", W | U).land).toEqual({
      colours: W,
      amount: 1,
      tapped: "never",
    });
    const abbey = prof("Westvale Abbey // Ormendahl, Profane Prince", W | B);
    expect(abbey.kind).toBe("land");
    expect(abbey.land).toEqual({ colours: C, amount: 1, tapped: "never" });
    expect(abbey.haste).toBe(false);
    expect(abbey.power).toBe(0);
  });

  it("CR 712.8: back faces of transform cards are ignored", () => {
    const p = prof("Search for Azcanta // Azcanta, the Sunken Ruin", U);
    expect(p.kind).toBe("permanent");
    expect(p.land).toBeUndefined();
    expect(p.mana).toBeUndefined();
    expect(p.unmodelled).toEqual(["draw", "ramp"]);
  });

  it('"Add … for each" mana is not modelled from text and is flagged ramp', () => {
    for (const name of ["Gaea's Cradle", "Serra's Sanctum", "Cabal Coffers"]) {
      const p = prof(name, W | B | G);
      expect(p.land, name).toEqual({ colours: 0, amount: 0, tapped: "never" });
      expect(p.unmodelled, name).toEqual(["ramp"]);
      expect(p.source, name).toBe("none");
    }
    for (const name of [
      "Priest of Titania",
      "Elvish Archdruid",
      "Gyre Sage",
      "Battle Hymn",
      "Songs of the Damned",
      "Mana Geyser",
    ]) {
      const p = prof(name, B | R | G);
      expect(p.mana, name).toBeUndefined();
      expect(p.unmodelled, name).toContain("ramp");
    }
  });

  it("CR 614.1d: lands that name themselves enter tapped (full or short name)", () => {
    expect(prof("Hall of the Bandit Lord", R).land).toEqual({ colours: C, amount: 1, tapped: "always" });
    expect(prof("Teferi's Isle", U).land).toEqual({ colours: U, amount: 2, tapped: "always" });
    expect(prof("Minas Morgul, Dark Fortress", B).land).toEqual({ colours: B, amount: 1, tapped: "always" });
    expect(prof("Boseiju, Who Endures", G).land).toEqual({ colours: G, amount: 1, tapped: "never" });
  });

  it("CR 614.1d: a fetch land that enters tapped stays tapped (Mountain Valley, Bad River, Rocky Tar Pit)", () => {
    expect(prof("Mountain Valley", R | G).land).toEqual({
      colours: 0,
      amount: 0,
      tapped: "always",
      fetch: R | G,
    });
    expect(prof("Bad River", U | B).land).toEqual({ colours: 0, amount: 0, tapped: "always", fetch: U | B });
    expect(prof("Rocky Tar Pit", B | R).land).toEqual({
      colours: 0,
      amount: 0,
      tapped: "always",
      fetch: B | R,
    });
  });

  it('CR 614.1c: snarls ("If you don\'t, this land enters tapped") are "unless", untapped with one other land', () => {
    expect(prof("Game Trail", R | G).land).toEqual({
      colours: R | G,
      amount: 1,
      tapped: "unless",
      otherLands: [1, 99],
    });
    expect(prof("Vineglimmer Snarl", G | U).land?.otherLands).toEqual([1, 99]);
    expect(prof("Necroblossom Snarl", B | G).land?.otherLands).toEqual([1, 99]);
  });

  it("CR 106.6: restricted mana is skipped; what is left is the land's mana", () => {
    expect(prof("Cavern of Souls", W | U).land).toEqual({ colours: C, amount: 1, tapped: "never" });
    expect(prof("Eldrazi Temple", G).land).toEqual({ colours: C, amount: 1, tapped: "never" });
    expect(prof("Secluded Courtyard", W).land?.colours).toBe(C);
    expect(prof("Unclaimed Territory", W).land?.colours).toBe(C);
    expect(prof("Spire of Industry", W | U).land).toEqual({ colours: C, amount: 1, tapped: "never" });
    expect(prof("Plaza of Heroes", W | U).land).toEqual({ colours: C, amount: 1, tapped: "never" });
    expect(prof("Shrine of the Forsaken Gods", G).land).toEqual({ colours: C, amount: 1, tapped: "never" });
  });

  it("CR 106.6: a land whose only mana is restricted makes none and flags ramp", () => {
    for (const name of ["Temple of the False God", "Mishra's Workshop", "Untaidake, the Cloud Keeper"]) {
      const p = prof(name, W | U);
      expect(p.land?.amount, name).toBe(0);
      expect(p.unmodelled, name).toContain("ramp");
    }
    expect(prof("Untaidake, the Cloud Keeper", W).land?.tapped).toBe("always");
  });

  it("CR 106.6: restricted nonland mana is skipped", () => {
    expect(prof("Sceptre of Eternal Glory", W | U).mana).toEqual({
      amount: 1,
      colours: W | U,
      sick: false,
      once: false,
    });
    for (const name of ["Pyramid of the Pantheon", "Somberwald Sage", "Gwenna, Eyes of Gaea", "Geosurge"]) {
      const p = prof(name, R | G);
      expect(p.mana, name).toBeUndefined();
      expect(p.unmodelled, name).toContain("ramp");
    }
  });

  it("a land with a repeatable and a sacrifice mana ability uses only the repeatable one", () => {
    expect(prof("Crystal Vein", G).land).toEqual({ colours: C, amount: 1, tapped: "never" });
    expect(prof("Havenwood Battleground", G).land).toEqual({ colours: G, amount: 1, tapped: "always" });
    expect(prof("Ancient Spring", W | U | B).land).toEqual({ colours: U, amount: 1, tapped: "always" });
    expect(prof("Tinder Farm", R | G | W).land).toEqual({ colours: G, amount: 1, tapped: "always" });
  });

  it("bounce and sacrifice-on-entry lands make one mana of their colours and flag ramp", () => {
    const chamber = prof("Simic Growth Chamber", G | U);
    expect(chamber.land).toEqual({ colours: G | U, amount: 1, tapped: "always" });
    expect(chamber.unmodelled).toEqual(["ramp"]);
    expect(prof("Coral Atoll", U).land).toEqual({ colours: C | U, amount: 1, tapped: "always" });
    expect(prof("Coral Atoll", U).unmodelled).toEqual(["ramp"]);
    expect(prof("Lotus Field", W | G).land).toEqual({ colours: W | G, amount: 1, tapped: "always" });
    expect(prof("Lotus Field", W | G).unmodelled).toEqual(["ramp"]);
    expect(prof("Scorched Ruins", R).land).toEqual({ colours: C, amount: 1, tapped: "never" });
    expect(prof("Scorched Ruins", R).unmodelled).toEqual(["ramp"]);
  });
});

describe('profileCard: "enters tapped unless" conditions', () => {
  /** The `land` field of a fixture land: colours, amount, tapped and its condition. */
  const land = (name: string, identity: number): CardProfile["land"] => prof(name, identity).land;

  it("CR 614.1d: check lands are untapped with at least one other land (Glacial Fortress, Castle Ardenvale)", () => {
    expect(land("Glacial Fortress", W | U)).toEqual({
      colours: W | U,
      amount: 1,
      tapped: "unless",
      otherLands: [1, 99],
    });
    expect(land("Castle Ardenvale", W)?.otherLands).toEqual([1, 99]);
    expect(land("Abandoned Air Temple", W)?.otherLands).toEqual([1, 99]);
  });

  it("CR 614.1d: battle lands need two other lands (Cinder Glade, Prairie Stream, Canopy Vista)", () => {
    expect(land("Cinder Glade", R | G)).toEqual({
      colours: R | G,
      amount: 1,
      tapped: "unless",
      otherLands: [2, 99],
    });
    expect(land("Prairie Stream", W | U)?.otherLands).toEqual([2, 99]);
    expect(land("Canopy Vista", G | W)?.otherLands).toEqual([2, 99]);
  });

  it("CR 614.1d: slow lands need two other lands (Deserted Beach)", () => {
    expect(land("Deserted Beach", W | U)).toEqual({
      colours: W | U,
      amount: 1,
      tapped: "unless",
      otherLands: [2, 99],
    });
  });

  it("CR 614.1d: fast lands and Starting Town are untapped with at most two other lands", () => {
    expect(land("Seachrome Coast", W | U)).toEqual({
      colours: W | U,
      amount: 1,
      tapped: "unless",
      otherLands: [0, 2],
    });
    expect(land("Concealed Courtyard", W | B)?.otherLands).toEqual([0, 2]);
    const town = land("Starting Town", W | U);
    expect(town?.tapped).toBe("unless");
    expect(town?.otherLands).toEqual([0, 2]);
    expect(town?.colours).toBe(C | W | U);
  });

  it('CR 614.1d: "If you control two or more other lands, this land enters tapped" is untapped with at most one', () => {
    expect(land("Lair of the Hydra", G)).toEqual({
      colours: G,
      amount: 1,
      tapped: "unless",
      otherLands: [0, 1],
    });
  });

  it("CR 614.1d: threshold lands need three other lands (Mystic Sanctuary, Witch's Cottage)", () => {
    expect(land("Mystic Sanctuary", U)).toEqual({
      colours: U,
      amount: 1,
      tapped: "unless",
      otherLands: [3, 99],
    });
    expect(land("Witch's Cottage", B)).toEqual({
      colours: B,
      amount: 1,
      tapped: "unless",
      otherLands: [3, 99],
    });
  });

  it("CR 614.1d: crowd lands are untapped with two or more opponents (Spectator Seating)", () => {
    expect(land("Spectator Seating", R | W)).toEqual({
      colours: R | W,
      amount: 1,
      tapped: "unless",
      opponentsMin: 2,
    });
  });

  it("CR 614.1d: conditions a goldfish never meets are always tapped (Turbulent lands: opponents' lands)", () => {
    expect(land("Turbulent Springs", U | R)).toEqual({ colours: U | R, amount: 1, tapped: "always" });
    expect(land("Turbulent Fen", B | G)).toEqual({ colours: B | G, amount: 1, tapped: "always" });
  });

  it("CR 614.1d: conditions the profile does not track are always tapped (legendary creature, tribal reveal)", () => {
    expect(land("Minas Tirith", W)).toEqual({ colours: W, amount: 1, tapped: "always" });
    expect(land("Gilt-Leaf Palace", B | G)).toEqual({ colours: B | G, amount: 1, tapped: "always" });
    expect(land("Temple of the Dragon Queen", R | G)?.tapped).toBe("always");
  });

  it("CR 302.6: Dryad Arbor is a summoning-sick land creature: no mana the turn it enters", () => {
    const p = prof("Dryad Arbor", G);
    expect(p.kind).toBe("land");
    expect(p.land).toEqual({ colours: G, amount: 1, tapped: "always" });
  });

  it('every fixture land with tapped "unless" has exactly one condition, in range and clone-safe', () => {
    for (const f of FIXTURE) {
      const l = prof(f.name, WUBRG).land;
      if (l === undefined) continue;
      const conditions = (l.otherLands === undefined ? 0 : 1) + (l.opponentsMin === undefined ? 0 : 1);
      expect(conditions, f.name).toBe(l.tapped === "unless" ? 1 : 0);
      if (l.otherLands) {
        const [min, max] = l.otherLands;
        expect(
          Number.isInteger(min) && Number.isInteger(max) && min >= 0 && min <= max && max <= 99,
          f.name,
        ).toBe(true);
      }
      expect(JSON.parse(JSON.stringify(l)), f.name).toEqual(l);
      expect(structuredClone(l), f.name).toEqual(l);
    }
  });
});

describe("profileCard: mana sources", () => {
  it("CR 106.1b: Sol Ring adds two colourless", () => {
    const p = prof("Sol Ring", R);
    expect(p.kind).toBe("permanent");
    expect(p.mana).toEqual({ amount: 2, colours: C, sick: false, once: false });
    expect(p.source).toBe("text");
    expect(p.unmodelled).toEqual([]);
  });

  it("CR 903.4: Arcane Signet and Commander's Sphere make any identity colour", () => {
    expect(prof("Arcane Signet", W | B | G).mana).toEqual({
      amount: 1,
      colours: W | B | G,
      sick: false,
      once: false,
    });
    expect(prof("Commander's Sphere", U | R).mana?.colours).toBe(U | R);
  });

  it("Talisman of Dominance makes one U, B or C", () => {
    expect(prof("Talisman of Dominance", U | B).mana).toEqual({
      amount: 1,
      colours: U | B | C,
      sick: false,
      once: false,
    });
  });

  it("Gilded Lotus makes three mana of identity colours (stored as any mix: slightly overstated)", () => {
    expect(prof("Gilded Lotus", W | U).mana).toEqual({ amount: 3, colours: W | U, sick: false, once: false });
  });

  it("CR 302.6: Llanowar Elves is a summoning-sick mana source", () => {
    const p = prof("Llanowar Elves", G);
    expect(p.kind).toBe("creature");
    expect(p.mana).toEqual({ amount: 1, colours: G, sick: true, once: false });
    expect(p.power).toBe(1);
  });

  it("CR 302.6: Birds of Paradise is sick and makes any colour (within identity)", () => {
    expect(prof("Birds of Paradise", G | U | R).mana).toEqual({
      amount: 1,
      colours: G | U | R,
      sick: true,
      once: false,
    });
  });

  it("CR 106.1b: Dark Ritual adds BBB once", () => {
    const p = prof("Dark Ritual", B);
    expect(p.kind).toBe("spell");
    expect(p.mana).toEqual({ amount: 3, colours: B, sick: false, once: true });
    expect(prof("Cabal Ritual", B).mana).toEqual({ amount: 3, colours: B, sick: false, once: true });
  });

  it("CR 111.10a: a spell that creates a Treasure is one mana of any colour, once", () => {
    expect(prof("Strike It Rich", R | G).mana).toEqual({
      amount: 1,
      colours: R | G,
      sick: false,
      once: true,
      treasure: true,
    });
  });

  it("CR 111.10a: Treasure created alongside a draw counts (Big Score: two Treasures, net one card)", () => {
    const p = prof("Big Score", R);
    expect(p.mana).toEqual({ amount: 2, colours: R, sick: false, once: true, treasure: true });
    expect(p.draw).toEqual({ onCast: 1, perTurn: 0 });
    expect(prof("Pirate's Pillage", R).mana).toEqual({
      amount: 2,
      colours: R,
      sick: false,
      once: true,
      treasure: true,
    });
    expect(prof("Unexpected Windfall", R).mana?.amount).toBe(2);
    expect(prof("Seize the Spoils", R).mana).toEqual({
      amount: 1,
      colours: R,
      sick: false,
      once: true,
      treasure: true,
    });
  });

  it("CR 614.1d: rocks that enter tapped are sick the turn they enter", () => {
    expect(prof("Worn Powerstone", G).mana).toEqual({ amount: 2, colours: C, sick: true, once: false });
    expect(prof("Charcoal Diamond", B).mana).toEqual({ amount: 1, colours: B, sick: true, once: false });
    expect(prof("Coldsteel Heart", U | R).mana).toEqual({ amount: 1, colours: U, sick: true, once: false });
    expect(prof("Star Compass", W | G).mana).toEqual({ amount: 1, colours: W | G, sick: true, once: false });
    expect(prof("Guardian Idol", G).mana).toEqual({ amount: 1, colours: C, sick: true, once: false });
    expect(prof("Timeless Lotus", WUBRG).mana).toEqual({
      amount: 5,
      colours: WUBRG,
      sick: true,
      once: false,
    });
    expect(prof("Arc Reactor", R).mana).toEqual({ amount: 3, colours: C, sick: true, once: false });
  });

  it("Relic of Sauron makes two mana from U, B or R", () => {
    expect(prof("Relic of Sauron", U | B | R).mana).toEqual({
      amount: 2,
      colours: U | B | R,
      sick: false,
      once: false,
    });
  });

  it("Khalni Gem returns two lands: not modelled, flagged ramp", () => {
    const p = prof("Khalni Gem", G);
    expect(p.mana).toBeUndefined();
    expect(p.unmodelled).toEqual(["ramp"]);
  });

  it("CR 118.6: a nonland card with no mana cost gets no behaviour and is flagged", () => {
    const vision = prof("Ancestral Vision", U);
    expect(vision.draw).toBeUndefined();
    expect(vision.source).toBe("none");
    expect(vision.unmodelled).toEqual(["draw", "no-mana-cost"]);
    expect(prof("Lotus Bloom", U).mana).toBeUndefined();
    expect(prof("Lotus Bloom", U).unmodelled).toEqual(["no-mana-cost", "ramp"]);
    expect(prof("Profane Tutor", B).tutor).toBeUndefined();
    expect(prof("Profane Tutor", B).unmodelled).toEqual(["no-mana-cost", "tutor"]);
  });

  it("CR 605.1a: generic mana in the activation cost is netted out (Dimir Signet makes one U or B)", () => {
    expect(prof("Dimir Signet", U | B).mana).toEqual({ amount: 1, colours: U | B, sick: false, once: false });
  });

  it("CR 605.1a: a sacrifice mana ability is used once (Lotus Petal)", () => {
    expect(prof("Lotus Petal", W | U).mana).toEqual({ amount: 1, colours: W | U, sick: false, once: true });
  });

  it("Mana Vault does not untap, so it is used once", () => {
    expect(prof("Mana Vault", B).mana).toEqual({ amount: 3, colours: C, sick: false, once: true });
  });

  it("opponent-dependent Treasure makers are not modelled from text", () => {
    const tithe = prof("Smothering Tithe", W);
    expect(tithe.mana).toBeUndefined();
    expect(tithe.unmodelled).toEqual(["ramp"]);
    expect(prof("Dockside Extortionist", R).mana).toBeUndefined();
  });
});

describe("profileCard: ramp spells", () => {
  it("CR 701.23a: Cultivate puts one basic onto the battlefield tapped and one into hand", () => {
    const p = prof("Cultivate", G);
    expect(p.rampLands).toEqual({ battlefield: 1, tapped: true, hand: 1, types: 0 });
    expect(p.unmodelled).toEqual([]);
    expect(prof("Kodama's Reach", G).rampLands).toEqual({ battlefield: 1, tapped: true, hand: 1, types: 0 });
  });

  it("CR 701.23a: Rampant Growth puts one basic onto the battlefield tapped", () => {
    expect(prof("Rampant Growth", G).rampLands).toEqual({ battlefield: 1, tapped: true, hand: 0, types: 0 });
  });

  it("CR 701.23a: Three Visits and Nature's Lore fetch an untapped Forest", () => {
    expect(prof("Three Visits", G).rampLands).toEqual({ battlefield: 1, tapped: false, hand: 0, types: G });
    expect(prof("Nature's Lore", G).rampLands).toEqual({ battlefield: 1, tapped: false, hand: 0, types: G });
  });

  it("CR 701.23a: Farseek finds a Plains, Island, Swamp or Mountain, tapped", () => {
    expect(prof("Farseek", G | U).rampLands).toEqual({
      battlefield: 1,
      tapped: true,
      hand: 0,
      types: W | U | B | R,
    });
  });

  it("CR 701.23a: Skyshroud Claim puts two Forests onto the battlefield", () => {
    expect(prof("Skyshroud Claim", G).rampLands).toEqual({
      battlefield: 2,
      tapped: false,
      hand: 0,
      types: G,
    });
  });

  it("creature ramp: Wood Elves on entering, Sakura-Tribe Elder by its free sacrifice", () => {
    const elves = prof("Wood Elves", G);
    expect(elves.kind).toBe("creature");
    expect(elves.rampLands).toEqual({ battlefield: 1, tapped: false, hand: 0, types: G });
    expect(prof("Sakura-Tribe Elder", G).rampLands).toEqual({
      battlefield: 1,
      tapped: true,
      hand: 0,
      types: 0,
    });
  });

  it("CR 701.23a: Explosive Vegetation puts two basics onto the battlefield tapped", () => {
    expect(prof("Explosive Vegetation", G).rampLands).toEqual({
      battlefield: 2,
      tapped: true,
      hand: 0,
      types: 0,
    });
  });

  it("Harrow sacrifices a land as a cost, which is not modelled: flagged, not guessed", () => {
    const p = prof("Harrow", G);
    expect(p.rampLands).toBeUndefined();
    expect(p.unmodelled).toEqual(["ramp", "tutor"]);
  });

  it("Solemn Simulacrum ramps on entering; its death draw is flagged", () => {
    const p = prof("Solemn Simulacrum", G);
    expect(p.rampLands).toEqual({ battlefield: 1, tapped: true, hand: 0, types: 0 });
    expect(p.unmodelled).toEqual(["draw"]);
  });

  it("CR 305.2: extra land drops from static text", () => {
    expect(prof("Exploration", G).extraLandDrops).toBe(1);
    expect(prof("Azusa, Lost but Seeking", G).extraLandDrops).toBe(2);
    const oracle = prof("Oracle of Mul Daya", G);
    expect(oracle.extraLandDrops).toBe(1);
    expect(oracle.unmodelled).toEqual(["draw"]);
  });
});

describe("profileCard: draw", () => {
  it("CR 121.1: Harmonize draws 3 on cast, Divination 2, Night's Whisper 2", () => {
    expect(prof("Harmonize", G).draw).toEqual({ onCast: 3, perTurn: 0 });
    expect(prof("Divination", U).draw).toEqual({ onCast: 2, perTurn: 0 });
    expect(prof("Night's Whisper", B).draw).toEqual({ onCast: 2, perTurn: 0 });
  });

  it("CR 121.1: Brainstorm nets one card (three drawn, two put back)", () => {
    expect(prof("Brainstorm", U).draw).toEqual({ onCast: 1, perTurn: 0 });
  });

  it("CR 121.1: Preordain draws one after scrying; Faithless Looting nets zero and is flagged", () => {
    expect(prof("Preordain", U).draw).toEqual({ onCast: 1, perTurn: 0 });
    const looting = prof("Faithless Looting", R);
    expect(looting.draw).toBeUndefined();
    expect(looting.unmodelled).toEqual(["draw"]);
  });

  it("CR 601.2b: cards discarded as an additional cost are subtracted from the draw", () => {
    expect(prof("Tormenting Voice", R).draw).toEqual({ onCast: 1, perTurn: 0 });
    expect(prof("Thrill of Possibility", R).draw).toEqual({ onCast: 1, perTurn: 0 });
    expect(prof("Cathartic Reunion", R).draw).toEqual({ onCast: 1, perTurn: 0 });
    expect(prof("Seize the Spoils", R).draw).toEqual({ onCast: 1, perTurn: 0 });
    expect(prof("Pirate's Pillage", R).draw).toEqual({ onCast: 1, perTurn: 0 });
  });

  it("CR 121.1: Phyrexian Arena draws one per turn", () => {
    const p = prof("Phyrexian Arena", B);
    expect(p.draw).toEqual({ onCast: 0, perTurn: 1 });
    expect(p.unmodelled).toEqual([]);
  });

  it("Rhystic Study: no draw from text, unmodelled draw (opponent-dependent)", () => {
    const p = prof("Rhystic Study", U);
    expect(p.draw).toBeUndefined();
    expect(p.unmodelled).toContain("draw");
    expect(p.source).toBe("none");
  });

  it("opponent-dependent and optional draw engines are flagged, not guessed", () => {
    for (const name of ["Mystic Remora", "Sylvan Library", "Esper Sentinel"]) {
      const p = prof(name, W | U | G);
      expect(p.draw, name).toBeUndefined();
      expect(p.unmodelled, name).toContain("draw");
    }
  });

  it("activated draw on a mana rock is flagged (Mind Stone)", () => {
    const p = prof("Mind Stone", U);
    expect(p.mana).toEqual({ amount: 1, colours: C, sick: false, once: false });
    expect(p.unmodelled).toEqual(["draw"]);
  });
});

describe("profileCard: tutors", () => {
  it("CR 701.23a: Demonic Tutor finds any card to hand", () => {
    expect(prof("Demonic Tutor", B).tutor).toEqual({ filter: "any", to: "hand" });
  });

  it("CR 701.23a: Vampiric and Worldly Tutor put the card on top", () => {
    expect(prof("Vampiric Tutor", B).tutor).toEqual({ filter: "any", to: "top" });
    expect(prof("Worldly Tutor", G).tutor).toEqual({
      filter: "creature",
      mask: CARD_TYPE.creature,
      to: "top",
    });
  });

  it("CR 205.2a: an X-or-Y tutor masks either type", () => {
    expect(prof("Enlightened Tutor", W).tutor).toEqual({
      filter: "any",
      mask: CARD_TYPE.artifact | CARD_TYPE.enchantment,
      to: "top",
    });
    expect(prof("Mystical Tutor", U).tutor).toEqual({
      filter: "any",
      mask: CARD_TYPE.instant | CARD_TYPE.sorcery,
      to: "top",
    });
  });

  it("CR 701.23a: tutors with any qualifier are not modelled and flag tutor", () => {
    const names = [
      "Green Sun's Zenith",
      "Natural Order",
      "Chord of Calling",
      "Imperial Recruiter",
      "Spellseeker",
      "Trinket Mage",
      "Beseech the Queen",
      "Sarkhan's Triumph",
      "The Seriema",
      "Ranger-Captain of Eos",
      "Whir of Invention",
    ];
    for (const name of names) {
      const p = prof(name, WUBRG);
      expect(p.tutor, name).toBeUndefined();
      expect(p.unmodelled, name).toContain("tutor");
    }
  });

  it("land tutors are ramp, not tutors", () => {
    expect(prof("Cultivate", G).tutor).toBeUndefined();
  });
});

describe("profileCard: combat and other roles", () => {
  it("CR 208.2a: power from pow, * counts as 0", () => {
    expect(prof("Grizzly Bears", G).power).toBe(2);
    expect(prof("Tarmogoyf", G).power).toBe(0);
    expect(prof("Grizzly Bears", G).source).toBe("none");
  });

  it("CR 702.10b: haste from keywords", () => {
    const p = prof("Goblin Guide", R);
    expect(p.haste).toBe(true);
    expect(p.power).toBe(2);
    expect(prof("Grizzly Bears", G).haste).toBe(false);
  });

  it("transform creatures use the front face's power", () => {
    const p = prof("Delver of Secrets // Insectile Aberration", U);
    expect(p.kind).toBe("creature");
    expect(p.power).toBe(1);
    expect(p.haste).toBe(false);
  });

  it("Swords to Plowshares is a plain spell with removal unmodelled", () => {
    const p = prof("Swords to Plowshares", W);
    expect(p.kind).toBe("spell");
    expect(p.unmodelled).toEqual(["removal"]);
    expect(p.source).toBe("none");
  });

  it("unmodelled roles are flagged by tag, sorted and unique", () => {
    expect(prof("Wrath of God", W).unmodelled).toEqual(["boardwipe", "removal", "sweeper"]);
    expect(prof("Counterspell", U).unmodelled).toEqual(["counterspell"]);
  });

  it("the cost is the parsed mana cost of the front face", () => {
    const p = prof("Harmonize", G);
    expect(p.cost.mv).toBe(4);
    expect(p.cost.generic).toBe(2);
    expect(p.cost.pips).toEqual([G, G]);
    expect(p.oid).toBe(fixture("Harmonize").oid);
    expect(p.name).toBe("Harmonize");
  });

  it("tags never invent behaviour", () => {
    const p = profileCard(card("Grizzly Bears"), G, ["ramp", "draw", "tutor"], {});
    expect(p.mana).toBeUndefined();
    expect(p.draw).toBeUndefined();
    expect(p.tutor).toBeUndefined();
    expect(p.unmodelled).toEqual(["draw", "ramp", "tutor"]);
  });
});

describe("profileCard: false positives found by the full-pool survey", () => {
  it("CR 700.2: modes of a modal spell are choices, not effects (Kozilek's Command)", () => {
    const p = prof("Kozilek's Command", U | R);
    expect(p.draw).toBeUndefined();
    expect(p.unmodelled).toContain("draw");
  });

  it("CR 601.2b: a sacrifice as an additional cost leaves the spell unmodelled (Village Rites)", () => {
    const p = prof("Village Rites", B);
    expect(p.draw).toBeUndefined();
    expect(p.unmodelled).toEqual(["draw"]);
  });

  it("CR 121.1: conditional, replacement and wheel draws are not modelled; a later discard is netted", () => {
    expect(prof("Precognitive Perception", U).draw).toEqual({ onCast: 3, perTurn: 0 });
    expect(prof("Pyretic Charge", R).draw).toBeUndefined();
    expect(prof("Chart a Course", U | R).draw).toEqual({ onCast: 1, perTurn: 0 });
  });

  it("Mox Diamond costs a land card: not modelled, flagged ramp", () => {
    const p = prof("Mox Diamond", G);
    expect(p.mana).toBeUndefined();
    expect(p.unmodelled).toEqual(["ramp"]);
  });

  it("CR 701.23a: a random discard after the search is not a tutor", () => {
    expect(prof("Gamble", R).tutor).toBeUndefined();
  });

  it("CR 111.10a: Treasure that depends on opponents is not modelled (Visions of Ruin)", () => {
    expect(prof("Visions of Ruin", R).mana).toBeUndefined();
  });

  it("Witch Engine is used once: the opponent gains control of it", () => {
    expect(prof("Witch Engine", B).mana).toEqual({ amount: 4, colours: B, sick: true, once: true });
  });
});

describe("profileCard: hand models", () => {
  it("a HAND_MODELS entry wins: source model, fields from the model", () => {
    const p = profileCard(card("Rhystic Study"), U, fixture("Rhystic Study").tags);
    expect(p.source).toBe("model");
    expect(p.draw).toEqual({ onCast: 0, perTurn: 1 });
    expect(p.unmodelled).toEqual([]);
    expect(p.kind).toBe("permanent");
    expect(p.cost.mv).toBe(3);
  });

  it("the model's fields override text fields", () => {
    const sol = fixture("Sol Ring");
    const models: Record<string, CardModel> = {
      [sol.oid]: { note: "test", mana: { amount: 3, colours: C, sick: false, once: false }, power: 7 },
    };
    const p = profileCard(card("Sol Ring"), R, sol.tags, models);
    expect(p.source).toBe("model");
    expect(p.mana).toEqual({ amount: 3, colours: C, sick: false, once: false });
    expect(p.power).toBe(7);
    expect(p.name).toBe("Sol Ring");
    expect(p).not.toHaveProperty("note");
  });

  it("a model can set unmodelled explicitly", () => {
    const sol = fixture("Sol Ring");
    const p = profileCard(card("Sol Ring"), R, sol.tags, {
      [sol.oid]: { note: "x", unmodelled: ["custom"] },
    });
    expect(p.unmodelled).toEqual(["custom"]);
  });

  it("the seed models cover Rhystic Study, Smothering Tithe and Exploration", () => {
    for (const name of ["Rhystic Study", "Smothering Tithe", "Exploration"]) {
      const entry = HAND_MODELS[fixture(name).oid];
      expect(entry?.note, name).toBeTruthy();
      expect(prof(name, W | U | G, HAND_MODELS).source, name).toBe("model");
    }
    expect(prof("Exploration", G, HAND_MODELS).extraLandDrops).toBe(1);
    expect(prof("Smothering Tithe", W, HAND_MODELS).mana).toBeDefined();
    expect(prof("Smothering Tithe", W, HAND_MODELS).unmodelled).toEqual([]);
  });
});

describe("coverage", () => {
  const RAMP_TAGS = ["ramp", "mana-rock", "mana-dork"];

  it("every ramp, mana-rock or mana-dork card is modelled or flags ramp", () => {
    for (const models of [{}, HAND_MODELS]) {
      for (const f of FIXTURE) {
        if (!f.tags.some((t) => RAMP_TAGS.includes(t))) continue;
        const p = profileCard(card(f.name), W | U | B | R | G, f.tags, models);
        const modelled = p.land !== undefined || p.mana !== undefined || p.rampLands !== undefined;
        const extraDrops = (p.extraLandDrops ?? 0) > 0;
        expect(modelled || extraDrops || p.unmodelled.includes("ramp"), f.name).toBe(true);
      }
    }
  });

  it("every draw or card-advantage card has a draw field or flags draw", () => {
    for (const f of FIXTURE) {
      if (!f.tags.some((t) => t === "draw" || t === "card-advantage")) continue;
      const p = profileCard(card(f.name), WUBRG, f.tags, {});
      expect(p.draw !== undefined || p.unmodelled.includes("draw"), f.name).toBe(true);
    }
  });

  it("MODELLED_ROLES and OUT_OF_SCOPE are documented", () => {
    expect([...MODELLED_ROLES].sort()).toEqual([
      "card-advantage",
      "draw",
      "mana-dork",
      "mana-rock",
      "ramp",
      "tutor",
    ]);
    expect(OUT_OF_SCOPE.length).toBeGreaterThanOrEqual(10);
    for (const s of OUT_OF_SCOPE) expect(s).toMatch(/^[A-Z].*\.$/);
  });
});

describe("performance", () => {
  /** The acceptance bound, and the bound on CI or while other processes keep the CPU busy. */
  const BOUND_MS = 300;
  const RELAXED_BOUND_MS = 900;

  /** CPU time all cores have spent busy since boot, in ms. */
  const systemBusyMs = (): number =>
    cpus().reduce((s, c) => s + c.times.user + c.times.nice + c.times.sys + c.times.irq, 0);

  it("30,000 profiles in < 300 ms", () => {
    const cards = FIXTURE.map((f) => ({ card: card(f.name), tags: f.tags }));
    for (let i = 0; i < 50; i++) for (const { card: c, tags } of cards) profileCard(c, WUBRG, tags); // warm-up
    /** Wall time of one run, and CPU time other processes used meanwhile, in ms. */
    const run = (): { wall: number; others: number } => {
      const busy0 = systemBusyMs();
      const own0 = process.cpuUsage();
      const t0 = performance.now();
      let n = 0;
      while (n < 30_000) {
        for (const { card: c, tags } of cards) {
          profileCard(c, WUBRG, tags);
          if (++n >= 30_000) break;
        }
      }
      const wall = performance.now() - t0;
      const own = process.cpuUsage(own0);
      return { wall, others: systemBusyMs() - busy0 - (own.user + own.system) / 1000 };
    };
    // Best of five, so one GC pause or a busy moment does not decide the result.
    const runs = [run(), run(), run(), run(), run()];
    const best = Math.min(...runs.map((r) => r.wall));
    // Other processes busy for more than two cores on average (test files in parallel workers: about one per
    // core) slow this one down, so the bound is relaxed. Run on its own, this file sees about one core or less
    // of background work.
    const wall = runs.reduce((s, r) => s + r.wall, 0);
    const otherCores = runs.reduce((s, r) => s + r.others, 0) / wall;
    const relaxed = process.env.CI !== undefined || otherCores > 2;
    const bound = relaxed ? RELAXED_BOUND_MS : BOUND_MS;
    console.log(
      `profileCard: 30,000 profiles in ${best.toFixed(0)} ms (best of 5; other processes ${otherCores.toFixed(1)} cores; bound ${bound} ms)`,
    );
    expect(best).toBeLessThan(bound);
  }, 60_000); // five runs plus warm-up can pass the default 5 s on a loaded machine; the bound is above
});
