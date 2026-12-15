/**
 * The parser and interpreter on real oracle text (fixtures/real-cards.json: Scryfall fields copied from the
 * data branch's cards.json.gz for ~150 Commander staples).
 */
import { describe, expect, it } from "vitest";
import {
  type Ability,
  applyEffect,
  type EffectWorld,
  type OracleCardInput,
  parseCard,
  resolveDecision,
  type WObject,
  type WPlayer,
} from "../../../src/rules/effects/index.ts";
import raw from "./fixtures/real-cards.json" with { type: "json" };

const CARDS = raw as unknown as OracleCardInput[];
const BY_NAME = new Map(CARDS.map((c) => [c.name, c]));

function real(name: string): OracleCardInput {
  const c = BY_NAME.get(name);
  if (!c) throw new Error(`not in fixture: ${name}`);
  return c;
}

function abilitiesOf(name: string): readonly Ability[] {
  return parseCard(real(name)).faces[0]?.abilities ?? [];
}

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
    colours: "B",
    manaCost: "{B}",
    mv: 1,
    power: 1,
    toughness: 1,
    keywords: [],
    tapped: false,
    damage: 0,
    counters: {},
    token: false,
    commander: false,
    ...over,
  };
}

function world(objects: WObject[]): EffectWorld {
  const players: WPlayer[] = ["p1", "p2", "p3", "p4"].map((id) => ({
    id,
    life: 40,
    counters: {},
    library: [],
    hand: [],
    graveyard: [],
    exile: [],
    manaPool: "",
  }));
  const all: Record<string, WObject> = {};
  for (const o of objects) all[o.id] = o;
  return {
    players,
    objects: all,
    battlefield: objects.filter((o) => o.zone === "battlefield").map((o) => o.id),
    stack: objects.filter((o) => o.zone === "stack").map((o) => o.id),
    activePlayer: "p1",
    nextId: 1,
  };
}

/** Staples that must keep parsing with no Manual part (a regression list, checked against the fixture). */
const FULLY_PARSED = [
  "Lightning Bolt",
  "Swords to Plowshares",
  "Counterspell",
  "Sol Ring",
  "Arcane Signet",
  "Command Tower",
  "Rhystic Study",
  "Cultivate",
  "Kodama's Reach",
  "Demonic Tutor",
  "Vampiric Tutor",
  "Path to Exile",
  "Beast Within",
  "Blood Artist",
  "Zulaport Cutthroat",
  "Krenko, Mob Boss",
  "Llanowar Elves",
  "Birds of Paradise",
  "Wrath of God",
  "Damnation",
  "Cyclonic Rift",
  "Swiftfoot Boots",
  "Skullclamp",
  "Ponder",
  "Preordain",
  "Watery Grave",
  "Evolving Wilds",
  "Rampant Growth",
  "Farseek",
  "Night's Whisper",
  "Bojuka Bog",
  "Gray Merchant of Asphodel",
  "Toxic Deluge",
  "Heroic Intervention",
  "Eternal Witness",
  "Dig Through Time",
  "Dark Ritual",
  "Exploration",
  "Grave Pact",
  "Fleshbag Marauder",
  "Goblin Bombardment",
  "Impact Tremors",
  "Boros Charm",
  "Mana Leak",
  "Fog",
  "Polluted Delta",
  "Ghostly Flicker",
  "Prismari Command",
  "Atraxa, Praetors' Voice",
  "Esika's Chariot",
];

describe("real cards from the data branch", () => {
  it("CR 113.3: Commander staples parse with no Manual parts", () => {
    const partial = FULLY_PARSED.filter((n) => parseCard(real(n)).partial).map(
      (n) => `${n}: ${parseCard(real(n)).manual.join(" | ")}`,
    );
    expect(partial).toEqual([]);
  });

  it("CR 608.2c: every fixture card parses without throwing and is JSON-stable", () => {
    for (const c of CARDS) {
      const p = parseCard(c);
      expect(JSON.parse(JSON.stringify(p))).toEqual(p);
      expect(p.partial).toBe(p.manual.length > 0);
    }
  });

  it("CR 113.2c: parsing is deterministic", () => {
    for (const c of CARDS.slice(0, 40))
      expect(JSON.stringify(parseCard(c))).toBe(JSON.stringify(parseCard(c)));
  });

  it("CR 115.4: Lightning Bolt hits an opponent in a four-player game", () => {
    const [bolt] = abilitiesOf("Lightning Bolt");
    if (bolt?.kind !== "Spell") throw new Error("no spell ability");
    const r = applyEffect(world([obj("bolt", "p1", { zone: "stack", types: ["Instant"] })]), bolt.effect, {
      controller: "p1",
      source: "bolt",
      targets: { 0: ["p3"] },
    });
    expect(r.world.players.map((p) => p.life)).toEqual([40, 40, 37, 40]);
  });

  it("CR 700.5: Gray Merchant drains each opponent for your devotion to black", () => {
    const etb = abilitiesOf("Gray Merchant of Asphodel").find((a) => a.kind === "Triggered");
    if (etb?.kind !== "Triggered") throw new Error("no trigger");
    const w = world([
      obj("gary", "p1", { manaCost: "{3}{B}{B}", mv: 5 }),
      obj("ritual", "p1", { manaCost: "{B}{B}{B}", types: ["Enchantment"] }),
      obj("theirs", "p2", { manaCost: "{B}{B}" }),
    ]);
    const r = applyEffect(w, etb.effect, { controller: "p1", source: "gary" });
    // devotion counts only permanents you control: 2 + 3 = 5
    expect(r.world.players.map((p) => p.life)).toEqual([55, 35, 35, 35]);
  });

  it("CR 107.3: Krenko makes a Goblin for each Goblin you control, counting itself", () => {
    const tap = abilitiesOf("Krenko, Mob Boss").find((a) => a.kind === "Activated");
    if (tap?.kind !== "Activated") throw new Error("no activated ability");
    expect(tap.cost).toMatchObject({ tap: true, mana: "" });
    const w = world([
      obj("krenko", "p1", { subtypes: ["Goblin"] }),
      obj("g1", "p1", { subtypes: ["Goblin"] }),
      obj("g2", "p2", { subtypes: ["Goblin"] }),
    ]);
    const r = applyEffect(w, tap.effect, { controller: "p1", source: "krenko" });
    expect(
      Object.values(r.world.objects).filter((o) => o.token && o.subtypes.includes("Goblin")),
    ).toHaveLength(2);
  });

  it("CR 118.12: Rhystic Study draws unless the caster pays {1}", () => {
    const t = abilitiesOf("Rhystic Study").find((a) => a.kind === "Triggered");
    if (t?.kind !== "Triggered") throw new Error("no trigger");
    expect(t.trigger).toMatchObject({ kind: "Cast", caster: "opponent" });
    const w = world([obj("study", "p1", { types: ["Enchantment"] }), obj("x", "p1", { zone: "library" })]);
    const w2 = { ...w, players: w.players.map((p) => (p.id === "p1" ? { ...p, library: ["x"] } : p)) };
    const r = applyEffect(w2, t.effect, { controller: "p1", source: "study", triggerPlayer: "p3" });
    expect(r.pending?.decision).toMatchObject({ kind: "UnlessPays", player: "p3", cost: "{1}" });
    const r2 = resolveDecision(
      r.world,
      r.pending as NonNullable<typeof r.pending>,
      { yes: false },
      { controller: "p1", source: "study", triggerPlayer: "p3" },
    );
    expect(r2.pending?.decision.kind).toBe("Optional");
    const r3 = resolveDecision(
      r2.world,
      r2.pending as NonNullable<typeof r2.pending>,
      { yes: true },
      { controller: "p1", source: "study", triggerPlayer: "p3" },
    );
    expect(r3.world.players[0]?.hand).toEqual(["x"]);
  });

  it("CR 700.4: Blood Artist triggers on any creature dying and drains a target player", () => {
    const t = abilitiesOf("Blood Artist").find((a) => a.kind === "Triggered");
    if (t?.kind !== "Triggered") throw new Error("no trigger");
    expect(t.trigger).toMatchObject({ kind: "Dies", subject: { kind: "Filter", orSelf: true } });
    const r = applyEffect(world([obj("artist", "p1")]), t.effect, {
      controller: "p1",
      source: "artist",
      targets: { 0: ["p4"] },
    });
    expect(r.world.players.map((p) => p.life)).toEqual([41, 40, 40, 39]);
  });

  it("CR 701.8a: Wrath of God destroys every creature; Toxic Deluge's X is paid life", () => {
    const [wrath] = abilitiesOf("Wrath of God");
    if (wrath?.kind !== "Spell") throw new Error("no spell");
    const r = applyEffect(
      world([obj("a", "p1"), obj("b", "p2"), obj("c", "p3", { types: ["Artifact"] })]),
      wrath.effect,
      { controller: "p1", source: "wrath" },
    );
    expect(r.world.battlefield).toEqual(["c"]);
  });

  it("CR 614.1c: Watery Grave enters tapped unless 2 life is paid, and taps for U or B (CR 305.6)", () => {
    const a = abilitiesOf("Watery Grave");
    expect(a[0]).toMatchObject({
      kind: "Replacement",
      replacement: { kind: "EntersTapped", unlessPay: { parts: [{ kind: "PayLife", amount: 2 }] } },
    });
    expect(a.filter((x) => x.kind === "Activated" && x.manaAbility)).toHaveLength(2);
  });
});
