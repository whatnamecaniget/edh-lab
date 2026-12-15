/**
 * The setup state machine (CR 103.5 mulligans, 103.6 pregame actions, 800.4 leaving the game).
 *
 *   mulligan --(all keep)--> pregame --(all done)--> ready        (any phase --(one player left)--> ended)
 *
 * Mulligan rounds: in turn order starting with the starting player, each undecided player says keep or
 * mulligan. When everyone in the round has decided, the mulligans happen together (hand into library,
 * shuffle, draw seven) and a new round opens for those players only. A player who keeps bottoms one card
 * per mulligan beyond the free ones (London mulligan, CR 103.5; the first mulligan is free in multiplayer,
 * CR 103.5c). `applySetupAction` never mutates its input and returns an error string for illegal moves.
 */
import { drawCards, SETUP_HAND_SIZE, shufflePlayerLibrary } from "./create.ts";
import { optionsFor } from "./pregame.ts";
import type { GameSetup, SetupAction, SetupActionResult, SetupPlayer } from "./types.ts";

const fail = (error: string): SetupActionResult => ({ ok: false, error });

/** Cards a player must put on the bottom when they keep (CR 103.5). */
export function setupBottomCount(state: GameSetup, seat: number): number {
  const p = state.players[seat];
  // Capped at the cards in hand so a tiny library (skipDeckValidation) can never make keeping impossible.
  return p ? Math.min(p.hand.length, Math.max(0, p.mulligans - state.freeMulligans)) : 0;
}

/**
 * Most mulligans a player can take: seven paid ones, which leaves an empty hand after bottoming. So 7 in a
 * two-player game and 8 in multiplayer (the free one comes first).
 */
export function setupMaxMulligans(state: GameSetup): number {
  return SETUP_HAND_SIZE + state.freeMulligans;
}

/** The seat whose decision the machine is waiting for, or null when none is needed. */
export function setupActor(state: GameSetup): number | null {
  if (state.phase === "mulligan") return state.mulligan.queue[0] ?? null;
  if (state.phase === "pregame") return state.pregameQueue[0] ?? null;
  return null;
}

/** Seats that have not conceded or left, in turn order. */
export function setupActiveSeats(state: GameSetup): number[] {
  return state.turnOrder.filter((s) => state.players[s]?.status === "active");
}

function player(state: GameSetup, seat: number): SetupPlayer | undefined {
  return state.players[seat];
}

function closeMulliganRound(s: GameSetup): void {
  const redo = s.turnOrder.filter((seat) => s.mulligan.mulliganing.includes(seat));
  for (const seat of redo) {
    const p = s.players[seat] as SetupPlayer;
    p.library.push(...p.hand.splice(0));
    shufflePlayerLibrary(p, s.seed);
    drawCards(p, SETUP_HAND_SIZE);
  }
  if (redo.length > 0) {
    s.mulligan = { round: s.mulligan.round + 1, queue: redo, mulliganing: [] };
    return;
  }
  s.mulligan = { round: s.mulligan.round, queue: [], mulliganing: [] };
  s.pregameQueue = setupActiveSeats(s).filter(
    (seat) => optionsFor(s, s.players[seat] as SetupPlayer).length > 0,
  );
  s.phase = s.pregameQueue.length > 0 ? "pregame" : "ready";
}

/** Closes finished rounds and phases after any change to the queues. */
function settle(s: GameSetup): void {
  const live = setupActiveSeats(s);
  if (s.phase !== "ended" && live.length <= 1 && s.players.length > 1) {
    s.phase = "ended";
    const w = live[0];
    if (w !== undefined) {
      s.winner = w;
      s.events.push({ type: "winner", seat: w });
    }
    return;
  }
  if (s.phase === "mulligan" && s.mulligan.queue.length === 0) closeMulliganRound(s);
  if (s.phase === "pregame" && s.pregameQueue.length === 0) s.phase = "ready";
}

function dropSeat(s: GameSetup, seat: number): void {
  const p = s.players[seat] as SetupPlayer;
  s.mulligan.queue = s.mulligan.queue.filter((x) => x !== seat);
  s.mulligan.mulliganing = s.mulligan.mulliganing.filter((x) => x !== seat);
  s.pregameQueue = s.pregameQueue.filter((x) => x !== seat);
  // CR 800.4a: a player who leaves takes their cards with them.
  p.library = [];
  p.hand = [];
  p.command = [];
  p.battlefield = [];
  p.exile = [];
  p.companion = null;
  // CR 800.4a: the player leaves the turn order. If it was the starting player, the first active seat
  // in turn order becomes the starting player (this also feeds "not the starting player" pregame checks).
  s.turnOrder = s.turnOrder.filter((x) => x !== seat);
  const first = s.turnOrder[0];
  if (seat === s.startingSeat && first !== undefined) s.startingSeat = first;
}

function doMulligan(s: GameSetup, seat: number): SetupActionResult {
  const p = s.players[seat] as SetupPlayer;
  if (s.phase !== "mulligan") return fail("Mulligans are over.");
  if (s.mulligan.queue[0] !== seat) return fail("It is not that player's turn to decide.");
  if (p.mulligans >= setupMaxMulligans(s)) return fail("No cards left to mulligan: keep.");
  s.mulligan.queue.shift();
  s.mulligan.mulliganing.push(seat);
  const number = p.mulligans + 1;
  p.mulligans = number;
  s.events.push({ type: "mulligan", seat, round: s.mulligan.round, number, free: number <= s.freeMulligans });
  return { ok: true, state: s };
}

function doKeep(s: GameSetup, seat: number, bottom: readonly string[] = []): SetupActionResult {
  const p = s.players[seat] as SetupPlayer;
  if (s.phase !== "mulligan") return fail("Mulligans are over.");
  if (s.mulligan.queue[0] !== seat) return fail("It is not that player's turn to decide.");
  const need = setupBottomCount(s, seat);
  if (bottom.length !== need) return fail(`Put exactly ${need} card(s) on the bottom; got ${bottom.length}.`);
  if (new Set(bottom).size !== bottom.length) return fail("The same card was listed twice.");
  const picked = bottom.map((id) => p.hand.find((c) => c.id === id));
  if (picked.some((c) => !c)) return fail("Every bottomed card must be in the player's hand.");
  p.hand = p.hand.filter((c) => !bottom.includes(c.id));
  for (const c of picked) if (c) p.library.push(c);
  p.kept = true;
  s.mulligan.queue.shift();
  s.events.push({ type: "keep", seat, round: s.mulligan.round, bottomed: need });
  return { ok: true, state: s };
}

function doPregame(
  s: GameSetup,
  seat: number,
  play: { cardId: string; exile?: string[] }[],
): SetupActionResult {
  const p = s.players[seat] as SetupPlayer;
  if (s.phase !== "pregame") return fail("Not in the pregame step.");
  if (s.pregameQueue[0] !== seat) return fail("It is not that player's turn for pregame actions.");
  const options = optionsFor(s, p);
  const used = new Set<string>();
  const exiled: string[] = [];
  const played: string[] = [];
  for (const { cardId, exile = [] } of play) {
    const opt = options.find((o) => o.cardId === cardId);
    if (!opt) return fail("That card has no pregame action available.");
    if (used.has(cardId)) return fail("The same card was used twice.");
    used.add(cardId);
    if (opt.kind === "mulligan_alternative") return fail("That is not a pregame action.");
    const need = opt.exileFromHand ?? 0;
    if (exile.length !== need) return fail(`${opt.name} needs ${need} card(s) exiled from hand.`);
    if (exile.some((id) => id === cardId || !p.hand.some((c) => c.id === id))) {
      return fail("Exiled cards must be other cards in hand.");
    }
    exiled.push(...exile);
    played.push(cardId);
  }
  if (new Set(exiled).size !== exiled.length || exiled.some((id) => used.has(id))) {
    return fail("A card cannot pay for two abilities or be played and exiled.");
  }
  for (const cardId of played) {
    const opt = options.find((o) => o.cardId === cardId);
    const card = p.hand.find((c) => c.id === cardId);
    if (!opt || !card) continue;
    if (opt.kind === "reveal_opening_hand") {
      p.revealed.push(cardId);
    } else if (opt.kind === "begin_on_battlefield") {
      p.hand = p.hand.filter((c) => c.id !== cardId);
      p.battlefield.push(card);
    }
    // "manual" hooks are recorded in the event; the table resolves them by hand.
  }
  for (const id of exiled) {
    const c = p.hand.find((x) => x.id === id);
    if (c) p.exile.push(c);
    p.hand = p.hand.filter((x) => x.id !== id);
  }
  s.pregameQueue.shift();
  s.events.push(
    played.length === 0 ? { type: "pregame_pass", seat } : { type: "pregame", seat, played, exiled },
  );
  return { ok: true, state: s };
}

function doLeave(s: GameSetup, seat: number, how: "concede" | "leave"): SetupActionResult {
  const p = s.players[seat] as SetupPlayer;
  if (s.phase === "ended") return fail("The game is over.");
  if (p.status !== "active") return fail("That player has already left.");
  p.status = how === "concede" ? "conceded" : "left";
  dropSeat(s, seat);
  s.events.push({ type: how, seat });
  return { ok: true, state: s };
}

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Checks an untrusted payload (guests send these over the relay). Returns the action or a reason. */
export function parseSetupAction(raw: unknown): SetupAction | string {
  if (!isObj(raw)) return "Action must be an object.";
  const { type, seat } = raw;
  if (!isInt(seat)) return "Action needs an integer seat.";
  switch (type) {
    case "mulligan":
    case "concede":
    case "leave":
      return { type, seat };
    case "keep": {
      if (raw.bottom !== undefined && !isStrings(raw.bottom)) return "bottom must be a list of card ids.";
      return raw.bottom === undefined ? { type, seat } : { type, seat, bottom: raw.bottom };
    }
    case "pregame": {
      if (!Array.isArray(raw.play)) return "play must be a list.";
      const play: { cardId: string; exile?: string[] }[] = [];
      for (const item of raw.play as unknown[]) {
        if (!isObj(item) || typeof item.cardId !== "string") return "Each play needs a cardId.";
        if (item.exile !== undefined && !isStrings(item.exile)) return "exile must be a list of card ids.";
        play.push(
          item.exile === undefined ? { cardId: item.cardId } : { cardId: item.cardId, exile: item.exile },
        );
      }
      return { type, seat, play };
    }
    default:
      return "Unknown action type.";
  }
}

/** Applies one decision. Never throws and never mutates `state`: a new state or an error message. */
export function applySetupAction(state: GameSetup, rawAction: SetupAction): SetupActionResult {
  const action = parseSetupAction(rawAction);
  if (typeof action === "string") return fail(action);
  if (!player(state, action.seat)) return fail("No such seat.");
  if (state.players[action.seat]?.status !== "active") return fail("That player has left the game.");
  const s = structuredClone(state);
  let res: SetupActionResult;
  switch (action.type) {
    case "mulligan":
      res = doMulligan(s, action.seat);
      break;
    case "keep":
      res = doKeep(s, action.seat, action.bottom);
      break;
    case "pregame":
      res = doPregame(s, action.seat, action.play);
      break;
    case "concede":
      res = doLeave(s, action.seat, "concede");
      break;
    case "leave":
      res = doLeave(s, action.seat, "leave");
      break;
    default:
      return fail("Unknown action type.");
  }
  if (!res.ok) return res;
  settle(s);
  return { ok: true, state: s };
}

/** Folds a list of actions over a state; stops at the first illegal one. Deterministic replay helper. */
export function replaySetup(
  state: GameSetup,
  actions: readonly SetupAction[],
): { ok: true; state: GameSetup } | { ok: false; error: string; index: number; state: GameSetup } {
  let cur = state;
  for (let i = 0; i < actions.length; i++) {
    const res = applySetupAction(cur, actions[i] as SetupAction);
    if (!res.ok) return { ok: false, error: res.error, index: i, state: cur };
    cur = res.state;
  }
  return { ok: true, state: cur };
}
