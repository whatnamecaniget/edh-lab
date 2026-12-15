/**
 * Seating and the start of the game (CR 103.1-103.3, 103.5, 903.6-903.7): validate decks, pick the starting
 * player, put commanders in the command zone, shuffle, draw seven. All randomness comes from `createRng`
 * streams derived from the game seed, so a game is reproducible from (seed, rosters, actions).
 */
import type { CompactCard } from "../../card.ts";
import {
  combinedColourIdentity,
  isBackground,
  isTimeLordDoctor,
  type PairRoute,
  validateCommanderPair,
} from "../../commander.ts";
import { type ValidationIssue, validateCommanderDeck } from "../../deck.ts";
import { createRng, deriveSeed } from "../../sim/rng.ts";
import { detectPregameHook } from "./pregame.ts";
import type {
  CardRef,
  GameSetup,
  PregameHook,
  SetupCommandEntry,
  SetupCommanderRole,
  SetupPlayer,
  SetupRoster,
  SetupSeatInput,
} from "./types.ts";

/** CR 903.7: the starting life total in a Commander game. */
export const SETUP_STARTING_LIFE = 40;
/** CR 103.5: starting hand size (drawing the opening hand). CR 103.4 is the starting life total. */
export const SETUP_HAND_SIZE = 7;
export const SETUP_MIN_PLAYERS = 2;
export const SETUP_MAX_PLAYERS = 8;

/** RNG stream ids (see `deriveSeed`): one for the starting player, one per player and shuffle. */
const STREAM_STARTING_PLAYER = 1;
const shuffleStream = (seat: number, n: number): number => 0x1000 + seat * 0x100 + n;

export interface SetupCreateOptions {
  seed: number;
  /** Seat that goes first; otherwise chosen at random from the seed (CR 103.1). */
  startingSeat?: number;
  /** Skip deck validation, for tests and house rules. Default false. */
  skipDeckValidation?: boolean;
}

export interface SetupSeatIssues {
  seat: number;
  id: string;
  issues: ValidationIssue[];
}

export type SetupCreateResult =
  | { ok: true; state: GameSetup }
  | { ok: false; errors: string[]; deckIssues: SetupSeatIssues[] };

/** Validation of one deck before it joins (CR 903.3, 903.5); reuses `validateCommanderDeck`. */
export function validateSetupDeck(input: SetupSeatInput): ValidationIssue[] {
  return validateCommanderDeck(input.deck).errors;
}

/** Deterministic Fisher-Yates over a copy, driven by the stream `stream` of `seed`. */
export function setupShuffle<T>(items: readonly T[], seed: number, stream: number): T[] {
  const rng = createRng(deriveSeed(seed, stream));
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const t = a[i] as T;
    a[i] = a[j] as T;
    a[j] = t;
  }
  return a;
}

/** Shuffles a player's library in place (their next shuffle stream) and counts it. */
export function shufflePlayerLibrary(player: SetupPlayer, seed: number): void {
  player.library = setupShuffle(player.library, seed, shuffleStream(player.seat, player.shuffles));
  player.shuffles += 1;
}

/** Moves `n` cards from the top of the library to the hand (fewer if the library runs out). */
export function drawCards(player: SetupPlayer, n: number): void {
  player.hand.push(...player.library.splice(0, n));
}

function commanderRoles(commanders: readonly CompactCard[]): {
  roles: SetupCommanderRole[];
  pairing: PairRoute | null;
} {
  const [a, b] = commanders;
  if (!a) return { roles: [], pairing: null };
  if (!b) return { roles: ["commander"], pairing: null };
  const pair = validateCommanderPair(a, b);
  const via = pair.ok ? (pair.via ?? null) : null;
  if (via === "background")
    return {
      roles: [isBackground(a) ? "background" : "commander", isBackground(b) ? "background" : "commander"],
      pairing: via,
    };
  if (via === "doctor") {
    return {
      roles: [
        isTimeLordDoctor(a) ? "commander" : "doctors_companion",
        isTimeLordDoctor(b) ? "commander" : "doctors_companion",
      ],
      pairing: via,
    };
  }
  return { roles: ["partner", "partner"], pairing: via };
}

function toRoster(input: SetupSeatInput): SetupRoster {
  const { commanders, cards, companion } = input.deck;
  const { roles, pairing } = commanderRoles(commanders);
  return {
    id: input.id,
    name: input.name,
    commanders: commanders.map((c, i) => ({ oid: c.oid, name: c.name, role: roles[i] ?? "commander" })),
    pairing,
    library: cards.map((e) => ({ oid: e.card.oid, name: e.card.name, qty: e.qty })),
    companion: companion ? { oid: companion.oid, name: companion.name } : null,
    colourIdentity: combinedColourIdentity(commanders),
  };
}

function collectHooks(inputs: readonly SetupSeatInput[]): Record<string, PregameHook> {
  const hooks: Record<string, PregameHook> = {};
  for (const { deck } of inputs) {
    const all = [...deck.cards.map((e) => e.card), ...deck.commanders];
    for (const card of all) {
      if (hooks[card.oid]) continue;
      const hook = detectPregameHook(card);
      if (hook) hooks[card.oid] = hook;
    }
  }
  return hooks;
}

function buildPlayer(roster: SetupRoster, seat: number): SetupPlayer {
  const command: SetupCommandEntry[] = roster.commanders.map((c, i) => ({
    id: `${seat}.c${i}`,
    oid: c.oid,
    name: c.name,
    role: c.role,
    castCount: 0,
  }));
  const library: CardRef[] = [];
  let n = 0;
  for (const e of roster.library) {
    for (let q = 0; q < e.qty; q++) library.push({ id: `${seat}.${n++}`, oid: e.oid, name: e.name });
  }
  return {
    seat,
    id: roster.id,
    name: roster.name,
    life: SETUP_STARTING_LIFE,
    library,
    hand: [],
    command,
    battlefield: [],
    exile: [],
    companion: roster.companion ? { id: `${seat}.k`, ...roster.companion } : null,
    pairing: roster.pairing,
    colourIdentity: roster.colourIdentity,
    mulligans: 0,
    shuffles: 0,
    kept: false,
    revealed: [],
    status: "active",
  };
}

function isSeat(n: unknown, count: number): boolean {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < count;
}

/** Seat order rotated so the starting player is first. */
export function rotateTurnOrder(count: number, startingSeat: number): number[] {
  return Array.from({ length: count }, (_, i) => (startingSeat + i) % count);
}

/** The shared builder for `createSetup` and `restartSetup`: shuffle, draw seven, open the first mulligan round. */
export function buildSetup(
  rosters: readonly SetupRoster[],
  hooks: Record<string, PregameHook>,
  seed: number,
  gameNumber: number,
  startingSeat?: number,
): GameSetup {
  const count = rosters.length;
  const chosen = startingSeat !== undefined;
  const start = chosen ? startingSeat : createRng(deriveSeed(seed, STREAM_STARTING_PLAYER)).int(count);
  const players = rosters.map((r, i) => buildPlayer(r, i));
  for (const p of players) {
    shufflePlayerLibrary(p, seed);
    drawCards(p, SETUP_HAND_SIZE);
  }
  const turnOrder = rotateTurnOrder(count, start);
  return {
    version: 1,
    gameNumber,
    seed,
    startingSeat: start,
    turnOrder,
    players,
    phase: "mulligan",
    mulligan: { round: 1, queue: [...turnOrder], mulliganing: [] },
    pregameQueue: [],
    hooks,
    freeMulligans: count > 2 ? 1 : 0,
    startingPlayerSkipsFirstDraw: count === 2,
    events: [{ type: "starting_player", seat: start, chosen }],
    winner: null,
    rosters: rosters.map((r) => structuredClone(r)),
  };
}

/** Seats the pod, validates each deck, and deals opening hands. Returns errors instead of throwing. */
export function createSetup(seats: readonly SetupSeatInput[], opts: SetupCreateOptions): SetupCreateResult {
  const errors: string[] = [];
  if (seats.length < SETUP_MIN_PLAYERS || seats.length > SETUP_MAX_PLAYERS) {
    errors.push(`A pod needs ${SETUP_MIN_PLAYERS} to ${SETUP_MAX_PLAYERS} players; got ${seats.length}.`);
  }
  if (new Set(seats.map((s) => s.id)).size !== seats.length) errors.push("Player ids must be unique.");
  if (
    opts.startingSeat !== undefined &&
    !(Number.isInteger(opts.startingSeat) && opts.startingSeat >= 0 && opts.startingSeat < seats.length)
  ) {
    errors.push(`Starting seat ${opts.startingSeat} is not at the table.`);
  }
  const deckIssues: SetupSeatIssues[] = [];
  if (!opts.skipDeckValidation) {
    seats.forEach((s, seat) => {
      const issues = validateSetupDeck(s);
      if (issues.length > 0) deckIssues.push({ seat, id: s.id, issues });
    });
  } else {
    seats.forEach((s, seat) => {
      if (s.deck.commanders.length === 0)
        deckIssues.push({ seat, id: s.id, issues: validateSetupDeck(s).slice(0, 1) });
    });
  }
  if (errors.length > 0 || deckIssues.length > 0) return { ok: false, errors, deckIssues };
  const rosters = seats.map(toRoster);
  return { ok: true, state: buildSetup(rosters, collectHooks(seats), opts.seed, 1, opts.startingSeat) };
}

export interface SetupRestartOptions {
  /** New seed; default derived from the old seed and game number. */
  seed?: number;
  /** Who goes first; default random from the new seed. */
  startingSeat?: number;
}

/** A fresh game with the same pod and decks (everyone who conceded or left sits down again). */
export type SetupRestartResult = { ok: true; state: GameSetup } | { ok: false; error: string };

/** A fresh game with the same pod and decks (everyone who conceded or left sits down again). */
export function restartSetup(prev: GameSetup, opts: SetupRestartOptions = {}): SetupRestartResult {
  if (opts.startingSeat !== undefined && !isSeat(opts.startingSeat, prev.rosters.length)) {
    return { ok: false, error: `Starting seat ${opts.startingSeat} is not at the table.` };
  }
  const gameNumber = prev.gameNumber + 1;
  const seed = opts.seed ?? deriveSeed(prev.seed, gameNumber);
  return { ok: true, state: buildSetup(prev.rosters, prev.hooks, seed, gameNumber, opts.startingSeat) };
}
