/**
 * Replacement and static effects around an automated event (T-172, CR 614-616).
 *
 * Rule: wrong automation is worse than manual. The doublers and "can't gain life" with clear semantics are
 * applied (tokens, counters, life gain, damage; CR 614.1a, 101.2); any other replacement or static ability on the
 * battlefield that could change what an effect is about to do (a Manual one such as Rest in Peace or Torpor Orb,
 * or a parsed one the runtime doesn't apply) is a hazard: the runtime opens a manual window for that event,
 * naming the card, instead of automating it.
 */
import * as fx from "../../rules/effects/index.ts";
import type { TableCard } from "../../table/types.ts";
import { cardData } from "../cards.ts";
import { battlefield, info, isLiving, pid, seatOf } from "../core.ts";
import type { GameState } from "../types.ts";
import { abilityActive, parsedAbilities } from "./world.ts";

type Mut<T> = { -readonly [K in keyof T]: Mut<T[K]> };

export interface Hazard {
  readonly name: string;
  readonly text: string;
}

interface OnField {
  readonly card: TableCard;
  readonly abilities: readonly fx.Ability[];
}

export function onField(g: GameState): OnField[] {
  const out: OnField[] = [];
  for (const card of battlefield(g.table)) {
    if (card.faceDown || !isLiving(g, card.controller)) continue;
    const data = cardData(g, card);
    // CR 717.2a: a Class's higher-level abilities only once it has that level (T-182a).
    if (data)
      out.push({
        card,
        abilities: parsedAbilities(data, info(g, card.id)?.face ?? 0).filter((a) =>
          abilityActive(g, card.id, a),
        ),
      });
  }
  return out;
}

type Modify = Extract<fx.Replacement, { kind: "Modify" }>;

function modifies(g: GameState, what: Modify["what"]): { card: TableCard; r: Modify; text: string }[] {
  const out: { card: TableCard; r: Modify; text: string }[] = [];
  for (const f of onField(g))
    for (const a of f.abilities)
      if (a.kind === "Replacement" && a.replacement.kind === "Modify" && a.replacement.what === what)
        out.push({ card: f.card, r: a.replacement, text: a.text });
  return out;
}

export interface Factor {
  readonly factor: number;
  readonly plus: number;
  /** A doubler and a "plus one" both apply: the affected player chooses their order (CR 616.1e). */
  readonly mixed: boolean;
}

const factorOf = (list: readonly Modify[]): Factor => {
  let factor = 1;
  let plus = 0;
  for (const r of list) {
    if (r.mode === "multiply") factor *= r.factor ?? 2;
    else plus += 1;
  }
  return { factor: Math.min(factor, 64), plus, mixed: factor > 1 && plus > 0 };
};

/** CR 614.1a: one token-creating event for `seat` (Doubling Season, Parallel Lives: "under your control"). */
export function tokenMod(g: GameState, seat: number): Factor {
  return factorOf(
    modifies(g, "tokens")
      .filter(({ card, r }) => r.controller !== "you" || card.controller === seat)
      .map((x) => x.r),
  );
}

/** CR 614.1a: counters put on `o` (Doubling Season, Hardened Scales), scoped by each doubler's own filter. */
export function counterMod(g: GameState, world: fx.EffectWorld, o: fx.WObject, counter: string): Factor {
  return factorOf(
    modifies(g, "counters")
      .filter(({ card, r }) => {
        if (r.counter !== undefined && r.counter !== counter) return false;
        if (!r.on) return true;
        const ctx: fx.EffectContext = { controller: pid(card.controller), source: String(card.id) };
        try {
          return fx.matchesFilter(world, { ...o, zone: r.on.zone }, r.on, ctx);
        } catch {
          return false;
        }
      })
      .map((x) => x.r),
  );
}

/** Which kinds of events an interpreter result contains. */
export function eventKinds(before: fx.EffectWorld, r: fx.EffectResult): Set<string> {
  const kinds = new Set<string>();
  for (const e of r.events) {
    if (e.kind === "ZoneChange") {
      kinds.add(`to:${e.to}`);
      if (e.from === "battlefield") kinds.add("leaves");
      if (e.from === "stack" && e.to === "graveyard" && e.cause === "counter") kinds.add("countered");
    } else if (e.kind === "Created") kinds.add("to:battlefield").add("tokens");
    else if (e.kind === "CountersPut") kinds.add("counters");
    else if (e.kind === "LifeGained") kinds.add("lifegain");
    else if (e.kind === "LifeLost") kinds.add("lifeloss");
    else if (e.kind === "Damage") kinds.add("damage");
    else if (e.kind === "Drew") kinds.add("draw");
  }
  for (const p of r.world.players) {
    const was = before.players.find((q) => q.id === p.id);
    if (was && p.life < was.life) kinds.add("lifeloss");
    for (const [k, n] of Object.entries(p.counters)) if (n > (was?.counters[k] ?? 0)) kinds.add("counters");
  }
  for (const id of r.world.battlefield) {
    const o = r.world.objects[id];
    const was = before.objects[id];
    if (o && was)
      for (const [k, n] of Object.entries(o.counters)) if (n > (was.counters[k] ?? 0)) kinds.add("counters");
  }
  return kinds;
}

/** Text patterns of replacement/static abilities that could change an event of each kind. */
const PATTERNS: readonly [string, RegExp, RegExp][] = [
  ["to:graveyard", /graveyard|\bdies?\b|\bdying\b/i, /would|instead|can't|don't|doesn't/i],
  ["leaves", /leaves? the battlefield|\bdies?\b|\bdying\b/i, /would|instead|can't|don't|doesn't/i],
  [
    "to:battlefield",
    /\benter|\bput onto the battlefield/i,
    /would|instead|tapped|can't|don't|doesn't|additional/i,
  ],
  ["to:exile", /\bexile/i, /would|instead/i],
  ["to:hand", /\bhand\b/i, /would|instead/i],
  ["to:library", /\blibrar/i, /would|instead/i],
  ["tokens", /\btokens?\b/i, /would|instead|twice|additional|can't/i],
  ["counters", /\bcounters?\b/i, /would|instead|twice|additional|plus one|can't/i],
  ["lifegain", /gain(?:s|ed)? life|gain .* life|life gain/i, /would|instead|can't|twice|double/i],
  ["lifeloss", /\blose(?:s)? life|life total/i, /would|instead|can't/i],
  ["damage", /\bdamage\b/i, /would|instead|prevent|double|triple|can't/i],
  ["draw", /\bdraws?\b/i, /would|instead|can't|skip/i],
  ["countered", /can't be countered/i, /./],
];

/** T-183b: the objects that entered the battlefield in an interpreter result, in its world. */
export interface Entered {
  readonly world: fx.EffectWorld;
  readonly ids: readonly string[];
}

/**
 * T-183b: a static about other permanents entering ("Lands you control enter untapped", "Each other creature you
 * control of the chosen type enters with an additional +1/+1 counter on it"): the filter of what it is about, null
 * when that can't be read. Undefined: not this shape (the static's own "~ enters tapped", "If … would enter …").
 */
export function enteringSubject(text: string): fx.Filter | null | undefined {
  const m = /^(?:each |all )?(.+?) enters? (?:the battlefield )?(?:tapped|untapped|with [^.]+)\.?$/i.exec(
    text.trim(),
  );
  if (!m || /^(?:~|if|as|when|whenever)\b/i.test(m[1] as string)) return undefined;
  const subject = m[1] as string;
  const f = fx.parseFilter(subject.charAt(0).toLowerCase() + subject.slice(1));
  return f !== null && f.zone === "battlefield" ? f : null;
}

/** Does an entered object fit an entering static of \`card\`? An unrecorded chosen type counts as any (in doubt, yes). */
function enteredFits(entered: Entered, f: fx.Filter, id: string, card: TableCard): boolean {
  const o = entered.world.objects[id];
  if (!o) return true;
  const source = String(card.id);
  const known = entered.world.objects[source]?.chosen !== undefined;
  const { chosenType: _t, chosenColour: _c, ...loose } = f;
  const filter = known ? f : loose;
  try {
    return fx.matchesFilter(entered.world, { ...o, zone: "battlefield" }, filter, {
      controller: pid(card.controller),
      source,
    });
  } catch {
    return true;
  }
}

/**
 * Abilities on the battlefield that could change these events and that the runtime doesn't apply. \`entered\`
 * (T-183b): what entered; a static about permanents entering is a hazard only when one of them fits it.
 */
export function hazards(
  g: GameState,
  kinds: ReadonlySet<string>,
  moved: ReadonlySet<string>,
  entered?: Entered,
): Hazard[] {
  if (kinds.size === 0) return [];
  const out: Hazard[] = [];
  for (const f of onField(g)) {
    for (const a of f.abilities) {
      // "If ~ would be put into a graveyard …, shuffle it instead": only when that card itself moves.
      if (a.kind === "Replacement" && a.replacement.kind === "ShuffleInsteadOfGraveyard") {
        if (moved.has(String(f.card.id)) && kinds.has("to:graveyard"))
          out.push({ name: f.card.face.name, text: a.text });
        continue;
      }
      const unapplied =
        (a.kind === "Replacement" &&
          !(
            a.replacement.kind === "Modify" ||
            a.replacement.kind === "EntersTapped" ||
            a.replacement.kind === "EntersWithCounters" ||
            a.replacement.kind === "ChooseAsEnters" ||
            a.replacement.kind === "EnterAsCopy" ||
            a.replacement.kind === "EntersTappedUnlessReveal" ||
            // T-183a: applied by the engine as each permanent enters (entering.ts).
            a.replacement.kind === "OthersEnterTapped"
          )) ||
        // T-183b: statics about triggering (doublers, Torpor Orb, Traveling Chocobo) change no event of the
        // resolution: the runtime weighs them as the event's triggers trigger (triggers.ts, CR 603.2d, 603.2e).
        (a.kind === "Static" &&
          ((a.effect.kind === "Manual" && !/\btrigger/i.test(a.text)) ||
            a.effect.kind === "CantBeCountered"));
      if (!unapplied) continue;
      const subject = entered && a.kind === "Static" ? enteringSubject(a.text) : undefined;
      if (entered && subject !== undefined) {
        // CR 614.12: it changes only what enters and fits it (Horizon Explorer: lands, not a Lander token).
        if (subject === null || entered.ids.some((id) => enteredFits(entered, subject, id, f.card)))
          out.push({ name: f.card.face.name, text: a.text });
        continue;
      }
      const hit = PATTERNS.some(([k, what, how]) => kinds.has(k) && what.test(a.text) && how.test(a.text));
      if (hit) out.push({ name: f.card.face.name, text: a.text });
    }
  }
  return out;
}

/**
 * Applies the clear life and damage modifiers to an interpreter result's world (CR 614.1a, 101.2): damage
 * multipliers from sources a player controls, "you gain twice that much life", "can't gain life". Returns the
 * adjusted world and hazards for combinations the runtime doesn't order (infect, wither, lifelink with a damage
 * multiplier; a "plus one" with a doubler).
 */
export function adjustLifeAndDamage(
  g: GameState,
  before: fx.EffectWorld,
  r: fx.EffectResult,
): { world: fx.EffectWorld; hazards: Hazard[] } {
  const damageMods = modifies(g, "damage");
  const gainMods = modifies(g, "lifeGain");
  const cant: { seat: number; who: "each" | "opponents"; name: string }[] = [];
  for (const f of onField(g))
    for (const a of f.abilities)
      if (a.kind === "Static" && a.condition === undefined && a.effect.kind === "CantGainLife")
        cant.push({ seat: f.card.controller, who: a.effect.who, name: f.card.face.name });
  const touchesDamage = damageMods.length > 0 && r.events.some((e) => e.kind === "Damage");
  const touchesGain =
    (gainMods.length > 0 || cant.length > 0) && r.events.some((e) => e.kind === "LifeGained");
  if (!touchesDamage && !touchesGain) return { world: r.world, hazards: [] };
  const world = JSON.parse(JSON.stringify(r.world)) as Mut<fx.EffectWorld>;
  const hazards: Hazard[] = [];
  const lookup = (id: string): fx.WObject | undefined => r.world.objects[id] ?? before.objects[id];
  if (touchesDamage) {
    for (const e of r.events) {
      if (e.kind !== "Damage") continue;
      const src = lookup(e.source);
      const srcController = src?.controller;
      const victimPlayer = world.players.find((p) => p.id === e.to);
      const victim = victimPlayer ? undefined : world.objects[e.to];
      const victimController = victimPlayer ? victimPlayer.id : victim?.controller;
      let factor = 1;
      for (const { card, r: m, text } of damageMods) {
        const mine = pid(card.controller);
        if (m.sources !== "any" && srcController !== mine) continue;
        if (m.to === "opponents" && (victimController === undefined || victimController === mine)) continue;
        if (
          m.on &&
          src &&
          !fx.matchesFilter(before, { ...src, zone: m.on.zone }, m.on, {
            controller: mine,
            source: String(card.id),
          })
        )
          continue;
        if (m.mode !== "multiply") {
          hazards.push({ name: card.face.name, text });
          continue;
        }
        factor *= m.factor ?? 2;
      }
      if (factor === 1) continue;
      const kws = src ? fx.keywordsOf(src) : [];
      if (kws.some((k) => k === "infect" || k === "wither" || k === "lifelink")) {
        hazards.push({
          name: src?.name ?? "A source",
          text: "infect, wither or lifelink with a damage multiplier",
        });
        continue;
      }
      const extra = e.amount * (factor - 1);
      if (victimPlayer) victimPlayer.life -= extra;
      else if (victim && victim.zone === "battlefield") {
        if (victim.types.includes("Creature")) victim.damage += extra;
        if (victim.types.includes("Planeswalker"))
          victim.counters.loyalty = Math.max(0, (victim.counters.loyalty ?? 0) - extra);
        if (victim.types.includes("Battle"))
          victim.counters.defense = Math.max(0, (victim.counters.defense ?? 0) - extra);
      }
    }
  }
  if (touchesGain) {
    for (const e of r.events) {
      if (e.kind !== "LifeGained") continue;
      const p = world.players.find((x) => x.id === e.player);
      if (!p) continue;
      const seat = seatOf(e.player);
      // CR 101.2: "can't" beats any effect that would make the player gain life.
      if (cant.some((c) => c.who === "each" || c.seat !== seat)) {
        p.life -= e.amount;
        continue;
      }
      let factor = 1;
      for (const { card, r: m, text } of gainMods) {
        // Boon Reflection: "If you would gain life" (the doubler's controller).
        if (!/\byou would gain\b/i.test(text)) {
          hazards.push({ name: card.face.name, text });
          continue;
        }
        if (card.controller !== seat) continue;
        if (m.mode !== "multiply") {
          hazards.push({ name: card.face.name, text });
          continue;
        }
        factor *= m.factor ?? 2;
      }
      p.life += e.amount * (factor - 1);
    }
  }
  return { world: world as fx.EffectWorld, hazards };
}
