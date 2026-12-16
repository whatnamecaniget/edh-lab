/**
 * Pure helpers for the table screen (T-142): how the engine's view (`engine.GameView`) is laid out and worded.
 * No DOM, no network. The components only render what these return.
 */
import type { CompactCard, engine } from "@edh-lab/core";
import { type Animated, animatedInfo } from "./animated";

export type GameView = engine.GameView;
export type Intent = engine.Intent;
export type CastHint = engine.CastHint;
export type AbilityHint = engine.AbilityHint;
export type TargetChoice = engine.TargetChoice;
export type TargetSpecHint = engine.TargetSpecHint;
export type Decision = engine.Decision;
export type CardView = GameView["table"]["stack"][number];
export type PlayerView = GameView["table"]["players"][number];

/* ---------- card data ---------- */

/** Card data by oracle id (identity), from the loaded card data. */
export type CardLookup = ReadonlyMap<string, CompactCard>;

export const infoOf = (cards: CardLookup, card: CardView | null | undefined): CompactCard | undefined =>
  card?.face ? cards.get(card.face.oracleId) : undefined;

/** The type line of the face a card shows (front face for double-faced cards). */
export function typeLine(info: CompactCard | undefined): string {
  if (!info) return "";
  return info.faces?.[0]?.type ?? info.type.split(" // ")[0] ?? info.type;
}

export type Row = "lands" | "creatures" | "other";

/** CR 205.2a: a land creature (Dryad Arbor) sits with the creatures, where it can attack and block. */
export function rowOf(info: CompactCard | undefined): Row {
  const t = typeLine(info);
  if (/\bCreature\b/.test(t)) return "creatures";
  if (/\bLand\b/.test(t)) return "lands";
  return "other";
}

export interface Permanent {
  card: CardView;
  /** Auras, Equipment and Fortifications attached to it (CR 301.5, 303.4). */
  attached: CardView[];
}

export type Rows = Record<Row, Permanent[]>;

/**
 * Splits a battlefield into lands, creatures and the rest. Attachments go under what they are attached to when
 * that permanent is on this battlefield; otherwise they stay in their own row.
 */
export function groupBattlefield(cards: readonly CardView[], lookup: CardLookup, animated?: Animated): Rows {
  const ids = new Set(cards.map((c) => c.id));
  const rows: Rows = { lands: [], creatures: [], other: [] };
  const byId = new Map<number, Permanent>();
  const hosted = (c: CardView) => c.attachedTo !== null && ids.has(c.attachedTo);
  for (const card of cards) {
    if (hosted(card)) continue;
    const p: Permanent = { card, attached: [] };
    byId.set(card.id, p);
    // T-193: an animated land (Earthbend) sits with the creatures.
    rows[card.face ? rowOf(animatedInfo(infoOf(lookup, card), animated?.[String(card.id)])) : "other"].push(
      p,
    );
  }
  for (const card of cards) {
    if (!hosted(card)) continue;
    const host = byId.get(card.attachedTo as number);
    if (host) host.attached.push(card);
    else rows.other.push({ card, attached: [] });
  }
  return rows;
}

/**
 * Lands of one name and tapped state, without counters or attachments, are one pile with a count. Only what one
 * player controls piles together (CR 108.4): a tap on a pile never reaches a permanent someone else took.
 */
export function pileLands(
  lands: readonly Permanent[],
  apart: (card: CardView) => boolean = () => false,
): { key: string; items: Permanent[] }[] {
  const out: { key: string; items: Permanent[] }[] = [];
  const at = new Map<string, number>();
  for (const p of lands) {
    const plain =
      p.attached.length === 0 &&
      Object.keys(p.card.counters).length === 0 &&
      !p.card.faceDown &&
      !apart(p.card);
    const key = plain
      ? `${p.card.controller}:${p.card.face?.oracleId ?? "?"}:${p.card.tapped ? "t" : "u"}`
      : `id:${p.card.id}`;
    const i = at.get(key);
    if (i === undefined) {
      at.set(key, out.length);
      out.push({ key, items: [p] });
    } else out[i]?.items.push(p);
  }
  return out;
}

/**
 * Someone else's lands, compactly: one pile per name whatever is tapped, with how many of them are tapped (what
 * matters across the table is how much mana is still open). Untapped ones come first, so a tap on the pile
 * reaches one of those.
 */
export function pileLandsByName(
  lands: readonly Permanent[],
  apart: (card: CardView) => boolean = () => false,
): { key: string; items: Permanent[]; tapped: number }[] {
  const out: { key: string; items: Permanent[]; tapped: number }[] = [];
  const at = new Map<string, number>();
  for (const p of lands) {
    const plain =
      p.attached.length === 0 &&
      Object.keys(p.card.counters).length === 0 &&
      !p.card.faceDown &&
      !apart(p.card);
    const key = plain ? `${p.card.controller}:${p.card.face?.oracleId ?? "?"}` : `id:${p.card.id}`;
    let i = at.get(key);
    if (i === undefined) {
      i = out.length;
      at.set(key, i);
      out.push({ key, items: [], tapped: 0 });
    }
    const pile = out[i];
    if (!pile) continue;
    if (p.card.tapped) {
      pile.items.push(p);
      pile.tapped += 1;
    } else pile.items.splice(pile.items.length - pile.tapped, 0, p);
  }
  return out;
}

/**
 * Identical tokens share a pile with a count (CR 111.1): same name, same tapped state, nothing attached, no
 * counters. A card (not a token) is never piled, and neither is anything `apart` says must stand alone (an
 * attacker, a target). A pile sits where its first token is.
 */
export function pileTokens(
  row: readonly Permanent[],
  apart: (card: CardView) => boolean = () => false,
): { key: string; items: Permanent[] }[] {
  const out: { key: string; items: Permanent[] }[] = [];
  const at = new Map<string, number>();
  for (const p of row) {
    const plain =
      p.card.token &&
      p.attached.length === 0 &&
      Object.keys(p.card.counters).length === 0 &&
      !p.card.faceDown &&
      !apart(p.card);
    const key = plain
      ? `${p.card.controller}:${p.card.face?.oracleId ?? "?"}:${p.card.face?.name ?? ""}:${p.card.tapped ? "t" : "u"}`
      : `id:${p.card.id}`;
    const i = at.get(key);
    if (i === undefined) {
      at.set(key, out.length);
      out.push({ key, items: [p] });
    } else out[i]?.items.push(p);
  }
  return out;
}

/** A tile on someone else's side of the table: one permanent, or a pile of identical ones. */
export interface Pile {
  key: string;
  items: Permanent[];
  /** In a pile of lands that mixes both: how many are tapped. -1: the pile is all like its first item. */
  tapped: number;
  /** An attachment's tile: the key of the tile of what it is attached to (they stay in one row). */
  host?: string;
}

/**
 * Someone else's battlefield as two rows of tiles. In front (toward the middle of the table): creatures, and
 * tokens the card data does not know (`loose`; most tokens are creatures); what is marked (`apart`: it attacks
 * or can be chosen) comes first. Behind: lands, one pile per name, then the other permanents. What is attached
 * to a permanent follows it as its own tile, and a permanent with something attached is never in a pile.
 */
export function opponentRows(
  rows: Rows,
  opts: { loose: (card: CardView) => boolean; apart: (card: CardView) => boolean },
): { front: Pile[]; back: Pile[] } {
  const spread = (piles: readonly Pile[]): Pile[] =>
    piles.flatMap((pile) => [
      pile,
      ...(pile.items.length === 1
        ? (pile.items[0]?.attached ?? []).map((a) => ({
            key: `id:${a.id}`,
            items: [{ card: a, attached: [] }],
            tapped: -1,
            host: pile.key,
          }))
        : []),
    ]);
  const single = (piles: { key: string; items: Permanent[] }[]): Pile[] =>
    piles.map((p) => ({ ...p, tapped: -1 }));
  const marked = (pile: Pile): boolean => !!pile.items[0] && opts.apart(pile.items[0].card);
  const front = single(
    pileTokens([...rows.creatures, ...rows.other.filter((p) => opts.loose(p.card))], opts.apart),
  );
  return {
    front: spread([...front.filter(marked), ...front.filter((p) => !marked(p))]),
    back: spread([
      ...pileLandsByName(rows.lands, opts.apart),
      ...single(
        pileTokens(
          rows.other.filter((p) => !opts.loose(p.card)),
          opts.apart,
        ),
      ),
    ]),
  };
}

/**
 * Cuts tiles into as few rows as fit `max` each, about balanced, without parting a permanent from what is
 * attached to it (CR 303.4, 301.5): a tile and the attachments that follow it always share a row, even when
 * that makes the row longer than `max`.
 */
export function chunkPiles<T extends { key: string; host?: string }>(
  piles: readonly T[],
  max: number,
): T[][] {
  if (piles.length === 0) return [];
  const groups: T[][] = [];
  for (const p of piles) {
    const last = groups.at(-1);
    if (last && p.host !== undefined && last[0]?.key === p.host) last.push(p);
    else groups.push([p]);
  }
  const fill = (limit: number): T[][] => {
    const out: T[][] = [];
    for (const g of groups) {
      const row = out.at(-1);
      if (row && row.length + g.length <= limit) row.push(...g);
      else out.push([...g]);
    }
    return out;
  };
  const cap = Math.max(1, max);
  const rows = Math.ceil(piles.length / cap);
  // The most even cut that still needs no more rows than the tiles ask for.
  for (let limit = Math.ceil(piles.length / rows); limit < cap; limit++) {
    const out = fill(limit);
    if (out.length <= rows) return out;
  }
  return fill(cap);
}

/* ---------- names ---------- */

export const cardName = (card: CardView | null | undefined): string =>
  card?.face ? card.face.name : "Face-down card";

/** Every card the viewer can see, by id, with where it is. */
export interface Located {
  card: CardView;
  zone: "battlefield" | "graveyard" | "exile" | "command" | "hand" | "stack" | "library";
  seat: number;
}

export function cardsById(view: GameView): Map<number, Located> {
  const out = new Map<number, Located>();
  for (const p of view.table.players) {
    for (const zone of ["battlefield", "graveyard", "exile", "command"] as const)
      for (const card of p[zone]) out.set(card.id, { card, zone, seat: p.seat });
    for (const card of p.hand.cards ?? []) out.set(card.id, { card, zone: "hand", seat: p.seat });
    for (const card of p.library.seen) out.set(card.id, { card, zone: "library", seat: p.seat });
  }
  for (const card of view.table.stack) out.set(card.id, { card, zone: "stack", seat: card.controller });
  return out;
}

export const seatName = (view: GameView, seat: number): string =>
  seat === view.you ? "You" : (view.names[seat] ?? `Seat ${seat + 1}`);

/** Plain words for one target. */
export function targetText(view: GameView, choice: TargetChoice, cards = cardsById(view)): string {
  if ("player" in choice) return seatName(view, choice.player);
  if ("stack" in choice) return view.stack.find((s) => s.id === choice.stack)?.name ?? "a spell or ability";
  const at = cards.get(choice.card);
  return at ? cardName(at.card) : "a card";
}

export const sameTarget = (a: TargetChoice, b: TargetChoice): boolean =>
  ("player" in a && "player" in b && a.player === b.player) ||
  ("card" in a && "card" in b && a.card === b.card) ||
  ("stack" in a && "stack" in b && a.stack === b.stack);

export const targetKey = (t: TargetChoice): string =>
  "player" in t ? `p${t.player}` : "card" in t ? `c${t.card}` : `s${t.stack}`;

/* ---------- turn ---------- */

export const STEPS: readonly { step: string; label: string; short: string }[] = [
  { step: "untap", label: "Untap", short: "Untap" },
  { step: "upkeep", label: "Upkeep", short: "Upk" },
  { step: "draw", label: "Draw", short: "Draw" },
  { step: "main1", label: "Main 1", short: "M1" },
  { step: "beginCombat", label: "Beginning of combat", short: "Combat" },
  { step: "declareAttackers", label: "Declare attackers", short: "Att" },
  { step: "declareBlockers", label: "Declare blockers", short: "Blk" },
  { step: "firstStrikeDamage", label: "First-strike damage", short: "1st" },
  { step: "combatDamage", label: "Combat damage", short: "Dmg" },
  { step: "endCombat", label: "End of combat", short: "EoC" },
  { step: "main2", label: "Main 2", short: "M2" },
  { step: "end", label: "End step", short: "End" },
  { step: "cleanup", label: "Cleanup", short: "Clean" },
];

/** The five phases (CR 500.1) with their steps, for the tracker. */
export const PHASES: readonly { label: string; steps: readonly string[] }[] = [
  { label: "Beginning", steps: ["untap", "upkeep", "draw"] },
  { label: "Main 1", steps: ["main1"] },
  {
    label: "Combat",
    steps: [
      "beginCombat",
      "declareAttackers",
      "declareBlockers",
      "firstStrikeDamage",
      "combatDamage",
      "endCombat",
    ],
  },
  { label: "Main 2", steps: ["main2"] },
  { label: "End", steps: ["end", "cleanup"] },
];

const COMBAT = new Set([
  "beginCombat",
  "declareAttackers",
  "declareBlockers",
  "firstStrikeDamage",
  "combatDamage",
  "endCombat",
]);

/**
 * The tracker's step: the engine names both main phases "main"; the second one comes after combat this turn.
 * `combatTurn` is the last turn number the screen saw a combat step in.
 */
export function trackerStep(step: string, turnNumber: number, combatTurn: number | null): string {
  if (step !== "main") return step;
  return combatTurn === turnNumber ? "main2" : "main1";
}

export const isCombatStep = (step: string): boolean => COMBAT.has(step);

export const stepLabel = (step: string): string => STEPS.find((s) => s.step === step)?.label ?? step;

/* ---------- legal intents ---------- */

export function castsByCard(view: GameView): Map<number, CastHint[]> {
  const out = new Map<number, CastHint[]>();
  for (const c of view.legal?.casts ?? []) out.set(c.card, [...(out.get(c.card) ?? []), c]);
  return out;
}

export function abilitiesByCard(view: GameView): Map<number, AbilityHint[]> {
  const out = new Map<number, AbilityHint[]>();
  for (const a of view.legal?.abilities ?? []) out.set(a.card, [...(out.get(a.card) ?? []), a]);
  return out;
}

export const landIds = (view: GameView): Set<number> => new Set((view.legal?.lands ?? []).map((l) => l.card));

/** The first reason a hint gives, in a sentence. */
export const reasonText = (reasons: readonly string[]): string =>
  reasons.length === 0 ? "" : reasons.map((r) => r.replace(/\.?$/, ".")).join(" ");

/** True when every target spec has at least its minimum chosen and none more than its maximum. */
export function targetsComplete(
  specs: readonly TargetSpecHint[],
  chosen: Readonly<Record<string, readonly TargetChoice[]>>,
): boolean {
  return specs.every((s) => {
    const n = chosen[s.id]?.length ?? 0;
    return n >= s.min && (s.max === null || n <= s.max);
  });
}

/** Adds or removes a target for one spec, keeping at most `max` (the oldest choice drops out). */
export function toggleTarget(
  chosen: Readonly<Record<string, readonly TargetChoice[]>>,
  spec: TargetSpecHint,
  choice: TargetChoice,
): Record<string, TargetChoice[]> {
  const out: Record<string, TargetChoice[]> = Object.fromEntries(
    Object.entries(chosen).map(([k, v]) => [k, [...v]]),
  );
  const now = [...(chosen[spec.id] ?? [])];
  const at = now.findIndex((t) => sameTarget(t, choice));
  if (at >= 0) now.splice(at, 1);
  else {
    now.push(choice);
    if (spec.max !== null && now.length > spec.max) now.shift();
  }
  out[spec.id] = now;
  return out;
}

/* ---------- summoning sickness ---------- */

/**
 * Permanents each seat controlled when its latest turn began, as far as this screen saw it (CR 302.6). The view
 * has no summoning sickness field, so the screen keeps track: ids change on every zone change (CR 400.7), so an
 * id seen at the start of its controller's turn has been there since. Unknown at first sight: nothing is marked.
 */
export interface SickTracker {
  turn: number;
  active: number;
  /** Per seat, the creatures it controlled at the start of its turn; null before the screen saw that start. */
  steady: (number[] | null)[];
}

export function trackSickness(prev: SickTracker | null, view: GameView): SickTracker {
  const t = view.turn;
  const seats = view.table.players.length;
  const base: SickTracker = prev ?? {
    turn: t?.number ?? 0,
    active: t?.active ?? -1,
    steady: Array(seats).fill(null),
  };
  if (!t || (t.number === base.turn && t.active === base.active)) return base;
  const steady = [...base.steady];
  const player = view.table.players[t.active];
  if (player) steady[t.active] = player.battlefield.filter((c) => c.controller === t.active).map((c) => c.id);
  // A seat whose turn the screen did not see begin keeps "unknown".
  return { turn: t.number, active: t.active, steady };
}

export function isSick(track: SickTracker | null, card: CardView, info: CompactCard | undefined): boolean {
  if (!track || rowOf(info) !== "creatures") return false;
  if (info?.kw.some((k) => k.toLowerCase() === "haste")) return false;
  const steady = track.steady[card.controller];
  return steady != null && !steady.includes(card.id);
}

/* ---------- words ---------- */

export const RULE_MODES = [
  {
    value: "strict",
    label: "Strict",
    text: "The rules are enforced: an illegal move is refused, with the rule it breaks.",
  },
  {
    value: "assist",
    label: "Assist",
    text: "The rules warn you, and you can confirm to play the move anyway.",
  },
  {
    value: "off",
    label: "Off",
    text: "No rules: you move cards by hand, like at a real table. Bots can't play.",
  },
] as const;

export const BOT_LEVEL_TEXT: Record<string, string> = {
  random: "Easy: plays legal moves at random",
  basic: "Medium: develops its board and attacks",
  "threat-aware": "Hard: answers the biggest threat",
};

const ERRORS: Record<string, string> = {
  "bad-intent": "That move is not understood.",
  "not-seated": "You are not seated at this table.",
  "left-game": "You have left the game.",
  "game-over": "The game is over.",
  "not-now": "That can't be done right now.",
  "no-card": "That card is not there any more.",
  "wrong-zone": "That card is not in the right zone.",
  "not-yours": "That isn't yours.",
  "no-priority": "Wait for priority: someone else must act first.",
  timing: "Wrong time for that (sorcery speed or the stack isn't empty).",
  "land-drop": "You have already played a land this turn.",
  cost: "You can't pay that cost.",
  target: "Those targets aren't legal.",
  mode: "Those modes aren't allowed.",
  attack: "That attack isn't allowed.",
  block: "That block isn't allowed.",
  damage: "That damage assignment isn't allowed.",
  decision: "That answer doesn't fit the question.",
  "not-automated": "This isn't automated: resolve it by hand.",
  "manual-only": "Only manual table actions are possible here.",
  undo: "Undo isn't possible now.",
  table: "The table refused that action.",
  internal: "Something went wrong in the rules engine. Use resolve manually.",
  "not-playing": "The game hasn't started.",
  closed: "The table is closed.",
  "request-open": "Wait: a vote is open.",
  "nothing-to-undo": "There is nothing to undo.",
  "bad-action": "That move is not understood.",
  "bad-answer": "That answer doesn't fit the question.",
  "no-prompt": "There is nothing to answer.",
  "not-sent": "Not connected: the move was not sent.",
  timeout: "The host didn't answer. Check your connection.",
  "too-few": "At least two players are needed.",
  "deck-missing": "Every seat needs a playable deck.",
  "not-ready": "Every player must be ready.",
  "bots-need-rules": "Bots need the rules: pick strict or assist.",
  "no-deck": "Choose a playable deck first.",
  full: "The table is full.",
  "cannot-start": "The game could not be set up from these decks.",
  started: "The game has already started.",
};

/** Plain words for a refusal code from the engine or the session (`code:confirm` reads as `code`). */
export const errorText = (code: string): string =>
  ERRORS[code.replace(/:confirm$/, "")] ?? "That move was refused.";

export const needsConfirm = (code: string): boolean => code.endsWith(":confirm");

export const LEFT_TEXT: Record<string, string> = {
  life: "lost at 0 life",
  "empty-library": "drew from an empty library",
  poison: "got ten poison counters",
  "commander-damage": "took 21 commander damage",
  conceded: "conceded",
};

/** Commander damage a seat has taken, one entry per commander that dealt any. */
export function commanderDamageTaken(
  view: GameView,
  seat: number,
): { from: number; name: string; amount: number }[] {
  const p = view.table.players[seat];
  if (!p) return [];
  const out: { from: number; name: string; amount: number }[] = [];
  p.commanderDamage.forEach((row, from) => {
    row.forEach((amount, i) => {
      if (amount > 0)
        out.push({ from, name: view.table.players[from]?.commanders[i]?.name ?? "Commander", amount });
    });
  });
  return out;
}

/** Commander tax per commander of a seat (CR 903.8): {2} for each earlier cast from the command zone. */
export const commanderTax = (p: PlayerView): number[] => p.commanderCasts.map((n) => n * 2);

/** Mana symbols in a pool text ("{G}{G}{C}") as a count by symbol, in WUBRGC order. */
export function poolCounts(text: string): { symbol: string; count: number }[] {
  const out = new Map<string, number>();
  for (const m of text.matchAll(/\{([^}]+)\}/g)) out.set(m[1] as string, (out.get(m[1] as string) ?? 0) + 1);
  return ["W", "U", "B", "R", "G", "C"]
    .filter((s) => out.has(s))
    .map((s) => ({ symbol: s, count: out.get(s) ?? 0 }));
}

/** Log pages, newest page first; each page oldest line first. */
export function logPages<T>(lines: readonly T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let end = lines.length; end > 0; end -= size) pages.push(lines.slice(Math.max(0, end - size), end));
  return pages;
}

/** Counters as short badges: "+1/+1 ×3", "loyalty 4". */
export function counterBadges(counters: Readonly<Record<string, number>>): { kind: string; text: string }[] {
  return Object.entries(counters)
    .filter(([kind, n]) => n > 0 && kind !== "damage" && kind !== "deathtouch")
    .map(([kind, n]) => ({ kind, text: kind === "loyalty" ? String(n) : n === 1 ? kind : `${kind} ×${n}` }));
}

/** The intent that answers a decision with the engine's suggestion or a plain yes, when one exists. */
export function quickAnswer(d: Decision): engine.DecisionAnswer | null {
  if (d.kind === "manual") return { done: true };
  if (d.kind === "combatDamage") return { auto: true };
  if (d.kind === "commanderZone") return { move: true };
  if (d.kind === "orderTriggers") return { order: d.triggers.map((t) => t.id) };
  return null;
}

/* ---------- card faces ---------- */

/** The printing's own image on the Scryfall CDN when the deck named one; the card data's otherwise. */
export function cardImageSrc(
  card: CardView | null | undefined,
  info: CompactCard | undefined,
): string | undefined {
  const p = card?.face?.printingId;
  if (p && /^[0-9a-f-]{36}$/.test(p))
    return `https://cards.scryfall.io/normal/front/${p[0]}/${p[1]}/${p}.jpg`;
  return info?.img || undefined;
}

const WHOLE = /^-?\d+$/;

/**
 * Power and toughness with +1/+1 and -1/-1 counters applied (CR 122.1b), only when that differs from the printed
 * values: the card already shows what is printed, so a chip that repeats it would only cover the rules text.
 */
export function changedPT(card: CardView, info: CompactCard | undefined): string {
  const { pow, tou } = info ?? {};
  if (pow === undefined || tou === undefined || !WHOLE.test(String(pow)) || !WHOLE.test(String(tou)))
    return "";
  const d = (card.counters["+1/+1"] ?? 0) - (card.counters["-1/-1"] ?? 0);
  return d === 0 ? "" : `${Number(pow) + d}/${Number(tou) + d}`;
}

/** "Bot 3 (threat-aware)" is "Bot 3": the level has its own line. */
export const shortName = (name: string): string => name.replace(/ \(.*\)$/, "");

/** A rules-text symbol, "{T}" or "{W/U}", as its mana-font class suffix and its name for screen readers. */
export function symbolOf(raw: string): { cls: string; name: string } {
  const key = raw.replaceAll("/", "").toLowerCase();
  const special: Record<string, [string, string]> = { t: ["tap", "tap"], q: ["untap", "untap"] };
  const [cls, name] = special[key] ?? [key, raw];
  return { cls, name };
}

/** Rules text cut into plain text and {symbol} tokens. */
export function textParts(text: string): { text: string; symbol: { cls: string; name: string } | null }[] {
  return text
    .split(/(\{[^}]+\})/)
    .filter((s) => s !== "")
    .map((s) =>
      /^\{[^}]+\}$/.test(s) ? { text: s, symbol: symbolOf(s.slice(1, -1)) } : { text: s, symbol: null },
    );
}

/* ---------- hand layout ---------- */

/** How many cards fit across a row of `width` px when each is at least `min` px wide. */
export function cardsPerRow(width: number, min: number, gap: number): number {
  return Math.max(1, Math.floor((width + gap) / (min + gap)));
}
