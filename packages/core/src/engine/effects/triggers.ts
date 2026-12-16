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
import type { AttackTargetChoice, GameState } from "../types.ts";
import { readData, turnNumber } from "./data.ts";
import { onField } from "./replacements.ts";
import type { EventFacts } from "./unparsed.ts";
import { manualMatch, manualPossible, selfReferences } from "./unparsed.ts";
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
  /**
   * T-183b: "Whenever you attack a player": the player this instance is for (one per player attacked, CR 508.3e,
   * 603.2c); its "that player" and its targets ("target creature that player controls") are that player's.
   */
  readonly thatPlayer?: string;
  readonly eventAmount?: number;
  readonly sourceLki?: fx.WObject;
  /** T-183b: the trigger's object as it last existed (a leaves-the-battlefield trigger, CR 603.10a). */
  readonly triggerLki?: fx.WObject;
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

// ------------------------------------------------------------------------------- reflexive triggers (CR 603.12)

/**
 * T-193, CR 603.12: the reflexive triggers ("When you do, …") the engine puts on the stack as triggers of their own:
 * a WHITELIST of closed shapes. Everything else stays in the parent's manual window ("Do by hand: a reflexive
 * triggered ability"), as before T-193. A reflexive is closed when
 * - it is the ability's only "when you do" and the last thing in it: no later sentence changes it (Inti's "It gains
 *   trample …" is parsed into it, and then its "It" keeps it manual);
 * - the ability is fully parsed (no Manual part: nothing in the parent is done by hand), is not a mana ability nor a
 *   Saga chapter (chapters resolve by hand), and no other trigger of the card is unparsed (it may watch for what the
 *   reflexive does);
 * - the parent has none of the actions the engine leaves to a manual window (delayed triggers, copies, extra
 *   turns, modes …);
 * - the step it depends on (the "do") is one whose "did it happen" the interpreter knows for sure ({@link doStepClosed});
 * - its own effect only uses effects and references in {@link CLOSED_KINDS} (no "it" = the previous object, no X,
 *   no "that much", no sacrificed object, no choice made in the parent);
 * - its target slots are its own (none is shared with the parent) and the targeting parser has a spec for each;
 * - its text refers to nothing in the parent: no pronoun or back reference ({@link PARENT_WORDS}), unless the whole
 *   text is one of the {@link CLOSED_SHAPES} whose pronouns are proven to point inside the reflexive or at the
 *   source.
 * The source's last known information goes with the trigger (CR 608.2h), so "~ deals 2 damage" still works after
 * the source was sacrificed.
 */
export interface ReflexiveVerdict {
  readonly split: boolean;
  /** Why it stays in the manual window ("" when split). */
  readonly reason: string;
  /** The reflexive effect (when there is exactly one). */
  readonly effect?: fx.Effect;
}

/**
 * Effect, reference, amount and condition kinds a closed reflexive may use. Not "can't block" / "can't be blocked"
 * (CombatRestriction): the interpreter stores it but combat doesn't enforce it yet (CR 509.1b; engine-gaps.md).
 */
const CLOSED_KINDS: ReadonlySet<string> = new Set([
  "AddCounters",
  "All",
  "Bounce",
  "Conditional",
  "Count",
  "CreateToken",
  "DealDamage",
  "Destroy",
  "Discard",
  "Draw",
  "Exile",
  "Fight",
  "GainLife",
  "LoseLife",
  "Mill",
  "Optional",
  "Players",
  "Pump",
  "PutIntoLibrary",
  "ReturnFromGraveyard",
  "SearchLibrary",
  "Self",
  "SelfCountersAtLeast",
  "Sequence",
  "Tap",
  "Target",
  "Untap",
  "You",
]);

/**
 * Parts the engine leaves to the players (manual windows, engine actions it doesn't do around a reflexive) or that
 * make the parent's shape uncertain (modes): a parent with one of these keeps its reflexive in the manual window.
 */
const HAND_ACTIONS =
  /"kind":"(?:Manual|Delayed|Copy|ExtraTurn|ExtraCombat|AdditionalLandPlay|GameResult|FlashThisTurn|CantCastThisTurn|CreateEmblem|Discover|Populate|PhaseOut|GainClassLevel|Transform|Modal|Airbend)"/;

/**
 * The "do" steps whose outcome the interpreter records exactly (CR 603.12: the reflexive triggers only if it was
 * done): a payment of mana, life or energy (T-198: the engine takes all three, CR 118.12), a sacrifice, a discard
 * chosen by the player, returning a chosen permanent, creating tokens, earthbending, putting counters. Not here:
 * tapping (counted as done when already tapped), milling or surveilling (done with an empty library), exiling a
 * card that left (dies triggers), removing counters (done when there were too few).
 */
function doStepClosed(e: fx.Effect): boolean {
  switch (e.kind) {
    case "Pay":
      return (
        !e.cost.tap &&
        !e.cost.untap &&
        e.cost.parts.every((p) => p.kind === "PayLife" && typeof p.amount === "number") &&
        (e.cost.parts.length > 0 || e.cost.mana !== "") &&
        /^(?:\{(?:\d+|[WUBRGCE]|[WUBRG]\/[WUBRGP]|2\/[WUBRG])\})*$/.test(e.cost.mana)
      );
    case "Sacrifice":
      return e.player.kind === "You";
    case "Discard":
      return e.player.kind === "You" && e.mode === "choice";
    case "Bounce":
      return e.what.kind === "Choose";
    case "CreateToken":
    case "Earthbend":
    case "AddCounters":
      return true;
    default:
      return false;
  }
}

const lastStepOf = (e: fx.Effect): fx.Effect =>
  e.kind === "Sequence" && e.steps.length > 0 ? lastStepOf(e.steps[e.steps.length - 1] as fx.Effect) : e;

/**
 * Where the reflexive sits: "You may [do]. When you do, …" (`Optional` with it as `ifDone`) or "[Do]. When you do,
 * …" (a `DidPrevious` step right after the do). Null when it is not the last step of the ability.
 */
function reflexivePlace(e: fx.Effect): { readonly doStep: fx.Effect; readonly effect: fx.Effect } | null {
  if (
    e.kind === "Optional" &&
    e.ifDone?.kind === "Reflexive" &&
    e.ifNotDone === undefined &&
    e.who.kind === "You"
  )
    return { doStep: lastStepOf(e.effect), effect: e.ifDone.effect };
  if (e.kind !== "Sequence" || e.steps.length === 0) return null;
  const last = e.steps[e.steps.length - 1] as fx.Effect;
  if (
    last.kind === "Conditional" &&
    last.condition.kind === "DidPrevious" &&
    last.ifTrue.kind === "Reflexive"
  ) {
    const before = e.steps[e.steps.length - 2];
    return before && last.otherwise === undefined
      ? { doStep: lastStepOf(before), effect: last.ifTrue.effect }
      : null;
  }
  return reflexivePlace(last);
}

/**
 * Words that point back into the parent resolution: "it", "that creature", "that much", "the sacrificed …", "this
 * way", X, kicker. ("its owner's" is read as part of a zone, not as a reference: it is taken out first.)
 */
const PARENT_WORDS =
  /\b(?:it|its|it's|itself|that|those|them|they|their|theirs|this way|x|kicked|kicker|sacrificed|exiled|discarded|chosen|revealed|milled|returned|the same|equal to|where|the rest|other|another|paid|spent|attached|enchanted|equipped|defending)\b/i;

/**
 * Whole reflexive texts whose pronouns are proven to point inside the reflexive itself or at the source (whose last
 * known information the trigger carries), checked card by card over every "when you do" card on the data branch
 * (docs/rules/engine-effects.md lists them).
 */
export const CLOSED_SHAPES: readonly { readonly name: string; readonly text: RegExp }[] = [
  {
    // Earthbender Ascension: "it … on it" is the source's own counters (an intervening "if", CR 603.4, checked when
    // the trigger is put on the stack and as it resolves); "It gains trample" is the reflexive's own target.
    name: "counters on the source, then a counter and a keyword on its own target",
    text: /^if it has (?:\w+) or more (?:\S+) counters on it, put an? \+1\/\+1 counter on target creature you control\. it gains (?:\w+) until end of turn\.?$/i,
  },
  {
    // Riveteers Overlook and the other New Capenna family lands: "it" is the card the search found.
    name: "search for a basic land, put it onto the battlefield tapped",
    text: /^search your library for an? basic [\w ,]+ card, put it onto the battlefield tapped, then shuffle(?: and you gain \d+ life)?\.?$/i,
  },
  {
    // Eden, Seat of the Sanctum: with one target, "another target" means other than the source
    // (the targeting parser's excludeSource), wherever the source is now.
    name: '"another target" with a single target',
    text: /^(?:return )?another target [^.]*\.?$/i,
  },
];

function walkKinds(v: unknown, out: Set<string>): void {
  if (!v || typeof v !== "object") return;
  if (Array.isArray(v)) {
    for (const x of v) walkKinds(x, out);
    return;
  }
  const o = v as Record<string, unknown>;
  if (typeof o.kind === "string") out.add(o.kind);
  if (o.kind === "Exile" && o.until !== undefined) out.add("ExileUntil");
  for (const x of Object.values(o)) walkKinds(x, out);
}

function targetSlots(v: unknown, out: Map<number, string>): void {
  if (!v || typeof v !== "object") return;
  if (Array.isArray(v)) {
    for (const x of v) targetSlots(x, out);
    return;
  }
  const o = v as Record<string, unknown>;
  if (o.kind === "Target" && typeof o.slot === "number") out.set(o.slot, String(o.text ?? ""));
  for (const x of Object.values(o)) targetSlots(x, out);
}

/** The ability with its reflexive effects taken out (what the parent resolution does). */
function withoutReflexives(v: unknown): unknown {
  if (!v || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(withoutReflexives);
  const o = v as Record<string, unknown>;
  if (o.kind === "Reflexive") return { kind: "Reflexive" };
  return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, withoutReflexives(x)]));
}

function reflexivesIn(v: unknown, out: fx.Effect[]): void {
  if (!v || typeof v !== "object") return;
  if (Array.isArray(v)) {
    for (const x of v) reflexivesIn(x, out);
    return;
  }
  const o = v as Record<string, unknown>;
  if (o.kind === "Reflexive") out.push(o.effect as fx.Effect);
  for (const x of Object.values(o)) reflexivesIn(x, out);
}

const stay = (reason: string, effect?: fx.Effect): ReflexiveVerdict => ({
  split: false,
  reason,
  ...(effect ? { effect } : {}),
});

/** T-193, CR 603.12: whether this ability's reflexive trigger is split off, and why not when it isn't. */
export function reflexiveVerdict(card: CompactCard, face: number, a: fx.Ability): ReflexiveVerdict {
  if (a.kind !== "Spell" && a.kind !== "Activated" && a.kind !== "Triggered") return stay("no reflexive");
  const found: fx.Effect[] = [];
  reflexivesIn(a.effect, found);
  if (found.length === 0) return stay("no reflexive");
  const text = a.text.replace(/\s*\([^)]*\)/g, "");
  const parts = text.split(/\bwhen you do, /i);
  if (found.length !== 1 || parts.length !== 2) return stay("more than one reflexive");
  const effect = found[0] as fx.Effect;
  if (a.kind === "Activated" && a.manaAbility) return stay("a mana ability", effect);
  if (a.partial) return stay("part of the ability is not parsed", effect);
  // CR 715.2b: a Saga's chapter abilities resolve in a manual window as a whole (flow.ts, sagaLore).
  if (a.kind === "Triggered" && triggersOf(a.trigger).some((t) => t.kind === "Chapter"))
    return stay("a Saga chapter (chapters resolve in a manual window as a whole)", effect);
  const place = reflexivePlace(a.effect);
  if (!place || place.effect !== effect) return stay("text after the reflexive is outside it", effect);
  const parent = withoutReflexives(a.effect);
  const hand = HAND_ACTIONS.exec(JSON.stringify(parent));
  if (hand) return stay(`the parent has a part left to the players (${hand[0].slice(8, -1)})`, effect);
  const parentKinds = new Set<string>();
  walkKinds(parent, parentKinds);
  if (parentKinds.has("ExileUntil"))
    return stay("the parent has a part left to the players (exile until it leaves)", effect);
  if (!doStepClosed(place.doStep))
    return stay(`its "do" step (${place.doStep.kind}) is not tracked exactly`, effect);
  const kinds = new Set<string>();
  walkKinds(effect, kinds);
  const open = [...kinds].filter((k) => !CLOSED_KINDS.has(k));
  if (open.length > 0) return stay(`it uses ${open.join(", ")}`, effect);
  const own = new Map<number, string>();
  targetSlots(effect, own);
  const outside = new Map<number, string>();
  targetSlots(parent, outside);
  if ([...own.keys()].some((s) => outside.has(s))) return stay("a target is shared with the parent", effect);
  if (own.size > 0) {
    const specs = specsFor(card, face, a.text);
    if (!specs) return stay("its targets are not parsed", effect);
    for (const [slot, t] of own) {
      const sp = specs.find((x) => slotOf(x.id) === slot);
      if (!sp || norm(sp.text) !== norm(t)) return stay("its targets are not parsed", effect);
    }
  }
  // A trigger of the same face the parser couldn't read may watch for what the reflexive does (Ant-Man's "whenever you
  // put a +1/+1 counter", Icewrought Sentry's "whenever you tap"): no reminder covers it, the manual window does.
  const unread = parsedAbilities(card, face).some(
    (x) => x.kind === "Triggered" && triggersOf(x.trigger).some((t) => t.kind === "Manual"),
  );
  const closed = (): ReflexiveVerdict =>
    unread
      ? stay("the card has a trigger the parser can't read", effect)
      : { split: true, reason: "", effect };
  const tail = (parts[1] as string).trim();
  const shape = CLOSED_SHAPES.find((s) => s.text.test(tail));
  if (shape?.name.startsWith('"another target"')) {
    // "another" is the source only with a single target that the targeting parser reads that way.
    const specs = specsFor(card, face, a.text) ?? [];
    const sp = specs.find((x) => own.has(slotOf(x.id)));
    if (own.size !== 1 || sp?.excludeSource !== true)
      return stay('"another" may not mean the source', effect);
    if (PARENT_WORDS.test(tail.replace(/\banother\b/gi, ""))) return stay("it refers to the parent", effect);
    return closed();
  }
  if (shape) return closed();
  if (/\.\s+\S/.test(tail)) return stay("more than one sentence", effect);
  const word = PARENT_WORDS.exec(tail.replace(/\b(?:its|their) owner's\b/gi, "an owner's"));
  if (word) return stay(`it refers to the parent ("${word[0]}")`, effect);
  return closed();
}

/**
 * The reflexive effects (as JSON) of these abilities the engine splits off (CR 603.12); the runtime matches a
 * "Reflexive" action against them.
 */
export function splitReflexives(
  card: CompactCard,
  face: number,
  abilities: readonly fx.Ability[],
): Set<string> {
  const out = new Set<string>();
  for (const a of abilities) {
    const v = reflexiveVerdict(card, face, a);
    if (v.split && v.effect) out.add(JSON.stringify(v.effect));
  }
  return out;
}

/**
 * T-193: target slots used inside reflexive triggers the engine puts on the stack (CR 603.12: their targets are
 * chosen then, not with the parent spell or ability). Reflexives that stay manual keep their targets with the
 * parent (announced with it, for the manual window).
 */
export function reflexiveSlots(
  card: CompactCard,
  face: number,
  abilities: readonly fx.Ability[],
): Set<number> {
  const out = new Set<number>();
  for (const a of abilities) {
    const v = reflexiveVerdict(card, face, a);
    if (!v.split || !v.effect) continue;
    const own = new Map<number, string>();
    targetSlots(v.effect, own);
    for (const s of own.keys()) out.add(s);
  }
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

/**
 * Does the event's object fit the trigger subject of `src`? `left`: the object's leaves event (CR 603.10a: an
 * "equipped/enchanted creature dies" trigger looks back to what was attached to it; T-199).
 */
function subjectFits(
  world: fx.EffectWorld,
  subject: fx.TriggerSubject,
  src: Source,
  obj: fx.WObject,
  isSelf: boolean,
  left?: TriggerEvent,
): boolean {
  if (subject.kind === "Self") return isSelf;
  if (subject.kind === "Attached")
    return left
      ? hostsSource(left, src, Number(obj.id))
      : src.card.attachedTo !== null && obj.id === String(src.card.attachedTo);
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
  graveyardLeaves: new Set(["LeavesGraveyard"]),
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

/** A static ability the runtime doesn't apply that changes whether (or how often) abilities trigger. */
interface TriggerStatic {
  readonly name: string;
  readonly text: string;
  readonly card: TableCard;
  readonly effect: fx.StaticEffect;
}

function triggerStatics(g: GameState): TriggerStatic[] {
  const out: TriggerStatic[] = [];
  for (const f of onField(g))
    for (const a of f.abilities)
      if (
        a.kind === "Static" &&
        ((a.effect.kind === "Manual" && /\btrigger/i.test(a.text)) ||
          a.effect.kind === "TriggerAdditional" ||
          a.effect.kind === "TriggerAdditionalFrom")
      )
        out.push({ name: f.card.face.name, text: a.text, card: f.card, effect: a.effect });
  return out;
}

export function triggerChecks(g: GameState): { name: string; text: string }[] {
  return triggerStatics(g).map((c) => ({ name: c.name, text: c.text }));
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SELF_FROM_GRAVEYARD = new Map<string, RegExp>();
/** "return / put / exile / shuffle / cast [this card | ~ | the card's name] from your graveyard". */
function selfFromGraveyard(name: string): RegExp {
  let re = SELF_FROM_GRAVEYARD.get(name);
  if (!re) {
    const short = name.split(",")[0] ?? name;
    const self = ["~", "this card", "this creature", escapeRe(name), escapeRe(short)].join("|");
    re = new RegExp(
      `\\b(?:return|put|exile|shuffle|cast)s? (?:${self}) from (?:your|its owner's|a) graveyard\\b`,
      "i",
    );
    SELF_FROM_GRAVEYARD.set(name, re);
  }
  return re;
}

/**
 * CR 113.6m: an ability whose effect moves its own card out of the graveyard ("return this card from your graveyard
 * to …": Bloodghast, Erebos's Titan, Prized Amalgam) works only in the graveyard, unless its trigger condition puts
 * the card there ("When ~ dies, …") or, for an Aura, its trigger is the enchanted object leaving the battlefield
 * (Traveling Plague). The runtime watches no graveyard, so such an ability is never seen on the battlefield either.
 */
export function graveyardOnly(text: string, name: string): boolean {
  if (!/from (?:your|its owner's|a) graveyard/i.test(text)) return false;
  if (!selfFromGraveyard(name).test(text)) return false;
  const condition = text.split(",")[0] ?? text;
  if (/\b(?:dies|die|put into (?:a|your|its owner's) graveyard)\b/i.test(condition)) return false;
  return !/\benchanted \w+ leaves the battlefield\b/i.test(condition);
}

/** The object an event is about, as the trigger sees it (null: no single object, or it can't be found). */
function objectOf(g: GameState, event: TriggerEvent): fx.WObject | null {
  const at = (id: number): fx.WObject | null => {
    const w = locate(g.table, id);
    return w ? wobject(g, w.card, w.zone, w.zone === "battlefield" ? undefined : 0) : null;
  };
  switch (event.kind) {
    case "enters":
    case "attacks":
      return at(event.card);
    case "cast": {
      // The face cast (an adventure's or omen's spell half, a modal double-faced card's back face; CR 712.8c, 716.3,
      // 721.3), as the parsed path reads it.
      const w = locate(g.table, event.card);
      return w ? wobject(g, w.card, w.zone, g.stack[event.stack]?.face ?? 0) : null;
    }
    case "tappedForMana":
      return locate(g.table, event.card)?.zone === "battlefield"
        ? at(event.card)
        : event.lki
          ? wobject(g, event.lki, "battlefield", 0)
          : null;
    case "leaves":
      return event.lki ? wobject(g, event.lki, "battlefield", 0) : null;
    case "combatDamage":
      return at(event.source);
    default:
      return null;
  }
}

/** The card an event is about (as it last existed for one that left), for typeUnknown. */
function objectCard(g: GameState, event: TriggerEvent): TableCard | undefined {
  if (event.kind === "leaves") return event.lki;
  const id = event.kind === "combatDamage" ? event.source : "card" in event ? event.card : undefined;
  return id === undefined ? undefined : locate(g.table, id)?.card;
}

/** CR 603.2: "during your turn" / "during an opponent's turn", for the trigger's controller (T-195). */
function turnFits(during: "you" | "opponent", controller: string, active: string): boolean {
  return during === "you" ? active === controller : active !== controller;
}

/**
 * Whether an object fits a short description such as "creatures", "artifact or creature", "land or Bird you
 * control" (card types, else subtypes; "you control" and such are checked elsewhere). True when it can't tell.
 */
function objectFits(desc: string, obj: fx.WObject, anySubtype = false): boolean {
  const words = desc
    .replace(
      /\b(?:you control|an opponent controls|your opponents control|you don't control|nontoken|another|other)\b/g,
      " ",
    )
    .split(/[\s,]+/)
    .filter((w) => w.length > 0 && !["a", "an", "or", "and", "one", "more"].includes(w))
    .map((w) => w.replace(/s$/, ""));
  if (words.length === 0) return true;
  const types = obj.types as readonly string[];
  const subtypes = obj.subtypes.map((x) => x.toLowerCase());
  return words.some((w) => {
    const ty = TYPE_WORDS[w];
    return ty !== undefined ? types.includes(ty) : anySubtype || subtypes.includes(w) || !/^[a-z]+$/.test(w);
  });
}

const TYPE_WORDS: Readonly<Record<string, string>> = {
  creature: "Creature",
  artifact: "Artifact",
  land: "Land",
  enchantment: "Enchantment",
  planeswalker: "Planeswalker",
};

/**
 * T-195: whether a static from `checks` can change the triggers of `src` on this event. Parsed statics by their
 * filter (Katara, the Fearless: "an Ally you control"; Panharmonicon: "a permanent you control" and the entering
 * object); unparsed ones by the words they use (whose permanents, which event, which objects). When the words
 * don't settle it, the static counts (a reminder rather than a wrong automatic result).
 */
/** A static that only makes abilities trigger an additional time (CR 603.2d), never stops them. */
function isDoubler(c: TriggerStatic): boolean {
  const e = c.effect;
  if (e.kind === "TriggerAdditional" || e.kind === "TriggerAdditionalFrom") return true;
  return /\badditional time\b/i.test(c.text) && !/\b(?:don't|doesn't|can't|cannot)\b/i.test(c.text);
}

/**
 * T-195 review: "of the chosen type / color" needs the choice made as the static's permanent entered; the engine
 * doesn't always record it (Roaming Throne), and an unknown choice must not hide the static: without one, the
 * filter is read without that part.
 */
function withoutUnknownChoice(world: () => fx.EffectWorld, f: fx.Filter, source: string): fx.Filter {
  if (f.chosenType !== true && f.chosenColour !== true) return f;
  let known: unknown;
  try {
    known = world().objects[source]?.chosen;
  } catch {
    known = undefined;
  }
  if (known !== undefined) return f;
  const { chosenType: _t, chosenColour: _c, ...rest } = f;
  return rest;
}

/**
 * T-195 review 2: the engine records no creature type chosen as a permanent entered, so a permanent that "is the
 * chosen type" (Titan of Littjara, Roaming Throne, Metallic Mimic), "is every creature type", or that a static of
 * its controller makes the chosen type (Arcane Adaptation, Xenograft, Conspiracy) may have any creature type: its
 * subtypes prove nothing.
 */
function typeUnknown(g: GameState, card: TableCard | undefined): boolean {
  if (!card) return false;
  let u = UNKNOWN_TYPES.get(g);
  if (!u) {
    const cards = new Set<number>();
    const controllers = new Set<number>();
    for (const f of onField(g))
      for (const a of f.abilities) {
        if (a.kind !== "Static") continue;
        if (a.effect.kind === "IsChosenType") cards.add(f.card.id);
        if (a.effect.kind !== "Manual") continue;
        const t = a.text.toLowerCase();
        if (!/\b(?:is|are) (?:the chosen|every) (?:creature )?type\b/.test(t)) continue;
        if (/\bcreatures? you control (?:are|is) /.test(t)) controllers.add(f.card.controller);
        else if (t.startsWith("~ is ") || t.startsWith(`${f.card.face.name.toLowerCase()} is `))
          cards.add(f.card.id);
        else if (/^(?:equipped|enchanted) creature\b/.test(t) && f.card.attachedTo !== null)
          cards.add(f.card.attachedTo);
      }
    u = { cards, controllers };
    UNKNOWN_TYPES.set(g, u);
  }
  return u.cards.has(card.id) || u.controllers.has(card.controller);
}
const UNKNOWN_TYPES = new WeakMap<
  GameState,
  { readonly cards: ReadonlySet<number>; readonly controllers: ReadonlySet<number> }
>();

/** A filter without its subtypes, when the object's subtypes can't be known (typeUnknown). */
function withoutSubtypes(f: fx.Filter): fx.Filter | null {
  if (f.subtypes === undefined) return null;
  const { subtypes: _s, ...rest } = f;
  return rest;
}

function checksFor(
  g: GameState,
  checks: readonly TriggerStatic[],
  src: Source,
  world: () => fx.EffectWorld,
  obj: fx.WObject | null,
  event: TriggerEvent,
): TriggerStatic[] {
  const kind = event.kind;
  const me = src.self.controller;
  return checks.filter((c) => {
    const owner = pid(c.card.controller);
    const e = c.effect;
    if (e.kind === "TriggerAdditionalFrom") {
      if (e.source.kind === "Attached") return src.card.id === c.card.attachedTo;
      if (e.source.kind !== "All") return true;
      try {
        const f = withoutUnknownChoice(world, e.source.filter, String(c.card.id));
        const ctx = { controller: owner, source: String(c.card.id) };
        if (fx.matchesFilter(world(), src.self, f, ctx)) return true;
        // Titan of Littjara "is the chosen type": it may be the Ally Katara, the Fearless asks for.
        const any = typeUnknown(g, src.card) ? withoutSubtypes(f) : null;
        return any !== null && fx.matchesFilter(world(), src.self, any, ctx);
      } catch {
        return true;
      }
    }
    if (e.kind === "TriggerAdditional") {
      if (me !== owner) return false;
      const wanted = e.event === "EntersBattlefield" ? "enters" : e.event === "Dies" ? "leaves" : "attacks";
      if (kind !== wanted || (e.event === "Dies" && !(event.kind === "leaves" && event.dies))) return false;
      if (obj === null) return true;
      try {
        const f = withoutUnknownChoice(world, e.filter, String(c.card.id));
        const ctx = { controller: owner, source: String(c.card.id) };
        if (fx.matchesFilter(world(), { ...obj, zone: f.zone }, f, ctx)) return true;
        const any = typeUnknown(g, objectCard(g, event)) ? withoutSubtypes(f) : null;
        return any !== null && fx.matchesFilter(world(), { ...obj, zone: any.zone }, any, ctx);
      } catch {
        return true;
      }
    }
    const t = c.text.toLowerCase();
    const mine = /\byou control\b/.test(t);
    const theirs = /\b(?:an opponent controls|your opponents control|you don't control)\b/.test(t);
    if (mine && !theirs && me !== owner) return false;
    if (theirs && !mine && me === owner) return false;
    const events: [RegExp, TriggerEvent["kind"]][] = [
      [/\benter(?:s|ing)?\b/, "enters"],
      [/\b(?:dying|dies|die|leaves?|leaving)\b/, "leaves"],
      [/\battack(?:s|ing)?\b/, "attacks"],
      [/\bcast(?:s|ing)?\b/, "cast"],
    ];
    const named = events.filter(([re]) => re.test(t));
    if (named.length > 0 && !named.some(([, k]) => k === kind)) return false;
    // "Creatures entering the battlefield don't cause abilities to trigger" (Torpor Orb): a land entering doesn't.
    // "If a land or Bird you control entering …" (Traveling Chocobo): a land or a Bird, nothing else.
    const subject = /^(?:if )?(?:an? )?([a-z ,]+?) (?:entering|dying|attacking)\b/.exec(t)?.[1];
    if (
      subject &&
      obj !== null &&
      !/\bpermanents?\b/.test(subject) &&
      !objectFits(subject, obj, typeUnknown(g, objectCard(g, event)))
    )
      return false;
    return true;
  });
}

/**
 * T-195 review 2: a doubling static that certainly applies to this trigger (CR 603.2d): a parsed one whose filter
 * fits as printed (no unrecorded choice), or "If a land or Bird you control entering the battlefield causes a
 * triggered ability of a permanent you control to trigger, …" (Traveling Chocobo) for an object of a type it names.
 * Used for triggers that only add mana, whose extra copies are automated.
 */
function doublesCertainly(
  c: TriggerStatic,
  src: Source,
  world: () => fx.EffectWorld,
  obj: fx.WObject | null,
  event: TriggerEvent,
): boolean {
  // CR 603.2d: these double "a triggered ability of a permanent": not one working from a command zone or graveyard.
  if (src.commandZone || src.self.zone !== "battlefield") return false;
  const owner = pid(c.card.controller);
  const ctx = { controller: owner, source: String(c.card.id) };
  const e = c.effect;
  const unknown = (f: fx.Filter): boolean => f.chosenType === true || f.chosenColour === true;
  try {
    if (e.kind === "TriggerAdditionalFrom") {
      if (e.source.kind === "Attached") return src.card.id === c.card.attachedTo;
      return (
        e.source.kind === "All" &&
        !unknown(e.source.filter) &&
        fx.matchesFilter(world(), src.self, e.source.filter, ctx)
      );
    }
    if (e.kind === "TriggerAdditional") {
      const wanted = e.event === "EntersBattlefield" ? "enters" : e.event === "Dies" ? "leaves" : "attacks";
      if (src.self.controller !== owner || event.kind !== wanted || obj === null || unknown(e.filter))
        return false;
      if (e.event === "Dies" && !(event.kind === "leaves" && event.dies)) return false;
      return fx.matchesFilter(world(), { ...obj, zone: e.filter.zone }, e.filter, ctx);
    }
  } catch {
    return false;
  }
  const m =
    /^if an? ([a-z ,]+?) you control entering(?: the battlefield)? causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time\.$/.exec(
      c.text.toLowerCase(),
    );
  if (!m || event.kind !== "enters" || obj === null) return false;
  if (src.self.controller !== owner || obj.controller !== owner) return false;
  const types = obj.types.map((t) => t.toLowerCase());
  const subtypes = obj.subtypes.map((t) => t.toLowerCase());
  return (m[1] as string)
    .split(/[\s,]+/)
    .filter((w) => w.length > 0 && !["or", "and"].includes(w))
    .some((w) => types.includes(w) || subtypes.includes(w));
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

/** The player an event's act is about (who casts, draws, sacrifices, plays a land, attacks, taps …), if any. */
function actorOf(event: TriggerEvent): number | null {
  switch (event.kind) {
    case "enters":
    case "leaves":
    case "attacks":
    case "cast":
    case "tappedForMana":
      return event.controller;
    case "draw":
    case "life":
    case "discard":
    case "search":
      return event.player;
    // T-197: who put the counters (absent: put by hand, unknown).
    case "counters":
      return event.player ?? null;
    default:
      return null;
  }
}

/** The id of the one object an event is about, for the kinds an unparsed condition's subject can describe. */
function objectIdOf(event: TriggerEvent): number | undefined {
  switch (event.kind) {
    case "enters":
    case "attacks":
    case "tappedForMana":
      return event.card;
    case "leaves":
      return event.lki?.id;
    case "combatDamage":
      return event.source;
    // T-197: the spell cast ("cast an instant or sorcery spell": its card types).
    case "cast":
      return event.card;
    default:
      return undefined;
  }
}

/**
 * T-195: the event as facts relative to the controller of `src` (CR 109.5), for an unparsed trigger condition
 * (unparsed.ts reads the condition clause by clause against them).
 */
function factsFor(event: TriggerEvent, src: Source, active: string, obj: fx.WObject | null): EventFacts {
  const me = src.self.controller;
  const actor = actorOf(event);
  const id = objectIdOf(event);
  return {
    event,
    actorIsYou: actor === null ? null : pid(actor) === me,
    object:
      obj === null || id === undefined
        ? null
        : {
            yours: obj.controller === me,
            isSource: id === src.card.id,
            hostsSource: hostsSource(event, src, id),
            tapped: obj.tapped,
            counters: Object.values(obj.counters).some((n) => n > 0),
            types: [...obj.supertypes, ...obj.types, ...obj.subtypes].map((w) => w.toLowerCase()),
          },
    yourTurn: active === me,
  };
}

/**
 * The trigger's source is (or was) attached to the event's object. CR 603.10a: a leaves-the-battlefield trigger
 * looks back in time, and the table has already detached an Aura or Equipment from the permanent that left: the
 * event records what was attached to it. A leaves event that doesn't say keeps a detached Aura, Equipment or
 * Fortification as a possible host (Kaya's Ghostform, Forgeborn Phoenix: a reminder, never a silence).
 */
function hostsSource(event: TriggerEvent, src: Source, id: number): boolean {
  if (src.card.attachedTo !== null) return src.card.attachedTo === id;
  if (event.kind !== "leaves") return false;
  if (event.attached) return event.attached.includes(src.card.id);
  return src.self.subtypes.some((t) => t === "Aura" || t === "Equipment" || t === "Fortification");
}

const STEP_WORDS: Readonly<Record<string, string>> = {
  upkeep: "upkeep",
  draw: "draw step",
  main1: "precombat main phase",
  beginCombat: "beginning of combat",
  main2: "postcombat main phase",
  end: "end step",
};

/** A few words on the event, for a reminder ("Arid Mesa left the battlefield"). */
function describe(g: GameState, event: TriggerEvent): string {
  const name = (id: number | undefined): string =>
    id === undefined ? "a card" : (locate(g.table, id)?.card.face.name ?? "a card");
  const who = (seat: number): string => g.names[seat] ?? `seat ${seat + 1}`;
  switch (event.kind) {
    case "enters":
      return `${name(event.card)} entered under ${who(event.controller)}'s control`;
    case "leaves":
      return `${event.lki?.face.name ?? "a permanent"} of ${who(event.controller)} left the battlefield`;
    case "attacks":
      return `${name(event.card)} attacked`;
    case "cast":
      return `${who(event.controller)} cast ${name(event.card)}`;
    case "draw":
      return `${who(event.player)} drew`;
    case "life":
      return `${who(event.player)} ${event.delta > 0 ? "gained" : "lost"} life`;
    case "step":
      return `${who(event.active)}'s ${STEP_WORDS[event.step]}`;
    case "combatDamage":
      return `${name(event.source)} dealt combat damage`;
    case "blocks":
      return "blockers were declared";
    case "discard":
      return `${who(event.player)} discarded`;
    case "search":
      return `${who(event.player)} searched a library`;
    case "tap":
      return `${name(event.cards[0])} became ${event.tapped ? "tapped" : "untapped"}`;
    case "tappedForMana":
      return `${name(event.card)} was tapped for mana`;
    case "counters":
      return `counters were put on ${name(event.card)}`;
    case "classLevel":
      return `${name(event.card)} gained a level`;
    case "graveyardLeaves":
      return `${event.cards.length === 1 ? "a card" : `${event.cards.length} cards`} left ${who(event.player)}'s graveyard`;
    case "bend":
      return `${who(event.player)} ${event.bend}ed`;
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
      // T-197: known sacrifices trigger in the leaves case; one moved by hand may have been one (a reminder).
      return event.kind === "leaves" &&
        event.sacrificed === undefined &&
        event.to === "graveyard" &&
        event.lki &&
        fitsObj(t.subject, event.lki)
        ? -1
        : 0;
    case "PutIntoGraveyard":
      return event.kind === "leaves" && event.to === "graveyard" && event.lki && fitsObj(t.subject, event.lki)
        ? -1
        : 0;
    case "TokensCreated": {
      if (event.kind !== "enters" || pid(event.controller) !== src.self.controller) return 0;
      return locate(g.table, event.card)?.card.token ? -1 : 0;
    }
    case "PlaysLand":
      // T-195: "whenever an opponent plays a land" isn't about the trigger controller's own land.
      return event.kind === "enters" &&
        event.land &&
        relation(t.player, src.self.controller, pid(event.controller))
        ? -1
        : 0;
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
  main1: "PrecombatMain",
  beginCombat: "BeginningOfCombat",
  main2: "PostcombatMain",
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
  let checked: TriggerStatic[] | null = null;
  const checks = (): TriggerStatic[] => {
    checked ??= triggerStatics(g);
    return checked;
  };
  /** Whose turn it is (CR 603.2, T-195: "during your turn" means the trigger controller's turn). */
  const active = g.turn.turn.active;
  let evObj: fx.WObject | null | undefined;
  const eventObj = (): fx.WObject | null => {
    evObj ??= objectOf(g, event);
    return evObj;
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
    fires: (t: fx.Trigger, a: fx.Ability) => number | readonly Partial<TriggerData>[],
    opts: { readonly mana?: boolean } = {},
  ) => {
    const data = cardData(g, src.card);
    if (!data) return;
    const face = src.left ? 0 : (info(g, src.card.id)?.face ?? 0);
    parsedAbilities(data, face).forEach((a, index) => {
      if (a.kind !== "Triggered") return;
      if (src.commandZone && !/command zone/i.test(a.text)) return;
      // CR 113.6m: "return this card from your graveyard …" works only from the graveyard (T-197 review).
      if (!src.left && graveyardOnly(a.text, src.card.face.name)) return;
      // CR 717.2a: a Class's higher-level abilities only once it has that level (T-182a).
      if (!src.left && !abilityActive(g, src.card.id, a)) return;
      // CR 603.2, T-195: "during your turn" is the trigger's controller's turn, not the acting player's.
      if (a.during !== undefined && !turnFits(a.during, src.self.controller, active)) return;
      let times = 0;
      let unsure = false;
      /** T-183b: what each instance binds of its own (one per player attacked: that player, CR 508.3e). */
      let each: readonly Partial<TriggerData>[] | null = null;
      for (const t of triggersOf(a.trigger)) {
        // A trigger the parser couldn't read, or one this event can't settle: a reminder, never silence.
        const fired =
          t.kind === "Manual"
            ? manualMatch(event, t.text) &&
              manualPossible(
                selfReferences(t.text, src.card.face.name, /\bLegendary\b/.test(data.type)),
                factsFor(event, src, active, eventObj()),
              )
              ? -1
              : 0
            : fires(t, a);
        if (typeof fired !== "number") {
          if (fired.length > times) {
            times = fired.length;
            each = fired;
          }
          continue;
        }
        const n = fired === 0 ? unhandled(g, W, event, t, src) : fired;
        if (n < 0) unsure = true;
        else if (n > times) {
          times = n;
          each = null;
        }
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
            `Check whether this triggers (up to ${seen.n} times; ${describe(g, event)}): ${a.text}`,
          );
          return;
        }
        reminded.set(key, { at: out.length, n: 1 });
        out.push(reminder(src, data.oid, `Check whether this triggers (${describe(g, event)}): ${a.text}`));
        return;
      }
      const onceKey = a.oncePerTurn ? `${src.card.id}:${index}` : undefined;
      // "This ability triggers only once each turn" (its own text, CR 603.2): not again this turn.
      if (onceKey && onceUsed(g, onceKey)) return;
      if (onceKey) {
        times = 1;
        each = each?.slice(0, 1) ?? null;
      }
      // Only the statics that can change this trigger (T-195: Katara, the Fearless doubles her controller's Allies,
      // not another player's Lotus Cobra).
      const scoped =
        CHECKED.has(event.kind) && checks().length > 0
          ? checksFor(g, checks(), src, W, eventObj(), event)
          : [];
      const named = scoped.map((c) => `${c.name}: "${c.text}"`).join("; ");
      // A static that only makes it trigger an additional time (CR 603.2d: Katara, the Fearless, Roaming Throne,
      // Panharmonicon): the trigger certainly triggered; it resolves as usual and only the extra copy is left to
      // players. Anything else (Torpor Orb: it may not trigger at all) makes the whole trigger a reminder.
      if (scoped.length > 0 && !scoped.every(isDoubler)) {
        out.push(reminder(src, data.oid, `${named} — check this trigger: ${a.text}`));
        return;
      }
      const instances = (each ?? Array.from({ length: times }, () => ({}))).map((own) => ({
        ...extra,
        ...own,
      }));
      const ctxOf = (x: Partial<TriggerData>): fx.EffectContext => ({
        controller: src.self.controller,
        source: src.self.id,
        ...(x.triggerObject ? { triggerObject: x.triggerObject } : {}),
        ...(x.triggerPlayer ? { triggerPlayer: x.triggerPlayer } : {}),
        ...(x.defendingPlayer ? { defendingPlayer: x.defendingPlayer } : {}),
        ...(x.eventAmount !== undefined ? { eventAmount: x.eventAmount } : {}),
        ...(x.triggerLki ? { triggerLki: x.triggerLki } : {}),
      });
      // CR 603.4: an intervening "if" must be true when the event happens.
      const live = a.condition
        ? instances.filter((x) => fx.conditionHolds(W(), a.condition as fx.Condition, ctxOf(x)) !== false)
        : instances;
      if (live.length === 0) return;
      // T-193: targets of a reflexive trigger inside it are chosen later, when that trigger is put on the stack.
      const rslots = reflexiveSlots(data, face, [a]);
      const all = specsFor(data, face, a.text);
      const specs = all && rslots.size > 0 ? all.filter((sp) => !rslots.has(slotOf(sp.id))) : all;
      const manual = specs === null && hasTargets(a.effect);
      // CR 605.1b: no target, triggered by a mana ability, adds mana: resolved at once (CR 605.4a; T-182a).
      const manaAbility =
        opts.mana === true && !manual && !(specs && specs.length > 0) && addsManaOnly(a.effect);
      const tdOf = (x: Partial<TriggerData>): TriggerData => ({
        t172: 1,
        oracleId: data.oid,
        face,
        ability: index,
        ...x,
        ...(src.left ? { sourceLki: src.self } : {}),
        ...(onceKey ? { once: onceKey } : {}),
      });
      // CR 603.2d: the extra copies of a trigger whose doubler certainly applies are automated (T-195 did it for
      // mana triggers: Lotus Cobra under Traveling Chocobo); doublers that may not apply stay a reminder.
      // T-183b: any trigger whose doubler certainly applies gets its extra copies (Katara, the Fearless on an Ally,
      // Traveling Chocobo on a landfall trigger): the copies are the same trigger, put on the stack like it.
      const sure = !onceKey ? scoped.filter((c) => doublesCertainly(c, src, W, eventObj(), event)) : [];
      const maybe = scoped.filter((c) => !sure.includes(c));
      const copies = live.flatMap((x) => Array.from({ length: 1 + sure.length }, () => x)).slice(0, 20);
      for (const x of copies)
        out.push({
          controller: src.card.controller,
          source: src.card.id,
          name: src.card.face.name,
          text: a.text,
          oracleId: data.oid,
          ...(specs && specs.length > 0 ? { targets: specs } : {}),
          ...(manual ? {} : { data: tdOf(x) }),
          ...(manaAbility ? { manaAbility: true } : {}),
        });
      if (maybe.length > 0)
        out.push(
          reminder(
            src,
            data.oid,
            `${maybe.map((c) => `${c.name}: "${c.text}"`).join("; ")} — this may trigger an additional time; check it: ${a.text}`,
          ),
        );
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
          (!t.tapped || w.card.tapped) &&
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
        consider(src, { triggerObject: now, triggerPlayer: obj.controller, triggerLki: obj }, (t) =>
          ((t.kind === "Dies" && event.dies) ||
            t.kind === "LeavesBattlefield" ||
            // T-197, CR 701.21a: a sacrifice the engine made (by hand it's unknown: a reminder, see unhandled).
            (t.kind === "Sacrificed" && event.sacrificed === true)) &&
          subjectFits(W(), t.subject, src, obj, src.card.id === event.lki?.id, event)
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
      // A test's bare event (no declaration recorded): the attack it names is the declaration.
      const declared = g.combat?.attacks ?? [];
      const known = declared.some((a) => a.card === event.card);
      const attacks = known ? declared : [{ card: event.card, target: { player: event.defender } }];
      const attackerObj = (card: number): fx.WObject | null => {
        const a = locate(g.table, card);
        return a ? { ...wobject(g, a.card, "battlefield"), combat: "attacking" as const } : null;
      };
      /** T-183b (CR 508.1b): whom an attack goes at, from the trigger controller's side. */
      const atDefender = (target: AttackTargetChoice, d: fx.AttackDefender, you: string): boolean => {
        const player = "player" in target ? pid(target.player) : null;
        if (d === "player") return player !== null;
        if (d === "you") return player === you;
        if (d === "opponent") return player !== null && player !== you;
        const pw =
          "planeswalker" in target ? locate(g.table, target.planeswalker)?.card.controller : undefined;
        return player === you || (pw !== undefined && pid(pw) === you);
      };
      const mine = attacks.find((a) => a.card === event.card);
      for (const src of sources)
        consider(src, { triggerObject: obj.id, defendingPlayer: pid(event.defender) }, (t) => {
          const you = src.self.controller;
          if (t.kind === "YouAttack") {
            // CR 508.3: on the declaration (its first attacker's event), for the attacking player the trigger names.
            if (!(known ? first : true) || !relation(t.player ?? "you", you, pid(event.controller))) return 0;
            const fitting = attacks.filter((a) => {
              if (t.defender !== undefined && !atDefender(a.target, t.defender, you)) return false;
              if (t.with === undefined) return true;
              const o = attackerObj(a.card);
              return o !== null && fits(W(), t.with, o, src);
            });
            // CR 508.3e, 603.2c: "Whenever you attack a player" triggers once for each player attacked (the rulings
            // on Horizon Explorer, Soaring Lightbringer, Long-Range Sensor), "that player" being that player.
            if (t.defender === "player") {
              const players = [
                ...new Set(fitting.flatMap((a) => ("player" in a.target ? [pid(a.target.player)] : []))),
              ];
              return players.flatMap((p) => {
                const n = fitting.filter((a) => "player" in a.target && pid(a.target.player) === p).length;
                if (n < (t.min ?? 1)) return [];
                return [
                  {
                    defendingPlayer: p,
                    eventAmount: n,
                    ...(t.player === undefined ? { thatPlayer: p } : {}),
                  },
                ];
              });
            }
            // Once per declaration; "that much" / "that many" is the number of attackers it counts
            // (Amazing Alliance: "you attack with one or more legendary creatures, you gain that much life").
            return fitting.length >= (t.min ?? 1) ? [{ eventAmount: fitting.length }] : 0;
          }
          if (t.kind !== "Attacks") return 0;
          if (t.firstEachTurn && !firstTime) return 0;
          // CR 506.5: attacking alone: the only creature declared as an attacker.
          if (t.alone && attacks.length !== 1) return 0;
          if (t.others !== undefined && attacks.length - 1 < t.others) return 0;
          if (t.defender !== undefined && (!mine || !atDefender(mine.target, t.defender, you))) return 0;
          return subjectFits(W(), t.subject, src, obj, src.card.id === event.card) ? 1 : 0;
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
            // "one of your opponents" / "an opponent": the trigger controller's opponent (T-195), not the attacker's.
            if (t.to === "opponent" && victim === src.self.controller) return 0;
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
        // "from anywhere other than your hand": every zone but the hand. The engine casts from the hand, the
        // command zone and (T-193, airbended) exile; any other zone is recorded as "other": it can't tell (a reminder).
        if (t.from === "notHand" && from === "hand") return 0;
        if (t.from !== undefined && t.from !== "notHand") {
          if (from === "other" || from === undefined) return -1;
          // T-197: "from your hand" (Gale, Jodah …), "from your graveyard / library" (CR 601.2a).
          if (from !== t.from) return 0;
        }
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
          (t, a) => {
            if (
              t.kind !== "CountersPut" ||
              (t.counter !== undefined && t.counter !== event.counter) ||
              !subjectFits(W(), t.subject, src, obj, src.card.id === event.card)
            )
              return 0;
            // T-197: "Whenever you put …": only the counters its controller put; put by hand: who did is unknown.
            if (t.by === "you") {
              if (event.player === undefined) return -1;
              if (pid(event.player) !== src.self.controller) return 0;
            }
            return /\bone or more\b/i.test(a.text) ? 1 : event.amount;
          },
        );
      break;
    }
    case "graveyardLeaves": {
      // T-197, CR 603.2, 603.10a: "Whenever one or more [creature] cards leave your graveyard": the cards as they were
      // in the graveyard; once per event with "one or more", else once per card that fits (CR 603.2c).
      const owner = pid(event.player);
      const objs = event.cards.map((card) => wobject(g, card, "graveyard", 0));
      for (const src of sources)
        consider(src, { triggerPlayer: owner }, (t) => {
          if (t.kind !== "LeavesGraveyard" || !relation(t.whose, src.self.controller, owner)) return 0;
          const n = t.filter
            ? objs.filter((o) => fits(W(), t.filter as fx.Filter, o, src)).length
            : objs.length;
          return t.oneOrMore ? Math.min(n, 1) : n;
        });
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
