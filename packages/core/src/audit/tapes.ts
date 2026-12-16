/**
 * Tapes for the rules audit (T-196a): short four-player games played through engine.submit with the effects
 * runtime, in which one seat does one ordinary thing (plays a land, cracks a fetch land, casts a spell, attacks,
 * loses a creature ...) in some player's turn. A recording runtime keeps every trigger event the engine raises
 * together with the state it raised it in, and the driver writes down, in game terms, what really happened
 * (OracleEvent). A tape doesn't depend on the card under audit: every seat has a placeholder permanent, and the
 * audit puts a real card in its place and asks the runtime's triggersFor again for each recorded event.
 *
 * The probe cards are real cards with no triggered abilities: Forest, Island, Mountain, Wastes, Arid Mesa, Grizzly
 * Bears, Ashcoat Bear (flash), Fog, Reach Through Mists, Nourish, Darksteel Relic (the placeholder: not
 * a mana source, so paying for spells never taps it), and Isamaru as every seat's commander.
 */
import type { CompactCard } from "../card.ts";
import type { Decision, GameSeatInput, GameState, TriggerEvent } from "../engine/index.ts";
import * as engine from "../engine/index.ts";
import type { TableCard } from "../table/types.ts";
import type { OracleEvent, OracleObject } from "./oracle.ts";
import { typeWords } from "./oracle.ts";

export const PROBE_NAMES = [
  "Isamaru, Hound of Konda",
  "Forest",
  "Island",
  "Mountain",
  "Arid Mesa",
  "Grizzly Bears",
  "Ashcoat Bear",
  "Fog",
  "Reach Through Mists",
  "Nourish",
  "Darksteel Relic",
  "Soul Warden",
  "History of Benalia",
] as const;

/** The one probe with a triggered ability: it is on the battlefield only in the witness tape (statics.ts). */
export const WITNESS = "Soul Warden";

/**
 * T-197 review: a Saga for the state-based sacrifice (CR 704.5s). It is on the battlefield only in the saga tape,
 * put there past its last chapter, so its chapter abilities never trigger.
 */
export const SAGA = "History of Benalia";

/** The placeholder a card under audit replaces: a permanent that sits on its seat's battlefield. */
export const PLACEHOLDER = "Darksteel Relic";
/** The placeholder of the tapes in which the card under audit itself enters, dies, attacks or blocks. */
export const SELF_PLACEHOLDER = "Ashcoat Bear";

export type Probes = ReadonlyMap<string, CompactCard>;

export function probes(cards: Iterable<CompactCard>): Probes {
  const want = new Set<string>(PROBE_NAMES);
  const out = new Map<string, CompactCard>();
  for (const c of cards) if (want.has(c.name) && !out.has(c.name)) out.set(c.name, c);
  for (const n of want) if (!out.has(n)) throw new Error(`audit probe card missing from the data: ${n}`);
  return out;
}

export interface TapeCall {
  readonly state: GameState;
  readonly event: TriggerEvent;
  /** Driver step it was raised in. */
  readonly step: string;
}

/** Something that happened, with the engine events (indexes into calls) that stand for it. */
export interface TapeEvent {
  readonly step: string;
  /** The active player when it happened. */
  readonly active: number;
  readonly event: OracleEvent;
  readonly calls: readonly number[];
}

export interface Tape {
  readonly id: string;
  /** Seat that acted. */
  readonly actor: number;
  readonly active: number;
  /** The seat whose self placeholder is the event's object; undefined: the plain placeholders. */
  readonly self?: number;
  readonly calls: readonly TapeCall[];
  readonly events: readonly TapeEvent[];
  /** Engine events the driver has no description for (indexes into calls). */
  readonly unlabelled: readonly number[];
  /** Combat tapes: the seat attacked. */
  readonly defender?: number;
  /** Only from playOut: what the real card did in the game. */
  readonly playout?: Playout;
  /** Problems while driving (a refused intent, an unexpected decision): the tape is not used. */
  readonly problems: readonly string[];
}

type Zone = "library" | "hand" | "battlefield" | "graveyard" | "exile" | "command";

const SEATS = [0, 1, 2, 3] as const;
const DECK = 30;
const NAMES = ["Ann", "Ben", "Cat", "Dan"];
const BATTLEFIELD = [PLACEHOLDER, "Grizzly Bears"];
/** Only the seat that casts has lands: every permanent on the table costs time in each of millions of checks. */
const LANDS = ["Forest", "Forest", "Island"];
const HAND = ["Fog", "Reach Through Mists", "Nourish", "Arid Mesa", "Forest"];

/** A play-out (playOut below): a real card instead of one seat's placeholder, bots in every seat but the human's. */
interface Real {
  readonly seat: number;
  readonly card: CompactCard;
  readonly human: number;
}

/** What a play-out showed of the card under audit. */
export interface Playout {
  readonly human: number;
  /** Trigger instances of the card the runtime made: real triggers and "check whether this triggers" reminders. */
  readonly triggers: number;
  readonly reminders: number;
  /** Manual windows that opened, for whom, and about which card. */
  readonly windows: readonly {
    readonly seat: number;
    readonly human: boolean;
    readonly card: string;
    readonly text: string;
  }[];
  /** What bots did by hand in their windows (public log lines). */
  readonly byHand: readonly string[];
  readonly problems: readonly string[];
}

interface Play {
  readonly real: Real;
  readonly rng: engine.bots.Rng;
  triggers: number;
  reminders: number;
  readonly windows: { seat: number; human: boolean; card: string; text: string }[];
  readonly byHand: string[];
}

/** Set only while playOut runs a tape. */
let REAL: Real | undefined;

const REMINDER_TEXT = /^Check whether this triggers|— check this trigger: /;

function seatInput(p: Probes, n: number): GameSeatInput {
  const get = (name: string): CompactCard =>
    name === PLACEHOLDER && REAL?.seat === n ? REAL.card : (p.get(name) as CompactCard);
  const list = [
    ...BATTLEFIELD,
    ...LANDS,
    ...HAND,
    SELF_PLACEHOLDER,
    SELF_PLACEHOLDER,
    WITNESS,
    SAGA,
    "Mountain",
    "Mountain",
  ];
  // Small libraries: the runtime builds every card of every zone into its world for each check.
  while (list.length < DECK) list.push("Forest");
  return {
    name: NAMES[n] as string,
    commanders: [{ card: get("Isamaru, Hound of Konda") }],
    cards: list.map((name) => ({ card: get(name) })),
  };
}

class Driver {
  state: GameState;
  readonly calls: TapeCall[] = [];
  readonly events: TapeEvent[] = [];
  readonly problems: string[] = [];
  private readonly claimed = new Set<number>();
  /** The active player of the events written down next. */
  active = 0;
  private step = "setup";
  private from = 0;
  private readonly runtime: engine.AbilityRuntime;
  /** A play-out: decisions are answered (bots, or "done" for the human) instead of stopping the driver. */
  readonly play: Play | undefined;

  constructor(state: GameState) {
    this.state = state;
    const base = engine.effectsRuntime;
    const play: Play | undefined = REAL
      ? { real: REAL, rng: engine.bots.createRng(196), triggers: 0, reminders: 0, windows: [], byHand: [] }
      : undefined;
    this.play = play;
    this.runtime = {
      ...base,
      triggersFor: (g, event) => {
        this.calls.push({ state: g, event, step: this.step });
        const out = base.triggersFor(g, event);
        if (play && this.step !== "setup")
          for (const i of out)
            if (i.oracleId === play.real.card.oid) {
              if (REMINDER_TEXT.test(i.text)) play.reminders++;
              else play.triggers++;
            }
        return out;
      },
    };
  }

  /**
   * Play-out only: answers the first open decision. A manual window of the human's seat is closed untouched; a
   * bot carries its window out as it would at the table (bots/manual.ts) and closes it; other choices get the
   * bot's answer whoever's they are.
   */
  private decide(): boolean {
    const play = this.play;
    const first = this.state.decisions[0];
    if (!play || !first) return false;
    const seat = first.seat;
    if (first.kind === "manual") {
      const human = seat === play.real.human;
      play.windows.push({ seat, human, card: first.card?.name ?? "", text: first.text });
      if (human)
        return this.submit(seat, { type: "answerDecision", decision: first.id, answer: { done: true } });
    }
    for (let i = 0; i < 12 && this.state.decisions[0]?.id === first.id; i++) {
      const ranked = engine.bots.botRank(this.state, seat, "basic", play.rng, this.runtime);
      let sent = false;
      for (const intent of ranked.intents) {
        const r = engine.submit(this.state, intent, seat, { runtime: this.runtime });
        if (!r.ok) continue;
        this.state = r.state;
        for (const e of r.events) if (/\(by hand\)/.test(e.text)) play.byHand.push(e.text);
        sent = true;
        break;
      }
      if (!sent) return false;
    }
    return this.state.decisions[0]?.id !== first.id;
  }

  begin(step: string): void {
    this.step = step;
    this.from = this.calls.length;
  }

  submit(seat: number, intent: unknown): boolean {
    const r = engine.submit(this.state, intent, seat, { runtime: this.runtime });
    if (!r.ok) {
      this.problems.push(`${this.step}: seat ${seat} ${JSON.stringify(intent)} refused: ${r.error.message}`);
      return false;
    }
    this.state = r.state;
    return true;
  }

  priority(): number | null {
    const p = this.state.turn?.priority;
    return p ? Number(p.slice(1)) : null;
  }

  /** The priority holder passes; while attackers or blockers are awaited, that player declares none. */
  pass(): boolean {
    const p = this.priority();
    if (p !== null) return this.submit(p, { type: "passPriority" });
    const a = this.state.turn?.awaiting as { kind?: string; player?: string; players?: string[] } | null;
    const who = a?.player ?? a?.players?.[0];
    if (this.state.decisions.length === 0 && who && a?.kind === "declareAttackers")
      return this.submit(Number(who.slice(1)), { type: "declareAttackers", attackers: [] });
    if (this.state.decisions.length === 0 && who && a?.kind === "declareBlockers")
      return this.submit(Number(who.slice(1)), { type: "declareBlockers", blockers: [] });
    return false;
  }

  passUntil(until: (s: GameState) => boolean, cap = 400): boolean {
    for (let i = 0; i < cap; i++) {
      if (until(this.state)) return true;
      if (this.state.decisions.length > 0) {
        if (!this.decide()) break;
      } else if (!this.pass()) break;
    }
    if (until(this.state)) return true;
    this.problems.push(
      `${this.step}: stuck (decisions: ${this.state.decisions.map((d) => d.kind).join(",")})`,
    );
    return false;
  }

  /** Everyone passes until the stack is empty and nothing is resolving. */
  resolve(): boolean {
    return this.passUntil(
      (s) =>
        (s.turn?.stack.length ?? 0) === 0 &&
        (s.turn?.awaiting as { kind?: string } | null)?.kind !== "resolving",
    );
  }

  /** Passes until this seat has priority with an empty stack. */
  toPriority(seat: number): boolean {
    return this.passUntil((s) => s.turn?.priority === `p${seat}` && s.turn.stack.length === 0, 12);
  }

  card(seat: number, zone: Zone, name: string): TableCard | undefined {
    return this.state.table.players[seat]?.zones[zone].find((c) => c.face.name === name);
  }

  /**
   * Writes down what happened in this step, with the engine event of the step that stands for it. One engine
   * event can stand for several things (one "tap" event for four lands): shared = true takes it again.
   */
  saw(event: OracleEvent, match: (e: TriggerEvent, g: GameState) => boolean, shared = false): void {
    const hits: number[] = [];
    for (let i = this.from; i < this.calls.length && hits.length < 1; i++) {
      const c = this.calls[i] as TapeCall;
      if ((shared || !this.claimed.has(i)) && match(c.event, c.state)) {
        hits.push(i);
        this.claimed.add(i);
      }
    }
    this.events.push({ step: this.step, active: this.active, event, calls: hits });
  }

  /**
   * Everyone passes until the stack is empty or somebody has to decide something (in a play-out: until the
   * decision the driver waits for; the others are answered).
   */
  settle(wanted: (d: Decision) => boolean): void {
    for (let i = 0; i < 60; i++) {
      const s = this.state;
      const idle =
        (s.turn?.stack.length ?? 0) === 0 &&
        (s.turn?.awaiting as { kind?: string } | null)?.kind !== "resolving";
      const first = s.decisions[0];
      if (first) {
        if (!this.play || wanted(first) || !this.decide()) return;
      } else if (idle || !this.pass()) return;
    }
  }

  tape(id: string, actor: number, active: number, self?: number): Tape {
    // A play-out goes on until the stack is empty: the card's own triggers and windows resolve.
    if (this.play) {
      this.begin("play out");
      this.resolve();
    }
    const play = this.play;
    const unlabelled: number[] = [];
    this.calls.forEach((_, i) => {
      if (!this.claimed.has(i)) unlabelled.push(i);
    });
    return {
      id,
      actor,
      active,
      ...(self !== undefined ? { self } : {}),
      calls: this.calls,
      events: this.events,
      unlabelled,
      problems: this.problems,
      ...(play
        ? {
            playout: {
              human: play.real.human,
              triggers: play.triggers,
              reminders: play.reminders,
              windows: play.windows,
              byHand: play.byHand,
              problems: this.problems,
            },
          }
        : {}),
    };
  }
}

/** A card anywhere on the table, by id. */
export function findCard(g: GameState, id: number): TableCard | undefined {
  for (const p of g.table.players)
    for (const z of Object.values(p.zones)) {
      const c = (z as readonly TableCard[]).find((x) => x.id === id);
      if (c) return c;
    }
  return g.table.stack.find((c) => c.id === id);
}

const nameOf = (g: GameState, id: number): string => findCard(g, id)?.face.name ?? "";

/** The plain facts of a probe card for the oracle. */
function obj(p: Probes, name: string, controller: number, isSource = false): OracleObject {
  return {
    controller,
    isSource,
    hostsSource: false,
    types: typeWords((p.get(name) as CompactCard).type),
    token: false,
  };
}

interface BoardOptions {
  /** The seat whose self placeholder is in play, and where. */
  readonly self?: { readonly seat: number; readonly zone: "hand" | "battlefield" };
  /** The seat that will cast: it gets lands, and a flash creature in hand. */
  readonly caster?: number;
  /** The seat with the witness (Soul Warden) on the battlefield. */
  readonly witness?: number;
}

/**
 * A four-player game in the active player's first main phase, every seat with the same board (the placeholder and
 * Grizzly Bears) and hand, nobody auto-passing.
 */
function board(p: Probes, active: number, opts: BoardOptions = {}): Driver {
  const r = engine.createGame(
    SEATS.map((n) => seatInput(p, n)),
    { seed: 196, startingSeat: active, skipDeckValidation: true },
  );
  if (!r.ok) throw new Error(r.errors.join("; "));
  const d = new Driver(r.state);
  for (let i = 0; i < 40 && d.state.phase === "setup"; i++) {
    const actor = engine.pendingActors(d.state)[0];
    if (actor === undefined) break;
    const legal = engine.legalIntents(d.state, actor, engine.effectsRuntime);
    if (legal.setup?.pregame.length) {
      d.submit(actor, { type: "pregameAction", play: [] });
      continue;
    }
    const hand = d.state.table.players[actor]?.zones.hand ?? [];
    d.submit(actor, { type: "keepHand", bottom: hand.slice(0, legal.setup?.bottom ?? 0).map((c) => c.id) });
  }
  // Scenario set-up, not a game action: every seat's zones are arranged directly.
  let permanents = { ...d.state.permanents };
  const players = d.state.table.players.map((pl, seat) => {
    const z = Object.fromEntries(Object.entries(pl.zones).map(([k, v]) => [k, [...v]])) as Record<
      Zone,
      TableCard[]
    >;
    z.library.push(...z.hand.splice(0));
    const move = (name: string, to: Zone): void => {
      const real = name === PLACEHOLDER && REAL?.seat === seat ? REAL.card.oid : null;
      const i = z.library.findIndex((c) => (real ? c.face.oracleId === real : c.face.name === name));
      if (i < 0) throw new Error(`${name} not in seat ${seat}'s library`);
      const c = z.library.splice(i, 1)[0] as TableCard;
      z[to].push(c);
      if (to === "battlefield")
        permanents = {
          ...permanents,
          [String(c.id)]: { controller: seat, since: -1, face: 0, damage: 0, deathtouched: false },
        };
    };
    for (const n of BATTLEFIELD) move(n, "battlefield");
    for (const n of HAND) move(n, "hand");
    if (opts.caster === seat) for (const n of LANDS) move(n, "battlefield");
    if (opts.witness === seat) move(WITNESS, "battlefield");
    if (opts.self?.seat === seat) move(SELF_PLACEHOLDER, opts.self.zone);
    else if (opts.caster === seat) move(SELF_PLACEHOLDER, "hand");
    return { ...pl, zones: z };
  });
  d.state = { ...d.state, table: { ...d.state.table, players: players as never }, permanents };
  for (const seat of SEATS) d.submit(seat, { type: "setAutoPass", on: false });
  d.passUntil(
    (s) => s.turn?.turn.step === "main" && s.turn.priority === `p${active}` && s.turn.stack.length === 0,
  );
  // What happened before the boards were arranged is not part of the tape.
  d.calls.length = 0;
  d.active = active;
  return d;
}

const isManual = (d: Decision): boolean => d.kind === "manual";

/** Casts a probe spell from hand and resolves it; describes the mana tapped and the cast. */
function cast(d: Driver, p: Probes, seat: number, name: string): boolean {
  const c = d.card(seat, "hand", name);
  if (!c || !d.toPriority(seat)) {
    d.problems.push(`cast ${name}: not possible for seat ${seat}`);
    return false;
  }
  const lands = (d.state.table.players[seat]?.zones.battlefield ?? []).filter((x) => !x.tapped);
  d.begin(`cast ${name}`);
  if (!d.submit(seat, { type: "castSpell", card: c.id, from: "hand" })) return false;
  for (const land of lands) {
    const now = findCard(d.state, land.id);
    if (!now?.tapped) continue;
    const o = obj(p, land.face.name, seat);
    d.saw({ kind: "tappedForMana", object: o }, (e) => e.kind === "tappedForMana" && e.card === land.id);
    d.saw(
      { kind: "tapped", object: o },
      (e) => e.kind === "tap" && e.tapped && e.cards.includes(land.id),
      true,
    );
  }
  d.saw(
    { kind: "cast", object: obj(p, name, seat), player: seat },
    (e, g) => e.kind === "cast" && nameOf(g, e.card) === name,
  );
  d.begin(`resolve ${name}`);
  if (!d.resolve()) return false;
  if (d.state.decisions.some(isManual)) d.problems.push(`resolve ${name}: a manual window opened`);
  return true;
}

/** Any seat, any turn: Fog is cast (two lands untapped: not every cast taps every land). */
export function tapeFog(p: Probes, actor: number, active: number): Tape {
  const d = board(p, active, { caster: actor });
  cast(d, p, actor, "Fog");
  return d.tape("fog", actor, active);
}

/** Any seat, any turn: a card drawn (Reach Through Mists), then life gained (Nourish). */
export function tapeInstants(p: Probes, actor: number, active: number): Tape {
  const d = board(p, active, { caster: actor });
  if (cast(d, p, actor, "Reach Through Mists"))
    d.saw({ kind: "draw", player: actor }, (e) => e.kind === "draw" && e.player === actor);
  if (cast(d, p, actor, "Nourish"))
    d.saw({ kind: "gainLife", player: actor }, (e) => e.kind === "life" && e.player === actor && e.delta > 0);
  return d.tape("instants", actor, active);
}

/** Any seat, any turn: Ashcoat Bear (flash) is cast and enters. */
export function tapeCreature(p: Probes, actor: number, active: number): Tape {
  const d = board(p, active, { caster: actor });
  if (cast(d, p, actor, SELF_PLACEHOLDER))
    d.saw(
      { kind: "enters", object: obj(p, SELF_PLACEHOLDER, actor) },
      (e, g) => e.kind === "enters" && nameOf(g, e.card) === SELF_PLACEHOLDER,
    );
  return d.tape("creature", actor, active);
}

/** The active player plays a Forest (CR 305.1). */
export function tapeLand(p: Probes, active: number): Tape {
  const d = board(p, active);
  const land = d.card(active, "hand", "Forest");
  d.begin("play Forest");
  if (land && d.submit(active, { type: "playLand", card: land.id }))
    d.saw(
      { kind: "enters", object: obj(p, "Forest", active), played: true },
      (e, g) => e.kind === "enters" && nameOf(g, e.card) === "Forest",
    );
  return d.tape("land", active, active);
}

/**
 * The owner's playtest line: the active player plays Arid Mesa, then pays 1 life and sacrifices it to search for
 * a Mountain, which enters (CR 305.1, 119.4, 701.17a, 701.23a, 603.6a).
 */
export function tapeFetch(p: Probes, active: number): Tape {
  const d = board(p, active);
  const mesa = obj(p, "Arid Mesa", active);
  const inHand = d.card(active, "hand", "Arid Mesa");
  d.begin("play Arid Mesa");
  if (!inHand || !d.submit(active, { type: "playLand", card: inHand.id }))
    return d.tape("fetch", active, active);
  d.saw(
    { kind: "enters", object: mesa, played: true },
    (e, g) => e.kind === "enters" && nameOf(g, e.card) === "Arid Mesa",
  );
  const onField = d.card(active, "battlefield", "Arid Mesa");
  const legal = engine.legalIntents(d.state, active, engine.effectsRuntime);
  const hint = legal.abilities?.find((a) => a.card === onField?.id);
  d.begin("crack Arid Mesa");
  if (
    !onField ||
    !hint ||
    !d.submit(active, { type: "activateAbility", card: onField.id, ability: hint.ability })
  ) {
    d.problems.push("crack Arid Mesa: no ability offered");
    return d.tape("fetch", active, active);
  }
  d.saw(
    { kind: "tapped", object: mesa },
    (e) => e.kind === "tap" && e.tapped && e.cards.includes(onField.id),
  );
  d.saw({ kind: "loseLife", player: active }, (e) => e.kind === "life" && e.player === active && e.delta < 0);
  d.saw(
    { kind: "leaves", object: mesa, to: "graveyard", sacrificed: true },
    (e) => e.kind === "leaves" && e.lki?.face.name === "Arid Mesa",
  );
  d.begin("search for a Mountain");
  const search = (x: Decision): boolean =>
    x.kind === "effect" && x.prompt.type === "search" && x.seat === active;
  d.settle(search);
  const ask = d.state.decisions.find(search);
  const mountain = d.state.table.players[active]?.zones.library.find((c) => c.face.name === "Mountain");
  if (!ask || !mountain) {
    d.problems.push(
      `search: no search prompt (decisions: ${d.state.decisions.map((x) => x.kind).join(",")})`,
    );
    return d.tape("fetch", active, active);
  }
  if (
    !d.submit(active, {
      type: "answerDecision",
      decision: ask.id,
      answer: { effect: { chosen: [mountain.id] } },
    })
  )
    return d.tape("fetch", active, active);
  d.resolve();
  d.saw({ kind: "search", player: active }, (e) => e.kind === "search" && e.player === active);
  d.saw(
    { kind: "enters", object: obj(p, "Mountain", active) },
    (e, g) => e.kind === "enters" && nameOf(g, e.card) === "Mountain",
  );
  return d.tape("fetch", active, active);
}

/** Lethal damage marked on a creature: the next state-based check puts it into the graveyard (CR 704.5g). */
function kill(d: Driver, seat: number, name: string): void {
  const c = d.card(seat, "battlefield", name);
  const info = c ? d.state.permanents[String(c.id)] : undefined;
  if (!c || !info) {
    d.problems.push(`kill ${name}: not on seat ${seat}'s battlefield`);
    return;
  }
  d.state = { ...d.state, permanents: { ...d.state.permanents, [String(c.id)]: { ...info, damage: 99 } } };
  d.submit(seat, { type: "setAutoPass", on: false });
}

/** A creature of the actor dies in the active player's turn (CR 700.4). */
export function tapeDies(p: Probes, actor: number, active: number): Tape {
  const d = board(p, active);
  d.begin("Grizzly Bears dies");
  kill(d, actor, "Grizzly Bears");
  d.saw(
    { kind: "leaves", object: obj(p, "Grizzly Bears", actor), to: "graveyard" },
    (e) => e.kind === "leaves" && e.lki?.face.name === "Grizzly Bears" && e.lki.owner === actor,
  );
  return d.tape("dies", actor, active);
}

/**
 * T-197 review: a Saga of the actor with as many lore counters as its last chapter: the next state-based check has
 * its controller sacrifice it (CR 704.5s, 715.4, 701.21a), so "whenever a player sacrifices" can be told apart from
 * "dies" for a sacrifice no cost or effect made.
 */
export function tapeSaga(p: Probes, actor: number, active: number): Tape {
  const d = board(p, active);
  d.begin("Saga sacrificed");
  const saga = d.card(actor, "library", SAGA);
  if (!saga) {
    d.problems.push(`saga: ${SAGA} not in seat ${actor}'s library`);
    return d.tape("saga", actor, active);
  }
  // Scenario set-up, not a game action: the Saga is put onto the battlefield with three lore counters.
  const players = d.state.table.players.map((pl, seat) =>
    seat !== actor
      ? pl
      : {
          ...pl,
          zones: {
            ...pl.zones,
            library: pl.zones.library.filter((c) => c.id !== saga.id),
            battlefield: [...pl.zones.battlefield, { ...saga, counters: { ...saga.counters, lore: 3 } }],
          },
        },
  );
  d.state = {
    ...d.state,
    table: { ...d.state.table, players },
    permanents: {
      ...d.state.permanents,
      [String(saga.id)]: { controller: actor, since: -1, face: 0, damage: 0, deathtouched: false },
    },
  };
  d.submit(actor, { type: "setAutoPass", on: false });
  d.saw(
    { kind: "leaves", object: obj(p, SAGA, actor), to: "graveyard", sacrificed: true },
    (e) => e.kind === "leaves" && e.lki?.face.name === SAGA && e.lki.owner === actor,
  );
  return d.tape("saga", actor, active);
}

const awaiting = (s: GameState): string | undefined => (s.turn?.awaiting as { kind?: string } | null)?.kind;

/**
 * The active player attacks the defender with one creature (CR 508.1); the defender blocks with Grizzly Bears or
 * not (CR 509.1); combat damage (CR 510.2). attacker: the attacking card's name; blocker: null for no block.
 */
function combat(
  d: Driver,
  p: Probes,
  active: number,
  defender: number,
  attacker: string,
  blocker: string | null,
  self: "attacker" | "blocker" | null,
): void {
  const a = d.card(active, "battlefield", attacker);
  const att = obj(p, attacker, active, self === "attacker");
  d.begin("beginning of combat");
  if (!a || !d.passUntil((s) => awaiting(s) === "declareAttackers")) return;
  d.saw({ kind: "step", step: "combat" }, (e) => e.kind === "step" && e.step === "beginCombat");
  d.begin("declare attackers");
  if (
    !d.submit(active, { type: "declareAttackers", attackers: [{ card: a.id, target: { player: defender } }] })
  )
    return;
  d.saw(
    { kind: "attacks", object: att, defender, first: true },
    (e) => e.kind === "attacks" && e.card === a.id,
  );
  d.saw({ kind: "tapped", object: att }, (e) => e.kind === "tap" && e.tapped && e.cards.includes(a.id));
  d.begin("declare blockers");
  if (!d.passUntil((s) => awaiting(s) === "declareBlockers")) return;
  const b = blocker ? d.card(defender, "battlefield", blocker) : undefined;
  const blk = blocker ? obj(p, blocker, defender, self === "blocker") : null;
  if (b && blk) {
    if (!d.submit(defender, { type: "declareBlockers", blockers: [{ card: b.id, attackers: [a.id] }] }))
      return;
    d.saw(
      { kind: "blocks", object: blk },
      (e) => e.kind === "blocks" && e.blocks.some((x) => x.card === b.id),
      true,
    );
    d.saw(
      { kind: "becomesBlocked", object: att },
      (e) => e.kind === "blocks" && e.blocks.some((x) => x.attackers.includes(a.id)),
      true,
    );
  } else if (!d.submit(defender, { type: "declareBlockers", blockers: [] })) return;
  d.begin("combat damage");
  d.passUntil(
    (s) =>
      s.turn?.turn.step !== "declareBlockers" &&
      s.turn?.turn.step !== "combatDamage" &&
      s.turn?.priority !== null,
    40,
  );
  if (b && blk) {
    d.saw(
      { kind: "damage", object: att, combat: true, toPlayer: null, toTypes: blk.types },
      (e) => e.kind === "combatDamage" && e.source === a.id,
    );
    d.saw(
      { kind: "damage", object: blk, combat: true, toPlayer: null, toTypes: att.types },
      (e) => e.kind === "combatDamage" && e.source === b.id,
    );
    d.saw({ kind: "leaves", object: att, to: "graveyard" }, (e) => e.kind === "leaves" && e.lki?.id === a.id);
    d.saw({ kind: "leaves", object: blk, to: "graveyard" }, (e) => e.kind === "leaves" && e.lki?.id === b.id);
  } else {
    d.saw(
      { kind: "damage", object: att, combat: true, toPlayer: defender },
      (e) => e.kind === "combatDamage" && e.source === a.id,
    );
    d.saw(
      { kind: "loseLife", player: defender },
      (e) => e.kind === "life" && e.player === defender && e.delta < 0,
    );
  }
}

/** The active player's Grizzly Bears attacks the defender; blocked by the defender's Grizzly Bears or not. */
export function tapeCombat(p: Probes, active: number, defender: number, blocked: boolean): Tape {
  const d = board(p, active);
  combat(d, p, active, defender, "Grizzly Bears", blocked ? "Grizzly Bears" : null, null);
  if (!blocked) {
    // The rest of the turn (CR 505.1, 513.1), then the next player's first steps (CR 503.1, 504.1, 505.1).
    const next = (active + 1) % 4;
    d.begin("end of turn");
    d.passUntil((s) => s.turn?.turn.active === `p${next}` && s.turn.turn.step === "main", 80);
    d.saw(
      { kind: "step", step: "main2" },
      (e) => e.kind === "step" && e.step === "main2" && e.active === active,
    );
    d.saw({ kind: "step", step: "end" }, (e) => e.kind === "step" && e.step === "end" && e.active === active);
    d.active = next;
    d.saw(
      { kind: "step", step: "upkeep" },
      (e) => e.kind === "step" && e.step === "upkeep" && e.active === next,
    );
    d.saw({ kind: "step", step: "draw" }, (e) => e.kind === "step" && e.step === "draw" && e.active === next);
    d.saw({ kind: "draw", player: next, drawStep: true }, (e) => e.kind === "draw" && e.player === next);
    d.saw(
      { kind: "step", step: "main1" },
      (e) => e.kind === "step" && e.step === "main1" && e.active === next,
    );
  }
  return { ...d.tape(blocked ? "combat-blocked" : "combat", active, active), defender } as Tape;
}

/** The card under audit is cast by its seat (as Ashcoat Bear, with flash) and enters (CR 603.6a). */
export function tapeSelfEnters(p: Probes, seat: number, active: number): Tape {
  const d = board(p, active, { self: { seat, zone: "hand" }, caster: seat });
  const before = d.events.length;
  if (cast(d, p, seat, SELF_PLACEHOLDER)) {
    d.events.splice(before);
    d.saw(
      { kind: "enters", object: obj(p, SELF_PLACEHOLDER, seat, true) },
      (e, g) => e.kind === "enters" && nameOf(g, e.card) === SELF_PLACEHOLDER,
    );
  } else d.events.splice(before);
  return d.tape("self-enters", seat, active, seat);
}

/** The card under audit is put into the graveyard from the battlefield (CR 603.6c, 603.10a). */
export function tapeSelfDies(p: Probes, seat: number, active: number): Tape {
  const d = board(p, active, { self: { seat, zone: "battlefield" } });
  d.begin("it dies");
  kill(d, seat, SELF_PLACEHOLDER);
  d.saw(
    { kind: "leaves", object: obj(p, SELF_PLACEHOLDER, seat, true), to: "graveyard" },
    (e) => e.kind === "leaves" && e.lki?.face.name === SELF_PLACEHOLDER,
  );
  return d.tape("self-dies", seat, active, seat);
}

/** The card under audit attacks the defender and isn't blocked. */
export function tapeSelfAttacks(p: Probes, seat: number, defender: number): Tape {
  const d = board(p, seat, { self: { seat, zone: "battlefield" } });
  combat(d, p, seat, defender, SELF_PLACEHOLDER, null, "attacker");
  return { ...d.tape("self-attacks", seat, seat, seat), defender } as Tape;
}

/** The active player's Grizzly Bears attacks the seat of the card under audit, which blocks it. */
export function tapeSelfBlocks(p: Probes, seat: number, active: number): Tape {
  const d = board(p, active, { self: { seat, zone: "battlefield" } });
  combat(d, p, active, seat, "Grizzly Bears", SELF_PLACEHOLDER, "blocker");
  return { ...d.tape("self-blocks", active, active, seat), defender: seat } as Tape;
}

export function describeCall(c: TapeCall): string {
  const e = c.event as unknown as Record<string, unknown>;
  const bits = Object.entries(e)
    .filter(([k]) => k !== "lki" && k !== "batch")
    .map(([k, v]) => `${k}=${JSON.stringify(v)}`);
  const id = (e.card ?? e.source) as number | undefined;
  const lki = (e.lki as TableCard | undefined)?.face.name;
  return `${c.step}: ${bits.join(" ")}${id !== undefined ? ` [${lki ?? nameOf(c.state, id)}]` : ""}`;
}

/**
 * The witness tape: the seat's Soul Warden sees the actor's Ashcoat Bear enter. A card that changes how other
 * permanents' abilities trigger (Panharmonicon, Torpor Orb) shows in what the runtime answers for the Warden.
 */
export function tapeWitness(p: Probes, seat: number, actor: number, active: number): Tape {
  const d = board(p, active, { caster: actor, witness: seat });
  const before = d.events.length;
  const ok = cast(d, p, actor, SELF_PLACEHOLDER);
  d.events.splice(before);
  if (ok)
    d.saw(
      { kind: "enters", object: obj(p, SELF_PLACEHOLDER, actor) },
      (e, g) => e.kind === "enters" && nameOf(g, e.card) === SELF_PLACEHOLDER,
    );
  return d.tape("witness", actor, active);
}

/** The plain board in seat 0's main phase (every seat: the placeholder and Grizzly Bears). */
export function plainBoard(p: Probes): GameState {
  return board(p, 0).state;
}

/** Seats the card under audit sits in: the human's seat in the two table layouts the owner plays (0 and 2). */
export const SOURCE_SEATS = [0, 2] as const;

/** Every tape: each kind of event for every pair of acting and active seat. About 130 short games. */
export function buildTapes(p: Probes): Tape[] {
  const out: Tape[] = [];
  for (const a of SEATS) {
    out.push(tapeLand(p, a), tapeFetch(p, a));
    for (const o of SEATS) {
      out.push(tapeFog(p, o, a), tapeInstants(p, o, a), tapeCreature(p, o, a), tapeDies(p, o, a));
      if (o !== a) out.push(tapeCombat(p, a, o, false), tapeCombat(p, a, o, true));
    }
  }
  for (const s of SOURCE_SEATS)
    for (const a of SEATS) {
      out.push(tapeSelfEnters(p, s, a), tapeSelfDies(p, s, a));
      if (a !== s) out.push(tapeSelfAttacks(p, s, a), tapeSelfBlocks(p, s, a));
    }
  return out;
}

/**
 * T-197 review: the saga tapes, every acting and active seat. Not in buildTapes yet: with them the card audit finds
 * the open silent-wrong class "a noncreature permanent is put into a graveyard from the battlefield" on 8 more cards
 * (Starfield Mystic, Femeref Enchantress …; engine-gaps.md); add them once that class is fixed. audit.test.ts holds
 * the sacrifice triggers (Mayhem Devil) to the oracle on them.
 */
export function sagaTapes(p: Probes): Tape[] {
  return SEATS.flatMap((a) => SEATS.map((o) => tapeSaga(p, o, a)));
}

/**
 * Plays one tape again as a whole game with the real card on its seat's battlefield from the start: through
 * engine.submit with the effects runtime, bots in every seat but the human's, their manual windows carried out as
 * at the table. Null for the tapes in which the card itself is cast or attacks (its cost and type vary).
 */
export function playOut(
  p: Probes,
  card: CompactCard,
  at: {
    readonly tape: string;
    readonly source: number;
    readonly actor: number;
    readonly active: number;
    readonly defender?: number;
  },
  human: number,
): Playout | null {
  REAL = { seat: at.source, card, human };
  try {
    const d = at.defender ?? (at.active + 1) % 4;
    const tape =
      at.tape === "fog"
        ? tapeFog(p, at.actor, at.active)
        : at.tape === "instants"
          ? tapeInstants(p, at.actor, at.active)
          : at.tape === "creature"
            ? tapeCreature(p, at.actor, at.active)
            : at.tape === "dies"
              ? tapeDies(p, at.actor, at.active)
              : at.tape === "saga"
                ? tapeSaga(p, at.actor, at.active)
                : at.tape === "land"
                  ? tapeLand(p, at.active)
                  : at.tape === "fetch"
                    ? tapeFetch(p, at.active)
                    : at.tape === "combat"
                      ? tapeCombat(p, at.active, d, false)
                      : at.tape === "combat-blocked"
                        ? tapeCombat(p, at.active, d, true)
                        : null;
    return tape?.playout ?? null;
  } catch (e) {
    return { human, triggers: 0, reminders: 0, windows: [], byHand: [], problems: [String(e)] };
  } finally {
    REAL = undefined;
  }
}
