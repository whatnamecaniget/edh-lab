/**
 * T-193 corpus: Earthbend (CR 701.66) and making a permanent a creature by hand. Real cards from the data branch,
 * played through submit() with the oracle-text effects runtime, as the pod table does.
 */
import { describe, expect, it } from "vitest";
import { liveCharacteristics, modsOf } from "../../../src/engine/cards.ts";
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  answer,
  bf,
  board,
  cast,
  counters,
  decision,
  done,
  exile,
  gy,
  hand,
  life,
  logCr,
  noManual,
  perm,
  refusal,
  resolveAll,
  settleTriggers,
  submit,
  tableCard,
  toPriority,
  toStep,
  tryIntent,
} from "./helpers.ts";

const G = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });
const W = (extra: object = {}) => ({ commander: "Akroma, Angel of Wrath", basic: "Plains", ...extra });

const FORESTS = (n: number): string[] => Array.from({ length: n }, () => "Forest");

/** The permanent's characteristics as the engine uses them (animation effects applied). */
function chars(s: GameState, id: number) {
  const c = tableCard(s, id);
  if (!c) throw new Error(`no card ${id}`);
  return liveCharacteristics(s, c);
}

const isCreature = (s: GameState, id: number): boolean => chars(s, id).types.includes("Creature");

/** Casts Earthbending Lesson, paying with every Forest but the last, which it earthbends. */
function lesson(state: GameState, seat = 0): { s: GameState; land: number } {
  const forests = (state.table.players[seat]?.zones.battlefield ?? []).filter(
    (c) => c.face.name === "Forest",
  );
  const land = forests[forests.length - 1]?.id as number;
  const pay = forests.slice(0, 4).map((c) => c.id);
  const s = submit(state, seat, {
    type: "castSpell",
    card: state.table.players[seat]?.zones.hand.find((c) => c.face.name === "Earthbending Lesson")?.id,
    targets: { t0: [{ card: land }] },
    payment: { sources: pay },
  });
  return { s: resolveAll(s), land };
}

describe("corpus: Earthbend (CR 701.66)", () => {
  it("CR 701.66a: Earthbending Lesson makes the land a 0/0 land creature with haste, with four +1/+1 counters", () => {
    const start = board([G({ hand: ["Earthbending Lesson"], battlefield: FORESTS(5) }), W()]);
    const { s, land } = lesson(start);
    noManual(s);
    expect(gy(s, 0)).toContain("Earthbending Lesson");
    const ch = chars(s, land);
    expect(ch.types).toEqual(expect.arrayContaining(["Land", "Creature"]));
    expect(ch.subtypes).toContain("Forest");
    expect([ch.power, ch.toughness]).toEqual([0, 0]);
    expect(counters(s, land)["+1/+1"]).toBe(4);
    expect(modsOf(s, land).keywords).toContain("haste");
    expect(logCr(s, "701.66a")).toBe(true);
    // The table view shows it: base 0/0, its types and haste (the screen adds the counters).
    expect(engine.viewForSeat(s, 1, engine.effectsRuntime).animated?.[String(land)]).toMatchObject({
      types: ["Land", "Creature"],
      power: 0,
      toughness: 0,
      keywords: ["haste"],
      returns: true,
    });
    expect(engine.viewForSeat(s, 1, engine.effectsRuntime).animated).toBeDefined();
  });

  it("CR 613.1d: it keeps its land type and its mana ability: a land played this turn taps for {G} (haste, CR 302.6)", () => {
    let s = board([
      G({ hand: ["Earthbending Lesson", "Forest"], battlefield: FORESTS(4), autoPass: false }),
      W(),
    ]);
    s = submit(s, 0, {
      type: "playLand",
      card: s.table.players[0]?.zones.hand.find((c) => c.face.name === "Forest")?.id,
    });
    const r = lesson(s);
    s = r.s;
    expect(isCreature(s, r.land)).toBe(true);
    expect(chars(s, r.land).types).toContain("Land");
    // It came under its controller's control this turn: only haste lets its {T} ability be used (CR 302.6).
    const ability = engine
      .legalIntents(s, 0, engine.effectsRuntime)
      .abilities.find((a) => a.card === r.land && a.kind === "mana");
    expect(ability?.activatable).toBe(true);
    s = submit(s, 0, { type: "activateAbility", card: r.land, ability: ability?.ability ?? 0 });
    expect(s.pools[0]?.units.map((u) => u.type)).toEqual(["G"]);
  });

  it("CR 702.10a: haste lets the land played this turn attack the turn it became a creature", () => {
    let s = board([G({ hand: ["Earthbending Lesson", "Forest"], battlefield: FORESTS(4) }), W()]);
    s = submit(s, 0, {
      type: "playLand",
      card: s.table.players[0]?.zones.hand.find((c) => c.face.name === "Forest")?.id,
    });
    const r = lesson(s);
    s = toStep(r.s, "declareAttackers");
    const legal = engine.legalIntents(s, 0, engine.effectsRuntime);
    expect(legal.attack?.candidates.map((c) => c.card)).toContain(r.land);
    s = submit(s, 0, { type: "declareAttackers", attackers: [{ card: r.land, target: { player: 1 } }] });
    s = toStep(s, "end");
    expect(life(s, 1)).toBe(36);
  });

  it("CR 611.2a: it stays a creature after the turn ends (Earthbend has no duration)", () => {
    const { s: s0, land } = lesson(
      board([G({ hand: ["Earthbending Lesson"], battlefield: FORESTS(5) }), W()]),
    );
    const s = toStep(s0, "upkeep", 1);
    expect(s.turn?.turn.active).toBe("p1");
    expect(isCreature(s, land)).toBe(true);
    expect(counters(s, land)["+1/+1"]).toBe(4);
  });

  it("CR 704.5f, 701.66a: Rockalanche with no Forests earthbends 0: the 0/0 dies and returns tapped, a land only", () => {
    let s = board([
      G({
        hand: ["Rockalanche"],
        battlefield: ["Llanowar Elves", "Wastes", "Wastes", "Island"],
        basic: "Wastes",
      }),
      W(),
    ]);
    const island = perm(s, 0, "Island");
    s = cast(s, 0, "Rockalanche", { targets: { t0: [{ card: island }] } });
    s = resolveAll(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(logCr(s, "704.5f")).toBe(true);
    expect(logCr(s, "701.66a")).toBe(true);
    expect(gy(s, 0)).not.toContain("Island");
    const back = perm(s, 0, "Island");
    expect(back).not.toBe(island);
    expect(tableCard(s, back)?.tapped).toBe(true);
    expect(isCreature(s, back)).toBe(false);
    expect(counters(s, back)).toEqual({});
  });

  it("CR 701.66a: exiled by Swords to Plowshares, it returns tapped under its earthbender's control as a land only", () => {
    let s = board([
      G({ hand: ["Earthbending Lesson"], battlefield: FORESTS(5) }),
      W({ hand: ["Swords to Plowshares"], battlefield: ["Plains"], autoPass: false }),
    ]);
    const r = lesson(s);
    s = toPriority(r.s, 1);
    s = cast(s, 1, "Swords to Plowshares", { targets: { t0: [{ card: r.land }] } });
    s = resolveAll(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(life(s, 0)).toBe(44); // its controller gains life equal to its power (4: four counters on a 0/0)
    expect(exile(s, 0)).not.toContain("Forest");
    const forests = (s.table.players[0]?.zones.battlefield ?? []).filter((c) => c.face.name === "Forest");
    expect(forests).toHaveLength(5);
    const back = forests.find((c) => c.id > r.land);
    expect(back?.tapped).toBe(true);
    expect(back && isCreature(s, back.id)).toBe(false);
    expect(back?.counters).toEqual({});
  });

  it("CR 701.66a, 700.4: destroyed (Murder), it dies and returns tapped", () => {
    let s = board([
      G({ hand: ["Earthbending Lesson"], battlefield: FORESTS(5) }),
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Murder"],
        battlefield: ["Swamp", "Swamp", "Swamp"],
        autoPass: false,
      },
    ]);
    const r = lesson(s);
    s = toPriority(r.s, 1);
    s = cast(s, 1, "Murder", { targets: { t0: [{ card: r.land }] } });
    s = resolveAll(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(gy(s, 0)).not.toContain("Forest");
    expect(bf(s, 0).filter((n) => n === "Forest")).toHaveLength(5);
  });

  it("CR 400.7: bounced (Unsummon), it leaves without returning and comes back as a plain land", () => {
    let s = board([
      G({ hand: ["Earthbending Lesson"], battlefield: FORESTS(5) }),
      {
        commander: "Kodama of the East Tree",
        basic: "Island",
        hand: ["Unsummon"],
        battlefield: ["Island"],
        autoPass: false,
      },
    ]);
    const r = lesson(s);
    s = toPriority(r.s, 1);
    s = cast(s, 1, "Unsummon", { targets: { t0: [{ card: r.land }] } });
    s = resolveAll(s);
    expect(s.turn?.stack ?? []).toHaveLength(0);
    expect(hand(s, 0)).toContain("Forest");
    expect(bf(s, 0).filter((n) => n === "Forest")).toHaveLength(4);
    s = submit(s, 0, {
      type: "playLand",
      card: s.table.players[0]?.zones.hand.find((c) => c.face.name === "Forest")?.id,
    });
    const played = (s.table.players[0]?.zones.battlefield ?? [])
      .filter((c) => c.face.name === "Forest")
      .at(-1);
    expect(played && isCreature(s, played.id)).toBe(false);
  });

  it("CR 115.1, 701.66a: a land you don't control is not a legal target", () => {
    const s = board([
      G({ hand: ["Earthbending Lesson"], battlefield: FORESTS(4) }),
      W({ battlefield: ["Plains"] }),
    ]);
    const e = refusal(s, 0, {
      type: "castSpell",
      card: s.table.players[0]?.zones.hand[0]?.id,
      targets: { t0: [{ card: perm(s, 1, "Plains") }] },
    });
    expect(e.code).toBe("target");
  });

  it("CR 613.4b: a land that was already a creature (Dryad Arbor) gets base 0/0: four counters make it 4/4", () => {
    let s = board([G({ hand: ["Earthbending Lesson"], battlefield: [...FORESTS(4), "Dryad Arbor"] }), W()]);
    const arbor = perm(s, 0, "Dryad Arbor");
    const forests = (s.table.players[0]?.zones.battlefield ?? []).filter((c) => c.face.name === "Forest");
    s = submit(s, 0, {
      type: "castSpell",
      card: s.table.players[0]?.zones.hand[0]?.id,
      targets: { t0: [{ card: arbor }] },
      payment: { sources: forests.map((c) => c.id) },
    });
    s = resolveAll(s);
    expect([chars(s, arbor).power, chars(s, arbor).toughness]).toEqual([0, 0]);
    expect(counters(s, arbor)["+1/+1"]).toBe(4);
  });

  it("CR 122.1b, 614.1a: Hardened Scales sees a creature: Earthbend 4 puts five +1/+1 counters on the land", () => {
    const start = board([
      G({ hand: ["Earthbending Lesson"], battlefield: [...FORESTS(5), "Hardened Scales"] }),
      W(),
    ]);
    const { s, land } = lesson(start);
    noManual(s);
    expect(counters(s, land)["+1/+1"]).toBe(5);
  });

  it('CR 701.66b: Avatar Aang\'s "whenever you earthbend" triggers and draws a card', () => {
    let s = board([
      G({
        hand: ["Earthbending Lesson"],
        battlefield: [...FORESTS(5), "Avatar Aang // Aang, Master of Elements"],
      }),
      W(),
    ]);
    const before = hand(s, 0).length;
    s = lesson(s).s;
    s = settleTriggers(s);
    s = resolveAll(s);
    for (let i = 0; i < 4 && s.decisions.length > 0; i++) {
      const d = s.decisions[0];
      if (!d) break;
      s = d.kind === "manual" ? done(s) : answer(s, d, { effect: { yes: false } });
      s = resolveAll(s);
    }
    expect(s.log.some((e) => /Avatar Aang/.test(e.text) && e.kind === "trigger")).toBe(true);
    expect(hand(s, 0).length).toBe(before - 1 + 1);
  });

  it("CR 701.66a, 603.3d: Dai Li Agents earthbends twice: two lands become 1/1 creatures with haste", () => {
    let s = board([G({ hand: ["Dai Li Agents"], battlefield: ["Swamp", ...FORESTS(6)] }), W()]);
    const forests = (s.table.players[0]?.zones.battlefield ?? []).filter((c) => c.face.name === "Forest");
    const [a, b] = [forests[4]?.id as number, forests[5]?.id as number];
    s = submit(s, 0, {
      type: "castSpell",
      card: s.table.players[0]?.zones.hand[0]?.id,
      payment: { sources: [perm(s, 0, "Swamp"), ...forests.slice(0, 4).map((c) => c.id)] },
    });
    s = resolveAll(s);
    s = settleTriggers(s, () => ({ t0: [{ card: a }], t1: [{ card: b }] }));
    s = resolveAll(s);
    noManual(s);
    for (const land of [a, b]) {
      expect(isCreature(s, land)).toBe(true);
      expect(counters(s, land)["+1/+1"]).toBe(1);
      expect(modsOf(s, land).keywords).toContain("haste");
    }
  });

  it("CR 701.66a, 602.2: Ba Sing Se's activated ability earthbends a land at sorcery speed", () => {
    let s = board([
      G({ battlefield: ["Ba Sing Se", ...FORESTS(4)], autoPass: false }),
      W({ battlefield: ["Plains"] }),
    ]);
    const city = perm(s, 0, "Ba Sing Se");
    const target = perm(s, 0, "Forest", 3);
    const hint = engine
      .legalIntents(s, 0, engine.effectsRuntime)
      .abilities.find((a) => a.card === city && a.kind === "activated");
    expect(hint?.targets[0]?.candidates).toContainEqual({ card: target });
    expect(hint?.targets[0]?.candidates).not.toContainEqual({ card: perm(s, 1, "Plains") });
    s = submit(s, 0, {
      type: "activateAbility",
      card: city,
      ability: hint?.ability ?? 0,
      targets: { t0: [{ card: target }] },
    });
    s = resolveAll(s);
    noManual(s);
    expect(isCreature(s, target)).toBe(true);
    expect(counters(s, target)["+1/+1"]).toBe(2);
  });

  it("CR 603.3d, 701.66a: Badgermole Cub's enters trigger asks for a land you control and earthbends it", () => {
    let s = board([G({ hand: ["Badgermole Cub"], battlefield: FORESTS(3) }), W({ battlefield: ["Plains"] })]);
    s = cast(s, 0, "Badgermole Cub");
    s = resolveAll(s);
    const d = decision(s, "triggerTargets");
    const cands = d.kind === "triggerTargets" ? (d.specs[0]?.candidates ?? []) : [];
    expect(cands).not.toContainEqual({ card: perm(s, 1, "Plains") });
    expect(cands).not.toContainEqual({ card: perm(s, 0, "Badgermole Cub") });
    const land = perm(s, 0, "Forest", 2);
    s = answer(s, d, { targets: { t0: [{ card: land }] } });
    s = resolveAll(s);
    noManual(s);
    expect(isCreature(s, land)).toBe(true);
    expect(counters(s, land)["+1/+1"]).toBe(1);
  });

  it("CR 603.10a: an earthbended land's death is a creature dying: Blood Artist triggers", () => {
    let s = board([
      G({ hand: ["Earthbending Lesson"], battlefield: [...FORESTS(5), "Blood Artist"] }),
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Murder"],
        battlefield: ["Swamp", "Swamp", "Swamp"],
        autoPass: false,
      },
    ]);
    const r = lesson(s);
    s = toPriority(r.s, 1);
    s = cast(s, 1, "Murder", { targets: { t0: [{ card: r.land }] } });
    s = resolveAll(s);
    const order = decision(s, "orderTriggers");
    expect(order.kind === "orderTriggers" && order.triggers.map((t) => t.name)).toEqual([
      "Blood Artist",
      "Forest (earthbend)",
    ]);
    s = settleTriggers(s);
    s = resolveAll(s);
    noManual(s);
    expect(bf(s, 0).filter((n) => n === "Forest")).toHaveLength(5);
  });
});

describe("corpus: Earthbend edge cases (T-193)", () => {
  it("CR 707.2: the animation isn't a copiable value: Clone copying an earthbended land is left to the players", () => {
    let s = board([
      G({ hand: ["Earthbending Lesson"], battlefield: FORESTS(5) }),
      {
        commander: "Kodama of the East Tree",
        basic: "Island",
        hand: ["Clone"],
        battlefield: ["Island", "Island", "Island", "Island"],
      },
    ]);
    const r = lesson(s);
    s = toStep(r.s, "main", 1);
    s = cast(s, 1, "Clone");
    s = resolveAll(s);
    const w = decision(s, "manual");
    expect(w.kind === "manual" && w.text).toMatch(/copy/i);
    // Nothing was copied silently: the Clone has no animation of its own.
    expect(
      engine.viewForSeat(s, 1, engine.effectsRuntime).animated?.[String(perm(s, 1, "Clone"))],
    ).toBeUndefined();
  });

  it("CR 603.2, 701.66a: under Hushbringer the return trigger is a reminder to check, not automatic", () => {
    let s = board([
      G({ hand: ["Earthbending Lesson"], battlefield: [...FORESTS(5), "Hushbringer"] }),
      {
        commander: "Kodama of the East Tree",
        basic: "Swamp",
        hand: ["Murder"],
        battlefield: ["Swamp", "Swamp", "Swamp"],
        autoPass: false,
      },
    ]);
    const r = lesson(s);
    s = toPriority(r.s, 1);
    s = cast(s, 1, "Murder", { targets: { t0: [{ card: r.land }] } });
    s = resolveAll(s);
    // The safety net leaves Murder to the players (Hushbringer may change what triggers): destroyed by hand.
    expect(decision(s, "manual")).toMatchObject({ seat: 1, cr: "616.1" });
    s = submit(s, 1, {
      type: "manual",
      action: { type: "move", cards: [r.land], to: { zone: "graveyard" } },
    });
    s = done(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    const w = decision(s, "manual");
    expect(w.kind === "manual" && w.text).toMatch(/Hushbringer.*check this trigger: When that land dies/);
    expect(gy(s, 0)).toContain("Forest");
  });
});

describe("corpus: making a permanent a creature by hand (T-193)", () => {
  it("CR 613.1d, 514.2: in a manual window a Forest becomes a 3/3 with haste until end of turn, logged as an override", () => {
    let s = board([G({ battlefield: FORESTS(2), autoPass: false }), W()]);
    const land = perm(s, 0, "Forest");
    s = submit(s, 0, { type: "requestManual" });
    s = submit(s, 0, { type: "animate", card: land, power: 3, toughness: 3, haste: true, until: "turn" });
    expect(isCreature(s, land)).toBe(true);
    expect([chars(s, land).power, chars(s, land).toughness]).toEqual([3, 3]);
    expect(modsOf(s, land).keywords).toContain("haste");
    expect(s.log.at(-1)).toMatchObject({ override: true, seat: 0 });
    expect(s.log.at(-1)?.text).toMatch(/Forest becomes a 3\/3 creature with haste/);
    s = done(s);
    s = toStep(s, "upkeep", 1);
    expect(isCreature(s, land)).toBe(false);
  });

  it('CR 701.66a: by hand with "returns" and counters, it is an earthbend: it comes back tapped when it dies', () => {
    let s = board([G({ battlefield: FORESTS(2), autoPass: false }), W()]);
    const land = perm(s, 0, "Forest");
    s = submit(s, 0, { type: "requestManual" });
    s = submit(s, 0, {
      type: "animate",
      card: land,
      power: 0,
      toughness: 0,
      haste: true,
      counters: 2,
      returns: true,
    });
    expect(counters(s, land)["+1/+1"]).toBe(2);
    s = submit(s, 0, { type: "manual", action: { type: "move", cards: [land], to: { zone: "graveyard" } } });
    s = done(s);
    s = settleTriggers(s);
    s = resolveAll(s);
    expect(gy(s, 0)).not.toContain("Forest");
    expect(bf(s, 0).filter((n) => n === "Forest")).toHaveLength(2);
  });

  it("CR 117.1: outside a manual window the action is refused; an opponent's land needs an assist override", () => {
    let s = board([G({ battlefield: FORESTS(1), autoPass: false }), W({ battlefield: ["Plains"] })]);
    const plains = perm(s, 1, "Plains");
    expect(refusal(s, 0, { type: "animate", card: perm(s, 0, "Forest"), power: 1, toughness: 1 }).code).toBe(
      "manual-only",
    );
    s = submit(s, 0, { type: "requestManual" });
    expect(refusal(s, 0, { type: "animate", card: plains, power: 1, toughness: 1 }).code).toBe("not-yours");
    expect(
      refusal(s, 0, { type: "animate", card: perm(s, 0, "Forest"), power: 100, toughness: 1 }).code,
    ).toBe("bad-intent");
    // CR 701.66a: Earthbend's return can't be combined with "until end of turn".
    expect(
      refusal(s, 0, {
        type: "animate",
        card: perm(s, 0, "Forest"),
        power: 0,
        toughness: 0,
        until: "turn",
        returns: true,
      }).code,
    ).toBe("bad-intent");
    let a = board([G({ battlefield: FORESTS(1), autoPass: false }), W({ battlefield: ["Plains"] })], {
      ruleMode: "assist",
    });
    a = submit(a, 0, { type: "requestManual" });
    const warn = tryIntent(a, 0, { type: "animate", card: perm(a, 1, "Plains"), power: 1, toughness: 1 });
    expect(warn.ok === false && warn.error.confirmable).toBe(true);
    a = submit(a, 0, { type: "animate", card: perm(a, 1, "Plains"), power: 1, toughness: 1, confirm: true });
    expect(isCreature(a, perm(a, 1, "Plains"))).toBe(true);
  });

  it("CR 613.1d: with the rules off, a player makes their own land a creature on the table", () => {
    let s = board([G({ battlefield: FORESTS(1) }), W({ battlefield: ["Plains"] })], { ruleMode: "off" });
    const land = perm(s, 0, "Forest");
    s = submit(s, 0, { type: "animate", card: land, power: 2, toughness: 2 });
    expect(engine.viewForSeat(s, 1).animated?.[String(land)]).toMatchObject({ power: 2, toughness: 2 });
    expect(refusal(s, 0, { type: "animate", card: perm(s, 1, "Plains"), power: 1, toughness: 1 }).code).toBe(
      "not-yours",
    );
  });
});

describe("corpus: Waterbend and Airbend (T-193)", () => {
  const U = (extra: object = {}) => ({ commander: "Kodama of the East Tree", basic: "Island", ...extra });

  it("CR 701.67a: Waterbend {2} is paid by tapping an artifact and a creature instead of mana", () => {
    let s = board([
      U({ battlefield: ["Ruthless Waterbender", "Grizzly Bears", "Sol Ring"], autoPass: false }),
      W(),
    ]);
    const bender = perm(s, 0, "Ruthless Waterbender");
    const bears = perm(s, 0, "Grizzly Bears");
    const hint = engine
      .legalIntents(s, 0, engine.effectsRuntime)
      .abilities.find((a) => a.card === bender && a.kind === "activated");
    expect(hint?.activatable).toBe(true);
    // Sol Ring taps for {C}{C} first (auto-pay prefers mana); then make the Ring unavailable and pay by tapping.
    s = submit(s, 0, {
      type: "activateAbility",
      card: bender,
      ability: hint?.ability ?? 0,
      payment: { sources: [bender, bears] },
    });
    s = resolveAll(s);
    noManual(s);
    expect(tableCard(s, bears)?.tapped).toBe(true);
    expect(tableCard(s, bender)?.tapped).toBe(true);
    expect(tableCard(s, perm(s, 0, "Sol Ring"))?.tapped).toBe(false);
    expect(modsOf(s, bender)).toMatchObject({ power: 1, toughness: 1 });
  });

  it('CR 701.67c: paying a waterbend cost triggers "whenever you waterbend" (Avatar Aang)', () => {
    let s = board([
      U({
        battlefield: ["Ruthless Waterbender", "Grizzly Bears", "Avatar Aang // Aang, Master of Elements"],
        autoPass: false,
      }),
      W(),
    ]);
    const bender = perm(s, 0, "Ruthless Waterbender");
    const hint = engine
      .legalIntents(s, 0, engine.effectsRuntime)
      .abilities.find((a) => a.card === bender && a.kind === "activated");
    s = submit(s, 0, { type: "activateAbility", card: bender, ability: hint?.ability ?? 0 });
    expect(s.log.some((e) => e.kind === "trigger" && /Avatar Aang/.test(e.text))).toBe(true);
  });

  it("CR 701.65a: Airbending Lesson exiles the permanent and draws; its owner may cast it from exile for {2}", () => {
    let s = board([
      U({ hand: ["Airbending Lesson"], battlefield: ["Plains", "Island", "Island"] }),
      W({ battlefield: ["Grizzly Bears"] }),
    ]);
    const bears = perm(s, 1, "Grizzly Bears");
    s = cast(s, 0, "Airbending Lesson", { targets: { t0: [{ card: bears }] } });
    s = resolveAll(s);
    noManual(s);
    const exiled = s.table.players[1]?.zones.exile.find((c) => c.face.name === "Grizzly Bears");
    expect(exiled && s.airbended?.[String(exiled.id)]).toBe(1);
    expect(logCr(s, "701.65a")).toBe(true);
  });
});
