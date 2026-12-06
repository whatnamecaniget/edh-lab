/**
 * T-092: the engine fields added in T-089 (card types, tutor mask, Treasure flag) are filled from card data.
 */
import { describe, expect, it } from "vitest";
import type { CardFace, CompactCard } from "../../src/card.ts";
import { HAND_MODELS } from "../../src/sim/models.ts";
import { profileCard } from "../../src/sim/profile.ts";
import { CARD_TYPE, MANA } from "../../src/sim/types.ts";
import raw from "./fixtures/real-cards.json" with { type: "json" };
import { simCard } from "./fixtures.ts";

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
const { W, U, B, R, G } = MANA;
const WUBRG = W | U | B | R | G;
const { artifact, creature, enchantment, instant, land, sorcery } = CARD_TYPE;

function real(name: string): FixtureCard {
  const f = FIXTURE.find((c) => c.name === name);
  if (!f) throw new Error(`not in real-cards.json: ${name}`);
  return f;
}

function asCard(f: FixtureCard): CompactCard {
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

const prof = (name: string, identity: number) => {
  const f = real(name);
  return profileCard(asCard(f), identity, f.tags);
};

/** A synthetic card with the given Oracle text (cards not in the fixture). */
const synth = (name: string, type: string, mc: string, text: string, identity: number) =>
  profileCard(simCard({ oid: name, name, type, mc, text }), identity, []);

describe("card types from the type line", () => {
  it("CR 205.2a: every profile carries the card types of its front face", () => {
    expect(prof("Sphinx Summoner", U | B).cardTypes).toBe(artifact | creature);
    expect(prof("Demonic Tutor", B).cardTypes).toBe(sorcery);
    expect(prof("Dark Ritual", B).cardTypes).toBe(instant);
    expect(prof("Smothering Tithe", W).cardTypes).toBe(enchantment);
    expect(prof("Dockside Extortionist", R).cardTypes).toBe(creature);
    expect(prof("Sol Ring", 0).cardTypes).toBe(artifact);
  });

  it("CR 205.2a: no fixture card has an empty type mask, and lands are lands", () => {
    for (const f of FIXTURE) {
      const p = profileCard(asCard(f), WUBRG, f.tags);
      expect(p.cardTypes, f.name).toBeGreaterThan(0);
      if (p.kind === "land") expect((p.cardTypes ?? 0) & land, f.name).toBe(land);
    }
  });

  it("CR 205.2a: a hand model keeps the card types of the text profile", () => {
    const d = real("Dockside Extortionist");
    expect(HAND_MODELS[d.oid]).toBeDefined();
    expect(prof("Dockside Extortionist", R).cardTypes).toBe(creature);
  });
});

describe("tutor mask", () => {
  it("CR 701.23a: Demonic Tutor finds any card (no mask)", () => {
    const t = prof("Demonic Tutor", B).tutor;
    expect(t).toEqual({ filter: "any", to: "hand" });
    expect(t?.mask).toBeUndefined();
  });

  it("CR 205.2a: an artifact or enchantment tutor masks either type (Enlightened Tutor)", () => {
    expect(prof("Enlightened Tutor", W).tutor).toEqual({
      filter: "any",
      mask: artifact | enchantment,
      to: "top",
    });
  });

  it("CR 205.2a: an instant or sorcery tutor masks both spell types (Mystical Tutor)", () => {
    expect(prof("Mystical Tutor", U).tutor?.mask).toBe(instant | sorcery);
    expect(prof("Mystical Tutor", U).tutor?.maskAll).toBeUndefined();
  });

  it("CR 205.2a: a creature tutor masks creature (Worldly Tutor)", () => {
    expect(prof("Worldly Tutor", G).tutor).toEqual({ filter: "creature", mask: creature, to: "top" });
  });

  it("CR 205.2a: an artifact creature tutor needs both types (Sphinx Summoner)", () => {
    expect(prof("Sphinx Summoner", U | B).tutor).toEqual({
      filter: "any",
      mask: artifact | creature,
      maskAll: true,
      to: "hand",
    });
  });

  it("CR 205.2a: an artifact tutor to hand names artifact only", () => {
    const p = synth(
      "Artifact Seeker",
      "Sorcery",
      "{2}{U}",
      "Search your library for an artifact card, reveal it, put it into your hand, then shuffle.",
      U,
    );
    expect(p.tutor).toEqual({ filter: "any", mask: artifact, to: "hand" });
  });

  it("CR 205.2a: a planeswalker tutor and a typed battlefield tutor are masked too", () => {
    const pw = synth(
      "Walker Seeker",
      "Sorcery",
      "{3}{U}",
      "Search your library for a planeswalker card, reveal it, put it into your hand, then shuffle.",
      U,
    );
    expect(pw.tutor?.mask).toBe(CARD_TYPE.planeswalker);
    const ench = synth(
      "Aura Seeker",
      "Sorcery",
      "{3}{W}",
      "Search your library for an enchantment card, put it onto the battlefield, then shuffle.",
      W,
    );
    expect(ench.tutor).toEqual({ filter: "any", mask: enchantment, to: "battlefield" });
  });

  it("CR 205.2a: any qualifier beyond card types still leaves the tutor unmodelled", () => {
    for (const desc of [
      "a legendary creature card",
      "a blue creature card",
      "an artifact, creature, or enchantment card",
      "a creature or planeswalker or artifact card",
    ]) {
      const p = synth(
        "Qualified",
        "Sorcery",
        "{2}{U}",
        `Search your library for ${desc}, reveal it, put it into your hand, then shuffle.`,
        U,
      );
      expect(p.tutor, desc).toBeUndefined();
    }
  });

  it("CR 701.23a: Imperial Recruiter (power qualifier) stays unmodelled", () => {
    expect(prof("Imperial Recruiter", R).tutor).toBeUndefined();
  });
});

describe("Treasure flag", () => {
  it("CR 111.10a: Strike It Rich and Big Score make Treasure that outlasts the phase", () => {
    expect(prof("Strike It Rich", R | G).mana?.treasure).toBe(true);
    const big = prof("Big Score", R);
    expect(big.mana).toEqual({ amount: 2, colours: R, sick: false, once: true, treasure: true });
  });

  it("CR 111.10a: a permanent whose enters trigger makes Treasure gets the flag", () => {
    const p = synth(
      "Pirate Mint",
      "Creature — Pirate",
      "{1}{R}",
      "When this creature enters, create two Treasure tokens.",
      R,
    );
    expect(p.mana).toEqual({ amount: 2, colours: R, sick: false, once: true, treasure: true });
  });

  it("CR 111.10a: Dockside Extortionist (hand model, three Treasures once) has the flag", () => {
    expect(prof("Dockside Extortionist", R).mana).toEqual({
      amount: 3,
      colours: R,
      sick: false,
      once: true,
      treasure: true,
    });
  });

  it("CR 106.1b: Dark Ritual and other plain rituals have no flag", () => {
    expect(prof("Dark Ritual", B).mana).toEqual({ amount: 3, colours: B, sick: false, once: true });
    expect(prof("Cabal Ritual", B).mana?.treasure).toBeUndefined();
  });

  it("CR 111.10a: mana rocks and repeatable Treasure engines have no flag (Smothering Tithe)", () => {
    expect(prof("Sol Ring", 0).mana?.treasure).toBeUndefined();
    const tithe = prof("Smothering Tithe", W);
    expect(tithe.mana?.treasure).toBeUndefined();
    expect(tithe.mana?.once).toBe(false);
  });
});
