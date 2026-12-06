/**
 * T-090: hand-model follow-ups. Any-colour models narrow to the deck identity, a note-only model keeps the
 * text-derived flags, and the new draw models load and compile.
 */
import { describe, expect, it } from "vitest";
import { compileDeck } from "../../src/sim/compile.ts";
import { type CardModel, HAND_MODELS } from "../../src/sim/models.ts";
import { profileCard } from "../../src/sim/profile.ts";
import { resolveOptions, runGoldfish } from "../../src/sim/run.ts";
import { MANA } from "../../src/sim/types.ts";
import { landsAndFillers, simCard } from "./fixtures.ts";

const { W, U, B, R, G, C } = MANA;
const WUBRG = W | U | B | R | G;

const ANY_MANA: CardModel = {
  mana: { amount: 1, colours: WUBRG, sick: false, once: true },
  note: "Test: one mana of any colour.",
};
const ANY_LAND: CardModel = {
  land: { colours: WUBRG, amount: 1, tapped: "never" },
  note: "Test: a land that taps for any colour.",
};

describe("any-colour hand models", () => {
  const rock = simCard({ oid: "any-rock", name: "Any Rock", type: "Artifact", mc: "{2}" });
  const land = simCard({ oid: "any-land", name: "Any Land", type: "Land", ci: "" });
  const models = { "any-rock": ANY_MANA, "any-land": ANY_LAND };

  it("CR 903.4: any-colour hand model only makes colours in the deck identity", () => {
    const rockProfile = profileCard(rock, G | U, [], models);
    expect(rockProfile.mana?.colours).toBe(G | U);
    const landProfile = profileCard(land, B, [], models);
    expect(landProfile.land?.colours).toBe(B);
  });

  it("CR 903.4: a colourless identity keeps every colour, as the text profile does", () => {
    expect(profileCard(rock, 0, [], models).mana?.colours).toBe(WUBRG);
  });

  it("keeps a colourless bit that is not part of the any-colour mask", () => {
    const m = {
      "any-rock": { mana: { amount: 1, colours: WUBRG | C, sick: false, once: false }, note: "t" },
    };
    expect(profileCard(rock, R, [], m).mana?.colours).toBe(R | C);
  });

  it("leaves a model that names its colours alone, even outside the identity", () => {
    const m = { "any-rock": { mana: { amount: 4, colours: R, sick: false, once: true }, note: "t" } };
    expect(profileCard(rock, G, [], m).mana?.colours).toBe(R);
  });

  it("does not mutate the shared model", () => {
    profileCard(rock, G, [], models);
    profileCard(land, G, [], models);
    expect(ANY_MANA.mana?.colours).toBe(WUBRG);
    expect(ANY_LAND.land?.colours).toBe(WUBRG);
  });

  it("CR 903.4: the shipped Reflecting Pool and Smothering Tithe narrow through compileDeck", () => {
    const input = landsAndFillers({ lands: 36, fillerMv: 3, colours: "G" });
    const pool = simCard({
      oid: "67f43ac6-2a58-4b53-b5d7-0330e2a252e2",
      name: "Reflecting Pool",
      type: "Land",
      ci: "",
    });
    const tithe = simCard({
      oid: "153376c9-dffd-458c-8ce3-a4c8269bc4e9",
      name: "Smothering Tithe",
      type: "Enchantment",
      mc: "{3}{W}",
      ci: "W",
    });
    input.cards.push({ card: pool, qty: 1 }, { card: tithe, qty: 1 });
    const deck = compileDeck(input);
    const find = (n: string) => deck.profiles.find((p) => p.name === n);
    expect(find("Reflecting Pool")?.land?.colours).toBe(G);
    expect(find("Smothering Tithe")?.mana?.colours).toBe(G);
    expect(HAND_MODELS["67f43ac6-2a58-4b53-b5d7-0330e2a252e2"]?.land?.colours).toBe(WUBRG);
  });
});

describe("note-only hand models", () => {
  it("keeps the text-derived flags (ramp) that a behaviour model replaces", () => {
    // Khalni Gem-style text: returns lands, which the text profile flags "ramp" without behaviour.
    const gem = simCard({
      oid: "gem",
      name: "Test Gem",
      type: "Artifact",
      mc: "{4}",
      text: "When this artifact enters, return two lands you control to their owner's hand.\n{T}: Add {G}{G}.",
    });
    const plain = profileCard(gem, G, ["ramp"], {});
    expect(plain.unmodelled).toContain("ramp");
    const noteOnly = profileCard(gem, G, ["ramp"], { gem: { note: "not modelled: test" } });
    expect(noteOnly.source).toBe("model");
    expect(noteOnly.unmodelled).toEqual(plain.unmodelled);
  });

  it("keeps the text behaviour and haste, and a no-mana-cost flag", () => {
    const dork = simCard({
      oid: "dork",
      name: "Hasty Dork",
      type: "Creature — Elf",
      mc: "{G}",
      pow: "1",
      kw: ["Haste"],
      text: "Haste\n{T}: Add {G}.",
    });
    const p = profileCard(dork, G, [], { dork: { note: "not modelled: test" } });
    expect(p.haste).toBe(true);
    expect(p.mana).toEqual({ amount: 1, colours: G, sick: false, once: false });
    const free = simCard({ oid: "free", name: "Free Spell", type: "Sorcery", mc: "" });
    const f = profileCard(free, G, [], { free: { note: "not modelled: test" } });
    expect(f.unmodelled).toEqual(profileCard(free, G, [], {}).unmodelled);
    expect(f.unmodelled).toContain("no-mana-cost");
  });

  it("an explicit unmodelled list still wins, and a behaviour model still replaces the flags", () => {
    const gem = simCard({
      oid: "gem",
      name: "Test Gem",
      type: "Artifact",
      mc: "{4}",
      text: "When this artifact enters, return two lands you control to their owner's hand.\n{T}: Add {G}{G}.",
    });
    const explicit = profileCard(gem, G, ["ramp"], { gem: { note: "n", unmodelled: ["tutor"] } });
    expect(explicit.unmodelled).toEqual(["tutor"]);
    const modelled = profileCard(gem, G, ["ramp"], {
      gem: { mana: { amount: 2, colours: G, sick: false, once: false }, note: "n" },
    });
    expect(modelled.unmodelled).toEqual([]);
  });
});

/** The T-090 draw models: [oracle id, name, onCast, perTurn]. Every one is a plain number of cards. */
const DRAW_MODELS: readonly (readonly [string, string, number, number])[] = [
  ["f8b17b89-26ce-4208-874a-9e1d66514640", "Dig Through Time", 2, 0],
  ["437b2dab-15e0-4b9a-a204-58622d37a3b3", "Fact or Fiction", 3, 0],
  ["2251e34e-4ce8-4452-9dc6-d8cce8583996", "Stock Up", 2, 0],
  ["2ee08dcd-5558-45be-b619-8a550f3865ad", "Experimental Augury", 1, 0],
  ["c7aecca5-2f67-4245-ab2d-e723d8b23a67", "Expressive Iteration", 1, 0],
  ["b33d2b77-f068-4fdc-a1a8-0353a35e3973", "Tezzeret's Gambit", 2, 0],
  ["c11e84a1-dbda-429b-8cd6-fd0deaefc689", "Demand Answers", 1, 0],
  ["2962fe4c-bf48-454b-8a6b-0f8253352ae8", "Spelunking", 1, 0],
  ["5b5ef43b-13fd-4461-8d2d-18be65e9a790", "Ichor Wellspring", 1, 0],
  ["34b90d3e-f48c-41ff-b3e4-5cab7a9cd597", "Secret Rendezvous", 3, 0],
  ["8b5cffd5-5db3-4151-9275-d91387554412", "Cut a Deal", 1, 0],
  ["ecd49d85-9c8c-4cc9-9a83-072ecd433677", "Flame of Anor", 2, 0],
  ["3494a575-f68e-4e78-9f6b-142cd8a0edea", "Combustible Gearhulk", 3, 0],
  ["7b8528b0-71eb-4c9e-bed9-aa2d2e84038f", "Kozilek, Butcher of Truth", 4, 0],
  ["d26b27db-a567-4631-b4b6-7294222fbdd1", "Howling Mine", 0, 1],
  ["be74a4c1-d569-4203-b28a-3e2ac6a82990", "Dictate of Kruphix", 0, 1],
  ["38cfe4a0-6ead-435b-9f86-928205c0a52c", "Kami of the Crescent Moon", 0, 1],
  ["7194a262-5e7a-4c12-b271-2bc5e0799477", "Font of Mythos", 0, 2],
  ["922cf963-2b1b-43ad-819e-6e49133e6aae", "Spiteful Visions", 0, 1],
  ["1d60c80d-9a95-4051-bbf7-02ca51ee1be2", "Scrawling Crawler", 0, 1],
  ["0d3bebc6-662a-4cd4-ad1e-aeed0c5e04f6", "Stormfist Crusader", 0, 1],
  ["2068185c-1b50-47d0-aa3f-bf505d199428", "Dark Confidant", 0, 1],
  ["e64b184d-9746-4723-a928-d459b5c3ee6c", "Bloodgift Demon", 0, 1],
  ["6d42dff5-97ec-4768-b112-84a3584d0b87", "Vision Skeins", 2, 0],
];

describe("T-090 draw models", () => {
  it("adds at least 20 draw models", () => {
    expect(DRAW_MODELS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(DRAW_MODELS.map(([oid]) => oid)).size).toBe(DRAW_MODELS.length);
  });

  it.each(DRAW_MODELS)("%s %s loads, compiles and is captured as draw", (oid, name, onCast, perTurn) => {
    const model = HAND_MODELS[oid];
    expect(model, name).toBeDefined();
    expect(model?.draw, name).toEqual({ onCast, perTurn });
    expect(model?.note.startsWith("not modelled"), name).toBe(false);

    const input = landsAndFillers({ lands: 36, fillerMv: 3, colours: "GU" });
    const card = simCard({ oid, name, type: perTurn > 0 ? "Artifact" : "Sorcery", mc: "{2}{U}" });
    input.cards.push({ card, qty: 1 });
    const deck = compileDeck(input, { roles: { draw: [oid] } });
    const p = deck.profiles.find((x) => x.oid === oid);
    expect(p?.source, name).toBe("model");
    expect(p?.draw, name).toEqual({ onCast, perTurn });
    expect(p?.unmodelled, name).not.toContain("draw");
    expect(
      deck.coverage.unmodelled.some((u) => u.oid === oid),
      name,
    ).toBe(false);
    const acc = runGoldfish(deck, resolveOptions({ games: 20, seed: 7 }));
    expect(acc.games, name).toBe(20);
  });
});
