import { describe, expect, it } from "vitest";
import type { TargetOption, TargetSpec } from "../../../src/rules/targeting/index.ts";
import { allTargetSpecs, parseOracleTargets } from "../../../src/rules/targeting/index.ts";

/** Parses one-ability text and returns its specs (modes flattened). */
function specs(text: string, name = "Test Card", typeLine = "Instant"): TargetSpec[] {
  const parsed = parseOracleTargets(text, { name, typeLine });
  expect(parsed.status, JSON.stringify(parsed, null, 1)).toBe("parsed");
  return parsed.abilities.flatMap((a) => allTargetSpecs(a));
}
function one(text: string, name?: string, typeLine?: string): TargetSpec {
  const s = specs(text, name, typeLine);
  expect(s).toHaveLength(1);
  return s[0] as TargetSpec;
}
const perm = (spec: TargetSpec, i = 0) => {
  const o = spec.options[i] as TargetOption;
  expect(o.kind).toBe("permanent");
  return (o as Extract<TargetOption, { kind: "permanent" }>).filter;
};

describe("parse target phrases", () => {
  it("CR 115.1a: 'target creature' is one creature permanent", () => {
    const s = one("Exile target creature. Its controller gains life equal to its power.");
    expect(s).toMatchObject({ min: 1, max: 1, text: "target creature" });
    expect(perm(s)).toEqual({ types: ["Creature"] });
  });

  it("CR 115.2: only permanents unless the text names another zone, player or the stack", () => {
    const s = one("Destroy target permanent.");
    expect(s.options).toEqual([{ kind: "permanent", filter: {} }]);
  });

  it("CR 109.4: 'you control' / 'an opponent controls' / 'you don't control' set the controller", () => {
    expect(
      perm(one("Target creature you control gains indestructible until end of turn.")).controller,
    ).toEqual({
      rel: "you",
    });
    expect(perm(one("Destroy target creature an opponent controls.")).controller).toEqual({
      rel: "opponent",
    });
    expect(perm(one("Return target nonland permanent you don't control to its owner's hand."))).toEqual({
      notTypes: ["Land"],
      controller: { rel: "notYou" },
    });
    expect(perm(one("Destroy target creature defending player controls.")).controller).toEqual({
      rel: "defending",
    });
  });

  it("CR 205.4b: 'nonland' and 'noncreature' exclude a type", () => {
    expect(perm(one("Exile target nonland permanent."))).toEqual({ notTypes: ["Land"] });
    const s = one("Counter target noncreature spell.");
    expect(s.options).toEqual([{ kind: "spell", filter: { notTypes: ["Creature"] } }]);
  });

  it("CR 115.1: 'target artifact or enchantment' is two alternatives", () => {
    const s = one("Destroy target artifact or enchantment.");
    expect(s.options).toEqual([
      { kind: "permanent", filter: { types: ["Artifact"] } },
      { kind: "permanent", filter: { types: ["Enchantment"] } },
    ]);
  });

  it("CR 115.1: a shared controller qualifier applies to every alternative", () => {
    const s = one("Destroy target artifact, creature, or enchantment an opponent controls.");
    expect(s.options).toHaveLength(3);
    for (const o of s.options) expect(o).toMatchObject({ filter: { controller: { rel: "opponent" } } });
  });

  it("CR 601.2c: 'up to two target creatures' lets the player choose zero to two", () => {
    expect(one("Tap up to two target creatures.")).toMatchObject({ min: 0, max: 2 });
    expect(one("Return up to one target creature to its owner's hand.")).toMatchObject({ min: 0, max: 1 });
    expect(one("Two target creatures each get +1/+1 until end of turn.")).toMatchObject({ min: 2, max: 2 });
    expect(one("Exile any number of target creatures.")).toMatchObject({ min: 0, max: null });
    expect(one("Tap X target creatures.")).toMatchObject({ min: 0, max: null, variable: "X" });
  });

  it("CR 115.1: 'target player' and 'target opponent'", () => {
    expect(one("Target player draws two cards.").options).toEqual([{ kind: "player", who: { rel: "any" } }]);
    expect(one("Target opponent loses 3 life.").options).toEqual([
      { kind: "player", who: { rel: "opponent" } },
    ]);
    expect(one("Exile target player's graveyard.").options).toEqual([
      { kind: "player", who: { rel: "any" } },
    ]);
  });

  it("CR 115.4: 'any target' is a creature, player, planeswalker or battle", () => {
    const s = one("Lightning Bolt deals 3 damage to any target.", "Lightning Bolt");
    expect(s.text).toBe("any target");
    expect(s.options).toEqual([
      { kind: "permanent", filter: { types: ["Creature"] } },
      { kind: "player", who: { rel: "any" } },
      { kind: "permanent", filter: { types: ["Planeswalker"] } },
      { kind: "permanent", filter: { types: ["Battle"] } },
    ]);
  });

  it("CR 115.1a: 'target spell', spell types and 'activated or triggered ability'", () => {
    expect(one("Counter target spell.").options).toEqual([{ kind: "spell", filter: {} }]);
    expect(one("Counter target instant or sorcery spell.").options).toEqual([
      { kind: "spell", filter: { types: ["Instant"] } },
      { kind: "spell", filter: { types: ["Sorcery"] } },
    ]);
    expect(one("Counter target activated or triggered ability.").options).toEqual([
      { kind: "ability", abilityKinds: ["activated", "triggered"], filter: {} },
    ]);
    expect(
      one("Return target spell or nonland permanent an opponent controls to its owner's hand.").options,
    ).toEqual([
      { kind: "spell", filter: { controller: { rel: "opponent" } } },
      { kind: "permanent", filter: { notTypes: ["Land"], controller: { rel: "opponent" } } },
    ]);
  });

  it("CR 208.1 / 202.3: power, toughness and mana value filters", () => {
    expect(perm(one("Destroy target creature with power 4 or greater."))).toEqual({
      types: ["Creature"],
      power: { op: ">=", value: 4 },
    });
    expect(perm(one("Exile target creature with toughness 2 or less."))).toMatchObject({
      toughness: { op: "<=", value: 2 },
    });
    expect(perm(one("Destroy target nonland permanent with mana value X or less."))).toMatchObject({
      manaValue: { op: "<=", value: "X" },
    });
  });

  it("CR 702.9b: 'with flying' / 'without flying' filter on keywords", () => {
    expect(perm(one("Destroy target creature with flying."))).toEqual({
      types: ["Creature"],
      keywords: ["flying"],
    });
    expect(perm(one("Target creature without flying can't block this turn."))).toEqual({
      types: ["Creature"],
      notKeywords: ["flying"],
    });
  });

  it("CR 205.3m: subtypes, 'of the chosen type' and colours", () => {
    expect(perm(one("Destroy target Aura."))).toEqual({ subtypes: ["Aura"] });
    expect(perm(one("Untap target Elf creature."))).toEqual({ types: ["Creature"], subtypes: ["Elf"] });
    expect(perm(one("Target creature of the chosen type gets +2/+2 until end of turn."))).toEqual({
      types: ["Creature"],
      chosenType: true,
    });
    expect(perm(one("Destroy target nonblack creature."))).toEqual({
      types: ["Creature"],
      colours: { noneOf: "B" },
    });
    expect(perm(one("Destroy target non-Human creature."))).toEqual({
      types: ["Creature"],
      notSubtypes: ["Human"],
    });
    expect(perm(one("Destroy target nonbasic land."))).toEqual({ types: ["Land"], notSupertypes: ["Basic"] });
    expect(perm(one("Destroy target legendary creature."))).toEqual({
      types: ["Creature"],
      supertypes: ["Legendary"],
    });
  });

  it("CR 506.4 / 509.1: attacking, blocking and tapped states", () => {
    expect(perm(one("Destroy target attacking creature."))).toEqual({ types: ["Creature"], attacking: true });
    expect(perm(one("Destroy target attacking or blocking creature."))).toEqual({
      types: ["Creature"],
      attackingOrBlocking: true,
    });
    expect(perm(one("Destroy target tapped creature."))).toEqual({ types: ["Creature"], tapped: true });
  });

  it("CR 115.2: 'target card in a graveyard' names the graveyard zone", () => {
    expect(one("Exile target card from a graveyard.").options).toEqual([
      { kind: "card", zone: "graveyard", filter: {} },
    ]);
    expect(one("Return target creature card from your graveyard to your hand.").options).toEqual([
      { kind: "card", zone: "graveyard", filter: { types: ["Creature"], owner: { rel: "you" } } },
    ]);
    expect(one("Exile target card in an opponent's graveyard.").options).toEqual([
      { kind: "card", zone: "graveyard", filter: { owner: { rel: "opponent" } } },
    ]);
  });

  it("CR 115.3 / 601.2c: 'another target' and 'other target' must differ", () => {
    const [a, b] = specs(
      "Arc Trail deals 2 damage to any target and 1 damage to another target.",
      "Arc Trail",
      "Sorcery",
    );
    expect(a?.options).toHaveLength(4);
    expect(b).toMatchObject({ distinctFrom: [a?.id] });
    expect(b?.options).toEqual(a?.options);
    const c = one("Put a +1/+1 counter on another target creature you control.", "Bob", "Creature — Human");
    expect(c.excludeSource).toBe(true);
    const [d, e] = specs(
      "Return target creature and up to one other target creature to their owners' hands.",
    );
    expect(e).toMatchObject({ min: 0, max: 1, distinctFrom: [d?.id] });
  });

  it("CR 115.1: one sentence can hold several targets", () => {
    const [a, b] = specs("Target creature you control fights target creature you don't control.");
    expect(perm(a as TargetSpec).controller).toEqual({ rel: "you" });
    expect(perm(b as TargetSpec).controller).toEqual({ rel: "notYou" });
  });

  it("CR 601.2d: damage divided among one, two or three targets", () => {
    const s = one(
      "Forked Bolt deals 2 damage divided as you choose among one or two targets.",
      "Forked Bolt",
    );
    expect(s).toMatchObject({ min: 1, max: 2, divided: true });
    expect(s.options).toHaveLength(4);
  });

  it("CR 115.10a: 'each opponent' affects without targeting", () => {
    const p = parseOracleTargets("Each opponent loses 2 life and you gain 2 life.", { typeLine: "Sorcery" });
    expect(p.status).toBe("none");
    expect(p.abilities[0]?.affects).toContain("each opponent");
  });

  it("CR 115.10a: 'becomes the target of' and 'spells that target' are not targets", () => {
    const p = parseOracleTargets(
      "Whenever Test Card becomes the target of a spell or ability an opponent controls, counter that spell or ability.\nSpells your opponents cast that target a creature you control cost {2} more to cast.\nCopy target instant spell. You may choose new targets for the copy.",
      { name: "Test Card", typeLine: "Creature — Test" },
    );
    expect(p.status).toBe("parsed");
    expect(p.abilities.flatMap((a) => allTargetSpecs(a)).map((s) => s.text)).toEqual([
      "target instant spell",
    ]);
  });

  it("CR 700.2: modal spells keep targets per mode", () => {
    const p = parseOracleTargets(
      "Choose two —\n• Return target creature card from your graveyard to your hand.\n• Target player discards a card.\n• Destroy target artifact.\n• Kolaghan's Command deals 2 damage to any target.",
      { name: "Kolaghan's Command", typeLine: "Instant" },
    );
    expect(p.status).toBe("parsed");
    const m = p.abilities[0]?.modes;
    expect(m).toMatchObject({ min: 2, max: 2 });
    expect(m?.modes.map((x) => x.targets.length)).toEqual([1, 1, 1, 1]);
    expect(m?.modes[3]?.targets[0]?.options).toHaveLength(4);
  });

  it("CR 700.2: 'choose one or both', 'one or more', commander 'choose both instead'", () => {
    const both = parseOracleTargets(
      "Choose one or both —\n• Destroy target artifact.\n• Destroy target enchantment.",
    );
    expect(both.abilities[0]?.modes).toMatchObject({ min: 1, max: 2 });
    const more = parseOracleTargets(
      "Choose one or more —\n• Destroy target artifact.\n• Destroy target enchantment.\n• Destroy target land.",
    );
    expect(more.abilities[0]?.modes).toMatchObject({ min: 1, max: 3 });
    const cmd = parseOracleTargets(
      "Choose one. If you control a commander as you cast this spell, you may choose both instead.\n• Destroy target artifact.\n• Destroy target creature.",
    );
    expect(cmd.abilities[0]?.modes).toMatchObject({ min: 1, max: 1, conditionalMax: 2 });
  });

  it("CR 702.172a: spree modes carry their extra cost", () => {
    const p = parseOracleTargets(
      "Spree\n+ {1} — Counter target spell.\n+ {2} — Return target creature to its owner's hand.",
    );
    const m = p.abilities.find((a) => a.modes)?.modes;
    expect(m).toMatchObject({ spree: true, min: 1, max: 2 });
    expect(m?.modes[0]?.cost).toBe("{1}");
  });

  it("CR 602.1a / 603.1: activated and triggered abilities keep their own targets", () => {
    const p = parseOracleTargets(
      "Flying\n{2}, {T}, Sacrifice another creature: Destroy target creature.\nWhen Test Card enters, target player draws a card.",
      { name: "Test Card", typeLine: "Creature — Bird" },
    );
    expect(p.status).toBe("parsed");
    const act = p.abilities.find((a) => a.kind === "activated");
    expect(act?.cost).toBe("{2}, {T}, Sacrifice another creature");
    expect(act?.targets).toHaveLength(1);
    expect(p.abilities.find((a) => a.kind === "triggered")?.targets[0]?.options[0]).toEqual({
      kind: "player",
      who: { rel: "any" },
    });
  });

  it("CR 714.2b: Saga chapter abilities are triggered abilities with their own targets", () => {
    const p = parseOracleTargets(
      "I — Destroy target creature an opponent controls.\nII, III — Target player draws a card.",
      {
        name: "Saga",
        typeLine: "Enchantment — Saga",
      },
    );
    expect(p.abilities.map((a) => a.kind)).toEqual(["triggered", "triggered"]);
    expect(p.abilities.map((a) => a.targets.length)).toEqual([1, 1]);
  });

  it("CR 603.12: targets after 'When you do' belong to a reflexive trigger", () => {
    const p = parseOracleTargets(
      "Whenever Test Card attacks, you may sacrifice an artifact. When you do, destroy target creature.",
      { name: "Test Card", typeLine: "Creature — Bird" },
    );
    expect(p.abilities[0]?.targets[0]?.reflexive).toBe(true);
  });

  it("CR 303.4a: an Aura spell targets what its enchant ability allows", () => {
    const p = parseOracleTargets("Enchant creature you control\nEnchanted creature gets +2/+2.", {
      typeLine: "Enchantment — Aura",
    });
    const s = p.abilities[0]?.targets[0];
    expect(s).toMatchObject({ fromEnchant: true, min: 1, max: 1 });
    expect(s?.options).toEqual([
      { kind: "permanent", filter: { types: ["Creature"], controller: { rel: "you" } } },
    ]);
  });

  it("CR 702.6a: equip targets a creature you control", () => {
    const p = parseOracleTargets("Equipped creature has haste.\nEquip {1}", {
      name: "Boots",
      typeLine: "Artifact — Equipment",
    });
    const eq = p.abilities.find((a) => a.kind === "keyword");
    expect(eq?.cost).toBe("{1}");
    expect(eq?.targets[0]?.options).toEqual([
      { kind: "permanent", filter: { types: ["Creature"], controller: { rel: "you" } } },
    ]);
    const leg = parseOracleTargets("Equip legendary creature {3}", { typeLine: "Artifact — Equipment" });
    expect(leg.abilities[0]?.targets[0]?.options[0]).toEqual({
      kind: "permanent",
      filter: { types: ["Creature"], supertypes: ["Legendary"], controller: { rel: "you" } },
    });
  });

  it("CR 702.96b: overload marks the spell as castable with no targets", () => {
    const p = parseOracleTargets(
      "Return target nonland permanent you don't control to its owner's hand.\nOverload {6}{U}",
      { typeLine: "Instant" },
    );
    expect(p.abilities[0]?.overload).toBe(true);
  });

  it("CR 113.2c: quoted abilities granted to other objects are parsed separately", () => {
    const p = parseOracleTargets(
      'Equipped creature has "{T}: This creature deals 1 damage to any target."\nEquip {2}',
      { typeLine: "Artifact — Equipment" },
    );
    const granted = p.abilities.find((a) => a.kind === "granted");
    expect(granted?.targets[0]?.options).toHaveLength(4);
  });

  it("CR 115.1: 'that player' refers back to a targeted player of the same ability", () => {
    const [p, c] = specs("Target opponent reveals their hand. Destroy target creature that player controls.");
    expect(perm(c as TargetSpec).controller).toEqual({ rel: "spec", spec: p?.id });
    const t = one(
      "Whenever Test Card deals combat damage to a player, destroy target creature that player controls.",
      "Test Card",
      "Creature — Bird",
    );
    expect(perm(t).controller).toEqual({ rel: "contextPlayer" });
  });

  it("CR 115.1: unknown qualifiers are reported unparsed, not guessed", () => {
    const p = parseOracleTargets(
      "Destroy target creature with the greatest power among creatures you control.",
    );
    expect(p.status).toBe("unparsed");
    expect(p.abilities[0]?.unparsed[0]?.phrase).toContain("target creature with the greatest power");
  });
});
