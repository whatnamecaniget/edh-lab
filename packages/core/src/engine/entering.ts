/**
 * T-183a: a permanent's own entering replacements (CR 614.1c-d, 614.12), applied by the engine as it enters,
 * with no manual window: "enters tapped" with or without a condition ("unless you control a basic land", "if you
 * control two or more other lands", fast, slow, battle, bond, check and Town lands), "enters with N counters",
 * and the real choices asked as prompts (CR 614.12a): pay 2 life (shock lands), reveal a card from your hand
 * (snarls) or behold one (CR 701.4a), choose a colour, creature, card or basic land type, or a player.
 *
 * Conditions are checked against the game as it was before the permanent entered (CR 614.12): "other lands" and
 * "a basic land" never count the entering land itself. A condition the reader can't judge, a copy or a control
 * change ("enters as a copy", "You control enchanted creature") is left to its controller in the old "enter"
 * manual window. The permanent's "enters" event is held back while a prompt is open, so "enters tapped" and
 * "enters untapped" triggers (Amulet of Vigor) see the answer.
 */
import type { CompactCard } from "../card.ts";
import { parseTypeLine } from "../card-helpers.ts";
import * as fx from "../rules/effects/index.ts";
import { CREATURE_TYPES } from "../rules/effects/subtypes.ts";
import { cardData, selfLines } from "./cards.ts";
import {
  battlefield,
  type Ctx,
  emit,
  info,
  isLiving,
  locate,
  pid,
  refuse,
  seatName,
  setInfo,
  tbl,
} from "./core.ts";
import { counterMod, hazards } from "./effects/replacements.ts";
import { abilityActive, parsedAbilities, toWorld } from "./effects/world.ts";
import { fireTriggers } from "./flow.ts";
import type { DecisionDraft } from "./runtime.ts";
import type { ChosenAsEntered, EffectAnswer, EnteringMark, StackDetail } from "./types.ts";

type Rep<K extends fx.Replacement["kind"]> = Extract<fx.Replacement, { kind: K }>;

interface Part<K extends fx.Replacement["kind"]> {
  readonly r: Rep<K>;
  readonly text: string;
}

/** A permanent face's entering replacements, as the engine applies them. */
export interface EnteringParts {
  /** "Enters tapped" always, unless a condition holds, or if a condition holds (no choice). */
  readonly tapped: readonly Part<"EntersTapped">[];
  /** "You may pay 2 life. If you don't, it enters tapped." */
  readonly pay: readonly Part<"EntersTapped">[];
  readonly reveal: readonly Part<"EntersTappedUnlessReveal">[];
  readonly choose: readonly Part<"ChooseAsEnters">[];
  readonly counters: readonly Part<"EntersWithCounters">[];
  /** Entering text the engine leaves to the players (a manual "enter" window). */
  readonly manual: readonly string[];
}

const SELF =
  /\bthis (?:land|creature|artifact|enchantment|permanent|vehicle|equipment|aura|saga|spacecraft|planeswalker|battle|card|room|siege)\b/g;

/** One line or ability text, compared loosely ("This land" and the card's name are both "~"). */
function same(s: string): string {
  return s
    .replace(/\([^)]*\)/g, "")
    .toLowerCase()
    .replace(SELF, "~")
    .replace(/[\s.]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lines the old reading treats as entering replacements ("enters tapped …", "As ~ enters", "enters with"). */
function enteringLines(card: CompactCard, face: number): string[] {
  const out: string[] = [];
  for (const l of selfLines(card, face)) {
    const t = l.toLowerCase().replace(SELF, "~");
    if (
      /^(?:~|this [a-z]+(?: [a-z]+)?) enters (?:the battlefield )?tapped\b/.test(t) ||
      /^(?:~|this [a-z]+(?: [a-z]+)?) enters with\b/.test(t) ||
      /^as (?:~|this [a-z]+(?: [a-z]+)?) enters\b/.test(t) ||
      /^if .+, (?:~|this [a-z]+) enters tapped\b/.test(t) ||
      /\benters? as a copy of\b/.test(t) ||
      /^you control enchanted\b/.test(t)
    )
      out.push(l);
  }
  return out;
}

const READABLE_AMOUNTS = new Set([
  "X",
  "Count",
  "Devotion",
  "GreatestPower",
  "Total",
  "CountersAmong",
  "ManaSpent",
]);

/** The face's entering replacements; null when it has none the engine applies (the old reading stays). */
export function enteringParts(card: CompactCard, face: number): EnteringParts | null {
  const tapped: Part<"EntersTapped">[] = [];
  const pay: Part<"EntersTapped">[] = [];
  const reveal: Part<"EntersTappedUnlessReveal">[] = [];
  const choose: Part<"ChooseAsEnters">[] = [];
  const counters: Part<"EntersWithCounters">[] = [];
  const manual: string[] = [];
  const handled: string[] = [];
  for (const a of parsedAbilities(card, face)) {
    if (a.kind !== "Replacement") continue;
    const r = a.replacement;
    const text = a.text;
    if (r.kind === "EntersTapped") (r.unlessPay ? pay : tapped).push({ r, text });
    else if (r.kind === "EntersTappedUnlessReveal") reveal.push({ r, text });
    else if (r.kind === "ChooseAsEnters") choose.push({ r, text });
    else if (r.kind === "EntersWithCounters") {
      const amount = r.amount;
      if (typeof amount !== "number" && !READABLE_AMOUNTS.has(amount.kind)) {
        manual.push(text);
        continue;
      }
      counters.push({ r, text });
    } else continue;
    handled.push(same(text));
  }
  if (tapped.length + pay.length + reveal.length + choose.length + counters.length === 0) return null;
  // Every entering line the old reading saw is either applied here or goes to the players.
  for (const l of enteringLines(card, face)) {
    const s = same(l);
    if (handled.some((h) => h === s || h.includes(s) || s.includes(h))) continue;
    if (!manual.includes(l)) manual.push(l);
  }
  return { tapped, pay, reveal, choose, counters, manual };
}

type Ask =
  | { readonly kind: "choose"; readonly part: Part<"ChooseAsEnters"> }
  | { readonly kind: "pay"; readonly part: Part<"EntersTapped"> }
  | { readonly kind: "reveal"; readonly part: Part<"EntersTappedUnlessReveal"> };

/** The choices in the order they are asked: the choices first, then whether it enters tapped. */
function asksOf(p: EnteringParts): Ask[] {
  return [
    ...p.choose.map((part): Ask => ({ kind: "choose", part })),
    ...p.pay.map((part): Ask => ({ kind: "pay", part })),
    ...p.reveal.map((part): Ask => ({ kind: "reveal", part })),
  ];
}

/**
 * CR 614.12: the game as it was before the permanent entered (it is in no zone's list; its object stays). The
 * permanents entering with it at the same time (`together`: Skyshroud Claim's two Forests) are left out too.
 */
function worldBefore(c: Ctx, id: number, together: readonly number[] = []): fx.EffectWorld {
  const w = toWorld(c.g);
  const out = new Set([id, ...together].map(String));
  return { ...w, battlefield: w.battlefield.filter((x) => !out.has(x)) };
}

const COLOURS: readonly (readonly [string, string])[] = [
  ["W", "White"],
  ["U", "Blue"],
  ["B", "Black"],
  ["R", "Red"],
  ["G", "Green"],
];
const BASIC_TYPES = ["Plains", "Island", "Swamp", "Mountain", "Forest"];
const CARD_TYPES = [
  "Artifact",
  "Battle",
  "Creature",
  "Enchantment",
  "Instant",
  "Kindred",
  "Land",
  "Planeswalker",
  "Sorcery",
];

/** Every creature type (CR 205.3m): the ones on this game's cards first, most common first, then the rest. */
function creatureTypes(c: Ctx): string[] {
  const n = new Map<string, number>();
  for (const card of Object.values(c.g.cards)) {
    for (const half of card.type.split(" // ")) {
      const t = parseTypeLine(half);
      if (!t.types.includes("Creature") && !t.types.includes("Kindred")) continue;
      for (const s of t.subtypes) if (CREATURE_TYPES.has(s)) n.set(s, (n.get(s) ?? 0) + 1);
    }
  }
  const seen = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s]) => s);
  return [...seen, ...[...CREATURE_TYPES].filter((t) => !n.has(t)).sort()];
}

/** The options of a choice: what is shown and what is stored. */
function optionsOf(c: Ctx, r: Rep<"ChooseAsEnters">, controller: number): { label: string; value: string }[] {
  switch (r.choice) {
    case "colour":
      return COLOURS.filter(([l]) => l !== r.except).map(([value, label]) => ({ label, value }));
    case "basicLandType":
      return BASIC_TYPES.map((t) => ({ label: t, value: t }));
    case "cardType":
      return (r.options ?? CARD_TYPES).map((t) => ({ label: t, value: t }));
    case "creatureType":
      return creatureTypes(c).map((t) => ({ label: t, value: t }));
    case "player":
    case "opponent":
      return c.g.table.players
        .filter((p) => isLiving(c.g, p.seat) && (r.choice === "player" || p.seat !== controller))
        .map((p) => ({ label: seatName(c.g, p.seat), value: String(p.seat) }));
  }
}

const KEY: Readonly<Record<Rep<"ChooseAsEnters">["choice"], keyof ChosenAsEntered>> = {
  colour: "colour",
  basicLandType: "basicLandType",
  cardType: "cardType",
  creatureType: "creatureType",
  player: "player",
  opponent: "player",
};

const WHAT: Readonly<Record<Rep<"ChooseAsEnters">["choice"], string>> = {
  colour: "a color",
  basicLandType: "a basic land type",
  cardType: "a card type",
  creatureType: "a creature type",
  player: "a player",
  opponent: "an opponent",
};

function lifeOf(cost: fx.Cost | undefined): number | null {
  const parts = cost?.parts ?? [];
  const life = parts.find((x) => x.kind === "PayLife");
  if (cost?.mana !== "" || cost.tap || parts.length !== 1 || life?.kind !== "PayLife") return null;
  return typeof life.amount === "number" ? life.amount : null;
}

function nameOf(c: Ctx, id: number): string {
  return locate(c.g.table, id)?.card.face.name ?? "The permanent";
}

function enterTapped(c: Ctx, id: number, controller: number, why: string): void {
  const w = locate(c.g.table, id);
  if (w?.zone !== "battlefield" || w.card.tapped) return;
  // CR 603.2e: entering tapped isn't becoming tapped.
  tbl(c, { type: "tap", cards: [id], tapped: true }, controller, { entering: true });
  emit(c, "enters", `${w.card.face.name} enters tapped${why}.`, { seat: controller, cr: "614.1d" });
}

/**
 * Applies a permanent's entering replacements as it enters (CR 614.12). Returns null when the face has none the
 * engine applies (the caller keeps the old reading), otherwise whether the "enters" event is held back for a
 * prompt (the caller doesn't fire it; the last answer does). Manual leftovers and the first prompt go to `out`.
 */
export function applyEntering(
  c: Ctx,
  id: number,
  controller: number,
  face: number,
  out: DecisionDraft[],
  opts: {
    readonly d?: StackDetail | undefined;
    readonly land: boolean;
    /** Permanents put onto the battlefield at the same time as this one (CR 614.12: they don't count). */
    readonly together?: readonly number[] | undefined;
  },
): { readonly held: boolean } | null {
  const w = locate(c.g.table, id);
  if (w?.zone !== "battlefield" || w.card.faceDown) return null;
  const data = cardData(c.g, w.card);
  if (!data) return null;
  const parts = enteringParts(data, face);
  if (!parts) return null;
  const name = w.card.face.name;
  const manual = [...parts.manual];
  const together = (opts.together ?? []).filter((x) => x !== id);
  const world = worldBefore(c, id, together);
  const ctx: fx.EffectContext = {
    controller: pid(controller),
    source: String(id),
    ...(opts.d?.x !== undefined ? { x: opts.d.x } : {}),
  };
  // CR 614.1d, 614.12: "enters tapped", with its condition checked as it enters.
  let tap = false;
  let judged = false;
  for (const { r, text } of parts.tapped) {
    const cond = r.unless ?? r.when;
    if (!cond) {
      tap = true;
      continue;
    }
    const ok = fx.conditionHolds(world, cond, ctx);
    if (ok === null) {
      manual.push(text);
      continue;
    }
    judged = true;
    if (r.unless ? !ok : ok) tap = true;
  }
  if (tap) enterTapped(c, id, controller, "");
  else if (judged) emit(c, "enters", `${name} enters untapped.`, { seat: controller, cr: "614.12" });
  // CR 614.1c, 122.6: entering with counters is counters being put on it (doublers apply, Hardened Scales).
  for (const { r, text } of parts.counters) {
    if (r.condition) {
      const ok = fx.conditionHolds(world, r.condition, { ...ctx, kicked: (opts.d?.kicked ?? 0) > 0 });
      if (ok === null) {
        manual.push(text);
        continue;
      }
      if (!ok) continue;
    }
    const n =
      typeof r.amount === "number"
        ? r.amount
        : r.amount.kind === "X"
          ? (opts.d?.x ?? null)
          : fx.amountValue(world, r.amount, ctx);
    if (n === null || hazards(c.g, new Set(["counters"]), new Set()).length > 0) {
      manual.push(text);
      continue;
    }
    const now = toWorld(c.g);
    const obj = now.objects[String(id)];
    const f = obj ? counterMod(c.g, now, obj, r.counter) : { factor: 1, plus: 0, mixed: false };
    if (f.mixed) {
      manual.push(text);
      continue;
    }
    const total = n > 0 ? n * f.factor + f.plus : 0;
    if (total <= 0) continue;
    // The table action raises the counters event (CR 122.6; 122.6a: the controller puts them); T-197: it was also
    // fired here a second time.
    tbl(c, { type: "counter", target: { card: id }, kind: r.counter, delta: total }, controller);
    emit(c, "enters", `${name} enters with ${total} ${r.counter} counter${total === 1 ? "" : "s"}.`, {
      seat: controller,
      cr: "614.1c",
    });
  }
  if (manual.length > 0) out.push(manualDraft(c, id, controller, manual.join(" ")));
  // The caller fires the "enters" event unless a prompt holds it back.
  const mark: EnteringMark = {
    card: id,
    step: 0,
    land: opts.land,
    held: true,
    ...(together.length > 0 ? { together } : {}),
  };
  const held = nextAsk(c, mark, controller, parts, out, false);
  return { held };
}

/**
 * Puts the next prompt from `mark.step` on into `out` and returns true; false when none is left (then a held
 * "enters" event fires when `fire`).
 */
function nextAsk(
  c: Ctx,
  mark: EnteringMark,
  controller: number,
  parts: EnteringParts,
  out: DecisionDraft[],
  fire: boolean,
): boolean {
  const asks = asksOf(parts);
  for (let step = mark.step; step < asks.length; step++) {
    const ask = asks[step] as Ask;
    const w = locate(c.g.table, mark.card);
    if (w?.zone !== "battlefield") break;
    const name = w.card.face.name;
    const here: EnteringMark = { ...mark, step };
    if (ask.kind === "choose") {
      const options = optionsOf(c, ask.part.r, controller);
      if (options.length === 0) continue;
      out.push({
        kind: "effect",
        seat: controller,
        cr: "614.12",
        title: `${name}: choose ${WHAT[ask.part.r.choice]}`,
        prompt: {
          type: "modes",
          text: `As ${name} enters, choose ${WHAT[ask.part.r.choice]}.`,
          options: options.map((o) => o.label),
          min: 1,
          max: 1,
        },
        entering: here,
      });
      return true;
    }
    // An entering-tapped choice is moot once it enters tapped anyway.
    if (w.card.tapped) continue;
    if (ask.kind === "pay") {
      const life = lifeOf(ask.part.r.unlessPay);
      if (life === null) {
        out.push(manualDraft(c, mark.card, controller, ask.part.text));
        continue;
      }
      // CR 119.4: a player can pay life only if their life total is at least the amount.
      if ((c.g.table.players[controller]?.life ?? 0) < life) {
        enterTapped(c, mark.card, controller, ` (${seatName(c.g, controller)} can't pay ${life} life)`);
        continue;
      }
      out.push({
        kind: "effect",
        seat: controller,
        cr: "614.12a",
        title: `${name}: pay ${life} life?`,
        prompt: {
          type: "pay",
          text: `Pay ${life} life? If you don't, ${name} enters tapped.`,
          cost: `${life} life`,
          payable: true,
        },
        entering: here,
      });
      return true;
    }
    const r = ask.part.r;
    const ctx: fx.EffectContext = { controller: pid(controller), source: String(mark.card) };
    const before = worldBefore(c, mark.card, mark.together);
    if (r.orControl && controls(before, r.orControl, ctx)) {
      emit(c, "enters", `${name} enters untapped.`, { seat: controller, cr: "614.12" });
      continue;
    }
    const candidates = revealable(c, mark.card, controller, r.reveal);
    if (candidates.length === 0) {
      enterTapped(c, mark.card, controller, ` (${seatName(c.g, controller)} has nothing to reveal)`);
      continue;
    }
    out.push({
      kind: "effect",
      seat: controller,
      cr: "614.12a",
      title: `${name}: reveal a card?`,
      prompt: {
        type: "choose",
        text: `You may reveal ${r.reveal.text ?? "a card"} from your hand. If you don't, ${name} enters tapped.`,
        candidates,
        min: 0,
        max: 1,
        purpose: "Reveal",
      },
      entering: here,
    });
    return true;
  }
  if (fire && mark.held) {
    const w = locate(c.g.table, mark.card);
    if (w?.zone === "battlefield")
      fireTriggers(c, { kind: "enters", card: mark.card, controller, land: mark.land });
  }
  return false;
}

function controls(world: fx.EffectWorld, f: fx.Filter, ctx: fx.EffectContext): boolean {
  return (
    fx.conditionHolds(world, { kind: "YouControl", filter: f, count: { op: ">=", value: 1 } }, ctx) === true
  );
}

/** Cards in the controller's hand that match the reveal filter ("a Forest or Island card"). */
function revealable(c: Ctx, id: number, controller: number, f: fx.Filter): number[] {
  const world = toWorld(c.g);
  const ctx: fx.EffectContext = { controller: pid(controller), source: String(id) };
  return (c.g.table.players[controller]?.zones.hand ?? [])
    .filter((card) => {
      const o = world.objects[String(card.id)];
      return o !== undefined && fx.matchesFilter(world, o, f, ctx);
    })
    .map((card) => card.id);
}

function manualDraft(c: Ctx, id: number, controller: number, text: string): DecisionDraft {
  const name = nameOf(c, id);
  return {
    kind: "manual",
    seat: controller,
    reason: "enter",
    cr: "614.12",
    title: `${name} enters`,
    text,
    card: { id, name },
  };
}

/**
 * A seat answered an entering prompt (CR 614.12a): the choice is recorded, 2 life paid or the land tapped, the
 * revealed card shown; then the next prompt, or the held "enters" event fires.
 */
export function answerEntering(c: Ctx, mark: EnteringMark, seat: number, a: EffectAnswer): DecisionDraft[] {
  const w = locate(c.g.table, mark.card);
  if (w?.zone !== "battlefield") return [];
  const data = cardData(c.g, w.card);
  const parts = data ? enteringParts(data, info(c.g, mark.card)?.face ?? 0) : null;
  const ask = parts ? asksOf(parts)[mark.step] : undefined;
  if (!parts || !ask) return [];
  const name = w.card.face.name;
  const controller = w.card.controller;
  if (ask.kind === "choose") {
    const options = optionsOf(c, ask.part.r, controller);
    const i = a.modes?.[0];
    const picked = i === undefined || (a.modes?.length ?? 0) !== 1 ? undefined : options[i];
    if (!picked) refuse("decision", "Choose one of the options.", "614.12");
    const key = KEY[ask.part.r.choice];
    const value = key === "player" ? Number(picked.value) : picked.value;
    setInfo(c, mark.card, { chosen: { ...(info(c.g, mark.card)?.chosen ?? {}), [key]: value } });
    emit(c, "choose", `${seatName(c.g, seat)} chooses ${picked.label} for ${name}.`, { seat, cr: "614.12" });
  } else if (ask.kind === "pay") {
    if (a.yes === undefined) refuse("decision", "Answer yes or no.", "614.12a");
    const life = lifeOf(ask.part.r.unlessPay) ?? 0;
    if (a.yes) {
      if ((c.g.table.players[seat]?.life ?? 0) < life) refuse("cost", `You can't pay ${life} life.`, "119.4");
      tbl(c, { type: "life", player: seat, delta: -life }, seat);
      emit(c, "pay", `${seatName(c.g, seat)} pays ${life} life: ${name} enters untapped.`, {
        seat,
        cr: "119.4",
      });
      fireTriggers(c, { kind: "life", player: seat, delta: -life });
    } else enterTapped(c, mark.card, controller, "");
  } else {
    const chosen = a.chosen ?? [];
    const candidates = revealable(c, mark.card, controller, ask.part.r.reveal);
    if (chosen.length > 1 || !chosen.every((x) => candidates.includes(x)))
      refuse("decision", "Reveal at most one of the listed cards.", "701.20a");
    const shown = chosen[0] === undefined ? undefined : locate(c.g.table, chosen[0]);
    if (shown)
      emit(c, "reveal", `${seatName(c.g, seat)} reveals ${shown.card.face.name}: ${name} enters untapped.`, {
        seat,
        cr: "701.20a",
      });
    else enterTapped(c, mark.card, controller, "");
  }
  const out: DecisionDraft[] = [];
  nextAsk(c, { ...mark, step: mark.step + 1 }, controller, parts, out, true);
  return out;
}

/**
 * CR 614.1d, 614.12: other permanents' "Creatures your opponents control enter tapped" (Authority of the Consuls,
 * Blind Obedience, Thalia, Heretic Cathar) apply to a permanent as it enters: it is judged as it would exist on the
 * battlefield, under its controller. Taps it (entering tapped isn't becoming tapped, CR 603.2e).
 */
export function othersEnterTapped(c: Ctx, id: number, controller: number): void {
  const w = locate(c.g.table, id);
  if (w?.zone !== "battlefield" || w.card.tapped) return;
  let world: fx.EffectWorld | null = null;
  for (const src of battlefield(c.g.table)) {
    if (src.id === id || src.faceDown || !isLiving(c.g, src.controller)) continue;
    const data = cardData(c.g, src);
    if (!data) continue;
    for (const a of parsedAbilities(data, info(c.g, src.id)?.face ?? 0)) {
      if (
        a.kind !== "Replacement" ||
        a.replacement.kind !== "OthersEnterTapped" ||
        !abilityActive(c.g, src.id, a)
      )
        continue;
      world ??= toWorld(c.g);
      const o = world.objects[String(id)];
      if (!o) return;
      const ctx: fx.EffectContext = { controller: pid(src.controller), source: String(src.id) };
      const r = a.replacement;
      if (![r.filter, ...(r.or ?? [])].some((f) => fx.matchesFilter(world as fx.EffectWorld, o, f, ctx)))
        continue;
      enterTapped(c, id, controller, ` (${src.face.name})`);
      return;
    }
  }
}

/** Whether a face's entering text is all applied by the engine (no manual window), for reports and tests. */
export function enteringAutomated(card: CompactCard, face: number): boolean {
  const p = enteringParts(card, face);
  return p !== null && p.manual.length === 0;
}
