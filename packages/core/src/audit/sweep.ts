/**
 * The deck sweep (T-196b): bot-vs-bot games of real decks through the engine with the effects runtime. Every move
 * is recorded: manual windows (and whether the bot carried them out by hand: bots hide parser gaps from the
 * table), "check whether this triggers" reminders, refusals of a bot's intent, triggers the engine couldn't place.
 * Invariants are checked after every move, and a broken one is a violation that fails the sweep:
 *
 *  - no trigger fires for a source whose condition is false (CR 603.2): the T-196a oracle reads the trigger
 *    condition from the card's text and gets the event in game terms; an automatic trigger it calls "silent" for
 *    every event the engine raised is a violation;
 *  - no permanent changes controller unless an effect about control did it (CR 108.4, 613.1b), its controller left
 *    the game (CR 800.4a), or a borrowed permanent went home;
 *  - mana pools are empty as each step ends (CR 500.4), except mana an effect keeps (CR 500.4, 106.4a);
 *  - state-based actions leave no illegal state: when a player is about to act, none applies (CR 704.3), and the
 *    game waits on priority, attackers or blockers.
 *
 * Deterministic for a seed: the same decks and seed play the same game.
 */
import type { CompactCard } from "../card.ts";
import { faceOf } from "../engine/cards.ts";
import type {
  Decision,
  GameEvent,
  GameSeatInput,
  GameState,
  Intent,
  TriggerEvent,
  TriggerInstance,
} from "../engine/index.ts";
import * as engine from "../engine/index.ts";
import { sbaView } from "../engine/sba.ts";
import * as sba from "../rules/sba/index.ts";
import * as turn from "../rules/turn/index.ts";
import type { TableCard } from "../table/types.ts";
import { abilityOf, type Keys, REMINDER, squash } from "./audit.ts";
import type { OracleAbility, OracleEvent, OracleObject, Verdict } from "./oracle.ts";
import { frontFace, readTriggers, typeWords, verdict } from "./oracle.ts";
import { scanCard, type TriggerRoute } from "./scan.ts";

/** A deck of the sweep: its commander(s) and the rest. */
export interface SweepDeck {
  readonly name: string;
  readonly commanders: readonly CompactCard[];
  readonly cards: readonly CompactCard[];
}

/**
 * What the ledger counts:
 *  - manual: a manual window (reason: resolve, cost, enter);
 *  - reminder: a "check whether this triggers" window (reason: why the runtime couldn't settle it);
 *  - refusal: the engine refused an intent a bot ranked (the bot fell back to its next one);
 *  - error: the runtime threw while looking for triggers (the engine went on as if nothing triggered).
 */
export type LedgerKind = "manual" | "reminder" | "refusal" | "error";

export interface Sighting {
  readonly card: string;
  readonly kind: LedgerKind;
  readonly reason: string;
  /** The window's text (or the refused intent), shortened. */
  readonly text: string;
  readonly seat: number;
  /** Where it happened: seed, move, turn and step ("s7 m412 t9 combat"). */
  readonly key: string;
  /** Windows: table actions the bot took by hand in it (0: closed without doing anything). */
  readonly byHand?: number;
}

export type ViolationKind =
  | "trigger-condition-false"
  | "control-changed"
  | "mana-not-emptied"
  | "sba-not-fixpoint"
  | "illegal-wait"
  | "engine-error";

export interface Violation {
  readonly kind: ViolationKind;
  readonly seed: number;
  /** Accepted moves before it (replay the seed up to this move). */
  readonly move: number;
  readonly turn: number;
  readonly step: string;
  readonly card?: string;
  readonly detail: string;
}

export interface TriggerTally {
  /** Trigger instances the runtime made (automatic) and reminders. */
  automatic: number;
  reminders: number;
  /** Instances the oracle placed and gave a firm verdict on. */
  checked: number;
  /** Reminders for a trigger whose condition the oracle says is false. */
  falseReminders: number;
}

export interface SweepGame {
  readonly seed: number;
  readonly decks: readonly string[];
  readonly turns: number;
  readonly moves: number;
  readonly end: "won" | "draw" | "turn cap" | "move cap" | "stuck" | "error";
  readonly winner: number | null;
  readonly sightings: readonly Sighting[];
  readonly violations: readonly Violation[];
  readonly triggers: TriggerTally;
}

export interface SweepOptions {
  readonly level?: engine.bots.BotLevel;
  /** Stop after this turn (default 40: ten rounds of four players). */
  readonly turnCap?: number;
  /** Stop after this many accepted moves (default 15000). */
  readonly moveCap?: number;
  /** A runtime to sweep instead of the effects runtime (tests pass a faulty one). */
  readonly runtime?: engine.AbilityRuntime;
}

const SAFE = new Set<Intent["type"]>([
  "passPriority",
  "answerDecision",
  "declareAttackers",
  "declareBlockers",
]);
const short = (s: string, n = 160): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const seatNo = (p: string): number => Number(p.slice(1));

// ------------------------------------------------------------------------------------------ the oracle side

interface CardRead {
  readonly face: { name: string; type: string; text: string };
  readonly abilities: readonly OracleAbility[];
  readonly keys: Keys;
  /** Scan routes of its triggered abilities, by the parser's ability text. */
  readonly routes: readonly { readonly text: string; readonly route: TriggerRoute }[];
}

const READS = new Map<string, CardRead>();

function readOf(card: CompactCard): CardRead {
  const hit = READS.get(card.oid);
  if (hit) return hit;
  const abilities = readTriggers(card);
  const scan = scanCard(card);
  const read: CardRead = {
    face: frontFace(card),
    abilities,
    keys: {
      condition: abilities.map((a) => squash(a.condition)),
      sentence: abilities.map((a) => squash(a.sentence)),
    },
    routes: scan.abilities.flatMap((a) => (a.route ? [{ text: a.text, route: a.route }] : [])),
  };
  READS.set(card.oid, read);
  return read;
}

function find(g: GameState, id: number): { card: TableCard; zone: string } | null {
  for (const p of g.table.players)
    for (const [zone, cards] of Object.entries(p.zones)) {
      const card = (cards as readonly TableCard[]).find((c) => c.id === id);
      if (card) return { card, zone };
    }
  const card = g.table.stack.find((c) => c.id === id);
  return card ? { card, zone: "stack" } : null;
}

/** The plain facts of a permanent or spell for the oracle; null when they can't be told (no card data, face down). */
function facts(
  g: GameState,
  card: TableCard | undefined,
  source: number,
  more: { readonly creature?: boolean; readonly hosts?: boolean } = {},
): OracleObject | null {
  if (!card || card.faceDown) return null;
  const data = Object.hasOwn(g.cards, card.face.oracleId) ? g.cards[card.face.oracleId] : undefined;
  if (!data) return null;
  const rec = g.permanents[String(card.id)];
  const types = new Set(typeWords(faceOf(data, rec?.face ?? 0).type));
  for (const t of g.mods?.types?.[String(card.id)] ?? []) types.add(t.toLowerCase());
  if (more.creature || (rec?.animations?.length ?? 0) > 0) types.add("creature");
  const src = find(g, source)?.card;
  return {
    controller: card.controller,
    isSource: card.id === source,
    hostsSource: more.hosts === true || (src?.attachedTo ?? null) === card.id,
    types: [...types],
    token: card.token,
  };
}

const ZONES = new Set(["graveyard", "hand", "exile", "library", "command"]);
const STEPS: Readonly<Record<string, "upkeep" | "draw" | "main1" | "combat" | "main2" | "end">> = {
  upkeep: "upkeep",
  draw: "draw",
  main1: "main1",
  beginCombat: "combat",
  main2: "main2",
  end: "end",
};

/**
 * What an engine event was, in the oracle's game terms, for one source. Where the event doesn't say (was the land
 * played or put onto the battlefield, was the creature sacrificed, is this the draw step's draw), the value that
 * lets more abilities trigger is taken: the sweep only flags a trigger the oracle calls silent, so it never guesses
 * against the engine. Events the oracle has no words for (counters, bending, class levels) give nothing.
 */
export function oracleEvents(g: GameState, e: TriggerEvent, source: number): OracleEvent[] {
  const at = (id: number): TableCard | undefined => find(g, id)?.card;
  const one = (f: (o: OracleObject) => OracleEvent, o: OracleObject | null): OracleEvent[] =>
    o ? [f(o)] : [];
  switch (e.kind) {
    case "enters":
      return one((object) => ({ kind: "enters", object, played: e.land }), facts(g, at(e.card), source));
    case "leaves": {
      if (!ZONES.has(e.to)) return [];
      const to = e.to as "graveyard" | "hand" | "exile" | "library" | "command";
      const o = facts(g, e.lki, source, {
        creature: e.dies,
        hosts: (e.attached ?? []).includes(source),
      });
      return one((object) => ({ kind: "leaves", object, to, sacrificed: e.sacrificed ?? true }), o);
    }
    case "attacks": {
      const attacks = g.combat?.attacks ?? [];
      const known = attacks.some((a) => a.card === e.card);
      return one(
        (object) => ({
          kind: "attacks",
          object,
          defender: e.defender,
          first: known ? attacks[0]?.card === e.card : true,
          attackers: known ? attacks.length : 99,
        }),
        facts(g, at(e.card), source),
      );
    }
    case "combatDamage": {
      const target = e.target === undefined ? undefined : at(e.target);
      const toTypes = target ? (facts(g, target, source)?.types ?? null) : [];
      if (toTypes === null) return [];
      return one(
        (object) => ({ kind: "damage", object, combat: true, toPlayer: e.player, toTypes }),
        facts(g, at(e.source), source),
      );
    }
    case "step": {
      const step = STEPS[e.step];
      return step ? [{ kind: "step", step }] : [];
    }
    case "cast":
      return one((object) => ({ kind: "cast", object, player: e.controller }), facts(g, at(e.card), source));
    case "draw":
      return e.count > 0 ? [{ kind: "draw", player: e.player, drawStep: false }] : [];
    case "life":
      return e.delta > 0
        ? [{ kind: "gainLife", player: e.player }]
        : e.delta < 0
          ? [{ kind: "loseLife", player: e.player }]
          : [];
    case "discard":
      return e.cards.length > 0 ? [{ kind: "discard", player: e.player }] : [];
    case "search":
      return e.library === e.player ? [{ kind: "search", player: e.player }] : [];
    case "tap":
      return e.cards.flatMap((id) =>
        one((object) => ({ kind: e.tapped ? "tapped" : "untapped", object }), facts(g, at(id), source)),
      );
    case "tappedForMana":
      return one((object) => ({ kind: "tappedForMana", object }), facts(g, e.lki ?? at(e.card), source));
    default:
      return [];
  }
}

/** Who controls the source of a trigger as the event happens (CR 603.3a; 603.10a for one that left). */
function sourceController(g: GameState, e: TriggerEvent, inst: TriggerInstance): number | null {
  if (e.kind === "leaves") {
    const left = (e.batch ?? (e.lki ? [e.lki] : [])).find((c) => c.id === inst.source);
    if (left) return left.controller;
  }
  const w = find(g, inst.source);
  if (!w) return null;
  return w.zone === "battlefield" || w.zone === "stack" ? w.card.controller : w.card.owner;
}

/** The source's face that is up: the oracle reads the front face only. */
function frontUp(g: GameState, source: number): boolean {
  return (g.permanents[String(source)]?.face ?? 0) === 0;
}

export interface TriggerCheck {
  readonly card: string;
  readonly ability: string;
  readonly reminder: boolean;
  /** silent: the oracle says no event of this kind could trigger it; none: no verdict (not placed, unread). */
  readonly verdict: Verdict | "none";
  readonly event: string;
  readonly controller: number | null;
  readonly active: number;
}

/** The oracle's verdict on one trigger instance the runtime made for an event. */
export function checkTrigger(g: GameState, e: TriggerEvent, inst: TriggerInstance): TriggerCheck {
  const data = inst.oracleId && Object.hasOwn(g.cards, inst.oracleId) ? g.cards[inst.oracleId] : undefined;
  const active = g.turn ? seatNo(g.turn.turn.active) : 0;
  const controller = sourceController(g, e, inst);
  const base = {
    card: inst.name,
    ability: inst.text,
    reminder: REMINDER.test(inst.text),
    event: e.kind,
    controller,
    active,
  };
  if (!data || controller === null || !frontUp(g, inst.source)) return { ...base, verdict: "none" };
  const read = readOf(data);
  const a = abilityOf(read.face, read.keys, inst);
  const ability = read.abilities[a];
  if (!ability?.alternatives) return { ...base, verdict: "none" };
  const events = oracleEvents(g, e, inst.source);
  if (events.length === 0) return { ...base, verdict: "none" };
  let any: Verdict = "silent";
  for (const event of events) {
    const v = verdict(ability, { controller, active, event });
    if (v === "fires") return { ...base, ability: ability.text, verdict: "fires" };
    if (v === "unknown") any = "unknown";
  }
  return { ...base, ability: ability.text, verdict: any };
}

/** Why the runtime made a reminder instead of a trigger (scan routes of the card's ability). */
function reminderReason(g: GameState, inst: TriggerInstance, check: TriggerCheck): string {
  if (check.verdict === "silent") return "condition false (the oracle says it did not trigger)";
  if (/— check this trigger: /.test(inst.text)) return "a static may change this trigger";
  const data = inst.oracleId && Object.hasOwn(g.cards, inst.oracleId) ? g.cards[inst.oracleId] : undefined;
  const route = data
    ? readOf(data).routes.find((r) => r.text && inst.text.endsWith(r.text))?.route
    : undefined;
  if (route === "words") return "unreadable trigger (matched by its words)";
  if (route === "reminder") return "no engine event for this trigger";
  return "the event can't settle it";
}

/** Names of the statics a window or reminder text opens with ('Horizon Explorer: "Lands …"; Metallic Mimic: "…"'). */
function staticNames(prefix: string): string {
  return [...prefix.matchAll(/(?:^|; )([^:;"]+): "/g)].map((m) => m[1]).join(", ");
}

/**
 * Why a manual window is open, from its reason and text: a static the runtime doesn't apply may change the
 * effect (CR 616.1), an action the runtime can't take is left to the player (CR 608.2), a triggered ability may
 * trigger an additional time (CR 603.2d), or the text isn't automated at all.
 */
export function windowReason(d: Extract<Decision, { kind: "manual" }>, fromTrigger?: string): string {
  const hazard = /^(.*?) may change this\. Resolve by hand: /.exec(d.text);
  if (hazard) return `a static may change it: ${staticNames(hazard[1] as string)}`;
  const doubled = /^(.*?) — (?:this may trigger an additional time|check this trigger)/.exec(d.text);
  if (doubled) return `a static changes this trigger: ${staticNames(doubled[1] as string)}`;
  if (fromTrigger) return fromTrigger;
  const part = /^Do by hand: (.+?) — /.exec(d.text);
  if (part)
    return `${d.reason}: part not automated (${(part[1] as string).replace(/\d+/g, "N").slice(0, 80)})`;
  return `${d.reason}: not automated`;
}

// ------------------------------------------------------------------------------------------- invariants

function stepKey(g: GameState): string {
  return g.turn ? `${g.turn.turn.number}:${g.turn.turn.step}` : "";
}

/** CR 500.4: mana left in a pool after a step ended (mana a "keep" effect holds is fine). */
export function manaLeft(before: GameState, after: GameState): string[] {
  if (after.phase !== "playing" || !before.turn || !after.turn || stepKey(before) === stepKey(after))
    return [];
  const sameTurn = before.turn.turn.number === after.turn.turn.number;
  const out: string[] = [];
  after.pools.forEach((pool, seat) => {
    const lost = pool.units.filter((u) => !(u.keep === "always" || (u.keep === "endOfTurn" && sameTurn)));
    if (lost.length > 0)
      out.push(
        `seat ${seat} still has ${lost.map((u) => u.type).join("")} after ${before.turn?.turn.step} ended`,
      );
  });
  return out;
}

/** CR 704.3 + the turn structure: nothing left to do by the engine when a player is about to act. */
export function illegalState(g: GameState): { sba: string[]; wait: string[] } {
  const out = { sba: [] as string[], wait: [] as string[] };
  if (g.phase !== "playing" || !g.turn || g.ruleMode === "off") return out;
  if (g.decisions.length > 0 || g.undoRequest !== null) return out;
  const who = turn.whoActs(g.turn);
  if (!["priority", "declareAttackers", "declareBlockers", "gameOver"].includes(who.kind))
    out.wait.push(`the game waits on ${who.kind}`);
  const pending = sba.checkStateBasedActions(sbaView(g)).filter((a) => a.kind !== "set-protector");
  if (pending.length > 0) out.sba.push(pending.map((a) => `${a.kind} (CR ${a.rule})`).join(", "));
  return out;
}

/** Permanents whose controller changed in a move, with no reason for it in the move. */
export function controlChanges(
  before: GameState,
  after: GameState,
  events: readonly GameEvent[],
  borrowed: ReadonlySet<number>,
): { id: number; name: string; from: number; to: number }[] {
  const was = new Map<number, number>();
  for (const p of before.table.players) for (const c of p.zones.battlefield) was.set(c.id, c.controller);
  const changed: { id: number; name: string; from: number; to: number }[] = [];
  for (const p of after.table.players)
    for (const c of p.zones.battlefield) {
      const from = was.get(c.id);
      if (from !== undefined && from !== c.controller)
        changed.push({ id: c.id, name: c.face.name, from, to: c.controller });
    }
  if (changed.length === 0) return [];
  // A player left: borrowed permanents went home (CR 800.4a).
  if (after.left.filter((l) => l !== null).length > before.left.filter((l) => l !== null).length) return [];
  // An effect about control resolved or was logged in this move (gain, exchange, end of a control effect).
  const resolved = Object.values(before.stack)
    .filter((d) => !Object.hasOwn(after.stack, d.id) || after.stack[d.id] !== d)
    .map((d) => d.text);
  const said = [...events.map((e) => e.text), ...resolved];
  if (said.some((t) => /\bcontrol\b/i.test(t))) return [];
  return changed.filter((c) => !(borrowed.has(c.id) && c.to === ownerOf(after, c.id)));
}

function ownerOf(g: GameState, id: number): number | undefined {
  return find(g, id)?.card.owner;
}

// ------------------------------------------------------------------------------------------------ a game

/** Seat inputs for the decks (names made unique: the same deck may sit twice). */
export function seatsFor(decks: readonly SweepDeck[]): GameSeatInput[] {
  return decks.map((d, i) => ({
    name: `${d.name} (${i + 1})`,
    commanders: d.commanders.map((card) => ({ card })),
    cards: d.cards.map((card) => ({ card })),
  }));
}

interface OpenWindow {
  readonly d: Extract<Decision, { kind: "manual" }>;
  readonly key: string;
  readonly reason: string;
  byHand: number;
}

/** Plays one game of bots and records everything (see the file comment). */
export function playSweepGame(decks: readonly SweepDeck[], seed: number, opts: SweepOptions = {}): SweepGame {
  const level = opts.level ?? "basic";
  const turnCap = opts.turnCap ?? 40;
  const moveCap = opts.moveCap ?? 15000;
  const base = opts.runtime ?? engine.effectsRuntime;
  const sightings: Sighting[] = [];
  const violations: Violation[] = [];
  const tally: TriggerTally = { automatic: 0, reminders: 0, checked: 0, falseReminders: 0 };
  const names = decks.map((d) => d.name);
  let s: GameState;
  let moves = 0;
  const where = (g: GameState): { turn: number; step: string } => ({
    turn: g.turn?.turn.number ?? 0,
    step: g.turn?.turn.step ?? g.phase,
  });
  const key = (g: GameState): string => {
    const w = where(g);
    return `s${seed} m${moves} t${w.turn} ${w.step}`;
  };
  const violate = (g: GameState, kind: ViolationKind, detail: string, card?: string): void => {
    violations.push({ kind, seed, move: moves, ...where(g), ...(card ? { card } : {}), detail });
  };

  // Trigger checks made while a move is tried; kept only when the engine accepts it.
  let pending: { g: GameState; e: TriggerEvent; out: readonly TriggerInstance[] }[] = [];
  const reminderWhy = new Map<string, string>();
  const runtime: engine.AbilityRuntime = {
    ...base,
    triggersFor: (g, e) => {
      let out: readonly TriggerInstance[];
      try {
        out = base.triggersFor(g, e);
      } catch (err) {
        sightings.push({
          card: "(runtime)",
          kind: "error",
          reason: "triggersFor threw",
          text: short(err instanceof Error ? err.message : String(err)),
          seat: -1,
          key: key(g),
        });
        throw err;
      }
      pending.push({ g, e, out });
      return out;
    },
  };
  const commitTriggers = (): void => {
    for (const { g, e, out } of pending)
      for (const inst of out) {
        const check = checkTrigger(g, e, inst);
        if (check.reminder) tally.reminders++;
        else tally.automatic++;
        if (check.verdict === "fires" || check.verdict === "silent") tally.checked++;
        if (check.reminder) {
          if (check.verdict === "silent") tally.falseReminders++;
          reminderWhy.set(`${inst.source}|${inst.text}`, reminderReason(g, inst, check));
        } else if (check.verdict === "silent")
          violate(
            g,
            "trigger-condition-false",
            `${short(check.ability, 200)} | engine event ${e.kind}; source controlled by seat ${check.controller}, active seat ${check.active}`,
            check.card,
          );
      }
    pending = [];
  };

  const created = engine.createGame(seatsFor(decks), { seed, skipDeckValidation: true });
  if (!created.ok) {
    violations.push({
      kind: "engine-error",
      seed,
      move: 0,
      turn: 0,
      step: "setup",
      detail: created.errors.join("; "),
    });
    return {
      seed,
      decks: names,
      turns: 0,
      moves: 0,
      end: "error",
      winner: null,
      sightings,
      violations,
      triggers: tally,
    };
  }
  s = created.state;
  // Every pass is a move of its own: a step change is then always one move (the mana check reads it).
  for (let seat = 0; seat < decks.length; seat++) {
    const r = engine.submit(s, { type: "setAutoPass", on: false }, seat, { runtime });
    if (r.ok) s = r.state;
  }
  pending = [];
  const rngs = decks.map((_, i) => engine.bots.createRng(seed * 1009 + i * 7 + 1));
  const open = new Map<string, OpenWindow>();
  const borrowed = new Set<number>();
  let lastActor = -1;
  let seen = new Map<string, number>();
  let end: SweepGame["end"] = "move cap";

  const closeWindow = (w: OpenWindow): void => {
    const d = w.d;
    const reminder = REMINDER.test(d.text);
    sightings.push({
      card: d.card?.name ?? "(no card)",
      kind: reminder ? "reminder" : "manual",
      reason: windowReason(
        d,
        reminder ? (reminderWhy.get(`${d.card?.id ?? -1}|${d.text}`) ?? "reminder") : undefined,
      ),
      text: short(d.text),
      seat: d.seat,
      key: w.key,
      byHand: w.byHand,
    });
  };

  while (moves < moveCap) {
    if (s.phase === "ended") {
      end = s.result?.winner === null ? "draw" : "won";
      break;
    }
    if ((s.turn?.turn.number ?? 0) > turnCap) {
      end = "turn cap";
      break;
    }
    const actor = engine.pendingActors(s)[0];
    if (actor === undefined) {
      violate(s, "engine-error", "deadlock: nobody must act");
      end = "error";
      break;
    }
    if (actor !== lastActor) {
      seen = new Map();
      lastActor = actor;
    }
    const rng = rngs[actor] ?? engine.bots.createRng(seed);
    let ranked: Intent[];
    try {
      ranked = [...engine.bots.botRank(s, actor, level, rng, runtime).intents];
    } catch (err) {
      violate(s, "engine-error", `bot failed: ${err instanceof Error ? err.message : String(err)}`);
      end = "error";
      break;
    }
    let accepted: { state: GameState; events: readonly GameEvent[] } | null = null;
    for (const intent of ranked) {
      const k = JSON.stringify(intent);
      const times = seen.get(k) ?? 0;
      if (!SAFE.has(intent.type) && times >= 3) continue;
      pending = [];
      let r: engine.SubmitResult;
      try {
        r = engine.submit(s, intent, actor, { runtime });
      } catch (err) {
        pending = [];
        violate(
          s,
          "engine-error",
          `submit threw on ${intent.type}: ${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }
      if (!r.ok) {
        pending = [];
        const card = (intent as { card?: unknown }).card;
        const name = typeof card === "number" ? (find(s, card)?.card.face.name ?? "(unknown)") : "(none)";
        sightings.push({
          card: name,
          kind: "refusal",
          reason: `${intent.type}: ${r.error.code}`,
          text: short(r.error.message),
          seat: actor,
          key: key(s),
        });
        continue;
      }
      seen.set(k, times + 1);
      accepted = r;
      break;
    }
    if (!accepted) {
      end = "stuck";
      sightings.push({
        card: "(bot)",
        kind: "refusal",
        reason: "stuck: every ranked intent refused",
        text: "",
        seat: actor,
        key: key(s),
      });
      break;
    }
    const before = s;
    const after = accepted.state;
    moves++;
    commitTriggers();
    // Windows: what the bot did in them, which ones opened and closed.
    for (const e of accepted.events)
      if (e.kind === "manual" && e.text.includes("(by hand)"))
        for (const w of open.values()) if (w.d.seat === e.seat) w.byHand++;
    const now = new Set<string>();
    for (const d of after.decisions) {
      if (d.kind !== "manual") continue;
      now.add(d.id);
      if (!open.has(d.id)) open.set(d.id, { d, key: key(after), reason: d.reason, byHand: 0 });
    }
    for (const [id, w] of open)
      if (!now.has(id)) {
        closeWindow(w);
        open.delete(id);
      }
    // Invariants.
    for (const c of controlChanges(before, after, accepted.events, borrowed))
      violate(
        after,
        "control-changed",
        `${c.name} (id ${c.id}) went from seat ${c.from} to seat ${c.to}`,
        c.name,
      );
    for (const p of after.table.players)
      for (const c of p.zones.battlefield) if (c.controller !== c.owner) borrowed.add(c.id);
    for (const m of manaLeft(before, after)) violate(after, "mana-not-emptied", m);
    const bad = illegalState(after);
    for (const x of bad.sba) violate(after, "sba-not-fixpoint", x);
    for (const x of bad.wait) violate(after, "illegal-wait", x);
    s = after;
    // One violation of a kind per game is enough to reproduce it; stop a game that went wrong early.
    if (violations.length >= 25) {
      end = "error";
      break;
    }
  }
  for (const w of open.values()) closeWindow(w);
  return {
    seed,
    decks: names,
    turns: s.turn?.turn.number ?? 0,
    moves,
    end,
    winner: s.result?.winner ?? null,
    sightings,
    violations,
    triggers: tally,
  };
}
