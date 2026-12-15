/**
 * T-180 corpus: mana and costs (CR 106, 107.4, 118, 601.2f-h, 605). Real cards, the effects runtime.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import * as engine from "../../../src/engine/index.ts";
import {
  bf,
  board,
  cast,
  castIntent,
  decision,
  gy,
  life,
  manuals,
  perm,
  refusal,
  resolveAll,
  runtime,
  submit,
  tableCard,
  toStep,
  tryIntent,
} from "./helpers.ts";

const pool = (s: GameState, seat: number): string => engine.viewForSeat(s, seat).pools[seat] ?? "";
const hint = (s: GameState, seat: number, name: string) =>
  engine.legalIntents(s, seat, runtime).casts.find((c) => c.name === name);
const R = (extra: object = {}) => ({ commander: "Krenko, Mob Boss", basic: "Mountain", ...extra });
const U = (extra: object = {}) => ({ commander: "Thrasios, Triton Hero", basic: "Island", ...extra });

describe("corpus: mana", () => {
  it("CR 605.1a, 106.1: a filter land (Mystic Gate) turns {W/U} into two coloured mana", () => {
    let s = board([
      { commander: "Sigarda, Host of Herons", basic: "Plains", battlefield: ["Mystic Gate", "Plains"] },
      R(),
    ]);
    s = submit(s, 0, {
      type: "activateAbility",
      card: perm(s, 0, "Mystic Gate"),
      ability: 1,
      mana: ["W", "W"],
    });
    expect(pool(s, 0)).toBe("{W}{W}");
    expect(tableCard(s, perm(s, 0, "Plains"))?.tapped).toBe(true);
  });

  it("CR 111.10a, 605.1a: Treasure: Strike It Rich makes one; it's sacrificed for mana to cast Lightning Bolt", () => {
    let s = board([R({ hand: ["Strike It Rich", "Lightning Bolt"], battlefield: ["Mountain"] }), U()]);
    s = cast(s, 0, "Strike It Rich");
    s = resolveAll(s);
    expect(bf(s, 0)).toContain("Treasure");
    expect(hint(s, 0, "Lightning Bolt")?.castable).toBe(true);
    s = cast(s, 0, "Lightning Bolt", { targets: { t0: [{ player: 1 }] } });
    s = resolveAll(s);
    expect(bf(s, 0)).not.toContain("Treasure");
    expect(life(s, 1)).toBe(37);
  });

  it("CR 903.4: Arcane Signet makes only colours in its controller's commander identity", () => {
    let s = board([R({ battlefield: ["Arcane Signet"] }), U()]);
    s = submit(s, 0, { type: "activateAbility", card: perm(s, 0, "Arcane Signet"), ability: 0 });
    expect(pool(s, 0)).toBe("{R}");
  });

  it("CR 107.4f, 119.4: Phyrexian mana can be paid with 2 life (Gitaxian Probe with no blue source)", () => {
    let s = board([R({ hand: ["Gitaxian Probe"] }), U()]);
    expect(hint(s, 0, "Gitaxian Probe")?.castable).toBe(true);
    s = cast(s, 0, "Gitaxian Probe", { targets: { t0: [{ player: 1 }] } });
    expect(life(s, 0)).toBe(38);
  });

  it("CR 107.4f: Dismember paid {1} and 4 life gives -5/-5", () => {
    let s = board([
      R({ hand: ["Dismember"], battlefield: ["Mountain"] }),
      U({ battlefield: ["Kalonian Tusker"] }),
    ]);
    s = cast(s, 0, "Dismember", { targets: { t0: [{ card: perm(s, 1, "Kalonian Tusker") }] } });
    expect(life(s, 0)).toBe(36);
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Kalonian Tusker");
  });

  it("CR 107.3, 601.2b: X spells: Blaze with X=3 deals 3 and taps four lands", () => {
    let s = board([
      R({ hand: ["Blaze"], battlefield: ["Mountain", "Mountain", "Mountain", "Mountain", "Mountain"] }),
      U(),
    ]);
    s = cast(s, 0, "Blaze", { x: 3, targets: { t0: [{ player: 1 }] } });
    expect(s.table.players[0]?.zones.battlefield.filter((c) => c.tapped)).toHaveLength(4);
    s = resolveAll(s);
    expect(life(s, 1)).toBe(37);
  });

  it("CR 107.3: an X too big for the mana available is refused", () => {
    const s = board([R({ hand: ["Blaze"], battlefield: ["Mountain", "Mountain"] }), U()]);
    expect(refusal(s, 0, castIntent(s, 0, "Blaze", { x: 5, targets: { t0: [{ player: 1 }] } })).code).toBe(
      "cost",
    );
  });

  it("CR 702.51a: convoke isn't paid by the engine: the creatures can't silently pay (Chord of Calling)", () => {
    const s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        hand: ["Chord of Calling"],
        battlefield: ["Forest", "Llanowar Elves", "Grizzly Bears", "Elvish Mystic"],
      },
      R(),
    ]);
    const r = tryIntent(s, 0, castIntent(s, 0, "Chord of Calling", { x: 1 }));
    // Either refused (cost) or a manual cost window: never cast with the creatures untapped and the cost unpaid.
    if (r.ok) {
      const tapped = r.state.table.players[0]?.zones.battlefield.filter((c) => c.tapped).length ?? 0;
      expect(tapped >= 4 || manuals(r.state).some((d) => d.kind === "manual" && d.reason === "cost")).toBe(
        true,
      );
    } else expect(r.error.code).toBe("cost");
  });

  it("CR 702.66a: delve isn't paid by the engine: Treasure Cruise needs its full cost or a manual cost window", () => {
    const s = board([
      U({
        hand: ["Treasure Cruise"],
        battlefield: ["Island", "Island", "Island"],
        graveyard: ["Opt", "Ponder", "Brainstorm", "Divination", "Negate"],
      }),
      R(),
    ]);
    const r = tryIntent(s, 0, castIntent(s, 0, "Treasure Cruise"));
    if (r.ok) expect(manuals(r.state).some((d) => d.kind === "manual" && d.reason === "cost")).toBe(true);
    else expect(r.error.code).toBe("cost");
  });

  it("CR 500.5, 106.4: unused mana empties at the end of the step", () => {
    let s = board([R({ battlefield: ["Mountain"] }), U()]);
    s = submit(s, 0, { type: "activateAbility", card: perm(s, 0, "Mountain"), ability: 0 });
    expect(pool(s, 0)).toBe("{R}");
    s = submit(s, 0, { type: "passPriority" });
    s = toStep(s, "end");
    expect(pool(s, 0)).toBe("");
  });

  it("CR 106.1b, 601.2h: colourless mana from Sol Ring can't pay a coloured cost", () => {
    const s = board([R({ hand: ["Lightning Bolt"], battlefield: ["Sol Ring"] }), U()]);
    expect(hint(s, 0, "Lightning Bolt")?.castable).toBe(false);
  });

  it("CR 302.6: a summoning-sick Birds of Paradise can't tap for mana; one that has been there can", () => {
    let s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        hand: ["Birds of Paradise"],
        battlefield: ["Forest", "Llanowar Elves"],
        autoPass: false,
      },
      R(),
    ]);
    s = submit(s, 0, {
      ...castIntent(s, 0, "Birds of Paradise"),
      payment: { sources: [perm(s, 0, "Forest")] },
    });
    s = resolveAll(s);
    expect(
      refusal(s, 0, {
        type: "activateAbility",
        card: perm(s, 0, "Birds of Paradise"),
        ability: 0,
        mana: ["G"],
      }).code,
    ).toBe("cost");
    s = submit(s, 0, { type: "activateAbility", card: perm(s, 0, "Llanowar Elves"), ability: 0 });
    expect(pool(s, 0)).toBe("{G}");
  });

  it("CR 106.6, 605.3b: Dark Ritual's {B}{B}{B} goes to the pool and pays for the next spell", () => {
    let s = board([
      {
        commander: "Meren of Clan Nel Toth",
        basic: "Swamp",
        hand: ["Dark Ritual", "Murder"],
        battlefield: ["Swamp"],
        autoPass: false,
      },
      R({ battlefield: ["Grizzly Bears"] }),
    ]);
    s = cast(s, 0, "Dark Ritual");
    s = resolveAll(s);
    expect(pool(s, 0)).toBe("{B}{B}{B}");
    s = cast(s, 0, "Murder", { targets: { t0: [{ card: perm(s, 1, "Grizzly Bears") }] } });
    s = resolveAll(s);
    expect(gy(s, 1)).toContain("Grizzly Bears");
  });

  it("CR 502.3: Basalt Monolith doesn't untap during its controller's untap step", () => {
    let s = board([R({ battlefield: ["Basalt Monolith"] }), U()]);
    s = submit(s, 0, { type: "activateAbility", card: perm(s, 0, "Basalt Monolith"), ability: 0 });
    expect(pool(s, 0)).toBe("{C}{C}{C}");
    s = submit(s, 0, { type: "passPriority" });
    s = toStep(s, "upkeep", 0);
    expect(s.turn?.turn.number).toBeGreaterThan(1);
    expect(tableCard(s, perm(s, 0, "Basalt Monolith"))?.tapped).toBe(true);
  });

  it("CR 601.2f: Thalia's tax applies to noncreature spells only (Bolt costs {1}{R}, Bears don't change)", () => {
    const s = board([
      {
        commander: "Kodama of the East Tree",
        basic: "Forest",
        hand: ["Lightning Bolt", "Grizzly Bears"],
        battlefield: ["Mountain", "Forest"],
      },
      {
        commander: "Thalia, Guardian of Thraben",
        basic: "Plains",
        battlefield: ["Thalia, Guardian of Thraben"],
      },
    ]);
    expect(hint(s, 0, "Lightning Bolt")?.cost).toBe("{1}{R}");
    expect(hint(s, 0, "Grizzly Bears")?.cost).toBe("{1}{G}");
  });

  it("CR 605.1a, 111.10a: Lotus Petal is sacrificed for one mana of any colour", () => {
    let s = board([R({ battlefield: ["Lotus Petal"] }), U()]);
    s = submit(s, 0, { type: "activateAbility", card: perm(s, 0, "Lotus Petal"), ability: 0, mana: ["U"] });
    expect(pool(s, 0)).toBe("{U}");
    expect(gy(s, 0)).toContain("Lotus Petal");
  });

  it("CR 500.5: floating mana with nothing to spend it on doesn't stop auto-pass (no stop at every priority)", () => {
    let s = board([R({ battlefield: ["Mountain"], autoPass: false }), U()]);
    // Ann holds priority once, then turns auto-pass on: she has priority and nothing to do.
    s = submit(s, 0, { type: "holdPriority" });
    s = submit(s, 0, { type: "setAutoPass", on: true });
    expect(s.turn?.priority).toBe("p0");
    expect(engine.legalIntents(s, 0, runtime).lands).toEqual([]);
    s = submit(s, 0, { type: "activateAbility", card: perm(s, 0, "Mountain"), ability: 0 });
    // Nothing castable: auto-pass goes on and the mana empties with the step.
    expect(s.turn?.turn.active).not.toBe("p0");
    expect(pool(s, 0)).toBe("");
  });
});
void decision;
