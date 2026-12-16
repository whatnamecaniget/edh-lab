/**
 * T-199, CR 603.10a: "whenever equipped/enchanted creature dies" looks back in time. The table has already
 * detached the Aura or Equipment when the creature left, so the parsed trigger reads the leaves event's record of
 * what was attached to it. Real cards through submit() with the effects runtime, 4 seats, the trigger's
 * controller in seat 0 and in seat 2, in its own turn and in an opponent's.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import { game, id, passUntil, rig, seat, submit, toMainOf } from "./helpers.ts";

const BEARS = "Grizzly Bears";
const BOLT = "Lightning Bolt";
const CLAMP = "Skullclamp";
const FINGERS = "Sticky Fingers";
const GIFT = "Gift of Immortality";

type Zones = GameState["table"]["players"][number]["zones"];
type Card = Zones["battlefield"][number];

/** Test-only: rewrites one battlefield card of a seat. */
function change(s: GameState, who: number, name: string, f: (c: Card) => Card): GameState {
  const target = id(s, who, "battlefield", name);
  const players = s.table.players.map((p, i) =>
    i !== who
      ? p
      : {
          ...p,
          zones: { ...p.zones, battlefield: p.zones.battlefield.map((c) => (c.id === target ? f(c) : c)) },
        },
  );
  return { ...s, table: { ...s.table, players } };
}

const handSize = (s: GameState, who: number): number => s.table.players[who]?.zones.hand.length ?? 0;
const names = (s: GameState, who: number, zone: keyof Zones): string[] =>
  (s.table.players[who]?.zones[zone] ?? []).map((c) => c.face.name);
/** Triggered abilities of `name` on the stack, by controller seat. */
const onStack = (s: GameState, name: string): number[] =>
  (s.turn?.stack ?? [])
    .filter((x) => x.kind === "ability" && x.abilityKind === "triggered" && x.name === name)
    .map((x) => Number(x.controller.slice(1)));

describe.each([0, 2])("T-199, the attachment's controller in seat %i", (h) => {
  const opp = (h + 1) % 4;

  /**
   * `h` has Grizzly Bears with `attachment` on it; `opp` has a Bolt and, when `rival`, its own Bears wearing
   * its own copy of the attachment. The game is in `active`'s main phase.
   */
  function board(attachment: string, active: number, rival = false): GameState {
    const decks = [0, 1, 2, 3].map((i) =>
      i === h
        ? seat("Hal", "Krenko, Mob Boss", [attachment, BEARS, BOLT], "Mountain")
        : i === opp
          ? seat("Opal", "Krenko, Mob Boss", [BOLT, ...(rival ? [attachment, BEARS] : [])], "Mountain")
          : seat(`P${i}`, "Krenko, Mob Boss", [], "Forest"),
    );
    let s = game(decks, 11, active);
    s = rig(s, h, "battlefield", [BEARS, attachment, "Mountain"]);
    s = rig(s, h, "hand", [BOLT]);
    s = rig(s, opp, "battlefield", rival ? [BEARS, attachment, "Mountain"] : ["Mountain"]);
    s = rig(s, opp, "hand", [BOLT]);
    const bears = id(s, h, "battlefield", BEARS);
    s = change(s, h, attachment, (c) => ({ ...c, attachedTo: bears }));
    if (rival) {
      const theirs = id(s, opp, "battlefield", BEARS);
      s = change(s, opp, attachment, (c) => ({ ...c, attachedTo: theirs }));
    }
    s = toMainOf(s, active);
    for (const o of [0, 1, 2, 3]) if (o !== active) s = submit(s, o, { type: "setAutoPass", on: false });
    return s;
  }

  /** `caster` bolts `h`'s Bears; returns the state right after the Bolt resolved, and when the stack is empty. */
  function boltBears(s0: GameState, caster: number): { died: GameState; done: GameState } {
    let s = submit(s0, caster, {
      type: "castSpell",
      card: id(s0, caster, "hand", BOLT),
      targets: { t0: [{ card: id(s0, h, "battlefield", BEARS) }] },
    });
    const died = passUntil(s, (x) => names(x, h, "graveyard").includes(BEARS) || x.decisions.length > 0);
    s = passUntil(died, (x) => x.decisions.length > 0 || (x.turn?.stack.length ?? 0) === 0);
    return { died, done: s };
  }

  for (const [who, turn] of [
    ["its controller", "its controller's"],
    ["an opponent", "the opponent's"],
  ] as const) {
    const caster = who === "its controller" ? h : opp;

    it(`CR 603.10a: Skullclamp draws two when ${who} bolts the equipped creature in ${turn} turn`, () => {
      const s0 = board(CLAMP, caster);
      const before = handSize(s0, h) - (caster === h ? 1 : 0);
      const { died, done } = boltBears(s0, caster);
      expect(names(died, h, "graveyard")).toContain(BEARS);
      expect(onStack(died, CLAMP)).toEqual([h]);
      expect(done.decisions).toEqual([]);
      expect(handSize(done, h)).toBe(before + 2);
      expect(names(done, h, "battlefield")).toContain(CLAMP);
    });

    it(`CR 603.10a: Sticky Fingers draws a card when ${who} bolts the enchanted creature in ${turn} turn`, () => {
      const s0 = board(FINGERS, caster);
      const before = handSize(s0, h) - (caster === h ? 1 : 0);
      const { died, done } = boltBears(s0, caster);
      expect(names(died, h, "graveyard")).toEqual(expect.arrayContaining([BEARS, FINGERS]));
      expect(onStack(died, FINGERS)).toEqual([h]);
      expect(done.decisions).toEqual([]);
      expect(handSize(done, h)).toBe(before + 1);
    });

    it(`CR 603.10a: Gift of Immortality triggers when ${who} bolts the enchanted creature in ${turn} turn`, () => {
      const s0 = board(GIFT, caster);
      const { died, done } = boltBears(s0, caster);
      expect(names(died, h, "graveyard")).toEqual(expect.arrayContaining([BEARS, GIFT]));
      expect(onStack(died, GIFT)).toEqual([h]);
      // The engine resolves an ability with a delayed trigger by hand (CR 603.7): its controller gets the window.
      expect(done.decisions.map((d) => [d.kind, d.seat, d.kind === "manual" ? d.title : ""])).toEqual([
        ["manual", h, `Resolve by hand: ${GIFT}`],
      ]);
    });

    it(`CR 603.10a: another player's Skullclamp doesn't trigger when ${who} bolts a creature it isn't on in ${turn} turn`, () => {
      const s0 = board(CLAMP, caster, true);
      const before = handSize(s0, opp) - (caster === opp ? 1 : 0);
      const { died, done } = boltBears(s0, caster);
      expect(names(died, h, "graveyard")).toContain(BEARS);
      expect(onStack(died, CLAMP)).toEqual([h]);
      expect(handSize(done, opp)).toBe(before);
      expect(names(done, opp, "battlefield")).toEqual(expect.arrayContaining([BEARS, CLAMP]));
    });
  }
});
