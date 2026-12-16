/**
 * T-182a corpus: trigger events the engine raises at the moment they happen: discards, searches, tapping and
 * untapping, tapping for mana (triggered mana abilities), counters put, Class levels, and the monarch passing by
 * combat damage. Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import type { AbilityRuntime, GameState, TriggerEvent } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  activate,
  answer,
  answerEffect,
  attack,
  bf,
  board,
  card,
  cast,
  counters,
  decision,
  gy,
  hand,
  id,
  life,
  manuals,
  passUntil,
  perm,
  refusal,
  resolveAll,
  settleTriggers,
  stackNames,
  submit,
  toPriority,
  toStep,
} from "./helpers.ts";

const B = (extra: object = {}) => ({ commander: "Meren of Clan Nel Toth", basic: "Swamp", ...extra });
const W = (extra: object = {}) => ({ commander: "Sigarda, Host of Herons", basic: "Plains", ...extra });
const R = (extra: object = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });
const G = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });
const U = (extra: object = {}) => ({ commander: "Thrasios, Triton Hero", basic: "Island", ...extra });

/**
 * Resolves everything: triggers ordered and targeted with the first choices, choices of cards with the first
 * candidates, "you may" answered with `may`. Stops at a manual window.
 */
function drain(state: GameState, may = true): GameState {
  let s = state;
  for (let i = 0; i < 60; i++) {
    s = resolveAll(s);
    const d = s.decisions[0];
    if (!d) break;
    if (d.kind === "orderTriggers" || d.kind === "triggerTargets") s = settleTriggers(s);
    else if (d.kind === "effect") {
      const p = d.prompt as { type: string; candidates?: number[]; min?: number; max?: number };
      if (p.type === "choose" || p.type === "search" || p.type === "dig") {
        const n = Math.max(p.min ?? 0, Math.min(1, p.max ?? 1));
        s = answerEffect(s, d, { chosen: (p.candidates ?? []).slice(0, n) });
      } else s = answerEffect(s, d, { yes: may });
    } else break;
  }
  return s;
}

/** The effects runtime, recording every trigger event the engine raises. */
function recording(): { runtime: AbilityRuntime; seen: TriggerEvent[] } {
  const seen: TriggerEvent[] = [];
  return {
    seen,
    runtime: {
      ...engine.effectsRuntime,
      triggersFor: (state, e) => {
        seen.push(e);
        return engine.effectsRuntime.triggersFor(state, e);
      },
    },
  };
}

const byHand = (s: GameState, seat: number, action: unknown): GameState =>
  submit(s, seat, { type: "manual", action });

describe("corpus: trigger events (T-182a)", () => {
  it("CR 701.9a, 603.2c: Liliana's Caress: an opponent discarding two cards to Mind Rot loses 2 life for each", () => {
    let s = board([
      B({ hand: ["Mind Rot"], battlefield: ["Swamp", "Swamp", "Swamp", "Liliana's Caress"] }),
      R({ hand: ["Lightning Bolt", "Grizzly Bears", "Mountain"] }),
    ]);
    s = cast(s, 0, "Mind Rot", { targets: { t0: [{ player: 1 }] } });
    s = drain(s);
    expect(gy(s, 1)).toHaveLength(2);
    expect(life(s, 1)).toBe(36);
    expect(s.log.some((e) => e.cr === "701.9a" && /discards/.test(e.text))).toBe(true);
  });

  it("CR 701.9a: Waste Not reads the discarded card: a creature card makes a Zombie, a noncreature, nonland card draws", () => {
    let s = board([
      B({ hand: ["Mind Rot"], battlefield: ["Swamp", "Swamp", "Swamp", "Waste Not"] }),
      R({ hand: ["Lightning Bolt", "Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Mind Rot", { targets: { t0: [{ player: 1 }] } });
    const before = hand(s, 0).length;
    s = drain(s);
    expect(gy(s, 1).sort()).toEqual(["Grizzly Bears", "Lightning Bolt"]);
    expect(bf(s, 0).filter((n) => n === "Zombie")).toHaveLength(1);
    expect(hand(s, 0).length).toBe(before + 1);
  });

  it("CR 514.1, 701.9a: discarding to hand size in the cleanup step triggers Megrim", () => {
    let s = board([W({ hand: Array.from({ length: 9 }, () => "Plains") }), B({ battlefield: ["Megrim"] })]);
    s = passUntil(s, (x) => x.decisions.some((d) => d.kind === "discard"));
    const d = decision(s, "discard");
    s = answer(s, d, { cards: (s.table.players[0]?.zones.hand ?? []).slice(0, 2).map((c) => c.id) });
    s = drain(s);
    expect(hand(s, 0)).toHaveLength(7);
    expect(life(s, 0)).toBe(36);
  });

  it("CR 701.9a: a card moved from hand to graveyard in a manual window is a discard (Liliana's Caress)", () => {
    let s = board([
      B({ battlefield: ["Liliana's Caress"] }),
      R({ hand: ["Lightning Bolt"], autoPass: false }),
    ]);
    s = toPriority(s, 1);
    s = submit(s, 1, { type: "requestManual" });
    s = byHand(s, 1, {
      type: "move",
      cards: [id(s, 1, "hand", "Lightning Bolt")],
      to: { zone: "graveyard" },
    });
    s = submit(s, 1, { type: "answerDecision", decision: decision(s, "manual").id, answer: { done: true } });
    s = drain(s);
    expect(life(s, 1)).toBe(38);
  });

  it("CR 702.29c: a card with cycling discarded by hand gets a reminder to check its cycle trigger (Krosan Tusker)", () => {
    let s = board([W(), G({ hand: ["Krosan Tusker"], autoPass: false })]);
    s = toPriority(s, 1);
    s = submit(s, 1, { type: "requestManual" });
    s = byHand(s, 1, { type: "move", cards: [id(s, 1, "hand", "Krosan Tusker")], to: { zone: "graveyard" } });
    s = submit(s, 1, { type: "answerDecision", decision: decision(s, "manual").id, answer: { done: true } });
    s = settleTriggers(s);
    const texts = Object.values(s.stack).map((o) => o.text);
    expect(texts.some((t) => /^Check whether this triggers(?: \([^)]*\))?: When you cycle/.test(t))).toBe(
      true,
    );
  });

  it("CR 701.23a: Archivist of Oghma: an opponent searching their library (Rampant Growth) gains its controller 1 life and a card", () => {
    let s = board([
      G({ hand: ["Rampant Growth"], battlefield: ["Forest", "Forest"], autoPass: false }),
      W({ battlefield: ["Archivist of Oghma"] }),
    ]);
    const before = hand(s, 1).length;
    s = cast(s, 0, "Rampant Growth");
    s = drain(s);
    expect(bf(s, 0).filter((n) => n === "Forest")).toHaveLength(3);
    expect(life(s, 1)).toBe(41);
    expect(hand(s, 1).length).toBe(before + 1);
  });

  it("CR 701.23a: looking at a whole library by hand in a manual window is a search (Archivist of Oghma)", () => {
    let s = board([G({ autoPass: false }), W({ battlefield: ["Archivist of Oghma"] })]);
    s = submit(s, 0, { type: "requestManual" });
    s = byHand(s, 0, { type: "look", count: "all" });
    s = byHand(s, 0, { type: "look", count: 0 });
    s = submit(s, 0, { type: "answerDecision", decision: decision(s, "manual").id, answer: { done: true } });
    s = drain(s);
    expect(life(s, 1)).toBe(41);
  });

  it("CR 701.23a: a search by hand in a second manual window triggers again (the first window's look closed)", () => {
    let s = board([G({ autoPass: false }), W({ battlefield: ["Archivist of Oghma"] })]);
    for (let i = 0; i < 2; i++) {
      s = submit(s, 0, { type: "requestManual" });
      s = byHand(s, 0, { type: "look", count: "all" });
      s = submit(s, 0, {
        type: "answerDecision",
        decision: decision(s, "manual").id,
        answer: { done: true },
      });
      expect(s.table.looks.filter((l) => l.viewer === 0)).toEqual([]);
      s = drain(s);
    }
    expect(life(s, 1)).toBe(42);
  });

  it("CR 701.23a, 603.2: Archivist of Oghma entering no longer gets a reminder: the engine watches searches", () => {
    let s = board([W({ hand: ["Archivist of Oghma"], battlefield: ["Plains", "Plains"] }), R()]);
    s = cast(s, 0, "Archivist of Oghma");
    s = resolveAll(s);
    expect(manuals(s)).toEqual([]);
    expect(stackNames(s)).toEqual([]);
  });

  it("CR 701.26a: Chrome Companion gains 1 life when it becomes tapped by attacking", () => {
    let s = board([W({ battlefield: ["Chrome Companion"] }), R()]);
    s = attack(s, 0, [["Chrome Companion", 1]]);
    s = drain(s);
    expect(life(s, 0)).toBe(41);
  });

  it("CR 701.26b: Oreskos Sun Guide gains 2 life when it untaps in its controller's untap step", () => {
    let s = board([W({ battlefield: ["Oreskos Sun Guide"] }), R()]);
    s = attack(s, 0, [["Oreskos Sun Guide", 1]]);
    s = drain(s);
    expect(life(s, 0)).toBe(40);
    s = toStep(s, "upkeep", 0);
    s = drain(s);
    expect(life(s, 0)).toBe(42);
  });

  it("CR 603.2e, 701.26a: a land that enters tapped doesn't become tapped; a land tapped for mana does", () => {
    const rec = recording();
    let s = board([W({ hand: ["Selesnya Guildgate"], battlefield: ["Plains"], autoPass: false }), R()]);
    const go = (intent: unknown): void => {
      const r = engine.submit(s, intent, 0, { runtime: rec.runtime });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
    };
    go({ type: "playLand", card: id(s, 0, "hand", "Selesnya Guildgate") });
    const gate = perm(s, 0, "Selesnya Guildgate");
    expect(s.table.players[0]?.zones.battlefield.find((c) => c.id === gate)?.tapped).toBe(true);
    expect(rec.seen.some((e) => e.kind === "enters" && e.card === gate)).toBe(true);
    expect(rec.seen.some((e) => e.kind === "tap" && e.cards.includes(gate))).toBe(false);
    const plains = perm(s, 0, "Plains");
    go({ type: "activateAbility", card: plains, ability: 0 });
    expect(rec.seen).toContainEqual({ kind: "tap", cards: [plains], tapped: true });
    expect(rec.seen).toContainEqual({ kind: "tappedForMana", card: plains, controller: 0 });
  });

  it("CR 605.1b, 605.4a: Wild Growth: tapping the enchanted Forest for mana adds {G}{G} at once, without the stack", () => {
    let s = board([G({ battlefield: ["Forest", "Wild Growth"], attach: [["Wild Growth", "Forest"]] }), R()]);
    s = activate(s, 0, "Forest", 0);
    expect(stackNames(s)).toEqual([]);
    expect(s.decisions).toEqual([]);
    expect((s.pools[0]?.units ?? []).map((u) => u.type)).toEqual(["G", "G"]);
    expect(s.log.some((e) => e.cr === "605.4a")).toBe(true);
  });

  it("CR 603.2e, 614.12a: a shockland whose 2 life isn't paid enters tapped without becoming tapped; its enters event waits for the answer", () => {
    const rec = recording();
    let s = board([W({ hand: ["Hallowed Fountain"], autoPass: false }), R()]);
    const go = (intent: unknown): void => {
      const r = engine.submit(s, intent, 0, { runtime: rec.runtime });
      if (!r.ok) throw new Error(r.error.message);
      s = r.state;
    };
    go({ type: "playLand", card: id(s, 0, "hand", "Hallowed Fountain") });
    const land = perm(s, 0, "Hallowed Fountain");
    const w = decision(s, "effect");
    expect(w.kind === "effect" && w.prompt.type).toBe("pay");
    expect(s.decisions.some((x) => x.kind === "manual")).toBe(false);
    expect(rec.seen.some((e) => e.kind === "enters" && e.card === land)).toBe(false);
    go({ type: "answerDecision", decision: w.id, answer: { effect: { yes: false } } });
    expect(s.table.players[0]?.zones.battlefield.find((c) => c.id === land)?.tapped).toBe(true);
    expect(rec.seen.some((e) => e.kind === "tap" && e.cards.includes(land))).toBe(false);
    expect(rec.seen.some((e) => e.kind === "enters" && e.card === land)).toBe(true);
  });

  it("CR 605.1b, 605.4a: a triggered mana ability that needs a choice (Fertile Ground: any colour) goes on the stack, where its prompt adds the mana", () => {
    let s = board([
      G({
        battlefield: ["Forest", "Fertile Ground"],
        attach: [["Fertile Ground", "Forest"]],
        autoPass: false,
      }),
      R(),
    ]);
    s = activate(s, 0, "Forest", 0);
    expect(stackNames(s)).toEqual(["Fertile Ground"]);
    s = resolveAll(s);
    const d = decision(s, "effect");
    expect(d.kind === "effect" && d.prompt.type).toBe("mana");
    s = answerEffect(s, d, { mana: "{U}" });
    expect((s.pools[0]?.units ?? []).map((u) => u.type).sort()).toEqual(["G", "U"]);
  });

  it("CR 726.2, 614.1a: with a draw replacement in play (Notion Thief) the monarch's end-step draw is resolved by hand", () => {
    let s = board([
      B({
        hand: ["Thorn of the Black Rose"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Swamp"],
        autoPass: false,
      }),
      U({ battlefield: ["Notion Thief"], autoPass: false }),
    ]);
    s = cast(s, 0, "Thorn of the Black Rose");
    s = drain(s);
    const before = hand(s, 0).length;
    s = toStep(s, "end", 0);
    s = drain(s);
    const w = decision(s, "manual");
    expect(w.kind === "manual" && w.text).toMatch(/726\.2/);
    expect(hand(s, 0).length).toBe(before);
  });

  it("CR 601.2i, 605.1b: a trigger set off while paying for a spell (Fertile Ground's land) waits and goes on the stack above it", () => {
    let s = board([
      G({
        hand: ["Llanowar Elves"],
        battlefield: ["Forest", "Fertile Ground"],
        attach: [["Fertile Ground", "Forest"]],
        autoPass: false,
      }),
      R(),
    ]);
    s = cast(s, 0, "Llanowar Elves");
    s = settleTriggers(s);
    expect(stackNames(s)).toEqual(["Llanowar Elves", "Fertile Ground"]);
  });

  it("CR 601.2i: casting is not refused when paying sets off reminders (Psychic Venom, Zhur-Taa Druid, an opponent's Heartbeat of Spring)", () => {
    let s = board([
      G({
        hand: ["Llanowar Elves", "Grizzly Bears"],
        battlefield: ["Forest", "Psychic Venom", "Zhur-Taa Druid"],
        attach: [["Psychic Venom", "Forest"]],
        autoPass: false,
      }),
      R({ battlefield: ["Heartbeat of Spring"] }),
    ]);
    s = cast(s, 0, "Grizzly Bears");
    s = settleTriggers(s);
    const names = stackNames(s);
    expect(names[0]).toBe("Grizzly Bears");
    expect(names).toEqual(expect.arrayContaining(["Psychic Venom", "Zhur-Taa Druid", "Heartbeat of Spring"]));
  });

  it("CR 605.4a: Utopia Sprawl's colour, chosen by hand, isn't recorded: its trigger goes on the stack to be resolved by hand, not lost", () => {
    let s = board([
      G({ battlefield: ["Forest", "Utopia Sprawl"], attach: [["Utopia Sprawl", "Forest"]], autoPass: false }),
      R(),
    ]);
    s = activate(s, 0, "Forest", 0);
    expect((s.pools[0]?.units ?? []).map((u) => u.type)).toEqual(["G"]);
    expect(stackNames(s)).toEqual(["Utopia Sprawl"]);
    s = resolveAll(s);
    const w = decision(s, "manual");
    expect(w.kind === "manual" && w.text).toMatch(/chosen color/);
  });

  it("CR 701.23a: Search library, stop looking, search again in one manual window is one search", () => {
    let s = board([G({ autoPass: false }), W({ battlefield: ["Archivist of Oghma"] })]);
    s = submit(s, 0, { type: "requestManual" });
    s = byHand(s, 0, { type: "look", count: "all" });
    s = byHand(s, 0, { type: "look", count: 0 });
    s = byHand(s, 0, { type: "look", count: "all" });
    s = submit(s, 0, { type: "answerDecision", decision: decision(s, "manual").id, answer: { done: true } });
    s = drain(s);
    expect(life(s, 1)).toBe(41);
  });

  it("CR 701.23a: a search by hand while resolving a spell by hand counts, and so does the next window's", () => {
    let s = board([
      // Teferi's Protection resolves by hand (T-182b automated Relentless Assault, used here before).
      W({ hand: ["Teferi's Protection"], battlefield: ["Plains", "Plains", "Plains"], autoPass: false }),
      W({ battlefield: ["Archivist of Oghma"] }),
    ]);
    s = cast(s, 0, "Teferi's Protection");
    s = resolveAll(s);
    const w = decision(s, "manual");
    expect(w.kind === "manual" && w.reason).toBe("resolve");
    s = byHand(s, 0, { type: "look", count: "all" });
    s = submit(s, 0, { type: "answerDecision", decision: w.id, answer: { done: true } });
    // Any further window of the spell is closed too.
    for (let i = 0; i < 3 && manuals(s).length > 0; i++)
      s = submit(s, 0, {
        type: "answerDecision",
        decision: decision(s, "manual").id,
        answer: { done: true },
      });
    s = drain(s);
    expect(life(s, 1)).toBe(41);
    s = submit(s, 0, { type: "requestManual" });
    s = byHand(s, 0, { type: "look", count: "all" });
    s = submit(s, 0, { type: "answerDecision", decision: decision(s, "manual").id, answer: { done: true } });
    s = drain(s);
    expect(life(s, 1)).toBe(42);
  });

  it("CR 601.2i, 119.4: paying life for a spell (Gitaxian Probe's Phyrexian mana) with Exquisite Blood out: the trigger waits until it is cast", () => {
    let s = board([
      W({ hand: ["Gitaxian Probe"], autoPass: false }),
      B({ battlefield: ["Exquisite Blood"] }),
    ]);
    s = cast(s, 0, "Gitaxian Probe", { targets: { t0: [{ player: 1 }] } });
    expect(life(s, 0)).toBe(38);
    s = drain(s);
    expect(life(s, 1)).toBe(42);
  });

  it("CR 605.4a: Panharmonicon changes only enters triggers: Wild Growth's extra mana still comes at once", () => {
    let s = board([
      G({ battlefield: ["Forest", "Wild Growth", "Panharmonicon"], attach: [["Wild Growth", "Forest"]] }),
      R(),
    ]);
    s = activate(s, 0, "Forest", 0);
    expect((s.pools[0]?.units ?? []).map((u) => u.type)).toEqual(["G", "G"]);
    expect(stackNames(s)).toEqual([]);
  });

  it("CR 605.1b: Crypt Ghast: paying for a spell with Swamps adds an additional {B} for each", () => {
    let s = board([B({ hand: ["Demonic Tutor"], battlefield: ["Swamp", "Swamp", "Crypt Ghast"] }), R()]);
    s = cast(s, 0, "Demonic Tutor");
    expect((s.pools[0]?.units ?? []).filter((u) => u.type === "B")).toHaveLength(2);
  });

  it('CR 122.6, 603.2c: "whenever a +1/+1 counter is put on" Fathom Mage triggers per counter (Hardened Scales: two)', () => {
    let s = board([
      G({ hand: ["Battlegrowth"], battlefield: ["Forest", "Fathom Mage", "Hardened Scales"] }),
      R(),
    ]);
    s = cast(s, 0, "Battlegrowth", { targets: { t0: [{ card: perm(s, 0, "Fathom Mage") }] } });
    const before = hand(s, 0).length;
    s = drain(s);
    expect(counters(s, perm(s, 0, "Fathom Mage"))["+1/+1"]).toBe(2);
    expect(hand(s, 0).length).toBe(before + 2);
  });

  it('CR 122.6, 603.2c: "whenever one or more +1/+1 counters are put on" Herd Baloth triggers once for two counters', () => {
    let s = board([
      G({ hand: ["Battlegrowth"], battlefield: ["Forest", "Herd Baloth", "Hardened Scales"] }),
      R(),
    ]);
    s = cast(s, 0, "Battlegrowth", { targets: { t0: [{ card: perm(s, 0, "Herd Baloth") }] } });
    s = drain(s);
    expect(bf(s, 0).filter((n) => n === "Beast")).toHaveLength(1);
  });

  it("CR 717.2a: Wizard Class: Level 2 is a sorcery-speed ability; becoming level 2 draws two cards", () => {
    expect(engine.defaultAbilities(card("Wizard Class"), 0).map((a) => [a.text, a.speed])).toEqual([
      ["Level 2", "sorcery"],
      ["Level 3", "sorcery"],
    ]);
    let s = board([
      U({ battlefield: ["Island", "Island", "Island", "Island", "Island", "Wizard Class", "Grizzly Bears"] }),
      R(),
    ]);
    const before = hand(s, 0).length;
    s = activate(s, 0, "Wizard Class", 0);
    s = drain(s);
    expect(hand(s, 0).length).toBe(before + 2);
    expect(s.log.some((e) => e.cr === "717.2a" && /becomes level 2/.test(e.text))).toBe(true);
    // Level 3's "whenever you draw a card" isn't there yet at level 2.
    expect(counters(s, perm(s, 0, "Grizzly Bears"))["+1/+1"]).toBeUndefined();
  });

  it("CR 717.2a: a Class's Level 3 can't be activated at level 1, and its level 3 ability doesn't work yet", () => {
    let s = board([
      U({
        hand: ["Opt"],
        battlefield: [
          "Island",
          "Island",
          "Island",
          "Island",
          "Island",
          "Island",
          "Wizard Class",
          "Grizzly Bears",
        ],
      }),
      R(),
    ]);
    expect(refusal(s, 0, { type: "activateAbility", card: perm(s, 0, "Wizard Class"), ability: 1 }).cr).toBe(
      "717.2a",
    );
    s = cast(s, 0, "Opt");
    s = drain(s);
    expect(counters(s, perm(s, 0, "Grizzly Bears"))["+1/+1"]).toBeUndefined();
  });

  it("CR 726.2: combat damage to the monarch makes the attacker's controller the monarch, who then draws at their end step", () => {
    let s = board([
      B({
        hand: ["Thorn of the Black Rose"],
        battlefield: ["Swamp", "Swamp", "Swamp", "Swamp"],
        autoPass: false,
      }),
      R({ battlefield: ["Raging Goblin"], autoPass: false }),
    ]);
    s = cast(s, 0, "Thorn of the Black Rose");
    s = drain(s);
    const monarch = (x: GameState) => (x.runtimeData as { monarch?: string } | undefined)?.monarch;
    expect(monarch(s)).toBe("p0");
    const mine = hand(s, 0).length;
    s = toStep(s, "end", 0);
    s = drain(s);
    expect(hand(s, 0).length).toBe(mine + 1);
    s = attack(s, 1, [["Raging Goblin", 0]]);
    s = drain(s);
    s = toStep(s, "main", 1);
    expect(life(s, 0)).toBe(39);
    expect(monarch(s)).toBe("p1");
    const theirs = hand(s, 1).length;
    s = toStep(s, "end", 1);
    s = drain(s);
    expect(hand(s, 1).length).toBe(theirs + 1);
  });
});
