/**
 * T-183b corpus: clauses automated in the resolution drive (the T-196b deck sweep ledger, the effects fuzz). Real
 * cards, the effects runtime, four seats; each scenario names its Comprehensive Rules number.
 */
import { describe, expect, it } from "vitest";
import type { GameState, Intent } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  activate,
  answer,
  answerEffect,
  attack,
  bf,
  board,
  cast,
  counters,
  gy,
  hand,
  id,
  life,
  manuals,
  perm,
  resolveAll,
  settleTriggers,
  stackNames,
  submit,
  tableCard,
  toStep,
  tryIntent,
} from "./helpers.ts";

const G = (extra: object = {}) => ({ commander: "Sigarda, Host of Herons", basic: "Forest", ...extra });
const R = (extra: object = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });

const reminders = (s: GameState): string[] =>
  [...manuals(s).map((d) => (d.kind === "manual" ? d.text : "")), ...stackNames(s)].filter((t) =>
    /Check whether this triggers/.test(t),
  );

/** Resolves everything, answering trigger order/targets with the first choices and "may" with no. */
function drain(state: GameState): GameState {
  let s = state;
  for (let i = 0; i < 40; i++) {
    s = resolveAll(s);
    const d = s.decisions[0];
    if (!d) break;
    if (d.kind === "orderTriggers" || d.kind === "triggerTargets") s = settleTriggers(s);
    else if (d.kind === "effect") s = answerEffect(s, d, { yes: false });
    else break;
  }
  return s;
}

describe("T-183b counters on the source and 'it' of an intervening if (CR 608.2c, 122.1)", () => {
  it("CR 603.4, 608.2c: Mana Vault deals 1 damage to its controller at the draw step only while tapped", () => {
    const A = {
      commander: "Sigarda, Host of Herons",
      basic: "Plains",
      battlefield: ["Mana Vault"],
      autoPass: false,
    };
    let s = board([A, R()]);
    s = toStep(s, "draw", 0);
    s = drain(toStep(drain(s), "main", 0));
    expect(life(s, 0)).toBe(40);
    s = board([A, R()]);
    s = activate(s, 0, "Mana Vault", 0);
    s = toStep(s, "draw", 0);
    s = drain(s);
    s = drain(toStep(s, "main", 0));
    // the upkeep trigger (pay {4}: declined) and the draw-step one
    expect(s.log.filter((e) => e.text === "Mana Vault triggers.")).toHaveLength(2);
    expect(life(s, 0)).toBe(39);
    expect(manuals(s)).toEqual([]);
  });

  it("CR 122.1, 608.2c: The One Ring: a burden counter, then a card per burden counter; the upkeep loses 1 life per counter", () => {
    let s = board([
      { commander: "Sigarda, Host of Herons", basic: "Plains", battlefield: ["The One Ring"] },
      R(),
    ]);
    const before = hand(s, 0).length;
    s = activate(s, 0, "The One Ring", 0);
    s = drain(s);
    expect(counters(s, perm(s, 0, "The One Ring")).burden).toBe(1);
    expect(hand(s, 0).length).toBe(before + 1);
    expect(manuals(s)).toEqual([]);
    s = toStep(s, "upkeep", 0);
    s = drain(s);
    s = toStep(s, "main", 0);
    expect(life(s, 0)).toBe(39);
    expect(manuals(s)).toEqual([]);
  });
});

describe("T-183b statics about permanents entering only matter to what enters (CR 614.12, 616.1)", () => {
  it("CR 614.12: Horizon Explorer's 'Lands you control enter untapped' still leaves Rampant Growth's tapped land to players", () => {
    let s = board([
      G({ hand: ["Rampant Growth"], battlefield: ["Horizon Explorer", "Forest", "Forest"] }),
      R(),
    ]);
    s = cast(s, 0, "Rampant Growth");
    s = resolveAll(s);
    const d = s.decisions[0];
    if (d?.kind === "effect") s = answerEffect(s, d, { chosen: (d.prompt.candidates ?? []).slice(0, 1) });
    const w = manuals(s)[0];
    expect(w?.kind === "manual" && w.text).toMatch(
      /Horizon Explorer: "Lands you control enter untapped\." may change this/,
    );
  });

  it("CR 603.2d: Traveling Chocobo's trigger doubling changes no event of a resolution: Horizon Explorer's Lander is automated", () => {
    let s = board([G({ battlefield: ["Horizon Explorer", "Traveling Chocobo", "Grizzly Bears"] }), R()]);
    s = attack(s, 0, [["Grizzly Bears", 1]]);
    s = drain(s);
    expect(bf(s, 0).filter((n) => n === "Lander")).toHaveLength(1);
    expect(manuals(s)).toEqual([]);
  });

  it("CR 614.12: Metallic Mimic changes nothing when no creature enters: Edgar Markov's counters are automated", () => {
    let s = board([
      {
        commander: "Edgar Markov",
        basic: "Swamp",
        commanderOnBattlefield: true,
        battlefield: ["Viscera Seer", "Metallic Mimic"],
      },
      R(),
    ]);
    s = attack(s, 0, [["Edgar Markov", 1]]);
    s = drain(s);
    expect(counters(s, perm(s, 0, "Viscera Seer"))["+1/+1"]).toBe(1);
    expect(manuals(s)).toEqual([]);
  });

  it("CR 614.12, 616.1: Metallic Mimic with no recorded type still names a creature token entering (Raise the Alarm)", () => {
    let s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        hand: ["Raise the Alarm"],
        battlefield: ["Plains", "Plains", "Metallic Mimic"],
      },
      R(),
    ]);
    s = cast(s, 0, "Raise the Alarm");
    s = resolveAll(s);
    const w = manuals(s)[0];
    expect(w?.kind === "manual" && w.text).toMatch(/Metallic Mimic/);
  });
});

describe("T-183b The Ozolith: counters of a creature that left, moved at combat (CR 122.5, 122.8, 603.10a)", () => {
  it("CR 122.8, 603.10a, 122.5: a creature with a +1/+1 counter dies, The Ozolith gets it and moves it at the next combat", () => {
    let s = board([
      {
        commander: "Edgar Markov",
        basic: "Mountain",
        commanderOnBattlefield: true,
        hand: ["Lightning Bolt"],
        battlefield: ["Viscera Seer", "The Ozolith", "Mountain"],
      },
      R(),
    ]);
    s = attack(s, 0, [["Edgar Markov", 1]]);
    s = drain(s);
    s = toStep(s, "main", 0);
    expect(counters(s, perm(s, 0, "Viscera Seer"))["+1/+1"]).toBe(1);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 0, "Viscera Seer") }] } });
    s = drain(s);
    expect(counters(s, perm(s, 0, "The Ozolith"))["+1/+1"]).toBe(1);
    expect(manuals(s)).toEqual([]);
    s = toStep(s, "beginCombat", 0);
    for (let i = 0; i < 6 && s.decisions[0]; i++) {
      const d = s.decisions[0];
      s = d?.kind === "effect" ? answerEffect(s, d, { yes: true }) : settleTriggers(s);
      s = resolveAll(s);
    }
    expect(counters(s, perm(s, 0, "Edgar Markov"))["+1/+1"]).toBe(2);
    expect(counters(s, perm(s, 0, "The Ozolith"))["+1/+1"] ?? 0).toBe(0);
    expect(manuals(s)).toEqual([]);
  });

  it("CR 603.4: The Ozolith doesn't trigger for a creature without counters", () => {
    let s = board([
      {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        hand: ["Lightning Bolt"],
        battlefield: ["Raging Goblin", "The Ozolith", "Mountain"],
      },
      R(),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 0, "Raging Goblin") }] } });
    s = drain(s);
    expect(s.log.some((e) => e.text === "The Ozolith triggers.")).toBe(false);
    expect(manuals(s)).toEqual([]);
  });
});

describe("T-183b bots announce X their targets and mana allow (CR 107.3, 601.2c)", () => {
  const firstCast = (s: GameState, seat: number, name: string): Intent | undefined =>
    engine.bots
      .botRank(s, seat, "basic", engine.bots.createRng(1))
      .intents.find((i) => i.type === "castSpell" && tableName(s, i.card) === name);
  const tableName = (s: GameState, cardId: number): string | undefined =>
    s.table.players.flatMap((p) => p.zones.hand).find((c) => c.id === cardId)?.face.name;

  it("CR 601.2c: Disorder in the Court's X is at most the creatures it can target, and the engine takes the cast", () => {
    const s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        hand: ["Disorder in the Court"],
        battlefield: ["Plains", "Plains", "Plains", "Plains", "Island", "Island", "Island"],
      },
      R({ battlefield: ["Raging Goblin"] }),
    ]);
    const intent = firstCast(s, 0, "Disorder in the Court");
    expect(intent?.type === "castSpell" && intent.x).toBe(1);
    expect(tryIntent(s, 0, intent).ok).toBe(true);
  });

  it("CR 107.3: Hangarback Walker's {X}{X} is paid twice: X is half the mana", () => {
    const s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        hand: ["Hangarback Walker"],
        battlefield: ["Plains", "Plains", "Plains", "Plains", "Plains"],
      },
      R(),
    ]);
    const intent = firstCast(s, 0, "Hangarback Walker");
    expect(intent?.type === "castSpell" && intent.x).toBe(2);
    expect(tryIntent(s, 0, intent).ok).toBe(true);
  });
});

describe("T-183b doublers that certainly apply (CR 603.2d)", () => {
  it("CR 603.2d: Traveling Chocobo: a land entering triggers Steppe Lynx an additional time, both automated", () => {
    let s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        hand: ["Forest"],
        battlefield: ["Traveling Chocobo", "Steppe Lynx"],
      },
      R(),
    ]);
    s = submit(s, 0, { type: "playLand", card: id(s, 0, "hand", "Forest") });
    s = drain(s);
    expect(s.log.filter((e) => e.text === "Steppe Lynx triggers.")).toHaveLength(2);
    expect(manuals(s)).toEqual([]);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 603.2d: Traveling Chocobo doesn't double another player's landfall", () => {
    let s = board([
      { commander: "Sigarda, Host of Herons", basic: "Plains", battlefield: ["Traveling Chocobo"] },
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        hand: ["Forest"],
        battlefield: ["Steppe Lynx"],
      },
    ]);
    s = toStep(s, "main", 1);
    s = submit(s, 1, { type: "playLand", card: id(s, 1, "hand", "Forest") });
    s = drain(s);
    expect(s.log.filter((e) => e.text === "Steppe Lynx triggers.")).toHaveLength(1);
    expect(manuals(s)).toEqual([]);
  });
});

describe("T-183b legendary short names and eminence (CR 201.5, 903.3)", () => {
  const E = (extra: object = {}) => ({ commander: "Edgar Markov", basic: "Swamp", ...extra });

  it("CR 903.3, 601.2i: Edgar Markov's eminence makes a Vampire from the command zone for a Vampire spell only", () => {
    let s = board([E({ hand: ["Viscera Seer", "Lightning Bolt"], battlefield: ["Swamp", "Mountain"] }), R()]);
    s = cast(s, 0, "Viscera Seer");
    s = settleTriggers(s);
    expect(s.log.filter((e) => e.text === "Edgar Markov triggers.")).toHaveLength(1);
    s = resolveAll(s);
    expect(bf(s, 0).filter((n) => n === "Vampire")).toHaveLength(1);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = settleTriggers(s);
    expect(s.log.filter((e) => e.text === "Edgar Markov triggers.")).toHaveLength(1);
    expect(reminders(s)).toEqual([]);
    expect(manuals(s)).toEqual([]);
  });

  it("CR 201.5, 508.3a: 'Whenever Edgar attacks' is Edgar Markov itself: +1/+1 counters on each Vampire", () => {
    let s = board([E({ commanderOnBattlefield: true, battlefield: ["Viscera Seer"] }), R()]);
    s = attack(s, 0, [["Edgar Markov", 1]]);
    s = settleTriggers(s);
    s = resolveAll(s);
    expect(counters(s, perm(s, 0, "Viscera Seer"))["+1/+1"]).toBe(1);
    expect(counters(s, perm(s, 0, "Edgar Markov"))["+1/+1"]).toBe(1);
    expect(reminders(s)).toEqual([]);
  });
});

describe("T-183b attack triggers (CR 508.3, 506.5)", () => {
  it("CR 508.3e, 603.2c: Horizon Explorer makes a Lander for each player its controller attacks (seats 0 and 2)", () => {
    for (const seat of [0, 2]) {
      const seats = [R(), R(), R(), R()];
      seats[seat] = G({ battlefield: ["Horizon Explorer", "Grizzly Bears", "Llanowar Elves"] });
      const [p1, p2] = seat === 0 ? [1, 3] : [3, 1];
      let s = board(seats);
      s = toStep(s, "main", seat);
      // two players attacked: two triggers (the card's ruling: once for each player you attack)
      let two = attack(s, seat, [
        ["Grizzly Bears", p1],
        ["Llanowar Elves", p2],
      ]);
      two = settleTriggers(two);
      expect(two.log.filter((e) => e.text === "Horizon Explorer triggers.")).toHaveLength(2);
      expect(reminders(two)).toEqual([]);
      // CR 614.12: "Lands you control enter untapped" can't change a Lander token entering: no manual window
      two = resolveAll(two);
      expect(bf(two, seat).filter((n) => n === "Lander")).toHaveLength(2);
      expect(manuals(two)).toEqual([]);
      // one player attacked by both creatures: one trigger
      let one = attack(s, seat, [
        ["Grizzly Bears", p1],
        ["Llanowar Elves", p1],
      ]);
      one = resolveAll(settleTriggers(one));
      expect(one.log.filter((e) => e.text === "Horizon Explorer triggers.")).toHaveLength(1);
      expect(bf(one, seat).filter((n) => n === "Lander")).toHaveLength(1);
    }
  });

  it("CR 508.3e: Horizon Explorer doesn't trigger when its controller attacks only a planeswalker", () => {
    let s = board([
      G({ battlefield: ["Horizon Explorer", "Grizzly Bears"] }),
      R({ battlefield: ["Jace Beleren"] }),
    ]);
    const jace = perm(s, 1, "Jace Beleren");
    s = attack(s, 0, [["Grizzly Bears", { planeswalker: jace }]]);
    s = resolveAll(settleTriggers(s));
    expect(s.log.some((e) => e.text === "Horizon Explorer triggers.")).toBe(false);
    expect(reminders(s)).toEqual([]);
    expect(bf(s, 0)).not.toContain("Lander");
  });

  it("CR 508.3e, 603.2: Horizon Explorer doesn't trigger, and no reminder opens, when another player attacks", () => {
    for (const [owner, seat] of [
      [0, 1],
      [0, 2],
      [2, 1],
      [2, 3],
    ] as const) {
      const seats = [R(), R(), R(), R()];
      seats[owner] = G({ battlefield: ["Horizon Explorer"] });
      seats[seat] = R({ battlefield: ["Raging Goblin"] });
      let s = board(seats);
      s = toStep(s, "main", seat);
      s = attack(s, seat, [["Raging Goblin", owner]]);
      s = settleTriggers(s);
      expect(s.log.some((e) => e.text === "Horizon Explorer triggers.")).toBe(false);
      expect(reminders(s)).toEqual([]);
      s = resolveAll(s);
      expect(bf(s, owner)).not.toContain("Lander");
    }
  });

  it("CR 508.1, 603.2c: Frontline Medic's battalion needs it and at least two other attackers", () => {
    const run = (others: string[]): GameState => {
      let s = board([
        {
          commander: "Sigarda, Host of Herons",
          basic: "Plains",
          battlefield: ["Frontline Medic", ...others],
        },
        R(),
      ]);
      s = attack(s, 0, [["Frontline Medic", 1], ...others.map((n) => [n, 1] as [string, number])]);
      return settleTriggers(s);
    };
    expect(run(["Grizzly Bears"]).log.some((e) => e.text === "Frontline Medic triggers.")).toBe(false);
    const s = run(["Grizzly Bears", "Llanowar Elves"]);
    expect(s.log.filter((e) => e.text === "Frontline Medic triggers.")).toHaveLength(1);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 506.5: Battlegrace Angel's exalted-like trigger needs a creature attacking alone", () => {
    let s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        battlefield: ["Battlegrace Angel", "Grizzly Bears"],
      },
      R(),
    ]);
    const alone = settleTriggers(attack(s, 0, [["Grizzly Bears", 1]]));
    expect(alone.log.filter((e) => e.text === "Battlegrace Angel triggers.").length).toBeGreaterThan(0);
    s = settleTriggers(
      attack(s, 0, [
        ["Grizzly Bears", 1],
        ["Battlegrace Angel", 1],
      ]),
    );
    expect(s.log.some((e) => e.text === "Battlegrace Angel triggers.")).toBe(false);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 508.3a: Revenge of Ravens triggers for each creature attacking its controller, not another player", () => {
    let s = board([
      G(),
      R({ battlefield: ["Grizzly Bears", "Llanowar Elves"] }),
      { commander: "Meren of Clan Nel Toth", basic: "Swamp", battlefield: ["Revenge of Ravens"] },
    ]);
    s = toStep(s, "main", 1);
    s = attack(s, 1, [
      ["Grizzly Bears", 2],
      ["Llanowar Elves", 0],
    ]);
    s = settleTriggers(s);
    s = resolveAll(s);
    expect(s.log.filter((e) => e.text === "Revenge of Ravens triggers.")).toHaveLength(1);
    // seat 1 loses life only to Revenge of Ravens (once: only the Bears attack its controller)
    expect(life(s, 1)).toBe(39);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 508.3d: Aurelia, the Law Above draws when any player attacks with three or more creatures", () => {
    let s = board([
      { commander: "Sigarda, Host of Herons", basic: "Plains", battlefield: ["Aurelia, the Law Above"] },
      R({ battlefield: ["Grizzly Bears", "Llanowar Elves", "Raging Goblin"] }),
    ]);
    const before = hand(s, 0).length;
    s = toStep(s, "main", 1);
    s = attack(s, 1, [
      ["Grizzly Bears", 0],
      ["Llanowar Elves", 0],
      ["Raging Goblin", 0],
    ]);
    s = settleTriggers(s);
    s = resolveAll(s);
    expect(s.log.filter((e) => e.text === "Aurelia, the Law Above triggers.")).toHaveLength(1);
    expect(hand(s, 0).length).toBe(before + 1);
  });
});

describe("T-183b review round 1: attack triggers per player, 'that much', the source's last known counters", () => {
  /** Test-only: sets a permanent's counters of one kind. */
  const setCounters = (s: GameState, cardId: number, kind: string, n: number): GameState => ({
    ...s,
    table: {
      ...s.table,
      players: s.table.players.map((p) => ({
        ...p,
        zones: {
          ...p.zones,
          battlefield: p.zones.battlefield.map((c) =>
            c.id === cardId ? { ...c, counters: { ...c.counters, [kind]: n } } : c,
          ),
        },
      })),
    } as GameState["table"],
  });

  it("CR 508.3e, 603.2c: Seifer, Balamb Rival goads a creature of each player attacked; 'that player' is that player", () => {
    let s = board([
      G({ battlefield: ["Seifer, Balamb Rival", "Grizzly Bears", "Llanowar Elves"] }),
      R({ battlefield: ["Raging Goblin"] }),
      R({ battlefield: ["Raging Goblin"] }),
      R({ battlefield: ["Raging Goblin"] }),
    ]);
    s = attack(s, 0, [
      ["Grizzly Bears", 1],
      ["Llanowar Elves", 3],
    ]);
    const seen: number[][] = [];
    for (let i = 0; i < 10; i++) {
      const d = s.decisions[0];
      if (!d) break;
      if (d.kind === "orderTriggers") s = answer(s, d, { order: d.triggers.map((t) => t.id) });
      else if (d.kind === "triggerTargets") {
        const spec = d.specs[0];
        const owners = (spec?.candidates ?? []).map((c) =>
          "card" in c ? (tableCard(s, c.card)?.controller ?? -1) : -1,
        );
        seen.push([...new Set(owners)]);
        s = answer(s, d, { targets: { [spec?.id ?? "t0"]: spec?.candidates.slice(0, 1) ?? [] } });
      } else break;
    }
    expect(s.log.filter((e) => e.text === "Seifer, Balamb Rival triggers.")).toHaveLength(2);
    expect(seen.map((o) => o.join(",")).sort()).toEqual(["1", "3"]);
  });

  it("CR 508.3d, 608.2c: Amazing Alliance gains 1 life for one legendary attacker (seats 0 and 2)", () => {
    for (const seat of [0, 2]) {
      const seats = [R(), R(), R(), R()];
      seats[seat] = G({ commanderOnBattlefield: true, battlefield: ["Amazing Alliance", "Grizzly Bears"] });
      let s = board(seats);
      s = toStep(s, "main", seat);
      s = attack(s, seat, [
        ["Sigarda, Host of Herons", (seat + 1) % 4],
        ["Grizzly Bears", (seat + 1) % 4],
      ]);
      s = resolveAll(settleTriggers(s));
      expect(s.log.filter((e) => e.text === "Amazing Alliance triggers.")).toHaveLength(1);
      expect(life(s, seat)).toBe(41);
      expect(manuals(s)).toEqual([]);
    }
  });

  it("CR 608.2h: Culling Dais sacrificed with 3 charge counters draws 3", () => {
    let s = board([G({ battlefield: ["Culling Dais", "Forest"] }), R()]);
    s = setCounters(s, perm(s, 0, "Culling Dais"), "charge", 3);
    const before = hand(s, 0).length;
    s = activate(s, 0, "Culling Dais", 1);
    s = drain(s);
    expect(gy(s, 0)).toContain("Culling Dais");
    expect(hand(s, 0).length).toBe(before + 3);
    expect(manuals(s)).toEqual([]);
  });

  it("CR 608.2h: Culling Dais whose last known counters weren't kept resolves by hand, never as 0", () => {
    let s = board([G({ battlefield: ["Culling Dais", "Forest"], autoPass: false }), R()]);
    s = setCounters(s, perm(s, 0, "Culling Dais"), "charge", 3);
    const before = hand(s, 0).length;
    s = activate(s, 0, "Culling Dais", 1);
    expect(stackNames(s)).toHaveLength(1);
    // a state saved before GameState.lastKnown existed
    s = { ...s, lastKnown: undefined };
    s = resolveAll(s);
    expect(manuals(s)).toHaveLength(1);
    expect(hand(s, 0).length).toBe(before);
  });

  it("CR 608.2h, 603.10a: Private Research with 2 page counters draws 2 when the enchanted creature dies", () => {
    let s = board([
      {
        commander: "Krenko, Mob Boss",
        basic: "Mountain",
        hand: ["Lightning Bolt"],
        battlefield: ["Grizzly Bears", "Private Research", "Mountain"],
        attach: [["Private Research", "Grizzly Bears"]],
      },
      R(),
    ]);
    s = setCounters(s, perm(s, 0, "Private Research"), "page", 2);
    // Lightning Bolt leaves the hand
    const before = hand(s, 0).length - 1;
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ card: perm(s, 0, "Grizzly Bears") }] } });
    s = drain(s);
    expect(gy(s, 0)).toEqual(expect.arrayContaining(["Grizzly Bears", "Private Research"]));
    expect(s.log.filter((e) => e.text === "Private Research triggers.")).toHaveLength(1);
    expect(hand(s, 0).length).toBe(before + 2);
    expect(manuals(s)).toEqual([]);
  });

  it("CR 608.2h: Icatian Moneychanger sacrificed with 3 credit counters gains 3 life", () => {
    let s = board([
      {
        commander: "Sigarda, Host of Herons",
        basic: "Plains",
        battlefield: ["Icatian Moneychanger"],
        autoPass: false,
      },
      R(),
    ]);
    s = toStep(s, "upkeep", 0);
    s = drain(s);
    expect(s.turn?.turn.step).toBe("upkeep");
    s = setCounters(s, perm(s, 0, "Icatian Moneychanger"), "credit", 3);
    s = activate(s, 0, "Icatian Moneychanger", 0);
    s = drain(s);
    expect(gy(s, 0)).toContain("Icatian Moneychanger");
    expect(life(s, 0)).toBe(43);
    expect(manuals(s)).toEqual([]);
  });

  it("CR 614.12: Horizon Explorer's 'Lands you control enter untapped' opens no window for an opponent's Rampant Growth", () => {
    for (const [owner, caster] of [
      [0, 2],
      [2, 0],
    ] as const) {
      const seats = [R(), R(), R(), R()];
      seats[owner] = G({ battlefield: ["Horizon Explorer"] });
      seats[caster] = G({ hand: ["Rampant Growth"], battlefield: ["Forest", "Forest"] });
      let s = board(seats);
      s = toStep(s, "main", caster);
      s = cast(s, caster, "Rampant Growth");
      s = resolveAll(s);
      const d = s.decisions[0];
      if (d?.kind === "effect") s = answerEffect(s, d, { chosen: (d.prompt.candidates ?? []).slice(0, 1) });
      expect(manuals(s).map((m) => (m.kind === "manual" ? m.text : ""))).toEqual([]);
      expect(bf(s, caster).filter((n) => n === "Forest")).toHaveLength(3);
    }
  });
});
