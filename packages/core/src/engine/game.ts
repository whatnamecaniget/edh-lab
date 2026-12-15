/**
 * Creating a game and the setup phase (T-164): seating, opening hands, London mulligans and opening-hand
 * actions run in the setup module; the table (T-141) is rebuilt from it after every step, so every seat's view
 * works the same before and after the first turn. When setup is ready the turn module starts turn 1.
 */
import type { CompactCard } from "../card.ts";
import type { DeckEntry } from "../deck.ts";
import * as setupRules from "../rules/setup/index.ts";
import type { CardRef, GameSetup } from "../rules/setup/types.ts";
import * as turn from "../rules/turn/index.ts";
import { deriveSeed } from "../sim/rng.ts";
import { issueLibraryIds } from "../table/state.ts";
import type { TableCard, TableFace, TablePlayer, TableState } from "../table/types.ts";
import { type Ctx, emit, endGame, pid, set, turnCtx } from "./core.ts";
import { handleTurnEvents } from "./flow.ts";
import type { CreateGameOptions, CreateGameResult, GameSeatInput, GameState } from "./types.ts";
import { DEFAULT_STOPS } from "./types.ts";

/** Seed stream of the table's own shuffles and library ids, apart from the setup module's streams. */
const TABLE_STREAM = 0x7ab1e;
const MAX_NAME = 60;
const RULE_MODES = ["strict", "assist", "off"] as const;

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

function isCard(x: unknown): x is CompactCard {
  return (
    isObj(x) &&
    typeof x.oid === "string" &&
    x.oid.length > 0 &&
    x.oid.length <= 100 &&
    typeof x.name === "string" &&
    typeof x.type === "string" &&
    typeof x.text === "string" &&
    typeof x.mc === "string" &&
    typeof x.layout === "string" &&
    typeof x.ci === "string" &&
    Array.isArray(x.kw)
  );
}

function deckOf(
  seat: GameSeatInput,
  errors: string[],
  who: string,
): { commanders: CompactCard[]; cards: DeckEntry[] } {
  const commanders: CompactCard[] = [];
  const byOid = new Map<string, DeckEntry>();
  if (!Array.isArray(seat.commanders) || seat.commanders.length < 1 || seat.commanders.length > 2)
    errors.push(`${who}: one or two commanders.`);
  for (const e of Array.isArray(seat.commanders) ? seat.commanders : []) {
    if (!isObj(e) || !isCard(e.card)) errors.push(`${who}: a commander is not a card.`);
    else commanders.push(e.card);
  }
  if (!Array.isArray(seat.cards) || seat.cards.length > 500) errors.push(`${who}: the deck must be a list.`);
  for (const e of Array.isArray(seat.cards) ? seat.cards : []) {
    if (!isObj(e) || !isCard(e.card)) {
      errors.push(`${who}: a deck entry is not a card.`);
      continue;
    }
    const qty = e.qty ?? 1;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 100) {
      errors.push(`${who}: bad quantity for ${e.card.name}.`);
      continue;
    }
    const prev = byOid.get(e.card.oid);
    byOid.set(e.card.oid, { card: prev?.card ?? e.card, qty: (prev?.qty ?? 0) + qty });
  }
  return { commanders, cards: [...byOid.values()] };
}

/**
 * A new game (CR 103): decks checked (CR 903.5), commanders in the command zone (CR 903.6), libraries
 * shuffled and seven cards drawn from the seed, 40 life (CR 903.7). The game starts in setup: every player
 * keeps or mulligans (CR 103.5) before turn 1. Never throws.
 */
export function createGame(seats: readonly GameSeatInput[], opts: CreateGameOptions): CreateGameResult {
  try {
    return create(seats, opts);
  } catch (e) {
    return {
      ok: false,
      errors: [`Could not create the game: ${e instanceof Error ? e.message : "bad input"}`],
    };
  }
}

function create(seats: readonly GameSeatInput[], opts: CreateGameOptions): CreateGameResult {
  const errors: string[] = [];
  if (!Array.isArray(seats) || seats.length < 2 || seats.length > 8)
    return { ok: false, errors: ["A game needs 2 to 8 players."] };
  if (!isObj(opts) || typeof opts.seed !== "number" || !Number.isInteger(opts.seed))
    return { ok: false, errors: ["The seed must be a whole number."] };
  const ruleMode = opts.ruleMode ?? "strict";
  if (!RULE_MODES.includes(ruleMode)) return { ok: false, errors: ["Unknown rule mode."] };
  const names: string[] = [];
  const cards: Record<string, CompactCard> = {};
  const printings: Record<string, string> = {};
  const inputs = seats.map((seat, i) => {
    const who = `Seat ${i + 1}`;
    const name = isObj(seat) && typeof seat.name === "string" ? seat.name.trim().slice(0, MAX_NAME) : "";
    names.push(name || who);
    const deck = deckOf(
      isObj(seat) ? (seat as unknown as GameSeatInput) : ({} as GameSeatInput),
      errors,
      who,
    );
    for (const c of [...deck.commanders, ...deck.cards.map((e) => e.card)]) cards[c.oid] = c;
    for (const e of [...(seat.commanders ?? []), ...(seat.cards ?? [])]) {
      if (isObj(e) && isCard(e.card) && typeof e.printingId === "string" && e.printingId.length <= 100)
        printings[`${i}:${e.card.oid}`] = e.printingId;
    }
    return { id: pid(i), name: names[i] as string, deck };
  });
  if (errors.length > 0) return { ok: false, errors };
  const created = setupRules.createSetup(inputs, {
    seed: opts.seed,
    ...(opts.startingSeat !== undefined ? { startingSeat: opts.startingSeat } : {}),
    ...(opts.skipDeckValidation ? { skipDeckValidation: true } : {}),
  });
  if (!created.ok) {
    return {
      ok: false,
      errors: [
        ...created.errors,
        ...created.deckIssues.flatMap((d) => d.issues.map((i) => `${names[d.seat] ?? d.id}: ${i.message}`)),
      ],
    };
  }
  const base = { seed: opts.seed, cards, printings, names };
  const built = tableFromSetup(base, created.state, null);
  const n = seats.length;
  const state: GameState = {
    v: 1,
    ruleMode,
    seed: opts.seed,
    phase: "setup",
    names,
    setup: created.state,
    setupIds: built.setupIds,
    table: built.table,
    turn: null,
    cards,
    printings,
    permanents: {},
    stack: {},
    decisions: [],
    combat: null,
    pools: Array.from({ length: n }, () => ({ units: [] })),
    autoPass: Array.from({ length: n }, () => true),
    autoPassStops: Array.from({ length: n }, () => DEFAULT_STOPS),
    holds: Array.from({ length: n }, () => false),
    left: Array.from({ length: n }, () => null),
    result: null,
    tick: 0,
    turnStarts: Array.from({ length: n }, () => null),
    commandersSeen: [],
    nextDecision: 1,
    seq: 0,
    log: [],
    history: [],
    undoRequest: null,
  };
  return { ok: true, state };
}

interface TableBase {
  readonly seed: number;
  readonly cards: Readonly<Record<string, CompactCard>>;
  readonly printings: Readonly<Record<string, string>>;
  readonly names: readonly string[];
}

/**
 * The table for a setup state. Cards that stay outside the library keep their table ids; the library always
 * gets a fresh block of ids in a seeded order (`issueLibraryIds`), so ids say nothing about library order.
 */
export function tableFromSetup(
  g: TableBase,
  setup: GameSetup,
  prev: { table: TableState; setupIds: Readonly<Record<string, string>> } | null,
): { table: TableState; setupIds: Record<string, string> } {
  const reuse = new Map<string, number>();
  if (prev) for (const [tid, sid] of Object.entries(prev.setupIds)) reuse.set(sid, Number(tid));
  let nextId = prev ? prev.table.nextId : 1;
  const setupIds: Record<string, string> = {};
  const tableSeed = deriveSeed(g.seed, TABLE_STREAM);
  const face = (seat: number, oid: string, name: string): TableFace => {
    const printingId = g.printings[`${seat}:${oid}`];
    const ci = g.cards[oid]?.ci;
    return {
      oracleId: oid,
      name,
      ...(printingId ? { printingId } : {}),
      ...(ci !== undefined ? { ci } : {}),
    };
  };
  const make = (seat: number, ref: CardRef, commander: number | null, id: number): TableCard => ({
    id,
    owner: seat,
    controller: seat,
    face: face(seat, ref.oid, ref.name),
    token: false,
    commander,
    tapped: false,
    faceDown: false,
    counters: {},
    attachedTo: null,
  });
  const shown = (seat: number, ref: CardRef, commander: number | null): TableCard => {
    let id = reuse.get(ref.id);
    if (id === undefined) id = nextId++;
    setupIds[String(id)] = ref.id;
    return make(seat, ref, commander, id);
  };
  const players: TablePlayer[] = setup.players.map((sp) => {
    const seat = sp.seat;
    const roster = setup.rosters[seat];
    const commanders = (roster?.commanders ?? []).map((cm) => face(seat, cm.oid, cm.name));
    const commandIndex = (ref: CardRef): number =>
      Math.max(
        0,
        (roster?.commanders ?? []).findIndex((cm) => cm.oid === ref.oid),
      );
    const command = sp.command.map((e) => shown(seat, e, commandIndex(e)));
    const hand = sp.hand.map((r) => shown(seat, r, null));
    const battlefield = sp.battlefield.map((r) => shown(seat, r, null));
    const exile = sp.exile.map((r) => shown(seat, r, null));
    const library = issueLibraryIds(
      sp.library.map((r) => make(seat, r, null, 0)),
      tableSeed,
      nextId,
    );
    nextId += library.length;
    return {
      seat,
      name: g.names[seat] ?? sp.name,
      life: sp.life,
      commanders,
      commanderCasts: commanders.map(() => 0),
      commanderDamage: setup.rosters.map((r) => r.commanders.map(() => 0)),
      counters: {},
      mulligans: sp.mulligans,
      drewFromEmpty: false,
      zones: { library, hand, battlefield, graveyard: [], exile, command },
    };
  });
  const start = setup.startingSeat;
  const table: TableState = {
    v: 1,
    seed: tableSeed,
    shuffles: prev?.table.shuffles ?? 0,
    nextId,
    turn: 0,
    active: start,
    firstPlayer: start,
    players,
    stack: [],
    looks: [],
    revealed: [],
    undo: [],
  };
  return { table, setupIds };
}

/** Applies a setup action; rebuilds the table; starts the game when every player is ready. */
export function setupStep(c: Ctx, action: setupRules.SetupAction): string | null {
  const s = c.g.setup;
  if (!s) return "The game has already started.";
  const r = setupRules.applySetupAction(structuredClone(s), action);
  if (!r.ok) return r.error;
  const built = tableFromSetup(c.g, r.state, { table: c.g.table, setupIds: c.g.setupIds });
  set(c, { setup: r.state, table: built.table, setupIds: built.setupIds });
  for (const e of r.state.events.slice(s.events.length)) {
    const who = c.g.names[(e as { seat: number }).seat] ?? "A player";
    if (e.type === "mulligan")
      emit(c, "mulligan", `${who} mulligans (${e.number}${e.free ? ", free" : ""}).`, {
        seat: e.seat,
        cr: e.free ? "103.5c" : "103.5",
      });
    else if (e.type === "keep")
      emit(c, "keep", `${who} keeps${e.bottomed ? ` and puts ${e.bottomed} on the bottom` : ""}.`, {
        seat: e.seat,
        cr: "103.5",
      });
    else if (e.type === "pregame")
      emit(c, "pregame", `${who} uses opening-hand actions.`, { seat: e.seat, cr: "103.6" });
    else if (e.type === "pregame_pass")
      emit(c, "pregame", `${who} takes no opening-hand action.`, { seat: e.seat, cr: "103.6" });
    else if (e.type === "concede") emit(c, "left", `${who} conceded.`, { seat: e.seat, cr: "104.3a" });
  }
  if (r.state.phase === "ended") {
    set(c, {
      left: c.g.left.map((l, i) =>
        r.state.players[i]?.status !== "active" ? (l ?? { reason: "conceded", turn: 0, cr: "104.3a" }) : l,
      ),
    });
    endGame(c, r.state.winner, "last player standing");
  } else if (r.state.phase === "ready") beginPlay(c);
  return null;
}

/** CR 103.8: setup is done, turn 1 starts. */
function beginPlay(c: Ctx): void {
  const s = c.g.setup as GameSetup;
  let t = turn.createTurnState({
    seats: c.g.names.map((_, i) => pid(i)),
    startingPlayer: pid(s.startingSeat),
    seed: c.g.seed,
  });
  const left = c.g.left.slice();
  for (const p of s.players) {
    if (p.status === "active") continue;
    t = turn.eliminatePlayer(t, pid(p.seat)).state;
    left[p.seat] = left[p.seat] ?? { reason: "conceded", turn: 0, cr: "104.3a" };
  }
  set(c, {
    phase: "playing",
    setup: null,
    setupIds: {},
    turn: t,
    left,
    table: { ...c.g.table, active: s.startingSeat, firstPlayer: s.startingSeat },
  });
  emit(c, "start", `The game begins. ${c.g.names[s.startingSeat] ?? "A player"} goes first.`, {
    seat: s.startingSeat,
    cr: "103.1",
  });
  const r = turn.startGame(t, turnCtx(c));
  set(c, { turn: r.state });
  handleTurnEvents(c, r.events);
}
