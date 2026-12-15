/**
 * T-166b templates, each tested on real card text from the data branch (fixtures/templates-b.json), plus the
 * interpreter support they need. False positives are worse than Manual, so near-miss wordings are tested too.
 */
import { describe, expect, it } from "vitest";
import {
  type Ability,
  applyEffect,
  conditionHolds,
  type Effect,
  type EffectContext,
  type EffectWorld,
  newCtx,
  type OracleCardInput,
  parseCard,
  parseEffect,
  resolveAbility,
  type WObject,
  type WPlayer,
} from "../../../src/rules/effects/index.ts";
import raw from "./fixtures/templates-b.json" with { type: "json" };

const cards = new Map((raw as unknown as OracleCardInput[]).map((c) => [c.name, c]));

function parsed(name: string) {
  const c = cards.get(name);
  if (c === undefined) throw new Error(`no fixture: ${name}`);
  return parseCard(c);
}

/** All abilities of a card (every face), keywords left out. */
function abilities(name: string): Ability[] {
  return parsed(name).faces.flatMap((f) => f.abilities.filter((a) => a.kind !== "Keyword"));
}

function fully(name: string): Ability[] {
  const p = parsed(name);
  expect(p.manual, name).toEqual([]);
  return abilities(name);
}

function test(text: string, type = "Artifact", name = "Test Card") {
  return parseCard({ name, type, text }).faces[0]?.abilities ?? [];
}

describe("as ~ enters, choose (CR 614.12)", () => {
  it("CR 614.12: Cavern of Souls records a creature-type choice and restricts its mana to that type", () => {
    const [choose, , coloured] = fully("Cavern of Souls");
    expect(choose).toMatchObject({
      kind: "Replacement",
      replacement: { kind: "ChooseAsEnters", choice: "creatureType" },
    });
    expect(coloured).toMatchObject({
      kind: "Activated",
      effect: {
        kind: "AddMana",
        spendOnly: { zone: "stack", types: ["Creature"], chosenType: true },
        uncounterable: true,
      },
    });
  });

  it("CR 614.12: Thriving Isle enters tapped, chooses a colour other than blue and adds {U} or that colour", () => {
    const [tapped, choose, mana] = fully("Thriving Isle");
    expect(tapped).toMatchObject({ kind: "Replacement", replacement: { kind: "EntersTapped" } });
    expect(choose).toMatchObject({ replacement: { kind: "ChooseAsEnters", choice: "colour", except: "U" } });
    expect(mana).toMatchObject({
      effect: { kind: "AddMana", mana: { kind: "ChosenColour", count: 1, plus: "{U}" } },
    });
  });

  it("CR 613.4c: Heraldic Banner pumps creatures of the chosen colour and taps for that colour", () => {
    const [, anthem, mana] = fully("Heraldic Banner");
    expect(anthem).toMatchObject({
      kind: "Static",
      effect: {
        kind: "Anthem",
        what: { kind: "All", filter: { controller: "you", chosenColour: true } },
        power: 1,
        toughness: 0,
      },
    });
    expect(mana).toMatchObject({ effect: { mana: { kind: "ChosenColour", count: 1 } } });
  });

  it("CR 601.2i: Vanquisher's Banner triggers on creature spells of the chosen type", () => {
    const [, , trigger] = fully("Vanquisher's Banner");
    expect(trigger).toMatchObject({
      kind: "Triggered",
      trigger: {
        kind: "Cast",
        caster: "you",
        filter: { zone: "stack", types: ["Creature"], chosenType: true },
      },
    });
  });

  it('CR 614.12: an unlisted choice ("choose Khans or Dragons") stays Manual', () => {
    expect(test("As this enchantment enters, choose Khans or Dragons.", "Enchantment")[0]?.partial).toBe(
      true,
    );
  });
});

describe("replacement doublers (CR 614.1a)", () => {
  it("CR 614.1a: Hardened Scales adds one more +1/+1 counter to creatures you control", () => {
    expect(fully("Hardened Scales")[0]).toMatchObject({
      replacement: {
        kind: "Modify",
        what: "counters",
        mode: "plusOne",
        counter: "+1/+1",
        on: { types: ["Creature"], controller: "you" },
      },
    });
  });

  it("CR 614.1a: Doubling Season doubles tokens and every kind of counter on permanents you control", () => {
    const [tokens, counters] = fully("Doubling Season");
    expect(tokens).toMatchObject({
      replacement: { kind: "Modify", what: "tokens", mode: "multiply", factor: 2, controller: "you" },
    });
    expect(counters).toMatchObject({
      replacement: { kind: "Modify", what: "counters", factor: 2, on: { controller: "you" } },
    });
    expect((counters as { replacement: { counter?: string } }).replacement.counter).toBeUndefined();
  });

  it("CR 614.1a: Anointed Procession and Rhox Faithmender double tokens and life gain", () => {
    expect(fully("Anointed Procession")[0]).toMatchObject({ replacement: { what: "tokens", factor: 2 } });
    expect(fully("Rhox Faithmender")[0]).toMatchObject({ replacement: { what: "lifeGain", factor: 2 } });
  });

  it("CR 614.1a: Fiery Emancipation triples damage from your sources; Solphim doubles only noncombat damage to opponents", () => {
    expect(fully("Fiery Emancipation")[0]).toMatchObject({
      replacement: { kind: "Modify", what: "damage", factor: 3, sources: "yours", to: "any" },
    });
    expect(fully("Solphim, Mayhem Dominus")[0]).toMatchObject({
      replacement: { what: "damage", factor: 2, to: "opponents", noncombatOnly: true },
    });
  });

  it("CR 614.1a: Blightsteel Colossus shuffles itself back; Laboratory Maniac wins on an empty draw", () => {
    expect(fully("Blightsteel Colossus")[0]).toMatchObject({
      replacement: { kind: "ShuffleInsteadOfGraveyard" },
    });
    expect(fully("Laboratory Maniac")[0]).toMatchObject({ replacement: { kind: "EmptyLibraryDrawWins" } });
  });

  it('CR 614.1a: a doubler with another recipient ("to a creature") stays Manual', () => {
    const a = test(
      "If a source you control would deal damage to a creature, it deals double that damage to that creature instead.",
      "Enchantment",
    );
    expect(a[0]?.partial).toBe(true);
  });
});

describe("trigger doublers (CR 603.2d)", () => {
  it("CR 603.2d: Panharmonicon doubles triggers from artifacts or creatures entering", () => {
    expect(fully("Panharmonicon")[0]).toMatchObject({
      effect: {
        kind: "TriggerAdditional",
        event: "EntersBattlefield",
        filter: { anyTypes: ["Artifact", "Creature"] },
      },
    });
  });

  it("CR 603.2d: Teysa Karlov doubles death triggers", () => {
    expect(fully("Teysa Karlov")[0]).toMatchObject({
      effect: { kind: "TriggerAdditional", event: "Dies", controller: "you" },
    });
  });
});

describe("cost changes (CR 601.2f)", () => {
  it("CR 601.2f: Thalia makes every player's noncreature spells cost {1} more", () => {
    expect(fully("Thalia, Guardian of Thraben")[0]).toMatchObject({
      effect: {
        kind: "CostIncrease",
        spells: { zone: "stack", notTypes: ["Creature"] },
        amount: 1,
        who: "each",
      },
    });
  });

  it("CR 601.2f: Grand Arbiter Augustin IV taxes opponents' spells and Helm of Awakening discounts everyone's", () => {
    expect(fully("Grand Arbiter Augustin IV")[2]).toMatchObject({
      effect: { kind: "CostIncrease", amount: 1, who: "opponents" },
    });
    expect(fully("Helm of Awakening")[0]).toMatchObject({
      effect: { kind: "CostReduction", amount: 1, who: "each" },
    });
  });

  it("CR 601.2f: Urza's Incubator discounts every player's creature spells of the chosen type", () => {
    expect(fully("Urza's Incubator")[1]).toMatchObject({
      effect: {
        kind: "CostReduction",
        spells: { types: ["Creature"], chosenType: true },
        amount: 2,
        who: "each",
      },
    });
  });

  it("CR 602.2b: Otawara's channel ability costs {1} less for each legendary creature you control", () => {
    const channel = fully("Otawara, Soaring City")[1];
    expect(channel).toMatchObject({
      kind: "Activated",
      zone: "hand",
      reducedBy: {
        kind: "Count",
        filter: { types: ["Creature"], supertypes: ["Legendary"], controller: "you" },
      },
    });
  });

  it("CR 118.9: Force of Will, Fierce Guardianship and Daze carry their alternative costs", () => {
    const fow = fully("Force of Will")[0];
    expect(fow).toMatchObject({
      kind: "Static",
      effect: {
        kind: "AlternativeCost",
        cost: {
          parts: [
            { kind: "PayLife", amount: 1 },
            { kind: "Exile", what: { kind: "Choose", filter: { zone: "hand", colours: "U" } } },
          ],
        },
      },
    });
    expect(fully("Fierce Guardianship")[0]).toMatchObject({
      effect: {
        kind: "AlternativeCost",
        cost: { mana: "", parts: [] },
        condition: { kind: "YouControl", filter: { commander: true } },
      },
    });
    expect(fully("Daze")[0]).toMatchObject({
      effect: { kind: "AlternativeCost", cost: { parts: [{ kind: "ReturnToHand" }] } },
    });
  });
});

describe('characteristic-defining and "for each" P/T (CR 604.3, 613.4c)', () => {
  it("CR 604.3: Psychosis Crawler's P/T are the cards in your hand; Haughty Djinn sets only power", () => {
    expect(fully("Psychosis Crawler")[0]).toMatchObject({
      effect: { kind: "CharacteristicPT", power: { kind: "Count", filter: { zone: "hand", owner: "you" } } },
    });
    const djinn = fully("Haughty Djinn")[0] as { effect: { toughness?: unknown; power: unknown } };
    expect(djinn.effect.power).toMatchObject({
      kind: "Count",
      filter: { zone: "graveyard", anyTypes: ["Instant", "Sorcery"] },
    });
    expect(djinn.effect.toughness).toBeUndefined();
  });

  it("CR 613.4c: Nettlecyst and Storm-Kiln Artist get +N/+N for each object counted continuously", () => {
    expect(fully("Nettlecyst")[0]).toMatchObject({
      effect: {
        kind: "Anthem",
        what: { kind: "Attached" },
        power: 1,
        toughness: 1,
        per: { anyTypes: ["Artifact", "Enchantment"], controller: "you" },
      },
    });
    expect(fully("Storm-Kiln Artist")[0]).toMatchObject({
      effect: { what: { kind: "Self" }, power: 1, toughness: 0 },
    });
  });

  it('CR 613.4c: "for each other legendary creature" (other than each one) stays Manual', () => {
    const a = test(
      "Each legendary creature you control gets +1/+1 for each other legendary creature you control.",
      "Enchantment",
    );
    expect(a[0]?.partial).toBe(true);
  });
});

describe("other statics", () => {
  it("CR 502.3: Seedborn Muse untaps your permanents during each other player's untap step", () => {
    expect(fully("Seedborn Muse")[0]).toMatchObject({
      effect: { kind: "UntapDuringOthersUntap", what: { kind: "All", filter: { controller: "you" } } },
    });
  });

  it("CR 702.8a: High Fae Trickster lets you cast spells as though they had flash; Borne Upon a Wind for a turn", () => {
    expect(fully("High Fae Trickster")[0]).toMatchObject({
      effect: { kind: "CastAsThoughFlash", spells: { zone: "stack" } },
    });
    expect(fully("Borne Upon a Wind")[0]).toMatchObject({ effect: { kind: "FlashThisTurn" } });
  });

  it("CR 101.2: Dragonlord Dromoka and Grand Abolisher stop opponents casting during your turn", () => {
    expect(fully("Dragonlord Dromoka")[1]).toMatchObject({
      effect: { kind: "CantCast", who: "opponents", during: "yourTurn" },
    });
    expect(fully("Grand Abolisher")[0]).toMatchObject({
      effect: { kind: "CantCast", orActivateOf: ["Artifact", "Creature", "Enchantment"] },
    });
  });

  it("CR 305.1: Crucible of Worlds and Courser of Kruphix let you play lands from other zones", () => {
    expect(fully("Crucible of Worlds")[0]).toMatchObject({ effect: { kind: "PlayLandsFromGraveyard" } });
    const [revealed, top] = fully("Courser of Kruphix");
    expect(revealed).toMatchObject({ effect: { kind: "TopCardRevealed" } });
    expect(top).toMatchObject({ effect: { kind: "PlayFromTop", lands: true } });
  });

  it("CR 401.2: Bolas's Citadel lets you look at the top card of your library any time", () => {
    expect(abilities("Bolas's Citadel")[0]).toMatchObject({
      kind: "Static",
      effect: { kind: "LookAtTopAnyTime" },
      partial: false,
    });
  });

  it("CR 508.1d: Ghostly Prison and Propaganda tax each attacker {2}", () => {
    expect(fully("Ghostly Prison")[0]).toMatchObject({
      effect: { kind: "AttackTax", cost: "{2}", planeswalkers: false },
    });
    expect(fully("Propaganda")[0]).toMatchObject({ effect: { kind: "AttackTax", cost: "{2}" } });
  });

  it("CR 614.1c: Choked Estuary enters tapped unless you reveal an Island or Swamp card", () => {
    expect(fully("Choked Estuary")[0]).toMatchObject({
      replacement: {
        kind: "EntersTappedUnlessReveal",
        reveal: { zone: "hand", subtypes: ["Island", "Swamp"] },
      },
    });
  });

  it("CR 614.1c: Authority of the Consuls makes opponents' creatures enter tapped", () => {
    expect(fully("Authority of the Consuls")[0]).toMatchObject({
      replacement: { kind: "OthersEnterTapped", filter: { types: ["Creature"], controller: "opponent" } },
    });
  });

  it("CR 103.6a / 302.6 / 101.2: leylines, haste for abilities and uncounterable spells you control", () => {
    expect(fully("Leyline of Anticipation")[0]).toMatchObject({ effect: { kind: "BeginGameOnBattlefield" } });
    expect(fully("Thousand-Year Elixir")[0]).toMatchObject({ effect: { kind: "ActivateAsThoughHaste" } });
    expect(fully("Hexing Squelcher")[1]).toMatchObject({
      effect: { kind: "CantBeCountered", spells: { controller: "you" } },
    });
  });

  it("CR 613.1d: Urborg adds the Swamp type to each land; Toski attacks each combat", () => {
    expect(fully("Urborg, Tomb of Yawgmoth")[0]).toMatchObject({
      effect: { kind: "AddSubtypes", subtypes: ["Swamp"] },
    });
    expect(fully("Toski, Bearer of Secrets")[1]).toMatchObject({ effect: { kind: "AttacksEachCombat" } });
  });

  it("CR 305.2: Azusa allows two additional lands", () => {
    expect(fully("Azusa, Lost but Seeking")[0]).toMatchObject({
      effect: { kind: "AdditionalLand", count: 2 },
    });
  });

  it("CR 613.4c: Goblin Warchief's capitalised subtype subject is read; Bear Umbra grants a quoted ability", () => {
    expect(fully("Goblin Warchief")[1]).toMatchObject({
      effect: {
        kind: "Anthem",
        what: { filter: { subtypes: ["Goblin"], controller: "you" } },
        keywords: ["haste"],
      },
    });
    expect(fully("Bear Umbra")[0]).toMatchObject({
      effect: {
        kind: "Anthem",
        power: 2,
        abilities: ["Whenever this creature attacks, untap all lands you control."],
      },
    });
  });

  it('CR 702.16a: "protection from red and from blue" is two protections (Sword of Fire and Ice)', () => {
    expect(fully("Sword of Fire and Ice")[0]).toMatchObject({
      effect: { kind: "Anthem", keywords: ["protection from red", "protection from blue"] },
    });
  });

  it("CR 611.3a: Serra Ascendant and Voice of the Blessed apply their statics only while the condition holds", () => {
    expect(fully("Serra Ascendant")[0]).toMatchObject({
      kind: "Static",
      effect: { kind: "Anthem", power: 5, toughness: 5, keywords: ["flying"] },
      condition: { kind: "LifeAtLeast", value: 30 },
    });
    expect(fully("Voice of the Blessed")[2]).toMatchObject({
      effect: { keywords: ["indestructible"] },
      condition: { kind: "SelfCountersAtLeast", counter: "+1/+1", value: 10 },
    });
    expect(fully("Paradise Druid")[0]).toMatchObject({ condition: { kind: "SelfTapped", tapped: false } });
  });

  it('CR 611.3a: a condition about a zone ("is in your graveyard and …") stays Manual', () => {
    const a = test(
      "As long as ~ is in your graveyard and you control a Mountain, creatures you control have haste.",
      "Creature",
      "Anger",
    );
    expect(a[0]?.partial).toBe(true);
  });

  it("CR 717.2: Wizard Class levels up as a sorcery and its later abilities carry their level", () => {
    const a = fully("Wizard Class");
    expect(a[1]).toMatchObject({
      kind: "Activated",
      cost: { mana: "{2}{U}" },
      effect: { kind: "GainClassLevel", level: 2 },
      limits: [{ kind: "SorcerySpeed" }],
    });
    expect(a[2]).toMatchObject({
      kind: "Triggered",
      trigger: { kind: "ClassLevel", level: 2 },
      classLevel: 2,
    });
    expect(a[4]).toMatchObject({ trigger: { kind: "Draws" }, classLevel: 3 });
    expect(a[0]?.classLevel).toBeUndefined();
  });
});

describe("conditions (CR 603.4)", () => {
  it("CR 603.4: Land Tax checks that an opponent controls more lands", () => {
    expect(fully("Land Tax")[0]).toMatchObject({ condition: { kind: "OpponentMoreLands" } });
  });

  it("CR 603.4: The Gaffer, Karlach and Twilight Prophet read this turn's history and the city's blessing", () => {
    expect(fully("The Gaffer")[0]).toMatchObject({
      condition: { kind: "ThisTurn", what: "lifeGained", atLeast: 3 },
    });
    expect(fully("Karlach, Fury of Avernus")[0]).toMatchObject({ condition: { kind: "FirstCombatPhase" } });
    expect(fully("Twilight Prophet")[0]).toMatchObject({ condition: { kind: "CityBlessing" } });
  });

  it("CR 603.10a: Enduring Vitality returns as an enchantment only if it was a creature", () => {
    const dies = fully("Enduring Vitality")[1];
    expect(dies).toMatchObject({
      trigger: { kind: "Dies" },
      condition: { kind: "SourceWas", type: "Creature" },
      effect: { kind: "ReturnFromGraveyard", to: "battlefield", types: ["Enchantment"] },
    });
  });

  it("CR 702.174 / 107.3: Wear Down's gift and Martial Coup's X", () => {
    expect(fully("Wear Down")[0]).toMatchObject({
      effect: {
        kind: "Conditional",
        condition: { kind: "GiftPromised", promised: true },
        ifTrue: { kind: "Destroy" },
        otherwise: { kind: "Destroy" },
      },
    });
    expect(JSON.stringify(fully("Martial Coup"))).toContain('"kind":"XAtLeast","value":5');
  });

  it('CR 603.4: "it was a creature" about something other than the source stays Manual', () => {
    const e = parseEffect("If it was a creature, draw a card.", newCtx(null));
    expect(JSON.stringify(e)).toContain("Manual");
  });
});

describe("effects and triggers", () => {
  it("CR 701.23: Kozilek's owner shuffles their graveyard into their library", () => {
    expect(fully("Kozilek, Butcher of Truth")[1]).toMatchObject({
      effect: {
        kind: "PutIntoLibrary",
        what: { kind: "ZoneOf", zone: "graveyard", player: { kind: "OwnerOf" } },
        position: "shuffle",
      },
    });
  });

  it('CR 603.2: "that player" after an opponent\'s creature event is its controller (Suture Priest, Massacre Wurm)', () => {
    expect(fully("Suture Priest")[1]).toMatchObject({
      effect: {
        kind: "Optional",
        effect: {
          kind: "LoseLife",
          player: { kind: "ControllerOf", of: { kind: "TriggerObject" } },
          amount: 1,
        },
      },
    });
    expect(fully("Massacre Wurm")[1]).toMatchObject({ effect: { kind: "LoseLife", amount: 2 } });
  });

  it("CR 111.4: Pawn of Ulamog's Spawn token has its quoted ability", () => {
    expect(fully("Pawn of Ulamog")[0]).toMatchObject({
      effect: {
        kind: "Optional",
        effect: { kind: "CreateToken", token: { abilities: ["Sacrifice this token: Add {C}."] } },
      },
    });
  });

  it("CR 603.6a: Mystic Sanctuary triggers only when it enters untapped", () => {
    expect(fully("Mystic Sanctuary")[1]).toMatchObject({
      trigger: { kind: "EntersBattlefield", untapped: true },
    });
  });

  it("CR 608.2h: Ghoulcaller Gisa reads the sacrificed creature's power", () => {
    expect(fully("Ghoulcaller Gisa")[0]).toMatchObject({
      effect: { kind: "CreateToken", count: { kind: "Sacrificed", stat: "power" } },
    });
  });

  it("CR 610.3: Banishing Light exiles until it leaves the battlefield", () => {
    expect(fully("Banishing Light")[0]).toMatchObject({ effect: { kind: "Exile", until: "SourceLeaves" } });
  });

  it("CR 107.3: Craterhoof Behemoth gives trample and +X/+X with X bound on resolution", () => {
    expect(fully("Craterhoof Behemoth")[0]).toMatchObject({
      effect: {
        kind: "Pump",
        keywords: ["trample"],
        power: { kind: "Count", filter: { types: ["Creature"], controller: "you" } },
      },
    });
  });

  it("CR 701.19c: Damn's destroyed creature can't be regenerated", () => {
    expect(fully("Damn")[0]).toMatchObject({ effect: { kind: "Destroy", noRegenerate: true } });
  });

  it("CR 101.2: Silence and Ranger-Captain of Eos stop opponents casting this turn", () => {
    expect(fully("Silence")[0]).toMatchObject({ effect: { kind: "CantCastThisTurn", who: "opponents" } });
    expect(fully("Ranger-Captain of Eos")[1]).toMatchObject({
      effect: { kind: "CantCastThisTurn", spells: { notTypes: ["Creature"] } },
    });
  });

  it("CR 121.1: Loran of the Third Path draws for you and the target opponent", () => {
    expect(fully("Loran of the Third Path")[1]).toMatchObject({
      effect: {
        kind: "Sequence",
        steps: [
          { kind: "Draw", player: { kind: "You" } },
          { kind: "Draw", player: { kind: "Target" } },
        ],
      },
    });
  });

  it("CR 114.1: Elspeth, Sun's Champion's emblem keeps its text", () => {
    expect(fully("Elspeth, Sun's Champion")[2]).toMatchObject({
      effect: { kind: "CreateEmblem", abilities: ["Creatures you control get +2/+2 and have flying."] },
    });
  });

  it("CR 603.2: discard, land-play, search, untap, token and cast-from triggers", () => {
    expect(fully("Waste Not")[0]).toMatchObject({
      trigger: { kind: "Discards", player: "opponent", filter: { types: ["Creature"] } },
    });
    expect(fully("Burgeoning")[0]).toMatchObject({ trigger: { kind: "PlaysLand", player: "opponent" } });
    expect(fully("Archivist of Oghma")[0]).toMatchObject({
      trigger: { kind: "Searches", player: "opponent" },
    });
    expect(fully("Key to the City")[1]).toMatchObject({ trigger: { kind: "BecomesUntapped" } });
    expect(fully("Staff of the Storyteller")[1]).toMatchObject({
      trigger: { kind: "TokensCreated", creator: "you", filter: { types: ["Creature"] } },
    });
    expect(fully("Vega, the Watcher")[0]).toMatchObject({ trigger: { kind: "Cast", from: "notHand" } });
    expect(fully("Aurelia, the Warleader")[0]).toMatchObject({
      trigger: { kind: "Attacks", firstEachTurn: true },
    });
    expect(fully("Jhoira, Weatherlight Captain")[0]).toMatchObject({
      trigger: { kind: "Cast", filter: { historic: true } },
    });
  });

  it("CR 603.12: Brokers Hideout searches when you do sacrifice it, then you gain 1 life", () => {
    expect(fully("Brokers Hideout")[0]).toMatchObject({
      effect: {
        kind: "Sequence",
        steps: [
          { kind: "Sacrifice", what: { kind: "Self" } },
          {
            kind: "Conditional",
            condition: { kind: "DidPrevious" },
            ifTrue: { kind: "Reflexive", effect: { kind: "Sequence" } },
          },
        ],
      },
    });
  });

  it("CR 122.6 / 701.3: Golgari Grave-Troll's counters and Embercleave's attach", () => {
    expect(fully("Golgari Grave-Troll")[0]).toMatchObject({
      replacement: {
        kind: "EntersWithCounters",
        amount: { kind: "Count", filter: { zone: "graveyard", types: ["Creature"] } },
      },
    });
    expect(JSON.stringify(fully("Embercleave"))).toContain('"kind":"Attach"');
  });

  it("CR 701.10d: Tifa Lockhart doubles its power; doubling every Dragon's power stays Manual", () => {
    expect(JSON.stringify(fully("Tifa Lockhart"))).toContain(
      '"power":{"kind":"PowerOf","of":{"kind":"Self"}}',
    );
    const e = parseEffect("Double the power of each Dragon you control until end of turn.", newCtx(null));
    expect(e.kind).toBe("Manual");
  });

  it("CR 500.7 / 701.20: Time Warp's target player takes the turn; Gitaxian Probe looks at a hand", () => {
    expect(fully("Time Warp")[0]).toMatchObject({
      effect: { kind: "ExtraTurn", player: { kind: "Target" } },
    });
    expect(fully("Gitaxian Probe")[0]).toMatchObject({
      effect: { kind: "Reveal", what: { kind: "ZoneOf", zone: "hand" }, private: true },
    });
  });

  it("CR 608.2c: Fumigate gains 1 life for each creature it destroyed", () => {
    expect(fully("Fumigate")[0]).toMatchObject({
      effect: {
        kind: "Sequence",
        steps: [{ kind: "Destroy" }, { kind: "GainLife", amount: { kind: "PreviousResult" } }],
      },
    });
  });

  it("CR 702.26 / 701.46 / 701.57: phasing, adapt and discover", () => {
    expect(fully("Clever Concealment")[0]).toMatchObject({ effect: { kind: "PhaseOut" } });
    expect(fully("Evolution Witness")[0]).toMatchObject({ effect: { kind: "Adapt", amount: 2 } });
    expect(fully("Trumpeting Carnosaur")[0]).toMatchObject({ effect: { kind: "Discover", amount: 5 } });
  });

  it("CR 111.1: Krenko, Tin Street Kingpin makes a number of Goblins equal to its power", () => {
    expect(JSON.stringify(fully("Krenko, Tin Street Kingpin"))).toContain(
      '"count":{"kind":"PowerOf","of":{"kind":"Self"}}',
    );
  });

  it("CR 201.5: a legendary card's possessive short name is itself (Elenda's power) but a token name is not (Koma's Coil)", () => {
    expect(JSON.stringify(fully("Elenda, the Dusk Rose"))).toContain(
      '"count":{"kind":"PowerOf","of":{"kind":"Self"}}',
    );
    expect(JSON.stringify(abilities("Koma, World-Eater"))).toContain("Koma's Coil");
  });

  it("CR 113.6: Talon Gates of Madara's put-from-hand ability works from the hand", () => {
    expect(fully("Talon Gates of Madara")[3]).toMatchObject({ kind: "Activated", zone: "hand" });
  });
});

// ------------------------------------------------------------------ interpreter

function obj(id: string, owner: string, over: Partial<WObject> = {}): WObject {
  return {
    id,
    name: id,
    owner,
    controller: owner,
    zone: "battlefield",
    types: ["Creature"],
    subtypes: [],
    supertypes: [],
    colours: "G",
    manaCost: "{1}{G}",
    mv: 2,
    power: 2,
    toughness: 2,
    keywords: [],
    tapped: false,
    damage: 0,
    counters: {},
    token: false,
    commander: false,
    ...over,
  };
}

function world(objects: WObject[], over: Partial<EffectWorld> = {}): EffectWorld {
  const players: WPlayer[] = ["p1", "p2"].map((id) => ({
    id,
    life: 40,
    counters: {},
    library: [],
    hand: objects.filter((o) => o.owner === id && o.zone === "hand").map((o) => o.id),
    graveyard: objects.filter((o) => o.owner === id && o.zone === "graveyard").map((o) => o.id),
    exile: [],
    manaPool: "",
  }));
  return {
    players,
    objects: Object.fromEntries(objects.map((o) => [o.id, o])),
    battlefield: objects.filter((o) => o.zone === "battlefield").map((o) => o.id),
    stack: [],
    activePlayer: "p1",
    nextId: 1,
    ...over,
  };
}

const ctx = (over: Partial<EffectContext> = {}): EffectContext => ({
  controller: "p1",
  source: "src",
  ...over,
});
const pool = (w: EffectWorld) => w.players.find((p) => p.id === "p1")?.manaPool;

describe("interpreter support (T-166b)", () => {
  it('CR 106.1: "one mana of the chosen color" adds the colour chosen as the source entered', () => {
    const src = obj("src", "p1", { types: ["Artifact"], chosen: { colour: "B" } });
    const e: Effect = { kind: "AddMana", mana: { kind: "ChosenColour", count: 1 } };
    expect(pool(applyEffect(world([src]), e, ctx()).world)).toBe("{B}");
    const none = obj("src", "p1", { types: ["Artifact"] });
    const thriving: Effect = { kind: "AddMana", mana: { kind: "ChosenColour", count: 1, plus: "{U}" } };
    expect(pool(applyEffect(world([none]), thriving, ctx()).world)).toBe("{U}");
    const r = applyEffect(world([src]), thriving, ctx());
    expect(r.pending?.decision).toMatchObject({ kind: "ChooseMana", options: ["{U}", "{B}"] });
  });

  it('CR 702.73a: "of the chosen type" counts creatures of that type and changelings', () => {
    const src = obj("src", "p1", { types: ["Artifact"], chosen: { creatureType: "Elf" } });
    const elf = obj("elf", "p1", { subtypes: ["Elf"] });
    const shifter = obj("shifter", "p1", { keywords: ["changeling"] });
    const bear = obj("bear", "p1", { subtypes: ["Bear"] });
    const e = parseEffect(
      "You gain 1 life for each creature you control of the chosen type.",
      newCtx({ kind: "Self" }),
    );
    const r = applyEffect(world([src, elf, shifter, bear]), e, ctx());
    expect(r.world.players[0]?.life).toBe(42);
  });

  it('CR 603.4: "this turn" conditions read EffectWorld.turn and ask a person without it', () => {
    const turn = {
      lifeGained: { p1: 3 },
      attacked: [],
      creaturesDied: 0,
      tokensCreated: {},
      combatPhases: 1,
    };
    const c = { kind: "ThisTurn", what: "lifeGained", atLeast: 3 } as const;
    expect(conditionHolds(world([], { turn }), c, ctx())).toBe(true);
    expect(conditionHolds(world([], { turn: { ...turn, lifeGained: { p1: 2 } } }), c, ctx())).toBe(false);
    expect(conditionHolds(world([]), c, ctx())).toBeNull();
    expect(conditionHolds(world([], { turn }), { kind: "FirstCombatPhase" }, ctx())).toBe(true);
  });

  it("CR 603.4: an opponent with more lands satisfies Land Tax's condition", () => {
    const lands = [
      obj("a", "p2", { types: ["Land"] }),
      obj("b", "p2", { types: ["Land"] }),
      obj("c", "p1", { types: ["Land"] }),
    ];
    expect(conditionHolds(world(lands), { kind: "OpponentMoreLands" }, ctx())).toBe(true);
    expect(conditionHolds(world(lands.slice(1)), { kind: "OpponentMoreLands" }, ctx())).toBe(false);
  });

  it("CR 701.46a: adapt puts counters only on a permanent with no +1/+1 counters", () => {
    const e: Effect = { kind: "Adapt", amount: 2 };
    const fresh = applyEffect(world([obj("src", "p1")]), e, ctx());
    expect(fresh.world.objects.src?.counters["+1/+1"]).toBe(2);
    const grown = applyEffect(world([obj("src", "p1", { counters: { "+1/+1": 1 } })]), e, ctx());
    expect(grown.world.objects.src?.counters["+1/+1"]).toBe(1);
  });

  it("CR 701.3a: attach sets what the Equipment is attached to", () => {
    const e = fully("Embercleave").find((a) => a.kind === "Triggered") as { effect: Effect } | undefined;
    if (e === undefined) throw new Error("no trigger");
    const sword = obj("src", "p1", { types: ["Artifact"], subtypes: ["Equipment"] });
    const bear = obj("bear", "p1");
    const r = applyEffect(world([sword, bear]), e.effect, ctx({ targets: { 0: ["bear"] } }));
    expect(r.world.objects.src?.attachedTo).toBe("bear");
  });

  it("CR 701.10e: doubling counters on each creature doubles each one's own counters", () => {
    const e = parseEffect(
      "Double the number of +1/+1 counters on each creature you control.",
      newCtx({ kind: "Self" }),
    );
    const r = applyEffect(
      world([
        obj("a", "p1", { counters: { "+1/+1": 1 } }),
        obj("b", "p1", { counters: { "+1/+1": 3 } }),
        obj("c", "p2", { counters: { "+1/+1": 5 } }),
      ]),
      e,
      ctx(),
    );
    expect(r.world.objects.a?.counters["+1/+1"]).toBe(2);
    expect(r.world.objects.b?.counters["+1/+1"]).toBe(6);
    expect(r.world.objects.c?.counters["+1/+1"]).toBe(5);
  });

  it("CR 610.3: exile until the source leaves returns an action with the exiled ids", () => {
    const e = parseEffect(
      "Exile target nonland permanent an opponent controls until ~ leaves the battlefield.",
      newCtx({ kind: "Self" }),
    );
    const r = applyEffect(
      world([obj("src", "p1", { types: ["Enchantment"] }), obj("x", "p2")]),
      e,
      ctx({ targets: { 0: ["x"] } }),
    );
    expect(r.actions).toHaveLength(1);
    expect(r.actions[0]).toMatchObject({ kind: "Exile", until: "SourceLeaves", what: { kind: "ObjectIds" } });
  });

  it("CR 603.10a / 613.1d: Enduring Vitality returns as a non-creature enchantment only if it was a creature", () => {
    const dies = fully("Enduring Vitality")[1] as Ability;
    const inGy = obj("src", "p1", { zone: "graveyard", types: ["Enchantment", "Creature"] });
    const lki = obj("src", "p1", { types: ["Enchantment", "Creature"] });
    const r = resolveAbility(world([inGy]), dies, ctx({ sourceLki: lki }));
    const back = Object.values(r.world.objects).find((o) => o.zone === "battlefield");
    expect(back?.types).toEqual(["Enchantment"]);
    const notCreature = resolveAbility(
      world([inGy]),
      dies,
      ctx({ sourceLki: obj("src", "p1", { types: ["Enchantment"] }) }),
    );
    expect(Object.values(notCreature.world.objects).some((o) => o.zone === "battlefield")).toBe(false);
  });

  it('CR 608.2h: "the sacrificed creature\'s power" reads EffectContext.paidLki', () => {
    const gisa = fully("Ghoulcaller Gisa")[0] as { effect: Effect };
    const r = applyEffect(
      world([obj("src", "p1")]),
      gisa.effect,
      ctx({ paidLki: [obj("dead", "p1", { power: 4 })] }),
    );
    expect(Object.values(r.world.objects).filter((o) => o.token)).toHaveLength(4);
  });

  it("CR 702.174 / 107.3 / 207.2c: gift, X and delirium conditions", () => {
    expect(
      conditionHolds(world([]), { kind: "GiftPromised", promised: true }, ctx({ giftPromised: true })),
    ).toBe(true);
    expect(conditionHolds(world([]), { kind: "GiftPromised", promised: true }, ctx())).toBe(false);
    expect(conditionHolds(world([]), { kind: "XAtLeast", value: 5 }, ctx({ x: 5 }))).toBe(true);
    const gy = [
      obj("g1", "p1", { zone: "graveyard", types: ["Land"] }),
      obj("g2", "p1", { zone: "graveyard", types: ["Artifact", "Creature"] }),
      obj("g3", "p1", { zone: "graveyard", types: ["Instant"] }),
    ];
    expect(conditionHolds(world(gy), { kind: "CardTypesInGraveyardAtLeast", value: 4 }, ctx())).toBe(true);
    expect(conditionHolds(world(gy.slice(1)), { kind: "CardTypesInGraveyardAtLeast", value: 4 }, ctx())).toBe(
      false,
    );
  });

  it("CR 702.26a: phasing out is an engine action with the ids", () => {
    const e = parseEffect("Target creature phases out.", newCtx(null));
    const r = applyEffect(world([obj("x", "p2")]), e, ctx({ targets: { 0: ["x"] } }));
    expect(r.actions[0]).toMatchObject({ kind: "PhaseOut", what: { kind: "ObjectIds", ids: ["x"] } });
  });
});

describe("copies, mana triggers and ability statics (T-166b, second pass)", () => {
  it("CR 707.9b: Phyrexian Metamorph and Vesuva enter as copies; Mockingbird's mana-value limit stays Manual", () => {
    expect(fully("Phyrexian Metamorph")[0]).toMatchObject({
      replacement: {
        kind: "EnterAsCopy",
        of: { anyTypes: ["Artifact", "Creature"] },
        tapped: false,
        except: { addTypes: ["Artifact"] },
      },
    });
    expect(fully("Vesuva")[0]).toMatchObject({
      replacement: { kind: "EnterAsCopy", of: { types: ["Land"] }, tapped: true },
    });
    expect(parsed("Mockingbird").partial).toBe(true);
  });

  it("CR 707.9b: token copies keep their exceptions (Irenicus's Vile Duplication, Miirym)", () => {
    expect(fully("Irenicus's Vile Duplication")[0]).toMatchObject({
      effect: { kind: "Copy", object: "Permanent", except: { keywords: ["flying"], nonLegendary: true } },
    });
    expect(fully("Miirym, Sentinel Wyrm")[0]).toMatchObject({
      effect: { kind: "Copy", except: { nonLegendary: true } },
    });
  });

  it('CR 707.9: after a token copy, "it" is not the original (Kiki-Jiki and Molten Echoes stay Manual)', () => {
    expect(parsed("Kiki-Jiki, Mirror Breaker").manual.join(" ")).toContain("Sacrifice it");
    expect(parsed("Molten Echoes").partial).toBe(true);
  });

  it("CR 605.1b: Utopia Sprawl's controller adds the chosen colour; Crypt Ghast adds {B} for each Swamp tapped", () => {
    expect(fully("Utopia Sprawl")[1]).toMatchObject({
      trigger: { kind: "TappedForMana", subject: { kind: "Attached" } },
      effect: {
        kind: "AddMana",
        mana: { kind: "ChosenColour" },
        player: { kind: "ControllerOf", of: { kind: "Attached" } },
      },
    });
    expect(fully("Crypt Ghast")[0]).toMatchObject({
      trigger: {
        kind: "TappedForMana",
        subject: { kind: "Filter", filter: { subtypes: ["Swamp"], controller: "you" } },
      },
      effect: { kind: "AddMana", mana: { kind: "Fixed", symbols: "{B}" } },
    });
  });

  it("CR 106.6: Gwenna's mana pays for creature spells or abilities of creatures", () => {
    expect(fully("Gwenna, Eyes of Gaea")[0]).toMatchObject({
      effect: {
        spendOnly: { zone: "stack", types: ["Creature"] },
        spendOnlyAbilities: { zone: "battlefield", types: ["Creature"] },
      },
    });
  });

  it("CR 601.2f: Ghalta costs {X} less where X is the total power of your creatures", () => {
    expect(fully("Ghalta, Primal Hunger")[0]).toMatchObject({
      effect: {
        kind: "SelfCostReduction",
        amount: { kind: "Total", stat: "power", filter: { types: ["Creature"], controller: "you" } },
      },
    });
  });

  it("CR 701.15a / 602.5 / 613.1f / 603.2d: goad Auras, activated-ability statics, keyword loss, trigger doubling", () => {
    expect(fully("Shiny Impetus")[0]).toMatchObject({
      effect: { kind: "Anthem", power: 2, toughness: 2, goaded: true },
    });
    expect(fully("Training Grounds")[0]).toMatchObject({
      effect: { kind: "ActivatedAbilities", reduce: 2, floorOne: true, of: { controller: "you" } },
    });
    expect(fully("Linvala, Keeper of Silence")[0]).toMatchObject({
      effect: { kind: "ActivatedAbilities", cantActivate: true, of: { controller: "opponent" } },
    });
    expect(fully("Archetype of Imagination")[1]).toMatchObject({
      effect: { kind: "LoseKeyword", keyword: "flying" },
    });
    expect(fully("Wizard's Staff")[1]).toMatchObject({
      effect: { kind: "TriggerAdditionalFrom", source: { kind: "Attached" } },
    });
  });

  it('CR 106.4: mana added by "its controller" goes to that player\'s pool', () => {
    const land = obj("land", "p2", { types: ["Land"], subtypes: ["Forest"] });
    const aura = obj("src", "p1", { types: ["Enchantment"], attachedTo: "land" });
    const e: Effect = {
      kind: "AddMana",
      mana: { kind: "Fixed", symbols: "{G}" },
      player: { kind: "ControllerOf", of: { kind: "Attached" } },
    };
    const r = applyEffect(world([land, aura]), e, ctx());
    expect(r.world.players.find((p) => p.id === "p2")?.manaPool).toBe("{G}");
    expect(pool(r.world)).toBe("");
  });

  it("CR 601.2f: a Total amount sums power over the filter", () => {
    const e = parseEffect(
      "You gain life equal to the total power of creatures you control.",
      newCtx({ kind: "Self" }),
    );
    const r = applyEffect(
      world([obj("a", "p1", { power: 3 }), obj("b", "p1", { power: 4 }), obj("c", "p2", { power: 9 })]),
      e,
      ctx(),
    );
    expect(r.world.players[0]?.life).toBe(47);
  });
});

describe("third pass (T-166b)", () => {
  it("CR 601.2f: Goreclaw discounts creature spells with power 4 or greater", () => {
    expect(fully("Goreclaw, Terror of Qal Sisma")[0]).toMatchObject({
      effect: {
        kind: "CostReduction",
        spells: { types: ["Creature"], power: { op: ">=", value: 4 } },
        amount: 2,
        who: "you",
      },
    });
  });

  it("CR 115.1: Decimate destroys four different targets", () => {
    const d = fully("Decimate")[0] as unknown as {
      effect: { what: { kind: string; refs: { slot: number }[] } };
    };
    expect(d.effect.what.kind).toBe("Union");
    expect(d.effect.what.refs.map((r) => r.slot)).toEqual([0, 1, 2, 3]);
  });

  it("CR 614.1c: Turbulent Springs enters tapped unless your opponents control eight or more lands", () => {
    expect(fully("Turbulent Springs")[0]).toMatchObject({
      replacement: {
        kind: "EntersTapped",
        unless: { kind: "OpponentsControlAtLeast", value: 8, filter: { types: ["Land"] } },
      },
    });
    const lands = Array.from({ length: 8 }, (_, i) => obj(`l${i}`, "p2", { types: ["Land"] }));
    const c = {
      kind: "OpponentsControlAtLeast",
      filter: { zone: "battlefield", types: ["Land"], text: "lands" },
      value: 8,
    } as const;
    expect(conditionHolds(world(lands), c, ctx())).toBe(true);
    expect(conditionHolds(world(lands.slice(1)), c, ctx())).toBe(false);
  });

  it("CR 903.3d: Freyalise can be your commander", () => {
    expect(fully("Freyalise, Llanowar's Fury")[3]).toMatchObject({ effect: { kind: "CanBeCommander" } });
  });
});

describe("review fixes (T-166b)", () => {
  it("CR 113.7a: chosen-type filters and chosen-colour mana use the source's last known information after it left (Icon of Ancestry destroyed in response)", () => {
    const icon = abilities("Icon of Ancestry").find((a) => a.kind === "Activated") as
      | { effect: Effect }
      | undefined;
    if (icon === undefined) throw new Error("no ability");
    const lki = obj("src", "p1", { types: ["Artifact"], chosen: { creatureType: "Elf" } });
    const elfCard = obj("elf", "p1", { zone: "library", subtypes: ["Elf"] });
    const bearCard = obj("bear", "p1", { zone: "library", subtypes: ["Bear"] });
    const w = world([elfCard, bearCard]);
    const lib = {
      ...w,
      players: w.players.map((p) => (p.id === "p1" ? { ...p, library: ["bear", "elf"] } : p)),
    };
    const r = applyEffect(lib, icon.effect, ctx({ sourceLki: lki }));
    expect(r.pending?.decision).toMatchObject({ kind: "Dig", candidates: ["elf"] });
    const mana: Effect = { kind: "AddMana", mana: { kind: "ChosenColour", count: 1 } };
    const gone = applyEffect(
      world([]),
      mana,
      ctx({ sourceLki: obj("src", "p1", { chosen: { colour: "R" } }) }),
    );
    expect(pool(gone.world)).toBe("{R}");
  });

  it("CR 603.2d / 614.1a: implied scopes are explicit (your permanents' triggers, tokens created under your control)", () => {
    expect(fully("Panharmonicon")[0]).toMatchObject({
      effect: { kind: "TriggerAdditional", controller: "you" },
    });
    expect(fully("Anointed Procession")[0]).toMatchObject({
      replacement: { what: "tokens", controller: "you" },
    });
  });
});
