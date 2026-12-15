import { revert, tableChange } from "./history.ts";
import {
  hasLost,
  issueLibraryIds,
  mulliganBottomCount,
  OPENING_HAND,
  REVEAL_LIMIT,
  seededShuffle,
  UNDO_LIMIT,
} from "./state.ts";
import type {
  ApplyOptions,
  ApplyResult,
  Destination,
  PlayerZone,
  TableAction,
  TableCard,
  TableError,
  TableFace,
  TableLook,
  TablePlayer,
  TableReveal,
  TableState,
  TableZone,
} from "./types.ts";
import { PLAYER_ZONES } from "./types.ts";

/** Upper bounds that keep a hostile or mistyped action from blowing up the state. */
const MAX_DELTA = 1_000_000;
const MAX_BATCH = 200;
const MAX_TEXT = 200;
const MAX_COUNTER_KIND = 30;
/**
 * Caps on what one player can add, so a hostile or runaway client cannot grow the state (and every view the
 * host sends) without end. Far above any real game: a big token turn makes a few dozen.
 */
export const MAX_TOKENS_PER_ACTION = 100;
/** Tokens one player owns at a time (battlefield and stack). */
export const MAX_TOKENS_PER_PLAYER = 300;
/** Objects in the whole game: four 100-card decks plus every player's token cap. */
export const MAX_OBJECTS = 1_800;
/** Different counter kinds on one card or one player. */
export const MAX_COUNTER_KINDS = 20;

/** A refused action; `apply` turns it into `{ ok: false, error: code }`. */
class Refusal extends Error {
  readonly code: TableError;
  constructor(code: TableError) {
    super(code);
    this.code = code;
  }
}

function refuse(code: TableError): never {
  throw new Refusal(code);
}

interface MutPlayer extends Omit<TablePlayer, "zones" | "commanderCasts" | "commanderDamage" | "counters"> {
  life: number;
  mulligans: number;
  drewFromEmpty: boolean;
  commanderCasts: number[];
  commanderDamage: number[][];
  counters: Record<string, number>;
  zones: Record<PlayerZone, TableCard[]>;
}

interface Draft {
  v: 1;
  seed: number;
  shuffles: number;
  nextId: number;
  turn: number;
  active: number;
  firstPlayer: number;
  players: MutPlayer[];
  stack: TableCard[];
  looks: TableLook[];
  revealed: TableReveal[];
}

/** A copy whose arrays and records may be changed; card objects are shared and replaced, never mutated. */
function draft(s: TableState): Draft {
  return {
    v: 1,
    seed: s.seed,
    shuffles: s.shuffles,
    nextId: s.nextId,
    turn: s.turn,
    active: s.active,
    firstPlayer: s.firstPlayer,
    players: s.players.map((p) => ({
      ...p,
      commanderCasts: p.commanderCasts.slice(),
      commanderDamage: p.commanderDamage.map((row) => row.slice()),
      counters: { ...p.counters },
      zones: {
        library: p.zones.library.slice(),
        hand: p.zones.hand.slice(),
        battlefield: p.zones.battlefield.slice(),
        graveyard: p.zones.graveyard.slice(),
        exile: p.zones.exile.slice(),
        command: p.zones.command.slice(),
      },
    })),
    stack: s.stack.slice(),
    looks: s.looks.slice(),
    revealed: s.revealed.slice(),
  };
}

const isInt = (x: unknown, min: number, max: number): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= min && x <= max;

const isId = (x: unknown): x is number => isInt(x, 1, Number.MAX_SAFE_INTEGER);

const isSeat = (d: Draft, x: unknown): x is number => isInt(x, 0, d.players.length - 1);

const isZone = (x: unknown): x is TableZone =>
  x === "stack" || (typeof x === "string" && (PLAYER_ZONES as readonly string[]).includes(x));

/** Permanents and spells belong to their controller, cards elsewhere to their owner. */
const sideOf = (card: TableCard, zone: TableZone): number =>
  zone === "battlefield" || zone === "stack" ? card.controller : card.owner;

interface Ctx {
  d: Draft;
  actor: number;
  allowed: boolean;
}

function seat(ctx: Ctx, raw: unknown): number {
  const p = raw ?? ctx.actor;
  return isSeat(ctx.d, p) ? p : refuse("no-player");
}

/** The player whose life, library or counters the action touches: the actor, unless allowed. */
function ownSeat(ctx: Ctx, raw: unknown): MutPlayer {
  const p = seat(ctx, raw);
  if (p !== ctx.actor && !ctx.allowed) refuse("not-yours");
  return ctx.d.players[p] as MutPlayer;
}

function pile(d: Draft, zone: TableZone, side: number): TableCard[] {
  return zone === "stack" ? d.stack : (d.players[side] as MutPlayer).zones[zone];
}

interface Found {
  card: TableCard;
  zone: TableZone;
  /** Player whose pile holds it (-1 for the stack). */
  side: number;
}

function locate(d: Draft, id: number): Found | null {
  const onStack = d.stack.find((c) => c.id === id);
  if (onStack) return { card: onStack, zone: "stack", side: -1 };
  for (const p of d.players) {
    for (const zone of PLAYER_ZONES) {
      const card = p.zones[zone].find((c) => c.id === id);
      if (card) return { card, zone, side: p.seat };
    }
  }
  return null;
}

const isLookedAt = (d: Draft, viewer: number, f: Found): boolean =>
  d.looks.some((l) => l.viewer === viewer && l.library === f.side && l.ids.includes(f.card.id));

/**
 * Whether the actor can see that the card exists: not in another player's hand, and not in a library unless
 * they are looking at it. `allowed` does not change this.
 */
function visible(ctx: Ctx, f: Found): boolean {
  if (f.zone === "hand") return f.side === ctx.actor;
  if (f.zone === "library") return isLookedAt(ctx.d, ctx.actor, f);
  return true;
}

/**
 * The card `id`, if the actor can see it. A hidden card is refused exactly like an id that does not exist,
 * before any other check, so no refusal tells them apart.
 */
function find(ctx: Ctx, id: unknown): Found {
  const f = isId(id) ? locate(ctx.d, id) : null;
  if (!f || !visible(ctx, f)) return refuse("no-card");
  return f;
}

/** The card `id`, checked: visible to the actor, in one of `zones`, and the actor's (or allowed). */
function touch(ctx: Ctx, id: unknown, zones?: readonly TableZone[]): Found {
  const f = find(ctx, id);
  if (zones && !zones.includes(f.zone)) refuse("wrong-zone");
  if (sideOf(f.card, f.zone) !== ctx.actor && !ctx.allowed) refuse("not-yours");
  return f;
}

function replace(d: Draft, f: Found, next: TableCard): void {
  const cards = pile(d, f.zone, f.side);
  cards[cards.indexOf(f.card)] = next;
}

function idList(raw: unknown): unknown[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_BATCH) return refuse("bad-action");
  if (new Set(raw).size !== raw.length) refuse("bad-action");
  return raw;
}

const isText = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= MAX_TEXT;

function checkFace(raw: unknown): TableFace {
  const f = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  if (!isText(f.oracleId) || !isText(f.name)) return refuse("bad-action");
  if (f.printingId !== undefined && !isText(f.printingId)) refuse("bad-action");
  return {
    oracleId: f.oracleId,
    name: f.name,
    ...(isText(f.printingId) && { printingId: f.printingId }),
  };
}

const delta = (raw: unknown): number => (isInt(raw, -MAX_DELTA, MAX_DELTA) ? raw : refuse("bad-action"));

const clampTotal = (n: number): number => Math.max(-MAX_DELTA, Math.min(MAX_DELTA, n));

/** A counter count; only own keys, so "constructor" or "toString" are plain counter names. */
const countOf = (counters: Readonly<Record<string, number>>, kind: string): number =>
  Object.hasOwn(counters, kind) ? (counters[kind] as number) : 0;

function bump(counters: Record<string, number>, kind: string, by: number): void {
  if (by > 0 && !Object.hasOwn(counters, kind) && Object.keys(counters).length >= MAX_COUNTER_KINDS)
    refuse("too-many");
  const next = Math.min(MAX_DELTA, Math.max(0, countOf(counters, kind) + by));
  if (next === 0) delete counters[kind];
  else counters[kind] = next;
}

const isControl = (ch: string): boolean => {
  const code = ch.charCodeAt(0);
  return code < 32 || code === 127;
};

function counterKind(raw: unknown): string {
  const kind = typeof raw === "string" ? raw.trim() : "";
  // "__proto__" cannot be an own key of a plain object, so it would be lost on assignment.
  if (!kind || kind === "__proto__" || kind.length > MAX_COUNTER_KIND || [...kind].some(isControl))
    refuse("bad-action");
  return kind;
}

/** Moves the top card of `p`'s library to their hand; false when the library is empty. */
function drawOne(d: Draft, p: MutPlayer): boolean {
  const top = p.zones.library.shift();
  if (!top) return false;
  p.zones.hand.push({ ...top, id: d.nextId++ });
  return true;
}

/**
 * Gives `seat`'s library fresh ids (`issueLibraryIds`), keeping every look at it pointed at the same cards.
 * Undo restores the old ids from the history.
 */
function renumberLibrary(d: Draft, seat: number): void {
  const p = d.players[seat] as MutPlayer;
  const old = p.zones.library;
  if (old.length === 0) return;
  const fresh = issueLibraryIds(old, d.seed, d.nextId);
  d.nextId += fresh.length;
  const newId = new Map(old.map((c, i) => [c.id, (fresh[i] as TableCard).id]));
  p.zones.library = fresh;
  d.looks = d.looks.map((l) =>
    l.library !== seat
      ? l
      : { ...l, ids: l.ids.map((id) => newId.get(id)).filter((id): id is number => id !== undefined) },
  );
}

function doShuffle(d: Draft, p: MutPlayer): void {
  p.zones.library = seededShuffle(p.zones.library, d.seed, d.shuffles++);
  d.looks = d.looks.filter((l) => l.library !== p.seat);
  renumberLibrary(d, p.seat);
}

/** Face down in exile, the card remembers who exiled it (CR 708.5); anywhere else it forgets. */
function withExiler(card: TableCard, zone: TableZone, actor: number): TableCard {
  const { exiledBy, ...rest } = card;
  return zone === "exile" && card.faceDown ? { ...rest, exiledBy: exiledBy ?? actor } : rest;
}

/** CR 708.9: shows a face-down card to everyone as it leaves the battlefield, or the stack other than by resolving. */
function reveal(d: Draft, card: TableCard): void {
  d.revealed = [...d.revealed, { owner: card.owner, face: { ...card.face } }].slice(-REVEAL_LIMIT);
}

const FACE_DOWN_ZONES: readonly TableZone[] = ["battlefield", "exile", "stack"];

/** The cards a move takes, in order. */
function moveSources(ctx: Ctx, cards: unknown): Found[] {
  if (Array.isArray(cards)) return idList(cards).map((id) => touch(ctx, id));
  const top = (typeof cards === "object" && cards !== null ? cards : {}) as Record<string, unknown>;
  const p = ownSeat(ctx, top.library ?? -1);
  if (!isInt(top.count, 1, MAX_BATCH)) refuse("bad-action");
  return p.zones.library
    .slice(0, top.count as number)
    .map((card) => ({ card, zone: "library" as const, side: p.seat }));
}

/** Clears attachments to `id` on every battlefield (the host left), except on cards moving with it. */
function detachFrom(d: Draft, id: number, moving: ReadonlySet<number>): void {
  for (const p of d.players) {
    p.zones.battlefield = p.zones.battlefield.map((c) =>
      c.attachedTo === id && !moving.has(c.id) ? { ...c, attachedTo: null } : c,
    );
  }
}

function move(ctx: Ctx, cards: unknown, to: Destination, faceDown: unknown): boolean {
  const { d } = ctx;
  if (typeof to !== "object" || to === null || !isZone(to.zone)) refuse("bad-action");
  if (to.player !== undefined && !isSeat(d, to.player)) refuse("no-player");
  if (to.at !== undefined && to.at !== "last" && !isInt(to.at, 0, Number.MAX_SAFE_INTEGER))
    refuse("bad-action");
  if (faceDown !== undefined && typeof faceDown !== "boolean") refuse("bad-action");
  const sources = moveSources(ctx, cards);
  const dest = to.zone;
  const controlled = dest === "battlefield" || dest === "stack";
  // Take every card out first, so a position in the destination counts only cards that stay.
  for (const f of sources) {
    const from = pile(d, f.zone, f.side);
    from.splice(from.indexOf(f.card), 1);
  }
  const moving = new Set(sources.map((f) => f.card.id));
  const cursor = new Map<TableCard[], number | "last">();
  const refilled = new Set<number>();
  let revealed = false;
  for (const f of sources) {
    const old = f.card;
    // CR 110.2: a permanent's controller is the player under whose control it entered; a spell resolving or a
    // permanent moved about keeps its controller. Other zones are the owner's (CR 400.3).
    const staysControlled = f.zone === "battlefield" || f.zone === "stack";
    const controller = controlled ? (to.player ?? (staysControlled ? old.controller : ctx.actor)) : old.owner;
    const target = pile(d, dest, controller);
    const changesZone = f.zone !== dest;
    // A face-down card stays face down when it moves within a zone or resolves (CR 708.4); otherwise it turns
    // face up unless the move says face down.
    const keepsFace = !changesZone || (f.zone === "stack" && dest === "battlefield");
    const down =
      FACE_DOWN_ZONES.includes(dest) && ((faceDown as boolean | undefined) ?? (keepsFace && old.faceDown));
    let next: TableCard;
    if (!changesZone) {
      next = withExiler({ ...old, controller, faceDown: down }, dest, ctx.actor);
    } else {
      if (old.faceDown && (f.zone === "battlefield" || (f.zone === "stack" && dest !== "battlefield"))) {
        reveal(d, old);
        revealed = true;
      }
      if (f.zone === "battlefield") detachFrom(d, old.id, moving);
      // CR 111.7, 704.5d: a token that leaves the battlefield ceases to exist.
      if (old.token && dest !== "battlefield") continue;
      // CR 400.7: a card that changes zones is a new object, with no memory of its past.
      const { exiledBy: _past, ...card } = old;
      next = withExiler(
        {
          ...card,
          id: d.nextId++,
          controller,
          tapped: false,
          faceDown: down,
          counters: {},
          attachedTo: null,
        },
        dest,
        ctx.actor,
      );
      // CR 903.8: casting a commander from the command zone raises its tax.
      if (old.commander !== null && f.zone === "command" && dest === "stack") {
        const casts = (d.players[old.owner] as MutPlayer).commanderCasts;
        casts[old.commander] = (casts[old.commander] ?? 0) + 1;
      }
    }
    const start = cursor.get(target) ?? to.at ?? (dest === "library" ? 0 : "last");
    const at = start === "last" ? target.length : Math.min(start, target.length);
    target.splice(at, 0, next);
    cursor.set(target, start === "last" ? "last" : at + 1);
    if (dest === "library") refilled.add(next.owner);
  }
  // A card put into a library must not be recognisable there by its id.
  for (const seat of refilled) renumberLibrary(d, seat);
  return revealed || sources.some((f) => f.zone === "library");
}

function attach(ctx: Ctx, card: unknown, to: unknown): void {
  const f = touch(ctx, card, ["battlefield"]);
  if (to !== null) {
    const host = find(ctx, to);
    if (host.zone !== "battlefield") refuse("wrong-zone");
    // No loops: the host may not be attached, directly or through others, to this card.
    for (let at: TableCard | undefined = host.card; at; ) {
      if (at.id === f.card.id) refuse("attach-loop");
      at = at.attachedTo === null ? undefined : locate(ctx.d, at.attachedTo)?.card;
    }
  }
  replace(ctx.d, f, { ...f.card, attachedTo: to as number | null });
}

function nextSeat(d: Draft): number {
  const n = d.players.length;
  for (let i = 1; i <= n; i++) {
    const s = (d.active + i) % n;
    if (!hasLost(d.players[s] as TablePlayer)) return s;
  }
  return d.active;
}

/** Runs one action on the draft; returns whether it showed hidden cards (see `UndoEntry.reveals`). */
function run(ctx: Ctx, a: TableAction): boolean {
  const { d } = ctx;
  switch (a.type) {
    case "draw": {
      const p = ownSeat(ctx, a.player);
      const count = a.count ?? 1;
      if (!isInt(count, 1, MAX_BATCH)) refuse("bad-action");
      for (let i = 0; i < count; i++) {
        // CR 704.5b: a player who tried to draw from an empty library loses.
        if (!drawOne(d, p)) p.drewFromEmpty = true;
      }
      return true;
    }
    case "mulligan": {
      const p = ownSeat(ctx, a.player);
      if (d.turn !== 0) refuse("mulligan-started");
      if (mulliganBottomCount(p.mulligans + 1) > OPENING_HAND) refuse("mulligan-limit");
      // CR 103.5: shuffle the hand into the library, then draw seven again.
      p.zones.library.push(...p.zones.hand.map((c) => ({ ...c, id: d.nextId++ })));
      p.zones.hand = [];
      doShuffle(d, p);
      for (let i = 0; i < OPENING_HAND; i++) drawOne(d, p);
      p.mulligans += 1;
      return true;
    }
    case "shuffle":
      doShuffle(d, ownSeat(ctx, a.player));
      return true;
    case "look": {
      const p = ownSeat(ctx, a.player);
      const count = a.count === "all" ? p.zones.library.length : a.count;
      if (!isInt(count, 0, Number.MAX_SAFE_INTEGER)) refuse("bad-action");
      d.looks = d.looks.filter((l) => !(l.viewer === ctx.actor && l.library === p.seat));
      // Fresh ids as a look starts, so the looker cannot match them with ids seen before.
      if (count > 0) renumberLibrary(d, p.seat);
      const lib = p.zones.library;
      if (count > 0)
        d.looks.push({
          viewer: ctx.actor,
          library: p.seat,
          ids: lib.slice(0, count).map((c) => c.id),
          inOrder: a.count !== "all",
        });
      return count > 0;
    }
    case "move":
      return move(ctx, a.cards, a.to, a.faceDown);
    case "tap": {
      if (typeof a.tapped !== "boolean") refuse("bad-action");
      for (const f of idList(a.cards).map((id) => touch(ctx, id, ["battlefield"]))) {
        replace(d, f, { ...f.card, tapped: a.tapped });
      }
      return false;
    }
    case "face": {
      if (typeof a.faceDown !== "boolean") refuse("bad-action");
      for (const f of idList(a.cards).map((id) => touch(ctx, id, FACE_DOWN_ZONES))) {
        replace(d, f, withExiler({ ...f.card, faceDown: a.faceDown }, f.zone, ctx.actor));
      }
      return false;
    }
    case "attach":
      attach(ctx, a.card, a.to);
      return false;
    case "counter": {
      const kind = counterKind(a.kind);
      const by = delta(a.delta);
      const t = (typeof a.target === "object" && a.target !== null ? a.target : {}) as Record<
        string,
        unknown
      >;
      if (t.card !== undefined) {
        const f = touch(ctx, t.card, ["battlefield", "graveyard", "exile", "command", "stack"]);
        const counters = { ...f.card.counters };
        bump(counters, kind, by);
        replace(d, f, { ...f.card, counters });
      } else {
        bump(ownSeat(ctx, t.player ?? -1).counters, kind, by);
      }
      return false;
    }
    case "token": {
      const p = ownSeat(ctx, a.player);
      const face = checkFace(a.face);
      const count = a.count ?? 1;
      if (!isInt(count, 1, MAX_BATCH)) refuse("bad-action");
      if (a.tapped !== undefined && typeof a.tapped !== "boolean") refuse("bad-action");
      if (count > MAX_TOKENS_PER_ACTION) refuse("too-many");
      const all = [...d.stack, ...d.players.flatMap((q) => PLAYER_ZONES.flatMap((z) => q.zones[z]))];
      const owned = all.filter((c) => c.token && c.owner === p.seat).length;
      if (owned + count > MAX_TOKENS_PER_PLAYER || all.length + count > MAX_OBJECTS) refuse("too-many");
      for (let i = 0; i < count; i++) {
        // CR 111.2: a token's owner is the player under whose control it was created.
        p.zones.battlefield.push({
          id: d.nextId++,
          owner: p.seat,
          controller: p.seat,
          face,
          token: true,
          commander: null,
          tapped: a.tapped ?? false,
          faceDown: false,
          counters: {},
          attachedTo: null,
        });
      }
      return false;
    }
    case "life": {
      const p = ownSeat(ctx, a.player);
      p.life = clampTotal(p.life + delta(a.delta));
      return false;
    }
    case "commanderDamage": {
      const p = ownSeat(ctx, a.player);
      const row = p.commanderDamage[seat(ctx, a.from)] as number[];
      if (!isInt(a.commander, 0, row.length - 1)) refuse("no-commander");
      const before = row[a.commander] as number;
      const after = Math.min(MAX_DELTA, Math.max(0, before + delta(a.delta)));
      row[a.commander] = after;
      // Commander damage is damage, so the life total moves with it (CR 120.3a).
      p.life = clampTotal(p.life - (after - before));
      return false;
    }
    case "tax": {
      const p = ownSeat(ctx, a.player);
      if (!isInt(a.commander, 0, p.commanderCasts.length - 1)) refuse("no-commander");
      const casts = p.commanderCasts[a.commander] as number;
      p.commanderCasts[a.commander] = Math.min(MAX_DELTA, Math.max(0, casts + delta(a.delta)));
      return false;
    }
    case "passTurn": {
      if (ctx.actor !== d.active && !ctx.allowed) refuse("not-your-turn");
      // Turn 0 is the mulligan stage: passing it starts turn 1 for the first player.
      if (d.turn > 0) d.active = nextSeat(d);
      d.turn += 1;
      d.looks = [];
      return false;
    }
    default:
      return refuse("bad-action");
  }
}

/**
 * Applies `action` by `actor` (a seat). Pure and deterministic: the input state is not changed, and the
 * same state, action, actor and options always give the same result. A refused action changes nothing, and
 * `apply` never throws: a bad action comes back as `{ ok: false, error }` with a `TableError` code.
 *
 * Only the host runs this, on the full state; guests never get the state (see `viewFor` and `viewDiff`).
 * Players act on their own things: cards they control on the battlefield or the stack, cards they own
 * elsewhere, their own life, counters and library. Anything else needs `options.allowed`, which the host
 * sets itself; an `allowed` field inside the action is ignored. Cards a player cannot see (another hand, a
 * library they are not looking at) do not exist for them, allowed or not.
 *
 * Undo is one global history (at most `UNDO_LIMIT` entries, most recent last), not one per player: only the
 * latest action can be taken back, and only by the player who did it, so an undo never rewrites what someone
 * else did after it. One that showed hidden cards (a draw, say) needs `allowed`. Each entry stores only what
 * its action changed (`TableChange`: the piles and player fields as they were). Undo restores the shuffle
 * count, so shuffling again after an undo gives the same order (undo cannot reroll a draw), but not
 * `nextId`: ids only grow, so no id is ever handed out twice.
 */
export function apply(
  state: TableState,
  action: TableAction,
  actor: number,
  options: ApplyOptions = {},
): ApplyResult {
  try {
    return applyChecked(state, action, actor, options.allowed === true);
  } catch (e) {
    // Anything other than a refusal (an action object that throws when read) is a bad action too.
    return { ok: false, error: e instanceof Refusal ? e.code : "bad-action" };
  }
}

function applyChecked(state: TableState, action: TableAction, actor: number, allowed: boolean): ApplyResult {
  if (!isInt(actor, 0, state.players.length - 1)) refuse("not-seated");
  if (typeof action !== "object" || action === null) refuse("bad-action");
  if (action.type === "undo") return { ok: true, state: undoLast(state, actor, allowed) };
  const ctx: Ctx = { d: draft(state), actor, allowed };
  const reveals = run(ctx, action);
  const entry = { actor, type: action.type, reveals, before: tableChange(state, ctx.d) };
  return { ok: true, state: { ...ctx.d, undo: [...state.undo, entry].slice(-UNDO_LIMIT) } };
}

function undoLast(state: TableState, actor: number, allowed: boolean): TableState {
  const last = state.undo[state.undo.length - 1];
  if (!last) return refuse("nothing-to-undo");
  if (last.actor !== actor && !allowed) refuse("not-your-undo");
  if (last.reveals && !allowed) refuse("undo-reveals");
  return { ...revert(state, last.before), undo: state.undo.slice(0, -1) };
}
