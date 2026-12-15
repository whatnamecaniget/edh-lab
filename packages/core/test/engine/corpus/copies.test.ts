/**
 * T-182b corpus: copies of spells (CR 707.10): Twincast, Reverberate, Fork, Dualcaster Mage and storm (702.40a),
 * new targets (707.10c), a copy that leaves the stack (707.10a). Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import type { Decision, GameState } from "../../../src/engine/index.ts";
import {
  answer,
  board,
  cast,
  decision,
  gy,
  hand,
  life,
  noManual,
  pass,
  refusal,
  resolveAll,
  settleTriggers,
  stackNames,
  toPriority,
} from "./helpers.ts";

type Spec = Partial<Parameters<typeof board>[0][number]>;
const UR = (extra: Spec = {}) => ({ commander: "Kraum, Ludevic's Opus", basic: "Wastes", ...extra });
const U = (extra: Spec = {}) => ({ commander: "Thrasios, Triton Hero", basic: "Island", ...extra });
const G = (extra: Spec = {}) => ({ commander: "Kodama of the East Tree", basic: "Forest", ...extra });

const stackId = (s: GameState, name: string): string => {
  const o = [...(s.turn?.stack ?? [])].reverse().find((x) => x.name === name);
  if (!o) throw new Error(`${name} not on the stack: ${stackNames(s).join(", ")}`);
  return o.id;
};
const lands = ["Mountain", "Mountain", "Mountain", "Island", "Island", "Island"];

/** Seat 0 casts Lightning Bolt at seat 1, then a copy spell targeting it; both pass until the copy is made. */
function boltAndCopy(copier: string, seats = 2): GameState {
  const others = [U(), G(), U()].slice(0, seats - 1);
  let s = board([UR({ hand: ["Lightning Bolt", copier], battlefield: lands, autoPass: false }), ...others]);
  s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
  s = cast(s, 0, copier, { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
  // The copier resolves: the copy goes on the stack and its controller may choose new targets.
  for (let i = 0; i < 10 && s.decisions.length === 0 && stackNames(s).includes(copier); i++) s = pass(s);
  return s;
}

const copyDecision = (s: GameState): Decision => {
  const d = decision(s, "triggerTargets");
  expect(d.kind === "triggerTargets" && d.copy).toBe(true);
  return d;
};

describe("corpus: copies of spells", () => {
  it("CR 707.10, 707.10c: Twincast copies Lightning Bolt and the copy gets a new target", () => {
    let s = boltAndCopy("Twincast", 3);
    expect(stackNames(s)).toEqual(["Lightning Bolt", "Copy of Lightning Bolt"]);
    const d = copyDecision(s);
    expect(d.seat).toBe(0);
    s = answer(s, d, { targets: { t0: [{ player: 2 }] } });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(37);
    expect(life(s, 2)).toBe(37);
    noManual(s);
    // The copy ceased to exist: only the card goes to the graveyard (CR 707.10a).
    expect(gy(s, 0).filter((n) => n === "Lightning Bolt")).toHaveLength(1);
    expect(gy(s, 0)).toContain("Twincast");
  });

  it("CR 707.10c: the copy keeps the original's targets when they are kept", () => {
    let s = boltAndCopy("Reverberate");
    const d = copyDecision(s);
    s = answer(s, d, { targets: d.kind === "triggerTargets" ? (d.current ?? {}) : {} });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(34);
  });

  it("CR 707.10c: new targets for a copy must be legal", () => {
    const s = boltAndCopy("Twincast");
    const d = copyDecision(s);
    const r = refusal(s, d.seat, {
      type: "answerDecision",
      decision: d.id,
      answer: { targets: { t0: [{ player: 0 }, { player: 1 }] } },
    });
    expect(r.code).toBe("target");
  });

  it("CR 707.10, 707.9b: Fork's copy is red and resolves like the original", () => {
    let s = boltAndCopy("Fork");
    const d = copyDecision(s);
    const copy = s.stack[stackId(s, "Copy of Lightning Bolt")];
    expect(copy).toMatchObject({ copy: true, colours: "R", controller: 0 });
    s = answer(s, d, { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(34);
  });

  it("CR 707.10a, 701.6a: a countered copy ceases to exist; the original still resolves", () => {
    let s = board([
      UR({ hand: ["Lightning Bolt", "Twincast"], battlefield: lands, autoPass: false }),
      U({ hand: ["Counterspell"], battlefield: ["Island", "Island"], autoPass: false }),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = cast(s, 0, "Twincast", { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
    for (let i = 0; i < 10 && s.decisions.length === 0 && stackNames(s).includes("Twincast"); i++)
      s = pass(s);
    const d = copyDecision(s);
    s = answer(s, d, { targets: { t0: [{ player: 1 }] } });
    s = toPriority(s, 1);
    s = cast(s, 1, "Counterspell", { targets: { t0: [{ stack: stackId(s, "Copy of Lightning Bolt") }] } });
    s = resolveAll(s);
    expect(stackNames(s)).toEqual([]);
    expect(life(s, 1)).toBe(37);
    expect(gy(s, 0).filter((n) => n === "Lightning Bolt")).toHaveLength(1);
    expect(s.log.some((e) => e.cr === "707.10a")).toBe(true);
  });

  it("CR 707.10: Dualcaster Mage's enters trigger copies a spell", () => {
    let s = board([
      UR({ hand: ["Lightning Bolt", "Dualcaster Mage"], battlefield: lands, autoPass: false }),
      U({ autoPass: false }),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = cast(s, 0, "Dualcaster Mage");
    for (let i = 0; i < 10 && s.decisions.length === 0 && stackNames(s).includes("Dualcaster Mage"); i++)
      s = pass(s);
    s = settleTriggers(s, () => ({ t0: [{ stack: stackId(s, "Lightning Bolt") }] }));
    for (
      let i = 0;
      i < 10 && s.decisions.length === 0 && !stackNames(s).includes("Copy of Lightning Bolt");
      i++
    )
      s = pass(s);
    const d = copyDecision(s);
    s = answer(s, d, { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(34);
  });

  it("CR 702.40a: Grapeshot with two spells cast before it this turn is copied twice", () => {
    let s = board([
      UR({ hand: ["Shock", "Lightning Bolt", "Grapeshot"], battlefield: lands, autoPass: false }),
      U({ autoPass: false }),
    ]);
    s = cast(s, 0, "Shock", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    s = cast(s, 0, "Grapeshot", { targets: { t0: [{ player: 1 }] } });
    expect(stackNames(s)).toEqual(["Grapeshot", "Storm (Grapeshot)"]);
    for (let i = 0; i < 10 && s.decisions.length === 0 && stackNames(s).includes("Storm (Grapeshot)"); i++)
      s = pass(s);
    expect(stackNames(s)).toEqual(["Grapeshot", "Copy of Grapeshot", "Copy of Grapeshot"]);
    for (let i = 0; i < 2; i++) {
      const d = copyDecision(s);
      s = answer(s, d, { targets: { t0: [{ player: 1 }] } });
    }
    s = resolveAll(s);
    expect(life(s, 1)).toBe(40 - 2 - 3 - 3);
    expect(gy(s, 0).filter((n) => n === "Grapeshot")).toHaveLength(1);
  });

  it("CR 702.40a: storm with no spell cast before it makes no copies", () => {
    let s = board([UR({ hand: ["Grapeshot"], battlefield: lands, autoPass: false }), U({ autoPass: false })]);
    s = cast(s, 0, "Grapeshot", { targets: { t0: [{ player: 1 }] } });
    expect(stackNames(s)).toEqual(["Grapeshot"]);
    s = resolveAll(s);
    expect(life(s, 1)).toBe(39);
  });

  it("CR 707.10a, 701.6a: Disallow on a copy counters the copy, not the spell it copies", () => {
    let s = boardWithCounter("Disallow");
    s = cast(s, 1, "Disallow", { targets: { t0: [{ stack: stackId(s, "Copy of Lightning Bolt") }] } });
    s = resolveAll(s);
    expect(life(s, 1)).toBe(37);
    expect(gy(s, 0).filter((n) => n === "Lightning Bolt")).toHaveLength(1);
  });

  it("CR 707.10a, 118.12: Mana Leak on a copy: unpaid, the copy is countered (the resolution waits for the answer)", () => {
    let s = boardWithCounter("Mana Leak");
    s = cast(s, 1, "Mana Leak", { targets: { t0: [{ stack: stackId(s, "Copy of Lightning Bolt") }] } });
    for (let i = 0; i < 6 && s.decisions.length === 0; i++) s = pass(s);
    const d = decision(s, "effect");
    expect(d.seat).toBe(0);
    s = answer(s, d, { effect: { yes: false } });
    s = resolveAll(s);
    expect(stackNames(s)).toEqual([]);
    expect(life(s, 1)).toBe(37);
  });

  it("CR 101.2, 707.10: a copy of Dovin's Veto can't be countered either", () => {
    let s = board([
      UR({ hand: ["Lightning Bolt"], battlefield: lands, autoPass: false }),
      U({
        hand: ["Dovin's Veto", "Twincast"],
        battlefield: ["Island", "Island", "Island", "Plains"],
        autoPass: false,
      }),
      U({ hand: ["Counterspell"], battlefield: ["Island", "Island"], autoPass: false }),
    ]);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = toPriority(s, 1);
    s = cast(s, 1, "Dovin's Veto", { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
    s = cast(s, 1, "Twincast", { targets: { t0: [{ stack: stackId(s, "Dovin's Veto") }] } });
    for (let i = 0; i < 10 && s.decisions.length === 0 && stackNames(s).includes("Twincast"); i++)
      s = pass(s);
    s = answer(s, copyDecision(s), { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
    s = toPriority(s, 2);
    s = cast(s, 2, "Counterspell", { targets: { t0: [{ stack: stackId(s, "Copy of Dovin's Veto") }] } });
    s = pass(s);
    for (let i = 0; i < 4 && stackNames(s).includes("Counterspell"); i++) s = pass(s);
    expect(stackNames(s)).toContain("Copy of Dovin's Veto");
  });

  it("CR 707.10, 608.2: a copy whose resolution waits for a choice (Opt's scry) finishes with that choice", () => {
    let s = board([
      U({ hand: ["Opt", "Twincast"], battlefield: ["Island", "Island", "Island"], autoPass: false }),
      UR({ autoPass: false }),
    ]);
    s = cast(s, 0, "Opt");
    s = cast(s, 0, "Twincast", { targets: { t0: [{ stack: stackId(s, "Opt") }] } });
    let scries = 0;
    for (let i = 0; i < 20 && (stackNames(s).length > 0 || s.decisions.length > 0); i++) {
      const d = s.decisions[0];
      if (d?.kind === "effect") {
        const p = d.prompt;
        if (p.type === "scry") scries++;
        const pick = (p.candidates ?? p.cards ?? []).slice(0, p.min ?? 0);
        s = answer(s, d, { effect: { chosen: pick, top: pick } });
      } else if (d) throw new Error(`unexpected ${d.kind}: ${d.title}`);
      else s = pass(s);
    }
    noManual(s);
    // Two Opts (the copy, then the spell): each scries 1 and draws a card.
    expect(hand(s, 0)).toHaveLength(2);
    expect(scries).toBe(2);
    expect(s.log.some((e) => /NaN/.test(e.text))).toBe(false);
  });

  it("CR 702.40a: storm past the engine's limit makes the rest of the copies by hand, never silently", () => {
    let s = board([UR({ hand: ["Grapeshot"], battlefield: lands, autoPass: false }), U({ autoPass: false })]);
    const t = s.turn as NonNullable<GameState["turn"]>;
    s = { ...s, turn: { ...t, turn: { ...t.turn, spellsCast: { p0: 70 } } } };
    s = cast(s, 0, "Grapeshot", { targets: { t0: [{ player: 1 }] } });
    for (let i = 0; i < 10 && s.decisions.length === 0 && stackNames(s).includes("Storm (Grapeshot)"); i++)
      s = pass(s);
    expect(stackNames(s).filter((n) => n === "Copy of Grapeshot")).toHaveLength(60);
    const rest = s.decisions.find((d) => d.kind === "manual");
    expect(rest?.kind === "manual" && /10 more/.test(rest.text)).toBe(true);
  });
});

/** Ann's Bolt and a kept Twincast copy on the stack; Ben holds `counter` with three Islands and has priority. */
function boardWithCounter(counter: string): GameState {
  let s = board([
    UR({ hand: ["Lightning Bolt", "Twincast"], battlefield: lands, autoPass: false }),
    U({ hand: [counter], battlefield: ["Island", "Island", "Island"], autoPass: false }),
  ]);
  s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
  s = cast(s, 0, "Twincast", { targets: { t0: [{ stack: stackId(s, "Lightning Bolt") }] } });
  for (let i = 0; i < 10 && s.decisions.length === 0 && stackNames(s).includes("Twincast"); i++) s = pass(s);
  s = answer(s, copyDecision(s), { targets: { t0: [{ player: 1 }] } });
  return toPriority(s, 1);
}
