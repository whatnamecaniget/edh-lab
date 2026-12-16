/**
 * The rules engine (`@edh-lab/core` engine, T-171) and its bots (T-174) as a `GameKind` for the table session.
 * The session never looks inside the state: it passes each seat's intents to `apply` as that seat, sends
 * each seat `viewFor(seat)` (the engine's `viewForSeat`, then diffs of it: the engine's `engineDiff` is the
 * same T-141 `viewDiff` the session uses for every game) and its decisions as its own `prompt`.
 *
 * - The actor is the seat the session proved; an intent never names one (the engine refuses unknown fields).
 * - `abstainUndo` goes through only with `host: true`, which the session sets for its own calls, never for a
 *   relayed message.
 * - Undo is the engine's own vote (`vote`, `voteIntent`): the session mirrors it as its request.
 * - Bots: `botDelay` / `botMove` play one intent at a time for a seat the session drives, from that seat's
 *   own sight only (`engine.bots`). The engine's safe fallbacks and a loop guard keep them from stalling.
 */
import { engine } from "@edh-lab/core";
import type { BotMove, GameHost, GameKind, GameOutcome, GameResult, GameVote } from "../session/game";
import { isRecord, type JsonValue } from "../session/wire";

type GameState = engine.GameState;
type GameEvent = engine.GameEvent;
type Intent = engine.Intent;
type BotLevel = engine.bots.BotLevel;
type Rng = engine.bots.Rng;

export const ENGINE_KIND = "engine/1";
/**
 * The effect runtime (T-172) the table plays with: spells and abilities the interpreter reads resolve by
 * themselves and ask the seat for its choices as `effect` decisions (scry, search, "you may", modes); what it
 * can't read opens a manual window. Views, legal moves, bots and every move use the same one.
 */
export const RUNTIME: engine.AbilityRuntime = engine.effectsRuntime;
export const RULE_MODES: readonly engine.RuleMode[] = ["strict", "assist", "off"];
export const BOT_LEVELS: readonly BotLevel[] = engine.bots.BOT_LEVELS;
/** Bots need the rules: in "off" mode the engine waits on nobody, so nothing would drive them. */
export const BOT_RULE_MODES: readonly engine.RuleMode[] = ["strict", "assist"];

/** A deck as the engine takes it (plain JSON: the lobby stores it with the seat). */
export interface EngineDeck {
  commanders: engine.GameCardInput[];
  cards: engine.GameCardInput[];
}

/**
 * Events per page of the log in a view. The engine's view shows the last 60 events, a window that slides by
 * one on every event, so its diff rewrites every line each time. The adapter shows the events from the start
 * of the previous page instead (30 to 60 lines): new events append, and once a page the head is cut.
 */
export const LOG_PAGE = 30;

/** Same non-progressing intent at most this often in one stretch of a bot's turn (as `runBotTurn`). */
const REPEATS = 3;
/** Moves in one stretch before a bot is held to the safe choices (as `runBotTurn`'s step cap). */
const STRETCH = 200;
const SAFE = new Set<string>(["passPriority", "answerDecision", "declareAttackers", "declareBlockers"]);

const WORDS: Record<string, string> = {
  keepHand: "kept a hand",
  mulligan: "took a mulligan",
  pregameAction: "used an opening-hand action",
  playLand: "played a land",
  castSpell: "cast a spell",
  activateAbility: "activated an ability",
  passPriority: "passed",
  declareAttackers: "declared attackers",
  declareBlockers: "declared blockers",
  assignCombatDamage: "assigned combat damage",
  answerDecision: "made a choice",
  manual: "did something by hand",
  requestManual: "took a manual action",
  animate: "made a permanent a creature",
  concede: "conceded",
  requestUndo: "asked to undo",
  answerUndo: "answered the undo request",
  cancelUndo: "withdrew the undo request",
  abstainUndo: "could not answer the undo request",
  setAutoPass: "changed auto-pass",
  holdPriority: "holds priority",
};

const UNDO = new Set(["requestUndo", "answerUndo", "cancelUndo", "abstainUndo"]);

/** Think time when answering another player's spell or ability, plus up to `JITTER_MS`. */
export const REACT_MS = 900;
const JITTER_MS = 300;
const jitter = (seq: number, seat: number): number =>
  (Math.imul((seq + 1) ^ Math.imul(seat + 1, 0x9e3779b1), 0x85ebca6b) >>> 0) % JITTER_MS;

/**
 * The bot's reason, when the log may show it. A bot's reasons often come from its hidden hand ("Keeps 2
 * lands", "Nothing worth doing", "the biggest spell it can"), so only allow-listed kinds go out: carrying out
 * a manual window (the card and its text are public) and combat declarations (read from the public board).
 * Everything else, keepHand and mulligan first, goes out without a reason (CR 400.2).
 */
export function publicNote(before: GameState, intent: Intent, note: string): string {
  if (intent.type === "manual" || intent.type === "declareAttackers" || intent.type === "declareBlockers")
    return note;
  if (intent.type === "answerDecision")
    return before.decisions.find((d) => d.id === intent.decision)?.kind === "manual" ? note : "";
  return "";
}

/** The view the session sends a seat: the engine's, with the log paged (see `LOG_PAGE`). */
export function engineView(state: GameState, seat: number): engine.GameView {
  const view = engine.viewForSeat(state, seat, RUNTIME);
  const last = state.log.at(-1)?.seq ?? 0;
  const from = Math.max(0, (Math.floor(last / LOG_PAGE) - 1) * LOG_PAGE);
  return { ...view, log: state.log.filter((e) => e.seq > from) };
}

/** The refusal as the session reports it: the engine's code, `:confirm` when assist mode can override it. */
const refused = (error: engine.EngineError): GameResult => ({
  ok: false,
  error: error.confirmable ? `${error.code}:confirm` : error.code,
  consent: false,
  ...(error.cr ? { cr: error.cr } : {}),
  ...(error.message ? { message: error.message } : {}),
});

const typeOf = (intent: unknown): string =>
  isRecord(intent) && typeof intent.type === "string" ? intent.type : "";

/**
 * Plain words for the session log from the engine's own events (public text: they never name a hidden card).
 * The seat's name is left off: the session puts it in front.
 */
function describeEvents(
  state: GameState,
  events: readonly GameEvent[],
  intent: unknown,
  actor: number,
): string {
  const name = state.names[actor] ?? "";
  const own = events.find((e) => e.seat === actor && name && e.text.startsWith(`${name} `));
  if (own) return own.text.slice(name.length + 1).replace(/\.$/, "");
  return WORDS[typeOf(intent)] ?? "did something";
}

export interface EngineHost extends GameHost {
  /** The authoritative state (host only: hidden cards and the seed). */
  readonly state: GameState;
}

interface Plan {
  state: GameState;
  seat: number;
  level: BotLevel;
  intents: readonly Intent[];
  note: string;
}

const levelOf = (level: string): BotLevel =>
  (BOT_LEVELS as readonly string[]).includes(level) ? (level as BotLevel) : "basic";

function engineHost(initial: GameState): EngineHost {
  let state = initial;
  /** Events of the last accepted intent, for `describe`. */
  let events: readonly GameEvent[] = [];
  const rngs = new Map<number, Rng>();
  /** Per bot seat: intents sent in the current stretch (the anti-loop guard), and how many moves. */
  const seen = new Map<number, Map<string, number>>();
  const stretch = new Map<number, number>();
  let plan: Plan | null = null;

  const rngFor = (seat: number): Rng => {
    let rng = rngs.get(seat);
    if (!rng) {
      // One stream per bot seat; after a host reload it carries on from a new point of the same game.
      rng = engine.bots.createRng((state.seed ^ Math.imul(seat + 1, 0x9e3779b1) ^ state.seq) >>> 0);
      rngs.set(seat, rng);
    }
    return rng;
  };

  const run = (intent: unknown, actor: number, host: boolean): GameResult => {
    const r = engine.submit(state, intent, actor, { host, runtime: RUNTIME });
    if (!r.ok) return refused(r.error);
    state = r.state;
    events = r.events;
    return { ok: true };
  };

  const waiting = (seat: number): boolean => engine.pendingActors(state).includes(seat);

  const rank = (seat: number, level: BotLevel): Plan => {
    if (plan && plan.state === state && plan.seat === seat && plan.level === level) return plan;
    const ranked = engine.bots.botRank(state, seat, level, rngFor(seat), RUNTIME);
    plan = { state, seat, level, intents: ranked.intents, note: ranked.note };
    return plan;
  };

  const host: EngineHost = {
    kind: ENGINE_KIND,
    seats: initial.names.length,
    get state() {
      return state;
    },
    apply(intent, actor, options) {
      if (!isRecord(intent)) return { ok: false, error: "bad-intent", consent: false };
      return run(intent, actor, options.host === true);
    },
    viewFor: (seat) => engineView(state, seat) as unknown as JsonValue,
    prompt(seat) {
      const decisions = state.decisions.filter((d) => d.seat === seat);
      return decisions.length > 0 ? ({ decisions } as unknown as JsonValue) : null;
    },
    answer(seat, answer) {
      // { decision, answer }, or the bare answer when the seat has a single decision open.
      const own = state.decisions.filter((d) => d.seat === seat);
      const named = isRecord(answer) && typeof answer.decision === "string" && "answer" in answer;
      const decision = named ? answer.decision : own.length === 1 ? own[0]?.id : undefined;
      if (typeof decision !== "string") return { ok: false, error: "no-prompt", consent: false };
      return run({ type: "answerDecision", decision, answer: named ? answer.answer : answer }, seat, false);
    },
    outcome(): GameOutcome {
      const eliminated = state.left.flatMap((l, i) => (l ? [i] : []));
      const over = state.phase === "ended";
      const winner = state.result?.winner;
      return { eliminated, over, winners: over && typeof winner === "number" ? [winner] : [] };
    },
    serialise: () => state as unknown as JsonValue,
    checkpoint: () => ({ state, events }),
    rollback(checkpoint) {
      const c = checkpoint as { state: GameState; events: readonly GameEvent[] };
      state = c.state;
      events = c.events;
    },
    undoIntent: () =>
      state.phase === "playing" && state.history.length > 0 && state.undoRequest === null
        ? { type: "requestUndo" }
        : null,
    isUndo: (intent) => UNDO.has(typeOf(intent)),
    describe: (intent, actor) => describeEvents(state, events, intent, actor),
    waitingOn: () => engine.pendingActors(state),
    vote(): GameVote | null {
      const r = state.undoRequest;
      if (!r) return null;
      const voters = state.names.flatMap((_, i) => (i !== r.by && !state.left[i] ? [i] : []));
      return { by: r.by, label: r.label, voters, yes: r.approvals.filter((i) => i !== r.by) };
    },
    voteIntent(seat, answer): JsonValue {
      if (answer === "cancel") return { type: "cancelUndo" };
      if (answer === "abstain") return { type: "abstainUndo", seat };
      return { type: "answerUndo", accept: answer === "yes" };
    },
    botDelay(seat, level) {
      if (!waiting(seat)) return null;
      const bot = levelOf(level);
      // Answering someone else's spell or ability: one flat time with a little jitter, so a quick pass
      // doesn't tell the table the bot holds no answer (its hand is hidden, CR 400.2).
      const top = state.turn?.stack.at(-1);
      if (top && top.controller !== `p${seat}`) return REACT_MS + jitter(state.seq, seat);
      return engine.bots.botThinkDelayHint(rank(seat, bot).intents[0] ?? null, bot);
    },
    botMove(seat, level): BotMove | null {
      if (!waiting(seat)) return null;
      const bot = levelOf(level);
      const { intents, note } = rank(seat, bot);
      const before = state;
      const tried = seen.get(seat) ?? new Map<string, number>();
      seen.set(seat, tried);
      const moves = (stretch.get(seat) ?? 0) + 1;
      stretch.set(seat, moves);
      // The engine's ranked list ends with a safe choice; pass and concede are the last resort.
      const fallback: Intent[] = [{ type: "passPriority" }, { type: "concede" }];
      for (const intent of [...intents, ...fallback]) {
        const key = JSON.stringify(intent);
        const times = tried.get(key) ?? 0;
        const safe = SAFE.has(intent.type) || intent.type === "concede";
        if (!safe && (times >= REPEATS || moves > STRETCH)) continue;
        if (!run(intent, seat, false).ok) continue;
        tried.set(key, times + 1);
        if (!waiting(seat)) {
          seen.delete(seat);
          stretch.delete(seat);
        }
        return {
          intent: intent as unknown as JsonValue,
          note: intent === intents[0] ? publicNote(before, intent, note) : "",
        };
      }
      return null;
    },
  };
  return host;
}

/** A save with the shape of an engine state (it is the host's own; this catches a damaged record). */
function isGameState(raw: JsonValue): boolean {
  if (!isRecord(raw)) return false;
  const s = raw as Record<string, unknown>;
  return (
    s.v === 1 &&
    typeof s.seed === "number" &&
    typeof s.ruleMode === "string" &&
    typeof s.phase === "string" &&
    Array.isArray(s.names) &&
    s.names.length >= 2 &&
    isRecord(s.table) &&
    Array.isArray(s.left) &&
    Array.isArray(s.log) &&
    Array.isArray(s.decisions)
  );
}

export const engineGame: GameKind<EngineDeck> = {
  kind: ENGINE_KIND,
  version: 1,
  ruleModes: RULE_MODES,
  botLevels: BOT_LEVELS,
  botRuleModes: BOT_RULE_MODES,
  create(players, seed, settings = {}) {
    const ruleMode = RULE_MODES.find((m) => m === settings.ruleMode) ?? "strict";
    const r = engine.createGame(
      players.map((p) => ({ name: p.name, commanders: p.deck.commanders, cards: p.deck.cards })),
      { seed, ruleMode, skipDeckValidation: settings.allowIllegal === true },
    );
    if (!r.ok) throw new Error(r.errors.join("; "));
    return engineHost(r.state);
  },
  restore(saved) {
    return isGameState(saved) ? engineHost(saved as unknown as GameState) : null;
  },
};
