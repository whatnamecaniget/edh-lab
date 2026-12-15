import { describe, expect, it } from "vitest";
import type {
  GameView,
  TargetContext,
  TargetObject,
  TargetPlayer,
  TargetSource,
  TargetSpec,
} from "../../../src/rules/targeting/index.ts";
import {
  allTargetSpecs,
  canAttachTo,
  canBlockAttacker,
  canChooseTargets,
  checkTargetsOnResolution,
  isDamagePrevented,
  isLegalTarget,
  legalModes,
  legalTargets,
  parseOracleTargets,
  resolveWard,
  targetingProfile,
  wardTriggers,
} from "../../../src/rules/targeting/index.ts";

// Four-player free-for-all: A (you), B, C, D.
const players: TargetPlayer[] = [{ id: "A" }, { id: "B" }, { id: "C" }, { id: "D" }];

let n = 0;
function creature(controller: string, extra: Partial<TargetObject> = {}): TargetObject {
  n++;
  return {
    id: extra.id ?? `c${n}`,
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

const redSpell = (controller = "A"): TargetSource => ({
  id: "spell1",
  controller,
  kind: "spell",
  colours: "R",
  types: ["Instant"],
});
const ctxFor = (source: TargetSource, extra: Partial<TargetContext> = {}): TargetContext => ({
  source,
  players,
  ...extra,
});

function spec(text: string, typeLine = "Instant", name = "Test Card"): TargetSpec {
  const p = parseOracleTargets(text, { name, typeLine });
  expect(p.status).toBe("parsed");
  return allTargetSpecs(p.abilities[0] as never)[0] as TargetSpec;
}
const obj = (o: TargetObject) => ({ kind: "object", object: o }) as const;
const ply = (p: TargetPlayer) => ({ kind: "player", player: p }) as const;

describe("hexproof, shroud, protection, restrictions", () => {
  const bolt = spec("Lightning Bolt deals 3 damage to any target.", "Instant", "Lightning Bolt");

  it("CR 702.11b: hexproof stops opponents' spells but not your own", () => {
    const mine = creature("A", { abilities: ["Hexproof"] });
    const theirs = creature("B", { abilities: ["Flying, hexproof"] });
    expect(isLegalTarget(bolt, obj(mine), ctxFor(redSpell())).legal).toBe(true);
    expect(isLegalTarget(bolt, obj(theirs), ctxFor(redSpell()))).toMatchObject({
      legal: false,
      reason: "hexproof",
      rule: "CR 702.11b",
    });
  });

  it("CR 702.11c: a player with hexproof can't be targeted by opponents (Leyline of Sanctity)", () => {
    const b: TargetPlayer = { id: "B", abilities: ["You have hexproof."] };
    expect(isLegalTarget(bolt, ply(b), ctxFor(redSpell())).legal).toBe(false);
    expect(isLegalTarget(bolt, ply(b), ctxFor(redSpell("B"))).legal).toBe(true);
  });

  it("CR 702.11d: hexproof from a colour only stops sources of that colour", () => {
    const c = creature("B", { abilities: ["Hexproof from black"] });
    expect(isLegalTarget(bolt, obj(c), ctxFor(redSpell())).legal).toBe(true);
    const blackSpell: TargetSource = { ...redSpell(), colours: "B" };
    expect(isLegalTarget(bolt, obj(c), ctxFor(blackSpell))).toMatchObject({
      legal: false,
      rule: "CR 702.11d",
    });
  });

  it("CR 702.18a: shroud stops everyone, including the controller", () => {
    const c = creature("A", { abilities: ["Shroud"] });
    expect(isLegalTarget(bolt, obj(c), ctxFor(redSpell()))).toMatchObject({ legal: false, reason: "shroud" });
  });

  it("CR 702.16b: protection from red stops red spells and abilities from red sources", () => {
    const c = creature("A", { abilities: ["Protection from red"] });
    expect(isLegalTarget(bolt, obj(c), ctxFor(redSpell()))).toMatchObject({
      legal: false,
      reason: "protection",
    });
    expect(isLegalTarget(bolt, obj(c), ctxFor({ ...redSpell(), colours: "U" })).legal).toBe(true);
    const creatureAbility: TargetSource = {
      id: "goblin",
      controller: "A",
      kind: "activated",
      stackId: "ab1",
      colours: "R",
      types: ["Creature"],
      subtypes: ["Goblin"],
    };
    expect(isLegalTarget(bolt, obj(c), ctxFor(creatureAbility)).legal).toBe(false);
  });

  it("CR 702.16b: protection from creatures and from a subtype", () => {
    const c = creature("B", { abilities: ["Protection from creatures"] });
    const src: TargetSource = {
      id: "x",
      controller: "A",
      kind: "triggered",
      colours: "U",
      types: ["Creature"],
    };
    expect(isLegalTarget(bolt, obj(c), ctxFor(src)).legal).toBe(false);
    const d = creature("B", { abilities: ["Protection from Dragons"] });
    expect(isLegalTarget(bolt, obj(d), ctxFor({ ...src, subtypes: ["Dragon"] })).legal).toBe(false);
    expect(isLegalTarget(bolt, obj(d), ctxFor({ ...src, subtypes: ["Elf"] })).legal).toBe(true);
  });

  it("CR 702.16g: protection from white and from blue is two protections", () => {
    const p = targetingProfile(["Protection from white and from blue"]);
    expect(p.protections).toEqual([
      { kind: "colour", colour: "W" },
      { kind: "colour", colour: "U" },
    ]);
  });

  it("CR 702.16j: protection from everything (Teferi's Protection) stops every spell", () => {
    const b: TargetPlayer = { id: "B", abilities: ["Protection from everything"] };
    expect(isLegalTarget(bolt, ply(b), ctxFor({ ...redSpell(), colours: "" })).legal).toBe(false);
  });

  it("CR 101.2: 'can't be the target of nongreen spells or abilities from nongreen sources'", () => {
    const g = creature("B", {
      name: "Gaea's Revenge",
      abilities: [
        "Gaea's Revenge can't be the target of nongreen spells or abilities from nongreen sources.",
      ],
    });
    expect(isLegalTarget(bolt, obj(g), ctxFor(redSpell()))).toMatchObject({
      legal: false,
      reason: "restriction",
    });
    expect(isLegalTarget(bolt, obj(g), ctxFor({ ...redSpell(), colours: "RG" })).legal).toBe(true);
  });

  it("CR 702.11b: lines granting hexproof to others do not give the object hexproof", () => {
    const c = creature("B", { abilities: ["Other creatures you control have hexproof."] });
    expect(isLegalTarget(bolt, obj(c), ctxFor(redSpell())).legal).toBe(true);
  });

  it("CR 113.6: a card's hexproof does not work in the graveyard", () => {
    const s = spec("Return target creature card from a graveyard to its owner's hand.");
    const card = creature("B", { zone: "graveyard", abilities: ["Hexproof"] });
    expect(isLegalTarget(s, obj(card), ctxFor(redSpell())).legal).toBe(true);
  });
});

describe("ward", () => {
  const kill = spec("Destroy target creature.");
  it("CR 702.21a: targeting an opponent's ward permanent triggers ward; your own does not", () => {
    const b = creature("B", { abilities: ["Ward {2}"] });
    const a = creature("A", { abilities: ["Ward—Pay 3 life."] });
    const view: GameView = { players, objects: [a, b] };
    const trig = wardTriggers({ t0: [{ kind: "object", id: b.id }] }, view, ctxFor(redSpell()));
    expect(trig).toEqual([
      {
        permanent: b.id,
        controller: "B",
        payer: "A",
        counters: "spell1",
        cost: { kind: "mana", mana: "{2}" },
      },
    ]);
    expect(wardTriggers({ t0: [{ kind: "object", id: a.id }] }, view, ctxFor(redSpell()))).toEqual([]);
    expect(targetingProfile(["Ward—Pay 3 life."]).wards).toEqual([{ kind: "life", amount: 3 }]);
    expect(targetingProfile(["Ward—Discard a card."]).wards).toEqual([{ kind: "discard", count: 1 }]);
    expect(isLegalTarget(kill, obj(b), ctxFor(redSpell())).legal).toBe(true);
  });

  it("CR 702.21a: the spell is countered unless its controller pays", () => {
    const b = creature("B", { abilities: ["Ward {1}"] });
    const [t] = wardTriggers(
      { t0: [{ kind: "object", id: b.id }] },
      { players, objects: [b] },
      ctxFor(redSpell()),
    );
    expect(t).toBeDefined();
    expect(resolveWard(t as never, false)).toEqual({ counter: true });
    expect(resolveWard(t as never, true)).toEqual({ counter: false });
  });

  it("CR 702.21a: each ward instance triggers; one permanent targeted twice triggers once per instance", () => {
    const b = creature("B", { abilities: ["Ward {1}", "Ward {2}"] });
    const trig = wardTriggers(
      { t0: [{ kind: "object", id: b.id }], t1: [{ kind: "object", id: b.id }] },
      { players, objects: [b] },
      ctxFor(redSpell()),
    );
    expect(trig.map((t) => t.cost)).toEqual([
      { kind: "mana", mana: "{1}" },
      { kind: "mana", mana: "{2}" },
    ]);
  });
});

describe("kinds, zones and filters", () => {
  it("CR 115.4: any target is a creature, player, planeswalker or battle — not an artifact", () => {
    const s = spec("Lightning Bolt deals 3 damage to any target.", "Instant", "Lightning Bolt");
    const ctx = ctxFor(redSpell());
    expect(isLegalTarget(s, ply({ id: "B" }), ctx).legal).toBe(true);
    expect(isLegalTarget(s, obj(creature("B")), ctx).legal).toBe(true);
    expect(
      isLegalTarget(s, obj(creature("B", { types: ["Planeswalker"], subtypes: ["Jace"] })), ctx).legal,
    ).toBe(true);
    expect(isLegalTarget(s, obj(creature("B", { types: ["Battle"], subtypes: ["Siege"] })), ctx).legal).toBe(
      true,
    );
    expect(isLegalTarget(s, obj(creature("B", { types: ["Artifact"], subtypes: [] })), ctx).legal).toBe(
      false,
    );
  });

  it("CR 115.2: a commander in the command zone or a card in a graveyard is not a permanent", () => {
    const s = spec("Exile target creature.");
    const ctx = ctxFor(redSpell());
    expect(isLegalTarget(s, obj(creature("B", { zone: "command", isCommander: true })), ctx)).toMatchObject({
      legal: false,
      reason: "zone",
    });
    expect(isLegalTarget(s, obj(creature("B", { zone: "graveyard" })), ctx).legal).toBe(false);
  });

  it("CR 115.1a: counterspells target spells, Stifle-likes target abilities", () => {
    const counter = spec("Counter target spell.");
    const stifle = spec("Counter target activated or triggered ability.");
    const spellObj = creature("B", { id: "s9", zone: "stack", stackKind: "spell" });
    const trig = creature("B", { id: "ab9", zone: "stack", stackKind: "triggered", types: [], subtypes: [] });
    const ctx = ctxFor({ ...redSpell(), colours: "U" });
    expect(isLegalTarget(counter, obj(spellObj), ctx).legal).toBe(true);
    expect(isLegalTarget(counter, obj(trig), ctx).legal).toBe(false);
    expect(isLegalTarget(stifle, obj(trig), ctx).legal).toBe(true);
  });

  it("CR 115.5: a spell can't target itself", () => {
    const counter = spec("Counter target spell.");
    const self = creature("A", { id: "spell1", zone: "stack", stackKind: "spell" });
    expect(isLegalTarget(counter, obj(self), ctxFor(redSpell()))).toMatchObject({
      legal: false,
      reason: "self",
    });
  });

  it("CR 702.26b: phased-out permanents can't be targeted", () => {
    const s = spec("Destroy target creature.");
    expect(isLegalTarget(s, obj(creature("B", { phasedOut: true })), ctxFor(redSpell())).legal).toBe(false);
  });

  it("CR 208.1 / 202.3: power and mana value filters, X from context", () => {
    const big = spec("Destroy target creature with power 4 or greater.");
    expect(isLegalTarget(big, obj(creature("B", { power: 5 })), ctxFor(redSpell())).legal).toBe(true);
    expect(isLegalTarget(big, obj(creature("B", { power: 3 })), ctxFor(redSpell())).legal).toBe(false);
    const mvx = spec("Destroy target nonland permanent with mana value X or less.");
    const c = creature("B", { manaValue: 3 });
    expect(isLegalTarget(mvx, obj(c), ctxFor(redSpell(), { x: 3 })).legal).toBe(true);
    expect(isLegalTarget(mvx, obj(c), ctxFor(redSpell(), { x: 2 })).legal).toBe(false);
  });

  it("CR 105.2: colour filters (nonblack, red or green, multicolored)", () => {
    const s = spec("Destroy target nonblack creature.");
    expect(isLegalTarget(s, obj(creature("B", { colours: "B" })), ctxFor(redSpell())).legal).toBe(false);
    expect(isLegalTarget(s, obj(creature("B", { colours: "" })), ctxFor(redSpell())).legal).toBe(true);
    const m = spec("Destroy target multicolored permanent.");
    expect(isLegalTarget(m, obj(creature("B", { colours: "WU" })), ctxFor(redSpell())).legal).toBe(true);
    expect(isLegalTarget(m, obj(creature("B", { colours: "W" })), ctxFor(redSpell())).legal).toBe(false);
  });

  it("CR 702.73a: a changeling is every creature type for 'target Elf'", () => {
    const s = spec("Untap target Elf.");
    const c = creature("A", { subtypes: ["Shapeshifter"], abilities: ["Changeling"] });
    expect(isLegalTarget(s, obj(c), ctxFor(redSpell())).legal).toBe(true);
    expect(isLegalTarget(s, obj(creature("A")), ctxFor(redSpell())).legal).toBe(false);
  });

  it("CR 700.6: historic is artifact, legendary or Saga", () => {
    const s = spec("Return target historic permanent to its owner's hand.");
    expect(
      isLegalTarget(s, obj(creature("B", { supertypes: ["Legendary"] })), ctxFor(redSpell())).legal,
    ).toBe(true);
    expect(isLegalTarget(s, obj(creature("B")), ctxFor(redSpell())).legal).toBe(false);
  });

  it("CR 702.9a: 'with flying' reads the object's keywords", () => {
    const s = spec("Destroy target creature with flying.");
    expect(
      isLegalTarget(s, obj(creature("B", { abilities: ["Flying, vigilance"] })), ctxFor(redSpell())).legal,
    ).toBe(true);
    expect(isLegalTarget(s, obj(creature("B")), ctxFor(redSpell())).legal).toBe(false);
  });

  it("CR 205.3m: 'of the chosen type' uses the type chosen for the source", () => {
    const s = spec("Target creature of the chosen type gets +2/+2 until end of turn.");
    const ctx = ctxFor(redSpell(), { chosenType: "Bear" });
    expect(isLegalTarget(s, obj(creature("A")), ctx).legal).toBe(true);
    expect(isLegalTarget(s, obj(creature("A")), ctxFor(redSpell(), { chosenType: "Elf" })).legal).toBe(false);
  });

  it("CR 903.3: 'target commander' needs a commander", () => {
    const s = spec("Return target commander to its owner's hand.");
    expect(isLegalTarget(s, obj(creature("B", { isCommander: true })), ctxFor(redSpell())).legal).toBe(true);
    expect(isLegalTarget(s, obj(creature("B")), ctxFor(redSpell())).legal).toBe(false);
  });
});

describe("multiplayer relationships", () => {
  it("CR 102.3: every other player is an opponent in free-for-all; teammates are not", () => {
    const s = spec("Target opponent loses 3 life.");
    const ctx = ctxFor(redSpell());
    const view: GameView = { players, objects: [] };
    expect(legalTargets(s, view, ctx).map((r) => r.id)).toEqual(["B", "C", "D"]);
    const teams: TargetPlayer[] = [
      { id: "A", team: "1" },
      { id: "B", team: "1" },
      { id: "C", team: "2" },
      { id: "D", team: "2" },
    ];
    expect(legalTargets(s, { players: teams, objects: [] }, { source: redSpell() }).map((r) => r.id)).toEqual(
      ["C", "D"],
    );
  });

  it("CR 102.3: 'you don't control' includes a teammate's permanent; 'an opponent controls' doesn't", () => {
    const teams: TargetPlayer[] = [
      { id: "A", team: "1" },
      { id: "B", team: "1" },
      { id: "C", team: "2" },
    ];
    const notYou = spec("Return target creature you don't control to its owner's hand.");
    const opp = spec("Destroy target creature an opponent controls.");
    const mate = creature("B");
    const ctx: TargetContext = { source: redSpell(), players: teams };
    expect(isLegalTarget(notYou, obj(mate), ctx).legal).toBe(true);
    expect(isLegalTarget(opp, obj(mate), ctx).legal).toBe(false);
  });

  it("CR 800.4a: a player who left the game can't be targeted", () => {
    const s = spec("Target player draws a card.");
    expect(isLegalTarget(s, ply({ id: "C", left: true }), ctxFor(redSpell()))).toMatchObject({
      legal: false,
      reason: "left-game",
    });
  });

  it("CR 506.2 / 508.1b: 'defending player' is the player that creature attacks", () => {
    const s = spec("Destroy target creature defending player controls.", "Creature — Test");
    const ctx = ctxFor(redSpell(), { defendingPlayer: "C" });
    expect(isLegalTarget(s, obj(creature("C")), ctx).legal).toBe(true);
    expect(isLegalTarget(s, obj(creature("B")), ctx).legal).toBe(false);
  });

  it("CR 506.2: 'attacking you' excludes creatures attacking your planeswalker or another player", () => {
    const s = spec("Destroy target creature attacking you.");
    const atYou = creature("B", {
      attacking: { defenderKind: "player", defender: "A", defendingPlayer: "A" },
    });
    const atWalker = creature("B", {
      attacking: { defenderKind: "planeswalker", defender: "pw1", defendingPlayer: "A" },
    });
    const atC = creature("B", { attacking: { defenderKind: "player", defender: "C", defendingPlayer: "C" } });
    const ctx = ctxFor(redSpell());
    expect(isLegalTarget(s, obj(atYou), ctx).legal).toBe(true);
    expect(isLegalTarget(s, obj(atWalker), ctx).legal).toBe(false);
    expect(isLegalTarget(s, obj(atC), ctx).legal).toBe(false);
  });

  it("CR 115.1: legalTargets highlights every legal choice across a four-player board", () => {
    const s = spec("Destroy target creature an opponent controls.");
    const objects = [
      creature("A", { id: "a1" }),
      creature("B", { id: "b1" }),
      creature("C", { id: "c1", abilities: ["Hexproof"] }),
      creature("D", { id: "d1" }),
      creature("D", { id: "d2", zone: "graveyard" }),
    ];
    expect(legalTargets(s, { players, objects }, { source: redSpell() }).map((r) => r.id)).toEqual([
      "b1",
      "d1",
    ]);
  });
});

describe("choosing several targets", () => {
  it("CR 115.3 / 601.2c: one 'target' word can't pick the same object twice", () => {
    const s = spec("Tap up to two target creatures.");
    const c = creature("B");
    const ctx = ctxFor(redSpell(), { chosen: { [s.id]: [{ kind: "object", id: c.id }] } });
    expect(isLegalTarget(s, obj(c), ctx)).toMatchObject({ legal: false, reason: "duplicate" });
  });

  it("CR 115.3 / 601.2c: different 'target' words may pick the same object", () => {
    const p = parseOracleTargets("Target creature gets +1/+1 until end of turn. Untap target creature.");
    const [a, b] = allTargetSpecs(p.abilities[0] as never);
    const c = creature("A");
    const ctx = ctxFor(redSpell(), { chosen: { [(a as TargetSpec).id]: [{ kind: "object", id: c.id }] } });
    expect(isLegalTarget(b as TargetSpec, obj(c), ctx).legal).toBe(true);
  });

  it("CR 115.3 / 601.2c: 'another target' must differ from the first target", () => {
    const p = parseOracleTargets("Arc Trail deals 2 damage to any target and 1 damage to another target.", {
      name: "Arc Trail",
      typeLine: "Sorcery",
    });
    const [a, b] = allTargetSpecs(p.abilities[0] as never);
    const ctx = ctxFor(redSpell(), { chosen: { [(a as TargetSpec).id]: [{ kind: "player", id: "B" }] } });
    expect(isLegalTarget(b as TargetSpec, ply({ id: "B" }), ctx).legal).toBe(false);
    expect(isLegalTarget(b as TargetSpec, ply({ id: "C" }), ctx).legal).toBe(true);
  });

  it("CR 115.1: 'another target creature' can't be the source itself", () => {
    const s = spec(
      "{T}: Put a +1/+1 counter on another target creature you control.",
      "Creature — Elf",
      "Elf",
    );
    const me = creature("A", { id: "elf" });
    const src: TargetSource = {
      id: "elf",
      controller: "A",
      kind: "activated",
      stackId: "ab",
      colours: "G",
      types: ["Creature"],
    };
    expect(isLegalTarget(s, obj(me), ctxFor(src))).toMatchObject({ legal: false, reason: "source" });
    expect(isLegalTarget(s, obj(creature("A")), ctxFor(src)).legal).toBe(true);
  });

  it("CR 601.2c: a spell needs legal targets for every required target to be cast", () => {
    const p = parseOracleTargets("Target creature you control fights target creature you don't control.");
    const specs = allTargetSpecs(p.abilities[0] as never);
    const onlyMine: GameView = { players, objects: [creature("A"), creature("A")] };
    const both: GameView = {
      players,
      objects: [creature("A"), creature("B", { abilities: ["Shroud"] }), creature("C")],
    };
    expect(canChooseTargets(specs, onlyMine, { source: redSpell() })).toBe(false);
    expect(canChooseTargets(specs, both, { source: redSpell() })).toBe(true);
  });

  it("CR 115.3 / 601.2c: 'another target' needs two different legal objects", () => {
    const p = parseOracleTargets("Destroy target artifact and another target artifact.");
    const specs = allTargetSpecs(p.abilities[0] as never);
    const art = (id: string) => creature("B", { id, types: ["Artifact"], subtypes: [] });
    expect(canChooseTargets(specs, { players, objects: [art("x")] }, { source: redSpell() })).toBe(false);
    expect(canChooseTargets(specs, { players, objects: [art("x"), art("y")] }, { source: redSpell() })).toBe(
      true,
    );
  });

  it("CR 700.2a: a mode without legal targets can't be chosen", () => {
    const p = parseOracleTargets(
      "Choose one —\n• Destroy target artifact.\n• Destroy target enchantment.\n• Target player draws a card.",
    );
    const ab = p.abilities[0];
    const view: GameView = { players, objects: [creature("B", { types: ["Enchantment"], subtypes: [] })] };
    expect(legalModes(ab as never, view, { source: redSpell() })).toEqual([1, 2]);
  });

  it("CR 601.2c: 'X target creatures' needs exactly X", () => {
    const s = spec("Tap X target creatures.");
    const view: GameView = { players, objects: [creature("B"), creature("C")] };
    expect(canChooseTargets([s], view, { source: redSpell(), x: 2 })).toBe(true);
    expect(canChooseTargets([s], view, { source: redSpell(), x: 3 })).toBe(false);
  });
});

describe("on resolution", () => {
  const p = parseOracleTargets("Target creature you control fights target creature you don't control.");
  const [mine, theirs] = allTargetSpecs(p.abilities[0] as never) as [TargetSpec, TargetSpec];

  it("CR 608.2b: with one target illegal the spell still resolves for the legal one", () => {
    const a = creature("A", { id: "a" });
    const b = creature("B", { id: "b", abilities: ["Hexproof"] }); // gained hexproof in response
    const r = checkTargetsOnResolution(
      [mine, theirs],
      { [mine.id]: [{ kind: "object", id: "a" }], [theirs.id]: [{ kind: "object", id: "b" }] },
      { players, objects: [a, b] },
      { source: redSpell() },
    );
    expect(r.fizzles).toBe(false);
    expect(r.legal[mine.id]).toEqual([{ kind: "object", id: "a" }]);
    expect(r.illegal[0]?.check).toMatchObject({ reason: "hexproof" });
  });

  it("CR 608.2b: with every target illegal it doesn't resolve", () => {
    const r = checkTargetsOnResolution(
      [mine, theirs],
      { [mine.id]: [{ kind: "object", id: "gone" }], [theirs.id]: [{ kind: "object", id: "b", zcc: 1 }] },
      { players, objects: [creature("B", { id: "b", zcc: 2 })] },
      { source: redSpell() },
    );
    expect(r.fizzles).toBe(true);
    expect(r.illegal.map((i) => i.check)).toMatchObject([
      { reason: "missing" },
      { reason: "new-object", rule: "CR 400.7" },
    ]);
  });

  it("CR 608.2b: a spell that chose no targets ('up to one') still resolves", () => {
    const s = spec("Return up to one target creature to its owner's hand.");
    expect(checkTargetsOnResolution([s], {}, { players, objects: [] }, { source: redSpell() }).fizzles).toBe(
      false,
    );
  });

  it("CR 608.2b: a target may still be legal for its word even if chosen twice by different words", () => {
    const q = parseOracleTargets("Target creature gets +1/+1 until end of turn. Untap target creature.");
    const [x, y] = allTargetSpecs(q.abilities[0] as never) as [TargetSpec, TargetSpec];
    const c = creature("A", { id: "c" });
    const r = checkTargetsOnResolution(
      [x, y],
      { [x.id]: [{ kind: "object", id: "c" }], [y.id]: [{ kind: "object", id: "c" }] },
      { players, objects: [c] },
      { source: redSpell() },
    );
    expect(r.illegal).toEqual([]);
  });
});

describe("protection beyond targeting (DEBT)", () => {
  const red = { colours: "R", types: ["Creature"], subtypes: ["Goblin"] };
  it("CR 702.16e: damage from a source with the quality is prevented", () => {
    expect(isDamagePrevented(["Protection from red"], red)).toBe(true);
    expect(isDamagePrevented(["Protection from red"], { colours: "G", types: ["Creature"] })).toBe(false);
  });
  it("CR 702.16c / 702.16d: Auras and Equipment with the quality can't be attached", () => {
    expect(
      canAttachTo(["Protection from white"], { colours: "W", types: ["Enchantment"], subtypes: ["Aura"] }),
    ).toBe(false);
    expect(
      canAttachTo(["Protection from artifacts"], {
        colours: "",
        types: ["Artifact"],
        subtypes: ["Equipment"],
      }),
    ).toBe(false);
    expect(canAttachTo(["Protection from red"], { colours: "", types: ["Artifact"] })).toBe(true);
  });
  it("CR 702.16f: an attacker with protection can't be blocked by creatures with the quality", () => {
    expect(canBlockAttacker(["Protection from Goblins"], red)).toBe(false);
    expect(
      canBlockAttacker(["Protection from Goblins"], { colours: "R", types: ["Creature"], subtypes: ["Elf"] }),
    ).toBe(true);
  });
  it("CR 303.4a / 702.16b: an Aura spell can't target a creature with protection from its colour", () => {
    const p = parseOracleTargets("Enchant creature\nEnchanted creature gets +2/+2.", {
      typeLine: "Enchantment — Aura",
    });
    const s = p.abilities[0]?.targets[0] as TargetSpec;
    const aura: TargetSource = {
      id: "aura",
      controller: "A",
      kind: "spell",
      colours: "W",
      types: ["Enchantment"],
      subtypes: ["Aura"],
    };
    expect(
      isLegalTarget(s, obj(creature("A", { abilities: ["Protection from white"] })), ctxFor(aura)).legal,
    ).toBe(false);
  });
});
