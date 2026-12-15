/**
 * Scripted scenarios with real cards (fixtures/decks.json, copied from the data branch). Each rules test names
 * its Comprehensive Rules number.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../src/engine/index.ts";
import * as engine from "../../src/engine/index.ts";
import {
  act,
  create,
  customSeat,
  expectJson,
  id,
  ids,
  keepAll,
  must,
  passUntil,
  rig,
  seat,
} from "./helpers.ts";

const four = () => create([seat(0, "Ana"), seat(1, "Ben"), seat(2, "Cy"), seat(3, "Di")]);
const err = (s: GameState, actor: number, intent: unknown) => {
  const r = engine.submit(s, intent, actor);
  if (r.ok) throw new Error("expected a refusal");
  return r.error;
};
const mainPhase = (s: GameState) => s.turn?.turn.step === "main";
const stackEmpty = (s: GameState) => (s.turn?.stack.length ?? 0) === 0 && s.turn?.awaiting === null;

describe("setup", () => {
  it("CR 903.5, 400.2: real decks validate; each seat sees only its own hand", () => {
    const s = four();
    expect(s.phase).toBe("setup");
    const v = engine.viewForSeat(s, 1);
    expect(v.table.players[1]?.hand.cards?.length).toBe(7);
    expect(v.table.players[0]?.hand.cards).toBeNull();
    expect(v.table.players[0]?.hand.count).toBe(7);
    expect(v.table.players[0]?.library.seen).toEqual([]);
    expectJson(s);
  });

  it("CR 103.5, 103.5c: London mulligan, the first one free in multiplayer", () => {
    let s = four();
    s = act(s, 0, { type: "mulligan" });
    for (const p of [1, 2, 3]) s = act(s, p, { type: "keepHand" });
    // Round two: seat 0 redrew seven and keeps them all (the first mulligan is free).
    expect(s.table.players[0]?.zones.hand.length).toBe(7);
    expect(engine.legalIntents(s, 0).setup?.bottom).toBe(0);
    s = act(s, 0, { type: "mulligan" });
    expect(engine.legalIntents(s, 0).setup?.bottom).toBe(1);
    const e = err(s, 0, { type: "keepHand" });
    expect(e.code).toBe("not-now");
    const bottom = s.table.players[0]?.zones.hand[0]?.id as number;
    s = act(s, 0, { type: "keepHand", bottom: [bottom] });
    expect(s.phase).toBe("playing");
    expect(s.table.players[0]?.zones.hand.length).toBe(6 + 1);
    expect(s.table.players[0]?.mulligans).toBe(2);
  });

  it("CR 103.8c: in multiplayer the starting player draws on turn 1", () => {
    const s = keepAll(four());
    expect(s.turn?.turn.number).toBe(1);
    expect(s.table.players[0]?.zones.hand.length).toBe(8);
    expect(s.log.some((e) => e.kind === "draw" && e.seat === 0)).toBe(true);
  });
});

describe("lands and mana", () => {
  it("CR 305.1, 305.2: one land per turn, in your main phase", () => {
    let s = keepAll(four());
    s = rig(s, 0, "hand", ["Forest", "Forest"]);
    s = passUntil(s, mainPhase);
    const [a, b] = ids(s, 0, "hand", "Forest");
    s = act(s, 0, { type: "playLand", card: a });
    expect(ids(s, 0, "battlefield", "Forest").length).toBe(1);
    const e = err(s, 0, { type: "playLand", card: b });
    expect(e).toMatchObject({ code: "land-drop", cr: "305.2" });
  });

  it("CR 601.2g, 605.3b: Sol Ring is cast with auto-pay and taps for {C}{C}", () => {
    let s = keepAll(four());
    s = rig(s, 0, "battlefield", ["Plains"]);
    s = rig(s, 0, "hand", ["Sol Ring"]);
    s = passUntil(s, mainPhase);
    const ring = id(s, 0, "hand", "Sol Ring");
    s = act(s, 0, { type: "setAutoPass", on: false });
    s = act(s, 0, { type: "castSpell", card: ring });
    // CR 117.3c: the caster keeps priority; the spell waits on the stack.
    expect(s.table.stack.map((c) => c.face.name)).toEqual(["Sol Ring"]);
    expect(s.turn?.priority).toBe("p0");
    expect(s.table.players[0]?.zones.battlefield.find((c) => c.face.name === "Plains")?.tapped).toBe(true);
    s = act(s, 0, { type: "passPriority" });
    // Nobody else can respond, so everyone else passes automatically and it resolves.
    expect(stackEmpty(s)).toBe(true);
    const onField = id(s, 0, "battlefield", "Sol Ring");
    s = act(s, 0, { type: "activateAbility", card: onField, ability: 0 });
    expect(engine.viewForSeat(s, 2).pools[0]).toBe("{C}{C}");
    expect(s.turn?.stack.length).toBe(0);
  });

  it("CR 302.6, 602.5a: a creature cast this turn can't use {T} abilities", () => {
    let s = keepAll(four());
    s = rig(s, 0, "battlefield", ["Forest", "Plains"]);
    s = rig(s, 0, "hand", ["Llanowar Elves"]);
    s = passUntil(s, mainPhase);
    s = act(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Llanowar Elves") });
    // Auto-pay taps the Forest for {G}, not the Plains.
    const field = s.table.players[0]?.zones.battlefield ?? [];
    expect(field.find((c) => c.face.name === "Forest")?.tapped).toBe(true);
    expect(field.find((c) => c.face.name === "Plains")?.tapped).toBe(false);
    s = passUntil(s, stackEmpty);
    const e = err(s, 0, {
      type: "activateAbility",
      card: id(s, 0, "battlefield", "Llanowar Elves"),
      ability: 0,
    });
    expect(e).toMatchObject({ code: "cost", cr: "602.5a" });
  });
});

describe("commanders", () => {
  it("CR 903.8, 903.9a: commander tax {2} on the recast after it went back to the command zone", () => {
    let s = keepAll(four());
    s = rig(s, 0, "battlefield", ["Forest", "Forest", "Plains", "Plains", "Plains"]);
    s = passUntil(s, mainPhase);
    const sigarda = id(s, 0, "command", "Sigarda, Host of Herons");
    const hint = engine.legalIntents(s, 0).casts.find((c) => c.card === sigarda);
    expect(hint).toMatchObject({ castable: true, cost: "{2}{G}{W}{W}" });
    s = act(s, 0, { type: "castSpell", card: sigarda, from: "command" });
    expect(s.table.players[0]?.commanderCasts[0]).toBe(1);
    s = passUntil(s, stackEmpty);
    expect(ids(s, 0, "battlefield", "Sigarda, Host of Herons").length).toBe(1);
    // She dies: the owner may move her to the command zone (CR 903.9a).
    s = rig(s, 0, "graveyard", ["Sigarda, Host of Herons"]);
    s = act(s, 0, { type: "setAutoPass", on: true });
    const d = s.decisions.find((x) => x.kind === "commanderZone");
    expect(d).toMatchObject({ seat: 0, cr: "903.9a" });
    s = act(s, 0, { type: "answerDecision", decision: d?.id, answer: { move: true } });
    expect(ids(s, 0, "command", "Sigarda, Host of Herons").length).toBe(1);
    const again = engine.legalIntents(s, 0).casts.find((c) => c.from === "command");
    expect(again?.cost).toBe("{4}{G}{W}{W}");
    expect(again?.castable).toBe(false);
  });

  it("CR 903.10a, 704.6c: 21 combat damage from one commander eliminates a player", () => {
    let s = keepAll(
      create(
        [
          customSeat("Ghalta, Primal Hunger", [], "Forest", "Ana"),
          customSeat("Akroma, Angel of Wrath", [], "Plains", "Ben"),
          customSeat("Isamaru, Hound of Konda", [], "Plains", "Cy"),
        ],
        { skipDeckValidation: true },
      ),
    );
    s = rig(s, 0, "battlefield", ["Ghalta, Primal Hunger"]);
    const players = s.table.players.map((p) =>
      p.seat === 1 ? { ...p, commanderDamage: [[10], [0], [0]] } : p,
    );
    s = { ...s, table: { ...s.table, players } };
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareAttackers");
    const ghalta = id(s, 0, "battlefield", "Ghalta, Primal Hunger");
    s = act(s, 0, { type: "declareAttackers", attackers: [{ card: ghalta, target: { player: 1 } }] });
    s = passUntil(s, (x) => x.left[1] !== null || x.turn?.turn.step === "end", 50);
    expect(s.left[1]).toMatchObject({ reason: "commander-damage", cr: "704.6c" });
    expect(s.table.players[1]?.commanderDamage[0]?.[0]).toBe(22);
    expect(s.log.some((e) => e.kind === "left" && e.seat === 1)).toBe(true);
  });
});

describe("targets and the stack", () => {
  it("CR 115.1, 702.11b: Lightning Bolt can't target hexproof Sigarda, but can target her controller", () => {
    let s = keepAll(four());
    s = rig(s, 0, "battlefield", ["Sigarda, Host of Herons"]);
    s = rig(s, 1, "battlefield", ["Mountain"]);
    s = rig(s, 1, "hand", ["Lightning Bolt"]);
    // Ben's auto-pass wouldn't stop in Ana's main phase with an empty stack: he holds priority to act there.
    s = act(s, 1, { type: "holdPriority" });
    s = passUntil(s, (x) => x.turn?.priority === "p1");
    expect(s.turn?.turn.step).toBe("main");
    const bolt = id(s, 1, "hand", "Lightning Bolt");
    const hint = engine.legalIntents(s, 1).casts.find((c) => c.card === bolt);
    const sigarda = id(s, 0, "battlefield", "Sigarda, Host of Herons");
    expect(hint?.castable).toBe(true);
    const spec = hint?.targets[0];
    expect(spec?.candidates).toContainEqual({ player: 0 });
    expect(spec?.candidates).not.toContainEqual({ card: sigarda });
    const e = err(s, 1, {
      type: "castSpell",
      card: bolt,
      targets: { [spec?.id ?? "t0"]: [{ card: sigarda }] },
    });
    expect(e).toMatchObject({ code: "target", cr: "702.11b" });
    s = act(s, 1, { type: "castSpell", card: bolt, targets: { [spec?.id ?? "t0"]: [{ player: 0 }] } });
    expect(s.log.some((e) => e.kind === "cast" && e.text === "Ben casts Lightning Bolt targeting Ana.")).toBe(
      true,
    );
    // Its effect isn't automated yet: a manual window shows the text and the chosen target.
    expect(s.decisions[0]).toMatchObject({
      kind: "manual",
      seat: 1,
      targets: { [spec?.id ?? "t0"]: [{ player: 0 }] },
    });
  });

  it("CR 117.3c, 405.2, 701.6a: Counterspell resolves first and counters the creature spell (by hand)", () => {
    let s = keepAll(four());
    s = rig(s, 0, "battlefield", ["Forest"]);
    s = rig(s, 0, "hand", ["Llanowar Elves"]);
    s = rig(s, 1, "battlefield", ["Island", "Island"]);
    s = rig(s, 1, "hand", ["Counterspell"]);
    s = passUntil(s, mainPhase);
    s = act(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Llanowar Elves") });
    const elvesStack = s.turn?.stack[0]?.id as string;
    s = passUntil(s, (x) => x.turn?.priority === "p1");
    const cs = id(s, 1, "hand", "Counterspell");
    const hint = engine.legalIntents(s, 1).casts.find((c) => c.card === cs);
    expect(hint?.targets[0]?.candidates).toContainEqual({ stack: elvesStack });
    s = act(s, 1, { type: "setAutoPass", on: false });
    s = act(s, 1, {
      type: "castSpell",
      card: cs,
      targets: { [hint?.targets[0]?.id ?? "t0"]: [{ stack: elvesStack }] },
    });
    expect(s.turn?.stack.map((o) => o.name)).toEqual(["Llanowar Elves", "Counterspell"]);
    s = act(s, 1, { type: "passPriority" });
    // Last in, first out: Counterspell resolves while the Elves wait underneath.
    expect(s.turn?.stack.map((o) => o.name)).toEqual(["Llanowar Elves"]);
    const window = s.decisions[0];
    expect(window).toMatchObject({ kind: "manual", seat: 1, reason: "resolve" });
    // Only the window's owner may act by hand, and only now.
    expect(err(s, 0, { type: "passPriority" }).code).toBe("not-now");
    const elvesCard = s.table.stack.find((c) => c.face.name === "Llanowar Elves")?.id as number;
    s = act(s, 1, {
      type: "manual",
      action: { type: "move", cards: [elvesCard], to: { zone: "graveyard" } },
    });
    s = act(s, 1, { type: "answerDecision", decision: window?.id, answer: { done: true } });
    expect(s.turn?.stack.length).toBe(0);
    expect(ids(s, 0, "graveyard", "Llanowar Elves").length).toBe(1);
    expect(ids(s, 1, "graveyard", "Counterspell").length).toBe(1);
    expect(s.log.some((e) => e.cr === "701.6a")).toBe(true);
  });

  it("CR 608.2, 608.2n: Wrath of God opens a manual window; afterwards it goes to the graveyard", () => {
    let s = keepAll(four());
    s = rig(s, 0, "battlefield", ["Plains", "Plains", "Plains", "Forest", "Llanowar Elves"]);
    s = rig(s, 0, "hand", ["Wrath of God"]);
    s = rig(s, 2, "battlefield", ["Typhoid Rats"]);
    s = passUntil(s, mainPhase);
    s = act(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Wrath of God") });
    s = passUntil(s, (x) => x.decisions.length > 0);
    const w = s.decisions[0];
    expect(w).toMatchObject({
      kind: "manual",
      seat: 0,
      text: expect.stringContaining("Destroy all creatures"),
    });
    const creatures = [id(s, 0, "battlefield", "Llanowar Elves"), id(s, 2, "battlefield", "Typhoid Rats")];
    s = act(s, 0, { type: "manual", action: { type: "move", cards: creatures, to: { zone: "graveyard" } } });
    s = act(s, 0, { type: "answerDecision", decision: w?.id, answer: { done: true } });
    expect(ids(s, 0, "graveyard", "Wrath of God").length).toBe(1);
    expect(ids(s, 2, "graveyard", "Typhoid Rats").length).toBe(1);
    expect(s.turn?.priority).toBe("p0");
  });
});

describe("combat across a 4-player table", () => {
  it("CR 510.4, 702.2b, 702.19b, 510.1c: first strike, deathtouch and trample", () => {
    let s = keepAll(
      create(
        [
          customSeat(
            "Ghalta, Primal Hunger",
            ["Colossal Dreadmaw", "Grizzly Bears", "Savannah Lions"],
            "Forest",
            "Ana",
          ),
          customSeat("Akroma, Angel of Wrath", ["Grizzly Bears"], "Plains", "Ben"),
          customSeat("Meren of Clan Nel Toth", ["Typhoid Rats"], "Swamp", "Cy"),
          customSeat("Isamaru, Hound of Konda", ["White Knight"], "Plains", "Di"),
        ],
        { skipDeckValidation: true },
      ),
    );
    s = rig(s, 0, "battlefield", ["Colossal Dreadmaw", "Grizzly Bears", "Savannah Lions"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = rig(s, 2, "battlefield", ["Typhoid Rats"]);
    s = rig(s, 3, "battlefield", ["White Knight"]);
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareAttackers");
    const maw = id(s, 0, "battlefield", "Colossal Dreadmaw");
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    const lions = id(s, 0, "battlefield", "Savannah Lions");
    s = act(s, 0, {
      type: "declareAttackers",
      attackers: [
        { card: maw, target: { player: 1 } },
        { card: bears, target: { player: 2 } },
        { card: lions, target: { player: 3 } },
      ],
    });
    expect(s.table.players[0]?.zones.battlefield.filter((c) => c.tapped).length).toBe(3);
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareBlockers");
    s = act(s, 1, {
      type: "declareBlockers",
      blockers: [{ card: id(s, 1, "battlefield", "Grizzly Bears"), attackers: [maw] }],
    });
    s = act(s, 2, {
      type: "declareBlockers",
      blockers: [{ card: id(s, 2, "battlefield", "Typhoid Rats"), attackers: [bears] }],
    });
    s = act(s, 3, {
      type: "declareBlockers",
      blockers: [{ card: id(s, 3, "battlefield", "White Knight"), attackers: [lions] }],
    });
    // First strike step: the Knight kills the Lions before they deal damage (CR 510.4).
    s = passUntil(s, (x) => x.decisions.length > 0 || x.turn?.turn.step === "combatDamage", 20);
    expect(ids(s, 0, "graveyard", "Savannah Lions").length).toBe(1);
    // Trample: the attacking player divides (CR 510.1c); accept the suggestion: lethal to the blocker, 4 over.
    const d = s.decisions.find((x) => x.kind === "combatDamage");
    expect(d).toMatchObject({ seat: 0, cr: "510.1c" });
    s = act(s, 0, { type: "answerDecision", decision: d?.id, answer: { auto: true } });
    expect(s.table.players[1]?.life).toBe(36);
    expect(ids(s, 1, "graveyard", "Grizzly Bears").length).toBe(1);
    // Deathtouch: both die (CR 702.2b).
    expect(ids(s, 2, "graveyard", "Typhoid Rats").length).toBe(1);
    expect(ids(s, 0, "graveyard", "Grizzly Bears").length).toBe(1);
    expect(ids(s, 3, "battlefield", "White Knight").length).toBe(1);
    expectJson(s);
  });

  it("CR 510.1c, 702.19b: a trample division that doesn't assign lethal damage first is refused", () => {
    let s = keepAll(
      create(
        [
          customSeat("Ghalta, Primal Hunger", ["Colossal Dreadmaw"], "Forest", "Ana"),
          customSeat("Akroma, Angel of Wrath", ["Grizzly Bears"], "Plains", "Ben"),
        ],
        { skipDeckValidation: true },
      ),
    );
    s = rig(s, 0, "battlefield", ["Colossal Dreadmaw"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareAttackers");
    const maw = id(s, 0, "battlefield", "Colossal Dreadmaw");
    const bear = id(s, 1, "battlefield", "Grizzly Bears");
    s = act(s, 0, { type: "declareAttackers", attackers: [{ card: maw, target: { player: 1 } }] });
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareBlockers");
    s = act(s, 1, { type: "declareBlockers", blockers: [{ card: bear, attackers: [maw] }] });
    s = passUntil(s, (x) => x.decisions.length > 0, 20);
    const bad = err(s, 0, {
      type: "assignCombatDamage",
      assignments: {
        [maw]: [
          { target: { card: bear }, amount: 1 },
          { target: { player: 1 }, amount: 5 },
        ],
      },
    });
    expect(bad.code).toBe("damage");
    s = act(s, 0, {
      type: "assignCombatDamage",
      assignments: { [maw]: [{ target: { card: bear }, amount: 6 }] },
    });
    expect(s.table.players[1]?.life).toBe(40);
    expect(ids(s, 1, "graveyard", "Grizzly Bears").length).toBe(1);
  });
});

describe("commander dies in combat", () => {
  it("CR 704.5g, 903.9a: a commander destroyed by combat damage may go to the command zone", () => {
    let s = keepAll(
      create(
        [
          customSeat("Isamaru, Hound of Konda", [], "Plains", "Ana"),
          customSeat("Akroma, Angel of Wrath", ["Grizzly Bears"], "Plains", "Ben"),
        ],
        { skipDeckValidation: true },
      ),
    );
    s = rig(s, 0, "battlefield", ["Isamaru, Hound of Konda"]);
    s = rig(s, 1, "battlefield", ["Grizzly Bears"]);
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareAttackers");
    const isamaru = id(s, 0, "battlefield", "Isamaru, Hound of Konda");
    s = act(s, 0, { type: "declareAttackers", attackers: [{ card: isamaru, target: { player: 1 } }] });
    s = passUntil(s, (x) => x.turn?.awaiting?.kind === "declareBlockers");
    s = act(s, 1, {
      type: "declareBlockers",
      blockers: [{ card: id(s, 1, "battlefield", "Grizzly Bears"), attackers: [isamaru] }],
    });
    s = passUntil(s, (x) => x.decisions.length > 0, 20);
    expect(ids(s, 0, "graveyard", "Isamaru, Hound of Konda").length).toBe(1);
    const d = s.decisions.find((x) => x.kind === "commanderZone");
    expect(d).toMatchObject({ seat: 0, from: "graveyard", cr: "903.9a" });
    s = act(s, 0, { type: "answerDecision", decision: d?.id, answer: { move: true } });
    expect(ids(s, 0, "command", "Isamaru, Hound of Konda").length).toBe(1);
    // Answered once: the option isn't offered again (CR 704.6d "since the last check").
    expect(s.decisions.some((x) => x.kind === "commanderZone")).toBe(false);
  });
});

describe("decisions", () => {
  it("CR 704.5j: the legend rule lets the controller choose which one to keep", () => {
    let s = keepAll(
      create(
        [
          customSeat(
            "Ghalta, Primal Hunger",
            ["Isamaru, Hound of Konda", "Isamaru, Hound of Konda"],
            "Forest",
            "Ana",
          ),
          customSeat("Akroma, Angel of Wrath", [], "Plains", "Ben"),
        ],
        { skipDeckValidation: true },
      ),
    );
    s = rig(s, 0, "battlefield", ["Isamaru, Hound of Konda", "Isamaru, Hound of Konda"]);
    s = act(s, 0, { type: "setAutoPass", on: true });
    const d = s.decisions.find((x) => x.kind === "legend");
    expect(d).toMatchObject({ seat: 0, cr: "704.5j" });
    const keep = d?.kind === "legend" ? (d.options[1] as number) : 0;
    expect(err(s, 1, { type: "answerDecision", decision: d?.id, answer: { keep } }).code).toBe("not-yours");
    s = act(s, 0, { type: "answerDecision", decision: d?.id, answer: { keep } });
    expect(ids(s, 0, "battlefield", "Isamaru, Hound of Konda")).toEqual([keep]);
    expect(ids(s, 0, "graveyard", "Isamaru, Hound of Konda").length).toBe(1);
  });

  it("CR 514.1: the active player discards down to seven in cleanup", () => {
    let s = keepAll(four());
    s = rig(s, 0, "hand", ["Forest", "Forest", "Forest"]);
    s = passUntil(s, (x) => x.decisions.some((d) => d.kind === "discard"), 300);
    const d = s.decisions.find((x) => x.kind === "discard");
    expect(d).toMatchObject({ seat: 0, count: 4, cr: "514.1" });
    const hand = s.table.players[0]?.zones.hand.slice(0, 4).map((c) => c.id) ?? [];
    s = act(s, 0, { type: "answerDecision", decision: d?.id, answer: { cards: hand } });
    expect(s.table.players[0]?.zones.hand.length).toBe(7);
    expect(s.turn?.turn.active).toBe("p1");
  });
});

describe("leaving, undo, modes", () => {
  it("CR 104.3a, 800.4a, 104.2a: conceding players leave with their cards; the last one standing wins", () => {
    let s = keepAll(four());
    s = rig(s, 2, "battlefield", ["Typhoid Rats"]);
    s = act(s, 2, { type: "concede" });
    expect(s.left[2]).toMatchObject({ reason: "conceded", cr: "104.3a" });
    expect(s.table.players[2]?.zones.battlefield.length).toBe(0);
    expect(engine.submit(s, { type: "passPriority" }, 2)).toMatchObject({
      ok: false,
      error: { code: "left-game" },
    });
    s = act(s, 1, { type: "concede" });
    s = act(s, 3, { type: "concede" });
    expect(s.phase).toBe("ended");
    expect(s.result).toMatchObject({ winner: 0 });
  });

  it("CR 104.3a: a concession can't be undone", () => {
    let s = keepAll(four());
    s = act(s, 3, { type: "concede" });
    expect(s.history).toEqual([]);
    expect(err(s, 0, { type: "requestUndo" }).code).toBe("undo");
  });

  it("undo needs every player still in the game to agree (T-141 undo underneath)", () => {
    let s = keepAll(four());
    s = rig(s, 0, "hand", ["Forest"]);
    s = passUntil(s, mainPhase);
    const before = s;
    const forest = id(s, 0, "hand", "Forest");
    s = act(s, 0, { type: "playLand", card: forest });
    s = act(s, 0, { type: "requestUndo" });
    expect(err(s, 0, { type: "passPriority" }).code).toBe("not-now");
    s = act(s, 1, { type: "answerUndo", accept: true });
    s = act(s, 2, { type: "answerUndo", accept: true });
    expect(ids(s, 0, "hand", "Forest")).toEqual([]);
    s = act(s, 3, { type: "answerUndo", accept: true });
    expect(ids(s, 0, "hand", "Forest")).toEqual([forest]);
    expect(s.turn).toEqual(before.turn);
    // A declined request changes nothing.
    s = act(s, 0, { type: "playLand", card: forest });
    s = act(s, 0, { type: "requestUndo" });
    s = act(s, 2, { type: "answerUndo", accept: false });
    expect(s.undoRequest).toBeNull();
    expect(ids(s, 0, "hand", "Forest")).toEqual([]);
  });

  it("CR 307.1: assist mode warns about a sorcery-speed spell at the wrong time and lets the player override", () => {
    let s = create([seat(0, "Ana"), seat(1, "Ben"), seat(2, "Cy"), seat(3, "Di")], { ruleMode: "assist" });
    s = act(s, 0, { type: "setAutoPass", on: false });
    s = keepAll(s);
    s = rig(s, 0, "hand", ["Llanowar Elves"]);
    s = rig(s, 0, "battlefield", ["Forest"]);
    expect(s.turn?.turn.step).toBe("upkeep");
    const elves = id(s, 0, "hand", "Llanowar Elves");
    const warn = err(s, 0, { type: "castSpell", card: elves });
    expect(warn).toMatchObject({ code: "timing", cr: "307.1", confirmable: true });
    s = act(s, 0, { type: "castSpell", card: elves, confirm: true });
    expect(s.turn?.stack.length).toBe(1);
    expect(s.log.some((e) => e.override && e.cr === "307.1")).toBe(true);
  });

  it("'off' mode is the plain T-141 table", () => {
    let s = keepAll(create([seat(0, "Ana"), seat(1, "Ben")], { ruleMode: "off" }));
    expect(err(s, 0, { type: "passPriority" }).code).toBe("manual-only");
    s = act(s, 0, { type: "manual", action: { type: "draw" } });
    expect(s.table.players[0]?.zones.hand.length).toBe(8);
    expect(err(s, 0, { type: "manual", action: { type: "life", player: 1, delta: -3 } }).code).toBe("table");
  });

  it("hidden cards and missing ids are refused alike (CR 400.2)", () => {
    const s = keepAll(four());
    const theirs = s.table.players[1]?.zones.hand[0]?.id as number;
    const library = s.table.players[1]?.zones.library[0]?.id as number;
    const a = err(s, 0, { type: "castSpell", card: theirs });
    const b = err(s, 0, { type: "castSpell", card: 999_999 });
    const c = err(s, 0, { type: "castSpell", card: library });
    expect(a).toEqual(b);
    expect(c).toEqual(b);
    expect(must(engine.submit(s, { type: "setAutoPass", on: true }, 0)).phase).toBe("playing");
  });
});
