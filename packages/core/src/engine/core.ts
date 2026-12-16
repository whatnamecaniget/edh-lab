/**
 * The engine's working context and the plumbing every intent shares: table actions as the engine, the log,
 * finding cards, keeping the engine's own records in step with the table, and players leaving the game.
 *
 * Internally an intent works on a context whose `g` is replaced (never mutated) step by step; the caller's
 * state object is never changed.
 */
import * as mana from "../rules/mana/index.ts";
import * as turn from "../rules/turn/index.ts";
import { apply } from "../table/apply.ts";
import type { TableAction, TableCard, TableState, TableZone } from "../table/types.ts";
import { PLAYER_ZONES } from "../table/types.ts";
import { cardData, isPermanentFace, liveCharacteristics, typesOf } from "./cards.ts";
import { fireTriggers } from "./flow.ts";
import type { AbilityRuntime, DecisionDraft, TriggerEvent } from "./runtime.ts";
import { targetStillLegal } from "./targets.ts";
import type {
  Animation,
  Decision,
  EngineError,
  EngineErrorCode,
  GameEvent,
  GameState,
  LeftInfo,
  PermanentInfo,
  StackDetail,
} from "./types.ts";

/** Events kept in the state's log (the full list of a step still comes back from submit). */
export const LOG_LIMIT = 300;

/** A refusal: becomes `{ ok: false, error }`. */
export class Refusal extends Error {
  readonly error: EngineError;
  constructor(error: EngineError) {
    super(error.message);
    this.error = error;
  }
}

/** An engine bug (a table action the engine itself built was refused, a turn rule broken). */
export class EngineBug extends Error {}

export function refuse(code: EngineErrorCode, message: string, cr?: string): never {
  throw new Refusal(cr ? { code, message, cr } : { code, message });
}

export const pid = (seat: number): string => `p${seat}`;
export const seatOf = (id: string): number => Number(id.slice(1));

export interface Ctx {
  g: GameState;
  readonly events: GameEvent[];
  readonly runtime: AbilityRuntime;
  /** T-141 undo entries this step added. */
  tableEntries: number;
  /** assist mode: the player confirmed overrides. */
  readonly confirm: boolean;
  readonly actor: number;
  /** Set when an override was used (assist). */
  overrides: number;
  /** The intent comes from the host's own session (SubmitOptions.host). */
  host?: boolean;
}

export function newCtx(g: GameState, runtime: AbilityRuntime, actor: number, confirm: boolean): Ctx {
  return { g, events: [], runtime, tableEntries: 0, confirm, actor, overrides: 0 };
}

export function set(c: Ctx, patch: Partial<GameState>): void {
  c.g = { ...c.g, ...patch };
}

/** Adds a public line to the log. */
export function emit(
  c: Ctx,
  kind: string,
  text: string,
  extra: { seat?: number; cr?: string; override?: boolean } = {},
): void {
  const g = c.g;
  const event: GameEvent = {
    seq: g.seq,
    turn: g.turn?.turn.number ?? 0,
    kind,
    text,
    ...(extra.seat !== undefined ? { seat: extra.seat } : {}),
    ...(extra.cr ? { cr: extra.cr } : {}),
    ...(extra.override ? { override: true } : {}),
  };
  c.events.push(event);
  const log =
    g.log.length >= LOG_LIMIT ? [...g.log.slice(g.log.length - LOG_LIMIT + 1), event] : [...g.log, event];
  c.g = { ...g, seq: g.seq + 1, log };
}

/**
 * A rules check. In strict mode a failure is refused; in assist mode it is refused as a warning the player can
 * confirm, and with `confirm` it goes through (logged as an override). Returns true when overridden.
 */
export function rule(c: Ctx, ok: boolean, code: EngineErrorCode, message: string, cr?: string): boolean {
  if (ok) return false;
  if (c.g.ruleMode === "assist") {
    if (!c.confirm) {
      throw new Refusal({ code, message, ...(cr ? { cr } : {}), confirmable: true });
    }
    c.overrides++;
    emit(c, "override", `${c.g.names[c.actor] ?? "A player"} overrode a rule: ${message}`, {
      seat: c.actor,
      ...(cr ? { cr } : {}),
      override: true,
    });
    return true;
  }
  return refuse(code, message, cr);
}

export function seatName(g: GameState, seat: number): string {
  return g.names[seat] ?? `Seat ${seat + 1}`;
}

// ------------------------------------------------------------------------------------------------- table

/** How the engine means a table action (T-182a). */
export interface TblOptions {
  /** The permanent is entering tapped: it doesn't "become tapped" (CR 603.2e). */
  readonly entering?: boolean;
  /** Cards moved from a hand to the graveyard are discarded (CR 701.9a): cleanup, manual windows. */
  readonly discard?: boolean;
  /**
   * T-197: permanents moved off the battlefield are sacrificed (CR 701.21a): costs, evoke; a list: only these
   * (the Sagas among the state-based actions' moves, CR 704.5s).
   */
  readonly sacrifice?: boolean | readonly number[];
}

/** Runs a T-141 action as the engine (`allowed`); a refusal is an engine bug. */
export function tbl(c: Ctx, action: TableAction, actor: number, opts: TblOptions = {}): void {
  markLoyalty(c, action);
  const leaving = leavingBattlefield(c.g, action);
  const events = tableEvents(c.g, action, actor, opts);
  const r = apply(c.g.table, action, actor, { allowed: true });
  if (!r.ok) throw new EngineBug(`table refused ${action.type}: ${r.error}`);
  c.g = { ...c.g, table: r.state };
  c.tableEntries++;
  if (leaving.length > 0 && action.type === "move")
    firedLeaving(c, leaving, moveTo(action) ?? "graveyard", opts.sacrifice ?? false);
  for (const e of events) fireTriggers(c, e);
}

/**
 * T-197: cards a move takes out of a graveyard, one event per graveyard (CR 603.2: "Whenever one or more cards leave
 * your graveyard"), the cards as they were there (CR 603.10a).
 */
export function graveyardLeaves(
  moved: readonly { readonly card: TableCard; readonly from: TableZone; readonly seat: number }[],
  to: TableZone | null,
): TriggerEvent[] {
  if (to === null || to === "graveyard") return [];
  const bySeat = new Map<number, TableCard[]>();
  for (const m of moved)
    if (m.from === "graveyard") bySeat.set(m.seat, [...(bySeat.get(m.seat) ?? []), m.card]);
  return [...bySeat].map(([player, cards]) => ({ kind: "graveyardLeaves" as const, player, cards }));
}

/** Engine pseudo-counters: marked damage and deathtouch by hand (folded into the engine's record). */
const PSEUDO_COUNTERS: ReadonlySet<string> = new Set(["damage", "deathtouch"]);

/**
 * T-182a: what a table action does that may trigger abilities besides zone changes (CR 603.2), read before it
 * applies: permanents becoming tapped or untapped (CR 701.26), counters put on a permanent (CR 122.6), discards
 * (CR 701.9a, with `discard`) and, in a manual window (`byHand`), a whole library looked at: a search (CR 701.23a).
 */
function tableEvents(
  g: GameState,
  action: TableAction,
  actor: number,
  opts: TblOptions & { readonly byHand?: boolean },
): TriggerEvent[] {
  if (!g.turn || g.ruleMode === "off") return [];
  switch (action.type) {
    case "tap": {
      if (opts.entering || !Array.isArray(action.cards)) return [];
      const cards = [...new Set(action.cards as readonly number[])].filter((id) => {
        const w = locate(g.table, id);
        return w?.zone === "battlefield" && w.card.tapped !== action.tapped;
      });
      return cards.length > 0 ? [{ kind: "tap", cards, tapped: action.tapped }] : [];
    }
    case "counter": {
      const t = action.target as { card?: unknown } | undefined;
      // T-141 trims the kind: " damage" is still marked damage.
      const counter = typeof action.kind === "string" ? action.kind.trim() : "";
      if (typeof t?.card !== "number" || !(action.delta > 0) || !counter || PSEUDO_COUNTERS.has(counter))
        return [];
      if (locate(g.table, t.card)?.zone !== "battlefield") return [];
      // T-197: the engine's actor put them; by hand, who did is unknown (CR 122.6a).
      return [
        {
          kind: "counters",
          card: t.card,
          counter,
          amount: action.delta,
          ...(opts.byHand ? {} : { player: actor }),
        },
      ];
    }
    case "move": {
      const moved = movedCards(g, action);
      const left = graveyardLeaves(moved, moveTo(action));
      if (!opts.discard || moveTo(action) !== "graveyard") return left;
      const bySeat = new Map<number, number[]>();
      for (const m of moved)
        if (m.from === "hand" && m.newId > 0) bySeat.set(m.seat, [...(bySeat.get(m.seat) ?? []), m.newId]);
      return [
        ...[...bySeat].map(([player, cards]) => ({
          kind: "discard" as const,
          player,
          cards,
          ...(opts.byHand ? { byHand: true } : {}),
        })),
        ...left,
      ];
    }
    case "look": {
      if (!opts.byHand || action.count !== "all") return [];
      const library = action.player ?? actor;
      if (!Number.isInteger(library) || !isLiving(g, library)) return [];
      return [{ kind: "search", player: actor, library }];
    }
    default:
      return [];
  }
}

/**
 * T-180: a table action applied outside `tbl` (a player's action in a manual window) still causes triggers:
 * leaves-the-battlefield (Blood Artist when a creature is sacrificed by hand, CR 603.6c) and enters
 * (CR 603.6a). Call before applying; the returned function fires them once the action is on the table.
 */
export function triggersAround(c: Ctx, action: TableAction): () => void {
  const leaving = leavingBattlefield(c.g, action);
  // T-182a: taps, counters, discards and searches done by hand trigger too. Tapping the permanent of its own
  // "enters" window (a shockland not paid for) is entering tapped, not becoming tapped (CR 603.2e).
  const window = c.g.decisions.find((d) => d.kind === "manual" && d.seat === c.actor);
  const entering = window?.kind === "manual" && window.reason === "enter" ? window.card?.id : undefined;
  // One search per library per window: "Search library", "Stop looking", "Search library" is one search.
  const searched = window?.kind === "manual" ? (window.searched ?? []) : [];
  const events = tableEvents(c.g, action, c.actor, { discard: true, byHand: true }).flatMap(
    (e): TriggerEvent[] => {
      if (e.kind === "search") return searched.includes(e.library) ? [] : [e];
      if (e.kind !== "tap" || entering === undefined) return [e];
      const cards = e.cards.filter((id) => id !== entering);
      return cards.length > 0 ? [{ ...e, cards }] : [];
    },
  );
  const before = new Set(battlefield(c.g.table).map((card) => card.id));
  return () => {
    for (const e of events) {
      if (e.kind === "search" && window)
        set(c, {
          decisions: c.g.decisions.map((d) =>
            d.id === window.id && d.kind === "manual" ? { ...d, searched: [...searched, e.library] } : d,
          ),
        });
      fireTriggers(c, e);
    }
    if (action.type !== "move") return;
    // By hand: the engine can't tell whether the player sacrificed it (T-197: `sacrificed` left out).
    if (leaving.length > 0) firedLeaving(c, leaving, action.to.zone, undefined);
    if (action.to.zone !== "battlefield" || !c.g.turn || c.g.ruleMode === "off") return;
    for (const card of battlefield(c.g.table)) {
      if (before.has(card.id)) continue;
      const data = cardData(c.g, card);
      const land = !card.faceDown && data ? typesOf(data, 0).types.includes("Land") : false;
      fireTriggers(c, { kind: "enters", card: card.id, controller: card.controller, land });
    }
  };
}

/** CR 704.5i: remember that a permanent had loyalty before the engine removes it (the table drops a kind at 0). */
function markLoyalty(c: Ctx, action: TableAction): void {
  if (action.type !== "counter" || action.kind !== "loyalty" || action.delta >= 0) return;
  const t = action.target as { card?: number } | undefined;
  if (typeof t?.card !== "number") return;
  const w = locate(c.g.table, t.card);
  if (w?.zone !== "battlefield" || (w.card.counters.loyalty ?? 0) <= 0 || info(c.g, t.card)?.hadLoyalty)
    return;
  setInfo(c, t.card, { hadLoyalty: true });
}

/** Where a move goes; null for a malformed action (from a manual window: T-141 refuses it after this). */
function moveTo(action: TableAction & { type: "move" }): TableZone | null {
  const to = (action as { to?: unknown }).to as { zone?: unknown } | null | undefined;
  return typeof to?.zone === "string" ? (to.zone as TableZone) : null;
}

/** The cards a move takes, where from, and their ids afterwards (-1: no longer followed). */
function movedCards(
  g: GameState,
  action: TableAction & { type: "move" },
): { card: TableCard; from: TableZone; seat: number; newId: number }[] {
  const to = moveTo(action);
  if (!Array.isArray(action.cards) || to === null) return [];
  const out: { card: TableCard; from: TableZone; seat: number; newId: number }[] = [];
  // T-141 numbers the moved cards in order (CR 400.7); tokens leaving the battlefield cease to exist (CR 111.7).
  let next = g.table.nextId;
  for (const id of action.cards as readonly number[]) {
    const w = locate(g.table, id);
    if (!w) continue;
    const changes = w.zone !== to;
    const newId = !changes ? id : w.card.token || to === "library" ? -1 : next++;
    out.push({ card: w.card, from: w.zone, seat: w.seat, newId });
  }
  return out;
}

/** A permanent leaving the battlefield as it last existed there (CR 603.10a), read before the move. */
interface Leaving {
  readonly card: TableCard;
  readonly newId: number;
  readonly creature: boolean;
  readonly attached: readonly number[];
  readonly animations?: readonly Animation[];
}

/** Permanents a move takes off the battlefield (for leaves-the-battlefield triggers, CR 603.6c; T-172). */
function leavingBattlefield(g: GameState, action: TableAction): Leaving[] {
  if (action.type !== "move" || moveTo(action) === "battlefield") return [];
  if (!g.turn || g.ruleMode === "off") return [];
  return movedCards(g, action)
    .filter((m) => m.from === "battlefield")
    .map((m) => {
      const card = m.card;
      const rec = info(g, card.id);
      // T-193: as it last existed (CR 603.10a): an earthbended land dies as a creature.
      const creature =
        card.faceDown ||
        (cardData(g, card)
          ? liveCharacteristics(g, card, rec?.face ?? 0).types.includes("Creature")
          : /\d+\s*\/\s*\d+/.test(card.face.name));
      return {
        card,
        newId: m.newId,
        creature,
        attached: attachmentsOf(g.table, card.id),
        ...(rec?.animations?.length ? { animations: rec.animations } : {}),
      };
    });
}

/** The permanents attached to `id` (read before it moves: the table detaches them, CR 603.10a look-back). */
export function attachmentsOf(table: TableState, id: number): number[] {
  return battlefield(table)
    .filter((c) => c.attachedTo === id)
    .map((c) => c.id);
}

/**
 * T-183b, CR 608.2h: remembers permanents as they last existed on the battlefield (GameState.lastKnown), and
 * forgets those nothing on the stack or waiting to go there comes from any more.
 */
function rememberLeaving(c: Ctx, cards: readonly TableCard[]): void {
  const t = c.g.turn;
  const from = new Set<string>([
    ...(t?.stack ?? []).map((o) => o.source),
    ...(t?.pendingTriggers ?? []).map((p) => p.source),
    ...Object.values(c.g.stack).map((d) => String(d.card)),
  ]);
  const kept: Record<string, TableCard> = {};
  for (const [k, v] of Object.entries(c.g.lastKnown ?? {})) if (from.has(k)) kept[k] = v;
  for (const card of cards) kept[String(card.id)] = card;
  set(c, { lastKnown: kept });
}

function firedLeaving(
  c: Ctx,
  leaving: readonly Leaving[],
  to: TableZone,
  sacrificed: boolean | readonly number[] | undefined,
): void {
  const batch = leaving.map((l) => l.card);
  rememberLeaving(c, batch);
  for (const { card, newId, creature, animations, attached } of leaving) {
    const sac = Array.isArray(sacrificed)
      ? sacrificed.includes(card.id)
      : (sacrificed as boolean | undefined);
    fireTriggers(c, {
      kind: "leaves",
      card: newId,
      controller: card.controller,
      oracleId: card.face.oracleId,
      to,
      dies: to === "graveyard" && creature,
      ...(sac !== undefined ? { sacrificed: sac } : {}),
      lki: card,
      batch,
      attached,
      ...(animations ? { animations } : {}),
    });
  }
}

export interface Where {
  readonly card: TableCard;
  readonly zone: TableZone;
  /** Whose pile holds it; -1 for the stack. */
  readonly seat: number;
}

export function locate(table: TableState, id: number): Where | null {
  for (const card of table.stack) if (card.id === id) return { card, zone: "stack", seat: -1 };
  for (const p of table.players) {
    for (const zone of PLAYER_ZONES) {
      for (const card of p.zones[zone]) if (card.id === id) return { card, zone, seat: p.seat };
    }
  }
  return null;
}

/** Whether `seat` may know the card exists (CR 400.2): not in another hand, not in an unseen library. */
export function visibleTo(table: TableState, w: Where, seat: number): boolean {
  if (w.zone === "hand") return w.seat === seat;
  if (w.zone === "library") {
    return table.looks.some((l) => l.viewer === seat && l.library === w.seat && l.ids.includes(w.card.id));
  }
  return true;
}

/** The card `id` if `seat` can see it; otherwise the same refusal as for an id that never existed. */
export function seeCard(c: Ctx, id: unknown, seat: number): Where {
  const w = typeof id === "number" && Number.isInteger(id) && id > 0 ? locate(c.g.table, id) : null;
  if (!w || !visibleTo(c.g.table, w, seat)) return refuse("no-card", "There is no such card.");
  return w;
}

export function battlefield(table: TableState): TableCard[] {
  const out: TableCard[] = [];
  for (const p of table.players) out.push(...p.zones.battlefield);
  return out;
}

export function living(g: GameState): number[] {
  return g.names.map((_, i) => i).filter((i) => g.left[i] === null);
}

export function isLiving(g: GameState, seat: number): boolean {
  return Number.isInteger(seat) && seat >= 0 && seat < g.names.length && g.left[seat] === null;
}

// ------------------------------------------------------------------------------------------------- turn

/** The turn context passed to every transition: hand sizes (CR 514.1) and target legality (CR 608.2b). */
export function turnCtx(c: Ctx): turn.TurnContext {
  const handSizes: Record<string, number> = {};
  for (const p of c.g.table.players) handSizes[pid(p.seat)] = p.zones.hand.length;
  return { handSizes, isTargetLegal: (t, o) => targetStillLegal(c.g, t, o) };
}

export function turnState(c: Ctx): turn.TurnState {
  const t = c.g.turn;
  if (!t) throw new EngineBug("the game has not started");
  return t;
}

// ------------------------------------------------------------------------------------------- decisions

export function addDecision(c: Ctx, d: DecisionDraft): Decision {
  const id = `d${c.g.nextDecision}`;
  const decision = { ...d, id } as Decision;
  set(c, { decisions: [...c.g.decisions, decision], nextDecision: c.g.nextDecision + 1 });
  return decision;
}

export function dropDecision(c: Ctx, id: string): void {
  set(c, { decisions: c.g.decisions.filter((d) => d.id !== id) });
}

// --------------------------------------------------------------------------------------------- records

const NEW_INFO = (controller: number, since: number, face = 0): PermanentInfo => ({
  controller,
  since,
  face,
  damage: 0,
  deathtouched: false,
});

export function info(g: GameState, id: number): PermanentInfo | undefined {
  const key = String(id);
  return Object.hasOwn(g.permanents, key) ? g.permanents[key] : undefined;
}

export function setInfo(c: Ctx, id: number, patch: Partial<PermanentInfo>): void {
  const key = String(id);
  const old = info(c.g, id) ?? NEW_INFO(patch.controller ?? 0, c.g.tick);
  set(c, { permanents: { ...c.g.permanents, [key]: { ...old, ...patch } } });
}

export function bumpTick(c: Ctx): number {
  set(c, { tick: c.g.tick + 1 });
  return c.g.tick;
}

/**
 * Brings the engine's records in line with the table after anything moved: permanent records (new arrivals
 * are summoning sick, CR 302.6; a control change restarts it), spells whose card left the stack (countered by
 * hand, CR 701.6a), cards put on the stack by hand, and combat (CR 506.4).
 */
export function reconcile(c: Ctx): void {
  continuousPass(c);
  const g = c.g;
  const next: Record<string, PermanentInfo> = {};
  let changed = false;
  let tick = g.tick;
  for (const card of battlefield(g.table)) {
    const key = String(card.id);
    const old = Object.hasOwn(g.permanents, key) ? g.permanents[key] : undefined;
    if (!old) {
      tick++;
      next[key] = NEW_INFO(card.controller, tick);
      changed = true;
    } else if (old.controller !== card.controller) {
      tick++;
      next[key] = { ...old, controller: card.controller, since: tick };
      changed = true;
    } else next[key] = old;
    const rec = next[key];
    if (rec && !rec.hadLoyalty && (card.counters.loyalty ?? 0) > 0) {
      next[key] = { ...rec, hadLoyalty: true };
      changed = true;
    }
  }
  if (!changed && Object.keys(g.permanents).length !== Object.keys(next).length) changed = true;
  if (changed) set(c, { permanents: next, tick });
  foldDamageCounters(c);
  reconcileStack(c);
  reconcileCombat(c);
}

/** CR 613: continuous effects from an effect runtime, recomputed when the board changes (T-172). */
export function continuousPass(c: Ctx): void {
  if (!c.runtime.continuous || c.g.phase !== "playing") return;
  let mods: GameState["mods"];
  try {
    mods = c.runtime.continuous(c.g);
  } catch {
    mods = undefined;
  }
  if (JSON.stringify(mods ?? null) === JSON.stringify(c.g.mods ?? null)) return;
  if (mods === undefined) {
    const { mods: _gone, ...rest } = c.g;
    c.g = rest;
  } else set(c, { mods });
}

/**
 * The table has no damage field: by hand, damage is marked with "damage" counters (and "deathtouch" for damage
 * from a deathtouch source). The engine moves them into its own record (CR 120.3e), cleared in cleanup.
 */
function foldDamageCounters(c: Ctx): void {
  for (const card of battlefield(c.g.table)) {
    const dmg = card.counters.damage ?? 0;
    const dt = card.counters.deathtouch ?? 0;
    if (dmg === 0 && dt === 0) continue;
    if (dmg > 0)
      tbl(c, { type: "counter", target: { card: card.id }, kind: "damage", delta: -dmg }, card.controller);
    if (dt > 0)
      tbl(c, { type: "counter", target: { card: card.id }, kind: "deathtouch", delta: -dt }, card.controller);
    const rec = info(c.g, card.id);
    if (rec) setInfo(c, card.id, { damage: rec.damage + dmg, deathtouched: rec.deathtouched || dt > 0 });
  }
}

function reconcileStack(c: Ctx): void {
  const t = c.g.turn;
  if (!t) return;
  const onTable = new Set(c.g.table.stack.map((card) => card.id));
  let state = t;
  let details = c.g.stack;
  for (const o of t.stack) {
    const d = details[o.id];
    // A copy has no card on the table (CR 707.10); it leaves the stack through the engine.
    if (d?.kind !== "spell" || d.copy || onTable.has(d.card)) continue;
    state = turn.counterObject(state, o.id).state;
    const { [o.id]: _gone, ...rest } = details;
    details = rest;
    emit(c, "removed", `${d.name} left the stack.`, { cr: "701.6a" });
  }
  const known = new Set(
    Object.values(details)
      .filter((d) => d.kind === "spell" && !d.copy)
      .map((d) => d.card),
  );
  const resolving = t.awaiting?.kind === "resolving" ? details[t.awaiting.object.id] : undefined;
  if (resolving?.kind === "spell") known.add(resolving.card);
  for (const card of c.g.table.stack) {
    if (known.has(card.id) || state.gameOver || state.turn.number === 0) continue;
    if (!isLiving(c.g, card.controller)) continue;
    if (state.awaiting !== null && state.awaiting.kind !== "resolving") continue;
    // A card put on the stack by hand (cast without paying during a resolution): it resolves like a spell.
    const r = turn.putOnStack(state, {
      kind: "spell",
      controller: pid(card.controller),
      owner: pid(card.owner),
      source: String(card.id),
      name: card.faceDown ? "Face-down spell" : card.face.name,
      targets: [],
    });
    state = r.state;
    const pushed = r.events.find((e) => e.type === "pushed");
    if (pushed?.type === "pushed") {
      const detail: StackDetail = {
        id: pushed.object.id,
        kind: "spell",
        card: card.id,
        oracleId: card.face.oracleId,
        controller: card.controller,
        name: pushed.object.name,
        text: "",
        face: 0,
        targets: {},
        modes: [],
        x: 0,
        kicked: 0,
        from: "other",
        commander: card.commander !== null,
        effect: spellEffect(c.g, card, 0),
      };
      details = { ...details, [detail.id]: detail };
    }
  }
  if (state !== t || details !== c.g.stack) set(c, { turn: state, stack: details });
}

/** How a spell resolves by default: a permanent enters, anything else needs the runtime or a manual window. */
export function spellEffect(g: GameState, card: TableCard, face: number): "permanent" | "manual" {
  const data = cardData(g, card);
  return data && !card.faceDown && isPermanentFace(data, face)
    ? "permanent"
    : card.faceDown
      ? "permanent"
      : "manual";
}

function reconcileCombat(c: Ctx): void {
  const combat = c.g.combat;
  if (!combat) return;
  const ids = new Set(battlefield(c.g.table).map((card) => card.id));
  const attacks = combat.attacks.filter(
    (a) =>
      ids.has(a.card) &&
      ("player" in a.target ? isLiving(c.g, a.target.player) : ids.has(a.target.planeswalker)),
  );
  if (attacks.length !== combat.attacks.length) set(c, { combat: { ...combat, attacks } });
}

// ----------------------------------------------------------------------------------------------- mana

export function emptyPools(c: Ctx, endOfTurn: boolean): void {
  let changed = false;
  const pools = c.g.pools.map((p) => {
    if (p.units.length === 0) return p;
    const r = mana.emptyManaPool(p, { endOfTurn });
    if (r.pool.units.length !== p.units.length) changed = true;
    return r.pool;
  });
  if (changed) set(c, { pools });
}

// -------------------------------------------------------------------------------------------- leaving

/**
 * CR 800.4a: the player leaves the game. Their spells and abilities leave the stack (turn module), cards they
 * own leave the battlefield and the stack (kept, out of play, in their own exile pile), permanents they
 * controlled but don't own go back to their owners, their decisions and mana vanish. Last player standing
 * wins (CR 104.2a).
 */
export function eliminate(c: Ctx, seat: number, why: LeftInfo, together = false): void {
  if (!isLiving(c.g, seat)) return;
  const t = turnState(c);
  // Leaving together with others (CR 104.4a): the turn module may already have ended its game.
  const r: turn.TurnResult = t.gameOver
    ? { state: { ...t, eliminated: [...t.eliminated, pid(seat)] }, events: [] }
    : turn.eliminatePlayer(t, pid(seat), turnCtx(c));
  set(c, { turn: r.state, left: c.g.left.map((l, i) => (i === seat ? why : l)) });
  const label = {
    life: "has 0 or less life",
    "empty-library": "drew from an empty library",
    poison: "has ten poison counters",
    "commander-damage": "took 21 combat damage from one commander",
    conceded: "conceded",
  }[why.reason];
  emit(c, "left", `${seatName(c.g, seat)} ${label} and leaves the game.`, { seat, cr: why.cr });
  // Stack objects the turn module removed (CR 800.4a).
  let details = c.g.stack;
  for (const e of r.events) {
    if (e.type !== "removedFromStack") continue;
    const d = details[e.object.id];
    const { [e.object.id]: _gone, ...rest } = details;
    details = rest;
    if (d?.kind === "spell" && !d.copy && locate(c.g.table, d.card)?.zone === "stack") {
      const card = locate(c.g.table, d.card)?.card as TableCard;
      tbl(c, { type: "move", cards: [d.card], to: { zone: "exile" } }, card.controller);
    }
  }
  set(c, { stack: details });
  // A manual window of the leaver closes; so does any decision of theirs.
  set(c, { decisions: c.g.decisions.filter((d) => d.seat !== seat) });
  // Their permanents and cards on the stack leave; borrowed permanents go home.
  const table = c.g.table;
  const owned = battlefield(table).filter((card) => card.owner === seat);
  const borrowed = battlefield(table).filter((card) => card.controller === seat && card.owner !== seat);
  for (const card of borrowed) {
    tbl(c, { type: "move", cards: [card.id], to: { zone: "battlefield", player: card.owner } }, seat);
  }
  const stackCards = c.g.table.stack.filter((card) => card.owner === seat).map((card) => card.id);
  const leaving = [...owned.map((card) => card.id), ...stackCards];
  for (let i = 0; i < leaving.length; i += 150) {
    tbl(c, { type: "move", cards: leaving.slice(i, i + 150), to: { zone: "exile" } }, seat);
  }
  set(c, { pools: c.g.pools.map((p, i) => (i === seat ? mana.EMPTY_MANA_POOL : p)) });
  const after = turnState(c);
  // The resolving object was theirs: stop applying it (CR 800.4a) and give priority on.
  if (after.awaiting?.kind === "resolving" && !after.gameOver) {
    const o = after.awaiting.object;
    if (o.owner === pid(seat) || o.controller === pid(seat)) {
      const { [o.id]: _gone, ...rest } = c.g.stack;
      set(c, {
        stack: rest,
        decisions: c.g.decisions.filter((d) => d.kind !== "manual" || d.stack !== o.id),
      });
      const fin = turn.finishResolution(after);
      set(c, { turn: fin.state });
    }
  }
  reconcile(c);
  const final = turnState(c);
  if (final.gameOver && !together)
    endGame(c, final.winner === null ? null : seatOf(final.winner), "last player standing");
}

/**
 * Players who lose at the same time leave together (CR 800.4a). If nobody is left, the game is a draw
 * (CR 104.4a); if one player is left, they win (CR 104.2a).
 */
export function eliminateTogether(c: Ctx, losers: readonly { seat: number; why: LeftInfo }[]): void {
  const going = losers.filter((l) => isLiving(c.g, l.seat));
  if (going.length === 0) return;
  const remaining = living(c.g).filter((s) => !going.some((l) => l.seat === s));
  if (remaining.length > 0) {
    for (const l of going) eliminate(c, l.seat, l.why);
    return;
  }
  for (const l of going) eliminate(c, l.seat, l.why, true);
  const t = turnState(c);
  set(c, { turn: { ...t, gameOver: true, winner: null, priority: null, awaiting: null } });
  endGame(c, null, "every remaining player lost at the same time");
}

export function endGame(c: Ctx, winner: number | null, reason: string): void {
  if (c.g.phase === "ended") return;
  set(c, { phase: "ended", result: { winner, reason }, decisions: [], undoRequest: null });
  emit(
    c,
    "gameOver",
    winner === null ? "The game is a draw." : `${seatName(c.g, winner)} wins the game.`,
    winner === null ? { cr: "104.4a" } : { seat: winner, cr: "104.2a" },
  );
}
