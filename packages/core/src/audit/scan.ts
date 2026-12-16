/**
 * The card scan (T-196a): the effects parser over every card. Per card and ability: parsed or Manual; Manual
 * phrases grouped by shape; triggered abilities that reach the runtime's fallbacks (engine/effects/triggers.ts:
 * an unparsed condition matched by its words, a parsed kind the engine has no event for, a kind that never
 * triggers); all of it weighted by how much the cards are played (EDHREC).
 */
import type { CompactCard } from "../card.ts";
import { foldPhrase } from "../rules/effects/coverage.ts";
import * as fx from "../rules/effects/index.ts";

/** How a triggered ability meets the runtime. */
export type TriggerRoute =
  /** A parsed kind the runtime triggers from an engine event. */
  | "event"
  /** The condition wasn't parsed: the runtime matches the event by words (manualMatch) and makes a reminder. */
  | "words"
  /** A parsed kind without an engine event: a reminder when an event plausibly matches (unhandled). */
  | "reminder"
  /** A parsed kind the runtime never triggers and never reminds of. */
  | "never"
  /** Saga chapters: the engine's own lore-counter window. */
  | "engine";

const EVENT: ReadonlySet<string> = new Set([
  "EntersBattlefield",
  "Dies",
  "LeavesBattlefield",
  "Attacks",
  "YouAttack",
  "DealsDamage",
  "Step",
  "Cast",
  "Draws",
  "Blocks",
  "BecomesBlocked",
  "GainLife",
  "LosesLife",
  "Discards",
  "Searches",
  "BecomesTapped",
  "BecomesUntapped",
  "TappedForMana",
  "CountersPut",
  "ClassLevel",
]);
const REMINDER: ReadonlySet<string> = new Set([
  "Sacrificed",
  "PutIntoGraveyard",
  "TokensCreated",
  "PlaysLand",
  "BecomesTarget",
  "DealtDamage",
  "Cycled",
]);

export function routeOf(t: fx.Trigger): TriggerRoute {
  if (t.kind === "Manual") return "words";
  if (t.kind === "Chapter") return "engine";
  if (REMINDER.has(t.kind)) return "reminder";
  if (!EVENT.has(t.kind)) return "never";
  // Shapes of handled kinds the runtime skips (engine/effects/triggers.ts).
  if (
    t.kind === "DealsDamage" &&
    (t.to === "creature" || (t.subject.kind === "Filter" && t.subject.oneOrMore))
  )
    return "never";
  if (t.kind === "Draws" && t.nth !== undefined) return "never";
  if (t.kind === "Step" && !["Upkeep", "Draw", "BeginningOfCombat", "End"].includes(t.step)) return "never";
  return "event";
}

export interface ScanAbility {
  readonly kind: fx.Ability["kind"];
  /** Some part of it is Manual. */
  readonly manual: boolean;
  /** Triggered abilities: the worst route of its conditions, and the trigger kinds. */
  readonly route?: TriggerRoute;
  readonly trigger?: string;
  readonly text: string;
}

export interface ScanCard {
  readonly name: string;
  readonly oid: string;
  readonly legal: boolean;
  readonly rank: number | null;
  /** Estimated decks that play it (see deckWeights); 0 when unknown. */
  readonly decks: number;
  readonly abilities: readonly ScanAbility[];
  /** Folded Manual phrases (digits as N, mana symbols as {M}). */
  readonly manual: readonly string[];
  readonly failed?: boolean;
}

const WORST: readonly TriggerRoute[] = ["words", "never", "reminder", "engine", "event"];

export function scanCard(card: CompactCard, decks = 0): ScanCard {
  const base = {
    name: card.name,
    oid: card.oid,
    legal: card.leg.commander === "legal",
    rank: typeof card.rank === "number" ? card.rank : null,
    decks,
  };
  let parsed: fx.ParsedCard;
  try {
    parsed = fx.parseCard(card);
  } catch {
    return { ...base, abilities: [], manual: [], failed: true };
  }
  const abilities: ScanAbility[] = [];
  for (const face of parsed.faces)
    for (const a of face.abilities) {
      const manual = JSON.stringify(a).includes('"kind":"Manual"');
      const text = "text" in a && typeof a.text === "string" ? a.text : "";
      if (a.kind !== "Triggered") {
        abilities.push({ kind: a.kind, manual, text });
        continue;
      }
      const triggers = a.trigger.kind === "AnyOf" ? a.trigger.triggers : [a.trigger];
      const routes = triggers.map(routeOf);
      const route = WORST.find((r) => routes.includes(r)) ?? "event";
      abilities.push({ kind: a.kind, manual, route, trigger: triggers.map((t) => t.kind).join("+"), text });
    }
  return { ...base, abilities, manual: parsed.manual.map(foldPhrase) };
}

/**
 * Estimated number of decks playing each card: over EDHREC's most-played commanders, decks of the commander
 * times the share of them that play the card (edhrec.json on the data branch).
 */
export function deckWeights(edhrec: unknown): Map<string, number> {
  const out = new Map<string, number>();
  const commanders = (edhrec as { commanders?: unknown } | null)?.commanders;
  if (!commanders || typeof commanders !== "object") return out;
  const list = Array.isArray(commanders) ? commanders : Object.entries(commanders);
  for (const entry of list as [string, { deckCount?: number; cards?: [string, number, number][] }][]) {
    const c = entry[1];
    if (!c || typeof c.deckCount !== "number" || !Array.isArray(c.cards)) continue;
    out.set(entry[0], (out.get(entry[0]) ?? 0) + c.deckCount);
    for (const [oid, percent] of c.cards)
      out.set(oid, (out.get(oid) ?? 0) + Math.round((c.deckCount * percent) / 100));
  }
  return out;
}

export interface Share {
  readonly cards: number;
  /** Cards with no Manual part. */
  readonly full: number;
  /** Per cent of cards, one decimal. */
  readonly percent: number;
}

export interface FallbackEntry {
  readonly name: string;
  readonly oid: string;
  readonly rank: number | null;
  readonly decks: number;
  readonly route: TriggerRoute;
  readonly trigger: string;
  readonly text: string;
}

export interface ScanSummary {
  readonly cards: number;
  readonly commanderLegal: number;
  readonly parseFailures: number;
  /** Commander-legal cards by EDHREC rank: top 100, 500, 1000, 3000, 10000, all. */
  readonly tiers: Readonly<Record<string, Share>>;
  /** Share of card slots in real decks filled by fully parsed cards (cards weighted by decks). */
  readonly weightedPercent: number;
  readonly abilities: Readonly<Record<string, { total: number; manual: number }>>;
  /** Triggered abilities of commander-legal cards by route. */
  readonly routes: Readonly<Record<TriggerRoute, { abilities: number; cards: number; decks: number }>>;
  readonly triggerKinds: Readonly<Record<string, number>>;
  /** Manual phrases of commander-legal cards, most deck-weighted first. */
  readonly shapes: readonly { phrase: string; cards: number; decks: number; example: string }[];
  /** Commander-legal cards with a triggered ability on a fallback route, most played first. */
  readonly fallback: readonly FallbackEntry[];
}

const pct = (a: number, b: number): number => (b === 0 ? 0 : Math.round((1000 * a) / b) / 10);

export function summarise(cards: readonly ScanCard[], shapes = 200): ScanSummary {
  const legal = cards.filter((c) => c.legal);
  const ranked = legal.filter((c) => c.rank !== null).sort((a, b) => (a.rank as number) - (b.rank as number));
  const full = (c: ScanCard): boolean =>
    !c.failed && c.manual.length === 0 && !c.abilities.some((a) => a.manual);
  const tiers: Record<string, Share> = {};
  for (const n of [100, 500, 1000, 3000, 10000]) {
    const top = ranked.slice(0, n);
    const f = top.filter(full).length;
    tiers[`top${n}`] = { cards: top.length, full: f, percent: pct(f, top.length) };
  }
  const allFull = legal.filter(full).length;
  tiers.all = { cards: legal.length, full: allFull, percent: pct(allFull, legal.length) };
  let slots = 0;
  let fullSlots = 0;
  const abilities: Record<string, { total: number; manual: number }> = {};
  const routes: Record<TriggerRoute, { abilities: number; cards: number; decks: number }> = {
    event: { abilities: 0, cards: 0, decks: 0 },
    words: { abilities: 0, cards: 0, decks: 0 },
    reminder: { abilities: 0, cards: 0, decks: 0 },
    never: { abilities: 0, cards: 0, decks: 0 },
    engine: { abilities: 0, cards: 0, decks: 0 },
  };
  const triggerKinds: Record<string, number> = {};
  const byPhrase = new Map<string, { cards: number; decks: number; example: string; best: number }>();
  const fallback: FallbackEntry[] = [];
  for (const c of legal) {
    slots += c.decks;
    if (full(c)) fullSlots += c.decks;
    const seen = new Set<TriggerRoute>();
    for (const a of c.abilities) {
      const k = abilities[a.kind] ?? { total: 0, manual: 0 };
      abilities[a.kind] = k;
      k.total++;
      if (a.manual) k.manual++;
      if (!a.route) continue;
      routes[a.route].abilities++;
      for (const t of (a.trigger ?? "").split("+")) triggerKinds[t] = (triggerKinds[t] ?? 0) + 1;
      if (!seen.has(a.route)) {
        seen.add(a.route);
        routes[a.route].cards++;
        routes[a.route].decks += c.decks;
      }
      if (a.route === "words" || a.route === "reminder" || a.route === "never")
        fallback.push({
          name: c.name,
          oid: c.oid,
          rank: c.rank,
          decks: c.decks,
          route: a.route,
          trigger: a.trigger ?? "",
          text: a.text,
        });
    }
    for (const phrase of new Set(c.manual)) {
      const p = byPhrase.get(phrase);
      if (!p) byPhrase.set(phrase, { cards: 1, decks: c.decks, example: c.name, best: c.decks });
      else {
        p.cards++;
        p.decks += c.decks;
        if (c.decks > p.best) {
          p.best = c.decks;
          p.example = c.name;
        }
      }
    }
  }
  const order = (
    a: { decks: number; rank?: number | null },
    b: { decks: number; rank?: number | null },
  ): number => b.decks - a.decks || (a.rank ?? 1e9) - (b.rank ?? 1e9);
  return {
    cards: cards.length,
    commanderLegal: legal.length,
    parseFailures: cards.filter((c) => c.failed).length,
    tiers,
    weightedPercent: pct(fullSlots, slots),
    abilities,
    routes,
    triggerKinds,
    shapes: [...byPhrase.entries()]
      .map(([phrase, v]) => ({ phrase, cards: v.cards, decks: v.decks, example: v.example }))
      .sort((a, b) => b.decks - a.decks || b.cards - a.cards || (a.phrase < b.phrase ? -1 : 1))
      .slice(0, shapes),
    fallback: fallback.sort(order),
  };
}
