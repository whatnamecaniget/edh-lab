/**
 * The trigger audit (T-196a): the oracle against the engine. For a card with triggered abilities, the card takes
 * the placeholder's place in every tape (tapes.ts), the effects runtime's triggersFor is asked again for every
 * recorded engine event, and its answer is compared with the oracle's verdict on what the driver wrote down.
 *
 * Classes of findings:
 *  - fires-wrong: an automatic trigger where the oracle says it doesn't trigger (or more often than it can).
 *  - window-wrong: a "check whether this triggers" reminder (a manual window, which bots carry out) where the
 *    oracle says it doesn't trigger.
 *  - silent-wrong: nothing, where the oracle says it triggers (no-event: the engine raised no event for it).
 *  - not-automated: a reminder where it does trigger (correct, but by hand).
 */
import type { CompactCard } from "../card.ts";
import type { GameState, TriggerEvent, TriggerInstance } from "../engine/index.ts";
import * as engine from "../engine/index.ts";
import type { TableCard } from "../table/types.ts";
import type { OracleAbility, OracleEvent, OracleObject, Verdict } from "./oracle.ts";
import { frontFace, readTriggers, selfText, typeWords, verdict } from "./oracle.ts";
import type { Probes, Tape } from "./tapes.ts";
import { PLACEHOLDER, playOut, SELF_PLACEHOLDER, SOURCE_SEATS } from "./tapes.ts";

export type FindingClass = "fires-wrong" | "window-wrong" | "silent-wrong" | "no-event" | "not-automated";

export interface Finding {
  readonly card: string;
  readonly oid: string;
  /** The ability's text. */
  readonly ability: string;
  readonly cls: FindingClass;
  /** How many scenarios showed it. */
  readonly count: number;
  /** The first scenario that showed it. */
  readonly example: {
    readonly tape: string;
    readonly step: string;
    /** Seats: the card's controller, the acting seat, the active player. */
    readonly source: number;
    readonly actor: number;
    readonly active: number;
    /** Combat tapes: the seat attacked. */
    readonly defender?: number;
    readonly event: string;
    readonly oracle: Verdict;
    readonly engine: string;
  };
  /** The example played out as a whole game with bots, once per human seat (confirm). */
  readonly played?: {
    /** Games in which the finding showed again, of how many. */
    readonly confirmed: number;
    readonly of: number;
    /** What a bot did by hand in the window of a trigger that didn't trigger. */
    readonly byHand: readonly string[];
  };
}

export interface CardAudit {
  readonly card: string;
  readonly oid: string;
  /** Triggered abilities the oracle found on the front face, and how many it could read. */
  readonly abilities: number;
  readonly read: number;
  /** Scenarios with a firm oracle verdict that were compared. */
  readonly compared: number;
  readonly findings: readonly Finding[];
  /** Trigger instances of the card the oracle has no ability for (keyword triggers, a face the oracle skips). */
  readonly unmatched: number;
}

const PERMANENT = /\b(?:Creature|Artifact|Enchantment|Land|Planeswalker|Battle)\b/;

/** Cards the audit covers: a permanent on its front face with at least one triggered paragraph. */
export function auditable(card: CompactCard): boolean {
  return PERMANENT.test(frontFace(card).type) && readTriggers(card).length > 0;
}

/** The game with this card in the place of the seat's placeholder (wherever the placeholder is). */
export function withCard(g: GameState, seat: number, placeholder: string, card: CompactCard): GameState {
  const swap = (c: TableCard): TableCard =>
    c.owner === seat && c.face.name === placeholder
      ? { ...c, face: { ...c.face, oracleId: card.oid, name: card.name } }
      : c;
  // The placeholder is never in a library, in exile or in the command zone.
  const players = g.table.players.map((p) =>
    p.seat !== seat
      ? p
      : {
          ...p,
          zones: {
            ...p.zones,
            battlefield: p.zones.battlefield.map(swap),
            graveyard: p.zones.graveyard.map(swap),
            hand: p.zones.hand.map(swap),
          },
        },
  );
  return {
    ...g,
    table: { ...g.table, players, stack: g.table.stack.map(swap) },
    cards: { ...g.cards, [card.oid]: card },
  };
}

function withCardEvent(
  e: TriggerEvent,
  seat: number,
  placeholder: string,
  card: CompactCard,
  creature: boolean,
): TriggerEvent {
  if (e.kind !== "leaves") return e;
  const swap = (c: TableCard): TableCard =>
    c.owner === seat && c.face.name === placeholder
      ? { ...c, face: { ...c.face, oracleId: card.oid, name: card.name } }
      : c;
  const own = e.lki?.owner === seat && e.lki.face.name === placeholder;
  return {
    ...e,
    ...(own ? { oracleId: card.oid, dies: e.dies && creature } : {}),
    ...(e.lki ? { lki: swap(e.lki) } : {}),
    ...(e.batch ? { batch: e.batch.map(swap) } : {}),
  };
}

/** A "check whether this triggers" or "check this trigger" reminder (whatever else the runtime writes around it). */
export const REMINDER = /^Check whether this triggers|— check this trigger: /;
/** The runtime's notice that a control-changing Aura left (CR 611.3a): not a trigger, so it places no ability. */
const NOT_A_TRIGGER = /: its control effect ends\b/;
/**
 * Text reduced to what both sides write alike. The parser's normaliser turns "enters the battlefield" into
 * "enters" (rules/effects/text.ts), so the engine's trigger text has it and the card's text may not.
 */
export const squash = (text: string): string =>
  text
    .replace(/enters the battlefield/g, "enters")
    .toLowerCase()
    .replace(/[^a-z0-9~]/g, "");

export interface Keys {
  /** The trigger condition and the whole sentence of each oracle ability, squashed. */
  readonly condition: readonly string[];
  readonly sentence: readonly string[];
}

function sameStart(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * Which oracle ability an engine trigger instance belongs to (-1: none): the one whose condition stands first in
 * its text (a reminder puts words of its own before the ability's text; an ability can quote another one further
 * on); of several with the same condition (Palace Jailer's two "When ~ enters"), the one that goes on alike.
 */
export function abilityOf(face: { name: string; type: string }, keys: Keys, inst: TriggerInstance): number {
  const k = squash(selfText(face.name, inst.text, /\bLegendary\b/.test(face.type)));
  let best = -1;
  let at = Number.POSITIVE_INFINITY;
  let score = -1;
  keys.condition.forEach((c, i) => {
    const where = c.length === 0 ? -1 : k.indexOf(c);
    if (where < 0 || where > at) return;
    const s = sameStart(k.slice(where), keys.sentence[i] as string);
    if (where < at || s > score) {
      best = i;
      at = where;
      score = s;
    }
  });
  return best;
}

function show(e: OracleEvent): string {
  const o = "object" in e ? e.object : undefined;
  const who = o ? (o.isSource ? "itself" : `${o.types.join(" ")} of seat ${o.controller}`) : "";
  const player = "player" in e ? ` by seat ${e.player}` : "";
  const extra =
    e.kind === "leaves"
      ? ` to ${e.to}${e.sacrificed ? " (sacrificed)" : ""}`
      : e.kind === "damage"
        ? e.toPlayer === null
          ? " to a creature"
          : ` to seat ${e.toPlayer}`
        : e.kind === "attacks"
          ? ` seat ${e.defender}`
          : e.kind === "step"
            ? ` ${e.step}`
            : e.kind === "enters" && e.played
              ? " (played)"
              : e.kind === "draw" && e.drawStep
                ? " (draw step)"
                : "";
  return e.kind + (who ? ` ${who}` : "") + player + extra;
}

interface Tally {
  count: number;
  example: Finding["example"];
}

/** Audits one card against the tapes (runtime: the effects runtime; a test passes a faulty one). */
export function auditCard(
  card: CompactCard,
  tapes: readonly Tape[],
  runtime: Pick<engine.AbilityRuntime, "triggersFor"> = engine.effectsRuntime,
): CardAudit {
  const face = frontFace(card);
  const abilities: readonly OracleAbility[] = readTriggers(card);
  const keys: Keys = {
    condition: abilities.map((a) => squash(a.condition)),
    sentence: abilities.map((a) => squash(a.sentence)),
  };
  const types = typeWords(face.type);
  const creature = types.includes("creature");
  const doubles = /triggers? an additional time/i.test(face.text);
  const found = new Map<string, Tally>();
  let compared = 0;
  let unmatched = 0;
  const note = (
    ability: number,
    cls: FindingClass,
    tape: Tape,
    step: string,
    source: number,
    active: number,
    event: OracleEvent,
    oracle: Verdict,
    says: string,
  ): void => {
    const k = `${ability}|${cls}`;
    const t = found.get(k);
    if (t) t.count++;
    else
      found.set(k, {
        count: 1,
        example: {
          tape: tape.id,
          ...(tape.defender !== undefined ? { defender: tape.defender } : {}),
          step,
          source,
          actor: tape.actor,
          active,
          event: show(event),
          oracle,
          engine: says,
        },
      });
  };
  for (const tape of tapes) {
    if (tape.problems.length > 0) continue;
    const self = tape.self !== undefined;
    // A card that isn't a creature can't attack or block (CR 508.1a, 509.1a).
    if (self && !creature && (tape.id === "self-attacks" || tape.id === "self-blocks")) continue;
    const placeholder = self ? SELF_PLACEHOLDER : PLACEHOLDER;
    for (const seat of self ? [tape.self as number] : SOURCE_SEATS) {
      const source: OracleObject = {
        controller: seat,
        isSource: true,
        hostsSource: false,
        types,
        token: false,
      };
      // Group what happened by the engine event that stands for it.
      const byCall = new Map<number, number[]>();
      tape.events.forEach((ev, i) => {
        if (self && tape.id === "self-enters" && !("object" in ev.event && ev.event.object.isSource)) return;
        const c = ev.calls[0] ?? -1 - i;
        const list = byCall.get(c);
        if (list) list.push(i);
        else byCall.set(c, [i]);
      });
      for (const [call, evs] of byCall) {
        const auto = abilities.map(() => 0);
        const reminders = abilities.map(() => 0);
        // A trigger of the card the audit can't place: no verdict for this event (never "nothing happened").
        let unplaced = false;
        if (call >= 0) {
          const rec = tape.calls[call];
          if (!rec) continue;
          const g = withCard(rec.state, seat, placeholder, card);
          const e = withCardEvent(rec.event, seat, placeholder, card, creature);
          for (const inst of runtime.triggersFor(g, e)) {
            if (inst.oracleId !== card.oid) continue;
            if (NOT_A_TRIGGER.test(inst.text)) {
              unmatched++;
              continue;
            }
            const a = abilityOf(face, keys, inst);
            if (a < 0) {
              unmatched++;
              unplaced = true;
            } else if (REMINDER.test(inst.text)) (reminders[a] as number)++;
            else (auto[a] as number)++;
          }
        }
        if (unplaced) continue;
        abilities.forEach((ability, a) => {
          if (!ability.alternatives) return;
          let min = 0;
          let max = 0;
          let first: { event: OracleEvent; active: number; step: string; v: Verdict } | undefined;
          for (const i of evs) {
            const ev = tape.events[i];
            if (!ev) continue;
            const event =
              "object" in ev.event && ev.event.object.isSource ? { ...ev.event, object: source } : ev.event;
            const v = verdict(ability, { controller: seat, active: ev.active, event: event as OracleEvent });
            if (v === "fires") min++;
            if (v !== "silent") max++;
            if (!first || (v === "fires" && first.v !== "fires"))
              first = { event: event as OracleEvent, active: ev.active, step: ev.step, v };
          }
          if (!first) return;
          const A = auto[a] as number;
          const R = reminders[a] as number;
          if (min === max) compared++;
          const says =
            A > 0
              ? `triggers${A > 1 ? ` x${A}` : ""}`
              : R > 0
                ? "reminder"
                : call < 0
                  ? "no engine event"
                  : "nothing";
          const at = (cls: FindingClass, v: Verdict): void =>
            note(a, cls, tape, first.step, seat, first.active, first.event, v, says);
          // More triggers than events: not a finding for a card whose own static makes abilities trigger an
          // additional time (Veyran, Voice of Duality doubles its own magecraft; CR 603.2d).
          if (A > max && (max === 0 || !doubles)) at("fires-wrong", max === 0 ? "silent" : "fires");
          else if (R > 0 && max === 0) at("window-wrong", "silent");
          else if (A === 0 && R === 0 && min > 0) at(call < 0 ? "no-event" : "silent-wrong", "fires");
          else if (A === 0 && R > 0 && min > 0) at("not-automated", "fires");
          else if (A > 0 && A < min) at("silent-wrong", "fires");
        });
      }
    }
  }
  const findings: Finding[] = [];
  for (const [k, t] of found) {
    const [a, cls] = k.split("|") as [string, FindingClass];
    findings.push({
      card: card.name,
      oid: card.oid,
      ability: abilities[Number(a)]?.text ?? "",
      cls,
      count: t.count,
      example: t.example,
    });
  }
  return {
    card: card.name,
    oid: card.oid,
    abilities: abilities.length,
    read: abilities.filter((a) => a.alternatives !== null).length,
    compared,
    findings,
    unmatched,
  };
}

/** Seats the human sits in for the play-outs: the two table layouts the owner plays. */
export const HUMAN_SEATS = [0, 2] as const;

/**
 * Plays a finding's example out as a whole game through engine.submit, with bots in every seat but the human's
 * (their manual windows carried out as at the table), for the human in seat 0 and in seat 2. The finding stands
 * in a game when the card's trigger went on the stack (fires-wrong), a window about the card opened
 * (window-wrong), or nothing of the card happened (silent-wrong, no-event).
 */
export function confirm(p: Probes, card: CompactCard, f: Finding): Finding {
  if (f.cls === "not-automated" || f.example.tape.startsWith("self-")) return f;
  let confirmed = 0;
  let of = 0;
  const byHand: string[] = [];
  for (const human of HUMAN_SEATS) {
    const play = playOut(p, card, f.example, human);
    if (!play || play.problems.length > 0) continue;
    of++;
    const window = play.windows.some((w) => w.card === card.name);
    if (
      f.cls === "fires-wrong"
        ? play.triggers > 0
        : f.cls === "window-wrong"
          ? window
          : play.triggers + play.reminders === 0
    )
      confirmed++;
    if (f.cls === "window-wrong")
      for (const line of play.byHand) if (!byHand.includes(line)) byHand.push(line);
  }
  return of === 0 ? f : { ...f, played: { confirmed, of, byHand } };
}
