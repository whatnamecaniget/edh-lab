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
import { readData, turnNumber } from "./data.ts";
import { onField } from "./replacements.ts";
import { abilityActive, parsedAbilities, toWorld, wobject } from "./world.ts";

/** What a trigger instance carries to its resolution (plain JSON). */
export interface TriggerData {
  readonly t172: 1;
  /**
   * T-193, CR 603.12: a reflexive trigger ("When you do, …"): the effect it resolves, its targets chosen as it is
   * put on the stack. `ability` is the ability it came from.
   */
  readonly reflexive?: fx.Effect;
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

/**
 * The monarch's inherent triggers (CR 726.2; T-182a): "draw" at the monarch's end step; "take": a creature's
 * controller (`seat` when it triggered) becomes the monarch after it dealt combat damage to the monarch.
 */
export interface MonarchData {
  readonly monarch: "draw" | "take";
  readonly creature?: number;
  readonly seat?: number;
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

/**
 * T-193, CR 603.12: whether the engine puts a reflexive trigger ("When you do, …") on the stack as a trigger of its
 * own. Only when its effect is fully parsed and refers to nothing the parent resolution bound ("it" = Previous,
 * "that much", the sacrificed creature, X, kicked, a choice made there …): those stay in the parent's manual window.
 */
export function splitsReflexive(effect: unknown): boolean {
  return !/"kind":"(?:Manual|Previous|PreviousResult|Sacrificed|X|XAtLeast|Kicked|ItMatches|DidPrevious|Choose|ObjectIds|GiftPromised|SourceWas)"/.test(
    JSON.stringify(effect),
  );
}

/**
 * T-193: target slots used inside reflexive triggers the engine puts on the stack (CR 603.12: their targets are
 * chosen then, not with the parent spell or ability).
 */
export function reflexiveSlots(e: unknown): Set<number> {
  const out = new Set<number>();
  const walk = (v: unknown, inside: boolean): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, inside);
      return;
    }
    const o = v as Record<string, unknown>;
    const here = inside || (o.kind === "Reflexive" && splitsReflexive(o.effect));
    if (here && o.kind === "Target" && typeof o.slot === "number") out.add(o.slot);
    for (const x of Object.values(o)) walk(x, here);
  };
  walk(e, false);
  return out;
}

export const slotOf = (specId: string): number => Number(/^t(\d+)/.exec(specId)?.[1] ?? -1);

interface Source {
  readonly commandZone?: boolean;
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

/** Events whose triggers static abilities like Torpor Orb or Panharmonicon change (T-182a: not the newer ones). */
const CHECKED = new Set(["enters", "leaves", "attacks", "cast", "step", "combatDamage", "draw"]);

/**
 * T-182a: frequent events (every land tapped, every untap step) and the trigger kinds they can trigger. When no
 * source has one of these (or an unparsed trigger), the event is skipped without building the world.
 */
const WATCHED: Partial<Record<TriggerEvent["kind"], ReadonlySet<fx.Trigger["kind"]>>> = {
  discard: new Set(["Discards", "Cycled"]),
  search: new Set(["Searches"]),
  tap: new Set(["BecomesTapped", "BecomesUntapped"]),
  tappedForMana: new Set(["TappedForMana"]),
  counters: new Set(["CountersPut"]),
  classLevel: new Set(["ClassLevel"]),
  bend: new Set(["Bends"]),
};

function watches(g: GameState, card: TableCard, kinds: ReadonlySet<fx.Trigger["kind"]>): boolean {
  const data = cardData(g, card);
  if (!data) return false;
  return parsedAbilities(data, info(g, card.id)?.face ?? 0).some(
    (a) =>
      a.kind === "Triggered" && triggersOf(a.trigger).some((t) => kinds.has(t.kind) || t.kind === "Manual"),
  );
}

/** CR 605.1b: the effect only adds mana (a triggered mana ability when a mana ability triggered it). */
function addsManaOnly(e: fx.Effect): boolean {
  if (e.kind === "AddMana") return true;
  return e.kind === "Sequence" && e.steps.length > 0 && e.steps.every(addsManaOnly);
}

export function triggerChecks(g: GameState): { name: string; text: string }[] {
  const out: { name: string; text: string }[] = [];
  for (const f of onField(g))
    for (const a of f.abilities)
      if (
        a.kind === "Static" &&
        ((a.effect.kind === "Manual" && /\btrigger/i.test(a.text)) ||
          a.effect.kind === "TriggerAdditional" ||
          a.effect.kind === "TriggerAdditionalFrom")
      )
        out.push({ name: f.card.face.name, text: a.text });
  return out;
}

function reminder(src: Source, oracleId: string, text: string): TriggerInstance {
  return { controller: src.card.controller, source: src.card.id, name: src.card.face.name, text, oracleId };
}

/** Whether an "only once each turn" trigger already triggered this turn (resolved, waiting or on the stack). */
function onceUsed(g: GameState, key: string): boolean {
  if (readData(g).once[key] === turnNumber(g)) return true;
  const has = (data: unknown): boolean => (data as { once?: string } | undefined)?.once === key;
  if (Object.values(g.stack).some((d) => has(d.data))) return true;
  return (g.turn?.pendingTriggers ?? []).some((p) =>
    has((p.payload as { data?: unknown } | undefined)?.data),
  );
}

/** Does an unparsed trigger condition plausibly match this event (by its words)? */
function manualMatch(event: TriggerEvent, text: string): boolean {
  const t = text.toLowerCase();
  switch (event.kind) {
    case "enters":
      return /\benters?\b/.test(t);
    case "leaves":
      return /leaves the battlefield/.test(t) || (event.dies && /\bdies\b/.test(t));
    case "attacks":
      return /\battacks?\b/.test(t);
    case "combatDamage":
      return /combat damage/.test(t);
    case "step": {
      const words: Record<string, RegExp> = {
        upkeep: /upkeep/,
        draw: /draw step/,
        beginCombat: /beginning of combat/,
        end: /end step/,
      };
      return /at the beginning of/.test(t) && (words[event.step]?.test(t) ?? false);
    }
    case "cast":
      return /\bcasts?\b/.test(t);
    case "draw":
      return /\bdraws?\b/.test(t);
    case "blocks":
      return /\bblocks?\b|becomes blocked/.test(t);
    case "life":
      return event.delta > 0 ? /\bgains? life\b/.test(t) : /\bloses? life\b/.test(t);
    case "discard":
      return /\bdiscards?\b|\bcycles?\b/.test(t);
    case "search":
      return /\bsearch(?:es)?\b/.test(t);
    case "tap":
      return event.tapped ? /becomes tapped|\bis tapped\b(?! for mana)/.test(t) : /becomes untapped/.test(t);
    case "tappedForMana":
      return /\bfor mana\b/.test(t);
    case "counters":
      return /counters? (?:is|are) put\b/.test(t);
    case "classLevel":
      return /becomes level\b/.test(t);
    case "bend":
      return new RegExp(`\\b${event.bend}s?\\b`).test(t);
  }
}

/**
 * Parsed trigger kinds the engine raises no event for (T-180). Where an event plausibly matches one, the
 * trigger becomes a "check whether this triggers" reminder instead of silently not triggering (-1); else 0.
 */
function unhandled(
  g: GameState,
  world: () => fx.EffectWorld,
  event: TriggerEvent,
  t: fx.Trigger,
  src: Source,
): number {
  const fitsObj = (subject: fx.TriggerSubject, card: TableCard): boolean => {
    try {
      return subjectFits(world(), subject, src, wobject(g, card, "battlefield", 0), src.card.id === card.id);
    } catch {
      return true;
    }
  };
  switch (t.kind) {
    case "Sacrificed":
    case "PutIntoGraveyard":
      return event.kind === "leaves" && event.to === "graveyard" && event.lki && fitsObj(t.subject, event.lki)
        ? -1
        : 0;
    case "TokensCreated": {
      if (event.kind !== "enters" || pid(event.controller) !== src.self.controller) return 0;
      return locate(g.table, event.card)?.card.token ? -1 : 0;
    }
    case "PlaysLand":
      return event.kind === "enters" && event.land ? -1 : 0;
    case "BecomesTarget": {
      if (event.kind !== "cast") return 0;
      const chosen = Object.values(g.stack[event.stack]?.targets ?? {}).flat();
      return chosen.some((ch) => {
        if (!("card" in ch)) return false;
        const w = locate(g.table, ch.card);
        return w?.zone === "battlefield" && fitsObj(t.subject, w.card);
      })
        ? -1
        : 0;
    }
    case "DealtDamage": {
      // Only the permanent that was actually dealt the damage (CR 120.3).
      if (event.kind !== "combatDamage" || event.target === undefined) return 0;
      const w = locate(g.table, event.target);
      return w?.zone === "battlefield" && fitsObj(t.subject, w.card) ? -1 : 0;
    }
    default:
      return 0;
  }
}

/** Spells `seat` cast this turn whose card types match a type-only filter, from the log (null: can't tell). */
function castsThisTurn(g: GameState, seat: number, f: fx.Filter | undefined): number | null {
  if (f && Object.keys(f).some((k) => !["zone", "types", "anyTypes", "notTypes", "text"].includes(k)))
    return null;
  const turn = g.turn?.turn.number ?? 0;
  const byName = new Map(Object.values(g.cards).map((c) => [c.name.split(" // ")[0] as string, c]));
  const prefix = `${g.names[seat] ?? ""} casts `;
  let n = 0;
  for (const e of g.log) {
    if (e.kind !== "cast" || e.turn !== turn || e.seat !== seat || !e.text.startsWith(prefix)) continue;
    const rest = e.text.slice(prefix.length);
    let card: (typeof g.cards)[string] | undefined;
    for (const [name, c] of byName)
      if (rest.startsWith(name) && (!card || name.length > card.name.length)) card = c;
    if (!card) return null;
    const types = card.type.split(/[\s—]+/);
    if (!f) n++;
    else if (
      (f.types ?? []).every((x) => types.includes(x)) &&
      (f.anyTypes === undefined || f.anyTypes.some((x) => types.includes(x))) &&
      !(f.notTypes ?? []).some((x) => types.includes(x))
    )
      n++;
  }
  return n;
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
  // Frequent events: nothing on the battlefield or in a command zone can trigger on them (cheap check first).
  const watched = WATCHED[event.kind];
  if (watched && !(event.kind === "discard" && event.byHand)) {
    const cards = [
      ...battlefield(g.table).filter((c) => !c.faceDown && isLiving(g, c.controller)),
      ...g.table.players.flatMap((p) => p.zones.command.filter((c) => c.commander !== null)),
    ];
    if (!cards.some((c) => watches(g, c, watched))) return [];
  }
  const sources: Source[] = battlefield(g.table)
    .filter((c) => isLiving(g, c.controller) && !c.faceDown)
    .map((card) => ({ card, self: wobject(g, card, "battlefield"), left: false }));
  if (event.kind === "leaves") {
    // CR 603.10a: leaves-the-battlefield abilities look back in time: the leaving permanents count too.
    for (const card of event.batch ?? (event.lki ? [event.lki] : []))
      if (isLiving(g, card.controller) && !card.faceDown)
        sources.push({ card, self: wobject(g, card, "battlefield", 0), left: true });
  }
  // Eminence and similar: abilities that work from the command zone (their text says so).
  for (const p of g.table.players)
    for (const card of p.zones.command)
      if (card.commander !== null && isLiving(g, card.owner))
        sources.push({ card, self: wobject(g, card, "command", 0), left: false, commandZone: true });
  // Torpor Orb, Hushbringer, Panharmonicon …: the runtime doesn't apply these, so the trigger is left to players.
  let checked: { name: string; text: string }[] | null = null;
  const checks = (): { name: string; text: string }[] => {
    checked ??= triggerChecks(g);
    return checked;
  };
  /**
   * "Check whether this triggers" reminders made in this event: one per source ability, saying how many of the
   * event's objects may have triggered it (T-182a).
   */
  const reminded = new Map<string, { at: number; n: number }>();
  let world: fx.EffectWorld | null = null;
  const W = (): fx.EffectWorld => {
    world ??= toWorld(g);
    return world;
  };
  const out: TriggerInstance[] = [];
  const consider = (
    src: Source,
    extra: Partial<TriggerData>,
    fires: (t: fx.Trigger, a: fx.Ability) => number,
    opts: { readonly mana?: boolean } = {},
  ) => {
    const data = cardData(g, src.card);
    if (!data) return;
    const face = src.left ? 0 : (info(g, src.card.id)?.face ?? 0);
    parsedAbilities(data, face).forEach((a, index) => {
      if (a.kind !== "Triggered") return;
      if (src.commandZone && !/command zone/i.test(a.text)) return;
      // CR 717.2a: a Class's higher-level abilities only once it has that level (T-182a).
      if (!src.left && !abilityActive(g, src.card.id, a)) return;
      let times = 0;
      let unsure = false;
      for (const t of triggersOf(a.trigger)) {
        // A trigger the parser couldn't read, or one this event can't settle: a reminder, never silence.
        const fired = t.kind === "Manual" ? (manualMatch(event, t.text) ? -1 : 0) : fires(t, a);
        const n = fired === 0 ? unhandled(g, W, event, t, src) : fired;
        if (n < 0) unsure = true;
        else times = Math.max(times, n);
      }
      if (times <= 0 && !unsure) return;
      if (times <= 0) {
        const key = `${src.card.id}:${index}`;
        const seen = reminded.get(key);
        if (seen) {
          seen.n++;
          out[seen.at] = reminder(
            src,
            data.oid,
            `Check whether this triggers (up to ${seen.n} times): ${a.text}`,
          );
          return;
        }
        reminded.set(key, { at: out.length, n: 1 });
        out.push(reminder(src, data.oid, `Check whether this triggers: ${a.text}`));
        return;
      }
      const onceKey = a.oncePerTurn ? `${src.card.id}:${index}` : undefined;
      // "This ability triggers only once each turn" (its own text, CR 603.2): not again this turn.
      if (onceKey && onceUsed(g, onceKey)) return;
      if (onceKey) times = 1;
      if (CHECKED.has(event.kind) && checks().length > 0) {
        out.push(
          reminder(
            src,
            data.oid,
            `${checks()
              .map((c) => `${c.name}: "${c.text}"`)
              .join("; ")} — check this trigger: ${a.text}`,
          ),
        );
        return;
      }
      const ctx: fx.EffectContext = {
        controller: src.self.controller,
        source: src.self.id,
        ...(extra.triggerObject ? { triggerObject: extra.triggerObject } : {}),
        ...(extra.triggerPlayer ? { triggerPlayer: extra.triggerPlayer } : {}),
        ...(extra.eventAmount !== undefined ? { eventAmount: extra.eventAmount } : {}),
      };
      // CR 603.4: an intervening "if" must be true when the event happens.
      if (a.condition && fx.conditionHolds(W(), a.condition, ctx) === false) return;
      // T-193: targets of a reflexive trigger inside it are chosen later, when that trigger is put on the stack.
      const rslots = reflexiveSlots(a.effect);
      const all = specsFor(data, face, a.text);
      const specs = all && rslots.size > 0 ? all.filter((sp) => !rslots.has(slotOf(sp.id))) : all;
      const manual = specs === null && hasTargets(a.effect);
      // CR 605.1b: no target, triggered by a mana ability, adds mana: resolved at once (CR 605.4a; T-182a).
      const manaAbility =
        opts.mana === true && !manual && !(specs && specs.length > 0) && addsManaOnly(a.effect);
      const td: TriggerData = {
        t172: 1,
        oracleId: data.oid,
        face,
        ability: index,
        ...extra,
        ...(src.left ? { sourceLki: src.self } : {}),
        ...(onceKey ? { once: onceKey } : {}),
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
          ...(manaAbility ? { manaAbility: true } : {}),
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
      // A control-changing Aura (Control Magic) left: its control effect ends; the engine didn't make the
      // change (an entering window did), so it can't undo it either (T-180).
      const lkiData = event.lki.faceDown ? undefined : cardData(g, event.lki);
      if (lkiData && /(?:^|\n)You control enchanted\b/.test(lkiData.text))
        out.push({
          controller: event.controller,
          source: event.card,
          name: event.lki.face.name,
          text: `${event.lki.face.name} left the battlefield: its control effect ends. Give the permanent it controlled back by hand (CR 611.3a, 613.1b).`,
          oracleId: lkiData.oid,
        });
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
      // T-182b: "attacks for the first time each turn" (Aurelia): it didn't attack in an earlier combat this turn.
      const now = g.turn?.turn.number ?? 0;
      const earlier = g.combats?.turn === now ? g.combats.attacked.slice(0, -1).flat() : [];
      const firstTime = !earlier.includes(event.card);
      for (const src of sources)
        consider(src, { triggerObject: obj.id, defendingPlayer: pid(event.defender) }, (t) => {
          if (t.kind === "YouAttack") return first && pid(event.controller) === src.self.controller ? 1 : 0;
          return t.kind === "Attacks" &&
            (!t.firstEachTurn || firstTime) &&
            subjectFits(W(), t.subject, src, obj, src.card.id === event.card)
            ? 1
            : 0;
        });
      break;
    }
    case "combatDamage": {
      const w = locate(g.table, event.source);
      if (!w) return [];
      // CR 726.2: "Whenever a creature deals combat damage to the monarch, its controller becomes the monarch":
      // an inherent trigger with no source, controlled by the monarch; it updates the runtime's record (T-182a).
      const monarch = readData(g).monarch;
      if (
        monarch !== undefined &&
        event.player !== null &&
        event.amount > 0 &&
        pid(event.player) === monarch &&
        event.controller !== event.player &&
        isLiving(g, event.player)
      ) {
        const data: MonarchData = { monarch: "take", creature: event.source, seat: event.controller };
        out.push({
          controller: event.player,
          source: -1,
          name: "The monarch",
          text: "Whenever a creature deals combat damage to the monarch, its controller becomes the monarch (CR 726.2).",
          data,
        });
      }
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
      // CR 726.2: the monarch draws a card at the beginning of their end step (an inherent trigger; T-182a).
      if (event.step === "end" && readData(g).monarch === active && isLiving(g, event.active)) {
        const data: MonarchData = { monarch: "draw" };
        out.push({
          controller: event.active,
          source: -1,
          name: "The monarch",
          text: "At the beginning of the monarch's end step, that player draws a card (CR 726.2).",
          data,
        });
      }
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
      const from = g.stack[event.stack]?.from;
      const fitsCast = (t: fx.Trigger, src: Source): number => {
        if (t.kind !== "Cast" || t.self || !relation(t.caster, src.self.controller, caster)) return 0;
        if (t.filter !== undefined && !fits(W(), t.filter, spell, src)) return 0;
        // "from anywhere other than your hand": every zone but the hand; "from exile": the engine records other
        // zones as "other", so it can't tell (a reminder).
        if (t.from === "notHand" && from === "hand") return 0;
        // T-193: an airbended card cast from exile is known ("exile"); other zones are "other" (a reminder).
        if (t.from === "exile" && from !== "other" && from !== "exile") return 0;
        if (t.from === "exile" && from === "other") return -1;
        if (t.nth !== undefined) {
          // "their first noncreature spell each turn": count only spells that match the filter (Esper Sentinel).
          const n = castsThisTurn(g, event.controller, t.filter);
          if (n === null) return -1;
          if (n !== t.nth) return 0;
        }
        return 1;
      };
      for (const src of sources)
        consider(src, { triggerObject: spell.id, triggerPlayer: caster }, (t) => fitsCast(t, src));
      // "When you cast this spell" (CR 601.2i): the spell's own abilities.
      const self: Source = { card: w.card, self: spell, left: false };
      consider(self, { triggerObject: spell.id, triggerPlayer: caster }, (t) =>
        t.kind === "Cast" && t.self ? 1 : 0,
      );
      break;
    }
    case "blocks": {
      const blocked = new Set<number>();
      for (const b of event.blocks) {
        const bw = locate(g.table, b.card);
        if (bw?.zone !== "battlefield") continue;
        const blocker = { ...wobject(g, bw.card, "battlefield"), combat: "blocking" as const };
        const first = b.attackers[0];
        for (const src of sources)
          consider(src, first !== undefined ? { triggerObject: String(first) } : {}, (t) =>
            t.kind === "Blocks" && subjectFits(W(), t.subject, src, blocker, src.card.id === b.card) ? 1 : 0,
          );
        for (const a of b.attackers) {
          // CR 509.3c: an attacker becomes blocked once, however many creatures block it.
          if (blocked.has(a)) continue;
          blocked.add(a);
          const aw = locate(g.table, a);
          if (aw?.zone !== "battlefield") continue;
          const attacker = { ...wobject(g, aw.card, "battlefield"), combat: "attacking" as const };
          for (const src of sources)
            consider(src, { triggerObject: String(b.card) }, (t) =>
              t.kind === "BecomesBlocked" && subjectFits(W(), t.subject, src, attacker, src.card.id === a)
                ? 1
                : 0,
            );
        }
      }
      break;
    }
    case "life": {
      // CR 119.9: "whenever you gain life" / "whenever an opponent loses life" (T-180).
      const who = pid(event.player);
      for (const src of sources)
        consider(src, { triggerPlayer: who, eventAmount: Math.abs(event.delta) }, (t) =>
          ((t.kind === "GainLife" && event.delta > 0) || (t.kind === "LosesLife" && event.delta < 0)) &&
          relation(t.player, src.self.controller, who)
            ? 1
            : 0,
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
    case "discard": {
      // CR 701.9a: "whenever a player discards a card" triggers once per card (CR 603.2c); T-182a.
      const who = pid(event.player);
      for (const id of event.cards) {
        const w = locate(g.table, id);
        if (!w || w.zone === "stack") continue;
        const obj = wobject(g, w.card, w.zone, 0);
        for (const src of sources)
          consider(src, { triggerObject: obj.id, triggerPlayer: who }, (t) =>
            t.kind === "Discards" &&
            relation(t.player, src.self.controller, who) &&
            (t.filter === undefined || fits(W(), t.filter, obj, src))
              ? 1
              : 0,
          );
        // CR 702.29c: "When you cycle this card" triggers from the zone the card ends up in. Cycling is done by
        // hand, so a card with cycling discarded in a manual window may have been cycled: a reminder.
        const data = event.byHand ? cardData(g, w.card) : undefined;
        if (data && /cycling\b/i.test(data.text))
          consider({ card: w.card, self: obj, left: false }, {}, (t) => (t.kind === "Cycled" ? -1 : 0));
      }
      break;
    }
    case "search": {
      // CR 701.23a: "whenever an opponent searches their library" (their own library only); T-182a.
      if (event.library !== event.player) break;
      const who = pid(event.player);
      for (const src of sources)
        consider(src, { triggerPlayer: who }, (t) =>
          t.kind === "Searches" && relation(t.player, src.self.controller, who) ? 1 : 0,
        );
      break;
    }
    case "tap": {
      // CR 701.26: "whenever ~ becomes tapped / untapped" (not on entering tapped, CR 603.2e); T-182a.
      const kind = event.tapped ? "BecomesTapped" : "BecomesUntapped";
      for (const id of event.cards) {
        const w = locate(g.table, id);
        if (w?.zone !== "battlefield") continue;
        const obj = wobject(g, w.card, "battlefield");
        for (const src of sources)
          consider(src, { triggerObject: obj.id, triggerPlayer: obj.controller }, (t) =>
            t.kind === kind && subjectFits(W(), t.subject, src, obj, src.card.id === id) ? 1 : 0,
          );
      }
      break;
    }
    case "tappedForMana": {
      // CR 605.1b: "whenever enchanted land is tapped for mana" (Wild Growth), "whenever you tap a Swamp for
      // mana" (Crypt Ghast): mana abilities, resolved at once (CR 605.4a); T-182a.
      const w = locate(g.table, event.card);
      // A source a cost also sacrificed (Treasure) is seen as it was tapped (last known information, CR 608.2h).
      const tapped = w?.zone === "battlefield" ? w.card : event.lki;
      if (!tapped) break;
      const obj = wobject(g, tapped, "battlefield", w?.zone === "battlefield" ? undefined : 0);
      for (const src of sources)
        consider(
          src,
          { triggerObject: obj.id, triggerPlayer: obj.controller },
          (t) =>
            t.kind === "TappedForMana" && subjectFits(W(), t.subject, src, obj, src.card.id === event.card)
              ? 1
              : 0,
          { mana: true },
        );
      break;
    }
    case "counters": {
      // CR 122.6: "whenever one or more +1/+1 counters are put on ~" triggers once per event; "whenever a +1/+1
      // counter is put on ~" once per counter (CR 603.2c); T-182a.
      const w = locate(g.table, event.card);
      if (w?.zone !== "battlefield") break;
      const obj = wobject(g, w.card, "battlefield");
      for (const src of sources)
        consider(
          src,
          { triggerObject: obj.id, triggerPlayer: obj.controller, eventAmount: event.amount },
          (t, a) =>
            t.kind === "CountersPut" &&
            (t.counter === undefined || t.counter === event.counter) &&
            subjectFits(W(), t.subject, src, obj, src.card.id === event.card)
              ? /\bone or more\b/i.test(a.text)
                ? 1
                : event.amount
              : 0,
        );
      break;
    }
    case "classLevel": {
      // CR 717.2a: "When this Class becomes level N"; T-182a.
      for (const src of sources)
        consider(src, {}, (t) =>
          t.kind === "ClassLevel" && t.level === event.level && src.card.id === event.card ? 1 : 0,
        );
      break;
    }
    case "bend": {
      // T-193: "Whenever you earthbend …" (CR 701.66b: as the delayed trigger is created; 701.67c, 701.65b).
      const who = pid(event.player);
      for (const src of sources)
        consider(src, { triggerPlayer: who }, (t) =>
          t.kind === "Bends" && t.bends.includes(event.bend) && src.self.controller === who ? 1 : 0,
        );
      break;
    }
  }
  return out;
}
