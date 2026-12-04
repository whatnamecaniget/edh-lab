import { describe, expect, it } from "vitest";
import type { CardFace, CompactCard } from "../../src/card.ts";
import { type CardModel, HAND_MODELS } from "../../src/sim/models.ts";
import { MODELLED_ROLES, OUT_OF_SCOPE, profileCard } from "../../src/sim/profile.ts";
import { type CardProfile, MANA } from "../../src/sim/types.ts";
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

  it('CR 614.1d: "enters tapped unless" is tapped: "unless"', () => {
    expect(prof("Drowned Catacomb", U | B).land).toEqual({ colours: U | B, amount: 1, tapped: "unless" });
  });

  it("shock lands enter untapped (goldfish pays the life)", () => {
    expect(prof("Breeding Pool", G | U).land?.tapped).toBe("never");
  });

  it("CR 106.7: Command Tower, Exotic Orchard and Fellwar Stone make any colour of the deck identity", () => {
    expect(prof("Command Tower", W | U | G).land).toEqual({ colours: W | U | G, amount: 1, tapped: "never" });
    expect(prof("Exotic Orchard", B | R).land).toEqual({ colours: B | R, amount: 1, tapped: "never" });
    expect(prof("Fellwar Stone", U | R | G).mana).toEqual({
      amount: 1,
      colours: U | R | G,
      sick: false,
      once: false,
    });
    expect(prof("Path of Ancestry", W | B).land).toEqual({ colours: W | B, amount: 1, tapped: "always" });
  });

  it("CR 903.4f: commander-identity mana in a colourless deck makes no mana", () => {
    expect(prof("Command Tower", 0).land).toEqual({ colours: 0, amount: 0, tapped: "never" });
    expect(prof("Arcane Signet", 0).mana).toBeUndefined();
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

  it("Gaea's Cradle counts as one mana (scaling not modelled)", () => {
    expect(prof("Gaea's Cradle", G).land).toEqual({ colours: G, amount: 1, tapped: "never" });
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

  it("Gilded Lotus makes three of one identity colour", () => {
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
    });
  });

  it("CR 111.10a: Treasure created alongside a draw counts (Big Score: two Treasures, draw two)", () => {
    const p = prof("Big Score", R);
    expect(p.mana).toEqual({ amount: 2, colours: R, sick: false, once: true });
    expect(p.draw).toEqual({ onCast: 2, perTurn: 0 });
  });

  it("CR 605.1a: generic mana in the activation cost is netted out (Dimir Signet makes one U or B)", () => {
    expect(prof("Dimir Signet", U | B).mana).toEqual({ amount: 1, colours: U | B, sick: false, once: false });
  });

  it("CR 111.10a: a sacrifice mana ability is used once (Lotus Petal)", () => {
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
    expect(prof("Worldly Tutor", G).tutor).toEqual({ filter: "creature", to: "top" });
  });

  it("CR 701.23a: two-type tutors keep the first type (conservative)", () => {
    expect(prof("Enlightened Tutor", W).tutor).toEqual({ filter: "artifact", to: "top" });
    expect(prof("Mystical Tutor", U).tutor).toEqual({ filter: "instant", to: "top" });
  });

  it("CR 701.23a: Green Sun's Zenith and Natural Order put a creature onto the battlefield", () => {
    expect(prof("Green Sun's Zenith", G).tutor).toEqual({ filter: "creature", to: "battlefield" });
    expect(prof("Natural Order", G).tutor).toEqual({ filter: "creature", to: "battlefield" });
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
  it("30,000 profiles in < 300 ms", () => {
    const cards = FIXTURE.map((f) => ({ card: card(f.name), tags: f.tags }));
    for (let i = 0; i < 50; i++) for (const { card: c, tags } of cards) profileCard(c, WUBRG, tags); // warm-up
    const run = (): number => {
      const t0 = performance.now();
      let n = 0;
      while (n < 30_000) {
        for (const { card: c, tags } of cards) {
          profileCard(c, WUBRG, tags);
          if (++n >= 30_000) break;
        }
      }
      return performance.now() - t0;
    };
    // Best of three: other test files run in parallel workers and can steal the CPU for one run.
    const ms = Math.min(run(), run(), run());
    console.log(`profileCard: 30,000 profiles in ${ms.toFixed(0)} ms (best of 3)`);
    expect(ms).toBeLessThan(300);
  });
});
