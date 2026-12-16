/**
 * T-196a: the trigger oracle by hand-written cases. Seats: 0 is "me" unless a test says otherwise; an event names
 * the seat that controls its object. The expected verdicts are read off the cards' oracle text and the
 * Comprehensive Rules, never off the engine.
 */
import { describe, expect, it } from "vitest";
import type { OracleEvent, OracleObject, Verdict } from "../../src/audit/oracle.ts";
import {
  onlyNarrows,
  readCondition,
  readObject,
  readTriggers,
  selfText,
  typeWords,
  verdict,
} from "../../src/audit/oracle.ts";
import { card } from "./helpers.ts";

const thing = (types: string, controller: number, extra: Partial<OracleObject> = {}): OracleObject => ({
  controller,
  isSource: false,
  hostsSource: false,
  types: types.split(" "),
  token: false,
  ...extra,
});
const creature = (seat: number): OracleObject => thing("creature bear", seat);
const land = (seat: number): OracleObject => thing("basic land forest", seat);
const itself = (types: string, seat: number): OracleObject => thing(types, seat, { isSource: true });

/** The verdict of the card's n-th triggered ability, for a source controlled by "controller". */
function says(name: string, controller: number, active: number, event: OracleEvent, n = 0): Verdict {
  const ability = readTriggers(card(name))[n];
  if (!ability) throw new Error(`${name} has no triggered ability ${n}`);
  return verdict(ability, { controller, active, event });
}

describe("trigger oracle: the cards of the owner's playtest", () => {
  it("CR 603.2 + 109.5: Suki, Courageous Rescuer triggers only for its controller's permanents in its controller's turn", () => {
    const suki = "Suki, Courageous Rescuer";
    const mesa = (seat: number): OracleEvent => ({
      kind: "leaves",
      object: thing("land", seat),
      to: "graveyard",
      sacrificed: true,
    });
    // The owner's bug: seat 0 sacrifices Arid Mesa in seat 0's turn; the bot in seat 1 has Suki.
    expect(says(suki, 1, 0, mesa(0))).toBe("silent");
    expect(says(suki, 1, 1, mesa(1))).toBe("fires");
    // Its own permanent, but in another player's turn.
    expect(says(suki, 1, 0, mesa(1))).toBe("silent");
    expect(says(suki, 1, 2, { kind: "leaves", object: creature(1), to: "graveyard" })).toBe("silent");
    // "another": Suki leaving doesn't count.
    expect(
      says(suki, 1, 1, {
        kind: "leaves",
        object: itself("legendary creature human warrior ally", 1),
        to: "graveyard",
      }),
    ).toBe("silent");
    // Leaving to any zone counts (CR 603.6c).
    expect(says(suki, 1, 1, { kind: "leaves", object: creature(1), to: "hand" })).toBe("fires");
    expect(says(suki, 1, 1, { kind: "enters", object: creature(1) })).toBe("silent");
  });

  it("CR 603.2 + 601.2i: Katara, Waterbending Master triggers only on its controller's spells in an opponent's turn", () => {
    const katara = "Katara, Waterbending Master";
    const cast = (seat: number): OracleEvent => ({
      kind: "cast",
      object: thing("instant", seat),
      player: seat,
    });
    expect(says(katara, 1, 0, cast(0))).toBe("silent");
    expect(says(katara, 1, 0, cast(1))).toBe("fires");
    expect(says(katara, 1, 1, cast(1))).toBe("silent");
    expect(says(katara, 1, 2, cast(3))).toBe("silent");
    // Its second ability: "Whenever Katara attacks" (the card's short name, CR 201.5).
    const attacks = (o: OracleObject): OracleEvent => ({
      kind: "attacks",
      object: o,
      defender: 0,
      first: true,
    });
    expect(says(katara, 1, 1, attacks(itself("legendary creature", 1)), 1)).toBe("fires");
    expect(says(katara, 1, 1, attacks(creature(1)), 1)).toBe("silent");
  });

  it("CR 603.2 + 207.2c: Lotus Cobra's landfall triggers for each land entering under its controller's control", () => {
    const cobra = "Lotus Cobra";
    // Played (Arid Mesa) and put onto the battlefield by an effect (the fetched Mountain): both enter (CR 603.6a).
    expect(says(cobra, 0, 0, { kind: "enters", object: thing("land", 0), played: true })).toBe("fires");
    expect(says(cobra, 0, 0, { kind: "enters", object: thing("basic land mountain", 0) })).toBe("fires");
    expect(says(cobra, 2, 0, { kind: "enters", object: land(0), played: true })).toBe("silent");
    expect(says(cobra, 0, 0, { kind: "enters", object: creature(0) })).toBe("silent");
    expect(says(cobra, 0, 0, { kind: "leaves", object: land(0), to: "graveyard", sacrificed: true })).toBe(
      "silent",
    );
    expect(says(cobra, 0, 1, { kind: "enters", object: land(0) })).toBe("fires");
  });

  it("CR 603.2 + 102.2: Rhystic Study triggers on each opponent's spell, never on its controller's", () => {
    const cast = (seat: number): OracleEvent => ({
      kind: "cast",
      object: thing("creature", seat),
      player: seat,
    });
    expect(says("Rhystic Study", 0, 0, cast(1))).toBe("fires");
    expect(says("Rhystic Study", 0, 1, cast(3))).toBe("fires");
    expect(says("Rhystic Study", 0, 0, cast(0))).toBe("silent");
    expect(says("Rhystic Study", 0, 1, { kind: "draw", player: 1 })).toBe("silent");
  });

  it("CR 603.2 + 121.1: Smothering Tithe triggers on every card an opponent draws, the draw step's included", () => {
    expect(says("Smothering Tithe", 0, 1, { kind: "draw", player: 1, drawStep: true })).toBe("fires");
    expect(says("Smothering Tithe", 0, 0, { kind: "draw", player: 2 })).toBe("fires");
    expect(says("Smothering Tithe", 0, 0, { kind: "draw", player: 0, drawStep: true })).toBe("silent");
  });

  it("CR 603.6a: Mulldrifter triggers when it enters, not when another creature does", () => {
    const self = itself("creature elemental", 0);
    expect(says("Mulldrifter", 0, 0, { kind: "enters", object: self })).toBe("fires");
    expect(says("Mulldrifter", 0, 0, { kind: "enters", object: creature(0) })).toBe("silent");
    expect(says("Mulldrifter", 0, 0, { kind: "leaves", object: self, to: "graveyard" })).toBe("silent");
  });

  it("CR 700.4 + 603.10a: Blood Artist triggers when it or any other creature dies, whoever controls it", () => {
    const dies = (o: OracleObject): OracleEvent => ({ kind: "leaves", object: o, to: "graveyard" });
    expect(says("Blood Artist", 0, 1, dies(creature(2)))).toBe("fires");
    expect(says("Blood Artist", 0, 0, dies(itself("creature vampire", 0)))).toBe("fires");
    // A land put into a graveyard doesn't die; a creature returned to hand doesn't either.
    expect(says("Blood Artist", 0, 0, dies(land(0)))).toBe("silent");
    expect(says("Blood Artist", 0, 0, { kind: "leaves", object: creature(0), to: "hand" })).toBe("silent");
  });

  it("CR 603.6a: Soul Warden triggers for another creature entering under anyone's control, not for itself or a land", () => {
    expect(says("Soul Warden", 0, 1, { kind: "enters", object: creature(3) })).toBe("fires");
    expect(says("Soul Warden", 0, 0, { kind: "enters", object: itself("creature human cleric", 0) })).toBe(
      "silent",
    );
    expect(says("Soul Warden", 0, 0, { kind: "enters", object: land(0), played: true })).toBe("silent");
  });

  it("CR 603.2 + 109.5: Impact Tremors triggers only for creatures entering under its controller's control", () => {
    expect(says("Impact Tremors", 0, 1, { kind: "enters", object: creature(0) })).toBe("fires");
    expect(says("Impact Tremors", 0, 1, { kind: "enters", object: creature(1) })).toBe("silent");
    expect(says("Impact Tremors", 0, 0, { kind: "enters", object: land(0) })).toBe("silent");
  });

  it("CR 603.1: Panharmonicon has no triggered ability of its own (a static ability about triggers)", () => {
    expect(readTriggers(card("Panharmonicon"))).toEqual([]);
  });
});

describe("trigger oracle: other shapes", () => {
  it("CR 102.2 + 510.2: Edric's \"one of your opponents\" is an opponent of Edric's controller, not of the creature's", () => {
    const hit = (attacker: number, player: number): OracleEvent => ({
      kind: "damage",
      object: creature(attacker),
      combat: true,
      toPlayer: player,
    });
    const edric = "Edric, Spymaster of Trest";
    expect(says(edric, 0, 1, hit(1, 2))).toBe("fires");
    expect(says(edric, 0, 0, hit(0, 3))).toBe("fires");
    // An opponent's creature hits Edric's controller: no card for them.
    expect(says(edric, 0, 1, hit(1, 0))).toBe("silent");
  });

  it('CR 510.2: "deals combat damage to a player or planeswalker" doesn\'t trigger on damage to a creature', () => {
    const frog = itself("creature frog", 0);
    expect(says("Psychic Frog", 0, 0, { kind: "damage", object: frog, combat: true, toPlayer: 1 })).toBe(
      "fires",
    );
    expect(
      says("Psychic Frog", 0, 1, {
        kind: "damage",
        object: frog,
        combat: true,
        toPlayer: null,
        toTypes: ["creature"],
      }),
    ).toBe("silent");
  });

  it("CR 305.1: Burgeoning triggers on a land an opponent plays, not on one put onto the battlefield", () => {
    expect(says("Burgeoning", 0, 1, { kind: "enters", object: land(1), played: true })).toBe("fires");
    expect(says("Burgeoning", 0, 0, { kind: "enters", object: land(0), played: true })).toBe("silent");
    expect(says("Burgeoning", 0, 1, { kind: "enters", object: land(1) })).toBe("silent");
  });

  it("CR 504.1 + 603.2: Orcish Bowmasters ignores the first card of an opponent's draw step, and reads both conditions", () => {
    const bow = "Orcish Bowmasters";
    expect(says(bow, 0, 1, { kind: "draw", player: 1, drawStep: true })).toBe("silent");
    expect(says(bow, 0, 1, { kind: "draw", player: 1 })).toBe("fires");
    expect(says(bow, 0, 0, { kind: "draw", player: 0 })).toBe("silent");
    expect(says(bow, 0, 0, { kind: "enters", object: itself("creature orc archer", 0) })).toBe("fires");
    expect(says(bow, 0, 0, { kind: "enters", object: land(0), played: true })).toBe("silent");
  });

  it('CR 603.4: an intervening "if" or a skipped word never gives a firm "fires", but the read parts still rule out', () => {
    // Esper Sentinel: "their first noncreature spell each turn" (the count is skipped).
    const cast = (seat: number, types: string): OracleEvent => ({
      kind: "cast",
      object: thing(types, seat),
      player: seat,
    });
    expect(says("Esper Sentinel", 0, 1, cast(1, "instant"))).toBe("unknown");
    expect(says("Esper Sentinel", 0, 1, cast(1, "creature"))).toBe("silent");
    expect(says("Esper Sentinel", 0, 0, cast(0, "instant"))).toBe("silent");
    const alts = readCondition("Whenever a creature you control with power 4 or greater enters");
    expect(alts?.[0]).toMatchObject({
      event: "enters",
      object: { controller: "you", anyOf: ["creature"], narrowed: true },
    });
  });

  it("CR 603.1: the condition ends at the first comma that isn't a list comma", () => {
    const pyro = readTriggers(card("Young Pyromancer"))[0];
    expect(pyro?.condition).toBe("Whenever you cast an instant or sorcery spell");
    const alts = readCondition("Whenever you cast an instant, sorcery, or Wizard spell");
    expect(alts?.[0]).toMatchObject({
      event: "cast",
      player: "you",
      object: { anyOf: ["instant", "sorcery"], narrowed: true },
    });
  });

  it("CR 603.2: a shape the oracle doesn't know gets no verdict at all", () => {
    expect(readCondition("Whenever you commit a crime")).toBeNull();
    expect(readCondition("Whenever ~ becomes the target of a spell or ability")).toBeNull();
    expect(readCondition("Whenever a creature you control attacks during combat")).toBeNull();
    expect(readObject("a creature and a land")).toBeNull();
    expect(readObject("a creature you own")).toBeNull();
    const unread = { text: "", sentence: "", condition: "", alternatives: null, narrowed: false };
    expect(verdict(unread, { controller: 0, active: 0, event: { kind: "draw", player: 0 } })).toBe("unknown");
  });

  it('CR 113.6 + 717.2a: abilities that may not work on the battlefield never give a firm "fires"', () => {
    // Squee returns "this card" from the graveyard; a Class's level 3 ability needs the level.
    expect(says("Squee, Goblin Nabob", 0, 0, { kind: "step", step: "upkeep" })).toBe("unknown");
    expect(says("Squee, Goblin Nabob", 0, 1, { kind: "step", step: "upkeep" })).toBe("silent");
    const talent = readTriggers(card("Stormchaser's Talent"));
    expect(talent.map((a) => a.narrowed)).toEqual([false, true, true]);
  });

  it("CR 503.1 + 507.1 + 513.1: step triggers go by whose turn it is", () => {
    const step = (text: string) => readCondition(text)?.[0];
    expect(step("At the beginning of your upkeep")).toMatchObject({
      event: "step",
      step: "upkeep",
      whose: "you",
    });
    expect(step("At the beginning of each opponent's upkeep")).toMatchObject({
      step: "upkeep",
      whose: "opponent",
    });
    expect(step("At the beginning of combat on your turn")).toMatchObject({ step: "combat", whose: "you" });
    expect(step("At the beginning of each end step")).toMatchObject({ step: "end", whose: "any" });
    expect(step("At the beginning of your first main phase")).toMatchObject({ step: "main1", whose: "you" });
    expect(readCondition("At the beginning of enchanted player's upkeep")).toBeNull();
  });

  it("CR 201.5 + 205: a card's own name becomes ~, and type lines split into words", () => {
    expect(selfText("Karlov of the Ghost Council", "put two +1/+1 counters on Karlov.", true)).toBe(
      "put two +1/+1 counters on ~.",
    );
    expect(selfText("Lotus Cobra", "Whenever this creature attacks (reminder), draw.")).toBe(
      "Whenever ~ attacks , draw.",
    );
    expect(typeWords("Legendary Creature — Elf Druid")).toEqual(["legendary", "creature", "elf", "druid"]);
  });

  it('CR 109.5: "under your control", "you don\'t control" and "an opponent controls" say whose permanents count', () => {
    expect(readCondition("Whenever a creature enters under your control")?.[0]).toMatchObject({
      object: { controller: "you" },
    });
    expect(readCondition("Whenever a creature you don't control dies")?.[0]).toMatchObject({
      event: "dies",
      object: { controller: "opponent" },
    });
    expect(readCondition("Whenever a land an opponent controls becomes tapped")?.[0]).toMatchObject({
      event: "tapped",
      object: { controller: "opponent", anyOf: ["land"] },
    });
    expect(readCondition("Whenever you tap a creature for mana")?.[0]).toMatchObject({
      event: "tappedForMana",
      object: { controller: "you", anyOf: ["creature"] },
    });
  });
});

describe("trigger oracle: review fixes", () => {
  it("CR 110.4b: a permanent spell is not an instant or sorcery (The Countess of Counterspells and Fog)", () => {
    const countess = "The Countess of Counterspells";
    const cast = (types: string): OracleEvent => ({ kind: "cast", object: thing(types, 0), player: 0 });
    expect(says(countess, 0, 0, cast("instant"))).toBe("silent");
    expect(says(countess, 0, 0, cast("sorcery"))).toBe("silent");
    expect(says(countess, 0, 0, cast("creature bear"))).toBe("fires");
    expect(says(countess, 0, 0, cast("artifact"))).toBe("fires");
    expect(says(countess, 0, 1, { kind: "cast", object: thing("creature", 1), player: 1 })).toBe("silent");
  });

  it("CR 700.4: \"dies\" is put into a graveyard from the battlefield, whatever the permanent (G'raha Tia, Ajani's Last Stand)", () => {
    const dies = (o: OracleObject): OracleEvent => ({ kind: "leaves", object: o, to: "graveyard" });
    expect(says("G'raha Tia", 0, 0, dies(thing("artifact", 0)))).toBe("fires");
    expect(says("G'raha Tia", 0, 0, dies(creature(0)))).toBe("fires");
    expect(says("G'raha Tia", 0, 0, dies(land(0)))).toBe("silent");
    expect(says("G'raha Tia", 0, 0, dies(thing("artifact", 1)))).toBe("silent");
    expect(says("Ajani's Last Stand", 0, 1, dies(thing("legendary planeswalker ajani", 0)))).toBe("fires");
    expect(says("Ajani's Last Stand", 0, 1, dies(thing("enchantment", 0)))).toBe("silent");
    // Not dying: exile or a return to hand (CR 700.4).
    expect(says("Ajani's Last Stand", 0, 1, { kind: "leaves", object: creature(0), to: "exile" })).toBe(
      "silent",
    );
  });

  it("CR 603.2: a skipped tail that holds another condition is not read at all (Glava, Neerdiv, Kai Winn, Faldorn, The Lost and the Damned, The Strixhaven-Lorwyn Rover)", () => {
    expect(readTriggers(card("Glava, Five-Advents Mage"))[0]?.alternatives).toBeNull();
    expect(readObject("a spell with {X} in its mana cost or activate an ability", true)).toBeNull();
    const clauses = [
      // Neerdiv, Devious Diver
      "Whenever you cast a spell from your graveyard or activate an ability of a card in your graveyard",
      // Kai Winn, Faithless Leader
      "Whenever an opponent casts a spell with the chosen name or activates an ability of a source with the chosen name",
      // Faldorn, Dread Wolf Herald
      "Whenever you cast a spell from exile or a land you control enters from exile",
      // The Lost and the Damned
      "Whenever a land you control enters from anywhere other than your hand or you cast a spell from anywhere other than your hand",
      // The Strixhaven-Lorwyn Rover
      "Whenever you cast an instant or sorcery spell that's both the chosen college's colors or a creature spell of the chosen creature type",
    ];
    for (const c of clauses) expect(readCondition(c), c).toBeNull();
  });

  it('CR 603.2: an "or"/"and" list in a skipped tail only narrows: the condition is read (Battlegate Mimic, Dogmeat, Arnyn, Reparations)', () => {
    expect(readObject("a creature with power 4 or greater")).toMatchObject({
      anyOf: ["creature"],
      narrowed: true,
    });
    expect(onlyNarrows("with flying or reach")).toBe(true);
    const lists = [
      "Whenever a creature with flying or reach enters",
      "Whenever you cast a spell that's both red and white",
      "Whenever a creature you control that's enchanted or equipped attacks",
      "Whenever another creature you control with flash or haste dies",
      "Whenever a creature you control with power or toughness 1 or less dies",
      "Whenever you cast a spell with mana value 4, 5, or 6",
      "Whenever an opponent casts a spell that targets you or a creature you control",
      "Whenever an opponent casts a spell that targets an opponent or a creature an opponent controls",
    ];
    for (const c of lists) expect(readCondition(c), c).not.toBeNull();
    expect(readCondition("Whenever you cast a spell that's both red and white")?.[0]).toMatchObject({
      event: "cast",
      object: { anyOf: [], narrowed: true },
    });
  });

  it('CR 508.1: "~ and at least one other creature attack" doesn\'t trigger when it attacks alone (Sokka, Lateral Strategist)', () => {
    const sokka = itself("legendary creature human warrior ally", 0);
    const attack = (o: OracleObject, attackers: number): OracleEvent => ({
      kind: "attacks",
      object: o,
      defender: 1,
      first: true,
      attackers,
    });
    expect(says("Sokka, Lateral Strategist", 0, 0, attack(sokka, 1))).toBe("silent");
    expect(says("Sokka, Lateral Strategist", 0, 0, attack(sokka, 2))).toBe("fires");
    expect(says("Sokka, Lateral Strategist", 0, 0, attack(creature(0), 2))).toBe("silent");
  });

  it('CR 603.2: a condition with a half the oracle doesn\'t know fires on the known half and is never "silent" (Giggling Skitterspike, Goldspan Dragon)', () => {
    const spike = itself("artifact creature toy", 0);
    const toy = "Giggling Skitterspike";
    expect(says(toy, 0, 0, { kind: "attacks", object: spike, defender: 1, first: true })).toBe("fires");
    expect(says(toy, 0, 1, { kind: "blocks", object: spike })).toBe("fires");
    // "becomes the target of a spell": no verdict for anything else.
    expect(says(toy, 0, 1, { kind: "cast", object: thing("instant", 1), player: 1 })).toBe("unknown");
    expect(says(toy, 0, 1, { kind: "attacks", object: creature(1), defender: 0, first: true })).toBe(
      "unknown",
    );
    const dragon = itself("creature dragon", 0);
    expect(says("Goldspan Dragon", 0, 0, { kind: "attacks", object: dragon, defender: 1, first: true })).toBe(
      "fires",
    );
    expect(says("Goldspan Dragon", 0, 0, { kind: "draw", player: 0 })).toBe("unknown");
  });
});
