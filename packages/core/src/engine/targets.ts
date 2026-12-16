/**
 * Targeting adapter: the table as the targeting module (T-165) sees it, legal choices for the UI, and the
 * checks on announcing (CR 601.2c) and on resolution (CR 608.2b).
 */
import type { TargetSpec } from "../rules/targeting/index.ts";
import * as targeting from "../rules/targeting/index.ts";
import type * as turn from "../rules/turn/index.ts";
import type { TableCard } from "../table/types.ts";
import {
  cardData,
  characteristics,
  combatProfile,
  liveCharacteristics,
  modsOf,
  spellAbility,
} from "./cards.ts";
import { battlefield, info, isLiving, locate, pid, seatOf, visibleTo } from "./core.ts";
import type { GameState, StackDetail, TargetChoice, TargetChoices, TargetSpecHint } from "./types.ts";

const views = new WeakMap<GameState, targeting.GameView>();

/** Every targetable object: permanents, spells and abilities on the stack, cards in graveyards and exile. */
export function targetView(g: GameState): targeting.GameView {
  const hit = views.get(g);
  if (hit) return hit;
  const players: targeting.TargetPlayer[] = g.names.map((_, i) => ({
    id: pid(i),
    ...(g.left[i] !== null ? { left: true } : {}),
  }));
  const objects: targeting.TargetObject[] = [];
  const attacking = new Map<number, targeting.AttackInfo>();
  const blocking = new Set<number>();
  const blocked = new Set<number>();
  for (const a of g.combat?.attacks ?? []) {
    if ("player" in a.target)
      attacking.set(a.card, {
        defenderKind: "player",
        defender: pid(a.target.player),
        defendingPlayer: pid(a.target.player),
      });
    else {
      const pw = locate(g.table, a.target.planeswalker);
      const def = pid(pw?.card.controller ?? 0);
      attacking.set(a.card, {
        defenderKind: "planeswalker",
        defender: String(a.target.planeswalker),
        defendingPlayer: def,
      });
    }
  }
  for (const b of g.combat?.blocks ?? []) {
    blocking.add(b.card);
    for (const a of b.attackers) blocked.add(a);
  }
  for (const card of battlefield(g.table)) {
    if (!isLiving(g, card.controller)) continue;
    const face = info(g, card.id)?.face ?? 0;
    // T-193: animation effects (Earthbend) count: a land creature is a creature target.
    const ch = liveCharacteristics(g, card, face);
    const mod = modsOf(g, card.id);
    const counters = (card.counters["+1/+1"] ?? 0) - (card.counters["-1/-1"] ?? 0);
    const plus = counters + mod.power;
    const plusT = counters + mod.toughness;
    const att = attacking.get(card.id);
    const dmg = info(g, card.id)?.damage ?? 0;
    objects.push({
      id: String(card.id),
      zone: "battlefield",
      owner: pid(card.owner),
      controller: pid(card.controller),
      name: card.faceDown ? "" : ch.name,
      types: card.faceDown ? ["Creature"] : ch.types,
      subtypes: card.faceDown ? [] : ch.subtypes,
      supertypes: card.faceDown ? [] : ch.supertypes,
      colours: card.faceDown ? "" : ch.colours,
      manaValue: card.faceDown ? 0 : ch.manaValue,
      ...(card.faceDown
        ? { power: 2, toughness: 2 }
        : {
            ...(ch.power !== undefined ? { power: ch.power + plus } : {}),
            ...(ch.toughness !== undefined ? { toughness: ch.toughness + plusT } : {}),
          }),
      abilities: card.faceDown ? [] : ch.lines,
      tapped: card.tapped,
      ...(att ? { attacking: att } : {}),
      ...(blocking.has(card.id) ? { blocking: true } : {}),
      ...(blocked.has(card.id) ? { blocked: true } : {}),
      token: card.token,
      faceDown: card.faceDown,
      ...(dmg > 0 ? { dealtDamageThisTurn: true } : {}),
      isCommander: card.commander !== null,
      counters: card.counters,
    });
  }
  const t = g.turn;
  for (const o of t?.stack ?? []) {
    const d = g.stack[o.id];
    if (!d) continue;
    const w = d.kind === "spell" ? locate(g.table, d.card) : null;
    // A copy of a spell (CR 707.10) has the copied spell's characteristics, read from the card data.
    const copied = d.copy && Object.hasOwn(g.cards, d.oracleId) ? (g.cards[d.oracleId] ?? null) : null;
    const data = copied ?? (w ? cardData(g, w.card) : null);
    const ch0 = copied
      ? characteristics(copied, (w?.card ?? null) as TableCard, d.face)
      : w
        ? characteristics(data, w.card, d.face)
        : null;
    const ch = ch0 && d.colours !== undefined ? { ...ch0, colours: d.colours } : ch0;
    objects.push({
      id: o.id,
      zone: "stack",
      owner: o.owner,
      controller: o.controller,
      name: w?.card.faceDown ? "" : (ch?.name ?? d.name),
      types: ch && !w?.card.faceDown ? ch.types : [],
      subtypes: ch && !w?.card.faceDown ? ch.subtypes : [],
      supertypes: ch && !w?.card.faceDown ? ch.supertypes : [],
      colours: ch && !w?.card.faceDown ? ch.colours : "",
      manaValue: ch && !w?.card.faceDown ? ch.manaValue : 0,
      stackKind: d.kind === "spell" ? "spell" : d.abilityKind === "triggered" ? "triggered" : "activated",
      targetCount: o.targets.length,
      ...(w && !d.copy ? { isCommander: w.card.commander !== null } : {}),
    });
  }
  for (const p of g.table.players) {
    if (!isLiving(g, p.seat)) continue;
    for (const zone of ["graveyard", "exile", "command"] as const) {
      for (const card of p.zones[zone]) {
        if (card.faceDown) continue;
        const ch = characteristics(cardData(g, card), card, 0);
        objects.push({
          id: String(card.id),
          zone,
          owner: pid(card.owner),
          controller: pid(card.owner),
          name: ch.name,
          types: ch.types,
          subtypes: ch.subtypes,
          supertypes: ch.supertypes,
          colours: ch.colours,
          manaValue: ch.manaValue,
          ...(ch.power !== undefined ? { power: ch.power } : {}),
          ...(ch.toughness !== undefined ? { toughness: ch.toughness } : {}),
          abilities: ch.lines,
          isCommander: card.commander !== null,
        });
      }
    }
  }
  const view = { players, objects };
  views.set(g, view);
  return view;
}

export function toRef(choice: TargetChoice): targeting.TargetRef {
  if ("player" in choice) return { kind: "player", id: pid(choice.player) };
  if ("card" in choice) return { kind: "object", id: String(choice.card) };
  return { kind: "object", id: choice.stack };
}

export function toTurnRef(choice: TargetChoice): turn.TargetRef {
  if ("player" in choice) return { kind: "player", id: pid(choice.player) };
  if ("card" in choice) return { kind: "object", id: String(choice.card) };
  return { kind: "stack", id: choice.stack };
}

export function fromRef(ref: targeting.TargetRef): TargetChoice {
  if (ref.kind === "player") return { player: seatOf(ref.id) };
  return /^s\d+$/.test(ref.id) ? { stack: ref.id } : { card: Number(ref.id) };
}

const sameChoice = (a: TargetChoice, b: TargetChoice): boolean =>
  ("player" in a && "player" in b && a.player === b.player) ||
  ("card" in a && "card" in b && a.card === b.card) ||
  ("stack" in a && "stack" in b && a.stack === b.stack);

export function candidateOf(
  view: targeting.GameView,
  choice: TargetChoice,
): targeting.TargetCandidate | null {
  const ref = toRef(choice);
  if (ref.kind === "player") {
    const player = view.players.find((p) => p.id === ref.id);
    return player ? { kind: "player", player } : null;
  }
  const object = view.objects.find((o) => o.id === ref.id);
  return object ? { kind: "object", object } : null;
}

/** The spell (or the source of an ability) as the targeting module sees it. */
export function sourceFor(
  g: GameState,
  s: {
    controller: number;
    card: number;
    kind: "spell" | "ability";
    abilityKind?: string;
    face: number;
    stackId?: string;
    /** A copy's colours when a copy effect changed them (Fork; T-182b). */
    colours?: string;
  },
): targeting.TargetSource {
  const w = locate(g.table, s.card);
  const data = w ? cardData(g, w.card) : null;
  const ch = w ? characteristics(data, w.card, s.face) : null;
  return {
    id: s.kind === "spell" && s.stackId ? s.stackId : String(s.card),
    controller: pid(s.controller),
    kind: s.kind === "spell" ? "spell" : s.abilityKind === "triggered" ? "triggered" : "activated",
    ...(s.stackId ? { stackId: s.stackId } : {}),
    name: ch?.name ?? "",
    colours: s.colours ?? ch?.colours ?? "",
    types: ch?.types ?? [],
    subtypes: ch?.subtypes ?? [],
    supertypes: ch?.supertypes ?? [],
    manaValue: ch?.manaValue ?? 0,
  };
}

/** The player a trigger instance is about (TriggerData.thatPlayer, T-183b), if any. */
function thatPlayerOf(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const p = (data as { thatPlayer?: unknown }).thatPlayer;
  return typeof p === "string" ? p : undefined;
}

export function targetCtx(
  g: GameState,
  source: targeting.TargetSource,
  extra: { x?: number; kicked?: number; chosen?: TargetChoices } = {},
): targeting.TargetContext {
  const view = targetView(g);
  const chosen: Record<string, targeting.TargetRef[]> = {};
  for (const [k, v] of Object.entries(extra.chosen ?? {})) chosen[k] = v.map(toRef);
  const defending = g.combat?.attacks.find((a) => "player" in a.target);
  // T-183b, CR 508.3e: a "whenever you attack a player" trigger is about one player attacked: "target creature
  // that player controls" is that player's, and so is "defending player".
  const that = source.stackId ? thatPlayerOf(g.stack[source.stackId]?.data) : undefined;
  return {
    source,
    players: view.players,
    view,
    ...(that !== undefined
      ? { defendingPlayer: that, contextPlayer: that }
      : defending && "player" in defending.target
        ? { defendingPlayer: pid(defending.target.player) }
        : {}),
    ...(extra.x !== undefined ? { x: extra.x } : {}),
    ...(extra.kicked !== undefined ? { kicked: extra.kicked } : {}),
    chosen,
  };
}

/** Each spec with every legal choice now (CR 601.2c), for the UI and the bots. */
export function specHints(
  g: GameState,
  specs: readonly TargetSpec[],
  ctx: targeting.TargetContext,
  viewer: number,
): TargetSpecHint[] {
  const view = targetView(g);
  return specs.map((spec) => ({
    id: spec.id,
    text: spec.text,
    min: spec.min,
    max: spec.variable === "X" || spec.variable === "upToX" ? (ctx.x ?? 0) : spec.max,
    ...(spec.variable === "X" || spec.variable === "upToX" ? { variable: spec.variable } : {}),
    candidates: targeting
      .legalTargets(spec, view, ctx)
      .map(fromRef)
      .filter((ch) => {
        if (!("card" in ch)) return true;
        const w = locate(g.table, ch.card);
        return w !== null && visibleTo(g.table, w, viewer);
      }),
  }));
}

/** Specs with the X, kicker and per-player expansions applied. */
export function expandSpecs(
  specs: readonly TargetSpec[],
  controller: number,
  g: GameState,
  kicked: number,
): TargetSpec[] {
  const paid = targeting.targetsWhenPaid(specs, { kicked });
  const players = g.names.map((_, i) => ({ id: pid(i), ...(isLiving(g, i) ? {} : { left: true }) }));
  return targeting.expandPerPlayer(paid, pid(controller), players);
}

export type TargetProblem = { readonly message: string; readonly cr: string };

/**
 * Checks the announced targets against the specs (CR 601.2c, 115): every spec gets between min and max legal
 * targets, nothing unknown is named. Unknown or hidden ids get the same message as illegal ones.
 */
export function checkTargets(
  g: GameState,
  specs: readonly TargetSpec[],
  chosen: TargetChoices,
  source: targeting.TargetSource,
  extra: { x: number; kicked: number },
): TargetProblem | null {
  const ids = new Set(specs.map((s) => s.id));
  for (const key of Object.keys(chosen)) {
    if (!ids.has(key)) return { message: `This spell or ability has no target "${key}".`, cr: "601.2c" };
  }
  const view = targetView(g);
  const sofar: Record<string, TargetChoice[]> = {};
  for (const spec of specs) {
    const picks = Object.hasOwn(chosen, spec.id) ? (chosen[spec.id] ?? []) : [];
    const ctx = targetCtx(g, source, { x: extra.x, kicked: extra.kicked, chosen: sofar });
    const n = targeting.targetCount(spec, { x: extra.x, kicked: extra.kicked });
    if (picks.length < n.min)
      return {
        message: `Choose ${n.min === 1 ? "a target" : `${n.min} targets`} for "${spec.text}".`,
        cr: "601.2c",
      };
    if (n.max !== null && picks.length > n.max)
      return { message: `Too many targets for "${spec.text}".`, cr: "601.2c" };
    for (let i = 0; i < picks.length; i++) {
      const pick = picks[i] as TargetChoice;
      if (picks.slice(0, i).some((p) => sameChoice(p, pick)))
        return { message: 'The same target was chosen twice for one word "target".', cr: "115.3" };
      const cand = candidateOf(view, pick);
      if (!cand) return { message: "That isn't a legal target.", cr: "115.1" };
      const verdict = targeting.isLegalTarget(spec, cand, ctx);
      if (!verdict.legal)
        return {
          message: `That isn't a legal target: ${verdict.detail}.`,
          cr: verdict.rule.replace(/^CR /, ""),
        };
    }
    sofar[spec.id] = [...picks];
  }
  return null;
}

/** The target specs a stack object was announced with (spells from the card, abilities from the runtime). */
export function specsOf(
  g: GameState,
  d: StackDetail,
  abilitySpecs?: readonly TargetSpec[],
): readonly TargetSpec[] {
  if (abilitySpecs) return abilitySpecs;
  // CR 702.96b: an overloaded spell has no targets.
  if (d.kind !== "spell" || d.alternative === "overload") return [];
  const data = Object.hasOwn(g.cards, d.oracleId) ? g.cards[d.oracleId] : undefined;
  if (!data) return [];
  const ability = spellAbility(data, d.face);
  if (!ability) return [];
  const specs = ability.modes ? targeting.targetsForModes(ability, d.modes) : ability.targets;
  return expandSpecs(specs, d.controller, g, d.kicked);
}

/**
 * CR 608.2b: whether one announced target is still legal as the object resolves. A target that changed zones
 * is gone (CR 400.7: a new object); otherwise the spec is checked again (hexproof gained, colour changed).
 */
export function targetStillLegal(
  g: GameState,
  t: turn.TargetRef,
  o: turn.StackObject,
  specs?: readonly TargetSpec[],
): boolean {
  const view = targetView(g);
  const choice: TargetChoice =
    t.kind === "player"
      ? { player: seatOf(t.id) }
      : t.kind === "stack"
        ? { stack: t.id }
        : { card: Number(t.id) };
  const cand = candidateOf(view, choice);
  if (!cand) return false;
  if (cand.kind === "player") {
    if (!isLiving(g, (choice as { player: number }).player)) return false;
  }
  const d = g.stack[o.id];
  if (!d) return true;
  const all = specs ?? d.specs ?? specsOf(g, d);
  const specId = Object.entries(d.targets).find(([, list]) => list.some((x) => sameChoice(x, choice)))?.[0];
  const spec = all.find((s) => s.id === specId);
  if (!spec) return true;
  const source = sourceFor(g, {
    controller: d.controller,
    card: d.card,
    kind: d.kind,
    face: d.face,
    stackId: d.id,
    ...(d.abilityKind ? { abilityKind: d.abilityKind } : {}),
    ...(d.colours !== undefined ? { colours: d.colours } : {}),
  });
  const verdict = targeting.isLegalTarget(spec, cand, targetCtx(g, source, { x: d.x, kicked: d.kicked }), {
    phase: "resolve",
  });
  return verdict.legal || verdict.reason === "unparsed";
}

/** Keywords of a permanent's own text that targeting and combat care about (for hints). */
export function hasFlying(g: GameState, id: number): boolean {
  const w = locate(g.table, id);
  const data = w ? cardData(g, w.card) : null;
  return data ? combatProfile(data).keywords.includes("flying") : false;
}
