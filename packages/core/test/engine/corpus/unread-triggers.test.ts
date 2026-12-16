/**
 * T-197 corpus: triggers that no engine event reached (they never fired, not even as a reminder) and "cast … from
 * your hand" read from the zone the spell was cast from. Real cards, the effects runtime, four seats; each scenario
 * names its Comprehensive Rules number.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import {
  activate,
  answerEffect,
  attack,
  bf,
  board,
  cast,
  done,
  hand,
  id,
  life,
  manuals,
  perm,
  resolveAll,
  settleTriggers,
  stackNames,
  submit,
  toStep,
} from "./helpers.ts";

// Auto-pass off: every step stops, so the scenarios can stop in a given main phase.
const G = (extra: object = {}) => ({
  commander: "Sigarda, Host of Herons",
  basic: "Forest",
  autoPass: false,
  ...extra,
});
const R = (extra: object = {}) => ({
  commander: "Krenko, Mob Boss",
  basic: "Mountain",
  autoPass: false,
  ...extra,
});

const reminders = (s: GameState): string[] =>
  [...manuals(s).map((d) => (d.kind === "manual" ? d.text : "")), ...stackNames(s)].filter((t) =>
    /Check whether this triggers/.test(t),
  );

/** Every "check whether this triggers" window closed by drain() since the last reset. */
const closed: string[] = [];

const triggered = (s: GameState, name: string): number =>
  s.log.filter((e) => e.text === `${name} triggers.`).length;

/** Resolves everything, answering trigger order/targets with the first choices and "may" with no. */
function drain(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 40; i++) {
    s = resolveAll(s);
    const d = s.decisions[0];
    if (!d) break;
    if (d.kind === "orderTriggers" || d.kind === "triggerTargets") s = settleTriggers(s);
    else if (d.kind === "effect") s = answerEffect(s, d, { yes: false });
    else if (d.kind === "manual") {
      if (/Check whether this triggers/.test(d.text)) closed.push(d.text);
      s = done(s);
    } else break;
  }
  return s;
}

/** Plays on (draining the stack at every stop) until the step of the given seat's turn. */
function playTo(state: GameState, step: string, active: number): GameState {
  let s = state;
  for (let i = 0; i < 60; i++) {
    s = drain(s);
    if (s.turn?.turn.step === step && s.turn.turn.active === `p${active}`) return s;
    const next = toStep(s, step, active);
    if (next === s) break;
    s = next;
  }
  return drain(s);
}

describe("T-197 main phase triggers (CR 505.1a, 505.1b, 603.2)", () => {
  it("CR 505.1b, 603.2: Four Knocks draws at the beginning of its controller's first main phase only", () => {
    let s = board([G({ battlefield: ["Four Knocks"] }), R(), R(), R()]);
    const before = triggered(s, "Four Knocks");
    s = playTo(s, "main", 1);
    expect(triggered(s, "Four Knocks")).toBe(before);
    const cards = hand(s, 0).length;
    s = playTo(s, "main", 0);
    expect(triggered(s, "Four Knocks")).toBe(before + 1);
    // the draw step's card and Four Knocks's
    expect(hand(s, 0).length).toBe(cards + 2);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 505.1a, 603.2: Ninja Pizza makes a Food at the beginning of its controller's second main phase, not the first", () => {
    let s = board([G(), R(), R(), R({ battlefield: ["Ninja Pizza"] })]);
    s = playTo(s, "main", 3);
    const food = (x: GameState) =>
      x.table.players[3]?.zones.battlefield.filter((c) => c.face.name === "Food").length;
    expect(food(s)).toBe(0);
    expect(triggered(s, "Ninja Pizza")).toBe(0);
    s = playTo(s, "end", 3);
    expect(triggered(s, "Ninja Pizza")).toBe(1);
    expect(food(s)).toBe(1);
  });

  it("CR 505.1a, 505.1b, 603.2: Magus of the Vineyard triggers in each player's first main phase; Belbe in each postcombat main phase", () => {
    let s = board([
      G({ battlefield: ["Magus of the Vineyard", "Belbe, Corrupted Observer"] }),
      R(),
      R(),
      R(),
    ]);
    const magus = triggered(s, "Magus of the Vineyard");
    const belbe = triggered(s, "Belbe, Corrupted Observer");
    s = playTo(s, "main", 1);
    expect(triggered(s, "Magus of the Vineyard")).toBe(magus + 1);
    s = playTo(s, "main", 2);
    // seat 1's postcombat main phase (Belbe: "each"), then seat 2's first main phase
    expect(triggered(s, "Belbe, Corrupted Observer")).toBeGreaterThanOrEqual(belbe + 1);
    expect(triggered(s, "Magus of the Vineyard")).toBe(magus + 2);
    expect(reminders(s)).toEqual([]);
  });
});

describe("T-197 sacrifice is known (CR 701.21a, 603.2)", () => {
  /** The board after seat 0 cracks its Evolving Wilds (the search is answered by drain). */
  const crack = (s: GameState): GameState => drain(activate(s, 0, "Evolving Wilds", 0));
  const bolt = (s: GameState, seat: number, name: string): GameState =>
    drain(cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, seat, name) }] } }));

  it("CR 701.21a, 603.2: Mayhem Devil triggers by itself when a player sacrifices a permanent, for any player", () => {
    closed.length = 0;
    let s = board([G({ battlefield: ["Evolving Wilds"] }), R({ battlefield: ["Mayhem Devil"] }), R(), R()]);
    s = crack(s);
    expect(triggered(s, "Mayhem Devil")).toBe(1);
    expect(closed).toEqual([]);
  });

  it("CR 701.21a: a sacrifice by an effect (Diabolic Edict) triggers Mayhem Devil by itself", () => {
    closed.length = 0;
    let s = board([
      G({ hand: ["Diabolic Edict"], basic: "Swamp", battlefield: ["Swamp", "Swamp"] }),
      R({ battlefield: ["Grizzly Bears"] }),
      R({ battlefield: ["Mayhem Devil"] }),
      R(),
    ]);
    s = drain(cast(s, 0, "Diabolic Edict", { targets: { t0: [{ player: 1 }] } }));
    expect(bf(s, 1)).not.toContain("Grizzly Bears");
    expect(triggered(s, "Mayhem Devil")).toBe(1);
    expect(closed).toEqual([]);
  });

  it("CR 700.4, 701.21a: a creature destroyed by lethal damage isn't sacrificed: no Mayhem Devil, no reminder", () => {
    closed.length = 0;
    let s = board([
      G({ hand: ["Lightning Bolt"], basic: "Mountain", battlefield: ["Mountain"] }),
      R({ battlefield: ["Mayhem Devil", "Grizzly Bears"] }),
      R(),
      R(),
    ]);
    s = bolt(s, 1, "Grizzly Bears");
    expect(bf(s, 1)).not.toContain("Grizzly Bears");
    expect(triggered(s, "Mayhem Devil")).toBe(0);
    expect(closed).toEqual([]);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 701.21a, 109.5: Korvold triggers for its controller's sacrifice only", () => {
    closed.length = 0;
    let s = board([
      G({ battlefield: ["Evolving Wilds"] }),
      R({ battlefield: ["Korvold, Fae-Cursed King"] }),
      R(),
      R(),
    ]);
    s = crack(s);
    expect(triggered(s, "Korvold, Fae-Cursed King")).toBe(0);
    expect(closed).toEqual([]);
    s = board([G({ battlefield: ["Evolving Wilds", "Korvold, Fae-Cursed King"] }), R(), R(), R()]);
    const cards = hand(s, 0).length;
    s = crack(s);
    expect(triggered(s, "Korvold, Fae-Cursed King")).toBe(1);
    expect(hand(s, 0).length).toBe(cards + 1);
  });

  it("CR 701.21a, 603.2: Tolls of War and Szarel: a sacrifice during your turn triggers; a creature dying doesn't remind", () => {
    closed.length = 0;
    let s = board([G({ battlefield: ["Evolving Wilds", "Tolls of War"] }), R(), R(), R()]);
    s = crack(s);
    expect(triggered(s, "Tolls of War")).toBe(1);
    expect(bf(s, 0)).toContain("Ally");
    expect(closed).toEqual([]);
    s = board([
      G({
        hand: ["Lightning Bolt"],
        basic: "Mountain",
        battlefield: ["Mountain", "Szarel, Genesis Shepherd", "Tolls of War", "Grizzly Bears"],
      }),
      R(),
      R(),
      R(),
    ]);
    s = bolt(s, 0, "Grizzly Bears");
    expect(triggered(s, "Szarel, Genesis Shepherd") + triggered(s, "Tolls of War")).toBe(0);
    expect(closed).toEqual([]);
  });
});

describe("T-197 'cast … from your hand' from the zone the spell was cast from (CR 601.2a, 603.2)", () => {
  it("CR 601.2a, 603.2: Gale triggers by itself for an instant cast from the hand, not for a creature spell", () => {
    closed.length = 0;
    let s = board([
      G({
        hand: ["Lightning Bolt", "Grizzly Bears"],
        battlefield: ["Gale, Waterdeep Prodigy", "Mountain", "Forest", "Forest"],
      }),
      R(),
      R(),
      R(),
    ]);
    s = drain(cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } }));
    expect(triggered(s, "Gale, Waterdeep Prodigy")).toBe(1);
    expect(closed).toEqual([]);
    s = drain(cast(s, 0, "Grizzly Bears"));
    expect(triggered(s, "Gale, Waterdeep Prodigy")).toBe(1);
    expect(closed).toEqual([]);
  });

  it("CR 601.2a, 903.8: Jodah triggers for a legendary spell cast from the hand, not for the commander cast from the command zone", () => {
    closed.length = 0;
    const seat = {
      commander: "Krenko, Mob Boss",
      basic: "Mountain",
      autoPass: false,
      hand: ["Inti, Seneschal of the Sun"],
      battlefield: ["Jodah, the Unifier", "Mountain", "Mountain", "Mountain", "Mountain"],
    };
    let s = board([seat, R(), R(), R()]);
    s = drain(cast(s, 0, "Krenko, Mob Boss", { from: "command" }));
    expect(bf(s, 0)).toContain("Krenko, Mob Boss");
    expect(triggered(s, "Jodah, the Unifier")).toBe(0);
    expect(closed).toEqual([]);
    s = board([seat, R(), R(), R()]);
    s = drain(cast(s, 0, "Inti, Seneschal of the Sun"));
    expect(triggered(s, "Jodah, the Unifier")).toBe(1);
    expect(closed).toEqual([]);
  });

  it("CR 603.2: an unreadable cast trigger about instants and sorceries doesn't remind on a creature spell (Forum Necroscribe)", () => {
    closed.length = 0;
    let s = board([
      G({ hand: ["Grizzly Bears"], battlefield: ["Forum Necroscribe", "Forest", "Forest"] }),
      R(),
      R(),
      R(),
    ]);
    s = drain(cast(s, 0, "Grizzly Bears"));
    expect(closed).toEqual([]);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 205.3, 603.2: 'an instant, sorcery, or Wizard spell' (Windrider Wizard): a Bear spell doesn't remind, an instant does", () => {
    closed.length = 0;
    let s = board([
      G({
        hand: ["Grizzly Bears", "Lightning Bolt"],
        battlefield: ["Windrider Wizard", "Forest", "Forest", "Forest", "Mountain"],
      }),
      R(),
      R(),
      R(),
    ]);
    s = drain(cast(s, 0, "Grizzly Bears"));
    expect(closed).toEqual([]);
    s = drain(cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } }));
    expect(closed.length).toBe(1);
  });
});

describe("T-197 counters put by a player (CR 122.6, 122.6a, 603.2)", () => {
  it("CR 122.6, 603.2: Terrasymbiosis triggers when its controller puts +1/+1 counters on their creature (Battlegrowth)", () => {
    closed.length = 0;
    let s = board([
      G({ hand: ["Battlegrowth"], battlefield: ["Terrasymbiosis", "Grizzly Bears", "Forest"] }),
      R(),
      R(),
      R(),
    ]);
    s = drain(cast(s, 0, "Battlegrowth", { targets: { t0: [{ card: perm(s, 0, "Grizzly Bears") }] } }));
    expect(triggered(s, "Terrasymbiosis")).toBe(1);
    expect(closed).toEqual([]);
  });

  it("CR 122.6a, 603.2: a creature entering with counters: its controller put them (Hangarback Walker); not another player's", () => {
    closed.length = 0;
    const walker = (seat: number) =>
      board(
        [0, 1, 2, 3].map((i) =>
          i === seat
            ? G({
                hand: ["Hangarback Walker"],
                battlefield: ["Forest", "Forest", ...(i === 0 ? ["Terrasymbiosis"] : [])],
              })
            : i === 0
              ? G({ battlefield: ["Terrasymbiosis"] })
              : R(),
        ),
      );
    let s = walker(0);
    s = drain(cast(s, 0, "Hangarback Walker", { x: 1 }));
    expect(triggered(s, "Terrasymbiosis")).toBe(1);
    expect(closed).toEqual([]);
    // Another player's creature with counters: not "you put" (seat 1 casts its own Walker).
    s = walker(1);
    s = toStep(s, "main", 1);
    s = drain(cast(s, 1, "Hangarback Walker", { x: 1 }));
    expect(bf(s, 1)).toContain("Hangarback Walker");
    expect(triggered(s, "Terrasymbiosis")).toBe(0);
    expect(closed).toEqual([]);
  });

  it("CR 122.6, 109.5: Generous Patron: counters you put on a creature you don't control", () => {
    closed.length = 0;
    let s = board([
      G({
        hand: ["Battlegrowth", "Battlegrowth"],
        battlefield: ["Generous Patron", "Grizzly Bears", "Forest", "Forest"],
      }),
      R({ battlefield: ["Grizzly Bears"] }),
      R(),
      R(),
    ]);
    s = drain(cast(s, 0, "Battlegrowth", { targets: { t0: [{ card: perm(s, 0, "Grizzly Bears") }] } }));
    expect(triggered(s, "Generous Patron")).toBe(0);
    s = drain(cast(s, 0, "Battlegrowth", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } }));
    expect(triggered(s, "Generous Patron")).toBe(1);
    expect(closed).toEqual([]);
  });
});

describe("T-197 cards leaving a graveyard (CR 603.2, 603.10a)", () => {
  const crypt = (s: GameState, player: number): GameState =>
    drain(activate(s, 0, "Tormod's Crypt", 0, { targets: { t0: [{ player }] } }));

  it("CR 603.2, 603.10a: Ark of Hunger triggers once when one or more cards leave its controller's graveyard", () => {
    closed.length = 0;
    const seats = () => [
      G({ battlefield: ["Ark of Hunger", "Tormod's Crypt"], graveyard: ["Grizzly Bears", "Opt"] }),
      R({ graveyard: ["Lightning Bolt"] }),
      R(),
      R(),
    ];
    let s = board(seats());
    s = crypt(s, 0);
    // The Crypt was sacrificed to pay the cost: it is exiled with the rest.
    expect(s.table.players[0]?.zones.graveyard.map((c) => c.face.name)).toEqual([]);
    expect(triggered(s, "Ark of Hunger")).toBe(1);
    expect(life(s, 1)).toBe(39);
    expect(closed).toEqual([]);
    // Another player's graveyard: not "your graveyard".
    s = board(seats());
    s = crypt(s, 1);
    expect(triggered(s, "Ark of Hunger")).toBe(0);
    expect(closed).toEqual([]);
  });

  it("CR 603.2c, 603.10a: Along the Crooked Way triggers once for each creature card that left, as it was in the graveyard", () => {
    closed.length = 0;
    let s = board([
      G({
        battlefield: ["Along the Crooked Way", "Tormod's Crypt"],
        graveyard: ["Grizzly Bears", "Opt", "Carrion Feeder"],
      }),
      R(),
      R(),
      R(),
    ]);
    s = crypt(s, 0);
    expect(triggered(s, "Along the Crooked Way")).toBe(2);
    expect(closed).toEqual([]);
  });
});

describe("T-197 named leftovers: Kaya's Ghostform's exile half, Sokka alone (CR 603.6c, 603.10a, 508.3a)", () => {
  it("CR 603.6c, 603.10a: Kaya's Ghostform reminds when the enchanted creature is put into exile (Swords to Plowshares)", () => {
    closed.length = 0;
    let s = board([
      G({
        hand: ["Swords to Plowshares"],
        battlefield: ["Grizzly Bears", "Kaya's Ghostform", "Plains"],
        attach: [["Kaya's Ghostform", "Grizzly Bears"]],
      }),
      R({ battlefield: ["Grizzly Bears"] }),
      R(),
      R(),
    ]);
    const ghost = (x: string) => /enchanted permanent dies or is put into exile/.test(x);
    const swords = (x: GameState, seat: number) =>
      drain(
        cast(x, 0, "Swords to Plowshares", { targets: { t0: [{ card: perm(x, seat, "Grizzly Bears") }] } }),
      );
    // Another player's creature exiled: not the enchanted one.
    s = swords(s, 1);
    expect(closed.some(ghost)).toBe(false);
    s = board([
      G({
        hand: ["Swords to Plowshares"],
        battlefield: ["Grizzly Bears", "Kaya's Ghostform", "Plains"],
        attach: [["Kaya's Ghostform", "Grizzly Bears"]],
      }),
      R({ battlefield: ["Grizzly Bears"] }),
      R(),
      R(),
    ]);
    s = swords(s, 0);
    expect(closed.some(ghost)).toBe(true);
  });

  it("CR 508.3a, 603.2: Sokka, Lateral Strategist doesn't trigger when it attacks alone; with another creature it draws", () => {
    closed.length = 0;
    const seat = (bf0: string[]) => ({
      commander: "Sigarda, Host of Herons",
      basic: "Forest",
      autoPass: false,
      battlefield: bf0,
    });
    let s = board([seat(["Sokka, Lateral Strategist", "Grizzly Bears"]), R(), R(), R()]);
    s = attack(s, 0, [["Sokka, Lateral Strategist", 1]]);
    s = drain(s);
    expect(triggered(s, "Sokka, Lateral Strategist")).toBe(0);
    expect(closed).toEqual([]);
    s = board([seat(["Sokka, Lateral Strategist", "Grizzly Bears"]), R(), R(), R()]);
    s = attack(s, 0, [
      ["Sokka, Lateral Strategist", 1],
      ["Grizzly Bears", 2],
    ]);
    s = drain(s);
    expect(triggered(s, "Sokka, Lateral Strategist")).toBe(1);
    expect(closed).toEqual([]);
  });
});

describe("T-197 review round 1", () => {
  const reset = (s: GameState, seat: number, name: string, counters: Record<string, number>): GameState => {
    const target = perm(s, seat, name);
    const players = s.table.players.map((p, i) =>
      i !== seat
        ? p
        : {
            ...p,
            zones: {
              ...p.zones,
              battlefield: p.zones.battlefield.map((c) =>
                c.id === target ? { ...c, counters: { ...c.counters, ...counters } } : c,
              ),
            },
          },
    );
    return { ...s, table: { ...s.table, players } };
  };

  it("CR 704.5s, 715.4, 701.21a: a Saga the state-based action sacrifices triggers Korvold, Juri (seat 0) and Mayhem Devil (seat 2)", () => {
    closed.length = 0;
    let s = board([
      G({ battlefield: ["History of Benalia", "Korvold, Fae-Cursed King", "Juri, Master of the Revue"] }),
      R(),
      R({ battlefield: ["Mayhem Devil"] }),
      R(),
    ]);
    s = reset(s, 0, "History of Benalia", { lore: 2 });
    s = playTo(s, "main", 1);
    s = playTo(s, "main", 0);
    s = playTo(s, "beginCombat", 0);
    expect(bf(s, 0)).not.toContain("History of Benalia");
    expect(triggered(s, "Korvold, Fae-Cursed King")).toBe(1);
    expect(triggered(s, "Juri, Master of the Revue")).toBe(1);
    expect(triggered(s, "Mayhem Devil")).toBe(1);
    expect(closed).toEqual([]);
  });

  /** Seat 0 casts the given face of a card from its hand at its own Grizzly Bears, then everything resolves. */
  const castFace = (watchers: readonly string[], name: string, face: number): GameState => {
    const lands = [
      "Mountain",
      "Mountain",
      "Plains",
      "Plains",
      "Island",
      "Island",
      "Island",
      "Island",
      "Island",
    ];
    const s = board([
      G({ hand: [name], battlefield: [...lands, ...watchers, "Grizzly Bears"] }),
      R(),
      R(),
      R(),
    ]);
    return drain(
      submit(s, 0, {
        type: "castSpell",
        card: id(s, 0, "hand", name),
        from: "hand",
        face,
        targets: { t0: [{ card: perm(s, 0, "Grizzly Bears") }] },
      }),
    );
  };

  it("CR 716.3, 716.2, 603.2: an adventure's instant half (Stomp) at a creature reminds Forum Necroscribe; Gale triggers by itself", () => {
    closed.length = 0;
    castFace(["Forum Necroscribe"], "Bonecrusher Giant // Stomp", 1);
    expect(closed).toHaveLength(1);
    closed.length = 0;
    const s = castFace(["Gale, Waterdeep Prodigy"], "Bonecrusher Giant // Stomp", 1);
    expect(triggered(s, "Gale, Waterdeep Prodigy")).toBe(1);
    expect(closed).toEqual([]);
  });

  it("CR 721.3, 721.2, 603.2: an omen's instant half (Absorb Essence) at a creature reminds Forum Necroscribe", () => {
    closed.length = 0;
    castFace(["Forum Necroscribe"], "Purging Stormbrood // Absorb Essence", 1);
    expect(closed).toHaveLength(1);
  });

  it("CR 712.8b, 712.8c, 603.2: a modal double-faced card's sorcery back face (Echoing Equation) at a creature reminds Forum Necroscribe", () => {
    closed.length = 0;
    castFace(["Forum Necroscribe"], "Augmenter Pugilist // Echoing Equation", 1);
    expect(closed).toHaveLength(1);
  });

  it("CR 113.6m: Erebos's Titan on the battlefield doesn't trigger when a creature card leaves an opponent's graveyard", () => {
    closed.length = 0;
    let s = board([
      G({ battlefield: ["Scavenging Ooze", "Erebos's Titan", "Forest", "Forest"] }),
      R(),
      R({ graveyard: ["Grizzly Bears"] }),
      R(),
    ]);
    s = drain(
      activate(s, 0, "Scavenging Ooze", 0, {
        targets: { t0: [{ card: id(s, 2, "graveyard", "Grizzly Bears") }] },
      }),
    );
    expect(triggered(s, "Erebos's Titan")).toBe(0);
    expect(closed).toEqual([]);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 113.6m: Bloodghast on the battlefield doesn't trigger when its controller plays a land", () => {
    closed.length = 0;
    let s = board([G({ hand: ["Forest"], battlefield: ["Bloodghast"] }), R(), R(), R()]);
    s = drain(submit(s, 0, { type: "playLand", card: id(s, 0, "hand", "Forest") }));
    expect(triggered(s, "Bloodghast")).toBe(0);
    expect(closed).toEqual([]);
  });
  for (const [spell, basic] of [
    ["Swords to Plowshares", "Plains"],
    ["Lightning Bolt", "Mountain"],
  ] as const) {
    for (const seat of [0, 2]) {
      it(`CR 113.6m: Traveling Plague (seat ${seat}) triggers when ${spell} removes its enchanted creature`, () => {
        closed.length = 0;
        const plague = {
          battlefield: ["Grizzly Bears", "Traveling Plague"],
          attach: [["Traveling Plague", "Grizzly Bears"]],
        };
        const caster = { hand: [spell], battlefield: [basic] };
        let s = board([
          G(seat === 0 ? { ...caster, ...plague, battlefield: [basic, ...plague.battlefield] } : caster),
          R(),
          R(seat === 2 ? plague : {}),
          R(),
        ]);
        s = drain(cast(s, 0, spell, { targets: { t0: [{ card: perm(s, seat, "Grizzly Bears") }] } }));
        expect(triggered(s, "Traveling Plague")).toBe(1);
        expect(closed).toEqual([]);
        expect(reminders(s)).toEqual([]);
      });
    }
  }

  it("CR 113.6m, 603.10a: Necrotic Plague's enchanted creature dying still triggers it", () => {
    closed.length = 0;
    let s = board([
      R({ hand: ["Lightning Bolt"], battlefield: ["Mountain"] }),
      R(),
      R({
        battlefield: ["Grizzly Bears", "Necrotic Plague"],
        attach: [["Necrotic Plague", "Grizzly Bears"]],
      }),
      R({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = drain(cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 2, "Grizzly Bears") }] } }));
    expect(triggered(s, "Necrotic Plague")).toBe(1);
  });
});
