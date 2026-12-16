/**
 * Playing lands, casting spells and activating abilities (CR 305, 601, 602, 605, 606): timing from the turn
 * module, costs and payment from the mana module (commander tax CR 903.8, commander identity CR 903.4),
 * targets from the targeting module, then onto the stack.
 */
import type { CompactCard } from "../card.ts";
import type { Colour } from "../colour.ts";
import { normaliseColours } from "../colour.ts";
import * as mana from "../rules/mana/index.ts";
import type { TargetSpec } from "../rules/targeting/index.ts";
import * as targeting from "../rules/targeting/index.ts";
import * as turn from "../rules/turn/index.ts";
import type { TableCard, TableState } from "../table/types.ts";
import {
  type AltCost,
  alternativeCosts,
  cardData,
  castSpeeds,
  characteristics,
  combatProfile,
  costsOf,
  isPermanentFace,
  liveCharacteristics,
  manaProfile,
  modsOf,
  overloadText,
  spellAbility,
  typesOf,
} from "./cards.ts";
import {
  addDecision,
  battlefield,
  type Ctx,
  emit,
  info,
  isLiving,
  locate,
  pid,
  reconcile,
  refuse,
  rule,
  seatName,
  seeCard,
  set,
  setInfo,
  spellEffect,
  tbl,
  turnState,
  type Where,
} from "./core.ts";
import { norm, reflexiveSlots, slotOf } from "./effects/triggers.ts";
import { parsedAbilities } from "./effects/world.ts";
import { afterEntering, fireTriggers, queueInstances, runTurn } from "./flow.ts";
import type { Ability, AbilityRuntime, DecisionDraft } from "./runtime.ts";
import {
  checkTargets,
  expandSpecs,
  sourceFor,
  specHints,
  targetCtx,
  targetView,
  toRef,
  toTurnRef,
} from "./targets.ts";
import type {
  AbilityHint,
  AlternativeCostHint,
  CastHint,
  GameState,
  IntentBody,
  ManaLetter,
  PaymentRecord,
  StackDetail,
  TargetChoices,
} from "./types.ts";

type CastIntent = Extract<IntentBody, { type: "castSpell" }>;
type ActivateIntent = Extract<IntentBody, { type: "activateAbility" }>;
type LandIntent = Extract<IntentBody, { type: "playLand" }>;

// ---------------------------------------------------------------------------------------------- helpers

/** CR 302.6: a creature that hasn't been under its controller's control since their latest turn began. */
export function summoningSick(g: GameState, card: TableCard): boolean {
  const rec = info(g, card.id);
  const start = g.turnStarts[card.controller];
  if (!rec || start === null || start === undefined) return true;
  return rec.since > start;
}

export function hasHaste(g: GameState, card: TableCard): boolean {
  if (card.faceDown) return false;
  const data = cardData(g, card);
  if (data !== null && combatProfile(data).keywords.includes("haste")) return true;
  // T-193: haste from an effect (Earthbend's "with haste", an anthem's "have haste"; CR 702.10a).
  return modsOf(g, card.id).keywords.includes("haste");
}

function isCreature(g: GameState, card: TableCard): boolean {
  if (card.faceDown) return true;
  const data = cardData(g, card);
  if (!data) return liveCharacteristics(g, card).types.includes("Creature");
  // T-193: an animation effect makes a land a creature (CR 613.1d): summoning sickness applies to it.
  return liveCharacteristics(g, card, info(g, card.id)?.face ?? 0).types.includes("Creature");
}

function profileOf(g: GameState, card: TableCard): mana.ManaSourceProfile | null {
  if (card.faceDown) return null;
  const data = cardData(g, card);
  if (data) return manaProfile(data, info(g, card.id)?.face ?? 0);
  return Object.hasOwn(mana.TOKEN_MANA_TEXT, card.face.name) ? mana.tokenManaSource(card.face.name) : null;
}

/** The seat's permanents that can make mana, as the payment solver sees them. */
export function manaSources(g: GameState, seat: number): mana.ManaSourceState[] {
  const out: mana.ManaSourceState[] = [];
  for (const card of g.table.players[seat]?.zones.battlefield ?? []) {
    if (card.controller !== seat) continue;
    const profile = profileOf(g, card);
    if (!profile || profile.abilities.length === 0) continue;
    const sick = isCreature(g, card) && summoningSick(g, card) && !hasHaste(g, card);
    // T-183a: the colour chosen as it entered ("Add one mana of the chosen color", CR 614.12).
    const chosen = info(g, card.id)?.chosen?.colour;
    out.push(
      mana.manaSourceState(String(card.id), profile, {
        tapped: card.tapped,
        sick,
        counters: card.counters,
        ...(chosen ? { chosenColour: chosen as Colour } : {}),
      }),
    );
  }
  return out;
}

function identityOf(table: TableState, seat: number): string | null {
  const p = table.players[seat];
  if (!p || p.commanders.length === 0) return null;
  return normaliseColours(p.commanders.map((f) => f.ci ?? "").join(""));
}

function landMask(g: GameState, seat: number, whose: "you" | "opponents"): number {
  let mask = 0;
  for (const card of battlefield(g.table)) {
    if (!isLiving(g, card.controller)) continue;
    if ((whose === "you") !== (card.controller === seat)) continue;
    const data = cardData(g, card);
    if (!data || !typesOf(data, info(g, card.id)?.face ?? 0).types.includes("Land")) continue;
    for (const a of manaProfile(data, info(g, card.id)?.face ?? 0).abilities) {
      if (a.produces.kind === "landTypes") continue;
      mask |= mana.productionMask(a.produces);
    }
  }
  return mask;
}

function payOptions(g: GameState, seat: number, extra: Partial<mana.PayOptions> = {}): mana.PayOptions {
  const p = g.table.players[seat];
  return {
    pool: g.pools[seat] ?? mana.EMPTY_MANA_POOL,
    life: p?.life ?? 0,
    handSize: p?.zones.hand.length ?? 0,
    commanderIdentity: identityOf(g.table, seat),
    ownLandTypes: landMask(g, seat, "you"),
    opponentLandTypes: landMask(g, seat, "opponents"),
    ...extra,
  };
}

const letters = (units: readonly mana.ManaType[]): ManaLetter[] => units.map((u) => u as ManaLetter);

/** Carries out a payment plan on the table: taps, sacrifices, counters, life, the pool (CR 601.2g-h). */
function carryOut(
  c: Ctx,
  seat: number,
  plan: mana.PaymentPlan,
  sources: readonly mana.ManaSourceState[],
  cost: string,
): PaymentRecord {
  const tap: number[] = [];
  const untap: number[] = [];
  const produced: mana.ManaType[] = [];
  for (const act of plan.activations) {
    const src = sources.find((s) => s.id === act.source);
    const ability = src?.abilities[act.ability];
    const id = Number(act.source);
    if (ability?.tap && !tap.includes(id)) tap.push(id);
    if (ability?.untap) untap.push(id);
    if (act.removeCounters) {
      tbl(
        c,
        {
          type: "counter",
          target: { card: id },
          kind: act.removeCounters.counter,
          delta: -act.removeCounters.count,
        },
        seat,
      );
    }
    produced.push(...act.produced);
  }
  for (const conv of plan.convoked) tap.push(Number(conv.id));
  for (const imp of plan.improvised) tap.push(Number(imp));
  const live = tap.filter((id) => locate(c.g.table, id)?.zone === "battlefield");
  if (live.length > 0) tbl(c, { type: "tap", cards: live, tapped: true }, seat);
  const relive = untap.filter((id) => locate(c.g.table, id)?.zone === "battlefield");
  if (relive.length > 0) tbl(c, { type: "tap", cards: relive, tapped: false }, seat);
  // The tapped permanents as they were tapped, for a source a cost also sacrificed (Treasure; T-182a).
  const asTapped = new Map(live.map((id) => [id, locate(c.g.table, id)?.card]));
  const sac = plan.sacrificed.map(Number).filter((id) => locate(c.g.table, id)?.zone === "battlefield");
  if (sac.length > 0)
    tbl(c, { type: "move", cards: sac, to: { zone: "graveyard" } }, seat, { sacrifice: true });
  const lose = plan.life + plan.damage;
  if (lose > 0) {
    tbl(c, { type: "life", player: seat, delta: -lose }, seat);
    fireTriggers(c, { kind: "life", player: seat, delta: -lose });
  }
  set(c, { pools: c.g.pools.map((p, i) => (i === seat ? plan.pool : p)) });
  // CR 605.1b: tapping a permanent for mana may trigger (Wild Growth, Crypt Ghast); convoke and improvise taps
  // aren't mana abilities. Their extra mana comes after the payment and floats (T-182a).
  const forMana = new Set(
    plan.activations.flatMap((act) =>
      sources.find((s) => s.id === act.source)?.abilities[act.ability]?.tap ? [Number(act.source)] : [],
    ),
  );
  for (const id of live) {
    if (!forMana.has(id)) continue;
    const gone = locate(c.g.table, id)?.zone !== "battlefield";
    const lki = gone ? asTapped.get(id) : undefined;
    fireTriggers(c, { kind: "tappedForMana", card: id, controller: seat, ...(lki ? { lki } : {}) });
  }
  return { cost, tapped: live, sacrificed: sac, life: lose, mana: letters(plan.spent.map((s) => s.type)) };
}

/** Takes the triggers queued after the first `keep` out of the turn state, to be put back by releaseTriggers. */
function holdTriggers(c: Ctx, keep: number): turn.PendingTrigger[] {
  const t = turnState(c);
  if (t.pendingTriggers.length <= keep) return [];
  set(c, { turn: { ...t, pendingTriggers: t.pendingTriggers.slice(0, keep) } });
  return t.pendingTriggers.slice(keep);
}

function releaseTriggers(c: Ctx, held: readonly turn.PendingTrigger[]): void {
  if (held.length === 0) return;
  const t = turnState(c);
  const triggerOrders = { ...t.triggerOrders };
  for (const x of held) delete triggerOrders[x.controller];
  set(c, { turn: { ...t, pendingTriggers: [...t.pendingTriggers, ...held], triggerOrders } });
}

/**
 * Pays a mana cost ("{2}", "{1}{U}") for a seat from its pool and untapped mana sources (T-172: an "unless …
 * pays" or "may pay" while an effect resolves). False, with nothing changed, when it can't be paid.
 */
export function payMana(c: Ctx, seat: number, cost: string): boolean {
  if (!isLiving(c.g, seat)) return false;
  const req = mana.manaCost(cost, { x: 0 });
  if (mana.requirementSize(mana.resolveX(req)) === 0) return true;
  const sources = manaSources(c.g, seat);
  const pay = autoPayPreferLands(c.g, req, sources, payOptions(c.g, seat, { purpose: { kind: "ability" } }));
  if (!pay.ok) return false;
  carryOut(c, seat, pay.plan, sources, cost);
  return true;
}

/** Cost modifiers and flash grants from continuous effects (T-172) that apply to a seat's spell. */
function modsApply(
  m: {
    readonly seats: readonly number[];
    readonly types?: readonly string[];
    readonly anyTypes?: readonly string[];
    readonly notTypes?: readonly string[];
    readonly colours?: string;
    readonly card?: number;
  },
  seat: number,
  types: readonly string[],
  card?: number,
  colours = "",
): boolean {
  return (
    m.seats.includes(seat) &&
    (m.colours === undefined || [...m.colours].some((ch) => colours.includes(ch))) &&
    (m.card === undefined || m.card === card) &&
    (m.types ?? []).every((t) => types.includes(t)) &&
    (m.anyTypes === undefined || m.anyTypes.some((t) => types.includes(t))) &&
    !(m.notTypes ?? []).some((t) => types.includes(t))
  );
}

function requirePriority(c: Ctx, seat: number): turn.TurnState {
  const t = turnState(c);
  if (t.priority !== pid(seat)) refuse("no-priority", "You don't have priority.", "117.1");
  if (t.pendingTriggers.length > 0)
    refuse("not-now", "Triggered abilities must go on the stack first.", "117.5");
  return t;
}

function stackIdAfter(before: turn.TurnState, after: turn.TurnState): string {
  const known = new Set(before.stack.map((o) => o.id));
  const added = after.stack.find((o) => !known.has(o.id));
  return added?.id ?? "";
}

function costText(cost: mana.Cost): string {
  return mana.formatRequirement(mana.resolveX(cost)) || "{0}";
}

// ----------------------------------------------------------------------------------------------- lands

export function playLand(c: Ctx, seat: number, intent: LandIntent): void {
  const t = requirePriority(c, seat);
  const w = seeCard(c, intent.card, seat);
  if (w.zone !== "hand") refuse("wrong-zone", "Lands are played from your hand.", "305.1");
  const data = cardData(c.g, w.card);
  const face = intent.face ?? 0;
  const speed = data ? castSpeeds(data)[face] : undefined;
  if (!data || speed?.speed !== "land") refuse("wrong-zone", "That card can't be played as a land.", "305.1");
  const verdict = turn.canPlayLand(t, pid(seat));
  const overridden = rule(
    c,
    verdict.ok,
    "land-drop",
    verdict.ok ? "" : verdict.reason,
    verdict.ok ? undefined : verdict.rule,
  );
  if (!overridden) runTurn(c, (s) => turn.playLand(s, pid(seat)));
  const newId = c.g.table.nextId;
  tbl(c, { type: "move", cards: [w.card.id], to: { zone: "battlefield", player: seat } }, seat);
  reconcile(c);
  setInfo(c, newId, { face, controller: seat });
  emit(c, "land", `${seatName(c.g, seat)} plays ${data.name.split(" // ")[face] ?? data.name}.`, {
    seat,
    cr: "305.1",
  });
  const drafts: DecisionDraft[] = [];
  const held = afterEntering(c, newId, seat, face, drafts, undefined, true);
  for (const d of drafts) addDecision(c, d);
  // T-183a: held back while an entering prompt is open; the last answer fires it (CR 614.12a).
  if (!held) fireTriggers(c, { kind: "enters", card: newId, controller: seat, land: true });
}

// ------------------------------------------------------------------------------------ reflexive targets

const afterColon = (s: string): string => {
  const i = s.indexOf(":");
  return i >= 0 && !s.slice(0, i).includes(".") ? s.slice(i + 1) : s;
};

/**
 * CR 603.12, 601.2c (T-193): the targets of a reflexive trigger ("When you do, …") the engine puts on the stack are
 * chosen then, not when the spell is cast or the ability activated. Those specs are left out here.
 */
function laterTargetsOut(
  specs: readonly TargetSpec[],
  data: CompactCard,
  face: number,
  which: "spell" | { readonly text: string },
): TargetSpec[] {
  const abilities = parsedAbilities(data, face);
  let slots: Set<number>;
  if (which === "spell")
    slots = reflexiveSlots(
      data,
      face,
      abilities.filter((x) => x.kind === "Spell"),
    );
  else {
    const want = norm(afterColon(which.text));
    const hit = abilities.find((x) => x.kind === "Activated" && norm(afterColon(x.text)) === want);
    slots = hit ? reflexiveSlots(data, face, [hit]) : new Set();
  }
  return slots.size === 0 ? [...specs] : specs.filter((sp) => !slots.has(slotOf(sp.id)));
}

/** An activated or loyalty ability's target specs announced on activation (reflexive ones later, T-193). */
function abilitySpecs(g: GameState, card: TableCard, a: Ability, seat: number): TargetSpec[] {
  const specs = expandSpecs(a.targets, seat, g, 0);
  const data = cardData(g, card);
  return data && !card.faceDown
    ? laterTargetsOut(specs, data, info(g, card.id)?.face ?? 0, { text: a.text })
    : specs;
}

// --------------------------------------------------------------------------------------------- casting

/** T-193, CR 701.65a: an airbended card's owner may cast it from exile by paying {2} rather than its mana cost. */
const AIRBEND_ALT: AltCost = {
  kind: "alternative",
  text: "Airbend: cast it from exile for {2}",
  mana: "{2}",
  life: 0,
  exile: null,
  condition: null,
};

/** T-193: the seat that may cast this exiled card for {2} (it was airbended), or null. */
export function airbendOwner(g: GameState, id: number): number | null {
  const key = String(id);
  return g.airbended && Object.hasOwn(g.airbended, key) ? (g.airbended[key] ?? null) : null;
}

interface CastPlan {
  readonly data: CompactCard;
  readonly face: number;
  readonly from: "hand" | "command" | "exile";
  readonly speed: turn.Speed;
  readonly ability: targeting.ParsedAbility | null;
  readonly specs: readonly TargetSpec[];
  readonly cost: mana.Cost;
  /** T-182b: the alternative cost paid instead of the mana cost (CR 118.9), if any. */
  readonly alt: AltCost | null;
}

/**
 * CR 118.9, 601.2f: the cost to pay with an alternative cost: its mana (or {0}) and life, plus the spell's
 * additional costs and its keyword payment (convoke, delve: CR 702.51b, 702.66b apply to the total cost).
 */
function altBase(cost: mana.Cost, alt: AltCost): mana.Cost {
  const base = mana.manaCost(alt.mana === "" ? "{0}" : alt.mana);
  const life: mana.AdditionalCost[] = alt.life > 0 ? [{ kind: "payLife", amount: alt.life }] : [];
  return {
    ...base,
    additional: [...cost.additional, ...life],
    ...(cost.payWith ? { payWith: cost.payWith } : {}),
  };
}

function castable(
  g: GameState,
  w: Where,
  seat: number,
  face: number,
  x: number,
  kicked: number,
  alt0: AltCost | null = null,
): CastPlan | string {
  let alt = alt0;
  const airbent = w.zone === "exile" && airbendOwner(g, w.card.id) === seat;
  const from = w.zone === "command" ? "command" : w.zone === "hand" ? "hand" : airbent ? "exile" : null;
  if (!from)
    return "Spells are cast from your hand or the command zone here; use a manual action for other zones.";
  // CR 701.65a: an airbended card is cast for {2} rather than its mana cost (T-193).
  if (from === "exile") alt = AIRBEND_ALT;
  if (w.card.owner !== seat) return "That isn't your card.";
  if (from === "command" && w.card.commander === null)
    return "Only your commander can be cast from the command zone.";
  const data = cardData(g, w.card);
  if (!data) return "That card has no rules data.";
  const speeds = castSpeeds(data);
  const speed = speeds[face];
  if (!speed) return "That face can't be cast.";
  if (speed.speed === "land") return "A land is played, not cast.";
  const ability = spellAbility(data, face);
  const costs0 = costsOf(data, face, x);
  const costs = alt ? { ...costs0, cost: altBase(costs0.cost, alt) } : costs0;
  let cost = kicked > 0 ? mana.withKicker(costs, kicked) : costs.cost;
  if (from === "command") {
    const casts = g.table.players[seat]?.commanderCasts[w.card.commander ?? 0] ?? 0;
    if (casts > 0) cost = mana.applyCostModifiers(cost, [mana.commanderTax(casts)]);
  }
  // CR 601.2f: cost increases and reductions from continuous effects (an effect runtime computes them).
  const spellTypes = typesOf(data, face).types;
  const spellColours = characteristics(data, w.card, face).colours;
  const mods = (g.mods?.costs ?? []).filter((m) => modsApply(m, seat, spellTypes, w.card.id, spellColours));
  if (mods.length > 0)
    cost = mana.applyCostModifiers(
      cost,
      mods.map((m) => ({ kind: m.kind, mana: m.mana, source: m.source })),
    );
  // CR 702.8a: cast as though it had flash.
  const flash = (g.mods?.flash ?? []).some((m) => modsApply(m, seat, spellTypes, undefined, spellColours));
  // CR 702.96b: an overloaded spell has no targets.
  const raw = ability && alt?.kind !== "overload" ? (ability.modes ? [] : ability.targets) : [];
  const specs = laterTargetsOut(expandSpecs(raw, seat, g, kicked), data, face, "spell");
  return { data, face, from, speed: flash ? "instant" : speed.speed, ability, specs, cost, alt };
}

/** Why an alternative cost's condition doesn't hold now (CR 118.9, 903.3d); "" when it does. */
function altConditionProblem(g: GameState, seat: number, alt: AltCost): string {
  const cond = alt.condition;
  if (!cond) return "";
  const mine = (g.table.players[seat]?.zones.battlefield ?? []).filter((card) => card.controller === seat);
  if (cond.kind === "commander")
    return mine.some((card) => card.commander !== null) ? "" : "You don't control a commander.";
  const has = mine.some((card) => {
    const data = cardData(g, card);
    return (
      !card.faceDown &&
      data !== null &&
      characteristics(data, card, info(g, card.id)?.face ?? 0).subtypes.includes(cond.subtype)
    );
  });
  return has ? "" : `You don't control ${/^[AEIOU]/.test(cond.subtype) ? "an" : "a"} ${cond.subtype}.`;
}

/** Cards in the seat's hand that can be exiled to pay the alternative cost (the spell itself excluded). */
function exileCandidates(g: GameState, seat: number, spell: number, alt: AltCost): number[] {
  const want = alt.exile;
  if (!want) return [];
  return (g.table.players[seat]?.zones.hand ?? [])
    .filter((card) => {
      if (card.id === spell) return false;
      if (want.colours === "") return true;
      const data = cardData(g, card);
      const colours = data ? characteristics(data, card, 0).colours : "";
      return [...want.colours].every((ch) => colours.includes(ch));
    })
    .map((card) => card.id);
}

/** The alternative cost an intent asks for: the first one the engine can pay (T-182b). */
function chosenAlternative(g: GameState, card: TableCard, face: number): AltCost | null {
  const data = cardData(g, card);
  return data ? (alternativeCosts(data, face)[0] ?? null) : null;
}

/**
 * Untapped creatures that can convoke (CR 702.51a) and artifacts that can improvise (702.126a), and the cards in
 * the graveyard delve can exile (702.66a), for a spell whose cost allows them. A permanent auto-pay can tap for
 * mana anyway isn't offered twice; summoning sickness doesn't stop convoke (it's not a {T} cost).
 */
function keywordHelpers(
  g: GameState,
  seat: number,
  cost: mana.Cost,
  sources: readonly mana.ManaSourceState[],
  only: readonly number[] | undefined,
): Partial<mana.PayOptions> {
  const pw = cost.payWith ?? [];
  if (pw.length === 0) return {};
  const forMana = new Set(sources.filter((s) => !s.tapped && !s.sick).map((s) => s.id));
  const mine = (g.table.players[seat]?.zones.battlefield ?? []).filter(
    (card) =>
      card.controller === seat &&
      !card.tapped &&
      !forMana.has(String(card.id)) &&
      (only === undefined || only.includes(card.id)),
  );
  const out: { convoke?: { id: string; colours: string }[]; improvise?: { id: string }[]; delve?: number } =
    {};
  if (pw.includes("convoke"))
    out.convoke = mine
      .filter((card) => isCreature(g, card))
      .map((card) => ({
        id: String(card.id),
        colours: card.faceDown
          ? ""
          : characteristics(cardData(g, card), card, info(g, card.id)?.face ?? 0).colours,
      }));
  if (pw.includes("improvise"))
    out.improvise = mine
      .filter((card) => {
        const data = cardData(g, card);
        return (
          !card.faceDown &&
          data !== null &&
          typesOf(data, info(g, card.id)?.face ?? 0).types.includes("Artifact")
        );
      })
      .map((card) => ({ id: String(card.id) }));
  if (pw.includes("delve")) out.delve = g.table.players[seat]?.zones.graveyard.length ?? 0;
  return out as Partial<mana.PayOptions>;
}

/**
 * Auto-pay that prefers lands and other non-creature sources (T-182b): when the best plan taps a mana creature
 * (Llanowar Elves) but the cost can be paid as well without tapping creatures, at no more life, damage or
 * sacrifices, that plan is taken. `payment.sources` still decides when the player names the sources.
 */
export function autoPayPreferLands(
  g: GameState,
  cost: mana.Cost,
  sources: readonly mana.ManaSourceState[],
  opts: mana.PayOptions,
): mana.PaymentResult {
  const full = mana.autoPay(cost, sources, opts);
  if (!full.ok) return full;
  const creatures = sources
    .filter((s) => {
      const w = locate(g.table, Number(s.id));
      return w !== null && isCreature(g, w.card);
    })
    .map((s) => s.id);
  const creatureTaps = (p: mana.PaymentPlan): number =>
    p.activations.filter((a) => creatures.includes(a.source)).length + p.convoked.length;
  if (creatureTaps(full.plan) === 0) return full;
  const lands = mana.autoPay(cost, sources, { ...opts, exclude: [...(opts.exclude ?? []), ...creatures] });
  if (!lands.ok) return full;
  const hurt = (p: mana.PaymentPlan): number => p.life + p.damage + 1000 * p.sacrificed.length;
  return creatureTaps(lands.plan) < creatureTaps(full.plan) && hurt(lands.plan) <= hurt(full.plan)
    ? lands
    : full;
}

function spellPurpose(plan: CastPlan, commander: boolean): mana.PaymentPurpose {
  const t = typesOf(plan.data, plan.face);
  return {
    kind: "spell",
    types: t.types,
    colours: plan.data.colors,
    legendary: t.supertypes.includes("Legendary"),
    commander,
  };
}

function checkModes(
  c: Ctx,
  plan: CastPlan,
  modes: readonly number[],
  seat: number,
  source: targeting.TargetSource,
): readonly number[] {
  const choice = plan.ability?.modes;
  if (!choice) {
    if (modes.length > 0) refuse("mode", "This spell isn't modal.", "700.2");
    return [];
  }
  const max = choice.conditionalMax ?? choice.max;
  const ok =
    modes.length >= choice.min &&
    modes.length <= max &&
    modes.every((m) => m >= 0 && m < choice.modes.length) &&
    (choice.repeatable || new Set(modes).size === modes.length);
  if (!ok)
    refuse(
      "mode",
      `Choose ${choice.min === max ? choice.min : `${choice.min} to ${max}`} mode(s).`,
      "700.2a",
    );
  const legal = targeting.legalModes(
    plan.ability as targeting.ParsedAbility,
    targetView(c.g),
    targetCtx(c.g, source),
  );
  if (!modes.every((m) => legal.includes(m)))
    rule(c, false, "mode", "A chosen mode has no legal targets.", "700.2a");
  void seat;
  return modes;
}

export function castSpell(c: Ctx, seat: number, intent: CastIntent): void {
  const t = requirePriority(c, seat);
  const w = seeCard(c, intent.card, seat);
  if (intent.from !== undefined && intent.from !== w.zone)
    refuse(
      "wrong-zone",
      `That card isn't in your ${intent.from === "command" ? "command zone" : "hand"}.`,
      "601.2a",
    );
  const face = intent.face ?? 0;
  const x = intent.x ?? 0;
  const kicked = intent.kicked ?? 0;
  // T-182b: an alternative cost the engine pays (CR 118.9, 601.2b); any other is paid by hand.
  const alt =
    w.zone === "exile" && airbendOwner(c.g, w.card.id) === seat
      ? AIRBEND_ALT
      : intent.alternativeCost && !intent.faceDown
        ? chosenAlternative(c.g, w.card, face)
        : null;
  const manualAlt = intent.alternativeCost === true && alt === null;
  const got = castable(c.g, w, seat, face, x, kicked, alt);
  if (typeof got === "string")
    refuse(w.zone === "hand" || w.zone === "command" ? "bad-intent" : "wrong-zone", got, "601.2");
  const plan = got;
  if (kicked > 0 && !costsOf(plan.data, face, 0).kicker)
    refuse("bad-intent", "This spell has no kicker.", "702.33");
  if (x > 0 && plan.cost.mana.x === 0) {
    if (alt) refuse("bad-intent", "X is 0 when you don't pay a cost with X in it.", "107.3b");
    refuse("bad-intent", "This spell has no X in its cost.", "107.3");
  }
  if ((intent.exile?.length ?? 0) > 0 && !alt?.exile)
    refuse("bad-intent", "This cast doesn't exile cards from your hand.", "601.2b");
  if ((intent.delve?.length ?? 0) > 0 && !(plan.cost.payWith ?? []).includes("delve"))
    refuse("bad-intent", "This spell has no delve.", "702.66a");
  if (intent.faceDown || manualAlt) {
    rule(
      c,
      false,
      "not-automated",
      "Face-down and alternative costs are paid by hand: ask for a manual action.",
      "118.9",
    );
  }
  // A condition overridden in assist mode (no commander for Fierce Guardianship): the cost is paid by hand, like an
  // alternative cost the engine can't pay, never skipped.
  let byHand = manualAlt;
  if (alt) {
    const why = altConditionProblem(c.g, seat, alt);
    if (why && rule(c, false, "cost", why, alt.condition?.kind === "commander" ? "903.3d" : "118.9"))
      byHand = true;
  }
  // CR 708.4: a face-down spell is a 2/2 creature spell with no name, text or cost: sorcery speed, no targets.
  const faceDown = intent.faceDown === true;
  if (faceDown && ((intent.modes?.length ?? 0) > 0 || Object.keys(intent.targets ?? {}).length > 0))
    refuse("bad-intent", "A face-down spell has no modes or targets.", "708.4");
  if (alt?.kind === "overload" && Object.values(intent.targets ?? {}).some((l) => l.length > 0))
    refuse("target", "An overloaded spell has no targets.", "702.96b");
  const timing = turn.canCastNow(t, pid(seat), { speed: faceDown ? "sorcery" : plan.speed });
  const lateTiming = rule(
    c,
    timing.ok,
    "timing",
    timing.ok ? "" : timing.reason,
    timing.ok ? undefined : timing.rule,
  );
  const source = sourceFor(c.g, { controller: seat, card: w.card.id, kind: "spell", face });
  const modes = faceDown ? [] : checkModes(c, plan, intent.modes ?? [], seat, source);
  const specs = faceDown
    ? []
    : plan.ability?.modes
      ? laterTargetsOut(
          expandSpecs(targeting.targetsForModes(plan.ability, modes), seat, c.g, kicked),
          plan.data,
          face,
          "spell",
        )
      : plan.specs;
  const chosen: TargetChoices = alt?.kind === "overload" ? {} : (intent.targets ?? {});
  const unparsed = !faceDown && alt?.kind !== "overload" && (plan.ability?.unparsed.length ?? 0) > 0;
  if (!unparsed) {
    const problem = checkTargets(c.g, specs, chosen, source, { x, kicked });
    if (problem) rule(c, false, "target", problem.message, problem.cr);
  } else {
    for (const list of Object.values(chosen))
      for (const ch of list) if ("card" in ch) seeCard(c, ch.card, seat);
  }
  // CR 601.2b, 601.2h: cards exiled from the hand to pay the alternative cost (Force of Will's blue card).
  let exiled: number[] = [];
  let exileProblem = "";
  if (alt?.exile) {
    const picks = intent.exile ?? [];
    for (const id of picks) seeCard(c, id, seat);
    const can = exileCandidates(c.g, seat, w.card.id, alt);
    if (
      picks.length === alt.exile.count &&
      new Set(picks).size === picks.length &&
      picks.every((id) => can.includes(id))
    )
      exiled = [...picks];
    else exileProblem = `Choose ${alt.exile.what} to exile (${alt.exile.count}).`;
  }
  // CR 702.66a: graveyard cards named for delve each pay {1} of the generic mana.
  let cost = plan.cost;
  const delvePicks = intent.delve ?? null;
  if (delvePicks && delvePicks.length > 0) {
    const yard = c.g.table.players[seat]?.zones.graveyard ?? [];
    for (const id of delvePicks) seeCard(c, id, seat);
    if (
      new Set(delvePicks).size !== delvePicks.length ||
      !delvePicks.every((id) => yard.some((y) => y.id === id))
    )
      refuse("cost", "Delve exiles different cards from your graveyard.", "702.66a");
    if (delvePicks.length > mana.resolveX(cost).generic)
      refuse("cost", "Delve pays only generic mana: too many cards.", "702.66a");
    cost = mana.applyCostModifiers(cost, [
      { kind: "reduce", mana: `{${delvePicks.length}}`, source: "Delve" },
    ]);
  }
  const commander = plan.from === "command";
  const sources = restrictSources(c, manaSources(c.g, seat), intent.payment?.sources, seat);
  const opts = payOptions(c.g, seat, {
    purpose: spellPurpose(plan, commander),
    handSize: Math.max(
      0,
      (c.g.table.players[seat]?.zones.hand.length ?? 1) - (plan.from === "hand" ? 1 : 0) - exiled.length,
    ),
    ...keywordHelpers(c.g, seat, cost, sources, intent.payment?.sources),
    ...(delvePicks ? { delve: 0 } : {}),
  });
  const pay = cost.unpayable ? null : autoPayPreferLands(c.g, cost, sources, opts);
  const payOk = pay?.ok === true && exileProblem === "";
  const reason = cost.unpayable
    ? "This spell has no mana cost and can't be cast normally."
    : exileProblem
      ? exileProblem
      : pay && !pay.ok
        ? pay.reasons.map((r) => r.message).join(" ")
        : "";
  // An alternative cost the engine can't pay, or a face-down cast, is paid by hand: never silently skipped.
  const manualCost =
    rule(c, payOk || byHand || faceDown, "cost", reason, "601.2h") || !payOk || byHand || faceDown;
  // CR 601.2g-h: costs are paid (here before the card moves, which changes nothing the payment reads);
  // CR 601.2a: the card moves to the stack (the table counts a commander cast, CR 903.8).
  let payment: PaymentRecord | undefined;
  const waiting = turnState(c).pendingTriggers.length;
  if (pay?.ok && payOk && !byHand && !intent.faceDown) {
    payment = carryOut(c, seat, pay.plan, sources, costText(cost));
    // CR 702.66a: the cards delve exiled (named, or the oldest in the graveyard).
    const yard = c.g.table.players[seat]?.zones.graveyard ?? [];
    const delved = delvePicks ?? yard.slice(0, pay.plan.delved).map((card) => card.id);
    if (delved.length > 0) {
      tbl(c, { type: "move", cards: delved, to: { zone: "exile" } }, seat);
      emit(
        c,
        "delve",
        `${seatName(c.g, seat)} exiles ${delved.length} card(s) from their graveyard (delve).`,
        {
          seat,
          cr: "702.66a",
        },
      );
    }
    if (exiled.length > 0) {
      const names = exiled.map((id) => locate(c.g.table, id)?.card.face.name ?? "a card");
      tbl(c, { type: "move", cards: exiled, to: { zone: "exile" } }, seat);
      emit(c, "exile", `${seatName(c.g, seat)} exiles ${names.join(", ")} from their hand to pay for it.`, {
        seat,
        cr: "118.9",
      });
    }
  }
  // Triggers the payment set off (a land tapped for mana, life paid) wait until the spell is cast (CR 601.2i),
  // then go on the stack above it; the turn module refuses a cast while triggers wait (T-182a).
  const held = holdTriggers(c, waiting);
  const newId = c.g.table.nextId;
  tbl(
    c,
    {
      type: "move",
      cards: [w.card.id],
      to: { zone: "stack", player: seat },
      ...(intent.faceDown ? { faceDown: true } : {}),
    },
    seat,
  );
  const refs = Object.values(chosen).flat().map(toTurnRef);
  const before = turnState(c);
  const name = faceDown ? "Face-down spell" : (plan.data.name.split(" // ")[face] ?? plan.data.name);
  if (faceDown && !lateTiming) {
    runTurn(c, (s) =>
      turn.castSpell(
        s,
        pid(seat),
        { source: String(newId), targets: [] },
        { speed: "sorcery", name, owner: pid(w.card.owner) },
      ),
    );
  } else if (!lateTiming) {
    runTurn(c, (s) =>
      turn.castCard(
        s,
        pid(seat),
        { source: String(newId), face, targets: refs },
        { card: plan.data, owner: pid(w.card.owner) },
      ),
    );
  } else {
    runTurn(c, (s) =>
      turn.pushToStack(s, {
        kind: "spell",
        controller: pid(seat),
        owner: pid(w.card.owner),
        source: String(newId),
        name,
        targets: refs,
      }),
    );
  }
  releaseTriggers(c, held);
  const sid = stackIdAfter(before, turnState(c));
  const card = locate(c.g.table, newId)?.card as TableCard;
  const text = plan.data.text.split("\n//\n")[face] ?? plan.data.text;
  const detail: StackDetail = {
    id: sid,
    kind: "spell",
    card: newId,
    oracleId: plan.data.oid,
    controller: seat,
    name: intent.faceDown ? "Face-down spell" : name,
    text: alt?.kind === "overload" ? overloadText(text) : text,
    face,
    targets: chosen,
    modes,
    x,
    kicked,
    from: plan.from,
    commander: commander || card.commander !== null,
    effect: intent.faceDown ? "permanent" : spellEffect(c.g, card, face),
    ...(payment ? { payment } : {}),
    ...(lateTiming || c.overrides > 0 ? { override: true } : {}),
    ...(alt ? { alternative: alt.kind } : {}),
  };
  set(c, { stack: { ...c.g.stack, [sid]: detail } });
  reconcile(c);
  const tax = commander ? (c.g.table.players[seat]?.commanderCasts[card.commander ?? 0] ?? 1) - 1 : 0;
  const how = !alt
    ? ""
    : alt.kind === "evoke"
      ? " for its evoke cost"
      : alt.kind === "overload"
        ? " with overload"
        : alt.kind === "free"
          ? " without paying its mana cost"
          : " for its alternative cost";
  emit(
    c,
    "cast",
    `${seatName(c.g, seat)} casts ${detail.name}${commander ? ` from the command zone${tax > 0 ? ` (tax {${2 * tax}})` : ""}` : ""}${how}${targetsText(c.g, chosen)}.`,
    {
      seat,
      cr: !alt
        ? commander
          ? "903.8"
          : "601.2"
        : alt.kind === "evoke"
          ? "702.74a"
          : alt.kind === "overload"
            ? "702.96a"
            : "118.9",
    },
  );
  const extra = pay?.ok && payOk ? pay.plan.choices : [];
  if (manualCost || extra.length > 0) {
    addDecision(c, {
      kind: "manual",
      seat,
      reason: "cost",
      cr: "601.2h",
      title: `Pay for ${detail.name}`,
      // Face down, the cost would tell the table what the card is (CR 708.5): the text stays generic.
      text: faceDown
        ? "Pay the cost of casting it face down by hand."
        : manualCost
          ? alt
            ? `Pay "${alt.text}" by hand.`
            : `Pay ${costText(plan.cost)}${intent.alternativeCost ? " or the alternative cost" : ""} by hand.`
          : extra.map(describeCost).join("; "),
      card: { id: newId, name: detail.name },
    });
  }
  wardCheck(c, detail, specs);
  fireTriggers(c, { kind: "cast", stack: sid, card: newId, controller: seat });
  if (!faceDown) stormTrigger(c, detail, plan.data, !lateTiming);
}

/**
 * CR 702.40a: storm, "When you cast this spell, copy it for each other spell that was cast before it this turn."
 * The engine's own trigger (T-182b): it carries the spell as it was cast, so the copies are made even if the
 * spell has left the stack by then.
 */
function stormTrigger(c: Ctx, d: StackDetail, data: CompactCard, counted: boolean): void {
  if (!data.kw.some((k) => k.toLowerCase() === "storm")) return;
  const t = turnState(c);
  // Spells cast this turn by every player (copies aren't cast, CR 707.10); this one too, unless it was put on
  // the stack by an assist override.
  const cast = Object.values(t.turn.spellsCast).reduce((a, b) => a + b, 0);
  const before = Math.max(0, cast - (counted ? 1 : 0));
  if (before === 0) return;
  const { payment: _p, override: _o, ...of } = d;
  const triggers = [
    {
      controller: pid(d.controller),
      source: String(d.card),
      name: `Storm (${d.name})`,
      payload: JSON.parse(
        JSON.stringify({
          text: `Storm: copy ${d.name} for each other spell cast before it this turn (${before}).`,
          specs: [],
          data: { engine: "storm", copies: Math.min(before, MAX_COPIES), wanted: before, of },
        }),
      ),
    },
  ];
  runTurn(c, (s) => turn.queueTriggers(s, triggers));
}

/** Copies one effect makes at most (storm counts grow without bound; the stack needs a limit). */
export const MAX_COPIES = 60;

function describeCost(a: mana.AdditionalCost): string {
  switch (a.kind) {
    case "sacrifice":
      return `Sacrifice ${a.what}`;
    case "discard":
      return a.what === "hand" ? "Discard your hand" : `Discard ${a.what === "card" ? "a card" : a.what}`;
    case "exile":
      return `Exile ${a.what}`;
    case "payLife":
      return `Pay ${a.amount} life`;
    case "removeCounters":
      return `Remove ${a.count} ${a.counter} counter(s)`;
    case "manual":
      return a.text;
    default:
      return a.kind;
  }
}

export function targetsText(g: GameState, chosen: TargetChoices): string {
  const names: string[] = [];
  for (const list of Object.values(chosen)) {
    for (const ch of list) {
      if ("player" in ch) names.push(seatName(g, ch.player));
      else if ("card" in ch) {
        const w = locate(g.table, ch.card);
        names.push(
          w && (w.zone === "hand" || w.zone === "library" || w.card.faceDown)
            ? "a card"
            : (w?.card.face.name ?? "a card"),
        );
      } else names.push(g.stack[ch.stack]?.name ?? "a spell");
    }
  }
  return names.length > 0 ? ` targeting ${names.join(", ")}` : "";
}

function restrictSources(
  c: Ctx,
  sources: mana.ManaSourceState[],
  only: readonly number[] | undefined,
  seat: number,
): mana.ManaSourceState[] {
  if (!only) return sources;
  for (const id of only) {
    const w = seeCard(c, id, seat);
    if (w.zone !== "battlefield" || w.card.controller !== seat)
      refuse("cost", "You can only pay with permanents you control.", "601.2h");
  }
  return sources.filter((s) => only.includes(Number(s.id)));
}

/** CR 702.21a: targeting a permanent with ward an opponent controls triggers its ward ability. */
export function wardCheck(c: Ctx, d: StackDetail, specs: readonly TargetSpec[]): void {
  const refs: Record<string, targeting.TargetRef[]> = {};
  for (const [k, list] of Object.entries(d.targets)) refs[k] = list.map(toRef);
  if (Object.keys(refs).length === 0) return;
  const source = sourceFor(c.g, {
    controller: d.controller,
    card: d.card,
    kind: d.kind,
    face: d.face,
    stackId: d.id,
    ...(d.abilityKind ? { abilityKind: d.abilityKind } : {}),
  });
  let wards: readonly targeting.WardTrigger[] = [];
  try {
    wards = targeting.wardTriggers(refs, targetView(c.g), targetCtx(c.g, source));
  } catch {
    wards = [];
  }
  void specs;
  if (wards.length === 0) return;
  runTurn(c, (t) =>
    turn.queueTriggers(
      t,
      wards.map((wd) => {
        const cost =
          wd.cost.kind === "mana"
            ? wd.cost.mana
            : wd.cost.kind === "life"
              ? `pay ${wd.cost.amount} life`
              : "the ward cost";
        return {
          controller: wd.controller,
          source: wd.permanent,
          name: `Ward (${locate(c.g.table, Number(wd.permanent))?.card.face.name ?? "permanent"})`,
          payload: { text: `Counter ${d.name} unless its controller pays ${cost}.`, specs: [] },
        };
      }),
    ),
  );
}

// ------------------------------------------------------------------------------------------- abilities

export function abilitiesOf(g: GameState, card: TableCard, runtime: AbilityRuntime): readonly Ability[] {
  if (card.faceDown) return [];
  const data = cardData(g, card);
  if (!data) {
    const profile = profileOf(g, card);
    return (profile?.abilities ?? []).map((m, index) => ({
      index,
      kind: "mana",
      text: m.text,
      cost: "",
      speed: "instant",
      mana: m,
      targets: [],
      effect: "mana",
    }));
  }
  const list = runtime.abilitiesOf(data, info(g, card.id)?.face ?? 0);
  return list === "manual" ? [] : list;
}

interface AbilityCost {
  readonly mana: mana.Cost;
  /**
   * T-193: the generic mana of a "Waterbend {N}" cost (CR 701.67a): for each, an untapped artifact or creature
   * may be tapped instead. 0: none (or a waterbend the engine leaves to the players, CR 701.67b).
   */
  readonly waterbend: number;
  readonly tap: boolean;
  readonly untap: boolean;
  readonly life: number;
  readonly sacrificeSelf: boolean;
  readonly removeCounters: { counter: string; count: number } | null;
  readonly other: mana.AdditionalCost[];
}

function abilityCost(a: Ability, x: number): AbilityCost {
  let req = mana.EMPTY_REQUIREMENT;
  let tap = false;
  let untap = false;
  let life = 0;
  let sacrificeSelf = false;
  let removeCounters: AbilityCost["removeCounters"] = null;
  const other: mana.AdditionalCost[] = [];
  let waterbend = 0;
  let otherMana = false;
  if (a.kind !== "loyalty") {
    for (const part of a.cost
      .split(/,\s*/)
      .map((p) => p.trim())
      .filter(Boolean)) {
      if (/^(?:\{[^}]+\})+$/.test(part) && !/^\{[TQ]\}$/i.test(part)) {
        req = mana.addRequirements(req, mana.parseManaRequirement(part));
        otherMana = true;
        continue;
      }
      // CR 701.67a: "Waterbend {N}" is a mana cost whose generic mana artifacts and creatures may pay (T-193).
      const wb = /^waterbend ((?:\{(?:\d+|X)\})+)$/i.exec(part);
      if (wb) {
        const r = mana.parseManaRequirement(wb[1] ?? "");
        req = mana.addRequirements(req, r);
        waterbend += /\{X\}/i.test(wb[1] ?? "") ? x : mana.requirementSize(r);
        continue;
      }
      const clause = mana.parseCostClause(part);
      if (clause.kind === "tap") tap = true;
      else if (clause.kind === "untap") untap = true;
      else if (clause.kind === "payLife") life += clause.amount;
      else if (clause.kind === "sacrifice" && clause.what === "self") sacrificeSelf = true;
      else if (clause.kind === "removeCounters")
        removeCounters = { counter: clause.counter, count: clause.count };
      else other.push(clause);
    }
  }
  return {
    mana: mana.manaCost(mana.formatRequirement(req) === "" ? "" : mana.formatRequirement(req), { x }),
    // CR 701.67b: with other mana in the cost, which generic mana the taps may pay is the players' call.
    waterbend: otherMana ? 0 : waterbend,
    tap,
    untap,
    life,
    sacrificeSelf,
    removeCounters,
    other,
  };
}

interface AbilityCheck {
  readonly ok: boolean;
  readonly reasons: string[];
  readonly cr: string;
  readonly cost: AbilityCost;
  readonly pay: mana.PaymentResult | null;
  readonly sources: mana.ManaSourceState[];
}

function checkAbility(
  g: GameState,
  seat: number,
  card: TableCard,
  a: Ability,
  x: number,
  only?: readonly number[],
  runtime?: AbilityRuntime,
): AbilityCheck {
  const t = g.turn as turn.TurnState;
  const reasons: string[] = [];
  let cr = "602.2";
  const facts: turn.EngineAbilityFacts =
    a.kind === "mana"
      ? { kind: "mana" }
      : a.kind === "loyalty"
        ? { kind: "loyalty", name: card.face.name }
        : {
            kind: "activated",
            speed: a.speed,
            name: card.face.name,
            key: `a${a.index}`,
            ...(a.maxPerTurn ? { maxPerTurn: a.maxPerTurn } : {}),
          };
  const v = turn.canActivate(t, pid(seat), String(card.id), facts);
  if (!v.ok) {
    reasons.push(v.reason);
    cr = v.rule;
  }
  // T-182a: a restriction only the runtime knows (a Class's "Level N" needs level N-1, CR 717.2a).
  let problem: { readonly reason: string; readonly cr: string } | null = null;
  try {
    problem = runtime?.activationProblem?.(g, card, a) ?? null;
  } catch {
    problem = null;
  }
  if (problem) {
    reasons.push(problem.reason);
    cr = problem.cr;
  }
  const m = a.kind === "mana" ? a.mana : undefined;
  const parsed = abilityCost(a, x);
  const cost: AbilityCost = m
    ? {
        ...parsed,
        mana: { mana: m.manaCost ?? mana.EMPTY_REQUIREMENT, xValue: 0, additional: [] },
        tap: m.tap,
        untap: m.untap === true,
        life: m.life ?? 0,
        sacrificeSelf: m.sacrificeSelf === true,
        removeCounters: m.removeCounters ?? null,
      }
    : parsed;
  if (cost.tap && card.tapped) {
    reasons.push("It's tapped.");
    cr = "107.5";
  }
  if (cost.untap && !card.tapped) {
    reasons.push("It's untapped.");
    cr = "107.6";
  }
  if ((cost.tap || cost.untap) && isCreature(g, card) && summoningSick(g, card) && !hasHaste(g, card)) {
    reasons.push("It has summoning sickness.");
    cr = "602.5a";
  }
  const life = g.table.players[seat]?.life ?? 0;
  if (cost.life > 0 && life < cost.life) {
    reasons.push(`You need ${cost.life} life.`);
    cr = "119.4";
  }
  if (cost.removeCounters && (card.counters[cost.removeCounters.counter] ?? 0) < cost.removeCounters.count) {
    reasons.push(`It needs ${cost.removeCounters.count} ${cost.removeCounters.counter} counter(s).`);
    cr = "601.2h";
  }
  if (a.kind === "loyalty") {
    const delta = a.loyalty === "X" ? -x : (a.loyalty ?? 0);
    if (delta < 0 && (card.counters.loyalty ?? 0) < -delta) {
      reasons.push("Not enough loyalty.");
      cr = "606.6";
    }
  }
  let sources = manaSources(g, seat);
  if (only) sources = sources.filter((s) => only.includes(Number(s.id)));
  if (cost.tap || cost.sacrificeSelf) sources = sources.filter((s) => s.id !== String(card.id));
  const needsMana = mana.requirementSize(mana.resolveX(cost.mana)) > 0;
  const helpers = cost.waterbend > 0 ? waterbendHelpers(g, seat, card, cost, sources, only) : {};
  const pay = needsMana
    ? autoPayPreferLands(
        g,
        cost.mana,
        sources,
        payOptions(g, seat, { purpose: { kind: "ability" }, exclude: [String(card.id)], ...helpers }),
      )
    : null;
  if (pay && !pay.ok) {
    reasons.push(...pay.reasons.map((r) => r.message));
    cr = "601.2h";
  }
  return { ok: reasons.length === 0, reasons, cr, cost, pay, sources };
}

/**
 * CR 701.67a (T-193): for each generic mana of a waterbend cost, an untapped artifact or creature you control may
 * be tapped instead (summoning sickness doesn't matter: it isn't a {T} cost). Generic mana only, like improvise;
 * permanents auto-pay can tap for mana anyway aren't offered twice, nor the source when {T} is in the cost.
 */
function waterbendHelpers(
  g: GameState,
  seat: number,
  card: TableCard,
  cost: AbilityCost,
  sources: readonly mana.ManaSourceState[],
  only: readonly number[] | undefined,
): Partial<mana.PayOptions> {
  const forMana = new Set(sources.filter((s) => !s.tapped && !s.sick).map((s) => s.id));
  const improvise = (g.table.players[seat]?.zones.battlefield ?? [])
    .filter(
      (p) =>
        p.controller === seat &&
        !p.tapped &&
        !forMana.has(String(p.id)) &&
        !(cost.tap && p.id === card.id) &&
        (only === undefined || only.includes(p.id)) &&
        (isCreature(g, p) ||
          (!p.faceDown && liveCharacteristics(g, p, info(g, p.id)?.face ?? 0).types.includes("Artifact"))),
    )
    .map((p) => ({ id: String(p.id) }));
  return improvise.length > 0 ? { improvise } : {};
}

export function activateAbility(c: Ctx, seat: number, intent: ActivateIntent): void {
  requirePriority(c, seat);
  const w = seeCard(c, intent.card, seat);
  if (w.zone !== "battlefield")
    refuse(
      "wrong-zone",
      "Only abilities of permanents on the battlefield are automated; ask for a manual action.",
      "602.2",
    );
  if (w.card.controller !== seat) refuse("not-yours", "You don't control that permanent.", "602.2");
  const list = abilitiesOf(c.g, w.card, c.runtime);
  const a = list[intent.ability];
  if (!a) refuse("bad-intent", "That permanent has no such ability.", "602.1");
  const x = intent.x ?? 0;
  if (a.kind === "mana") {
    activateMana(c, seat, w.card, a, intent);
    return;
  }
  if (a.kind === "manual") {
    addDecision(c, {
      kind: "manual",
      seat,
      reason: "request",
      cr: "605",
      title: `Use ${w.card.face.name}`,
      text: a.text,
      card: { id: w.card.id, name: w.card.face.name },
    });
    emit(c, "manual", `${seatName(c.g, seat)} uses ${w.card.face.name} by hand: ${a.text}`, { seat });
    return;
  }
  const check = checkAbility(c.g, seat, w.card, a, x, intent.payment?.sources, c.runtime);
  const overridden = rule(
    c,
    check.ok,
    check.reasons.some((r) => /priority|turn|phase|stack|sorcery|once|loyalty ability/i.test(r))
      ? "timing"
      : "cost",
    check.reasons.join(" "),
    check.cr,
  );
  const source = sourceFor(c.g, {
    controller: seat,
    card: w.card.id,
    kind: "ability",
    abilityKind: "activated",
    face: info(c.g, w.card.id)?.face ?? 0,
  });
  const specs = abilitySpecs(c.g, w.card, a, seat);
  const chosen = intent.targets ?? {};
  if (!a.targetsUnparsed) {
    const problem = checkTargets(c.g, specs, chosen, source, { x, kicked: 0 });
    if (problem) rule(c, false, "target", problem.message, problem.cr);
  }
  // CR 602.2: on the stack first, then the costs are paid.
  const facts: turn.EngineAbilityFacts =
    a.kind === "loyalty"
      ? { kind: "loyalty", name: w.card.face.name }
      : {
          kind: "activated",
          speed: a.speed,
          name: w.card.face.name,
          key: `a${a.index}`,
          ...(a.maxPerTurn ? { maxPerTurn: a.maxPerTurn } : {}),
        };
  const refs = Object.values(chosen).flat().map(toTurnRef);
  const before = turnState(c);
  if (!overridden || turn.canActivate(before, pid(seat), String(w.card.id), facts).ok) {
    runTurn(c, (s) =>
      turn.activateAbility(s, pid(seat), { source: String(w.card.id), targets: refs }, facts),
    );
  } else {
    runTurn(c, (s) =>
      turn.pushToStack(s, {
        kind: "ability",
        abilityKind: "activated",
        controller: pid(seat),
        source: String(w.card.id),
        name: w.card.face.name,
        targets: refs,
      }),
    );
  }
  const sid = stackIdAfter(before, turnState(c));
  const cost = check.cost;
  const id = w.card.id;
  if (a.kind === "loyalty") {
    const delta = a.loyalty === "X" ? -x : (a.loyalty ?? 0);
    if (delta !== 0) tbl(c, { type: "counter", target: { card: id }, kind: "loyalty", delta }, seat);
  }
  if (cost.tap) tbl(c, { type: "tap", cards: [id], tapped: true }, seat);
  if (cost.untap) tbl(c, { type: "tap", cards: [id], tapped: false }, seat);
  if (cost.removeCounters)
    tbl(
      c,
      {
        type: "counter",
        target: { card: id },
        kind: cost.removeCounters.counter,
        delta: -cost.removeCounters.count,
      },
      seat,
    );
  if (cost.life > 0) {
    tbl(c, { type: "life", player: seat, delta: -cost.life }, seat);
    fireTriggers(c, { kind: "life", player: seat, delta: -cost.life });
  }
  let payment: PaymentRecord | undefined;
  if (check.pay?.ok) payment = carryOut(c, seat, check.pay.plan, check.sources, a.cost);
  // CR 701.67c: paying a waterbend cost is waterbending, however it was paid (T-193).
  if (/(?:^|,\s*)waterbend \{/i.test(a.cost))
    fireTriggers(c, { kind: "bend", player: seat, bend: "waterbend" });
  if (cost.sacrificeSelf && locate(c.g.table, id)?.zone === "battlefield")
    tbl(c, { type: "move", cards: [id], to: { zone: "graveyard" } }, seat, { sacrifice: true });
  const detail: StackDetail = {
    id: sid,
    kind: "ability",
    abilityKind: a.kind === "loyalty" ? "loyalty" : "activated",
    card: id,
    oracleId: w.card.face.oracleId,
    controller: seat,
    name: `${w.card.face.name} ability`,
    text: a.text,
    face: info(c.g, id)?.face ?? 0,
    ability: a.index,
    targets: chosen,
    modes: [],
    x,
    kicked: 0,
    from: "battlefield",
    commander: false,
    effect: a.effect === "equip" ? "equip" : "manual",
    specs,
    ...(payment ? { payment } : {}),
    ...(overridden ? { override: true } : {}),
  };
  set(c, { stack: { ...c.g.stack, [sid]: detail } });
  reconcile(c);
  emit(c, "activate", `${seatName(c.g, seat)} activates ${w.card.face.name}${targetsText(c.g, chosen)}.`, {
    seat,
    cr: a.kind === "loyalty" ? "606.3" : "602.2",
  });
  if (
    cost.other.length > 0 ||
    (!check.ok && !check.pay?.ok && mana.requirementSize(mana.resolveX(cost.mana)) > 0)
  ) {
    addDecision(c, {
      kind: "manual",
      seat,
      reason: "cost",
      cr: "602.2b",
      title: `Pay for ${w.card.face.name}`,
      text: cost.other.map(describeCost).join("; ") || `Pay ${a.cost} by hand.`,
      card: { id, name: w.card.face.name },
    });
  }
  wardCheck(c, detail, specs);
}

/** The mana a mana ability makes, with the player's colour choices (CR 106.1, 605.3b). */
function produce(
  g: GameState,
  seat: number,
  m: mana.ManaAbility,
  choice: readonly ManaLetter[],
): mana.ManaType[] | null {
  const pick = (mask: number, i: number): mana.ManaType | null => {
    const want = choice[i];
    if (want && (mana.typeMask(want) & mask) !== 0) return want;
    return mana.maskTypes(mask)[0] ?? null;
  };
  const p = m.produces;
  switch (p.kind) {
    case "fixed":
      return p.units.map((u, i) => pick(u, i)).filter((u): u is mana.ManaType => u !== null);
    case "options": {
      const opt =
        p.options.find((o) =>
          o.every((u, i) => choice[i] !== undefined && (mana.typeMask(choice[i] as ManaLetter) & u) !== 0),
        ) ??
        p.options[0] ??
        [];
      return opt.map((u, i) => pick(u, i)).filter((u): u is mana.ManaType => u !== null);
    }
    case "oneType": {
      const t = pick(p.mask, 0);
      return t ? Array.from({ length: p.amount }, () => t) : [];
    }
    case "identity": {
      const id = identityOf(g.table, seat);
      if (!id) return [];
      const t = pick(mana.coloursMask(id), 0);
      return t ? Array.from({ length: p.amount }, () => t) : [];
    }
    case "landTypes": {
      let mask = landMask(g, seat, p.whose);
      if (p.coloursOnly) mask &= mana.COLOURS_MASK;
      const t = pick(mask, 0);
      return t ? [t] : [];
    }
    default:
      return null;
  }
}

function activateMana(c: Ctx, seat: number, card: TableCard, a: Ability, intent: ActivateIntent): void {
  const m = a.mana as mana.ManaAbility;
  const t = turnState(c);
  const v = turn.canActivate(t, pid(seat), String(card.id), { kind: "mana" });
  if (!v.ok) refuse("timing", v.reason, v.rule);
  if (m.otherCosts && m.otherCosts.length > 0)
    refuse("not-automated", "This mana ability has a cost paid by hand: ask for a manual action.", "605.3");
  if (m.condition) refuse("not-automated", `${m.condition}: check it and use a manual action.`, "605.3");
  if (m.tap && card.tapped) refuse("cost", "It's tapped.", "107.5");
  if (m.untap && !card.tapped) refuse("cost", "It's untapped.", "107.6");
  if ((m.tap || m.untap) && isCreature(c.g, card) && summoningSick(c.g, card) && !hasHaste(c.g, card))
    refuse("cost", "It has summoning sickness.", "602.5a");
  if (m.life && (c.g.table.players[seat]?.life ?? 0) < m.life)
    refuse("cost", `You need ${m.life} life.`, "119.4");
  if (m.removeCounters && (card.counters[m.removeCounters.counter] ?? 0) < m.removeCounters.count)
    refuse("cost", "Not enough counters.", "601.2h");
  const units = produce(c.g, seat, m, intent.mana ?? []);
  if (units === null)
    refuse(
      "not-automated",
      "The engine doesn't know which mana this makes: ask for a manual action.",
      "106.1",
    );
  let pool = c.g.pools[seat] ?? mana.EMPTY_MANA_POOL;
  if (m.manaCost && mana.requirementSize(m.manaCost) > 0) {
    const pay = autoPayPreferLands(
      c.g,
      { mana: m.manaCost, xValue: 0, additional: [] },
      manaSources(c.g, seat).filter((s) => s.id !== String(card.id)),
      payOptions(c.g, seat, { purpose: { kind: "ability" }, exclude: [String(card.id)] }),
    );
    if (!pay.ok) refuse("cost", pay.reasons.map((r) => r.message).join(" "), "601.2h");
    carryOut(c, seat, pay.plan, manaSources(c.g, seat), mana.formatRequirement(m.manaCost));
    pool = c.g.pools[seat] ?? mana.EMPTY_MANA_POOL;
  }
  runTurn(c, (s) => turn.activateAbility(s, pid(seat), { source: String(card.id) }, { kind: "mana" }));
  if (m.tap) tbl(c, { type: "tap", cards: [card.id], tapped: true }, seat);
  if (m.untap) tbl(c, { type: "tap", cards: [card.id], tapped: false }, seat);
  if (m.removeCounters)
    tbl(
      c,
      {
        type: "counter",
        target: { card: card.id },
        kind: m.removeCounters.counter,
        delta: -m.removeCounters.count,
      },
      seat,
    );
  const lose = (m.life ?? 0) + (m.damage ?? 0);
  if (lose > 0) {
    tbl(c, { type: "life", player: seat, delta: -lose }, seat);
    fireTriggers(c, { kind: "life", player: seat, delta: -lose });
  }
  const snow = profileOf(c.g, card)?.snow === true;
  const added = mana.addMana(
    pool,
    units.map((type) => ({
      type,
      source: String(card.id),
      ...(snow ? { snow: true } : {}),
      ...(m.restriction ? { restriction: m.restriction } : {}),
    })),
  );
  set(c, { pools: c.g.pools.map((p, i) => (i === seat ? added : p)) });
  const asTapped = locate(c.g.table, card.id)?.card;
  if (m.sacrificeSelf && locate(c.g.table, card.id)?.zone === "battlefield")
    tbl(c, { type: "move", cards: [card.id], to: { zone: "graveyard" } }, seat, { sacrifice: true });
  reconcile(c);
  emit(
    c,
    "mana",
    `${seatName(c.g, seat)} adds ${units.length > 0 ? units.map((u) => `{${u}}`).join("") : "no mana"} with ${card.face.name}.`,
    { seat, cr: "605.3b" },
  );
  // CR 605.1b, 605.4a: "whenever … is tapped for mana" triggers resolve right after this one (T-182a).
  if (m.tap) {
    const gone = locate(c.g.table, card.id)?.zone !== "battlefield";
    fireTriggers(c, {
      kind: "tappedForMana",
      card: card.id,
      controller: seat,
      ...(gone && asTapped ? { lki: asTapped } : {}),
    });
  }
  // T-198, CR 603.12: "{T}: Add {C}. When you do, mill two cards." The reflexive adds no mana, so it isn't a mana
  // ability (CR 605.1b): it waits for the next time a player would get priority and resolves by hand.
  const reflexive = /\bWhen you do, (.+)$/s.exec(a.text);
  if (reflexive)
    queueInstances(c, [
      {
        controller: seat,
        source: card.id,
        name: `${card.face.name} (when you do)`,
        text: `When you do, ${(reflexive[1] as string).trim()}`,
        oracleId: card.face.oracleId,
      },
    ]);
}

// ----------------------------------------------------------------------------------------------- hints

function hintCast(
  g: GameState,
  seat: number,
  card: TableCard,
  zone: "hand" | "command" | "exile",
  face: number,
  detail: boolean,
): CastHint | null {
  const w: Where = { card, zone, seat };
  const got = castable(g, w, seat, face, 0, 0);
  if (typeof got === "string") return null;
  const t = g.turn as turn.TurnState;
  const reasons: string[] = [];
  const timing = turn.canCastNow(t, pid(seat), { speed: got.speed });
  if (!timing.ok) reasons.push(timing.reason);
  const commander = zone === "command";
  const source = sourceFor(g, { controller: seat, card: card.id, kind: "spell", face });
  const ctx = targetCtx(g, source);
  let modes: CastHint["modes"];
  let targetReason: string | null = null;
  if (got.ability?.modes) {
    const legal = targeting.legalModes(got.ability, targetView(g), ctx);
    const mc = got.ability.modes;
    if (legal.length < mc.min) targetReason = "Not enough modes have legal targets.";
    modes = {
      min: mc.min,
      max: mc.conditionalMax ?? mc.max,
      texts: mc.modes.map((m) => m.text),
      targets: detail
        ? mc.modes.map((_, i) =>
            specHints(
              g,
              laterTargetsOut(
                expandSpecs(
                  targeting.targetsForModes(got.ability as targeting.ParsedAbility, [i]),
                  seat,
                  g,
                  0,
                ),
                got.data,
                face,
                "spell",
              ),
              ctx,
              seat,
            ),
          )
        : [],
      legal,
    };
  } else if (
    got.specs.length > 0 &&
    !(got.ability?.unparsed.length ?? 0) &&
    !targeting.canChooseTargets(got.specs, targetView(g), ctx)
  ) {
    targetReason = "There are no legal targets.";
  }
  if (targetReason) reasons.push(targetReason);
  if (got.cost.unpayable) reasons.push("It has no mana cost.");
  const sources = reasons.length === 0 || detail ? manaSources(g, seat) : [];
  // CR 601.2a: the spell has left the hand when its costs are paid (discard costs count the rest).
  const opts = payOptions(g, seat, {
    purpose: spellPurpose(got, commander),
    handSize: Math.max(0, (g.table.players[seat]?.zones.hand.length ?? 1) - (zone === "hand" ? 1 : 0)),
    ...keywordHelpers(g, seat, got.cost, sources, undefined),
  });
  if (
    reasons.length === 0 &&
    !got.cost.unpayable &&
    !mana.canPayCost(got.cost, opts.pool ?? mana.EMPTY_MANA_POOL, sources, opts)
  ) {
    reasons.push("You can't pay for it.");
  }
  let preview: number[] = [];
  if (detail && reasons.length === 0) {
    const plan = autoPayPreferLands(g, got.cost, sources, opts);
    if (plan.ok) preview = plan.plan.activations.map((a) => Number(a.source));
  }
  const alternatives = altHints(g, w, seat, face, commander, timing.ok ? [] : [timing.reason], targetReason);
  return {
    card: card.id,
    from: zone,
    face,
    name: got.data.name.split(" // ")[face] ?? got.data.name,
    cost: costText(got.cost),
    castable: reasons.length === 0,
    reasons,
    targets: detail ? specHints(g, got.specs, ctx, seat) : [],
    ...(modes ? { modes } : {}),
    hasX: got.cost.mana.x > 0,
    preview,
    ...(alternatives.length > 0 ? { alternatives } : {}),
  };
}

/** The alternative costs of a card in hand the engine can pay, with whether they can be paid now (T-182b). */
function altHints(
  g: GameState,
  w: Where,
  seat: number,
  face: number,
  commander: boolean,
  timingReasons: readonly string[],
  targetReason: string | null,
): AlternativeCostHint[] {
  const data = cardData(g, w.card);
  if (!data) return [];
  const out: AlternativeCostHint[] = [];
  for (const alt of alternativeCosts(data, face).slice(0, 1)) {
    const got = castable(g, w, seat, face, 0, 0, alt);
    if (typeof got === "string") continue;
    const reasons = [...timingReasons];
    if (targetReason && alt.kind !== "overload") reasons.push(targetReason);
    const why = altConditionProblem(g, seat, alt);
    if (why) reasons.push(why);
    const candidates = exileCandidates(g, seat, w.card.id, alt);
    if (alt.exile && candidates.length < alt.exile.count)
      reasons.push(`You need ${alt.exile.what} to exile.`);
    if (alt.life > 0 && (g.table.players[seat]?.life ?? 0) < alt.life)
      reasons.push(`You need ${alt.life} life.`);
    if (reasons.length === 0) {
      const sources = manaSources(g, seat);
      const opts = payOptions(g, seat, {
        purpose: spellPurpose(got, commander),
        handSize: Math.max(
          0,
          (g.table.players[seat]?.zones.hand.length ?? 1) -
            (w.zone === "hand" ? 1 : 0) -
            (alt.exile?.count ?? 0),
        ),
        ...keywordHelpers(g, seat, got.cost, sources, undefined),
      });
      if (!mana.canPayCost(got.cost, opts.pool ?? mana.EMPTY_MANA_POOL, sources, opts))
        reasons.push("You can't pay for it.");
    }
    out.push({
      kind: alt.kind,
      text: alt.text,
      cost: costText(got.cost),
      life: alt.life,
      ...(alt.exile ? { exile: { count: alt.exile.count, what: alt.exile.what, candidates } } : {}),
      castable: reasons.length === 0,
      reasons,
      ...(alt.kind === "overload" ? { untargeted: true } : {}),
    });
  }
  return out;
}

/** Every card the seat could try to cast, with whether it can and why not (CR 601.2, 903.8). */
export function castHints(g: GameState, seat: number, detail = true): CastHint[] {
  const p = g.table.players[seat];
  if (!p || !g.turn) return [];
  const out: CastHint[] = [];
  const consider = (card: TableCard, zone: "hand" | "command" | "exile") => {
    const data = cardData(g, card);
    if (!data) return;
    castSpeeds(data).forEach((s, face) => {
      if (s.speed === "land") return;
      const h = hintCast(g, seat, card, zone, face, detail);
      if (h) out.push(h);
    });
  };
  for (const card of p.zones.hand) consider(card, "hand");
  for (const card of p.zones.command) if (card.commander !== null) consider(card, "command");
  // T-193, CR 701.65a: airbended cards their owner may cast from exile for {2}.
  for (const pl of g.table.players)
    for (const card of pl.zones.exile) if (airbendOwner(g, card.id) === seat) consider(card, "exile");
  return out;
}

export function landHints(g: GameState, seat: number): { card: number; face: number; name: string }[] {
  const t = g.turn;
  if (!t || !turn.canPlayLand(t, pid(seat)).ok) return [];
  const out: { card: number; face: number; name: string }[] = [];
  for (const card of g.table.players[seat]?.zones.hand ?? []) {
    const data = cardData(g, card);
    if (!data) continue;
    castSpeeds(data).forEach((s, face) => {
      if (s.speed === "land") out.push({ card: card.id, face, name: s.face });
    });
  }
  return out;
}

export function abilityHints(
  g: GameState,
  seat: number,
  runtime: AbilityRuntime,
  detail = true,
): AbilityHint[] {
  const out: AbilityHint[] = [];
  if (!g.turn) return out;
  for (const card of g.table.players[seat]?.zones.battlefield ?? []) {
    if (card.controller !== seat) continue;
    for (const a of abilitiesOf(g, card, runtime)) {
      if (a.kind === "manual") {
        out.push({
          card: card.id,
          ability: a.index,
          kind: a.kind,
          text: a.text,
          cost: a.cost,
          activatable: g.turn.priority === pid(seat),
          reasons: [],
          targets: [],
          hasX: false,
        });
        continue;
      }
      const check = checkAbility(g, seat, card, a, 0, undefined, runtime);
      const reasons = [...check.reasons];
      const source = sourceFor(g, {
        controller: seat,
        card: card.id,
        kind: "ability",
        abilityKind: "activated",
        face: info(g, card.id)?.face ?? 0,
      });
      const specs = abilitySpecs(g, card, a, seat);
      const ctx = targetCtx(g, source);
      if (
        reasons.length === 0 &&
        specs.length > 0 &&
        !a.targetsUnparsed &&
        !targeting.canChooseTargets(specs, targetView(g), ctx)
      )
        reasons.push("There are no legal targets.");
      if (a.kind === "mana") {
        const m = a.mana;
        if (m && (m.otherCosts?.length || m.condition || produce(g, seat, m, []) === null))
          reasons.push("Use a manual action for this one.");
      }
      out.push({
        card: card.id,
        ability: a.index,
        kind: a.kind,
        text: a.text,
        cost: a.cost,
        activatable: reasons.length === 0,
        reasons,
        targets: detail && reasons.length === 0 ? specHints(g, specs, ctx, seat) : [],
        hasX: check.cost.mana.mana.x > 0 || a.loyalty === "X",
      });
    }
  }
  return out;
}

/** Whether the seat holding priority has anything to do but pass (for auto-pass): lands, spells, abilities. */
export function hasAction(
  g: GameState,
  seat: number,
  runtime: AbilityRuntime,
  opts: { manual?: boolean } = {},
): boolean {
  if (landHints(g, seat).length > 0) return true;
  if (castHints(g, seat, false).some((h) => h.castable || (h.alternatives ?? []).some((a) => a.castable)))
    return true;
  return abilityHints(g, seat, runtime, false).some(
    (h) =>
      h.activatable &&
      (h.kind === "activated" || h.kind === "loyalty" || (opts.manual === true && h.kind === "manual")),
  );
}

void isPermanentFace;
