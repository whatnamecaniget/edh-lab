import { describe, expect, it } from "vitest";
import {
  type Ability,
  type Effect,
  newCtx,
  parseCard,
  parseCost,
  parseEffect,
  parseFilter,
  parseMana,
} from "../../../src/rules/effects/index.ts";

/** A one-face card for tests. */
function card(text: string, type = "Instant", name = "Test Card", kw: string[] = []) {
  return { name, type, text, kw };
}

function abilities(
  text: string,
  type = "Instant",
  name = "Test Card",
  kw: string[] = [],
): readonly Ability[] {
  return parseCard(card(text, type, name, kw)).faces[0]?.abilities ?? [];
}

function only(text: string, type = "Instant", name = "Test Card", kw: string[] = []): Ability {
  const a = abilities(text, type, name, kw);
  expect(a).toHaveLength(1);
  return a[0] as Ability;
}

function spell(text: string): Effect {
  const a = only(text);
  if (a.kind !== "Spell") throw new Error(`not a spell ability: ${a.kind}`);
  return a.effect;
}

describe("abilities by kind (CR 113.3)", () => {
  it("CR 113.3a: instant text is a spell ability", () => {
    const a = only("Draw two cards.");
    expect(a.kind).toBe("Spell");
    expect(a.partial).toBe(false);
  });

  it("CR 113.3b / 602.1a: everything before the colon is the cost", () => {
    const a = only("{2}, {T}, Sacrifice a creature: Draw a card.", "Artifact");
    if (a.kind !== "Activated") throw new Error(a.kind);
    expect(a.cost.mana).toBe("{2}");
    expect(a.cost.tap).toBe(true);
    expect(a.cost.parts).toEqual([
      {
        kind: "Sacrifice",
        what: {
          kind: "Choose",
          filter: { zone: "battlefield", types: ["Creature"], text: "creature" },
          count: 1,
        },
      },
    ]);
    expect(a.effect).toEqual({ kind: "Draw", player: { kind: "You" }, amount: 1 });
  });

  it("CR 113.3c / 603.1: When/Whenever/At abilities are triggered", () => {
    const a = only("When this creature enters, draw a card.", "Creature — Human");
    expect(a.kind).toBe("Triggered");
    if (a.kind !== "Triggered") return;
    expect(a.trigger).toEqual({ kind: "EntersBattlefield", subject: { kind: "Self" } });
  });

  it("CR 113.3d: a permanent's statement is a static ability", () => {
    const a = only("You have no maximum hand size.", "Land");
    expect(a).toMatchObject({ kind: "Static", effect: { kind: "NoMaximumHandSize" }, partial: false });
  });

  it("CR 702.1: keyword lines use Scryfall keywords, with parameters", () => {
    const a = abilities("Flying, ward {2}\nEquip {1}", "Artifact Creature — Golem", "Test", [
      "Flying",
      "Ward",
      "Equip",
    ]);
    expect(a.map((x) => (x.kind === "Keyword" ? [x.keyword, x.param ?? ""] : x.kind))).toEqual([
      ["Flying", ""],
      ["Ward", "{2}"],
      ["Equip", "{1}"],
    ]);
  });

  it("CR 207.2c: ability words are stripped; an ability word Scryfall lists as a keyword is not a keyword ability", () => {
    const a = abilities("Corrupted — {T}: Add {C}{C}.", "Artifact", "Test", ["Corrupted"]);
    expect(a).toHaveLength(1);
    expect(a[0]?.kind).toBe("Activated");
    const land = only(
      "Landfall — Whenever a land you control enters, you gain 1 life.",
      "Creature — Elf",
      "Test",
      ["Landfall"],
    );
    expect(land).toMatchObject({
      kind: "Triggered",
      trigger: {
        kind: "EntersBattlefield",
        subject: { kind: "Filter", filter: { types: ["Land"], controller: "you" } },
      },
    });
  });

  it("CR 305.6: a land with a basic land type has the intrinsic mana ability", () => {
    const a = abilities("", "Land — Forest Island");
    expect(a.map((x) => x.kind === "Activated" && x.effect.kind === "AddMana" && x.effect.mana)).toEqual([
      { kind: "Fixed", symbols: "{G}" },
      { kind: "Fixed", symbols: "{U}" },
    ]);
    expect(a.every((x) => x.kind === "Activated" && x.manaAbility)).toBe(true);
  });
});

describe("activated abilities", () => {
  it("CR 605.1a: an untargeted ability that adds mana is a mana ability", () => {
    const a = only("{T}: Add {C}{C}.", "Artifact");
    expect(a).toMatchObject({
      kind: "Activated",
      manaAbility: true,
      effect: { kind: "AddMana", mana: { kind: "Fixed", symbols: "{C}{C}" } },
    });
  });

  it("CR 606.4: loyalty abilities have a loyalty cost and are not mana abilities", () => {
    const a = abilities("+1: Add {R}{R}.\n-3: Exile target creature.", "Legendary Planeswalker — Chandra");
    expect(a.map((x) => x.kind === "Activated" && x.cost.loyalty)).toEqual([1, -3]);
    expect(a[0]).toMatchObject({ loyalty: true, manaAbility: false });
  });

  it("CR 602.5d: 'Activate only as a sorcery' is a timing limit", () => {
    const a = only(
      "{3}: Put a +1/+1 counter on target creature. Activate only as a sorcery and only once each turn.",
      "Artifact",
    );
    if (a.kind !== "Activated") throw new Error(a.kind);
    expect(a.limits).toEqual([{ kind: "SorcerySpeed" }, { kind: "OncePerTurn" }]);
    expect(a.partial).toBe(false);
  });

  it("CR 702.29a: 'Discard ~' costs make a hand ability (channel)", () => {
    const a = only("Channel — {1}{G}, Discard this card: Draw a card.", "Legendary Land", "Test", [
      "Channel",
    ]);
    expect(a).toMatchObject({ kind: "Activated", zone: "hand", cost: { parts: [{ kind: "DiscardSelf" }] } });
  });

  it("CR 602.1a: unknown cost parts are Manual, the rest still parses", () => {
    const c = parseCost("{1}, Behold a Dragon", newCtx());
    expect(c.mana).toBe("{1}");
    expect(c.parts).toEqual([{ kind: "Manual", text: "Behold a Dragon" }]);
  });
});

describe("triggered abilities", () => {
  it("CR 603.6a: ETB of another creature you control", () => {
    const a = only("Whenever another creature you control enters, you gain 1 life.", "Creature — Cleric");
    expect(a).toMatchObject({
      kind: "Triggered",
      trigger: {
        kind: "EntersBattlefield",
        subject: { kind: "Filter", filter: { types: ["Creature"], controller: "you", other: true } },
      },
      effect: { kind: "GainLife", amount: 1 },
    });
  });

  it("CR 700.4: 'dies' and '~ or another creature dies' (Blood Artist)", () => {
    const a = only(
      "Whenever Blood Artist or another creature dies, target player loses 1 life and you gain 1 life.",
      "Creature — Vampire",
      "Blood Artist",
    );
    if (a.kind !== "Triggered") throw new Error(a.kind);
    expect(a.trigger).toEqual({
      kind: "Dies",
      subject: {
        kind: "Filter",
        filter: { zone: "battlefield", types: ["Creature"], other: true, text: "creature" },
        orSelf: true,
      },
    });
    expect(a.effect).toMatchObject({
      kind: "Sequence",
      steps: [
        { kind: "LoseLife", player: { kind: "Target", slot: 0 } },
        { kind: "GainLife", player: { kind: "You" } },
      ],
    });
  });

  it("CR 603.4: an intervening 'if' becomes the trigger's condition", () => {
    const a = only(
      "At the beginning of your upkeep, if you control three or more artifacts, draw a card.",
      "Artifact",
    );
    expect(a).toMatchObject({
      trigger: { kind: "Step", step: "Upkeep", whose: "you" },
      condition: { kind: "YouControl", filter: { types: ["Artifact"] }, count: { op: ">=", value: 3 } },
      effect: { kind: "Draw" },
      partial: false,
    });
  });

  it("CR 603.2: step triggers name whose step (each opponent's end step)", () => {
    const a = only("At the beginning of each opponent's end step, that player loses 1 life.", "Enchantment");
    expect(a).toMatchObject({
      trigger: { kind: "Step", step: "End", whose: "opponent" },
      effect: { kind: "LoseLife", player: { kind: "TriggerPlayer" } },
    });
  });

  it("CR 510.2: combat damage to a player trigger; 'that player' is the damaged player", () => {
    const a = only(
      "Whenever this creature deals combat damage to a player, that player discards a card.",
      "Creature — Specter",
    );
    expect(a).toMatchObject({
      trigger: { kind: "DealsDamage", subject: { kind: "Self" }, combatOnly: true, to: "player" },
      effect: { kind: "Discard", player: { kind: "TriggerPlayer" }, mode: "choice" },
    });
  });

  it("CR 601.2i: cast triggers with a spell filter; 'whenever you cast or copy' sets orCopy", () => {
    const a = only("Whenever you cast or copy an instant or sorcery spell, scry 1.", "Creature — Wizard");
    expect(a).toMatchObject({
      trigger: {
        kind: "Cast",
        caster: "you",
        orCopy: true,
        filter: { zone: "stack", anyTypes: ["Instant", "Sorcery"] },
      },
    });
  });

  it("CR 508.3: attack triggers of self, of a filter, and 'whenever you attack'", () => {
    expect(only("Whenever this creature attacks, draw a card.", "Creature — Cat")).toMatchObject({
      trigger: { kind: "Attacks", subject: { kind: "Self" } },
    });
    expect(
      only("Whenever you attack, create a 1/1 white Soldier creature token.", "Enchantment"),
    ).toMatchObject({ trigger: { kind: "YouAttack" } });
    expect(only("Whenever this creature enters or attacks, scry 1.", "Creature — Cat")).toMatchObject({
      trigger: { kind: "AnyOf" },
    });
  });

  it("CR 608.2c, 122.1 (T-183b): 'it' after 'if ~ …' is the source; 'for each burden counter on ~' counts its counters", () => {
    expect(
      only(
        "At the beginning of your draw step, if this artifact is tapped, it deals 1 damage to you.",
        "Artifact",
      ),
    ).toMatchObject({
      condition: { kind: "SelfTapped", tapped: true },
      effect: { kind: "DealDamage", source: { kind: "Self" }, amount: 1 },
    });
    expect(
      only(
        "At the beginning of your upkeep, you lose 1 life for each burden counter on this artifact.",
        "Artifact",
      ),
    ).toMatchObject({
      effect: { kind: "LoseLife", amount: { kind: "CountersOn", what: { kind: "Self" }, counter: "burden" } },
    });
  });

  it("CR 122.5, 122.8 (T-183b): The Ozolith's 'put those counters' and 'move all counters'", () => {
    const [a, b] = abilities(
      "Whenever a creature you control leaves the battlefield, if it had counters on it, put those counters on The Ozolith.\nAt the beginning of combat on your turn, if The Ozolith has counters on it, you may move all counters from The Ozolith onto target creature.",
      "Legendary Artifact",
      "The Ozolith",
    );
    expect(a).toMatchObject({
      condition: { kind: "HasCounters", of: "TriggerLki" },
      effect: { kind: "MoveCounters", from: "TriggerLki", to: { kind: "Self" } },
    });
    expect(b).toMatchObject({
      condition: { kind: "HasCounters", of: "Self" },
      effect: { kind: "Optional", effect: { kind: "MoveCounters", from: "Self", to: { kind: "Target" } } },
    });
  });

  it("CR 201.5 (T-183b): a legendary two-word name's first name is the card itself; titles and creature types aren't", () => {
    const t = (text: string, name: string) =>
      (only(text, "Legendary Creature — Vampire", name) as { trigger: unknown }).trigger;
    expect(t("Whenever Edgar attacks, draw a card.", "Edgar Markov")).toEqual({
      kind: "Attacks",
      subject: { kind: "Self" },
    });
    expect(t("When Rosie Cotton enters, draw a card.", "Rosie Cotton of South Lane")).toEqual({
      kind: "EntersBattlefield",
      subject: { kind: "Self" },
    });
    expect(t("Whenever a Sliver attacks, draw a card.", "Sliver Overlord")).toMatchObject({
      kind: "Attacks",
      subject: { kind: "Filter" },
    });
    expect(
      t(
        "Whenever you cast another Vampire spell, if Edgar is in the command zone or on the battlefield, draw a card.",
        "Edgar Markov",
      ),
    ).toMatchObject({ kind: "Cast", filter: { subtypes: ["Vampire"], other: true } });
  });

  it("CR 601.2a (T-197): 'cast … from your hand / graveyard / library' records the zone apart from the filter", () => {
    const t = (text: string) => (only(text, "Creature — Human Wizard") as { trigger: unknown }).trigger;
    expect(t("Whenever you cast an instant or sorcery spell from your hand, draw a card.")).toMatchObject({
      kind: "Cast",
      caster: "you",
      from: "hand",
      filter: { anyTypes: ["Instant", "Sorcery"] },
    });
    expect(
      t("Whenever a player casts an instant or sorcery spell from their hand, draw a card."),
    ).toMatchObject({
      kind: "Cast",
      caster: "any",
      from: "hand",
    });
    expect(t("Whenever you cast a Dragon creature spell from your graveyard, draw a card.")).toMatchObject({
      kind: "Cast",
      from: "graveyard",
      filter: { subtypes: ["Dragon"] },
    });
    expect(t("Whenever you cast a creature spell from your library, draw a card.")).toMatchObject({
      kind: "Cast",
      from: "library",
    });
    expect(
      t(
        "Whenever you cast an instant or sorcery spell with mana value 5 or greater from your hand, draw a card.",
      ),
    ).toMatchObject({ kind: "Cast", from: "hand" });
  });

  it("CR 122.6a (T-197): 'you put … counters on …' is read with the player who puts them; a comma list stays one condition", () => {
    const t = (text: string, name = "Test Card") =>
      (only(text, "Creature — Human Wizard", name) as { trigger: unknown }).trigger;
    expect(
      t(
        "Whenever you put one or more +1/+1 counters on a creature you control, you may draw that many cards.",
      ),
    ).toMatchObject({ kind: "CountersPut", counter: "+1/+1", by: "you", subject: { kind: "Filter" } });
    expect(
      t("Whenever you put one or more counters on a creature you don't control, draw a card."),
    ).toMatchObject({
      kind: "CountersPut",
      by: "you",
    });
    // CR 205.3: "a Goblin, Orc, or Army you control" is one subject, not "a Goblin" and an effect "Orc, or Army …"
    expect(
      t(
        "Whenever you put one or more counters on a Goblin, Orc, or Army you control, The Great Goblin deals 2 damage to target opponent.",
        "The Great Goblin",
      ),
    ).toMatchObject({
      kind: "CountersPut",
      subject: { kind: "Filter", filter: { subtypes: ["Goblin", "Orc", "Army"], controller: "you" } },
    });
    // An unread list keeps all its items for the reminder's words.
    expect(t("Whenever you cast an instant, sorcery, or Wizard spell, you may draw a card.")).toEqual({
      kind: "Manual",
      text: "Whenever you cast an instant, sorcery, or Wizard spell",
    });
  });

  it("CR 603.10a (T-197): 'one or more [creature] cards leave your graveyard'", () => {
    const t = (text: string) => (only(text, "Artifact") as { trigger: unknown }).trigger;
    expect(t("Whenever one or more cards leave your graveyard, you gain 1 life.")).toEqual({
      kind: "LeavesGraveyard",
      whose: "you",
      oneOrMore: true,
    });
    expect(t("Whenever an instant or sorcery card leaves your graveyard, you gain 1 life.")).toMatchObject({
      kind: "LeavesGraveyard",
      whose: "you",
      oneOrMore: false,
      filter: { anyTypes: ["Instant", "Sorcery"] },
    });
    expect(
      t("Whenever one or more artifact and/or creature cards leave your graveyard, you gain 1 life."),
    ).toMatchObject({
      kind: "LeavesGraveyard",
      oneOrMore: true,
      filter: { anyTypes: ["Artifact", "Creature"] },
    });
  });

  it("CR 508.3d, 508.3e, 506.5 (T-183b): who attacks, whom, with how many, alone, battalion", () => {
    const t = (text: string) => (only(text, "Creature — Cat") as { trigger: unknown }).trigger;
    expect(t("Whenever you attack a player, create a Lander token.")).toEqual({
      kind: "YouAttack",
      defender: "player",
    });
    expect(t("Whenever a player attacks with three or more creatures, you draw a card.")).toEqual({
      kind: "YouAttack",
      player: "any",
      min: 3,
    });
    expect(t("Whenever an opponent attacks you, you gain 1 life.")).toEqual({
      kind: "YouAttack",
      player: "opponent",
      defender: "you",
    });
    expect(t("Whenever you attack with one or more Elves, draw a card.")).toMatchObject({
      kind: "YouAttack",
      with: { subtypes: ["Elf"] },
    });
    expect(
      t("Whenever a creature you control attacks alone, it gets +1/+1 until end of turn."),
    ).toMatchObject({
      kind: "Attacks",
      alone: true,
      subject: { kind: "Filter", filter: { controller: "you" } },
    });
    expect(
      t("Whenever a creature attacks you or a planeswalker you control, you gain 1 life."),
    ).toMatchObject({
      kind: "Attacks",
      defender: "yours",
    });
    expect(t("Whenever this creature and at least two other creatures attack, draw a card.")).toEqual({
      kind: "Attacks",
      subject: { kind: "Self" },
      others: 2,
    });
    // "other" attackers, "one of your opponents" for a player that attacks: left to players (Manual)
    expect(t("Whenever you attack with one or more other creatures with flying, draw a card.")).toMatchObject(
      {
        kind: "Manual",
      },
    );
  });

  it("CR 715.2: Saga chapters are triggered abilities", () => {
    const a = abilities("I, II — Draw a card.\nIII — Create a Treasure token.", "Enchantment — Saga");
    expect(a.map((x) => x.kind === "Triggered" && x.trigger)).toEqual([
      { kind: "Chapter", chapters: [1, 2] },
      { kind: "Chapter", chapters: [3] },
    ]);
  });

  it("CR 603.1: an unknown trigger condition is Manual but the effect still parses", () => {
    const a = only("Whenever an opponent commits a crime, draw a card.", "Enchantment");
    if (a.kind !== "Triggered") throw new Error(a.kind);
    expect(a.trigger.kind).toBe("Manual");
    expect(a.effect.kind).toBe("Draw");
    expect(a.partial).toBe(true);
  });
});

describe("replacement and static abilities", () => {
  it("CR 614.1c: enters tapped, with an 'unless' condition, and the shock-land payment", () => {
    expect(only("This land enters tapped.", "Land")).toMatchObject({
      kind: "Replacement",
      replacement: { kind: "EntersTapped" },
    });
    expect(
      only("This land enters tapped unless you control two or fewer other lands.", "Land"),
    ).toMatchObject({
      replacement: {
        kind: "EntersTapped",
        unless: {
          kind: "YouControl",
          filter: { types: ["Land"], other: true },
          count: { op: "<=", value: 2 },
        },
      },
    });
    const shock = abilities(
      "As this land enters, you may pay 2 life. If you don't, it enters tapped.",
      "Land — Island Swamp",
      "Watery Grave",
    );
    expect(shock[0]).toMatchObject({
      kind: "Replacement",
      replacement: { kind: "EntersTapped", unlessPay: { parts: [{ kind: "PayLife", amount: 2 }] } },
    });
  });

  it("CR 614.1c: enters with counters", () => {
    expect(only("This creature enters with four +1/+1 counters on it.", "Creature — Hydra")).toMatchObject({
      replacement: { kind: "EntersWithCounters", counter: "+1/+1", amount: 4 },
    });
  });

  it("CR 614.1a: other 'if … would' replacements are flagged Manual replacements", () => {
    const a = only("If a creature you control would die, exile it instead.", "Enchantment");
    expect(a).toMatchObject({ kind: "Replacement", replacement: { kind: "Manual" }, partial: true });
  });

  it("CR 613.4c: anthems with keywords, other, and equipment", () => {
    expect(only("Other Elves you control get +1/+1 and have deathtouch.", "Creature — Elf")).toMatchObject({
      effect: {
        kind: "Anthem",
        what: { kind: "All", filter: { subtypes: ["Elf"], other: true, controller: "you" } },
        power: 1,
        toughness: 1,
        keywords: ["deathtouch"],
      },
    });
    expect(only("Equipped creature gets +2/+0.", "Artifact — Equipment")).toMatchObject({
      effect: { kind: "Anthem", what: { kind: "Attached" }, power: 2, toughness: 0 },
    });
  });

  it("CR 601.2f: cost reductions and additional costs", () => {
    expect(
      only("Instant and sorcery spells you cast cost {1} less to cast.", "Creature — Goblin"),
    ).toMatchObject({
      effect: {
        kind: "CostReduction",
        amount: 1,
        who: "you",
        spells: { zone: "stack", anyTypes: ["Instant", "Sorcery"] },
      },
    });
    const a = abilities(
      "As an additional cost to cast this spell, sacrifice a creature.\nDraw two cards.",
      "Sorcery",
    );
    expect(a[0]).toMatchObject({ kind: "Static", effect: { kind: "AdditionalCost" } });
    expect(a[1]).toMatchObject({ kind: "Spell", effect: { kind: "Draw", amount: 2 } });
  });
});

describe("spell effects: primitives", () => {
  it("CR 115.4: 'any target' allows creatures, planeswalkers, battles and players", () => {
    expect(spell("Test Card deals 3 damage to any target.")).toMatchObject({
      kind: "DealDamage",
      amount: 3,
      to: {
        kind: "Target",
        spec: { players: "any", filter: { anyTypes: ["Creature", "Planeswalker", "Battle"] } },
      },
    });
  });

  it("CR 120.3: damage to each creature and each player is a union of recipients", () => {
    const e = spell("Test Card deals 2 damage to each creature and each player.");
    expect(e).toMatchObject({
      kind: "DealDamage",
      to: { kind: "Union", refs: [{ kind: "All" }, { kind: "Players", who: "each" }] },
    });
  });

  it("CR 601.2d: divided damage among targets", () => {
    expect(
      spell("Test Card deals 4 damage divided as you choose among any number of targets."),
    ).toMatchObject({ kind: "DealDamage", divided: true, amount: 4 });
  });

  it("CR 701.8a / 701.13a / 400.7: destroy, exile and bounce", () => {
    expect(spell("Destroy target nonland permanent.")).toMatchObject({
      kind: "Destroy",
      what: { kind: "Target", spec: { filter: { notTypes: ["Land"] } } },
    });
    expect(spell("Exile target card from a graveyard.")).toMatchObject({
      kind: "Exile",
      what: { kind: "Target", spec: { filter: { zone: "graveyard", owner: "any" } } },
    });
    expect(spell("Return target creature to its owner's hand.")).toMatchObject({ kind: "Bounce" });
    expect(spell("Destroy all creatures. They can't be regenerated.")).toEqual({
      kind: "Destroy",
      what: { kind: "All", filter: { zone: "battlefield", types: ["Creature"], text: "creatures" } },
      noRegenerate: true,
    });
  });

  it("CR 701.6a: counter target spell, with a spell filter", () => {
    expect(spell("Counter target noncreature spell.")).toMatchObject({
      kind: "Counter",
      what: { spec: { filter: { zone: "stack", notTypes: ["Creature"] } } },
    });
  });

  it("CR 118.12: 'unless its controller pays' wraps the effect", () => {
    expect(spell("Counter target spell unless its controller pays {3}.")).toMatchObject({
      kind: "UnlessPays",
      payer: { kind: "ControllerOf", of: { kind: "Target", slot: 0 } },
      cost: { mana: "{3}" },
      effect: { kind: "Counter" },
    });
  });

  it("CR 111.4 / 701.7a: creature tokens get name, P/T, colours, types and keywords", () => {
    expect(spell("Create two 1/1 white Spirit creature tokens with flying.")).toEqual({
      kind: "CreateToken",
      controller: { kind: "You" },
      count: 2,
      token: {
        name: "Spirit",
        power: 1,
        toughness: 1,
        colours: "W",
        types: ["Creature"],
        subtypes: ["Spirit"],
        supertypes: [],
        keywords: ["flying"],
        abilities: [],
      },
    });
    expect(spell("Create a 1/1 colorless Thopter artifact creature token with flying.")).toMatchObject({
      token: { colours: "", types: ["Artifact", "Creature"] },
    });
  });

  it("CR 111.10a: predefined tokens (Treasure) carry their ability", () => {
    expect(spell("Create a tapped Treasure token.")).toMatchObject({
      kind: "CreateToken",
      tapped: true,
      token: {
        name: "Treasure",
        types: ["Artifact"],
        abilities: ["{T}, Sacrifice this token: Add one mana of any color."],
      },
    });
  });

  it("CR 701.16a: investigate creates a Clue", () => {
    expect(spell("Investigate.")).toMatchObject({ kind: "CreateToken", token: { name: "Clue" } });
  });

  it("CR 122.6: put and remove counters", () => {
    expect(spell("Put two +1/+1 counters on target creature.")).toMatchObject({
      kind: "AddCounters",
      counter: "+1/+1",
      amount: 2,
    });
    expect(spell("Put a +1/+1 counter on each creature you control.")).toMatchObject({
      kind: "AddCounters",
      what: { kind: "All" },
    });
  });

  it("CR 611.2a: pumps last until end of turn", () => {
    expect(spell("Target creature gets +3/+3 and gains trample until end of turn.")).toMatchObject({
      kind: "Pump",
      power: 3,
      toughness: 3,
      keywords: ["trample"],
      duration: "EndOfTurn",
    });
    expect(spell("Creatures you control gain indestructible until end of turn.")).toMatchObject({
      kind: "Pump",
      what: { kind: "All", filter: { controller: "you" } },
    });
    expect(spell("Target creature gets -2/-2 until end of turn.")).toMatchObject({
      kind: "Pump",
      power: -2,
      toughness: -2,
    });
  });

  it("CR 701.22a / 701.25a / 701.17a: scry, surveil, mill", () => {
    expect(spell("Scry 2.")).toEqual({ kind: "Scry", player: { kind: "You" }, amount: 2 });
    expect(spell("Surveil 1.")).toEqual({ kind: "Surveil", player: { kind: "You" }, amount: 1 });
    expect(spell("Target player mills three cards.")).toMatchObject({
      kind: "Mill",
      amount: 3,
      player: { kind: "Target" },
    });
  });

  it("CR 701.23a: search the library (to hand, to battlefield tapped, Cultivate split, tutor to top)", () => {
    expect(
      spell("Search your library for a card, put that card into your hand, then shuffle."),
    ).toMatchObject({ kind: "SearchLibrary", count: 1, to: "hand", shuffle: true });
    expect(
      spell("Search your library for a basic land card, put it onto the battlefield tapped, then shuffle."),
    ).toMatchObject({
      kind: "SearchLibrary",
      to: "battlefield",
      tapped: true,
      filter: { zone: "library", supertypes: ["Basic"], types: ["Land"] },
    });
    expect(
      spell(
        "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.",
      ),
    ).toMatchObject({ to: "split", count: 2 });
    expect(spell("Search your library for a card, then shuffle and put that card on top.")).toMatchObject({
      to: "top",
    });
  });

  it("CR 701.20e: look at the top N, take some (dig)", () => {
    expect(
      spell(
        "Look at the top seven cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order.",
      ),
    ).toMatchObject({
      kind: "Dig",
      look: 7,
      take: 2,
      rest: "bottom",
    });
  });

  it("CR 106.1: mana production forms", () => {
    const ctx = newCtx();
    expect(parseMana("{R} or {G}", ctx)).toEqual({ kind: "OneOf", options: ["{R}", "{G}"], count: 1 });
    expect(parseMana("two mana in any combination of colors", ctx)).toEqual({
      kind: "AnyColour",
      count: 2,
      sameColour: false,
    });
    expect(parseMana("{G} for each creature you control", ctx)).toMatchObject({
      kind: "Fixed",
      symbols: "{G}",
      times: { kind: "Count" },
    });
  });

  it("CR 903.4f: commander colour identity mana", () => {
    expect(parseMana("one mana of any color in your commander's color identity", newCtx())).toEqual({
      kind: "CommanderIdentity",
      count: 1,
    });
  });

  it("CR 701.14a: fight", () => {
    expect(spell("Target creature you control fights target creature you don't control.")).toMatchObject({
      kind: "Fight",
      a: { kind: "Target", slot: 0 },
      b: { kind: "Target", slot: 1, spec: { filter: { controller: "notYou" } } },
    });
  });

  it("CR 701.15a / 701.34a / 701.19a: goad, proliferate, regenerate", () => {
    expect(spell("Goad target creature.")).toMatchObject({ kind: "Goad" });
    expect(spell("Proliferate.")).toEqual({ kind: "Proliferate" });
    expect(spell("Regenerate target creature.")).toMatchObject({ kind: "Regenerate" });
  });

  it("CR 726.1 / 500.7 / 500.8: monarch, extra turn, extra combat", () => {
    expect(spell("You become the monarch.")).toMatchObject({ kind: "BecomeMonarch" });
    expect(spell("Take an extra turn after this one.")).toMatchObject({ kind: "ExtraTurn" });
    expect(spell("After this phase, there is an additional combat phase.")).toMatchObject({
      kind: "ExtraCombat",
    });
  });

  it("CR 701.13a: exile a player's graveyard", () => {
    expect(spell("Exile target player's graveyard.")).toMatchObject({
      kind: "Exile",
      what: { kind: "ZoneOf", zone: "graveyard", player: { kind: "Target" } },
    });
  });
});

describe("structure: sequences, optional, conditional, modal", () => {
  it("CR 608.2c: sentences run in order; the subject carries across 'then' and 'and'", () => {
    expect(spell("Target player draws two cards, then discards two cards.")).toEqual({
      kind: "Sequence",
      steps: [
        { kind: "Draw", player: expect.objectContaining({ kind: "Target", slot: 0 }), amount: 2 },
        {
          kind: "Discard",
          player: expect.objectContaining({ kind: "Target", slot: 0 }),
          amount: 2,
          mode: "choice",
        },
      ],
    });
    expect(spell("Target player draws two cards and loses 2 life.")).toMatchObject({
      steps: [
        { kind: "Draw", player: { slot: 0 } },
        { kind: "LoseLife", player: { slot: 0 } },
      ],
    });
  });

  it("CR 608.2h: 'its controller' and 'its power' after an exile read the exiled object", () => {
    expect(spell("Exile target creature. Its controller gains life equal to its power.")).toEqual({
      kind: "Sequence",
      steps: [
        { kind: "Exile", what: expect.objectContaining({ kind: "Target", slot: 0 }) },
        {
          kind: "GainLife",
          player: { kind: "ControllerOf", of: { kind: "Previous" } },
          amount: { kind: "PowerOf", of: { kind: "Previous" } },
        },
      ],
    });
  });

  it("CR 118.12: 'You may … If you do, …' is an optional with a follow-up", () => {
    expect(spell("You may sacrifice a creature. If you do, draw two cards.")).toMatchObject({
      kind: "Optional",
      who: { kind: "You" },
      effect: { kind: "Sacrifice" },
      ifDone: { kind: "Draw", amount: 2 },
    });
  });

  it("CR 118.12: 'If you do' after a mandatory step checks that it happened", () => {
    expect(spell("Sacrifice a creature. If you do, draw a card.")).toMatchObject({
      kind: "Sequence",
      steps: [{ kind: "Sacrifice" }, { kind: "Conditional", condition: { kind: "DidPrevious" } }],
    });
  });

  it("CR 608.2c: 'If …, … instead' replaces the previous step", () => {
    expect(spell("Draw a card. If you control a Wizard, draw two cards instead.")).toMatchObject({
      kind: "Conditional",
      condition: { kind: "YouControl", filter: { subtypes: ["Wizard"] } },
      ifTrue: { kind: "Draw", amount: 2 },
      otherwise: { kind: "Draw", amount: 1 },
    });
  });

  it("CR 702.33a: kicker condition", () => {
    expect(spell("Draw a card. If this spell was kicked, draw two cards instead.")).toMatchObject({
      kind: "Conditional",
      condition: { kind: "Kicked" },
      ifTrue: { kind: "Draw", amount: 2 },
      otherwise: { kind: "Draw", amount: 1 },
    });
  });

  it("CR 700.2: modal spells keep each mode's text, with separate target slots", () => {
    const e = spell("Choose one —\n• Destroy target artifact.\n• Destroy target enchantment.");
    expect(e).toMatchObject({
      kind: "Modal",
      min: 1,
      max: 1,
      texts: ["Destroy target artifact.", "Destroy target enchantment."],
    });
    if (e.kind !== "Modal") return;
    expect(e.modes.map((m) => (m.kind === "Destroy" && m.what.kind === "Target" ? m.what.slot : -1))).toEqual(
      [0, 1],
    );
  });

  it("CR 702.172a: spree modes carry their additional costs", () => {
    const a = abilities("Spree\n+ {1} — Draw a card.\n+ {2} — Create a Treasure token.", "Instant", "Test", [
      "Spree",
    ]);
    const s = a.find((x) => x.kind === "Spell");
    expect(s).toMatchObject({ effect: { kind: "Modal", min: 1, max: 2, modeCosts: ["{1}", "{2}"] } });
  });

  it("CR 107.3: 'where X is' binds X for the sentence", () => {
    expect(
      spell("Create X 1/1 red Goblin creature tokens, where X is the number of Goblins you control."),
    ).toMatchObject({
      kind: "CreateToken",
      count: { kind: "Count", filter: { subtypes: ["Goblin"], controller: "you" } },
    });
  });
});

describe("more templates", () => {
  it("CR 603.7: 'at the beginning of the next end step' makes a delayed trigger", () => {
    const e = parseEffect(
      "Return target creature card from your graveyard to the battlefield. It gains haste. Exile it at the beginning of the next end step.",
      newCtx(),
    );
    expect(e).toMatchObject({
      kind: "Sequence",
      steps: [
        { kind: "ReturnFromGraveyard" },
        { kind: "Pump", duration: "Permanent" },
        { kind: "Delayed", step: "End", effect: { kind: "Exile" } },
      ],
    });
  });

  it("CR 603.12: 'When you do' is a reflexive trigger after an optional action", () => {
    const e = parseEffect("You may sacrifice an artifact. When you do, destroy target creature.", newCtx());
    expect(e).toMatchObject({ kind: "Optional", ifDone: { kind: "Reflexive", effect: { kind: "Destroy" } } });
  });

  it.each([
    "You may discard a card. When you do, put a +1/+1 counter on target attacking creature. It gains trample until end of turn.",
    "You may pay {2}{G}. When you do, put a +1/+1 counter on target creature. That creature gains trample until end of turn.",
  ])(
    "CR 603.12: the sentence after a reflexive trigger that gives its target a keyword is part of it: %s",
    (text) => {
      const e = parseEffect(text, newCtx());
      expect(e).toMatchObject({
        kind: "Optional",
        ifDone: {
          kind: "Reflexive",
          effect: {
            kind: "Sequence",
            steps: [
              { kind: "AddCounters", what: { kind: "Target", slot: 0 } },
              { kind: "Pump", what: { kind: "Target", slot: 0 }, keywords: ["trample"] },
            ],
          },
        },
      });
    },
  );

  it("CR 106.6: a spending restriction is kept on the mana", () => {
    const a = only(
      "{T}: Add one mana of any color. Spend this mana only to cast a creature spell.",
      "Artifact",
    );
    expect(a).toMatchObject({
      manaAbility: true,
      effect: { kind: "AddMana", spendOnly: { zone: "stack", types: ["Creature"] } },
    });
  });

  it("CR 601.2f: '~ costs {1} less to cast for each …' is a self cost reduction", () => {
    const a = abilities(
      "This spell costs {1} less to cast for each creature on the battlefield.\nDestroy all creatures.",
      "Sorcery",
    );
    expect(a[0]).toMatchObject({
      kind: "Static",
      effect: { kind: "SelfCostReduction", amount: { kind: "Count", filter: { types: ["Creature"] } } },
    });
    expect(a[1]).toMatchObject({ kind: "Spell", effect: { kind: "Destroy" } });
  });

  it("CR 613.1f: quoted abilities granted by a static ability are kept as text", () => {
    expect(only('Creatures you control have "{T}: Add one mana of any color."', "Enchantment")).toMatchObject(
      {
        effect: { kind: "Anthem", abilities: ["{T}: Add one mana of any color."] },
      },
    );
  });

  it("CR 601.2i: 'casts their first noncreature spell each turn' counts spells", () => {
    expect(
      only(
        "Whenever an opponent casts their first noncreature spell each turn, draw a card unless that player pays {1}.",
        "Artifact Creature — Golem",
      ),
    ).toMatchObject({
      trigger: { kind: "Cast", caster: "opponent", nth: 1, filter: { notTypes: ["Creature"] } },
      effect: { kind: "UnlessPays", payer: { kind: "TriggerPlayer" } },
    });
  });

  it("CR 608.2c: a trailing 'if' with a readable condition is a conditional", () => {
    expect(spell("Draw a card if you control a Wizard.")).toMatchObject({
      kind: "Conditional",
      condition: { kind: "YouControl" },
      ifTrue: { kind: "Draw" },
    });
  });

  it("CR 701.26b: 'untap up to two lands' lets you choose", () => {
    expect(spell("Untap up to two lands.")).toMatchObject({
      kind: "Untap",
      what: { kind: "Choose", count: 2, upTo: true, filter: { types: ["Land"] } },
    });
    // any lands, not only yours
    const e = spell("Untap up to two lands.");
    expect(e.kind === "Untap" && e.what.kind === "Choose" && e.what.filter.controller).toBeUndefined();
  });
});

describe("review fixes: who acts, how many modes, what X is", () => {
  it("CR 608.2c: 'Its controller may search their library' searches that player's library (Path to Exile)", () => {
    const e = spell(
      "Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.",
    );
    if (e.kind !== "Sequence") throw new Error(e.kind);
    const controllerOf = { kind: "ControllerOf", of: { kind: "Previous" } };
    expect(e.steps[1]).toMatchObject({
      kind: "Optional",
      who: controllerOf,
      effect: { kind: "SearchLibrary", player: controllerOf, tapped: true },
    });
  });

  it("CR 608.2c: 'that player may … your …' is ambiguous and stays Manual; 'each player may' is Manual", () => {
    expect(spell("Target opponent may draw a card. If they do, you draw a card.").kind).not.toBe("Optional");
    expect(spell("Each player may draw a card.").kind).toBe("Manual");
  });

  it("CR 700.2: 'Choose one or more' allows every mode; escalate is kept (CR 702.120a)", () => {
    const e = spell(
      "Choose one or more —\n• Exile all artifacts.\n• Exile all creatures.\n• Exile all enchantments.\n• Exile all graveyards.",
    );
    expect(e).toMatchObject({ kind: "Modal", min: 1, max: 4 });
    const a = abilities("Escalate {1}\nChoose one or both —\n• Draw a card.\n• Scry 2.", "Instant", "Test", [
      "Escalate",
    ]);
    expect(a.find((x) => x.kind === "Spell")).toMatchObject({
      effect: { kind: "Modal", min: 1, max: 2, escalate: "{1}" },
    });
  });

  it("CR 107.3 / 608.2h: X from a sacrificed creature's power is bound to that creature, never guessed (Ghoulcaller Gisa)", () => {
    const a = only(
      "{B}, {T}, Sacrifice another creature: Create X 2/2 black Zombie creature tokens, where X is the sacrificed creature's power.",
      "Legendary Creature — Human Wizard",
    );
    // the engine passes the sacrificed creature's last known information as EffectContext.paidLki (T-166b)
    expect(a).toMatchObject({ partial: false, effect: { count: { kind: "Sacrificed", stat: "power" } } });
  });

  it("CR 107.3: {X} in an 'unless' cost is bound to its definition (Esper Sentinel)", () => {
    const a = only(
      "Whenever an opponent casts their first noncreature spell each turn, draw a card unless that player pays {X}, where X is this creature's power.",
      "Artifact Creature — Human Soldier",
      "Esper Sentinel",
    );
    expect(a).toMatchObject({
      partial: false,
      effect: { kind: "UnlessPays", cost: { mana: "{X}" }, x: { kind: "PowerOf", of: { kind: "Self" } } },
    });
    expect(spell("Draw a card unless target opponent pays {X}.").kind).toBe("Manual");
  });

  it("CR 603.2c: 'one or more creatures … deal combat damage' is a batch trigger", () => {
    const a = only(
      "Whenever one or more creatures you control deal combat damage to a player, draw a card.",
      "Enchantment",
    );
    expect(a).toMatchObject({
      trigger: { kind: "DealsDamage", subject: { kind: "Filter", oneOrMore: true }, combatOnly: true },
    });
  });
});

describe("audit findings", () => {
  it("CR 107.3: a filter compared with X from 'where X is' stays Manual (Scourge of Fleets)", () => {
    const a = only(
      "When this creature enters, return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of Islands you control.",
      "Creature — Kraken",
    );
    expect(a.partial).toBe(true);
  });

  it("CR 102.3: 'each other opponent' is not every opponent (Kediss stays Manual)", () => {
    const a = only(
      "Whenever a commander you control deals combat damage to an opponent, it deals that much damage to each other opponent.",
      "Legendary Creature — Elemental Lizard",
    );
    expect(a.partial).toBe(true);
  });

  it("CR 113.1a: 'this creature' inside a granted quoted ability names the creature that gets it", () => {
    const a = only(
      'Creatures you control have "Whenever this creature attacks, draw a card."',
      "Enchantment",
    );
    expect(a).toMatchObject({ effect: { abilities: ["Whenever this creature attacks, draw a card."] } });
  });

  it("CR 207.2d: a prefix Scryfall lists as a keyword (Unlock Ability, Max speed) is kept, so the line is Manual", () => {
    const a = abilities("Unlock Ability — Creatures you control have trample.", "Enchantment", "T", [
      "Unlock Ability",
    ]);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: "Static", partial: true });
    const b = abilities("Max speed — {T}: Add {R}.", "Creature — Goblin", "T", ["Max speed"]);
    expect(b[0]?.partial).toBe(true);
    const flavor = only(
      "Hollow Vengeance — Whenever this creature attacks, draw a card.",
      "Creature — Spirit",
    );
    expect(flavor).toMatchObject({ kind: "Triggered", partial: false });
  });
});

describe("audit findings 2", () => {
  it("CR 120.1: 'this creature deals damage equal to its power' uses the source's power, not the spell's (Gleeful Arsonist)", () => {
    const a = only(
      "Whenever an opponent casts a noncreature spell, this creature deals damage equal to its power to that player.",
      "Creature — Human Shaman",
    );
    expect(a).toMatchObject({
      effect: {
        kind: "DealDamage",
        source: { kind: "Self" },
        amount: { kind: "PowerOf", of: { kind: "Self" } },
        to: { kind: "TriggerPlayer" },
      },
    });
  });
});

describe("audit findings 3", () => {
  it("CR 608.2c: after 'put a counter on this creature', 'it' is this creature (Kappa Cannoneer)", () => {
    const a = only(
      "Whenever this creature or another artifact you control enters, put a +1/+1 counter on this creature. It can't be blocked this turn.",
      "Artifact Creature — Turtle Warrior",
    );
    expect(a).toMatchObject({
      effect: {
        steps: [
          { kind: "AddCounters", what: { kind: "Self" } },
          { kind: "CombatRestriction", what: { kind: "Self" } },
        ],
      },
    });
  });

  it("CR 102.3: 'each other player' after another player's trigger is not read as 'other than you' (Zenith Chronicler)", () => {
    const a = only(
      "Whenever a player casts their first multicolored spell each turn, each other player draws a card.",
      "Creature — Human Wizard",
    );
    expect(a.partial).toBe(true);
    expect(spell("You draw two cards and each other player draws a card.")).toMatchObject({
      steps: [{ kind: "Draw" }, { kind: "Draw", player: { kind: "Players", who: "others" } }],
    });
  });
});

describe("no false positives: unknown words stay Manual", () => {
  it("CR 205.3m: a word that is no card type, subtype or known qualifier fails the whole description", () => {
    expect(parseFilter("creature with the chosen name")).toBeNull();
    expect(parseFilter("artifact, enchantment, or nonbasic land")).toBeNull();
  });

  it("CR 608.2c: an unparsed sentence becomes Manual and marks the ability partial", () => {
    const a = only("Each player chooses a creature they control. Destroy the rest.");
    expect(a.partial).toBe(true);
  });

  it("CR 107.3: an unparsed 'where X is' is Manual, never a chosen X", () => {
    const e = spell("Draw X cards, where X is the number of times you've cast a spell named Fireball.");
    expect(e.kind).toBe("Manual");
  });

  it("CR 608.2c: 'discards two cards' with no subject is never read as 'you discard'", () => {
    const e = parseEffect("Discards two cards.", newCtx());
    expect(e.kind).toBe("Manual");
  });
});
