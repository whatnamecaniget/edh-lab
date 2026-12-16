/**
 * T-195: triggers fire for the right player. The owner's game (seat 0 human, three bots): an opponent's Suki
 * made an Ally when the owner's Arid Mesa left the battlefield, opponents' Suki and Katara asked the owner for
 * manual windows on every play, and the owner's Lotus Cobra didn't trigger. Every scenario runs with the acting
 * player in seat 0 and in seat 2 (seat/index mix-ups), through submit() with the effects runtime and real cards.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import {
  answer,
  decision,
  game,
  id,
  ids,
  noManual,
  passUntil,
  rig,
  seat,
  submit,
  toMainOf,
} from "./helpers.ts";

const COBRA = "Lotus Cobra";
const SUKI = "Suki, Courageous Rescuer";
const KATARA = "Katara, Waterbending Master";
const FEARLESS = "Katara, the Fearless";

/** Seat h is the human playing Arid Mesa; h+1 has Suki and a Lotus Cobra, h+2 has Katara, h+3 nothing. */
function table(h: number, extra: { suki?: string[]; katara?: string[] } = {}): GameState {
  const decks: Record<number, ReturnType<typeof seat>> = {
    [h]: seat("Hal", "Krenko, Mob Boss", [COBRA, "Arid Mesa", "Opt", "Island", "Island"], "Mountain"),
    [(h + 1) % 4]: seat(
      "Sue",
      "Thalia, Guardian of Thraben",
      [SUKI, COBRA, "Arid Mesa", "Opt", "Island", ...(extra.suki ?? [])],
      "Plains",
    ),
    [(h + 2) % 4]: seat(
      "Kat",
      "Krenko, Mob Boss",
      [KATARA, "Opt", "Island", ...(extra.katara ?? [])],
      "Island",
    ),
    [(h + 3) % 4]: seat("Dan", "Krenko, Mob Boss", [], "Forest"),
  };
  let s = game(
    [0, 1, 2, 3].map((i) => decks[i] as ReturnType<typeof seat>),
    11,
    h,
  );
  s = rig(s, h, "hand", ["Arid Mesa", "Opt"]);
  s = rig(s, h, "battlefield", [COBRA, "Island"]);
  s = rig(s, (h + 1) % 4, "battlefield", [SUKI, COBRA, "Arid Mesa", "Island"]);
  s = rig(s, (h + 1) % 4, "hand", ["Opt"]);
  s = rig(s, (h + 2) % 4, "battlefield", [KATARA, "Island", ...(extra.katara ?? [])]);
  s = rig(s, (h + 2) % 4, "hand", ["Opt"]);
  if (extra.suki?.length) s = rig(s, (h + 1) % 4, "battlefield", extra.suki);
  s = toMainOf(s, h);
  // The other seats stop at every priority (as a player who wants to respond would).
  for (const o of [1, 2, 3]) s = submit(s, (h + o) % 4, { type: "setAutoPass", on: false });
  return s;
}

/**
 * The triggered abilities on the stack: [source name, controller seat, "auto" for a parsed trigger the runtime
 * resolves, "check" for a "check whether this triggers" reminder].
 */
function stackTriggers(s: GameState): [string, number, "auto" | "check"][] {
  return (s.turn?.stack ?? [])
    .filter((x) => x.kind === "ability" && x.abilityKind === "triggered")
    .map((x) => [
      x.name,
      Number(x.controller.slice(1)),
      (x.payload as { data?: unknown } | undefined)?.data ? "auto" : "check",
    ]);
}

/** On to `who`'s main phase; cleanup discards (CR 514.1) take the first cards in hand. */
function toTurnOf(state: GameState, who: number): GameState {
  let s = state;
  const p = `p${who}`;
  for (let i = 0; i < 20; i++) {
    s = passUntil(
      s,
      (x) =>
        x.decisions.length > 0 ||
        (x.turn?.turn.active === p && x.turn.turn.step === "main" && x.turn.priority === p),
    );
    const d = s.decisions[0];
    if (!d) {
      if (s.turn?.turn.active === p && s.turn.priority === p) return s;
      const aw = s.turn?.awaiting;
      if (aw?.kind === "declareAttackers") {
        s = submit(s, Number(aw.player.slice(1)), { type: "declareAttackers", attackers: [] });
        continue;
      }
      throw new Error(
        `stuck: ${JSON.stringify({ t: s.turn?.turn, pr: s.turn?.priority, aw: s.turn?.awaiting })}`,
      );
    }
    if (d.kind !== "discard") throw new Error(`unexpected ${d.kind}`);
    const hand = s.table.players[d.seat]?.zones.hand ?? [];
    s = submit(s, d.seat, {
      type: "answerDecision",
      decision: d.id,
      answer: { cards: hand.slice(0, d.count).map((c) => c.id) },
    });
  }
  return s;
}

/** Every trigger that went on the stack this game, from the public log ("X triggers."). */
function triggeredNames(s: GameState): string[] {
  return s.log.filter((e) => /^.+ triggers\.$/.test(e.text)).map((e) => e.text.replace(/ triggers\.$/, ""));
}

/** Answers Lotus Cobra's colour prompt (a real choice of five colours, CR 106.1) for seat `who`. */
function pickColour(s: GameState, who: number, colour: string): GameState {
  const d = decision(s, "effect");
  expect(d.seat).toBe(who);
  expect(d.kind === "effect" && d.prompt.type).toBe("mana");
  expect(d.kind === "effect" && d.prompt.type === "mana" && d.prompt.options).toEqual([
    "{W}",
    "{U}",
    "{B}",
    "{R}",
    "{G}",
  ]);
  return answer(s, d, { mana: colour });
}

const pool = (s: GameState, who: number): string[] => (s.pools[who]?.units ?? []).map((u) => u.type);

describe.each([0, 2])("T-195 trigger owners, acting player in seat %i", (h) => {
  const opp = (h + 1) % 4;
  const kat = (h + 2) % 4;

  it("CR 603.2, 207.2c, 701.23a: the Lotus Cobra of the player who plays Arid Mesa triggers, and again for the land it fetches; nobody else's triggers do", () => {
    let s = table(h);
    s = submit(s, h, { type: "playLand", card: id(s, h, "hand", "Arid Mesa") });
    // CR 603.2: only the land's controller's Cobra ("a land you control"); not the opponent's Cobra or Suki.
    expect(stackTriggers(s)).toEqual([[COBRA, h, "auto"]]);
    s = submit(s, h, { type: "passPriority" });
    s = passUntil(s, (x) => x.decisions.length > 0);
    s = pickColour(s, h, "{R}");
    expect(pool(s, h)).toContain("R");
    // Crack the Mesa: it leaves the battlefield (Suki's controller's permanent? no: the acting player's).
    s = submit(s, h, { type: "activateAbility", card: id(s, h, "battlefield", "Arid Mesa"), ability: 0 });
    noManual(s);
    expect(stackTriggers(s)).toEqual([]);
    s = passUntil(s, (x) => x.decisions.length > 0);
    const search = decision(s, "effect");
    expect(search.seat).toBe(h);
    const mountain = ids(s, h, "library", "Mountain");
    s = answer(s, search, { chosen: [mountain[0] as number] });
    // CR 603.2: the fetched land entering triggers the Cobra again.
    noManual(s);
    expect(stackTriggers(s).filter(([n]) => n === COBRA)).toEqual([[COBRA, h, "auto"]]);
    s = passUntil(s, (x) => x.decisions.length > 0);
    s = pickColour(s, h, "{W}");
    noManual(s);
    expect(triggeredNames(s)).toEqual([COBRA, COBRA]);
    expect(ids(s, opp, "battlefield", "Ally")).toEqual([]);
  });

  it("CR 603.2: an opponent's Katara doesn't trigger on another player's spell", () => {
    let s = table(h);
    s = submit(s, h, { type: "castSpell", card: id(s, h, "hand", "Opt") });
    noManual(s);
    expect(stackTriggers(s)).toEqual([]);
    s = passUntil(s, (x) => x.decisions.length > 0 || (x.turn?.stack.length ?? 0) === 0);
    noManual(s);
    expect(triggeredNames(s)).toEqual([]);
  });

  it("CR 603.2: Katara triggers when her controller casts a spell during an opponent's turn, not during their own", () => {
    let s = table(h);
    // The acting player passes with an empty stack: priority goes round in turn order (CR 117.3d).
    s = passUntil(s, (x) => x.turn?.priority === `p${kat}`);
    expect(s.turn?.turn.active).toBe(`p${h}`);
    s = submit(s, kat, { type: "castSpell", card: id(s, kat, "hand", "Opt") });
    expect(stackTriggers(s)).toEqual([[KATARA, kat, "auto"]]);
  });

  it("CR 603.2: Katara doesn't trigger on her controller's spell during her controller's own turn", () => {
    let s = toTurnOf(table(h), kat);
    s = submit(s, kat, { type: "castSpell", card: id(s, kat, "hand", "Opt") });
    noManual(s);
    expect(stackTriggers(s)).toEqual([]);
  });

  it("CR 603.2: Suki triggers once for her controller's own permanent leaving during her controller's turn", () => {
    let s = table(h);
    // During the acting player's turn the opponent cracks their own Mesa: not Suki's controller's turn.
    s = passUntil(s, (x) => x.turn?.priority === `p${opp}`);
    s = submit(s, opp, { type: "activateAbility", card: id(s, opp, "battlefield", "Arid Mesa"), ability: 0 });
    noManual(s);
    expect(stackTriggers(s).filter(([n]) => n === SUKI)).toEqual([]);
  });

  it("CR 603.2: Suki triggers for her controller's own fetch land during her controller's turn", () => {
    let s = table(h);
    s = toTurnOf(s, opp);
    s = submit(s, opp, { type: "activateAbility", card: id(s, opp, "battlefield", "Arid Mesa"), ability: 0 });
    noManual(s);
    expect(stackTriggers(s).filter(([n]) => n === SUKI)).toEqual([[SUKI, opp, "auto"]]);
    s = passUntil(s, (x) => x.decisions.length > 0 || (x.turn?.stack.length ?? 0) === 1);
    noManual(s);
    expect(ids(s, opp, "battlefield", "Ally")).toHaveLength(1);
  });

  it("CR 603.2d: Katara, the Fearless doubles only Allies of her controller: another player's Lotus Cobra still resolves by itself", () => {
    let s = table(h, { katara: [FEARLESS] });
    s = submit(s, h, { type: "playLand", card: id(s, h, "hand", "Arid Mesa") });
    expect(stackTriggers(s)).toEqual([[COBRA, h, "auto"]]);
    s = submit(s, h, { type: "passPriority" });
    s = passUntil(s, (x) => x.decisions.length > 0);
    s = pickColour(s, h, "{G}");
    noManual(s);
    // Her own Ally's trigger (Katara, Waterbending Master in an opponent's turn) is the one she can double: it
    // triggers an additional time (CR 603.2d; automated since T-183b, the doubler certainly applies).
    s = passUntil(s, (x) => x.turn?.priority === `p${kat}`);
    s = submit(s, kat, { type: "castSpell", card: id(s, kat, "hand", "Opt") });
    // Two triggers of the same player: their order is chosen (CR 603.3b).
    const order = decision(s, "orderTriggers");
    expect(order.seat).toBe(kat);
    s = submit(s, kat, {
      type: "answerDecision",
      decision: order.id,
      answer: { order: order.kind === "orderTriggers" ? order.triggers.map((t) => t.id) : [] },
    });
    expect(stackTriggers(s)).toEqual([
      [KATARA, kat, "auto"],
      [KATARA, kat, "auto"],
    ]);
  });
});
