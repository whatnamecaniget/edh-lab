/**
 * T-195: who triggers, by template. Every trigger template below sits on a probe permanent of each of the four
 * players; for every active player (A), every player the event is about (E) and every probe controller (S), the
 * runtime's triggersFor must trigger exactly the probes whose words fit (once), and a template the parser can't
 * read becomes a "check whether this triggers" reminder only when the words it can read don't rule it out.
 * A probe is Grizzly Bears with another name and text, so the parser and runtime see ordinary oracle text.
 */
import { describe, expect, it } from "vitest";
import type { CompactCard } from "../../../src/card.ts";
import type { GameState, TriggerEvent } from "../../../src/engine/index.ts";
import * as fx from "../../../src/rules/effects/index.ts";
import { card, game, id, passUntil, rig, runtime, submit, toMainOf } from "./helpers.ts";

/** What an event is: the trigger controller S, the event's player E, the active player A, the damaged player V. */
interface Who {
  readonly s: number;
  readonly e: number;
  readonly a: number;
  readonly v: number;
}
type Outcome = 0 | 1 | "check";
/** "maybe": the runtime can't prove it didn't trigger, so a reminder or nothing are both acceptable. */
type Want = Outcome | "maybe";
type On =
  | "enters"
  | "played"
  | "leaves"
  | "dies"
  | "cast"
  | "draw"
  | "life"
  | "upkeep"
  | "attacks"
  | "damage";

interface Template {
  readonly text: string;
  readonly on: On;
  /** The probe itself is the event's object (When ~ enters / dies / attacks). */
  readonly self?: boolean;
  /** The parser is expected to leave the condition Manual (the reminder path). */
  readonly manual?: boolean;
  readonly expect: (w: Who) => Want;
}

const yes = (b: boolean): Outcome => (b ? 1 : 0);
const check = (b: boolean): Outcome => (b ? "check" : 0);

const TEMPLATES: readonly Template[] = [
  // enters (a land of E enters)
  {
    text: "Whenever a land you control enters, you gain 1 life.",
    on: "enters",
    expect: (w) => yes(w.e === w.s),
  },
  {
    text: "Whenever a land an opponent controls enters, you gain 1 life.",
    on: "enters",
    expect: (w) => yes(w.e !== w.s),
  },
  { text: "Whenever a land enters, you gain 1 life.", on: "enters", expect: () => 1 },
  {
    text: "Whenever a land you control enters during your turn, you gain 1 life.",
    on: "enters",
    expect: (w) => yes(w.e === w.s && w.a === w.s),
  },
  {
    text: "Whenever a land you don't control enters during an opponent's turn, you gain 1 life.",
    on: "enters",
    expect: (w) => yes(w.e !== w.s && w.a !== w.s),
  },
  { text: "When ~ enters, you gain 1 life.", on: "enters", self: true, expect: (w) => yes(w.e === w.s) },
  // a land played (the parser reads it; the runtime has no event for it: a reminder for the right players only)
  {
    text: "Whenever an opponent plays a land, you gain 1 life.",
    on: "played",
    expect: (w) => check(w.e !== w.s),
  },
  { text: "Whenever you play a land, you gain 1 life.", on: "played", expect: (w) => check(w.e === w.s) },
  // leaves (a land of E goes to the graveyard)
  {
    text: "Whenever another permanent you control leaves the battlefield during your turn, you gain 1 life.",
    on: "leaves",
    expect: (w) => yes(w.e === w.s && w.a === w.s),
  },
  {
    text: "Whenever another permanent you control leaves the battlefield during an opponent's turn, you gain 1 life.",
    on: "leaves",
    expect: (w) => yes(w.e === w.s && w.a !== w.s),
  },
  {
    text: "Whenever a permanent an opponent controls leaves the battlefield, you gain 1 life.",
    on: "leaves",
    expect: (w) => yes(w.e !== w.s),
  },
  {
    text: "Whenever another permanent leaves the battlefield, you gain 1 life.",
    on: "leaves",
    expect: () => 1,
  },
  // dies (a creature of E)
  {
    text: "Whenever a creature you control dies, you gain 1 life.",
    on: "dies",
    expect: (w) => yes(w.e === w.s),
  },
  {
    text: "Whenever a creature an opponent controls dies, you gain 1 life.",
    on: "dies",
    expect: (w) => yes(w.e !== w.s),
  },
  {
    text: "Whenever a creature you don't control dies, you gain 1 life.",
    on: "dies",
    expect: (w) => yes(w.e !== w.s),
  },
  { text: "Whenever another creature dies, you gain 1 life.", on: "dies", expect: () => 1 },
  { text: "When ~ dies, you gain 1 life.", on: "dies", self: true, expect: (w) => yes(w.e === w.s) },
  // cast (E casts Opt in A's turn)
  { text: "Whenever you cast a spell, you gain 1 life.", on: "cast", expect: (w) => yes(w.e === w.s) },
  {
    text: "Whenever an opponent casts a spell, you gain 1 life.",
    on: "cast",
    expect: (w) => yes(w.e !== w.s),
  },
  {
    text: "Whenever another player casts a spell, you gain 1 life.",
    on: "cast",
    expect: (w) => yes(w.e !== w.s),
  },
  { text: "Whenever a player casts a spell, you gain 1 life.", on: "cast", expect: () => 1 },
  {
    text: "Whenever you cast a spell during an opponent's turn, you gain 1 life.",
    on: "cast",
    expect: (w) => yes(w.e === w.s && w.a !== w.s),
  },
  {
    text: "Whenever an opponent casts a spell during your turn, you gain 1 life.",
    on: "cast",
    expect: (w) => yes(w.e !== w.s && w.a === w.s),
  },
  // draw, gain life
  { text: "Whenever you draw a card, you gain 1 life.", on: "draw", expect: (w) => yes(w.e === w.s) },
  {
    text: "Whenever an opponent draws a card, you gain 1 life.",
    on: "draw",
    expect: (w) => yes(w.e !== w.s),
  },
  { text: "Whenever a player draws a card, you gain 1 life.", on: "draw", expect: () => 1 },
  { text: "Whenever you gain life, you draw a card.", on: "life", expect: (w) => yes(w.e === w.s) },
  { text: "Whenever an opponent gains life, you gain 1 life.", on: "life", expect: (w) => yes(w.e !== w.s) },
  // steps (A's upkeep)
  {
    text: "At the beginning of your upkeep, you gain 1 life.",
    on: "upkeep",
    expect: (w) => yes(w.a === w.s),
  },
  {
    text: "At the beginning of each opponent's upkeep, you gain 1 life.",
    on: "upkeep",
    expect: (w) => yes(w.a !== w.s),
  },
  { text: "At the beginning of each upkeep, you gain 1 life.", on: "upkeep", expect: () => 1 },
  // attacks (a creature of E attacks)
  {
    text: "Whenever a creature you control attacks, you gain 1 life.",
    on: "attacks",
    expect: (w) => yes(w.e === w.s),
  },
  {
    text: "Whenever a creature an opponent controls attacks, you gain 1 life.",
    on: "attacks",
    expect: (w) => yes(w.e !== w.s),
  },
  {
    text: "Whenever ~ attacks, you gain 1 life.",
    on: "attacks",
    self: true,
    expect: (w) => yes(w.e === w.s),
  },
  // combat damage (a creature of E deals combat damage to player V)
  {
    text: "Whenever a creature deals combat damage to one of your opponents, you gain 1 life.",
    on: "damage",
    expect: (w) => yes(w.v !== w.s),
  },
  {
    text: "Whenever a creature you control deals combat damage to a player, you gain 1 life.",
    on: "damage",
    expect: (w) => yes(w.e === w.s),
  },
  // T-195 review: shapes a word check must not silence (CR 603.2): the other object, the attacked player, the
  // player dealt damage; "~ and at least one other creature attack" is about the source itself.
  {
    text: "Whenever ~ or another creature you control with toughness greater than its power enters, you gain 1 life.",
    on: "enters",
    manual: true,
    expect: (w) => check(w.e === w.s),
  },
  {
    text: "Whenever ~ or another creature you control with toughness greater than its power enters, you gain 1 life.",
    on: "enters",
    self: true,
    manual: true,
    expect: (w) => check(w.e === w.s),
  },
  // T-183b: read since (CR 508.3a): the attacked player decides, automated.
  {
    text: "Whenever a creature attacks you or a planeswalker you control, you gain 1 life.",
    on: "attacks",
    expect: (w) => yes(w.v === w.s),
  },
  {
    text: "Whenever you're dealt combat damage, you gain 1 life.",
    on: "damage",
    manual: true,
    expect: (w) => (w.v === w.s ? "check" : "maybe"),
  },
  // T-183b: read since (CR 508.1): the probe attacks alone here, so it never triggers.
  {
    text: "Whenever ~ and at least one other creature attack, you gain 1 life.",
    on: "attacks",
    expect: () => 0,
  },
  {
    text: "Whenever ~ and at least one other creature attack, you gain 1 life.",
    on: "attacks",
    self: true,
    expect: () => 0,
  },
  // unparsed conditions: a reminder only when the words the runtime can read allow it
  {
    text: "Whenever another permanent you control leaves the battlefield during combat, you gain 1 life.",
    on: "leaves",
    manual: true,
    expect: (w) => check(w.e === w.s),
  },
  // T-197: the zone a spell was cast from is read (CR 601.2a): the matrix casts Opt from the hand, so "from your
  // graveyard" never triggers and never reminds; "from your hand" triggers by itself.
  {
    text: "Whenever you cast a spell from your graveyard during an opponent's turn, you gain 1 life.",
    on: "cast",
    expect: () => 0,
  },
  {
    text: "Whenever you cast a spell from your hand during an opponent's turn, you gain 1 life.",
    on: "cast",
    expect: (w) => yes(w.e === w.s && w.a !== w.s),
  },
  {
    text: "Whenever an opponent casts a spell that targets you during your turn, you gain 1 life.",
    on: "cast",
    manual: true,
    expect: (w) => check(w.e !== w.s && w.a === w.s),
  },
  // T-195 review round 2: conditions read clause by clause (CR 603.1: one ability, several trigger events); the
  // words of one clause don't decide another clause's event, and "you or an opponent" is everyone.
  {
    text: "Whenever you or an opponent casts a spell, you gain 1 life.",
    on: "cast",
    manual: true,
    expect: () => "check",
  },
  {
    text: "Whenever an opponent casts a spell and whenever a creature you control dies, you gain 1 life.",
    on: "cast",
    manual: true,
    expect: (w) => check(w.e !== w.s),
  },
  {
    text: "Whenever an opponent casts a spell and whenever a creature you control dies, you gain 1 life.",
    on: "dies",
    manual: true,
    expect: (w) => check(w.e === w.s),
  },
  {
    text: "Whenever an opponent casts a spell during your turn and when ~ dies, you gain 1 life.",
    on: "cast",
    manual: true,
    expect: (w) => check(w.e !== w.s && w.a === w.s),
  },
  {
    text: "Whenever an opponent casts a spell during your turn and when ~ dies, you gain 1 life.",
    on: "dies",
    manual: true,
    expect: () => 0,
  },
  {
    text: "Whenever an opponent casts a spell during your turn and when ~ dies, you gain 1 life.",
    on: "dies",
    self: true,
    manual: true,
    expect: (w) => check(w.e === w.s),
  },
  // "you attack" is the attacking player (CR 508.1); "~" is the source (a reminder for no other object).
  // T-183b: read since (CR 508.3e).
  {
    text: "Whenever you attack a player, you gain 1 life.",
    on: "attacks",
    expect: (w) => yes(w.e === w.s),
  },
  { text: "When ~ dies during combat, you gain 1 life.", on: "dies", manual: true, expect: () => 0 },
  {
    text: "When ~ dies during combat, you gain 1 life.",
    on: "dies",
    self: true,
    manual: true,
    expect: (w) => check(w.e === w.s),
  },
  {
    text: "When ~ enters and at the beginning of your upkeep, you gain 1 life.",
    on: "upkeep",
    manual: true,
    expect: (w) => check(w.a === w.s),
  },
  {
    text: "When ~ enters and at the beginning of your upkeep, you gain 1 life.",
    on: "enters",
    manual: true,
    expect: () => 0,
  },
  // parsed filters still apply (Opt is neither historic nor mana value 5)
  {
    text: "Whenever an opponent casts a historic spell during your turn, you gain 1 life.",
    on: "cast",
    expect: () => 0,
  },
  {
    text: "Whenever you cast a spell with mana value 5 or greater during an opponent's turn, you gain 1 life.",
    on: "cast",
    expect: () => 0,
  },
];

const NAMES = TEMPLATES.map((_, i) => `Probe ${String(i).padStart(2, "0")}`);
const BEARS = card("Grizzly Bears");
const PROBES: CompactCard[] = TEMPLATES.map((t, i) => ({
  ...BEARS,
  oid: `00000000-0000-4000-8000-${String(195_000_000 + i).padStart(12, "0")}`,
  name: NAMES[i] as string,
  text: t.text.replace(/~/g, NAMES[i] as string),
}));

function seatInput(n: number) {
  const list: CompactCard[] = [...PROBES, card("Grizzly Bears"), card("Forest"), card("Opt"), card("Island")];
  while (list.length < 99) list.push(card("Island"));
  return {
    name: `P${n}`,
    commanders: [{ card: card("Krenko, Mob Boss") }],
    cards: list.map((c) => ({ card: c })),
  };
}

/** A game in A's first main phase: every player has every probe, Grizzly Bears, a Forest and an Island. */
function board(a: number): GameState {
  let s = game([0, 1, 2, 3].map(seatInput), 11, a);
  for (const p of [0, 1, 2, 3]) {
    s = rig(s, p, "battlefield", [...NAMES, "Grizzly Bears", "Forest", "Island"]);
    if (!s.table.players[p]?.zones.hand.some((c) => c.face.name === "Opt")) s = rig(s, p, "hand", ["Opt"]);
  }
  s = toMainOf(s, a);
  for (const p of [0, 1, 2, 3]) if (p !== a) s = submit(s, p, { type: "setAutoPass", on: false });
  return s;
}

const lki = (s: GameState, p: number, name: string) =>
  s.table.players[p]?.zones.battlefield.find((c) => c.face.name === name) as NonNullable<
    ReturnType<typeof s.table.players.find>
  >["zones"]["battlefield"][number];

/** The state the event happens in: a permanent that leaves is in the graveyard by then (CR 603.10a). */
function stateFor(s: GameState, on: On, e: number, self?: string): GameState {
  if (on === "leaves") return rig(s, e, "graveyard", [self ?? "Forest"]);
  if (on === "dies") return rig(s, e, "graveyard", [self ?? "Grizzly Bears"]);
  return s;
}

/** The event of kind `on` about player e (and the probe `self` when the template is about itself). */
function eventFor(s: GameState, on: On, e: number, a: number, self?: string): TriggerEvent {
  const obj = (name: string) => id(s, e, "battlefield", self ?? name);
  switch (on) {
    case "enters":
      return { kind: "enters", card: obj("Forest"), controller: e, land: false };
    case "played":
      return { kind: "enters", card: obj("Forest"), controller: e, land: true };
    case "leaves": {
      const c = lki(s, e, self ?? "Forest");
      return {
        kind: "leaves",
        card: -1,
        controller: e,
        oracleId: c.face.oracleId,
        to: "graveyard",
        dies: false,
        lki: c,
        batch: [c],
      };
    }
    case "dies": {
      const c = lki(s, e, self ?? "Grizzly Bears");
      return {
        kind: "leaves",
        card: -1,
        controller: e,
        oracleId: c.face.oracleId,
        to: "graveyard",
        dies: true,
        lki: c,
        batch: [c],
      };
    }
    case "draw":
      return { kind: "draw", player: e, count: 1 };
    case "life":
      return { kind: "life", player: e, delta: 2 };
    case "upkeep":
      return { kind: "step", step: "upkeep", active: a };
    case "attacks":
      return { kind: "attacks", card: obj("Grizzly Bears"), controller: e, defender: (e + 1) % 4 };
    case "damage":
      return {
        kind: "combatDamage",
        source: obj("Grizzly Bears"),
        controller: e,
        player: (e + 1) % 4,
        amount: 2,
      };
    case "cast":
      throw new Error("cast events come from a real cast");
  }
}

/** E casts Opt in A's turn (priority passes round, CR 117.3d); the cast event the engine raised. */
function castBy(base: GameState, e: number): { s: GameState; event: TriggerEvent } {
  let s = base;
  if (s.turn?.priority !== `p${e}`) s = passUntil(s, (x) => x.turn?.priority === `p${e}`);
  const opt = id(s, e, "hand", "Opt");
  s = submit(s, e, { type: "castSpell", card: opt });
  const spell = s.turn?.stack.find((x) => x.kind === "spell" && x.name === "Opt");
  const onStack = s.table.stack.find((c) => c.face.name === "Opt");
  if (!spell || !onStack) throw new Error("Opt isn't on the stack");
  return { s, event: { kind: "cast", stack: spell.id, card: onStack.id, controller: e } };
}

/** Per probe name and controller: how it triggered (1 automated, "check" a reminder, 0 not), and how often. */
function outcomes(s: GameState, event: TriggerEvent): Map<string, { outcome: Outcome; n: number }> {
  const out = new Map<string, { outcome: Outcome; n: number }>();
  for (const t of runtime.triggersFor(s, event)) {
    if (!t.name.startsWith("Probe ")) continue;
    const key = `${t.name}@${t.controller}`;
    const outcome: Outcome = t.text.startsWith("Check whether this triggers") ? "check" : 1;
    const seen = out.get(key);
    out.set(key, { outcome, n: (seen?.n ?? 0) + 1 });
  }
  return out;
}

describe("T-195 trigger matrix: (trigger controller, event player, active player) → who triggers", () => {
  it("CR 603.1: the templates parse as the matrix expects (automated vs left to players)", () => {
    for (const [i, t] of TEMPLATES.entries()) {
      const a = fx.parseCard({
        name: NAMES[i] as string,
        text: PROBES[i]?.text ?? "",
        type: BEARS.type,
      } as never).faces[0]?.abilities[0];
      expect(a?.kind, t.text).toBe("Triggered");
      if (a?.kind !== "Triggered") continue;
      expect(a.trigger.kind === "Manual", t.text).toBe(t.manual === true);
    }
  });

  it.each([0, 1, 2, 3])(
    "CR 603.2, 102.3, 603.2c: active player %i — each template triggers for exactly the right controllers, once",
    (a) => {
      const base = board(a);
      const failures: string[] = [];
      const compare = (s: GameState, event: TriggerEvent, picks: readonly number[], e: number, v: number) => {
        const got = outcomes(s, event);
        for (const i of picks) {
          const t = TEMPLATES[i] as Template;
          for (const sc of [0, 1, 2, 3]) {
            const want = t.expect({ s: sc, e, a, v });
            const g = got.get(`${NAMES[i]}@${sc}`);
            const have: Outcome = g?.outcome ?? 0;
            const ok = want === "maybe" ? have !== 1 : have === want;
            if (!ok || (g !== undefined && g.n !== 1))
              failures.push(`A=${a} E=${e} S=${sc}: "${t.text}" wanted ${want}, got ${have} x${g?.n ?? 0}`);
          }
        }
      };
      for (const e of [0, 1, 2, 3]) {
        const v = (e + 1) % 4;
        const byOn = new Map<On, number[]>();
        TEMPLATES.forEach((t, i) => {
          if (!t.self) byOn.set(t.on, [...(byOn.get(t.on) ?? []), i]);
        });
        for (const [on, picks] of byOn) {
          if (on === "cast") {
            const c = castBy(base, e);
            compare(c.s, c.event, picks, e, v);
          } else compare(stateFor(base, on, e), eventFor(base, on, e, a), picks, e, v);
        }
        // Self templates: the probe itself is the event's object; only that template of that player.
        TEMPLATES.forEach((t, i) => {
          if (t.self)
            compare(stateFor(base, t.on, e, NAMES[i]), eventFor(base, t.on, e, a, NAMES[i]), [i], e, v);
        });
      }
      expect(failures).toEqual([]);
    },
  );
});

describe("T-195 guard: a word check silences only what it can prove; in doubt the reminder appears", () => {
  const two = (a: string[], b: string[]) => {
    const s = game([
      {
        name: "Ann",
        commanders: [{ card: card("Krenko, Mob Boss") }],
        cards: [...a, ...Array(99 - a.length).fill("Forest")].map((n) => ({ card: card(n) })),
      },
      {
        name: "Ben",
        commanders: [{ card: card("Krenko, Mob Boss") }],
        cards: [...b, ...Array(99 - b.length).fill("Forest")].map((n) => ({ card: card(n) })),
      },
    ]);
    return s;
  };
  const named = (s: GameState, event: TriggerEvent, name: string) =>
    runtime
      .triggersFor(s, event)
      .filter((t) => t.name === name)
      .map((t) => [t.controller, t.text.slice(0, 40)]);

  const onField = (s: GameState, p: number, name: string) => {
    const c = s.table.players[p]?.zones.battlefield.find((x) => x.face.name === name);
    if (!c) throw new Error(`${name} isn't on seat ${p}'s battlefield`);
    return c;
  };
  /** The permanent `name` of seat p died: the state after (it is in the graveyard) and the event (CR 603.10a). */
  const death = (s: GameState, p: number, name: string): { s: GameState; event: TriggerEvent } => {
    const c = onField(s, p, name);
    return {
      s: rig(s, p, "graveyard", [name]),
      event: {
        kind: "leaves",
        card: -1,
        controller: p,
        oracleId: c.face.oracleId,
        to: "graveyard",
        dies: true,
        lki: c,
        batch: [c],
      },
    };
  };
  const reminds = (got: (string | number)[][]) =>
    got.map(([c, t]) => [c, String(t).startsWith("Check whether this triggers")]);

  it.each([0, 1])(
    "CR 603.2, 603.10a: Voice of Resurgence reminds when it dies (active player %i), not when another creature dies",
    (active) => {
      let s = two(["Grizzly Bears"], ["Voice of Resurgence"]);
      s = rig(s, 0, "battlefield", ["Grizzly Bears"]);
      s = rig(s, 1, "battlefield", ["Voice of Resurgence"]);
      s = toMainOf(s, active);
      const voice = death(s, 1, "Voice of Resurgence");
      expect(reminds(named(voice.s, voice.event, "Voice of Resurgence"))).toEqual([[1, true]]);
      const bears = death(s, 0, "Grizzly Bears");
      expect(named(bears.s, bears.event, "Voice of Resurgence")).toEqual([]);
    },
  );

  it("CR 603.2: Kratos, Stoic Father reminds when another player's God dies; another player's attack isn't its controller's", () => {
    let s = two(["Anzrag, the Quake-Mole", "Grizzly Bears"], ["Kratos, Stoic Father"]);
    s = rig(s, 0, "battlefield", ["Anzrag, the Quake-Mole", "Grizzly Bears"]);
    s = rig(s, 1, "battlefield", ["Kratos, Stoic Father"]);
    s = toMainOf(s, 0);
    const god = death(s, 0, "Anzrag, the Quake-Mole");
    expect(reminds(named(god.s, god.event, "Kratos, Stoic Father"))).toEqual([[1, true]]);
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    expect(
      named(s, { kind: "attacks", card: bears, controller: 0, defender: 1 }, "Kratos, Stoic Father"),
    ).toEqual([]);
  });

  it("CR 603.2, 109.5: Killian, Decisive Mentor reminds when another player's creature wearing its controller's Aura attacks", () => {
    let s = two(["Grizzly Bears"], ["Killian, Decisive Mentor", "Vow of Duty"]);
    s = rig(s, 0, "battlefield", ["Grizzly Bears"]);
    s = rig(s, 1, "battlefield", ["Killian, Decisive Mentor", "Vow of Duty"]);
    s = toMainOf(s, 0);
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    const players = s.table.players.map((p, i) =>
      i !== 1
        ? p
        : {
            ...p,
            zones: {
              ...p.zones,
              battlefield: p.zones.battlefield.map((c) =>
                c.face.name === "Vow of Duty" ? { ...c, attachedTo: bears } : c,
              ),
            },
          },
    );
    s = { ...s, table: { ...s.table, players } };
    const got = named(
      s,
      { kind: "attacks", card: bears, controller: 0, defender: 1 },
      "Killian, Decisive Mentor",
    );
    expect(reminds(got)).toEqual([[1, true]]);
  });

  it("CR 603.2, 109.5: Artful Looter reminds when another player's permanent enters (it may share an artist with Looter's controller's)", () => {
    let s = two(["Forest"], ["Artful Looter"]);
    s = rig(s, 1, "battlefield", ["Artful Looter"]);
    s = rig(s, 0, "battlefield", ["Forest"]);
    s = toMainOf(s, 0);
    const forest = id(s, 0, "battlefield", "Forest");
    const got = named(s, { kind: "enters", card: forest, controller: 0, land: true }, "Artful Looter");
    expect(reminds(got)).toEqual([[1, true]]);
  });

  it("CR 603.2d: Titan of Littjara's chosen type isn't recorded, so it may be an Ally: Katara, the Fearless leaves an extra-copy reminder", () => {
    let s = two(["Katara, the Fearless", "Titan of Littjara"], ["Forest"]);
    s = rig(s, 0, "battlefield", ["Katara, the Fearless", "Titan of Littjara"]);
    s = toMainOf(s, 0);
    const titan = id(s, 0, "battlefield", "Titan of Littjara");
    const got = runtime
      .triggersFor(s, { kind: "attacks", card: titan, controller: 0, defender: 1 })
      .filter((t) => t.name === "Titan of Littjara");
    expect(got.map((t) => [t.data !== undefined, /additional time/.test(t.text)])).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it("CR 603.2: Fecund Greenshell reminds when another creature of its controller enters (Ornithopter), not an opponent's", () => {
    let s = two(["Fecund Greenshell", "Ornithopter"], ["Ornithopter"]);
    s = rig(s, 0, "battlefield", ["Fecund Greenshell"]);
    s = rig(s, 0, "hand", ["Ornithopter"]);
    s = rig(s, 1, "battlefield", ["Ornithopter"]);
    s = toMainOf(s, 0);
    const theirs = id(s, 1, "battlefield", "Ornithopter");
    expect(
      named(s, { kind: "enters", card: theirs, controller: 1, land: false }, "Fecund Greenshell"),
    ).toEqual([]);
    s = submit(s, 0, { type: "castSpell", card: id(s, 0, "hand", "Ornithopter") });
    s = passUntil(s, (x) => (x.turn?.stack.length ?? 0) === 0 || x.decisions.length > 0);
    expect(s.log.filter((e) => e.text === "Fecund Greenshell triggers.")).toHaveLength(1);
    const d = s.decisions.find((x) => x.kind === "manual");
    expect(d?.seat).toBe(0);
    expect(d?.kind === "manual" && d.text).toMatch(/^Check whether this triggers \(Ornithopter entered/);
  });

  it("CR 603.2, 508.3a: Revenge of Ravens triggers (automated, T-183b) when a creature attacks its controller", () => {
    let s = two(["Grizzly Bears"], ["Revenge of Ravens"]);
    s = rig(s, 0, "battlefield", ["Grizzly Bears"]);
    s = rig(s, 1, "battlefield", ["Revenge of Ravens"]);
    s = toMainOf(s, 0);
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    const got = named(s, { kind: "attacks", card: bears, controller: 0, defender: 1 }, "Revenge of Ravens");
    expect(got.map(([c]) => c)).toEqual([1]);
    expect(String(got[0]?.[1])).not.toMatch(/^Check whether this triggers/);
  });

  it("CR 603.2, 510.2: Contested Game Ball reminds when its controller is dealt combat damage", () => {
    let s = two(["Grizzly Bears"], ["Contested Game Ball"]);
    s = rig(s, 0, "battlefield", ["Grizzly Bears"]);
    s = rig(s, 1, "battlefield", ["Contested Game Ball"]);
    s = toMainOf(s, 0);
    const bears = id(s, 0, "battlefield", "Grizzly Bears");
    const hit: TriggerEvent = { kind: "combatDamage", source: bears, controller: 0, player: 1, amount: 2 };
    expect(named(s, hit, "Contested Game Ball").map(([c]) => c)).toEqual([1]);
  });

  it("CR 603.2d: Roaming Throne with no recorded creature type still counts: its controller's Lotus Cobra resolves and the extra copy is a reminder; another player's Cobra is untouched", () => {
    let s = two(["Roaming Throne", "Lotus Cobra", "Forest"], ["Lotus Cobra", "Forest"]);
    s = rig(s, 0, "battlefield", ["Roaming Throne", "Lotus Cobra", "Forest"]);
    s = rig(s, 1, "battlefield", ["Lotus Cobra", "Forest"]);
    s = toMainOf(s, 0);
    const mine = runtime.triggersFor(s, {
      kind: "enters",
      card: id(s, 0, "battlefield", "Forest"),
      controller: 0,
      land: false,
    });
    expect(mine.map((t) => [t.name, t.data !== undefined, /additional time/.test(t.text)])).toEqual([
      ["Lotus Cobra", true, false],
      ["Lotus Cobra", false, true],
    ]);
    const theirs = runtime.triggersFor(s, {
      kind: "enters",
      card: id(s, 1, "battlefield", "Forest"),
      controller: 1,
      land: false,
    });
    expect(theirs.map((t) => [t.name, t.controller, t.data !== undefined])).toEqual([
      ["Lotus Cobra", 1, true],
    ]);
  });
});
