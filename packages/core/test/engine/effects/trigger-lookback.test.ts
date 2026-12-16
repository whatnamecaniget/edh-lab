/**
 * T-195 review round 3: two facts an unparsed trigger condition can't be sure of keep the reminder.
 * (1) CR 603.10a: a leaves-the-battlefield trigger looks back in time, so "enchanted permanent dies" sees the
 * Aura still attached to the permanent that died (the table has already detached it).
 * (2) The engine applies no type-changing effects (earthbend is resolved by hand), so a land with counters on it
 * may be a creature: "whenever you tap a creature for mana" keeps its reminder for it.
 * Through submit() with the effects runtime and real cards, in a 4-seat game, the trigger's controller in seat 0
 * and in seat 2.
 */
import { describe, expect, it } from "vitest";
import type { GameState } from "../../../src/engine/index.ts";
import type { TriggerEvent } from "../../../src/engine/runtime.ts";
import { game, id, passUntil, rig, runtime, seat, submit, toMainOf } from "./helpers.ts";

const GHOSTFORM = "Kaya's Ghostform";
const CUB = "Badgermole Cub";
const BEARS = "Grizzly Bears";
const BOLT = "Lightning Bolt";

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

/** The "check whether this triggers" reminders and triggers of `name` so far: [controller seat, text]. */
function reminders(s: GameState, name: string): [number, string][] {
  const onStack = (s.turn?.stack ?? [])
    .filter((x) => x.kind === "ability" && x.abilityKind === "triggered" && x.name === name)
    .map((x): [number, string] => [Number(x.controller.slice(1)), "stack"]);
  const open = s.decisions
    .filter((d) => d.kind === "manual")
    .map((d): [number, string] => [d.seat, d.kind === "manual" ? d.text : ""]);
  return [...onStack, ...open];
}

describe.each([0, 2])("T-195 review 3, the trigger's controller in seat %i", (h) => {
  const opp = (h + 1) % 4;

  function ghostform(active: number): GameState {
    const decks = [0, 1, 2, 3].map((i) =>
      i === h
        ? seat("Hal", "Krenko, Mob Boss", [GHOSTFORM, BEARS, BOLT], "Mountain")
        : i === opp
          ? seat("Opal", "Krenko, Mob Boss", [BOLT], "Mountain")
          : seat(`P${i}`, "Krenko, Mob Boss", [], "Forest"),
    );
    // The game starts in the turn of the player who casts the Bolt.
    let s = game(decks, 11, active);
    s = rig(s, h, "battlefield", [BEARS, GHOSTFORM, "Mountain"]);
    s = rig(s, h, "hand", [BOLT]);
    s = rig(s, opp, "battlefield", ["Mountain"]);
    s = rig(s, opp, "hand", [BOLT]);
    const bears = id(s, h, "battlefield", BEARS);
    s = change(s, h, GHOSTFORM, (c) => ({ ...c, attachedTo: bears }));
    s = toMainOf(s, active);
    for (const o of [0, 1, 2, 3]) if (o !== active) s = submit(s, o, { type: "setAutoPass", on: false });
    return s;
  }

  for (const [who, turn] of [
    ["its controller", "its controller's"],
    ["an opponent", "the opponent's"],
  ] as const)
    it(`CR 603.10a, 603.6c: Kaya's Ghostform reminds its controller when ${who} bolts the enchanted Bears in ${turn} turn`, () => {
      const caster = who === "its controller" ? h : opp;
      let s = ghostform(caster);
      s = submit(s, caster, {
        type: "castSpell",
        card: id(s, caster, "hand", BOLT),
        targets: { t0: [{ card: id(s, h, "battlefield", BEARS) }] },
      });
      s = passUntil(
        s,
        (x) =>
          x.decisions.length > 0 || reminders(x, GHOSTFORM).length > 0 || (x.turn?.stack.length ?? 0) === 0,
      );
      expect(s.table.players[h]?.zones.graveyard.map((c) => c.face.name)).toContain(BEARS);
      expect(reminders(s, GHOSTFORM).map(([seatNo]) => seatNo)).toEqual([h]);
    });

  it("CR 603.10a: the leaves event says what was attached to the permanent that left; a detached Aura it doesn't name stays silent, one it doesn't say about may be the host", () => {
    let s = ghostform(h);
    // Ghostform already detached (the table detaches it when its host leaves) and Bears gone: look-back only.
    s = change(s, h, GHOSTFORM, (c) => ({ ...c, attachedTo: null }));
    const aura = id(s, h, "battlefield", GHOSTFORM);
    const bears = s.table.players[h]?.zones.battlefield.find((c) => c.face.name === BEARS);
    if (!bears) throw new Error("no Bears");
    const died = (attached?: number[]): TriggerEvent => ({
      kind: "leaves",
      card: -1,
      controller: h,
      oracleId: bears.face.oracleId,
      to: "graveyard",
      dies: true,
      lki: bears,
      batch: [bears],
      ...(attached ? { attached } : {}),
    });
    const ghost = (e: TriggerEvent) => runtime.triggersFor(s, e).filter((t) => t.name === GHOSTFORM);
    expect(ghost(died([aura])).map((t) => t.controller)).toEqual([h]);
    expect(ghost(died([]))).toEqual([]);
    expect(ghost(died()).map((t) => t.controller)).toEqual([h]);
  });

  function cub(): GameState {
    const decks = [0, 1, 2, 3].map((i) =>
      i === h
        ? seat("Hal", "Krenko, Mob Boss", [CUB], "Forest")
        : seat(`P${i}`, "Krenko, Mob Boss", [], "Forest"),
    );
    let s = game(decks, 11, h);
    s = rig(s, h, "battlefield", [CUB, "Forest", "Forest"]);
    s = rig(s, opp, "battlefield", ["Forest"]);
    // The owner earthbent one Forest by hand (a 0/0 creature land with a +1/+1 counter): only the counter is
    // on the table.
    const earthbent = id(s, h, "battlefield", "Forest");
    const players = s.table.players.map((p, i) =>
      i !== h
        ? p
        : {
            ...p,
            zones: {
              ...p.zones,
              battlefield: p.zones.battlefield.map((c) =>
                c.id === earthbent ? { ...c, counters: { "+1/+1": 1 } } : c,
              ),
            },
          },
    );
    s = { ...s, table: { ...s.table, players } };
    s = toMainOf(s, h);
    for (const o of [0, 1, 2, 3]) if (o !== h) s = submit(s, o, { type: "setAutoPass", on: false });
    return s;
  }

  const forests = (s: GameState, who: number) =>
    (s.table.players[who]?.zones.battlefield ?? []).filter((c) => c.face.name === "Forest");

  it("CR 605.1b, 603.2: Badgermole Cub adds its additional {G} when its controller taps an earthbent Forest (a creature) for mana, no window", () => {
    // T-193 merged: earthbend records its animation, so the engine knows the land is a creature and the Cub's
    // trigger is parsed (an automated trigger, not a reminder); T-195's reminder remains for what the engine
    // can't know.
    let s = cub();
    const earthbent = forests(s, h).find((c) => (c.counters["+1/+1"] ?? 0) > 0);
    const key = String(earthbent?.id);
    const old = s.permanents[key];
    if (!old) throw new Error("the rigged Forest has no permanent record");
    s = {
      ...s,
      permanents: {
        ...s.permanents,
        [key]: {
          ...old,
          animations: [
            {
              types: ["Creature"],
              power: 0,
              toughness: 0,
              keywords: ["haste"],
              until: "leaves",
              turn: 1,
              tick: 1,
              source: "Earthbend 1",
            },
          ],
        },
      },
    };
    s = submit(s, h, { type: "activateAbility", card: earthbent?.id, ability: 0 });
    // A triggered mana ability resolves at once (CR 605.4a): the additional {G} is in the pool, no window.
    expect(reminders(s, CUB)).toEqual([]);
    expect(s.pools[h]?.units.map((u) => u.type)).toEqual(["G", "G"]);
  });

  it("CR 605.1b, 603.2: Badgermole Cub stays silent for its controller's plain Forest and for another player's Forest", () => {
    let s = cub();
    const plain = forests(s, h).find((c) => Object.keys(c.counters).length === 0);
    s = submit(s, h, { type: "activateAbility", card: plain?.id, ability: 0 });
    expect(reminders(s, CUB)).toEqual([]);
    // CR 605.3a: the opponent taps their own Forest: not "you tap".
    s = passUntil(s, (x) => x.turn?.priority === `p${opp}`);
    s = submit(s, opp, { type: "activateAbility", card: id(s, opp, "battlefield", "Forest"), ability: 0 });
    expect(reminders(s, CUB)).toEqual([]);
    expect(s.log.filter((e) => e.text === `${CUB} triggers.`)).toEqual([]);
  });
});
