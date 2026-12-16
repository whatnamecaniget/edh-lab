/**
 * T-183b corpus: clauses automated in the resolution drive (the T-196b deck sweep ledger, the effects fuzz). Real
 * cards, the effects runtime, four seats; each scenario names its Comprehensive Rules number.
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
  counters,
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
  it("CR 508.3e: Horizon Explorer makes a Lander when its controller attacks a player, once per combat", () => {
    let s = board([
      G({ battlefield: ["Horizon Explorer", "Grizzly Bears", "Llanowar Elves"] }),
      R(),
      R(),
      R(),
    ]);
    s = attack(s, 0, [
      ["Grizzly Bears", 1],
      ["Llanowar Elves", 2],
    ]);
    s = settleTriggers(s);
    expect(s.log.filter((e) => e.text === "Horizon Explorer triggers.")).toHaveLength(1);
    expect(reminders(s)).toEqual([]);
  });

  it("CR 508.3e, 603.2: Horizon Explorer doesn't trigger, and no reminder opens, when another player attacks", () => {
    for (const seat of [1, 2]) {
      const seats = [G({ battlefield: ["Horizon Explorer"] }), R(), R(), R()];
      seats[seat] = R({ battlefield: ["Raging Goblin"] });
      let s = board(seats);
      s = toStep(s, "main", seat);
      s = attack(s, seat, [["Raging Goblin", 0]]);
      s = settleTriggers(s);
      expect(s.log.some((e) => e.text === "Horizon Explorer triggers.")).toBe(false);
      expect(reminders(s)).toEqual([]);
      s = resolveAll(s);
      expect(bf(s, 0)).not.toContain("Lander");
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
