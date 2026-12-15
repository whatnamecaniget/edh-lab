/**
 * Review fixes for T-165, checked against the real oracle text of the cards the reviewer named
 * (copied from the data branch snapshot of 2026-12-15).
 */
import { describe, expect, it } from "vitest";
import type {
  GameView,
  ParsedAbility,
  TargetObject,
  TargetPlayer,
  TargetSource,
  TargetSpec,
} from "../../../src/rules/targeting/index.ts";
import {
  allTargetSpecs,
  canChooseTargets,
  checkTargetsOnResolution,
  expandPerPlayer,
  isLegalTarget,
  parseOracleTargets,
  targetingProfile,
  targetsForModes,
  targetsWhenPaid,
} from "../../../src/rules/targeting/index.ts";

const players: TargetPlayer[] = [{ id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }];
let n = 0;
function permanent(controller: string, extra: Partial<TargetObject> = {}): TargetObject {
  n++;
  return {
    id: `p${n}`,
    zone: "battlefield",
    owner: controller,
    controller,
    name: `Bear ${n}`,
    types: ["Creature"],
    subtypes: ["Bear"],
    supertypes: [],
    colours: "G",
    manaValue: 2,
    power: 2,
    toughness: 2,
    ...extra,
  };
}
const spellBy = (controller: string, extra: Partial<TargetSource> = {}): TargetSource => ({
  id: "s",
  controller,
  kind: "spell",
  colours: "U",
  types: ["Sorcery"],
  ...extra,
});
const obj = (o: TargetObject) => ({ kind: "object", object: o }) as const;

const REAL: Readonly<Record<string, { type: string; text: string }>> = {
  "Grasp of Fate": {
    type: "Enchantment",
    text: "When this enchantment enters, for each opponent, exile up to one target nonland permanent that player controls until this enchantment leaves the battlefield. (Those permanents return under their owners' control.)",
  },
  "Blatant Thievery": {
    type: "Sorcery",
    text: "For each opponent, gain control of target permanent that player controls.",
  },
  "Sepulchral Primordial": {
    type: "Creature — Avatar",
    text: "Intimidate (This creature can't be blocked except by artifact creatures and/or creatures that share a color with it.)\nWhen this creature enters, for each opponent, you may put up to one target creature card from that player's graveyard onto the battlefield under your control.",
  },
  "Mass Mutiny": {
    type: "Sorcery",
    text: "For each opponent, gain control of up to one target creature that player controls until end of turn. Untap those creatures. They gain haste until end of turn.",
  },
  "Dismantling Wave": {
    type: "Sorcery",
    text: "For each opponent, destroy up to one target artifact or enchantment that player controls.\nCycling {6}{W}{W} ({6}{W}{W}, Discard this card: Draw a card.)\nWhen you cycle this card, destroy all artifacts and enchantments.",
  },
  "Riptide Gearhulk": {
    type: "Artifact Creature — Construct",
    text: "Double strike\nProwess (Whenever you cast a noncreature spell, this creature gets +1/+1 until end of turn.)\nWhen this creature enters, for each opponent, put up to one target nonland permanent that player controls into its owner's library third from the top.",
  },
  "Tempted by the Oriq": {
    type: "Sorcery",
    text: "For each opponent, gain control of up to one target creature or planeswalker that player controls with mana value 3 or less.",
  },
  "Elminster's Simulacrum": {
    type: "Instant",
    text: "For each opponent, you create a token that's a copy of up to one target creature that player controls.",
  },
  "Bloodchief's Thirst": {
    type: "Sorcery",
    text: "Kicker {2}{B} (You may pay an additional {2}{B} as you cast this spell.)\nDestroy target creature or planeswalker with mana value 2 or less. If this spell was kicked, instead destroy target creature or planeswalker.",
  },
  "Fight with Fire": {
    type: "Sorcery",
    text: "Kicker {5}{R} (You may pay an additional {5}{R} as you cast this spell.)\nFight with Fire deals 5 damage to target creature. If this spell was kicked, it deals 10 damage divided as you choose among any number of targets instead. (Those targets can include players and planeswalkers.)",
  },
  "Comet Storm": {
    type: "Instant",
    text: "Multikicker {1} (You may pay an additional {1} any number of times as you cast this spell.)\nChoose any target, then choose another target for each time this spell was kicked. Comet Storm deals X damage to each of them.",
  },
  "Mystic Confluence": {
    type: "Instant",
    text: "Choose three. You may choose the same mode more than once.\n• Counter target spell unless its controller pays {3}.\n• Return target creature to its owner's hand.\n• Draw a card.",
  },
  "Run Away Together": {
    type: "Instant",
    text: "Choose two target creatures controlled by different players. Return those creatures to their owners' hands.",
  },
};

function parsed(name: string) {
  const c = REAL[name] as { type: string; text: string };
  return parseOracleTargets(c.text, { name, typeLine: c.type });
}
const specsOf = (name: string): TargetSpec[] => parsed(name).abilities.flatMap((a) => allTargetSpecs(a));

describe("for each opponent / player (review 1)", () => {
  it.each([
    "Grasp of Fate",
    "Blatant Thievery",
    "Sepulchral Primordial",
    "Mass Mutiny",
    "Dismantling Wave",
    "Riptide Gearhulk",
    "Tempted by the Oriq",
    "Elminster's Simulacrum",
  ])("CR 115.1 / 601.2c: %s gets one target per opponent, controlled by that opponent", (name) => {
    const p = parsed(name);
    expect(p.status).toBe("parsed");
    const specs = p.abilities.flatMap((a) => allTargetSpecs(a)).filter((s) => s.perPlayer);
    expect(specs).toHaveLength(1);
    const s = specs[0] as TargetSpec;
    expect(s.perPlayer).toBe("opponent");
    for (const o of s.options) {
      expect(o.kind).not.toBe("player");
      if (o.kind !== "player") {
        const ref = o.filter.controller ?? o.filter.owner;
        expect(ref).toEqual({ rel: "perPlayer" });
      }
    }
    const expanded = expandPerPlayer([s], "A", players);
    expect(expanded.map((e) => e.id)).toEqual([`${s.id}@B`, `${s.id}@C`, `${s.id}@D`]);
    expect(expanded.every((e) => e.perPlayer === undefined)).toBe(true);
  });

  it("CR 601.2c: Mass Mutiny's target for B can only be B's creature", () => {
    const [s] = specsOf("Mass Mutiny");
    const [forB, forC] = expandPerPlayer([s as TargetSpec], "A", players) as [TargetSpec, TargetSpec];
    const cCreature = permanent("C");
    const ctx = { source: spellBy("A"), players };
    expect(isLegalTarget(forB, obj(cCreature), ctx).legal).toBe(false);
    expect(isLegalTarget(forC, obj(cCreature), ctx).legal).toBe(true);
    expect(forB.min).toBe(0);
  });

  it("CR 102.3: teammates are not 'each opponent'; players who left get no target", () => {
    const [s] = specsOf("Dismantling Wave");
    const teams: TargetPlayer[] = [
      { id: "A", team: "1" },
      { id: "B", team: "1" },
      { id: "C", team: "2" },
      { id: "D", team: "2", left: true },
    ];
    expect(expandPerPlayer([s as TargetSpec], "A", teams).map((e) => e.id)).toEqual([`${s?.id}@C`]);
  });

  it("CR 601.2c / 608.2b: Blatant Thievery needs a permanent of every opponent; resolution uses the per-player ids", () => {
    const specs = specsOf("Blatant Thievery");
    const b = permanent("B");
    const c = permanent("C");
    const ctx = { source: spellBy("A") };
    expect(canChooseTargets(specs, { players, objects: [b, c] }, ctx)).toBe(false);
    const d = permanent("D");
    expect(canChooseTargets(specs, { players, objects: [b, c, d] }, ctx)).toBe(true);
    const id = (specs[0] as TargetSpec).id;
    const r = checkTargetsOnResolution(
      specs,
      { [`${id}@B`]: [{ kind: "object", id: b.id }], [`${id}@C`]: [{ kind: "object", id: b.id }] },
      { players, objects: [b, c, d] },
      ctx,
    );
    expect(r.legal[`${id}@B`]).toHaveLength(1);
    expect(r.illegal.map((x) => x.spec)).toEqual([`${id}@C`]);
    expect(r.fizzles).toBe(false);
  });
});

describe("targets that depend on kicker (review 2)", () => {
  it("CR 601.2c / 702.33a: Bloodchief's Thirst targets mana value 2 or less unless kicked", () => {
    const specs = specsOf("Bloodchief's Thirst");
    expect(specs).toHaveLength(2);
    const [unkicked] = targetsWhenPaid(specs, { kicked: 0 });
    const [kicked] = targetsWhenPaid(specs, { kicked: 1 });
    expect(targetsWhenPaid(specs, {})).toHaveLength(1);
    expect(unkicked?.options[0]).toMatchObject({ filter: { manaValue: { op: "<=", value: 2 } } });
    expect(kicked?.options[0]).toMatchObject({ kind: "permanent", filter: { types: ["Creature"] } });
    expect(kicked?.options[0]).not.toMatchObject({ filter: { manaValue: {} } });
  });

  it("CR 601.2c / 601.2d: Fight with Fire kicked divides damage among any number of targets", () => {
    const specs = specsOf("Fight with Fire");
    expect(targetsWhenPaid(specs, { kicked: 0 }).map((s) => s.text)).toEqual(["target creature"]);
    const k = targetsWhenPaid(specs, { kicked: 1 });
    expect(k).toHaveLength(1);
    expect(k[0]).toMatchObject({ divided: true, min: 0, max: null });
  });

  it("CR 702.33c / 702.33d: Comet Storm takes another target for each kick", () => {
    const specs = specsOf("Comet Storm");
    expect(specs).toHaveLength(2);
    expect(specs[1]).toMatchObject({ variable: "kicks", distinctFrom: [specs[0]?.id] });
    const twoPlayers: GameView = { players: [{ id: "A" }, { id: "B" }], objects: [] };
    expect(canChooseTargets(specs, twoPlayers, { source: spellBy("A"), kicked: 1 })).toBe(true);
    expect(canChooseTargets(specs, twoPlayers, { source: spellBy("A"), kicked: 2 })).toBe(false);
  });
});

describe("profiles read the whole ability (review 3)", () => {
  it("CR 702.21a: ward costs with commas (Gisa, Captain Howler, Ovika, Saruman)", () => {
    expect(targetingProfile(["Ward—{2}, Pay 2 life."]).wards).toEqual([
      {
        kind: "multiple",
        parts: [
          { kind: "mana", mana: "{2}" },
          { kind: "life", amount: 2 },
        ],
      },
    ]);
    expect(targetingProfile(["Flying", "Ward—{3}, Pay 3 life."]).wards).toEqual([
      {
        kind: "multiple",
        parts: [
          { kind: "mana", mana: "{3}" },
          { kind: "life", amount: 3 },
        ],
      },
    ]);
    expect(targetingProfile(["Ward—Discard an enchantment, instant, or sorcery card."]).wards).toEqual([
      { kind: "discard", count: 1, what: "enchantment, instant, or sorcery" },
    ]);
  });

  it("CR 702.11d: Nevinyrral has hexproof from artifacts, creatures, and enchantments", () => {
    const nev = permanent("B", {
      name: "Nevinyrral, Urborg Tyrant",
      abilities: ["Hexproof from artifacts, creatures, and enchantments"],
    });
    const fromCreature: TargetSource = {
      id: "x",
      controller: "A",
      kind: "activated",
      colours: "B",
      types: ["Creature"],
    };
    const fromSorcery = spellBy("A", { colours: "B" });
    expect(isLegalTarget(anyTarget(), obj(nev), { source: fromCreature, players }).legal).toBe(false);
    expect(
      isLegalTarget(anyTarget(), obj(nev), { source: { ...fromCreature, types: ["Enchantment"] }, players })
        .legal,
    ).toBe(false);
    expect(isLegalTarget(anyTarget(), obj(nev), { source: fromSorcery, players }).legal).toBe(true);
    expect(targetingProfile(nev.abilities).unparsed).toEqual([]);
  });

  it("CR 702.11d: Volatile Stormdrake has hexproof from activated and triggered abilities", () => {
    const drake = permanent("B", { abilities: ["Flying, hexproof from activated and triggered abilities"] });
    const ability: TargetSource = {
      id: "x",
      controller: "A",
      kind: "triggered",
      colours: "U",
      types: ["Creature"],
    };
    expect(isLegalTarget(anyTarget(), obj(drake), { source: ability, players }).legal).toBe(false);
    expect(isLegalTarget(anyTarget(), obj(drake), { source: spellBy("A"), players }).legal).toBe(true);
    expect(targetingProfile(drake.abilities).keywords).toContain("flying");
  });

  it("CR 702.16a: protection from non-Spirit creatures, God creatures, legendary creatures, snow, mana value", () => {
    const creatureSrc = (extra: Partial<TargetSource>): TargetSource => ({
      id: "x",
      controller: "A",
      kind: "activated",
      colours: "G",
      types: ["Creature"],
      subtypes: ["Elf"],
      ...extra,
    });
    const check = (line: string, src: TargetSource) =>
      isLegalTarget(anyTarget(), obj(permanent("B", { abilities: [line] })), { source: src, players }).legal;
    // Harbinger of Spring
    expect(check("Protection from non-Spirit creatures", creatureSrc({}))).toBe(false);
    expect(check("Protection from non-Spirit creatures", creatureSrc({ subtypes: ["Spirit"] }))).toBe(true);
    // Sigrid, God-Favored
    expect(check("First strike, protection from God creatures", creatureSrc({ subtypes: ["God"] }))).toBe(
      false,
    );
    expect(check("First strike, protection from God creatures", creatureSrc({}))).toBe(true);
    // Tsabo Tavoc
    expect(
      check("First strike, protection from legendary creatures", creatureSrc({ supertypes: ["Legendary"] })),
    ).toBe(false);
    // Ronom Hulk
    expect(check("Protection from snow", creatureSrc({ supertypes: ["Snow"] }))).toBe(false);
    expect(check("Protection from snow", creatureSrc({}))).toBe(true);
    // Mistmeadow Skulk; Reaver Titan (with an ability word)
    expect(check("Lifelink, protection from mana value 3 or greater", spellBy("A", { manaValue: 3 }))).toBe(
      false,
    );
    expect(check("Lifelink, protection from mana value 3 or greater", spellBy("A", { manaValue: 2 }))).toBe(
      true,
    );
    expect(check("Void Shields — Protection from mana value 3 or less", spellBy("A", { manaValue: 1 }))).toBe(
      false,
    );
  });

  it("CR 702.16a: a quality we can't read fails safe (illegal) and asks for manual resolution", () => {
    // Emrakul, the World Anew: spells are understood, "permanents that were cast this turn" is not
    const em = permanent("B", {
      abilities: ["Flying, protection from spells and from permanents that were cast this turn"],
    });
    const p = targetingProfile(em.abilities);
    expect(p.unparsed).toEqual(["protection from permanents that were cast this turn"]);
    const src: TargetSource = {
      id: "x",
      controller: "A",
      kind: "activated",
      colours: "R",
      types: ["Artifact"],
    };
    expect(isLegalTarget(anyTarget(), obj(em), { source: src, players })).toMatchObject({
      legal: false,
      reason: "unparsed",
    });
    expect(isLegalTarget(anyTarget(), obj(em), { source: spellBy("A"), players })).toMatchObject({
      legal: false,
      reason: "protection",
    });
    // True-Name Nemesis
    const tnn = permanent("B", { abilities: ["True-Name Nemesis has protection from the chosen player."] });
    expect(targetingProfile(tnn.abilities, "True-Name Nemesis").unparsed.length).toBe(0); // not a keyword line
    const tnn2 = permanent("B", { abilities: ["Protection from the chosen player"] });
    expect(isLegalTarget(anyTarget(), obj(tnn2), { source: spellBy("A"), players })).toMatchObject({
      legal: false,
      reason: "unparsed",
    });
  });

  it("CR 101.2: a 'can't be the target' line we can't read fails safe", () => {
    const o = permanent("B", { abilities: ["This creature can't be the target of spells cast from exile."] });
    expect(isLegalTarget(anyTarget(), obj(o), { source: spellBy("A"), players })).toMatchObject({
      legal: false,
      reason: "unparsed",
    });
  });
});

describe("repeated modes (review 4)", () => {
  it("CR 700.2d: Mystic Confluence choosing the bounce mode twice gets two targets that may be the same creature", () => {
    const ab = parsed("Mystic Confluence").abilities[0] as ParsedAbility;
    expect(ab.modes).toMatchObject({ min: 3, max: 3, repeatable: true });
    const specs = targetsForModes(ab, [1, 1, 0]);
    const bounceId = ab.modes?.modes[1]?.targets[0]?.id as string;
    expect(specs.map((s) => s.id)).toEqual([bounceId, `${bounceId}#2`, ab.modes?.modes[0]?.targets[0]?.id]);
    const c = permanent("B");
    const ctx = {
      source: spellBy("A"),
      players,
      chosen: { [bounceId]: [{ kind: "object" as const, id: c.id }] },
    };
    expect(isLegalTarget(specs[1] as TargetSpec, obj(c), ctx).legal).toBe(true);
    expect(isLegalTarget(specs[0] as TargetSpec, obj(c), ctx).legal).toBe(false);
  });
});

describe("castability with shared-controller rules (review 5)", () => {
  it("CR 601.2c / 115.3: Run Away Together needs creatures of two different players", () => {
    const specs = specsOf("Run Away Together");
    expect(specs[0]).toMatchObject({ min: 2, max: 2, differentControllers: true });
    const ctx = { source: spellBy("A") };
    expect(canChooseTargets(specs, { players, objects: [permanent("B"), permanent("B")] }, ctx)).toBe(false);
    expect(canChooseTargets(specs, { players, objects: [permanent("B"), permanent("C")] }, ctx)).toBe(true);
  });

  it("CR 601.2c / 115.3: 'from a single graveyard' needs enough cards in one graveyard", () => {
    const p = parseOracleTargets("Exile two target cards from a single graveyard.");
    const specs = allTargetSpecs(p.abilities[0] as ParsedAbility);
    const card = (owner: string) => permanent(owner, { zone: "graveyard" });
    const ctx = { source: spellBy("A") };
    expect(canChooseTargets(specs, { players, objects: [card("B"), card("C")] }, ctx)).toBe(false);
    expect(canChooseTargets(specs, { players, objects: [card("B"), card("C"), card("C")] }, ctx)).toBe(true);
  });
});

describe("short names (review 8)", () => {
  it("CR 101.2: 'Sigarda can't be the target ...' uses the short name", () => {
    const p = targetingProfile(
      ["Sigarda can't be the target of spells or abilities your opponents control."],
      "Sigarda, Host of Herons",
    );
    expect(p.restrictions).toEqual([{ spells: {}, abilities: {}, opponentsOnly: true }]);
    const q = targetingProfile(["Rosie can't be the target of spells."], "Rosie Cotton of South Lane");
    expect(q.restrictions).toHaveLength(1);
  });

  it("CR 115.1: a legendary card's first word is its own name in the parser", () => {
    const s = parseOracleTargets("Put a +1/+1 counter on target creature other than Rosie.", {
      name: "Rosie Cotton of South Lane",
      typeLine: "Legendary Creature — Halfling Peasant",
    });
    expect(s.abilities[0]?.targets[0]?.excludeSource).toBe(true);
  });
});

function anyTarget(): TargetSpec {
  const p = parseOracleTargets("Test deals 1 damage to any target.", { name: "Test", typeLine: "Instant" });
  return p.abilities[0]?.targets[0] as TargetSpec;
}
