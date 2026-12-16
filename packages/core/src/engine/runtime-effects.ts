/**
 * The oracle-text effect runtime (T-172): an AbilityRuntime backed by the T-166 parser and interpreter.
 *
 * - abilitiesOf: the engine's own reading (costs, targets, mana abilities); resolution matches each ability to
 *   its parsed form by text (parseCard, cached per oracle id).
 * - resolve: the engine state becomes an EffectWorld (effects/world.ts), the interpreter runs (applyEffect /
 *   resolveAbility, with the intervening "if" re-checked, CR 603.4), the result is written back to the table
 *   (effects/commit.ts: new ids per zone change, CR 400.7), and an interpreter decision becomes an engine
 *   `effect` decision for the right seat (effects/prompts.ts). A Manual clause opens a manual window with the
 *   card text; what parsed before and after it is automated. Unparsed abilities fall back to the engine.
 * - triggersFor: parsed triggered abilities (effects/triggers.ts).
 * - continuous: anthems, pumps, cost modifiers, flash grants (effects/statics.ts).
 * See docs/rules/engine-effects.md.
 */
import type { CompactCard } from "../card.ts";
import * as fx from "../rules/effects/index.ts";
import * as turn from "../rules/turn/index.ts";
import { earthbendState, fireEarthbend } from "./animate.ts";
import { overloadText, rewrittenCard } from "./cards.ts";
import { isLiving, locate, pid, refuse, seatName, seatOf } from "./core.ts";
import { commit, safeTable } from "./effects/commit.ts";
import { type Flags, type PendingEffect, readData, turnNumber, writeData } from "./effects/data.ts";
import { declined, prompt, toAnswer } from "./effects/prompts.ts";
import {
  adjustLifeAndDamage,
  counterMod,
  eventKinds,
  type Hazard,
  hazards,
  tokenMod,
} from "./effects/replacements.ts";
import { continuousMods } from "./effects/statics.ts";
import {
  type MonarchData,
  norm,
  slotOf,
  specsFor,
  splitReflexives,
  type TriggerData,
  triggerChecks,
  triggersFor,
} from "./effects/triggers.ts";
import { classLevelOf, parsedAbilities, stackUncounterable, toWorld, wobject } from "./effects/world.ts";
import {
  type AbilityRuntime,
  type DecisionDraft,
  defaultAbilities,
  type EventDraft,
  type Resolution,
  type RuntimeKit,
} from "./runtime.ts";
import type { DelayedTrigger, GameState, StackDetail, TargetChoice } from "./types.ts";

interface Plan {
  readonly ability: fx.Ability;
  readonly ctx: fx.EffectContext;
  readonly name: string;
  readonly text: string;
  readonly once?: string;
  readonly flags?: Flags;
}

const afterColon = (s: string): string => {
  const i = s.indexOf(":");
  return i >= 0 && !s.slice(0, i).includes(".") ? s.slice(i + 1) : s;
};

function choiceId(g: GameState, ch: TargetChoice): string {
  if ("player" in ch) return pid(ch.player);
  if ("card" in ch) return String(ch.card);
  const d = g.stack[ch.stack];
  // A spell is its card; a copy of a spell (T-182b, CR 707.10) has no card: the world knows it by its stack id.
  return d?.kind === "spell" && !d.copy ? String(d.card) : ch.stack;
}

/** Engine targets per spec id ("t0", "t1@p2") → interpreter targets per slot (CR 601.2c). */
function slots(g: GameState, d: StackDetail): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  for (const [key, list] of Object.entries(d.targets)) {
    const m = /^t(\d+)/.exec(key);
    if (!m) continue;
    const slot = Number(m[1]);
    out[slot] = [...(out[slot] ?? []), ...list.map((ch) => choiceId(g, ch))];
  }
  return out;
}

const seedOf = (g: GameState): number =>
  (Math.imul(g.seed ^ 0x51f15e, 2654435761) + g.tick * 97 + g.seq) >>> 0;

/** Which parsed ability a stack object is, with the context it resolves in; null: the engine's default. */
function planFor(g: GameState, d: StackDetail): Plan | null {
  const p0 = rawPlan(g, d);
  if (!p0) return null;
  const p = { ...p0, ability: engineClauses(g, p0.ability) };
  const division = divisionOf(p.ability, p.ctx);
  if (division === null) return null;
  return { ...p, ctx: { ...p.ctx, ...division }, flags: flagsOf(p.ability) };
}

/**
 * CR 608.2h: "its controller" of a targeted spell or ability is read as it last existed on the stack. The
 * interpreter drops a target once it has left the stack (Swan Song counters it first, then "Its controller
 * creates a Bird"), so the engine binds those references to the controller now, before the effect runs.
 */
function bindStackControllers(g: GameState, d: StackDetail, ability: fx.Ability): fx.Ability {
  const bound = new Map<number, string>();
  for (const [key, list] of Object.entries(d.targets)) {
    const m = /^t(\d+)$/.exec(key);
    const only = list.length === 1 ? list[0] : undefined;
    if (!m || !only || !("stack" in only)) continue;
    const target = g.stack[only.stack];
    if (target) bound.set(Number(m[1]), pid(target.controller));
  }
  if (bound.size === 0) return ability;
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (node === null || typeof node !== "object") return node;
    const o = node as Record<string, unknown>;
    const of = o.of as { kind?: string; slot?: number } | undefined;
    if (o.kind === "ControllerOf" && of?.kind === "Target" && of.slot !== undefined && bound.has(of.slot))
      return { kind: "PlayerId", id: bound.get(of.slot) };
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)]));
  };
  return walk(ability) as fx.Ability;
}

/**
 * The card text a spell resolves with (T-182b): overloaded (CR 702.96a: "target" becomes "each"), or a copy
 * effect's colour change left out ("Copy target … spell, except that the copy is red": the engine gives the copy
 * its colour, CR 707.9b).
 */
function spellCard(card: CompactCard, d: StackDetail): CompactCard {
  if (d.alternative === "overload") return rewrittenCard(card, "overload", overloadText);
  if (COPY_COLOUR.test(card.text))
    return rewrittenCard(card, "copy-colour", (t) => t.replace(COPY_COLOUR_ALL, ""));
  return card;
}

const COPY_COLOUR = /, except that the copy is (?:white|blue|black|red|green)\b/i;
const COPY_COLOUR_ALL = /, except that the copy is (?:white|blue|black|red|green)\b/gi;

/**
 * Clauses the interpreter leaves to the players but the engine can do from its own records (T-182b): "Untap all
 * creatures that attacked this turn" (Relentless Assault) from the turn's combat log.
 */
function engineClauses(g: GameState, ability: fx.Ability): fx.Ability {
  const now = g.turn?.turn.number ?? 0;
  const attacked = g.combats?.turn === now ? [...new Set(g.combats.attacked.flat())] : [];
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk);
    if (node === null || typeof node !== "object") return node;
    const o = node as Record<string, unknown>;
    if (
      o.kind === "Manual" &&
      typeof o.text === "string" &&
      /^untap all creatures that attacked this turn$/i.test(o.text)
    )
      return {
        kind: "Untap",
        what: {
          kind: "ObjectIds",
          ids: attacked.filter((id) => locate(g.table, id)?.zone === "battlefield").map(String),
        },
      };
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)]));
  };
  return walk(ability) as fx.Ability;
}

function rawPlan(g: GameState, d: StackDetail): Plan | null {
  const card0: CompactCard | undefined = Object.hasOwn(g.cards, d.oracleId) ? g.cards[d.oracleId] : undefined;
  if (!card0) return null;
  const card = d.kind === "spell" ? spellCard(card0, d) : card0;
  const base: fx.EffectContext = {
    controller: pid(d.controller),
    source: d.copy ? d.id : String(d.card),
    targets: slots(g, d),
    ...(d.x > 0 ? { x: d.x } : {}),
    ...(d.kicked > 0 ? { kicked: true } : {}),
    ...(d.modes.length > 0 ? { modes: d.modes } : {}),
    seed: seedOf(g),
  };
  const name = d.name;
  if (d.kind === "spell") {
    // Every spell ability of the face, in order (Opt: scry, then draw; CR 608.2c).
    const spells = parsedAbilities(card, d.face).filter((a) => a.kind === "Spell");
    if (spells.length === 0) return null;
    const ability: fx.Ability =
      spells.length === 1
        ? (spells[0] as fx.Ability)
        : {
            kind: "Spell",
            effect: {
              kind: "Sequence",
              steps: spells.map((a) => (a.kind === "Spell" ? a.effect : a)) as fx.Effect[],
            },
            text: spells.map((a) => a.text).join(" "),
            partial: spells.some((a) => a.partial),
          };
    return { ability: bindStackControllers(g, d, ability), ctx: base, name, text: ability.text };
  }
  if (d.from === "trigger") {
    const td = d.data as TriggerData | undefined;
    if (td?.t172 !== 1) return null;
    const tcard = Object.hasOwn(g.cards, td.oracleId) ? g.cards[td.oracleId] : undefined;
    const parent = tcard ? parsedAbilities(tcard, td.face)[td.ability] : undefined;
    // T-193, CR 603.12: a reflexive trigger resolves its own effect, with the targets chosen for it.
    const ability: fx.Ability | undefined =
      td.reflexive && tcard
        ? {
            kind: "Triggered",
            trigger: { kind: "Manual", text: "when you do" },
            effect: td.reflexive,
            oncePerTurn: false,
            text: d.text,
            partial: false,
          }
        : parent;
    if (ability?.kind !== "Triggered") return null;
    const ctx: fx.EffectContext = {
      ...base,
      ...(td.sourceLki ? { source: td.sourceLki.id, sourceLki: td.sourceLki } : lastKnownSource(g, d)),
      ...(td.triggerObject ? { triggerObject: td.triggerObject } : {}),
      ...(td.triggerPlayer ? { triggerPlayer: td.triggerPlayer } : {}),
      ...(td.defendingPlayer ? { defendingPlayer: td.defendingPlayer } : {}),
      ...(td.eventAmount !== undefined ? { eventAmount: td.eventAmount } : {}),
      ...(td.triggerLki ? { triggerLki: td.triggerLki } : {}),
    };
    if (sourceUnknown(g, ability, ctx)) return null;
    return { ability, ctx, name, text: ability.text, ...(td.once ? { once: td.once } : {}) };
  }
  if (d.ability === undefined) return null;
  const engineAbility = defaultAbilities(card, d.face)[d.ability];
  if (!engineAbility) return null;
  const want = norm(afterColon(engineAbility.text));
  const ability = parsedAbilities(card, d.face).find(
    (a) => a.kind === "Activated" && !a.manaAbility && norm(afterColon(a.text)) === want,
  );
  if (!ability) return null;
  const ctx = { ...base, ...lastKnownSource(g, d) };
  if (sourceUnknown(g, ability, ctx)) return null;
  return { ability, ctx, name, text: ability.text };
}

/**
 * T-183b, CR 608.2h: an ability whose source left the battlefield reads the source as it last existed there
 * (Culling Dais sacrificed to pay its cost, Private Research put into the graveyard before its trigger resolves).
 */
function lastKnownSource(g: GameState, d: StackDetail): { sourceLki?: fx.WObject } {
  if (locate(g.table, d.card)?.zone === "battlefield") return {};
  const lk = g.lastKnown?.[String(d.card)];
  return lk ? { sourceLki: wobject(g, lk, "battlefield", d.face) } : {};
}

/**
 * T-183b, CR 608.2h: "for each … counter on ~" of a source no longer on the battlefield whose last known
 * information wasn't kept: resolved by hand, never as 0.
 */
function sourceUnknown(g: GameState, a: fx.Ability, ctx: fx.EffectContext): boolean {
  if (ctx.sourceLki !== undefined) return false;
  if (!/"kind":"CountersOn","what":\{"kind":"Self"\}/.test(JSON.stringify(a))) return false;
  return locate(g.table, Number(ctx.source))?.zone !== "battlefield";
}

/**
 * CR 601.2d: damage divided among targets is announced on casting. With one target the whole amount goes to it;
 * the engine doesn't take a division for more targets yet, so such a spell resolves by hand (null).
 */
function divisionOf(a: fx.Ability, ctx: fx.EffectContext): { division?: Record<string, number> } | null {
  const found: { slot: number; amount: number }[] = [];
  const walk = (v: unknown): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
      return;
    }
    const o = v as Record<string, unknown>;
    if (o.kind === "DealDamage" && o.divided === true) {
      const to = o.to as { kind?: string; slot?: number } | undefined;
      found.push({
        slot: to?.kind === "Target" ? (to.slot ?? -1) : -1,
        amount: typeof o.amount === "number" ? o.amount : -1,
      });
    }
    for (const x of Object.values(o)) walk(x);
  };
  walk(a);
  if (found.length === 0) return {};
  const division: Record<string, number> = {};
  for (const f of found) {
    const chosen = f.slot >= 0 ? (ctx.targets?.[f.slot] ?? []) : [];
    if (f.amount < 0 || chosen.length !== 1) return null;
    division[chosen[0] as string] = f.amount;
  }
  return { division };
}

/** What the prompts need to know about the ability as a whole. */
export function flagsOf(a: fx.Ability): Flags {
  let exactDig = false;
  let reveal = false;
  let anyCardSearch = false;
  const walk = (v: unknown): void => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x);
      return;
    }
    const o = v as Record<string, unknown>;
    if (o.kind === "Dig" && o.upTo === false && o.take !== 0) exactDig = true;
    if (o.kind === "SearchLibrary" && isPlainFilter(o.filter)) anyCardSearch = true;
    if ((o.kind === "Dig" || o.kind === "SearchLibrary") && o.reveal === true) reveal = true;
    if (o.kind === "Reveal" && o.private === false) reveal = true;
    for (const x of Object.values(o)) walk(x);
  };
  walk(a);
  return { exactDig, reveal, anyCardSearch };
}

/** A filter that names no quality at all ("a card"): only where to look. */
const isPlainFilter = (f: unknown): boolean => {
  if (!f || typeof f !== "object") return false;
  const o = f as Record<string, unknown>;
  return (
    Object.keys(o).every((k) => k === "zone" || k === "owner" || k === "text") &&
    /^cards?$/.test(String(o.text ?? "card"))
  );
};

function isWhollyManual(a: fx.Ability): boolean {
  return (
    (a.kind === "Spell" || a.kind === "Activated" || a.kind === "Triggered") && a.effect.kind === "Manual"
  );
}

interface EngineActs {
  readonly handled: Set<fx.Effect>;
  /** T-193: lands earthbended (CR 701.66a), by table id. */
  readonly earthbends: number[];
  /** T-193: reflexive triggers to put on the stack (CR 603.12). */
  readonly reflexives: fx.Effect[];
  /** T-193: cards airbended (CR 701.65a), by world id in exile. */
  readonly airbends: string[];
  /** T-193: double-faced permanents to turn over (CR 701.27a), by table id. */
  readonly transforms: number[];
  /** T-193: delayed triggers about the source only (CR 603.7). */
  readonly delayed: {
    readonly step: "upkeep" | "end";
    readonly whose: "next" | "yourNext";
    readonly effect: fx.Effect;
  }[];
  readonly copies: { readonly stack: string; readonly newTargets: boolean; readonly colours?: string }[];
  readonly phases: turn.PhaseKind[][];
  /** T-193: per added combat phase, whether only land creatures can attack in it (Bumi, Unleashed). */
  readonly landOnly: boolean[];
}

const COLOUR_LETTER: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
};

/**
 * The interpreter's engine actions the engine does itself (T-182b): "copy target instant or sorcery spell"
 * (CR 707.10; a copy of a permanent spell becomes a token, 707.10f: by hand) and "after this [main] phase, there is
 * an additional combat phase [followed by an additional main phase]" (CR 500.8). The rest stays manual.
 */
function engineActions(
  g: GameState,
  actions: readonly fx.Effect[],
  ctx: fx.EffectContext,
  text: string,
  cardText: string,
  split: ReadonlySet<string>,
): EngineActs {
  const out: EngineActs = {
    handled: new Set(),
    copies: [],
    phases: [],
    earthbends: [],
    reflexives: [],
    airbends: [],
    transforms: [],
    delayed: [],
    landOnly: [],
  };
  for (const a of actions) {
    if (a.kind === "Transform") {
      const ids = refIds(a.what, ctx);
      if (ids?.every((id) => transformable(g, Number(id)))) {
        out.transforms.push(...ids.map(Number));
        out.handled.add(a);
        continue;
      }
    }
    if (a.kind === "Delayed" && (a.step === "Upkeep" || a.step === "End") && onlySelf(a.effect)) {
      // CR 603.7: "transform ~ at the beginning of the next upkeep": the engine keeps it until that step.
      out.delayed.push({ step: a.step === "Upkeep" ? "upkeep" : "end", whose: a.whose, effect: a.effect });
      out.handled.add(a);
      continue;
    }
    if (a.kind === "Airbend" && a.what.kind === "ObjectIds") {
      out.airbends.push(...a.what.ids);
      out.handled.add(a);
      continue;
    }
    if (a.kind === "Reflexive" && split.has(JSON.stringify(a.effect))) {
      // CR 603.12 (T-193): "When you do, …" is a triggered ability the engine puts on the stack (only the closed
      // shapes of the whitelist in effects/triggers.ts; the others stay in the manual window).
      out.reflexives.push(a.effect);
      out.handled.add(a);
      continue;
    }
    if (a.kind === "Earthbend" && a.what.kind === "ObjectIds") {
      // CR 701.66a: the engine keeps the animation and the delayed trigger (T-193).
      const ids = a.what.ids.map(Number).filter((id) => locate(g.table, id)?.zone === "battlefield");
      out.earthbends.push(...ids);
      out.handled.add(a);
      continue;
    }
    if (a.kind === "Copy" && a.object === "Spell" && a.what.kind === "Target") {
      const ids = ctx.targets?.[a.what.slot] ?? [];
      const found = ids.map((id) =>
        Object.values(g.stack).find(
          (x) => x.kind === "spell" && (x.copy ? x.id === id : String(x.card) === id),
        ),
      );
      if (found.length === 0 || found.some((x) => !x || x.effect === "permanent")) continue;
      // The colour change was taken out of the text the interpreter read (spellCard): it is in the card's text.
      const colour = /except that the copy is (white|blue|black|red|green)\b/i
        .exec(cardText)?.[1]
        ?.toLowerCase();
      for (const x of found)
        if (x)
          out.copies.push({
            stack: x.id,
            newTargets: a.newTargets,
            ...(colour ? { colours: COLOUR_LETTER[colour] ?? "" } : {}),
          });
      out.handled.add(a);
      continue;
    }
    if (a.kind === "ExtraCombat" && !a.untap && g.turn) {
      const m =
        /after this (main )?phase, there is an additional combat phase( followed by an additional main phase)?/i.exec(
          text,
        );
      // "After this main phase" only means something during a main phase.
      if (!m || (m[1] && turn.currentPhase(g.turn) !== "main")) continue;
      out.phases.push(m[2] ? ["combat", "main"] : ["combat"]);
      out.landOnly.push(a.onlyLandCreatures === true);
      out.handled.add(a);
    }
  }
  return out;
}

/**
 * CR 707.10a: a copy of a spell that an effect moved off the stack (countered, bounced) ceases to exist; the
 * engine takes it off the stack (the table has no card to move).
 */
function dropCopies(
  g: GameState,
  d: StackDetail,
  events: readonly fx.GameEvent[],
  lines: EventDraft[],
): GameState {
  let state = g;
  for (const e of events) {
    if (e.kind !== "ZoneChange") continue;
    const cd = Object.hasOwn(state.stack, e.id) ? state.stack[e.id] : undefined;
    if (!cd?.copy || cd.id === d.id || !state.turn?.stack.some((o) => o.id === cd.id)) continue;
    const { [cd.id]: _gone, ...rest } = state.stack;
    state = { ...state, turn: turn.counterObject(state.turn, cd.id).state, stack: rest };
    lines.push({
      kind: "counter",
      text: `${cd.name} leaves the stack and ceases to exist.`,
      seat: d.controller,
      cr: "707.10a",
    });
  }
  return state;
}

/** Deep-rewrites world ids that changed on the table (CR 400.7 new objects) inside a pending decision. */
function rekey<T>(value: T, ids: ReadonlyMap<string, number>): T {
  const map = new Map<string, string>();
  for (const [w, t] of ids) if (w !== String(t)) map.set(w, String(t));
  if (map.size === 0) return value;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return map.get(v) ?? v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object")
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [map.get(k) ?? k, walk(x)]));
    return v;
  };
  return walk(value) as T;
}

function closeLooks(kit: RuntimeKit, g: GameState, looks: PendingEffect["looks"]): GameState {
  let s = g;
  for (const l of looks) s = safeTable(kit, s, { type: "look", player: l.library, count: 0 }, l.viewer);
  return s;
}

/** Library ids before → after a table action that renumbers libraries (same cards, same order). */
function libraryRemap(before: GameState, after: GameState): Map<string, number> {
  const out = new Map<string, number>();
  before.table.players.forEach((p, i) => {
    const now = after.table.players[i]?.zones.library ?? [];
    if (now.length !== p.zones.library.length) return;
    p.zones.library.forEach((c, k) => {
      out.set(String(c.id), (now[k] as { id: number }).id);
    });
  });
  return out;
}

function rekeyAll(
  pending: Record<string, PendingEffect>,
  ids: ReadonlyMap<string, number>,
): Record<string, PendingEffect> {
  return Object.fromEntries(Object.entries(pending).map(([k, v]) => [k, rekey(v, ids)]));
}

function describeAction(e: fx.Effect): string {
  const names: Partial<Record<fx.Effect["kind"], string>> = {
    Copy: "copy it",
    Transform: "transform it",
    ExtraTurn: "take an extra turn",
    ExtraCombat: "an additional combat phase",
    Delayed: "a delayed triggered ability",
    Reflexive: 'a reflexive triggered ability ("when you do")',
    AdditionalLandPlay: "an additional land play this turn",
    GameResult: "a player wins or loses the game",
    FlashThisTurn: "flash this turn",
    CantCastThisTurn: "opponents can't cast spells this turn",
    CreateEmblem: "create an emblem",
    Discover: "discover",
    Populate: "populate",
    PhaseOut: "phase out",
    GainClassLevel: "gain a Class level",
    Exile: "return the exiled cards when the source leaves",
  };
  return names[e.kind] ?? e.kind;
}

function safetyNet(
  g: GameState,
  before: fx.EffectWorld,
  r: fx.EffectResult,
): { hazards: Hazard[]; world: fx.EffectWorld } {
  const moved = new Set(r.events.flatMap((e) => (e.kind === "ZoneChange" ? [e.id] : [])));
  // CR 400.7: what entered is the new object (ZoneChange.newId), not the card it was in the library or hand.
  const entered = r.events.flatMap((e) =>
    e.kind === "ZoneChange" && e.to === "battlefield" ? [e.newId] : e.kind === "Created" ? [e.id] : [],
  );
  const found: Hazard[] = hazards(g, eventKinds(before, r), moved, { world: r.world, ids: entered });
  const order = {
    name: "Replacement effects",
    text: 'a doubler and a "plus one" both apply: their order is chosen (CR 616.1e)',
  };
  for (const e of r.events) {
    const o = e.kind === "Created" ? r.world.objects[e.id] : undefined;
    if (o && tokenMod(g, seatOf(o.controller)).mixed) found.push(order);
  }
  for (const id of r.world.battlefield) {
    const o = r.world.objects[id];
    if (!o) continue;
    const was = before.objects[id]?.counters ?? {};
    for (const [k, n] of Object.entries(o.counters))
      if (n > (was[k] ?? 0) && counterMod(g, before, o, k).mixed) found.push(order);
  }
  const adjusted = adjustLifeAndDamage(g, before, r);
  found.push(...adjusted.hazards);
  const seen = new Set<string>();
  const unique = found.filter((h) => {
    const k = `${h.name}|${h.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { hazards: unique, world: adjusted.world };
}

/** Objects a "gain control" without a duration in this ability reaches (CR 613.7: it outlasts earlier ones). */
function lastingControl(ability: fx.Ability, ctx: fx.EffectContext): string[] {
  const out: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const n of node) walk(n);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    if (o.kind === "GainControl" && o.duration !== "EndOfTurn") {
      const what = o.what as { kind?: string; slot?: number; ids?: readonly string[] } | undefined;
      if (what?.kind === "Target" && what.slot !== undefined) out.push(...(ctx.targets?.[what.slot] ?? []));
      else if (what?.kind === "Self") out.push(ctx.source);
      else if (what?.kind === "TriggerObject" && ctx.triggerObject) out.push(ctx.triggerObject);
      else if (what?.kind === "ObjectIds") out.push(...(what.ids ?? []));
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(ability);
  return out;
}

/** The event is left to the players: a manual window naming the cards that could change it. */
function hazardWindow(
  g: GameState,
  d: StackDetail,
  hz: readonly Hazard[],
  meta: { name: string; text: string },
): Resolution {
  const rt = readData(g);
  const { [d.id]: _gone, ...pending } = rt.pending;
  const why = hz.map((h) => `${h.name}: "${h.text}"`).join("; ");
  return {
    state: writeData(g, { ...rt, pending }),
    decisions: [
      {
        kind: "manual",
        seat: d.controller,
        reason: "resolve",
        cr: "616.1",
        title: `Resolve by hand: ${meta.name}`,
        text: `${why} may change this. Resolve by hand: ${meta.text}`,
        card: { id: d.card, name: meta.name },
      },
    ],
    events: [
      {
        kind: "manual",
        text: `${meta.name} is resolved by hand: ${hz.map((h) => h.name).join(", ")} may change it.`,
        seat: d.controller,
        cr: "616.1",
      },
    ],
  };
}

/**
 * One interpreter step taken into the game: commit the result, then ask the next decision (or open a manual
 * window for engine actions the table can't do by itself, like copies and extra turns).
 */
function step(
  g: GameState,
  kit: RuntimeKit,
  d: StackDetail,
  before: fx.EffectWorld,
  r0: fx.EffectResult,
  ctx: fx.EffectContext,
  meta: { name: string; text: string; flags?: Flags },
): Resolution {
  // Safety net (CR 614, 616): an unapplied replacement or static ability that could change these events means
  // the event is resolved by hand, never automated around it.
  const hz = safetyNet(g, before, r0);
  if (hz.hazards.length > 0) return hazardWindow(g, d, hz.hazards, meta);
  // CR 717.2a: "Level N" is done by the engine (the runtime keeps the level), not in a manual window (T-182a).
  const levels = r0.actions.flatMap((a) => (a.kind === "GainClassLevel" ? [a.level] : []));
  // T-182b: copies of spells (CR 707.10) and additional combat phases (CR 500.8) are done by the engine too.
  const parents = r0.actions.some((a) => a.kind === "Reflexive") ? reflexiveParents(g, d) : null;
  const split = parents ? splitReflexives(parents.card, parents.face, parents.abilities) : new Set<string>();
  const acts = engineActions(g, r0.actions, ctx, meta.text, d.text, split);
  if (
    acts.reflexives.length > 0 &&
    r0.actions.some((a) => a.kind !== "GainClassLevel" && a.kind !== "Reflexive" && !acts.handled.has(a))
  ) {
    // T-193: something else in this resolution is done by hand: the reflexive trigger goes to that window too.
    for (const a of r0.actions) if (a.kind === "Reflexive") acts.handled.delete(a);
    acts.reflexives.length = 0;
  }
  const r: fx.EffectResult = {
    ...r0,
    world: hz.world,
    actions: r0.actions.filter((a) => a.kind !== "GainClassLevel" && !acts.handled.has(a)),
  };
  // T-193, CR 701.66a: the earthbended lands are 0/0 land creatures with haste before their counters are put on
  // them (counter replacements and "on a creature" triggers see a creature), with the delayed return trigger.
  let animated = g;
  for (const id of acts.earthbends) animated = earthbendState(animated, id, d.controller, meta.name);
  const done = commit(animated, kit, before, r, d.controller, ctx.source, {
    reveal: meta.flags?.reveal === true,
    lastingControl: "ability" in meta ? lastingControl((meta as Plan).ability, ctx) : [],
  });
  let state = done.state;
  const events: EventDraft[] = done.lines.map((l) => ({ ...l, seat: l.seat ?? d.controller }));
  for (const id of acts.transforms) {
    const tr = transformState(state, id);
    state = tr.state;
    if (tr.line) events.push({ ...tr.line, seat: d.controller });
  }
  if (acts.delayed.length > 0) {
    const td = d.from === "trigger" ? (d.data as TriggerData | undefined) : undefined;
    const source = done.ids.get(ctx.source) ?? (/^\d+$/.test(ctx.source) ? Number(ctx.source) : d.card);
    const add: DelayedTrigger[] = acts.delayed.map((x) => ({
      step: x.step,
      whose: x.whose,
      controller: d.controller,
      source,
      name: `${d.name} (delayed)`,
      text: meta.text,
      oracleId: td?.oracleId ?? d.oracleId,
      data: {
        t172: 1,
        oracleId: td?.oracleId ?? d.oracleId,
        face: td?.face ?? d.face,
        ability: td?.ability ?? -1,
        reflexive: x.effect,
      } satisfies TriggerData,
    }));
    state = { ...state, delayed: [...(state.delayed ?? []), ...add] };
  }
  if (acts.airbends.length > 0) {
    // CR 701.65a: the owner of each exiled card may cast it for {2} while it stays exiled; 701.65b: "whenever you
    // airbend" triggers.
    const airbended: Record<string, number> = { ...(state.airbended ?? {}) };
    for (const wid of acts.airbends) {
      const tid = done.ids.get(wid);
      const w = tid === undefined ? null : locate(state.table, tid);
      if (w?.zone !== "exile" || tid === undefined) continue;
      airbended[String(tid)] = w.card.owner;
      events.push({
        kind: "airbend",
        text: `${w.card.face.name} is airbended: its owner may cast it from exile for {2}.`,
        seat: d.controller,
        cr: "701.65a",
      });
    }
    state = { ...state, airbended };
    state = kit.fire(state, { kind: "bend", player: d.controller, bend: "airbend" });
  }
  if (acts.reflexives.length > 0)
    state = queueReflexives(
      state,
      kit,
      d,
      ctx,
      { before, events: r0.events, ids: done.ids },
      meta.text,
      acts.reflexives,
    );
  for (const id of acts.earthbends) {
    const w = locate(state.table, id);
    if (w?.zone !== "battlefield") continue;
    events.push({
      kind: "earthbend",
      text: `${w.card.face.name} becomes a 0/0 land creature with haste (earthbend).`,
      seat: d.controller,
      cr: "701.66a",
    });
    // CR 701.66b: "whenever you earthbend" triggers as the delayed trigger is created.
    state = fireEarthbend(kit, state, d.controller);
  }
  for (const level of levels) {
    const gained = gainLevel(state, kit, done.ids.get(ctx.source) ?? Number(ctx.source), level);
    state = gained.state;
    events.push(...gained.events);
  }
  // T-183a: the entering prompts of permanents it put onto the battlefield (a fetched shockland's 2 life).
  const decisions: DecisionDraft[] = [...done.decisions];
  state = dropCopies(state, d, r0.events, events);
  for (const [i, phases] of acts.phases.entries()) {
    if (!state.turn) break;
    state = { ...state, turn: turn.addExtraPhases(state.turn, phases) };
    if (acts.landOnly[i]) {
      // The added combat is the next one this turn (combats are counted as each begins).
      const now = state.turn?.turn.number ?? 0;
      const begun = state.combats?.turn === now ? state.combats.attacked.length : 0;
      state = {
        ...state,
        landAttackOnly: [...(state.landAttackOnly ?? []), { turn: now, combat: begun + i }],
      };
      events.push({
        kind: "phase",
        text: "Only land creatures can attack during that combat phase.",
        seat: d.controller,
        cr: "508.1c",
      });
    }
    events.push({
      kind: "phase",
      text: `After this phase there is an additional combat phase${phases.length > 1 ? " followed by an additional main phase" : ""}.`,
      seat: d.controller,
      cr: "500.8",
    });
  }
  for (const cp of acts.copies) {
    const made = kit.copySpell(state, cp.stack, seatOf(ctx.controller), {
      newTargets: cp.newTargets,
      ...(cp.colours ? { colours: cp.colours } : {}),
    });
    if (!made) continue;
    state = made.state;
    decisions.push(...made.decisions);
  }
  const rt = readData(state);
  const { [d.id]: _old, ...pendingRest } = rt.pending;
  let pending: Record<string, PendingEffect> = pendingRest;
  const ability = {
    name: meta.name,
    text: meta.text,
    card: d.card,
    exactDig: meta.flags?.exactDig === true,
    anyCardSearch: meta.flags?.anyCardSearch === true,
  };
  const newCtx = rekey(ctx, done.ids);
  if (r.actions.length > 0) {
    const what = r.actions.map(describeAction).join("; ");
    decisions.push({
      kind: "manual",
      seat: d.controller,
      reason: "resolve",
      cr: "608.2",
      title: `Resolve by hand: ${meta.name}`,
      text: `Do by hand: ${what} — ${meta.text}`,
      card: { id: d.card, name: meta.name },
    });
    pending = {
      ...pending,
      [d.id]: {
        pending: r.pending
          ? rekey(r.pending, done.ids)
          : {
              decision: { kind: "Manual", player: ctx.controller, text: what },
              queue: [],
              memo: { last: 0, previous: [], did: false },
            },
        ctx: newCtx,
        text: meta.text,
        name: meta.name,
        ...(meta.flags ? { flags: meta.flags } : {}),
        looks: [],
        manual: true,
        ...(r.pending ? { present: true } : {}),
      },
    };
  } else if (r.pending) {
    let p = rekey(r.pending, done.ids);
    let asked = prompt(p.decision, ability);
    if (asked.looks.length > 0) {
      // A look renumbers the library (T-141): follow the cards by position.
      const opened = state;
      for (const l of asked.looks)
        state = safeTable(kit, state, { type: "look", player: l.library, count: l.count }, l.viewer);
      const moved = libraryRemap(opened, state);
      p = rekey(p, moved);
      asked = prompt(p.decision, ability);
      pending = rekeyAll(pending, moved);
    }
    const pd = p.decision;
    if (asked.draft.kind === "effect" && (pd.kind === "UnlessPays" || pd.kind === "Pay"))
      asked = {
        ...asked,
        draft: {
          ...asked.draft,
          prompt: {
            ...asked.draft.prompt,
            // T-198, CR 118.3: the life and energy (the interpreter's check) and the mana (auto-pay) are all there
            payable: pd.payable !== false && kit.pay(state, seatOf(pd.player), pd.mana ?? pd.cost) !== null,
          },
        },
      };
    decisions.push(asked.draft);
    pending = {
      ...pending,
      [d.id]: {
        pending: p,
        ctx: newCtx,
        text: meta.text,
        name: meta.name,
        ...(meta.flags ? { flags: meta.flags } : {}),
        looks: asked.looks.map((l) => ({ viewer: l.viewer, library: l.library })),
        ...(asked.manual ? { manual: true } : {}),
      },
    };
  }
  state = writeData(state, { ...readData(state), pending });
  return { state, decisions, events };
}

/** T-193: the object ids a simple reference names now (Self, chosen ids, a target slot); null otherwise. */
function refIds(ref: fx.Ref, ctx: fx.EffectContext): string[] | null {
  if (ref.kind === "Self") return [ctx.source];
  if (ref.kind === "ObjectIds") return [...ref.ids];
  if (ref.kind === "Target") return [...(ctx.targets?.[ref.slot] ?? [])];
  return null;
}

/** CR 701.27c: only a transforming double-faced permanent on the battlefield can transform. */
function transformable(g: GameState, id: number): boolean {
  const w = locate(g.table, id);
  if (w?.zone !== "battlefield" || w.card.faceDown) return false;
  const data = Object.hasOwn(g.cards, w.card.face.oracleId) ? g.cards[w.card.face.oracleId] : undefined;
  return data !== undefined && /transform/.test(data.layout) && (data.faces?.length ?? 0) === 2;
}

/** CR 701.27a: turns a transforming double-faced permanent over (the same object, CR 711.8). */
function transformState(g: GameState, id: number): { state: GameState; line: EventDraft | null } {
  const key = String(id);
  const rec = Object.hasOwn(g.permanents, key) ? g.permanents[key] : undefined;
  const w = locate(g.table, id);
  if (!rec || !w || !transformable(g, id)) return { state: g, line: null };
  const face = rec.face === 0 ? 1 : 0;
  const data = g.cards[w.card.face.oracleId];
  const name = data?.faces?.[face]?.name ?? w.card.face.name;
  return {
    state: { ...g, permanents: { ...g.permanents, [key]: { ...rec, face } } },
    line: { kind: "transform", text: `${w.card.face.name} transforms into ${name}.`, cr: "701.27a" },
  };
}

/** A delayed effect that refers only to its source (and its controller): safe to keep for later (T-193). */
function onlySelf(e: fx.Effect): boolean {
  const s = JSON.stringify(e);
  return !/"kind":"(?:Manual|Target|Previous|TriggerObject|TriggerPlayer|ObjectIds|Attached|Choose)"/.test(s);
}

/**
 * T-193: the parsed abilities a stack object's reflexive triggers come from (the same ones the engine read for its
 * targets: the face's spell abilities, the activated ability, the trigger's ability). None for a reflexive or
 * delayed trigger itself: what it resolves is not split again.
 */
function reflexiveParents(
  g: GameState,
  d: StackDetail,
): { readonly card: CompactCard; readonly face: number; readonly abilities: readonly fx.Ability[] } | null {
  if (d.from === "trigger") {
    const td = d.data as TriggerData | undefined;
    if (td?.t172 !== 1 || td.reflexive) return null;
    const card = Object.hasOwn(g.cards, td.oracleId) ? g.cards[td.oracleId] : undefined;
    const a = card ? parsedAbilities(card, td.face)[td.ability] : undefined;
    return card && a ? { card, face: td.face, abilities: [a] } : null;
  }
  const card = Object.hasOwn(g.cards, d.oracleId) ? g.cards[d.oracleId] : undefined;
  if (!card) return null;
  if (d.kind === "spell")
    return { card, face: d.face, abilities: parsedAbilities(card, d.face).filter((a) => a.kind === "Spell") };
  if (d.ability === undefined) return null;
  const engineAbility = defaultAbilities(card, d.face)[d.ability];
  if (!engineAbility) return null;
  const want = norm(afterColon(engineAbility.text));
  const a = parsedAbilities(card, d.face).find(
    (x) => x.kind === "Activated" && !x.manaAbility && norm(afterColon(x.text)) === want,
  );
  return a ? { card, face: d.face, abilities: [a] } : null;
}

/**
 * CR 603.12 (T-193): reflexive triggers ("When you do, …") go on the stack under the ability's controller, after
 * the ability resolved; their targets (the ones inside them) are chosen then. They carry the parent's context: the
 * source as it last existed when it left (CR 608.2h; a source moved by this resolution is followed to its new
 * zone, so "another target" still leaves it out), the trigger object and player, the defending player and the
 * event's amount.
 */
function queueReflexives(
  g: GameState,
  kit: RuntimeKit,
  d: StackDetail,
  ctx: fx.EffectContext,
  step: {
    readonly before: fx.EffectWorld;
    readonly events: readonly fx.GameEvent[];
    readonly ids: ReadonlyMap<string, number>;
  },
  text: string,
  effects: readonly fx.Effect[],
): GameState {
  const td = d.from === "trigger" ? (d.data as TriggerData | undefined) : undefined;
  const oracleId = td?.oracleId ?? d.oracleId;
  const face = td?.face ?? d.face;
  const card = Object.hasOwn(g.cards, oracleId) ? g.cards[oracleId] : undefined;
  if (!card) return g;
  let now = ctx.source;
  for (const e of step.events) if (e.kind === "ZoneChange" && e.id === now) now = e.newId;
  const moved = now !== ctx.source;
  const source =
    step.ids.get(now) ?? step.ids.get(ctx.source) ?? (/^\d+$/.test(ctx.source) ? Number(ctx.source) : d.card);
  // A spell is in its graveyard by the time its reflexive trigger resolves: it is read as it was on the stack.
  const lki = ctx.sourceLki ?? (moved || d.kind === "spell" ? step.before.objects[ctx.source] : undefined);
  const all = specsFor(card, face, text) ?? [];
  let world: fx.EffectWorld | null = null;
  const live = effects.filter((effect) => {
    // CR 603.4: "When you do, if …": an intervening "if" false now means it doesn't trigger.
    if (effect.kind !== "Conditional") return true;
    world ??= toWorld(g);
    return (
      fx.conditionHolds(world, effect.condition, {
        ...ctx,
        source: String(source),
        ...(lki ? { sourceLki: lki } : {}),
      }) !== false
    );
  });
  const instances = live.map((effect) => {
    const slots = new Set<number>();
    for (const m of JSON.stringify(effect).matchAll(/"kind":"Target","slot":(\d+)/g)) slots.add(Number(m[1]));
    const specs = all.filter((sp) => slots.has(slotOf(sp.id)));
    const data: TriggerData = {
      t172: 1,
      oracleId,
      face,
      ability: td?.ability ?? -1,
      reflexive: effect,
      ...(ctx.triggerObject ? { triggerObject: ctx.triggerObject } : {}),
      ...(ctx.triggerPlayer ? { triggerPlayer: ctx.triggerPlayer } : {}),
      ...(ctx.defendingPlayer ? { defendingPlayer: ctx.defendingPlayer } : {}),
      ...(ctx.eventAmount !== undefined ? { eventAmount: ctx.eventAmount } : {}),
      ...(ctx.triggerLki ? { triggerLki: ctx.triggerLki } : {}),
      ...(lki ? { sourceLki: lki } : {}),
    };
    return {
      controller: d.controller,
      source,
      name: `${d.name} (when you do)`,
      text,
      oracleId,
      ...(specs.length > 0 ? { targets: specs } : {}),
      data,
    };
  });
  return kit.trigger(g, instances);
}

/**
 * CR 717.2a: a Class's level becomes N. Kept in the runtime's data (the table has no level), so its
 * higher-level abilities start to work; "When this Class becomes level N" triggers (T-182a).
 */
function gainLevel(
  g: GameState,
  kit: RuntimeKit,
  id: number,
  level: number,
): { state: GameState; events: EventDraft[] } {
  const w = locate(g.table, id);
  if (w?.zone !== "battlefield" || classLevelOf(g, id) === level) return { state: g, events: [] };
  const rt = readData(g);
  const key = String(id);
  let state = writeData(g, {
    ...rt,
    objects: { ...rt.objects, [key]: { ...rt.objects[key], classLevel: level } },
  });
  state = kit.fire(state, { kind: "classLevel", card: id, controller: w.card.controller, level });
  return {
    state,
    events: [
      {
        kind: "level",
        text: `${w.card.face.name} becomes level ${level}.`,
        seat: w.card.controller,
        cr: "717.2a",
      },
    ],
  };
}

/**
 * CR 726.2: the monarch's two inherent triggered abilities (no source; controlled by the monarch when they
 * triggered): the end-step draw, and a creature's controller becoming the monarch after it dealt combat damage
 * to the monarch (T-182a). Null: not a monarch trigger.
 */
function monarchTrigger(g: GameState, d: StackDetail, kit: RuntimeKit): Resolution | null {
  const m = d.from === "trigger" ? (d.data as Partial<MonarchData> | undefined) : undefined;
  if (m?.monarch === "draw") {
    if (!isLiving(g, d.controller)) return { state: g, decisions: [], events: [] };
    // A draw replacement or a static that cares about draws (Notion Thief, Laboratory Maniac): by hand.
    if (hazards(g, new Set(["draw"]), new Set()).length > 0)
      return { state: g, decisions: [kit.manualWindow(g, d)], events: [] };
    let state = safeTable(kit, g, { type: "draw", player: d.controller, count: 1 }, d.controller);
    state = kit.fire(state, { kind: "draw", player: d.controller, count: 1 });
    const text = `${seatName(state, d.controller)} draws a card (the monarch).`;
    return { state, decisions: [], events: [{ kind: "draw", text, seat: d.controller, cr: "726.2" }] };
  }
  if (m?.monarch !== "take" || typeof m.seat !== "number") return null;
  // "Its controller": the creature's controller now, or as it last existed if it left (CR 608.2h).
  const w = typeof m.creature === "number" ? locate(g.table, m.creature) : null;
  const seat = w?.zone === "battlefield" ? w.card.controller : m.seat;
  const rt = readData(g);
  if (!isLiving(g, seat) || rt.monarch === pid(seat)) return { state: g, decisions: [], events: [] };
  return {
    state: writeData(g, { ...rt, monarch: pid(seat) }),
    decisions: [],
    events: [{ kind: "monarch", text: `${seatName(g, seat)} becomes the monarch.`, seat, cr: "726.2" }],
  };
}

function resolve(state: GameState, d: StackDetail, kit: RuntimeKit): Resolution {
  const monarch = monarchTrigger(state, d, kit);
  if (monarch) return monarch;
  const rt = readData(state);
  const waiting = rt.pending[d.id];
  if (waiting) {
    // The deciding seat left the game (CR 800.4a): its choice is declined and the effect goes on.
    return answerPending(state, d, waiting, declined(waiting.pending.decision), kit);
  }
  if (d.kind === "spell" && d.effect === "permanent") return enterWithReplacements(state, d, kit);
  const plan = planFor(state, d);
  if (!plan || isWhollyManual(plan.ability))
    return counterAbility(state, d, kit) ?? kit.defaultResolve(state, d);
  let g = state;
  if (plan.once) {
    // "This ability triggers only once each turn." (its own text; checked when it triggers too, CR 603.2)
    const now = turnNumber(g);
    if (rt.once[plan.once] === now)
      return {
        state,
        decisions: [],
        events: [{ kind: "trigger", text: `${plan.name}: only once each turn.`, cr: "603.2" }],
      };
    g = writeData(g, { ...rt, once: { ...rt.once, [plan.once]: now } });
  }
  const before = toWorld(g);
  const r = fx.resolveAbility(before, plan.ability, plan.ctx);
  return step(g, kit, d, before, r, plan.ctx, plan);
}

/**
 * CR 701.6a: "Counter target activated or triggered ability." (Stifle, Tale's End, Disallow) — a spell whose
 * whole text is that one sentence. The interpreter leaves it Manual and a manual window can't take an
 * ability off the stack, so the engine counters the chosen stack objects itself (a spell: its card goes to
 * its owner's graveyard and the engine removes it). Null: not such a spell.
 */
function counterAbility(g: GameState, d: StackDetail, kit: RuntimeKit): Resolution | null {
  if (d.kind !== "spell" || !g.turn) return null;
  const text = d.text.replace(/\s*\([^)]*\)/g, "").trim();
  if (!/^counter target [^.]*\b(?:activated|triggered) abilit(?:y|ies)[^.]*\.$/i.test(text)) return null;
  const chosen = Object.values(d.targets).flatMap((list) =>
    list.flatMap((ch) => ("stack" in ch ? [ch.stack] : [])),
  );
  if (chosen.length === 0) return null;
  let state = g;
  const events: EventDraft[] = [];
  for (const sid of chosen) {
    const target = state.stack[sid];
    const t = state.turn;
    if (!target || !t?.stack.some((o) => o.id === sid)) continue;
    if (stackUncounterable(state, target)) {
      events.push({
        kind: "counter",
        text: `${target.name} can't be countered.`,
        seat: d.controller,
        cr: "101.2",
      });
      continue;
    }
    // A copy of a spell (T-182b) has no card: it leaves the stack and ceases to exist (CR 707.10a).
    if (target.kind === "ability" || target.copy) {
      const { [sid]: _gone, ...rest } = state.stack;
      state = { ...state, turn: turn.counterObject(t, sid).state, stack: rest };
    } else {
      const w = locate(state.table, target.card);
      if (w?.zone !== "stack") continue;
      state = kit.table(
        state,
        { type: "move", cards: [target.card], to: { zone: "graveyard" } },
        d.controller,
      );
    }
    events.push({ kind: "counter", text: `${target.name} is countered.`, seat: d.controller, cr: "701.6a" });
  }
  return { state, decisions: [], events };
}

/**
 * A permanent spell enters (engine). T-183a: its own entering replacements ("enters with counters", "enters
 * tapped unless …", the choices) are applied by the engine as it enters (entering.ts, CR 614.1c, 614.12).
 */
function enterWithReplacements(state: GameState, d: StackDetail, kit: RuntimeKit): Resolution {
  return kit.enterBattlefield(state, d);
}

function answerPending(
  state: GameState,
  d: StackDetail,
  entry0: PendingEffect,
  answer0: fx.Answer,
  kit: RuntimeKit,
): Resolution {
  let g = closeLooks(kit, state, entry0.looks);
  const moved = libraryRemap(state, g);
  const entry = rekey(entry0, moved);
  const answer = rekey(answer0, moved);
  if (entry.present) {
    // A manual window for engine actions is done: now ask the decision that followed.
    const rt = readData(g);
    const { [d.id]: _gone, ...rest } = rt.pending;
    g = writeData(g, { ...rt, pending: rest });
    const before = toWorld(g);
    const r: fx.EffectResult = { world: before, log: [], events: [], actions: [], pending: entry.pending };
    return step(g, kit, d, before, r, entry.ctx, entry);
  }
  const before = toWorld(g);
  const r = fx.resolveDecision(before, entry.pending, answer, entry.ctx);
  const done = step(g, kit, d, before, r, entry.ctx, entry);
  const asked = entry.pending.decision;
  // Not when the searching seat left the game and its choice was declined for it (CR 800.4a).
  if (asked.kind !== "Search" || !isLiving(done.state, seatOf(asked.player))) return done;
  // CR 701.23a: the player searched the library ("whenever an opponent searches their library"; T-182a).
  const searched = kit.fire(done.state, {
    kind: "search",
    player: seatOf(asked.player),
    library: seatOf(asked.library),
  });
  return { ...done, state: searched };
}

/** The oracle-text effect runtime. */
export const effectsRuntime: AbilityRuntime = {
  abilitiesOf: defaultAbilities,
  resolve,
  triggersFor,
  continuous: continuousMods,
  triggerChecks,
  endOfTurn(state, kit) {
    // CR 514.2: "gain control … until end of turn" ends: each such permanent goes back to its controller.
    const data = readData(state);
    let g = state;
    const objects = { ...data.objects };
    let changed = false;
    for (const [key, st] of Object.entries(data.objects)) {
      if (st.controlRevertsTo === undefined) continue;
      const { controlRevertsTo: back, ...rest } = st;
      if (Object.keys(rest).length > 0) objects[key] = rest;
      else delete objects[key];
      changed = true;
      const w = locate(g.table, Number(key));
      if (w?.zone !== "battlefield" || w.card.controller === back || g.left[back] !== null) continue;
      g = kit.table(
        g,
        { type: "move", cards: [Number(key)], to: { zone: "battlefield", player: back } },
        back,
      );
    }
    return changed ? writeData(g, { ...readData(g), objects }) : g;
  },
  activationProblem(state, card, ability) {
    // CR 717.2a: "Level N" may be activated only while the Class is level N-1 (T-182a).
    const m = /^Level (\d+)$/.exec(ability.text.trim());
    if (!m) return null;
    const n = Number(m[1]);
    const now = classLevelOf(state, card.id);
    return now === n - 1
      ? null
      : { reason: `${card.face.name} is level ${now}: Level ${n} needs level ${n - 1}.`, cr: "717.2a" };
  },
  answer(state, decision, answer, kit) {
    const stackId = decision.kind === "effect" || decision.kind === "manual" ? decision.stack : undefined;
    if (!stackId) return null;
    const entry = readData(state).pending[stackId];
    const d = state.stack[stackId];
    if (!entry || !d) return null;
    if (decision.kind === "manual") {
      if (!entry.manual) return null;
      return answerPending(state, d, entry, {}, kit);
    }
    if (!("effect" in answer)) return null;
    if (entry.manual) return null;
    const ans = toAnswer(entry.pending.decision, answer.effect, {
      exactDig: entry.flags?.exactDig === true,
      anyCardSearch: entry.flags?.anyCardSearch === true,
      text: entry.text,
    });
    let g = state;
    const pd = entry.pending.decision;
    const cr = pd.kind === "UnlessPays" ? "118.12a" : "118.3";
    if ((pd.kind === "UnlessPays" || pd.kind === "Pay") && ans.yes === true) {
      // CR 118.3: the whole cost or nothing; T-198: the life and energy first (the interpreter takes them on "yes")
      const label = pd.cost.replace(/^Pay /, "");
      if (pd.payable === false) refuse("cost", `You can't pay ${label} now.`, shortRule(state, pd, cr));
      // CR 118.12a: the mana is paid now, from the payer's pool and untapped sources.
      const paid = kit.pay(g, seatOf(pd.player), pd.mana ?? pd.cost);
      if (!paid) refuse("cost", `You can't pay ${label} now.`, cr);
      g = paid;
    }
    // T-198, CR 118.3, 118.12: "you may sacrifice a land. If you do, …" can't be chosen without a land to sacrifice
    if (pd.kind === "Optional" && ans.yes === true && pd.payable === false)
      refuse("cost", "You can't pay this cost now.", "118.3");
    return answerPending(g, d, entry, ans, kit);
  },
};

/**
 * The rule a refused payment cites: CR 119.4 when the life is what is short, CR 107.14 for energy, else the mana
 * rule given (CR 118.3, or 118.12a for "unless").
 */
function shortRule(g: GameState, pd: fx.PaySplit & { readonly player: string }, mana: string): string {
  const p = g.table.players[seatOf(pd.player)];
  if ((pd.life ?? 0) > 0 && (p?.life ?? 0) < (pd.life ?? 0)) return "119.4";
  if ((pd.energy ?? 0) > 0 && (p?.counters.energy ?? 0) < (pd.energy ?? 0)) return "107.14";
  return mana;
}
