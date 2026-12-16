/**
 * What each seat may see and do. `viewForSeat` builds on the table's `viewFor` (hidden hands and libraries,
 * face-down cards) and adds the turn, the stack, decisions (full only for the deciding seat), the log and the
 * legal-intent hints. The host sends each guest `engineDiff(previous, next)` of its own view.
 */
import * as setupRules from "../rules/setup/index.ts";
import * as turn from "../rules/turn/index.ts";
import { applyViewDiff, type ViewPatch, viewDiff } from "../table/sync.ts";
import type { TableView } from "../table/types.ts";
import { viewFor } from "../table/view.ts";
import { abilityHints, castHints, landHints } from "./actions.ts";
import { animatedView } from "./animate.ts";
import { attackCandidates, blockCandidates } from "./combat.ts";
import { isLiving, pid, seatOf } from "./core.ts";
import { type AbilityRuntime, defaultRuntime } from "./runtime.ts";
import { poolText } from "./submit.ts";
import type { DecisionView, GameState, GameView, LegalIntents, StackItemView, TurnView } from "./types.ts";
import { DEFAULT_STOPS } from "./types.ts";

const LOG_IN_VIEW = 60;

const NONE = (seat: number): LegalIntents => ({
  seat,
  mustAct: false,
  setup: null,
  pass: false,
  lands: [],
  casts: [],
  abilities: [],
  attack: null,
  block: null,
  decisions: [],
  manual: false,
  requestManual: false,
  concede: false,
  undo: { request: false, answer: false },
});

/**
 * What the UI can offer `seat` right now: setup choices, pass, lands, spells (castable or why not, with the
 * payment preview and legal targets), abilities, attackers, blockers, decisions, manual actions, undo.
 */
export function legalIntents(
  state: GameState,
  seat: number,
  runtime: AbilityRuntime = defaultRuntime,
): LegalIntents {
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.names.length) return NONE(seat);
  if (state.phase === "ended" || state.left[seat]) return NONE(seat);
  const base = NONE(seat);
  const undo = {
    request: state.phase === "playing" && state.history.length > 0 && state.undoRequest === null,
    answer: state.undoRequest !== null && !state.undoRequest.approvals.includes(seat),
    cancel: state.undoRequest !== null && state.undoRequest.by === seat,
  };
  if (state.phase === "setup") {
    const s = state.setup;
    if (!s) return { ...base, concede: true };
    const actor = setupRules.setupActor(s);
    const mine = actor === seat;
    const handIds = new Map(Object.entries(state.setupIds).map(([tid, sid]) => [sid, Number(tid)]));
    const pregame =
      mine && s.phase === "pregame"
        ? setupRules
            .pregameOptions(s, seat)
            .filter((o) => o.kind === "begin_on_battlefield" || o.kind === "reveal_opening_hand")
            .map((o) => ({ card: handIds.get(o.cardId) ?? 0, name: o.name, exile: o.exileFromHand ?? 0 }))
        : [];
    return {
      ...base,
      mustAct: mine,
      concede: true,
      setup: {
        mulligan:
          mine &&
          s.phase === "mulligan" &&
          (s.players[seat]?.mulligans ?? 0) < setupRules.setupMaxMulligans(s),
        keep: mine && s.phase === "mulligan",
        bottom: mine && s.phase === "mulligan" ? setupRules.setupBottomCount(s, seat) : 0,
        pregame,
      },
    };
  }
  if (state.ruleMode === "off") return { ...base, mustAct: false, manual: true, concede: true, undo };
  const t = state.turn as turn.TurnState;
  const decisions = state.decisions.filter((d) => d.seat === seat);
  const manual = decisions.some((d) => d.kind === "manual");
  const blocked = state.decisions.length > 0 || state.undoRequest !== null;
  const priority =
    !blocked && t.priority === pid(seat) && t.awaiting === null && t.pendingTriggers.length === 0;
  const a = t.awaiting;
  const attacking = !blocked && a?.kind === "declareAttackers" && a.player === pid(seat);
  const blocking = !blocked && a?.kind === "declareBlockers" && a.players[0] === pid(seat);
  return {
    ...base,
    mustAct: decisions.length > 0 || priority || attacking || blocking || undo.answer,
    pass: priority,
    lands: priority ? landHints(state, seat) : [],
    casts: priority ? castHints(state, seat) : [],
    abilities: priority ? abilityHints(state, seat, runtime) : [],
    attack: attacking ? { candidates: attackCandidates(state, seat) } : null,
    block: blocking ? { candidates: blockCandidates(state, seat) } : null,
    decisions,
    manual,
    requestManual: priority,
    concede: true,
    undo,
    hold: !priority && state.autoPass[seat] === true && !(state.holds?.[seat] ?? false),
  };
}

/** Seats the game is waiting on now (deciders, the priority holder, declarers, undo voters). */
export function pendingActors(state: GameState): number[] {
  if (state.phase === "ended") return [];
  const out = new Set<number>();
  if (state.phase === "setup") {
    const a = state.setup ? setupRules.setupActor(state.setup) : null;
    if (a !== null) out.add(a);
    return [...out];
  }
  if (state.undoRequest) {
    for (const s of state.names.keys())
      if (isLiving(state, s) && !state.undoRequest.approvals.includes(s)) out.add(s);
    return [...out];
  }
  if (state.ruleMode === "off") return [];
  for (const d of state.decisions) out.add(d.seat);
  if (out.size > 0) return [...out];
  const t = state.turn;
  if (!t || t.gameOver) return [];
  const who = turn.whoActs(t);
  if (who.kind === "priority" || who.kind === "declareAttackers" || who.kind === "declareBlockers")
    out.add(seatOf(who.player));
  return [...out];
}

function turnView(state: GameState): TurnView | null {
  const t = state.turn;
  if (!t || t.turn.number === 0) return null;
  return {
    number: t.turn.number,
    active: seatOf(t.turn.active),
    phase: turn.currentPhase(t),
    step: t.turn.step,
    priority: t.priority === null ? null : seatOf(t.priority),
    landsPlayed: t.turn.landsPlayed[t.turn.active] ?? 0,
    extra: t.turn.extra,
  };
}

function stackView(state: GameState, table: TableView): StackItemView[] {
  const t = state.turn;
  if (!t) return [];
  const objects = [...t.stack.map((o) => ({ o, resolving: false }))];
  if (t.awaiting?.kind === "resolving") objects.push({ o: t.awaiting.object, resolving: true });
  return objects.map(({ o, resolving }) => {
    const d = state.stack[o.id];
    const card = d?.kind === "spell" && !d.copy ? (table.stack.find((x) => x.id === d.card) ?? null) : null;
    const hidden = card !== null && card.face === null;
    return {
      id: o.id,
      resolving,
      kind: d?.kind ?? o.kind,
      controller: seatOf(o.controller),
      name: hidden ? "Face-down spell" : (d?.name ?? o.name),
      text: hidden ? "" : (d?.text ?? ""),
      card,
      source: d?.card ?? Number(o.source),
      targets: d?.targets ?? {},
      x: d?.x ?? 0,
    };
  });
}

/** Everything `seat` may see, plus what it may do (any non-seat number views as a spectator). */
export function viewForSeat(
  state: GameState,
  seat: number,
  runtime: AbilityRuntime = defaultRuntime,
): GameView {
  const isSeat = Number.isInteger(seat) && seat >= 0 && seat < state.names.length;
  const table = viewFor(state.table, isSeat ? seat : -1);
  const animated = animatedView(state);
  const s = state.setup;
  const decisions: DecisionView[] = state.decisions.map((d) => ({
    id: d.id,
    seat: d.seat,
    kind: d.kind,
    title: d.title,
    ...(d.cr ? { cr: d.cr } : {}),
    detail:
      d.seat === seat || d.kind === "manual" || d.kind === "legend" || d.kind === "commanderZone" ? d : null,
  }));
  return {
    you: isSeat ? seat : -1,
    ruleMode: state.ruleMode,
    phase: state.phase,
    names: [...state.names],
    table,
    setup: s
      ? {
          phase: s.phase,
          startingSeat: s.startingSeat,
          waitingOn: setupRules.setupActor(s),
          kept: s.players.map((p) => p.kept),
          mulligans: s.players.map((p) => p.mulligans),
        }
      : null,
    turn: turnView(state),
    stack: stackView(state, table),
    decisions,
    combat: state.combat,
    ...(animated ? { animated } : {}),
    pools: state.names.map((_, i) => poolText(state, i)),
    left: [...state.left],
    result: state.result,
    autoPass: isSeat ? (state.autoPass[seat] ?? true) : false,
    autoPassStops: isSeat ? (state.autoPassStops?.[seat] ?? DEFAULT_STOPS) : null,
    undoRequest: state.undoRequest,
    log: state.log.slice(-LOG_IN_VIEW),
    legal: isSeat ? legalIntents(state, seat, runtime) : null,
  };
}

/** The patch from one view of a seat to the next (T-141 `viewDiff` over the engine view). */
export function engineDiff(prev: GameView, next: GameView): ViewPatch {
  return viewDiff(prev as unknown as TableView, next as unknown as TableView);
}

/** The guest side of `engineDiff`; throws on a patch that doesn't fit (ask for the full view again). */
export function applyEngineDiff(view: GameView, patch: ViewPatch): GameView {
  return applyViewDiff(view as unknown as TableView, patch) as unknown as GameView;
}
