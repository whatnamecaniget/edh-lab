/**
 * submit(state, intent, actor): the only way to change a game. Validates the intent's shape, checks the actor
 * may act, applies it under the game's rule mode, runs the game forward to the next point where someone must
 * act, and records an undo step. Never throws; never mutates `state`.
 */
import * as mana from "../rules/mana/index.ts";
import * as turn from "../rules/turn/index.ts";
import { apply } from "../table/apply.ts";
import { UNDO_LIMIT } from "../table/state.ts";
import type { TableAction, TableState, TableView } from "../table/types.ts";
import { activateAbility, castSpell, playLand, targetsText, wardCheck } from "./actions.ts";
import { animateIntent } from "./animate.ts";
import { checkDivision, dealDamage, declareAttackers, declareBlockers } from "./combat.ts";
import {
  addDecision,
  type Ctx,
  continuousPass,
  dropDecision,
  EngineBug,
  eliminate,
  emit,
  isLiving,
  living,
  locate,
  newCtx,
  pid,
  Refusal,
  reconcile,
  refuse,
  rule,
  seatName,
  seeCard,
  set,
  tbl,
  triggersAround,
  turnCtx,
  turnState,
} from "./core.ts";
import { answerEntering } from "./entering.ts";
import { applyResolution, finishResolving, makeKit, runTurn, settle } from "./flow.ts";
import { setupStep } from "./game.ts";
import { parseIntent } from "./intents.ts";
import { type AbilityRuntime, defaultRuntime, type Resolution } from "./runtime.ts";
import { checkTargets, sourceFor, toTurnRef } from "./targets.ts";
import type {
  Decision,
  DecisionAnswer,
  GameSnapshot,
  GameState,
  Intent,
  StackDetail,
  SubmitResult,
  TargetChoice,
  TargetChoices,
  UndoEntry,
} from "./types.ts";
import { DEFAULT_STOPS } from "./types.ts";

export interface SubmitOptions {
  /** The effect runtime; default: manual windows for everything the engine doesn't automate. */
  readonly runtime?: AbilityRuntime;
  /**
   * The intent comes from the host's own session (not relayed from a guest). Only then is `abstainUndo`
   * accepted. Like T-141's `allowed`, the session layer sets it; it is never read from a message.
   */
  readonly host?: boolean;
}

/** Engine undo steps kept (each needs its T-141 entries, at most `UNDO_LIMIT` in total). */
const HISTORY_LIMIT = 10;

export function submit(
  state: GameState,
  intent: unknown,
  actor: number,
  options: SubmitOptions = {},
): SubmitResult {
  try {
    return run(state, intent, actor, options.runtime ?? defaultRuntime, options.host === true);
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, error: e.error };
    if (e instanceof turn.TurnRuleError) {
      return { ok: false, error: { code: "not-now", message: e.message, ...(e.rule ? { cr: e.rule } : {}) } };
    }
    const why = e instanceof EngineBug || e instanceof Error ? e.message : "unknown";
    return { ok: false, error: { code: "internal", message: `Internal engine error: ${why}` } };
  }
}

const NO_HISTORY = new Set([
  "requestUndo",
  "answerUndo",
  "cancelUndo",
  "abstainUndo",
  "setAutoPass",
  "holdPriority",
]);
/** While an undo request is open only these go through; everything else waits (refused with a message). */
const DURING_UNDO = new Set([
  "answerUndo",
  "cancelUndo",
  "abstainUndo",
  "concede",
  "setAutoPass",
  "holdPriority",
]);

function run(
  state: GameState,
  raw: unknown,
  actor: number,
  runtime: AbilityRuntime,
  host: boolean,
): SubmitResult {
  if (typeof actor !== "number" || !Number.isInteger(actor) || actor < 0 || actor >= state.names.length)
    return refuse("not-seated", "You are not seated at this table.");
  const parsed = parseIntent(raw);
  if (typeof parsed === "string") return refuse("bad-intent", `Malformed intent: ${parsed}.`);
  const intent: Intent = parsed;
  if (state.phase === "ended") refuse("game-over", "The game is over.", "104.1");
  if (state.left[actor]) refuse("left-game", "You have left the game.", "800.4a");
  const c = newCtx(state, runtime, actor, intent.confirm === true);
  c.host = host;
  if (state.undoRequest && !DURING_UNDO.has(intent.type))
    refuse(
      "not-now",
      `${seatName(state, state.undoRequest.by)} asked to undo the last step: answer the request first (the requester can cancel it).`,
    );
  dispatch(c, intent);
  if (c.g.phase === "playing") continuousPass(c);
  const changes = !NO_HISTORY.has(intent.type) && c.g !== state;
  if (changes && state.phase === "playing" && c.g.phase === "playing") record(c, state, intent.type);
  else if (changes && c.g.phase !== "playing") set(c, { history: [] });
  return { ok: true, state: c.g, events: c.events };
}

function dispatch(c: Ctx, intent: Intent): void {
  const seat = c.actor;
  const g = c.g;
  if (intent.type === "setAutoPass") {
    const stops = g.autoPassStops ?? g.names.map(() => DEFAULT_STOPS);
    set(c, {
      autoPass: g.autoPass.map((v, i) => (i === seat ? intent.on : v)),
      autoPassStops: stops.map((s, i) => (i === seat && intent.stops ? { ...s, ...intent.stops } : s)),
    });
    if (g.phase === "playing" && !g.undoRequest) settle(c);
    return;
  }
  if (intent.type === "holdPriority") {
    const holds = g.holds ?? g.names.map(() => false);
    set(c, { holds: holds.map((h, i) => (i === seat ? true : h)) });
    return;
  }
  if (intent.type === "concede") {
    if (g.phase === "setup") {
      const err = setupStep(c, { type: "concede", seat });
      if (err) refuse("not-now", err, "104.3a");
      return;
    }
    eliminate(c, seat, { reason: "conceded", turn: g.turn?.turn.number ?? 0, cr: "104.3a" });
    set(c, { undoRequest: null });
    settle(c);
    return;
  }
  if (g.phase === "setup") {
    setupIntent(c, intent);
    return;
  }
  if (intent.type === "requestUndo") {
    requestUndo(c);
    return;
  }
  if (intent.type === "answerUndo") {
    answerUndo(c, intent.accept);
    return;
  }
  if (intent.type === "cancelUndo") {
    const req = g.undoRequest;
    if (!req) refuse("undo", "Nobody asked to undo.");
    if (req.by !== seat) refuse("not-yours", "Only the player who asked can cancel the undo request.");
    set(c, { undoRequest: null });
    emit(c, "undo", `${seatName(c.g, seat)} cancels the undo request.`, { seat });
    return;
  }
  if (intent.type === "abstainUndo") {
    if (!c.host) refuse("not-yours", "Only the host can record an abstention.");
    const req = g.undoRequest;
    if (!req) refuse("undo", "Nobody asked to undo.");
    if (!isLiving(g, intent.seat) || req.approvals.includes(intent.seat))
      refuse("undo", "That seat has no vote to cast.");
    set(c, { undoRequest: null });
    emit(c, "undo", `${seatName(c.g, intent.seat)} can't answer: the undo request lapses.`, {
      seat: intent.seat,
    });
    return;
  }
  if (g.ruleMode === "off") {
    // T-193: making a permanent a creature is a table action too (shown on the table).
    if (intent.type === "animate") {
      animateIntent(c, intent);
      return;
    }
    if (intent.type !== "manual") refuse("manual-only", "Rules are off at this table: use table actions.");
    const r = apply(g.table, intent.action, seat);
    if (!r.ok) refuse("table", `The table refused that: ${r.error}.`);
    set(c, { table: r.state });
    return;
  }
  switch (intent.type) {
    case "keepHand":
    case "mulligan":
    case "pregameAction":
      refuse("not-now", "Mulligans are over.", "103.5");
      return;
    case "manual":
      manualAction(c, intent.action);
      return;
    case "animate":
      animateIntent(c, intent);
      return;
    case "answerDecision":
      answerDecision(c, intent.decision, intent.answer);
      settle(c);
      return;
    case "assignCombatDamage": {
      const d = g.decisions.find((x) => x.kind === "combatDamage" && x.seat === seat);
      if (!d) refuse("not-now", "No combat damage to divide.", "510.1c");
      answerDecision(c, d.id, { assignments: intent.assignments });
      settle(c);
      return;
    }
    default:
      break;
  }
  if (g.decisions.length > 0) {
    const d = g.decisions[0] as Decision;
    refuse("not-now", d.seat === seat ? `First: ${d.title}.` : `Waiting for ${seatName(g, d.seat)}.`, d.cr);
  }
  switch (intent.type) {
    case "passPriority": {
      const t = turnState(c);
      if (t.priority !== pid(seat)) refuse("no-priority", "You don't have priority.", "117.3d");
      runTurn(c, (s) => turn.passPriority(s, pid(seat), turnCtx(c)));
      break;
    }
    case "playLand":
      playLand(c, seat, intent);
      break;
    case "castSpell":
      castSpell(c, seat, intent);
      break;
    case "activateAbility":
      activateAbility(c, seat, intent);
      break;
    case "declareAttackers":
      declareAttackers(c, seat, intent);
      break;
    case "declareBlockers":
      declareBlockers(c, seat, intent);
      break;
    case "requestManual": {
      const t = turnState(c);
      if (t.priority !== pid(seat))
        refuse("no-priority", "Ask for a manual action while you have priority.", "117.1");
      addDecision(c, {
        kind: "manual",
        seat,
        reason: "request",
        title: "Manual action",
        text: intent.reason ?? "Do by hand what the engine can't.",
      });
      emit(
        c,
        "manual",
        `${seatName(c.g, seat)} takes a manual action${intent.reason ? `: ${intent.reason}` : ""}.`,
        { seat, override: true },
      );
      break;
    }
    default:
      refuse("bad-intent", "That intent isn't available now.");
  }
  settle(c);
}

function setupIntent(c: Ctx, intent: Intent): void {
  const seat = c.actor;
  const sid = (id: number): string => {
    seeCard(c, id, seat);
    const s = c.g.setupIds[String(id)];
    if (s === undefined) return refuse("no-card", "There is no such card.");
    return s;
  };
  let err: string | null;
  switch (intent.type) {
    case "keepHand":
      err = setupStep(c, { type: "keep", seat, bottom: (intent.bottom ?? []).map(sid) });
      break;
    case "mulligan":
      err = setupStep(c, { type: "mulligan", seat });
      break;
    case "pregameAction":
      err = setupStep(c, {
        type: "pregame",
        seat,
        play: intent.play.map((p) => ({
          cardId: sid(p.card),
          ...(p.exile ? { exile: p.exile.map(sid) } : {}),
        })),
      });
      break;
    case "requestUndo":
    case "answerUndo":
      refuse("undo", "Mulligans can't be undone.", "103.5");
      return;
    default:
      refuse("not-now", "The game hasn't started: keep or mulligan first.", "103.5");
      return;
  }
  if (err) refuse("not-now", err, "103.5");
  if (c.g.phase === "playing") settle(c);
}

// --------------------------------------------------------------------------------------------- manual

const MANUAL_REFUSED = new Set<TableAction["type"]>(["passTurn", "undo", "mulligan"]);

function manualAction(c: Ctx, action: TableAction): void {
  const seat = c.actor;
  const window = c.g.decisions.find((d) => d.kind === "manual" && d.seat === seat);
  if (window?.kind !== "manual")
    refuse("manual-only", "Table actions are for manual windows: the engine handles this.");
  if (MANUAL_REFUSED.has(action.type))
    refuse("manual-only", "That table action isn't part of resolving by hand.");
  // A window the player asked for (no spell or ability resolving) only reaches their own cards, life,
  // counters, tokens and library, like the plain table. Anything else needs consent: an assist-mode override.
  const fire = triggersAround(c, action);
  let r = apply(c.g.table, action, seat, { allowed: window.reason !== "request" });
  if (!r.ok && r.error === "not-yours" && window.reason === "request") {
    rule(
      c,
      false,
      "not-yours",
      "A manual action you asked for can only touch your own cards, life, counters and library.",
    );
    r = apply(c.g.table, action, seat, { allowed: true });
  }
  if (!r.ok)
    refuse(
      r.error === "no-card" ? "no-card" : r.error === "not-yours" ? "not-yours" : "table",
      r.error === "no-card" ? "There is no such card." : `The table refused that: ${r.error}.`,
    );
  set(c, { table: r.state });
  reconcile(c);
  emit(c, "manual", `${seatName(c.g, seat)} (by hand): ${describe(c.g.table, action)}.`, {
    seat,
    override: true,
  });
  fire();
}

function describe(table: TableState, a: TableAction): string {
  const name = (id: number): string => {
    const w = locate(table, id);
    if (!w || w.zone === "hand" || w.zone === "library" || w.card.faceDown) return "a card";
    return w.card.face.name;
  };
  switch (a.type) {
    case "move": {
      const n = Array.isArray(a.cards) ? a.cards.length : (a.cards as { count: number }).count;
      const what =
        Array.isArray(a.cards) && a.cards.length <= 3
          ? a.cards.map((id) => name(id)).join(", ")
          : `${n} card(s)`;
      return `moves ${what} to ${a.to.zone}`;
    }
    case "tap":
      return `${a.tapped ? "taps" : "untaps"} ${a.cards.length} permanent(s)`;
    case "counter":
      return `${a.delta > 0 ? "adds" : "removes"} ${Math.abs(a.delta)} ${a.kind} counter(s)`;
    case "life":
      return `changes life by ${a.delta}`;
    case "token":
      return `creates ${a.count ?? 1} ${a.face?.name ?? "token"}`;
    case "draw":
      return `draws ${a.count ?? 1}`;
    default:
      return a.type;
  }
}

// ------------------------------------------------------------------------------------------ decisions

function answerDecision(c: Ctx, id: string, answer: DecisionAnswer): void {
  const d = c.g.decisions.find((x) => x.id === id);
  if (!d) refuse("decision", "There is no such decision.");
  if (d.seat !== c.actor) refuse("not-yours", "That decision isn't yours.");
  const seat = c.actor;
  switch (d.kind) {
    case "manual": {
      if (!("done" in answer)) refuse("decision", "Finish the manual window with { done: true }.");
      dropDecision(c, d.id);
      emit(c, "manual", `${seatName(c.g, seat)} is done: ${d.title}.`, { seat });
      const t = turnState(c);
      const detail = d.stack ? c.g.stack[d.stack] : undefined;
      if (detail && t.awaiting?.kind === "resolving" && t.awaiting.object.id === detail.id) {
        // T-172: a window the effect runtime opened in the middle of a resolution: the rest of the effect goes on.
        const r = runtimeAnswer(c, d, answer);
        if (r) {
          applyResolution(c, detail, r, c.g.seq);
          return;
        }
        finishResolving(c, detail);
      }
      // T-182a: a library searched by hand ("Search library": looked at in full) closes with the window, so it
      // isn't left open to its viewer (a window the effect runtime goes on with keeps its own looks).
      for (const l of c.g.table.looks) {
        const size = c.g.table.players[l.library]?.zones.library.length ?? 0;
        if (l.viewer === seat && size > 0 && l.ids.length >= size)
          tbl(c, { type: "look", player: l.library, count: 0 }, seat);
      }
      return;
    }
    case "effect": {
      if (!("effect" in answer)) refuse("decision", "Answer with { effect: { … } }.");
      if (d.entering) {
        // T-183a: the engine's own prompt for a permanent's entering replacement (CR 614.12a).
        const next = answerEntering(c, d.entering, seat, answer.effect);
        dropDecision(c, d.id);
        for (const x of next) addDecision(c, x);
        return;
      }
      const detail = d.stack ? c.g.stack[d.stack] : undefined;
      const r = runtimeAnswer(c, d, answer);
      if (!r) refuse("decision", "That choice can't be made now.");
      dropDecision(c, d.id);
      const t = turnState(c);
      if (detail && t.awaiting?.kind === "resolving" && t.awaiting.object.id === detail.id)
        applyResolution(c, detail, { ...r, state: { ...r.state, decisions: c.g.decisions } }, c.g.seq);
      else set(c, { ...r.state, decisions: c.g.decisions });
      return;
    }
    case "legend": {
      if (!("keep" in answer) || !d.options.includes(answer.keep))
        refuse("decision", "Keep one of the listed permanents.", "704.5j");
      const rest = d.options.filter((x) => x !== answer.keep && locate(c.g.table, x)?.zone === "battlefield");
      dropDecision(c, d.id);
      if (rest.length > 0) tbl(c, { type: "move", cards: rest, to: { zone: "graveyard" } }, seat);
      emit(c, "legend", `${seatName(c.g, seat)} keeps one ${d.name}; the rest go to the graveyard.`, {
        seat,
        cr: "704.5j",
      });
      reconcile(c);
      return;
    }
    case "commanderZone": {
      if (!("move" in answer)) refuse("decision", "Answer with { move: true } or { move: false }.", "903.9a");
      dropDecision(c, d.id);
      const w = locate(c.g.table, d.card);
      if (answer.move && w && (w.zone === "graveyard" || w.zone === "exile")) {
        tbl(c, { type: "move", cards: [d.card], to: { zone: "command" } }, seat);
        emit(c, "command", `${seatName(c.g, seat)} moves ${w.card.face.name} to the command zone.`, {
          seat,
          cr: "903.9a",
        });
      }
      return;
    }
    case "discard": {
      if (!("cards" in answer)) refuse("decision", `Choose ${d.count} card(s) to discard.`, "514.1");
      const hand = c.g.table.players[seat]?.zones.hand ?? [];
      const ids = answer.cards;
      if (
        ids.length !== d.count ||
        new Set(ids).size !== ids.length ||
        !ids.every((x) => hand.some((h) => h.id === x))
      )
        refuse("decision", `Choose exactly ${d.count} different card(s) from your hand.`, "514.1");
      dropDecision(c, d.id);
      const names = ids.map((x) => hand.find((h) => h.id === x)?.face.name ?? "a card");
      emit(c, "discard", `${seatName(c.g, seat)} discards ${names.join(", ")}.`, { seat, cr: "514.1" });
      // CR 701.9a: a discard that may trigger abilities (Megrim, Waste Not; T-182a).
      tbl(c, { type: "move", cards: ids, to: { zone: "graveyard" } }, seat, { discard: true });
      return;
    }
    case "orderTriggers": {
      if (!("order" in answer)) refuse("decision", "Give the order of your triggers.", "603.3b");
      try {
        runTurn(c, (t) => turn.submitTriggerOrder(t, pid(seat), answer.order));
      } catch (e) {
        if (e instanceof turn.TurnRuleError) refuse("decision", e.message, e.rule);
        throw e;
      }
      dropDecision(c, d.id);
      return;
    }
    case "triggerTargets": {
      if (!("targets" in answer)) refuse("decision", "Choose targets.", d.copy ? "707.10c" : "603.3d");
      const detail = c.g.stack[d.stack];
      if (!detail) {
        dropDecision(c, d.id);
        return;
      }
      if (d.copy) {
        copyTargets(c, d.id, detail, answer.targets);
        return;
      }
      const source = sourceFor(c.g, {
        controller: detail.controller,
        card: detail.card,
        kind: "ability",
        abilityKind: "triggered",
        face: detail.face,
        stackId: detail.id,
      });
      const problem = checkTargets(c.g, detail.specs ?? [], answer.targets, source, { x: 0, kicked: 0 });
      if (problem) refuse("target", problem.message, problem.cr);
      set(c, { stack: { ...c.g.stack, [detail.id]: { ...detail, targets: answer.targets } } });
      dropDecision(c, d.id);
      return;
    }
    case "combatDamage": {
      if (!("auto" in answer) && !("assignments" in answer))
        refuse("decision", "Divide the damage or accept the suggestion.", "510.1c");
      const map = "assignments" in answer ? answer.assignments : {};
      if ("assignments" in answer) checkDivision(c, d.step, map);
      dropDecision(c, d.id);
      dealDamage(c, d.step, map);
      return;
    }
  }
}

/**
 * CR 707.10c: new targets for a copy of a spell. A spec whose targets are left as they were is kept even if they
 * are illegal; changed ones must be legal (checked like targets announced on casting, CR 601.2c).
 */
function copyTargets(c: Ctx, decision: string, detail: StackDetail, chosen: TargetChoices): void {
  const specs = detail.specs ?? [];
  const same = (a: readonly TargetChoice[] | undefined, b: readonly TargetChoice[] | undefined): boolean =>
    JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
  for (const key of Object.keys(chosen))
    if (!specs.some((s) => s.id === key)) refuse("target", `This spell has no target "${key}".`, "601.2c");
  // A spec left out of the answer keeps its targets too.
  const changed = specs.filter(
    (s) => Object.hasOwn(chosen, s.id) && !same(chosen[s.id], detail.targets[s.id]),
  );
  if (changed.length > 0) {
    const source = sourceFor(c.g, {
      controller: detail.controller,
      card: detail.card,
      kind: "spell",
      face: detail.face,
      stackId: detail.id,
      ...(detail.colours !== undefined ? { colours: detail.colours } : {}),
    });
    const picks = Object.fromEntries(changed.map((s) => [s.id, chosen[s.id] ?? []]));
    const problem = checkTargets(c.g, changed, picks, source, { x: detail.x, kicked: detail.kicked });
    if (problem) refuse("target", problem.message, problem.cr);
  }
  const targets: TargetChoices = Object.fromEntries(
    specs.flatMap((s) => {
      const list = chosen[s.id] ?? detail.targets[s.id];
      return list && list.length > 0 ? [[s.id, list]] : [];
    }),
  );
  const next: StackDetail = { ...detail, targets };
  const t = turnState(c);
  const refs = Object.values(targets).flat().map(toTurnRef);
  set(c, {
    stack: { ...c.g.stack, [detail.id]: next },
    turn: { ...t, stack: t.stack.map((o) => (o.id === detail.id ? { ...o, targets: refs } : o)) },
  });
  dropDecision(c, decision);
  if (changed.length > 0)
    emit(
      c,
      "copy",
      `${seatName(c.g, detail.controller)} chooses new targets for ${detail.name}${targetsText(c.g, targets)}.`,
      {
        seat: detail.controller,
        cr: "707.10c",
      },
    );
  wardCheck(c, next, specs);
}

/**
 * T-172: the runtime takes an answer to its own decision. A refusal (a malformed answer) passes through; any other
 * failure of the runtime opens a manual window for the rest, as on resolution.
 */
function runtimeAnswer(c: Ctx, d: Decision, answer: DecisionAnswer): Resolution | null {
  const f = c.runtime.answer;
  if (!f) return null;
  try {
    return f.call(c.runtime, c.g, d, answer, makeKit(c));
  } catch (e) {
    if (e instanceof Refusal || e instanceof EngineBug) throw e;
    const detail = d.kind === "effect" && d.stack ? c.g.stack[d.stack] : undefined;
    if (!detail) return null;
    return { state: c.g, decisions: [makeKit(c).manualWindow(c.g, detail)], events: [] };
  }
}

// ------------------------------------------------------------------------------------------------ undo

function addedEntries(before: TableState, after: TableState): number | null {
  const prev = before.undo;
  const next = after.undo;
  if (prev.length === 0) return next.length < UNDO_LIMIT ? next.length : null;
  const last = prev[prev.length - 1];
  const at = next.lastIndexOf(last as (typeof next)[number]);
  return at < 0 ? null : next.length - 1 - at;
}

function snapshotOf(g: GameState): GameSnapshot {
  const { table: _t, cards: _c, log: _l, history: _h, undoRequest: _u, seq: _s, ...rest } = g;
  return rest;
}

function record(c: Ctx, before: GameState, label: string): void {
  const n = addedEntries(before.table, c.g.table);
  // CR 104.3a, 800.4a: a player leaving (conceding or losing) can't be taken back.
  const someoneLeft = c.g.left.some((l, i) => l !== null && before.left[i] === null);
  if (n === null || someoneLeft) {
    set(c, { history: [] });
    return;
  }
  const entry: UndoEntry = {
    actor: c.actor,
    label,
    tableEntries: n,
    tableTurn: before.table.turn,
    tableActive: before.table.active,
    snapshot: snapshotOf(before),
  };
  const total = [...before.history, entry];
  // Every kept step must still have its table entries.
  let sum = 0;
  let keep = total.length;
  for (let i = total.length - 1; i >= 0; i--) {
    sum += (total[i] as UndoEntry).tableEntries;
    if (sum > UNDO_LIMIT) break;
    keep = i;
  }
  set(c, { history: total.slice(Math.max(keep, total.length - HISTORY_LIMIT)) });
}

function requestUndo(c: Ctx): void {
  const last = c.g.history[c.g.history.length - 1];
  if (!last) refuse("undo", "There is nothing to undo.");
  set(c, { undoRequest: { by: c.actor, label: last.label, approvals: [c.actor] } });
  emit(c, "undo", `${seatName(c.g, c.actor)} asks to undo the last step (${last.label}).`, { seat: c.actor });
  maybeUndo(c);
}

function answerUndo(c: Ctx, accept: boolean): void {
  const req = c.g.undoRequest;
  if (!req) refuse("undo", "Nobody asked to undo.");
  if (req.approvals.includes(c.actor)) refuse("undo", "You already agreed.");
  if (!accept) {
    set(c, { undoRequest: null });
    emit(c, "undo", `${seatName(c.g, c.actor)} declines the undo.`, { seat: c.actor });
    return;
  }
  set(c, { undoRequest: { ...req, approvals: [...req.approvals, c.actor] } });
  maybeUndo(c);
}

/** Everyone still in the game agreed: the table takes back the step's actions, the rest is restored. */
function maybeUndo(c: Ctx): void {
  const req = c.g.undoRequest;
  if (!req || !living(c.g).every((s) => req.approvals.includes(s))) return;
  const entry = c.g.history[c.g.history.length - 1] as UndoEntry;
  let table = c.g.table;
  for (let i = 0; i < entry.tableEntries; i++) {
    const r = apply(table, { type: "undo" }, table.undo[table.undo.length - 1]?.actor ?? 0, {
      allowed: true,
    });
    if (!r.ok) throw new EngineBug(`undo refused: ${r.error}`);
    table = r.state;
  }
  table = { ...table, turn: entry.tableTurn, active: entry.tableActive };
  const g = c.g;
  c.g = {
    ...entry.snapshot,
    table,
    cards: g.cards,
    log: g.log,
    seq: g.seq,
    history: g.history.slice(0, -1),
    undoRequest: null,
  };
  emit(c, "undo", `Undone: ${entry.label}.`, { seat: req.by });
}

/** For views: the mana pool as text. */
export function poolText(g: GameState, seat: number): string {
  return mana.formatPool(g.pools[seat] ?? mana.EMPTY_MANA_POOL);
}

export type { TableView };
