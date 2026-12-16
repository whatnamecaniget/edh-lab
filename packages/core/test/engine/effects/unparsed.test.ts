/**
 * T-195 (review round 2): unparsed trigger conditions read clause by clause (engine/effects/unparsed.ts). A
 * reminder is silenced only when every clause is shown not to match the event; a clause that may match, or one
 * that can't be read, keeps it. Facts are relative to the trigger's controller ("you", CR 109.5).
 */
import { describe, expect, it } from "vitest";
import type { EventFacts, EventObject, EventShape } from "../../../src/engine/effects/unparsed.ts";
import { manualPossible, selfReferences, triggerClauses } from "../../../src/engine/effects/unparsed.ts";

const obj = (o: Partial<EventObject> = {}): EventObject => ({
  yours: true,
  isSource: false,
  hostsSource: false,
  tapped: false,
  counters: false,
  types: ["creature", "bear"],
  ...o,
});

/** An event: by default in the trigger controller's turn, about something of the trigger controller. */
function facts(event: EventShape, o: Partial<EventFacts> = {}): EventFacts {
  return { event, actorIsYou: true, object: null, yourTurn: true, ...o };
}

const dies = (o: Partial<EventObject> = {}, f: Partial<EventFacts> = {}) =>
  facts({ kind: "leaves", dies: true }, { object: obj(o), actorIsYou: o.yours ?? true, ...f });
const enters = (o: Partial<EventObject> = {}, f: Partial<EventFacts> = {}) =>
  facts({ kind: "enters" }, { object: obj(o), actorIsYou: o.yours ?? true, ...f });
const attacks = (o: Partial<EventObject> = {}, f: Partial<EventFacts> = {}) =>
  facts({ kind: "attacks" }, { object: obj(o), actorIsYou: o.yours ?? true, ...f });
const cast = (byYou: boolean, yourTurn = true) => facts({ kind: "cast" }, { actorIsYou: byYou, yourTurn });
const upkeep = (yourTurn: boolean) => facts({ kind: "step", step: "upkeep" }, { actorIsYou: null, yourTurn });

describe("T-195: unparsed trigger conditions, clause by clause", () => {
  it("CR 603.1: a condition with several trigger events is split into its clauses, nothing else is", () => {
    expect(triggerClauses("Whenever an opponent casts a spell during your turn and when ~ dies")).toEqual([
      "Whenever an opponent casts a spell during your turn",
      "when ~ dies",
    ]);
    expect(triggerClauses("When ~ enters and at the beginning of your upkeep")).toHaveLength(2);
    expect(triggerClauses("When ~ enters or when it's turned face up")).toHaveLength(2);
    expect(triggerClauses("Whenever you attack with one or more Gods and whenever a God dies")).toHaveLength(
      2,
    );
    expect(triggerClauses("Whenever ~ and at least one other creature attack")).toHaveLength(1);
    expect(triggerClauses("Whenever ~ enters or attacks")).toHaveLength(1);
  });

  it("CR 603.2, 603.10a: Voice of Resurgence — its own death reminds in every turn; another death or the controller's spell doesn't", () => {
    const voice = "Whenever an opponent casts a spell during your turn and when ~ dies";
    expect(manualPossible(voice, dies({ isSource: true }, { yourTurn: false }))).toBe(true);
    expect(manualPossible(voice, dies({ isSource: true }, { yourTurn: true }))).toBe(true);
    expect(manualPossible(voice, dies({ yours: false }, { yourTurn: false }))).toBe(false);
    expect(manualPossible(voice, dies({ yours: true }))).toBe(false);
    expect(manualPossible(voice, cast(false, true))).toBe(true);
    expect(manualPossible(voice, cast(false, false))).toBe(false);
    expect(manualPossible(voice, cast(true, true))).toBe(false);
  });

  it("CR 603.2: Kratos, Stoic Father — any God's death may trigger it, an opponent's attack can't", () => {
    const kratos = "Whenever you attack with one or more Gods and whenever a God dies";
    expect(manualPossible(kratos, dies({ yours: false, types: ["creature", "god"] }))).toBe(true);
    expect(manualPossible(kratos, dies({ yours: true, types: ["creature", "god"] }))).toBe(true);
    expect(manualPossible(kratos, attacks({ yours: false }))).toBe(false);
    expect(manualPossible(kratos, attacks({ yours: true }))).toBe(true);
  });

  it("CR 603.2, 109.5: a clause about another event can't match; one that can't be read keeps the reminder", () => {
    const room = "Whenever an enchantment you control enters and whenever you fully unlock a Room";
    expect(manualPossible(room, enters({ yours: false }))).toBe(false);
    expect(manualPossible(room, enters({ yours: true }))).toBe(true);
    const odd = "Whenever an enchantment you control enters and whenever you frobnicate a widget";
    expect(manualPossible(odd, enters({ yours: false }))).toBe(true);
  });

  it("CR 102.2, 109.5: 'you or an opponent' is every player; 'you' and 'an opponent' as the one who acts", () => {
    expect(manualPossible("Whenever you or an opponent casts a spell", cast(false))).toBe(true);
    expect(manualPossible("Whenever you or an opponent casts a spell", cast(true))).toBe(true);
    expect(manualPossible("Whenever you cast a spell from your graveyard", cast(false))).toBe(false);
    expect(
      manualPossible(
        "Whenever an opponent draws a card except the first one",
        facts({ kind: "draw" }, { actorIsYou: true }),
      ),
    ).toBe(false);
    expect(
      manualPossible(
        "Whenever an opponent draws a card except the first one",
        facts({ kind: "draw" }, { actorIsYou: false }),
      ),
    ).toBe(true);
    // CR 508.1: "you attack" — the attacking player.
    expect(manualPossible("Whenever you attack a player", attacks({ yours: false }))).toBe(false);
    expect(manualPossible("Whenever you attack a player", attacks({ yours: true }))).toBe(true);
    // "You're dealt" isn't something "you" do.
    expect(
      manualPossible(
        "Whenever you're dealt combat damage",
        facts({ kind: "combatDamage" }, { actorIsYou: false, object: obj({ yours: false }) }),
      ),
    ).toBe(true);
  });

  it("CR 109.5: 'you control' counts only when it belongs to the subject, not to an Aura, a planeswalker or another permanent", () => {
    // Killian, Decisive Mentor: the Aura is the controller's, the attacking creature may be anyone's.
    const killian = "Whenever one or more creatures that are enchanted by an Aura you control attack";
    expect(manualPossible(killian, attacks({ yours: false }))).toBe(true);
    // Artful Looter: "you control" is the other permanent's.
    const looter = "Whenever a permanent that shares an artist with another permanent you control enters";
    expect(manualPossible(looter, enters({ yours: false }))).toBe(true);
    // Revenge of Ravens: "you control" is the planeswalker's (the attacked one).
    const ravens = "Whenever a creature attacks you or a planeswalker you control";
    expect(manualPossible(ravens, attacks({ yours: false }))).toBe(true);
    // The subject's own: "a creature you control", "another nontoken creature you control with …".
    expect(manualPossible("Whenever a creature you control dies during combat", dies({ yours: false }))).toBe(
      false,
    );
    expect(manualPossible("Whenever a creature you control dies during combat", dies({ yours: true }))).toBe(
      true,
    );
    const nontoken = "Whenever another nontoken creature you control with power 2 or greater enters";
    expect(manualPossible(nontoken, enters({ yours: false }))).toBe(false);
    expect(manualPossible(nontoken, enters({ yours: true }))).toBe(true);
    expect(manualPossible(nontoken, enters({ yours: true, isSource: true }))).toBe(false);
    expect(
      manualPossible("Whenever a creature you don't control dies during combat", dies({ yours: true })),
    ).toBe(false);
    expect(
      manualPossible(
        "Whenever a creature enters under an opponent's control during combat",
        enters({ yours: true }),
      ),
    ).toBe(false);
    expect(
      manualPossible("Whenever a creature enters under your control during combat", enters({ yours: false })),
    ).toBe(false);
  });

  it("CR 603.2: '~' is the source itself; '~ or another …' is the source or the rest", () => {
    expect(manualPossible("When ~ dies during combat", dies({ isSource: false }))).toBe(false);
    expect(manualPossible("When ~ dies during combat", dies({ isSource: true }))).toBe(true);
    const greenshell =
      "Whenever ~ or another creature you control with toughness greater than its power enters";
    expect(manualPossible(greenshell, enters({ isSource: true }))).toBe(true);
    expect(manualPossible(greenshell, enters({ yours: true }))).toBe(true);
    expect(manualPossible(greenshell, enters({ yours: false }))).toBe(false);
    // Sokka: "~ and at least one other creature attack" reminds once, on the source's attack.
    expect(manualPossible("Whenever ~ and at least one other creature attack", attacks())).toBe(false);
    expect(
      manualPossible("Whenever ~ and at least one other creature attack", attacks({ isSource: true })),
    ).toBe(true);
  });

  it("CR 303.4, 301.5: 'enchanted creature' / 'equipped creature' is the permanent the source is attached to", () => {
    const t = "Whenever enchanted creature attacks alone";
    expect(manualPossible(t, attacks({ hostsSource: false }))).toBe(false);
    expect(manualPossible(t, attacks({ hostsSource: true, yours: false }))).toBe(true);
  });

  it("CR 603.2, 503.1: 'at the beginning of your upkeep' is the controller's upkeep; 'during your turn' at a clause's end", () => {
    const t = "When ~ enters and at the beginning of your upkeep";
    expect(manualPossible(t, upkeep(true))).toBe(true);
    expect(manualPossible(t, upkeep(false))).toBe(false);
    expect(manualPossible(t, enters({ isSource: false }))).toBe(false);
    expect(
      manualPossible("Whenever you cast a spell from exile during an opponent's turn", cast(true, true)),
    ).toBe(false);
    expect(
      manualPossible("Whenever you cast a spell from exile during an opponent's turn", cast(true, false)),
    ).toBe(true);
    // "during their turn" is the caster's turn, not a turn of the trigger's controller: no check.
    expect(manualPossible("Whenever an opponent casts a spell during their turn", cast(false, true))).toBe(
      true,
    );
  });

  it("CR 603.2: shapes it can't settle keep the reminder (compound subjects, enters tapped by an untapped check only)", () => {
    const both = "Whenever a creature you control dies or a creature an opponent controls dies";
    expect(manualPossible(both, dies({ yours: true }))).toBe(true);
    expect(manualPossible(both, dies({ yours: false }))).toBe(true);
    const amulet = "Whenever a permanent you control enters tapped";
    expect(manualPossible(amulet, enters({ tapped: false }))).toBe(false);
    expect(manualPossible(amulet, enters({ tapped: true }))).toBe(true);
    expect(
      manualPossible(
        "Whenever you tap a creature for mana",
        facts({ kind: "tappedForMana" }, { object: obj({ types: ["land", "forest"] }) }),
      ),
    ).toBe(false);
    // An earthbended land is a creature the engine doesn't know of (type changes are resolved by hand).
    expect(
      manualPossible(
        "Whenever you tap a creature for mana",
        facts({ kind: "tappedForMana" }, { object: obj({ types: ["land", "forest"], counters: true }) }),
      ),
    ).toBe(true);
    expect(
      manualPossible(
        "Whenever you tap a creature for mana",
        facts(
          { kind: "tappedForMana" },
          { actorIsYou: false, object: obj({ types: ["land", "forest"], counters: true }) },
        ),
      ),
    ).toBe(false);
    expect(
      manualPossible(
        "Whenever you tap a creature for mana",
        facts({ kind: "tappedForMana" }, { object: obj() }),
      ),
    ).toBe(true);
  });
  it("CR 109.5, 603.2: a compound object ('targets you or a creature you control') doesn't hide who acts; two predicates for the event do", () => {
    const reparations = "Whenever an opponent casts a spell that targets you or a creature you control";
    expect(manualPossible(reparations, cast(true))).toBe(false);
    expect(manualPossible(reparations, cast(false))).toBe(true);
    const danitha = "Whenever you cast a spell that targets an opponent or a creature an opponent controls";
    expect(manualPossible(danitha, cast(false))).toBe(false);
    const dogmeat = "Whenever a creature you control that's enchanted or equipped attacks";
    expect(manualPossible(dogmeat, attacks({ yours: false }))).toBe(false);
    expect(
      manualPossible("Whenever you sacrifice a permanent or a creature dies", dies({ yours: false })),
    ).toBe(true);
    expect(manualPossible("Whenever you cast a spell or an opponent casts a spell", cast(false))).toBe(true);
  });
  it("CR 119.3, 603.2: one subject with two verbs ('you gain or lose life', 'dies or is put into exile') is still one subject", () => {
    const moonstone = "Whenever you gain or lose life during your turn";
    const life = (byYou: boolean, yourTurn: boolean) =>
      facts({ kind: "life", delta: -1 }, { actorIsYou: byYou, yourTurn });
    expect(manualPossible(moonstone, life(false, true))).toBe(false);
    expect(manualPossible(moonstone, life(true, false))).toBe(false);
    expect(manualPossible(moonstone, life(true, true))).toBe(true);
    const exile = "Whenever a creature you control dies or is put into exile";
    expect(manualPossible(exile, dies({ yours: false }))).toBe(false);
    expect(manualPossible(exile, dies({ yours: true }))).toBe(true);
  });

  it("CR 201.5: the card's own name (or the short name of a legendary card) is the source", () => {
    expect(
      selfReferences(
        "Whenever General Kudro or another Human you control enters",
        "General Kudro of Drannith",
        true,
      ),
    ).toBe("Whenever ~ or another Human you control enters");
    expect(selfReferences("When Éomer enters", "Éomer, King of Rohan", true)).toBe("When ~ enters");
    expect(selfReferences("When Ao dies", "Ao, the Dawn Sky", true)).toBe("When ~ dies");
    expect(selfReferences("Whenever a Herald attacks", "Herald of Kozilek", false)).toBe(
      "Whenever a Herald attacks",
    );
    expect(selfReferences("Whenever an Aura you control enters", "Aura Gnarlid", false)).toBe(
      "Whenever an Aura you control enters",
    );
  });
});
