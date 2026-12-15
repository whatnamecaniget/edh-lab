/**
 * Triggered abilities from parsed oracle text (T-172, CR 603): which abilities of which permanents an engine
 * event triggers, with the event's context for the interpreter (trigger object and player, event amount, the
 * source's last known information) and the target specs of the targeting parser (chosen per CR 603.3d).
 * An intervening "if" (CR 603.4) is checked here and again on resolution.
 */
import type { CompactCard } from "../../card.ts";
import * as fx from "../../rules/effects/index.ts";
import type { TargetSpec } from "../../rules/targeting/index.ts";
import type { TableCard } from "../../table/types.ts";
import { cardData, faceAbilities } from "../cards.ts";
import { battlefield, info, isLiving, locate, pid } from "../core.ts";
import type { TriggerEvent, TriggerInstance } from "../runtime.ts";
import type { GameState } from "../types.ts";
import { parsedAbilities, toWorld, wobject } from "./world.ts";

/** What a trigger instance carries to its resolution (plain JSON). */
export interface TriggerData {
  readonly t172: 1;
  readonly oracleId: string;
  readonly face: number;
  /** Index into the face's parsed abilities. */
  readonly ability: number;
  readonly triggerObject?: string;
  readonly triggerPlayer?: string;
  readonly defendingPlayer?: string;
  readonly eventAmount?: number;
  readonly sourceLki?: fx.WObject;
  /** The source's id when it triggered ("source:ability" for "only once each turn"). */
  readonly once?: string;
}

export const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9{}+~/-]/g, "");

/** The targeting parser's specs for an ability (matched by text); null when its targets weren't parsed. */
export function specsFor(card: CompactCard, face: number, text: string): readonly TargetSpec[] | null {
  const want = norm(text);
  const hit = faceAbilities(card, face).find((a) => {
    const t = norm(a.text);
    return t.length > 0 && (t === want || want.endsWith(t));
  });
  if (!hit) return null;
  return hit.unparsed.length > 0 ? null : hit.targets;
}

const hasTargets = (e: unknown): boolean => JSON.stringify(e).includes('"kind":"Target"');

interface Source {
  readonly card: TableCard;
  /** The object as the trigger sees it (CR 603.10a: as it last existed, for a source that left). */
  readonly self: fx.WObject;
  readonly left: boolean;
}

function triggersOf(t: fx.Trigger): readonly fx.Trigger[] {
  return t.kind === "AnyOf" ? t.triggers : [t];
}

/** Does the event's object fit the trigger subject of `src`? */
function subjectFits(
  world: fx.EffectWorld,
  subject: fx.TriggerSubject,
  src: Source,
  obj: fx.WObject,
  isSelf: boolean,
): boolean {
  if (subject.kind === "Self") return isSelf;
  if (subject.kind === "Attached")
    return src.card.attachedTo !== null && obj.id === String(src.card.attachedTo);
  if (isSelf)
    return subject.orSelf === true || (!subject.filter.other && fits(world, subject.filter, obj, src));
  return fits(world, subject.filter, obj, src);
}

function fits(world: fx.EffectWorld, f: fx.Filter, obj: fx.WObject, src: Source): boolean {
  const ctx: fx.EffectContext = { controller: src.self.controller, source: src.self.id };
  try {
    return fx.matchesFilter(world, { ...obj, zone: f.zone }, f, ctx);
  } catch {
    return false;
  }
}

function relation(who: "you" | "opponent" | "any" | "each", controller: string, player: string): boolean {
  if (who === "any" || who === "each") return true;
  return who === "you" ? controller === player : controller !== player;
}

const STEP: Readonly<Record<string, fx.Step>> = {
  upkeep: "Upkeep",
  draw: "Draw",
  beginCombat: "BeginningOfCombat",
  end: "End",
};

/** CR 603.2: abilities that trigger on this event. */
export function triggersFor(g: GameState, event: TriggerEvent): TriggerInstance[] {
  if (!g.turn) return [];
  const sources: Source[] = battlefield(g.table)
    .filter((c) => isLiving(g, c.controller) && !c.faceDown)
    .map((card) => ({ card, self: wobject(g, card, "battlefield"), left: false }));
  if (event.kind === "leaves") {
    // CR 603.10a: leaves-the-battlefield abilities look back in time: the leaving permanents count too.
    for (const card of event.batch ?? (event.lki ? [event.lki] : []))
      if (isLiving(g, card.controller) && !card.faceDown)
        sources.push({ card, self: wobject(g, card, "battlefield", 0), left: true });
  }
  let world: fx.EffectWorld | null = null;
  const W = (): fx.EffectWorld => {
    world ??= toWorld(g);
    return world;
  };
  const out: TriggerInstance[] = [];
  const consider = (src: Source, extra: Partial<TriggerData>, fires: (t: fx.Trigger) => number) => {
    const data = cardData(g, src.card);
    if (!data) return;
    const face = src.left ? 0 : (info(g, src.card.id)?.face ?? 0);
    parsedAbilities(data, face).forEach((a, index) => {
      if (a.kind !== "Triggered") return;
      let times = 0;
      for (const t of triggersOf(a.trigger)) times = Math.max(times, fires(t));
      if (times <= 0) return;
      const ctx: fx.EffectContext = {
        controller: src.self.controller,
        source: src.self.id,
        ...(extra.triggerObject ? { triggerObject: extra.triggerObject } : {}),
        ...(extra.triggerPlayer ? { triggerPlayer: extra.triggerPlayer } : {}),
        ...(extra.eventAmount !== undefined ? { eventAmount: extra.eventAmount } : {}),
      };
      // CR 603.4: an intervening "if" must be true when the event happens.
      if (a.condition && fx.conditionHolds(W(), a.condition, ctx) === false) return;
      const specs = specsFor(data, face, a.text);
      const manual = specs === null && hasTargets(a.effect);
      const td: TriggerData = {
        t172: 1,
        oracleId: data.oid,
        face,
        ability: index,
        ...extra,
        ...(src.left ? { sourceLki: src.self } : {}),
        ...(a.oncePerTurn ? { once: `${src.card.id}:${index}` } : {}),
      };
      for (let i = 0; i < Math.min(times, 20); i++)
        out.push({
          controller: src.card.controller,
          source: src.card.id,
          name: src.card.face.name,
          text: a.text,
          oracleId: data.oid,
          ...(specs && specs.length > 0 ? { targets: specs } : {}),
          ...(manual ? {} : { data: td }),
        });
    });
  };
  switch (event.kind) {
    case "enters": {
      const w = locate(g.table, event.card);
      if (w?.zone !== "battlefield") return [];
      const obj = wobject(g, w.card, "battlefield");
      for (const src of sources)
        consider(src, { triggerObject: obj.id, triggerPlayer: obj.controller }, (t) =>
          t.kind === "EntersBattlefield" &&
          (!t.untapped || !w.card.tapped) &&
          subjectFits(W(), t.subject, src, obj, src.card.id === event.card)
            ? 1
            : 0,
        );
      break;
    }
    case "leaves": {
      if (!event.lki) return [];
      const obj = wobject(g, event.lki, "battlefield", 0);
      const now = event.card > 0 ? String(event.card) : obj.id;
      for (const src of sources)
        consider(src, { triggerObject: now, triggerPlayer: obj.controller }, (t) =>
          ((t.kind === "Dies" && event.dies) || t.kind === "LeavesBattlefield") &&
          subjectFits(W(), t.subject, src, obj, src.card.id === event.lki?.id)
            ? 1
            : 0,
        );
      break;
    }
    case "attacks": {
      const w = locate(g.table, event.card);
      if (!w) return [];
      const obj = { ...wobject(g, w.card, "battlefield"), combat: "attacking" as const };
      const first = g.combat?.attacks[0]?.card === event.card;
      for (const src of sources)
        consider(src, { triggerObject: obj.id, defendingPlayer: pid(event.defender) }, (t) => {
          if (t.kind === "YouAttack") return first && pid(event.controller) === src.self.controller ? 1 : 0;
          return t.kind === "Attacks" &&
            !t.firstEachTurn &&
            subjectFits(W(), t.subject, src, obj, src.card.id === event.card)
            ? 1
            : 0;
        });
      break;
    }
    case "combatDamage": {
      const w = locate(g.table, event.source);
      if (!w) return [];
      const obj = wobject(g, w.card, "battlefield");
      const victim = event.player === null ? null : pid(event.player);
      for (const src of sources)
        consider(
          src,
          { triggerObject: obj.id, eventAmount: event.amount, ...(victim ? { triggerPlayer: victim } : {}) },
          (t) => {
            if (t.kind !== "DealsDamage" || event.amount <= 0) return 0;
            if (t.to === "creature" || (t.to !== "any" && victim === null)) return 0;
            if (t.to === "opponent" && victim === obj.controller) return 0;
            if (t.subject.kind === "Filter" && t.subject.oneOrMore) return 0;
            return subjectFits(W(), t.subject, src, obj, src.card.id === event.source) ? 1 : 0;
          },
        );
      break;
    }
    case "step": {
      const step = STEP[event.step];
      if (!step) return [];
      const active = pid(event.active);
      for (const src of sources)
        consider(src, { triggerPlayer: active }, (t) =>
          t.kind === "Step" && t.step === step && relation(t.whose, src.self.controller, active) ? 1 : 0,
        );
      break;
    }
    case "cast": {
      const w = locate(g.table, event.card);
      if (w?.zone !== "stack") return [];
      const spell = wobject(g, w.card, "stack", g.stack[event.stack]?.face ?? 0);
      const caster = pid(event.controller);
      const cast = g.turn.turn.spellsCast[caster] ?? 0;
      const from = g.stack[event.stack]?.from;
      const fitsCast = (t: fx.Trigger, src: Source): boolean =>
        t.kind === "Cast" &&
        relation(t.caster, src.self.controller, caster) &&
        (t.nth === undefined || t.nth === cast) &&
        (t.from === undefined || (t.from === "notHand" && from === "command")) &&
        (t.filter === undefined || fits(W(), t.filter, spell, src));
      for (const src of sources)
        consider(src, { triggerObject: spell.id, triggerPlayer: caster }, (t) =>
          !(t.kind === "Cast" && t.self) && fitsCast(t, src) ? 1 : 0,
        );
      // "When you cast this spell" (CR 603.6? 601.2i): the spell's own abilities.
      const self: Source = { card: w.card, self: spell, left: false };
      consider(self, { triggerObject: spell.id, triggerPlayer: caster }, (t) =>
        t.kind === "Cast" && t.self ? 1 : 0,
      );
      break;
    }
    case "draw": {
      const who = pid(event.player);
      for (const src of sources)
        consider(src, { triggerPlayer: who }, (t) =>
          t.kind === "Draws" && t.nth === undefined && relation(t.player, src.self.controller, who)
            ? event.count
            : 0,
        );
      break;
    }
  }
  return out;
}
